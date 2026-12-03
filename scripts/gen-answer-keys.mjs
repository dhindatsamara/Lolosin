#!/usr/bin/env node
/**
 * Generator seed kunci jawaban server (v2.51, T3 penuh).
 *
 * Membaca bank soal kanonik dan menghasilkan berkas-berkas migrasi
 * seed untuk tabel `public.answer_keys` (migrasi 025): salinan kunci
 * di server supaya skor Tryout Akbar bisa dihitung dan ditetapkan
 * server lewat RPC submit_akbar_result, bukan lagi dipercaya dari
 * klien.
 *
 * Yang disalin per soal berkunci:
 * - correct_index: indeks kunci (A=0 .. E=4), untuk semua subtes.
 * - option_scores (khusus TKP): skor EFEKTIF per opsi A..E, dihitung
 *   di sini dengan logika yang persis sama seperti scoreQuestion di
 *   src/lib/quiz.ts: bobot opsi bila ada (dijepit 1..5), selain itu
 *   fallback opsi kunci = 5 dan opsi lain = 1. Menyimpan skor efektif
 *   membuat fungsi SQL-nya tinggal membaca array, tanpa menanam
 *   ulang aturan fallback di dua tempat.
 *
 * KEWAJIBAN SINKRON: setiap perubahan bank soal (bankfix dst) WAJIB
 * menjalankan ulang skrip ini dan menjalankan ulang berkas seed
 * hasil generate di produksi. Seed bersifat idempoten (insert on
 * conflict update), jadi menjalankan ulang aman.
 *
 * Cara pakai (dari root repo lolosin):
 *   node scripts/gen-answer-keys.mjs [--bank <path>] [--start 26]
 * Default bank: ~/workspace/cpns/bank-soal/bank-soal.json (sama
 * seperti scripts/split-questions.py). Berkas hasil ditulis ke
 * supabase/migrations/ dengan nomor berurutan mulai --start
 * (default 26, tepat sesudah migrasi 025) dan dipecah per
 * ~140 KB supaya nyaman ditempel di SQL Editor.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'

const OPSI = ['A', 'B', 'C', 'D', 'E']
const MAX_BYTES = 140_000
const ROWS_PER_STATEMENT = 400

function parseArgs(argv) {
  const args = {
    bank: join(homedir(), 'workspace/cpns/bank-soal/bank-soal.json'),
    start: 26,
  }
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--bank') args.bank = argv[++i]
    else if (argv[i] === '--start') args.start = Number(argv[++i])
    else throw new Error(`Argumen tidak dikenal: ${argv[i]}`)
  }
  return args
}

/** Skor efektif satu opsi TKP: cermin persis scoreQuestion app. */
function tkpOptionScore(q, letter) {
  const bobot = q.bobot?.[letter]
  if (typeof bobot === 'number') return Math.min(5, Math.max(1, bobot))
  return letter === q.kunci ? 5 : 1
}

function sqlString(s) {
  return `'${String(s).replaceAll("'", "''")}'`
}

function rowSql(q) {
  const correctIndex = OPSI.indexOf(q.kunci)
  const scores =
    q.materi === 'TKP'
      ? `ARRAY[${OPSI.map((o) => tkpOptionScore(q, o)).join(',')}]`
      : 'NULL'
  return `(${sqlString(q.id)},${sqlString(q.materi)},${correctIndex},${scores})`
}

function main() {
  const args = parseArgs(process.argv)
  const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)))
  const outDir = join(repoRoot, 'supabase', 'migrations')

  const bank = JSON.parse(readFileSync(args.bank, 'utf8'))
  // v2.55 (3 Des 2026): soal ter-hold di bank kanonik (bidang "hold")
  // dikecualikan dari seed, sejalan dengan chunk app: server tidak
  // boleh bisa menilai soal yang sedang tidak beredar.
  const keyed = bank
    .filter(
      (q) =>
        q && typeof q.id === 'string' && OPSI.includes(q.kunci) && !q.hold,
    )
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  if (keyed.length === 0) throw new Error('Tidak ada soal berkunci di bank.')

  const header = (part, totalParts) => `-- ============================================================================
-- Lolosin: seed kunci jawaban server, bagian ${part} dari ${totalParts}
-- (v2.51, digenerate scripts/gen-answer-keys.mjs dari bank kanonik)
-- ============================================================================
--
-- *** DIJALANKAN MANUAL OLEH DHINDA, BERURUTAN SESUDAH MIGRASI 025 ***
-- Idempoten: insert on conflict update, aman di-run ulang. Wajib
-- digenerate + dijalankan ulang setiap bank soal berubah.
--
-- ============================================================================
`

  // Bangun pernyataan-pernyataan insert, lalu kemas ke berkas per
  // batas ukuran.
  const statements = []
  for (let i = 0; i < keyed.length; i += ROWS_PER_STATEMENT) {
    const chunk = keyed.slice(i, i + ROWS_PER_STATEMENT)
    statements.push(
      'insert into public.answer_keys (question_id, subject, correct_index, option_scores) values\n' +
        chunk.map((q) => '  ' + rowSql(q)).join(',\n') +
        '\non conflict (question_id) do update set\n' +
        '  subject = excluded.subject,\n' +
        '  correct_index = excluded.correct_index,\n' +
        '  option_scores = excluded.option_scores;\n',
    )
  }

  const parts = []
  let current = ''
  for (const st of statements) {
    if (current && Buffer.byteLength(current + st, 'utf8') > MAX_BYTES) {
      parts.push(current)
      current = ''
    }
    current += st
  }
  if (current) parts.push(current)

  const written = []
  parts.forEach((body, i) => {
    const num = String(args.start + i).padStart(3, '0')
    const name = `${num}_answer_keys_seed_part${i + 1}.sql`
    const content = header(i + 1, parts.length) + '\n' + body
    writeFileSync(join(outDir, name), content, 'utf8')
    written.push({ name, bytes: Buffer.byteLength(content, 'utf8') })
  })

  const perSubject = {}
  for (const q of keyed) perSubject[q.materi] = (perSubject[q.materi] ?? 0) + 1
  console.log(`Bank: ${bank.length} soal, berkunci: ${keyed.length}`, perSubject)
  for (const w of written) console.log(`  ${w.name}: ${w.bytes} byte`)
}

main()
