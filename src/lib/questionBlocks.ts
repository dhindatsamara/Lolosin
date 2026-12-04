/**
 * Pemecah teks soal menjadi blok teks biasa dan blok tabel (v2.63).
 *
 * Bank soal menyimpan tabel sebagai teks mentah:
 *  - Tabel pipa: baris-baris "Kolom I | Kolom II | Kolom III" diikuti
 *    baris angka "5 | 2 | 13".
 *  - Pola "Baris N:": "Baris 1: 7, 3, x" / "Baris 2: 9, 3, 30" / ...
 *  - Matriks angka murni: "3 | 4 | 25" / "2 | 5 | 29" / "1 | 6 | ?".
 *  - Deret satu baris: "2 | 5 | 11 | 23 | ?" (semua sel numerik).
 *  - Baris berlabel: "Urutan ke: 5, 8, 12, 16" / "Nilai: 27, ...".
 *
 * Deteksi SENGAJA konservatif: satu baris berpipa sendirian tidak
 * pernah jadi tabel (teks biasa yang kebetulan mengandung "|" aman),
 * jumlah sel harus konsisten di semua baris blok, dan pola "Baris N:"
 * harus berurutan minimal 3 baris. Data soal tidak pernah diubah;
 * ini murni urusan tampilan.
 */

export type QuestionBlock =
  | { type: 'text'; text: string }
  | {
      type: 'table'
      /** Baris judul kolom (dari baris pertama non-numerik), bila ada. */
      header: string[] | null
      /** Label baris ("Baris 1", ...) untuk pola Baris N:, sejajar rows. */
      rowHeaders: string[] | null
      rows: string[][]
      /** Semua sel data numerik / tanda tanya: render sebagai grid. */
      matrix: boolean
    }

/** Sel "numerik": angka (boleh desimal/tanda), pecahan a/b, ?, x, X. */
const NUMERIC_CELL = /^[-+]?(\d+([.,]\d+)?|\d+\s*\/\s*\d+|[?xX])$/

function isNumericCell(cell: string): boolean {
  return NUMERIC_CELL.test(cell.trim())
}

/**
 * Pecah satu baris pipa menjadi sel-selnya. Mengembalikan null bila
 * baris bukan kandidat baris tabel (tanpa "|" atau sel < 2). Pipa di
 * ujung awal/akhir baris dibuang sebagai sel kosong pinggir.
 */
function splitPipeRow(line: string): string[] | null {
  if (!line.includes('|')) return null
  const parts = line.split('|').map((c) => c.trim())
  if (parts.length > 0 && parts[0] === '') parts.shift()
  if (parts.length > 0 && parts[parts.length - 1] === '') parts.pop()
  if (parts.length < 2) return null
  return parts
}

/** Baris pemisah markdown ("--- | ---"): dibuang, bukan data. */
function isSeparatorRow(cells: string[]): boolean {
  return cells.every((c) => /^:?-{2,}:?$/.test(c))
}

const BARIS_LINE = /^Baris\s+(\d+)\s*[:.]\s*(.+)$/

interface TableCandidate {
  header: string[] | null
  rowHeaders: string[] | null
  rows: string[][]
  /** Jumlah baris sumber yang dikonsumsi blok ini. */
  consumed: number
}

/** Coba baca blok tabel pipa mulai dari baris `start`. */
function tryPipeTable(lines: string[], start: number): TableCandidate | null {
  const first = splitPipeRow(lines[start])
  if (!first || isSeparatorRow(first)) return null
  const cols = first.length
  const raw: string[][] = [first]
  let i = start + 1
  while (i < lines.length) {
    const cells = splitPipeRow(lines[i])
    if (!cells) break
    if (isSeparatorRow(cells)) {
      // Baris pemisah hanya sah tepat sesudah baris pertama.
      if (raw.length === 1) {
        i++
        continue
      }
      break
    }
    if (cells.length !== cols) break
    raw.push(cells)
    i++
  }
  if (raw.length < 2) return null

  // Baris pertama = judul kolom bila semua selnya non-numerik dan
  // baris-baris berikutnya memuat angka beneran (ada digit). Syarat
  // digit (bukan sekadar "?" / "x") menjaga matriks simbol/panah:
  // baris pertamanya data, bukan judul.
  let header: string[] | null = null
  let rows = raw
  const firstAllText = raw[0].every((c) => !isNumericCell(c))
  const laterHasNumeric = raw.slice(1).some((r) => r.some((c) => /\d/.test(c)))
  if (firstAllText && laterHasNumeric) {
    header = raw[0]
    rows = raw.slice(1)
  }
  if (rows.length < 1) return null
  return { header, rowHeaders: null, rows, consumed: i - start }
}

/** Coba baca blok "Baris N: a, b, c" mulai dari baris `start`. */
function tryBarisTable(lines: string[], start: number): TableCandidate | null {
  const rows: string[][] = []
  const rowHeaders: string[] = []
  let expected: number | null = null
  let cols = -1
  let i = start
  while (i < lines.length) {
    const m = BARIS_LINE.exec(lines[i].trim())
    if (!m) break
    const num = Number(m[1])
    if (expected !== null && num !== expected) break
    const values = m[2].split(',').map((v) => v.trim())
    if (values.length < 2 || values.some((v) => v === '')) break
    if (cols === -1) cols = values.length
    else if (values.length !== cols) break
    rows.push(values)
    rowHeaders.push(`Baris ${num}`)
    expected = num + 1
    i++
  }
  // Konservatif: pola Baris N: minimal 3 baris berurutan.
  if (rows.length < 3) return null
  return { header: null, rowHeaders, rows, consumed: i - start }
}

const LABEL_LINE = /^(.{2,24}?):\s*(.+)$/

/**
 * Tabel baris berlabel: dua baris atau lebih berbentuk
 * "Urutan ke: 5, 8, 12, 16" / "Nilai: 27, 39, 55, 71". Label pendek
 * diakhiri titik dua, nilai-nilai sesudahnya semua numerik dan
 * dipisah koma (minimal 3 nilai, jumlah konsisten antarbaris).
 * Label menjadi kepala baris.
 */
function tryLabelTable(lines: string[], start: number): TableCandidate | null {
  const rows: string[][] = []
  const rowHeaders: string[] = []
  let cols = -1
  let i = start
  while (i < lines.length) {
    const m = LABEL_LINE.exec(lines[i].trim())
    if (!m) break
    const values = m[2].split(',').map((v) => v.trim())
    if (values.length < 3 || !values.every(isNumericCell)) break
    if (cols === -1) cols = values.length
    else if (values.length !== cols) break
    if (rowHeaders.includes(m[1].trim())) break
    rows.push(values)
    rowHeaders.push(m[1].trim())
    i++
  }
  if (rows.length < 2) return null
  return { header: null, rowHeaders, rows, consumed: i - start }
}

/**
 * Deret satu baris: "2 | 5 | 11 | 23 | ?" berdiri sendiri sebagai
 * satu baris utuh. Hanya diterima bila SEMUA sel numerik/tanda
 * tanya dan jumlah sel >= 3, jadi kalimat biasa yang kebetulan
 * mengandung "|" tidak akan pernah berubah menjadi strip.
 */
function tryDeretStrip(line: string): string[] | null {
  const cells = splitPipeRow(line)
  if (!cells || cells.length < 3) return null
  if (!cells.every(isNumericCell)) return null
  return cells
}

/**
 * Pecah teks soal/pembahasan menjadi blok-blok. Blok teks
 * mempertahankan baris baru aslinya (dirender whitespace-pre-line,
 * persis tampilan lama); blok tabel dirender sebagai tabel HTML.
 */
export function parseQuestionBlocks(text: string): QuestionBlock[] {
  const lines = text.split('\n')
  const blocks: QuestionBlock[] = []
  let textBuf: string[] = []

  function flushText() {
    const joined = textBuf.join('\n').replace(/^\n+|\n+$/g, '')
    if (joined.trim() !== '') blocks.push({ type: 'text', text: joined })
    textBuf = []
  }

  let i = 0
  while (i < lines.length) {
    const table =
      tryPipeTable(lines, i) ?? tryBarisTable(lines, i) ?? tryLabelTable(lines, i)
    if (table) {
      flushText()
      const allNumeric = table.rows.every((r) => r.every(isNumericCell))
      blocks.push({
        type: 'table',
        header: table.header,
        rowHeaders: table.rowHeaders,
        rows: table.rows,
        matrix: allNumeric && table.header === null,
      })
      i += table.consumed
      continue
    }
    const strip = tryDeretStrip(lines[i])
    if (strip) {
      flushText()
      blocks.push({
        type: 'table',
        header: null,
        rowHeaders: null,
        rows: [strip],
        matrix: true,
      })
      i++
    } else {
      textBuf.push(lines[i])
      i++
    }
  }
  flushText()
  return blocks
}
