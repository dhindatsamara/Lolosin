/**
 * Draf sesi Main Bareng anti-refresh (v2.45, Paket D audit refresh
 * 2 Des 2026 item 4): partisipan yang refresh dulu selalu terlempar
 * ke form isi kode, karena rute pemain tidak berkode dan tidak ada
 * kode room yang tersimpan. Baris pemain di server sebenarnya utuh
 * (joinGameSession mengembalikan baris lama), jadi yang dibutuhkan
 * cuma ingatan lokal: kode sesi terakhir + peran + peta jawaban.
 *
 * Draf disimpan di sessionStorage (bukan localStorage) supaya mati
 * bersama tab, sama seperti draf arena battle v2.42 dan draf tryout
 * v2.43. Kunci draf memuat kode sesi DAN id pengguna, dan ada satu
 * kunci penunjuk per pengguna yang mencatat kode sesi aktif
 * terakhir, supaya halaman pemain (rutenya tanpa kode) bisa
 * menemukan drafnya lagi saat mount sesudah refresh.
 *
 * Isi draf:
 * - kode sesi + peran ('player' untuk peserta, 'host' untuk host
 *   yang ikut main di halaman host),
 * - peta jawaban per soal (id soal ke opsi). Jawaban per soal tidak
 *   disimpan server (server cuma menyimpan penghitung), jadi peta
 *   inilah yang membuat tinjauan akhir utuh dan jawaban lama
 *   terkunci: soal yang sudah ada di peta tidak dijawab ulang dan
 *   tidak menaikkan progres server lagi.
 *
 * Draf ditulis saat gabung (peserta) dan saat sesi dibuat (host),
 * lalu diperbarui tiap jawaban. Draf dibersihkan saat sesi yang
 * ditunjuk ternyata sudah tidak ada, saat pengguna keluar sesi
 * secara eksplisit, atau saat pengguna memilih sesi lain.
 */
import type { Opsi } from './questions'

/** Peran pemilik draf di sesi ini. */
export type SessionDraftRole = 'player' | 'host'

/** Bentuk draf sesi Main Bareng yang tersimpan di sessionStorage. */
export interface SessionDraft {
  version: 1
  /** Kode sesi 6 karakter (huruf besar). */
  code: string
  /** Id pengguna pemilik draf (harus sama dengan kunci). */
  userId: string
  /** Peran pemilik draf di sesi ini. */
  role: SessionDraftRole
  /** Id soal ke opsi yang dipilih (soal belum dijawab tidak punya entri). */
  answers: Record<string, Opsi>
}

function draftKey(code: string, userId: string): string {
  return `lolosin:session-draft:${code.toUpperCase()}:${userId}`
}

function pointerKey(userId: string): string {
  return `lolosin:session-draft-aktif:${userId}`
}

const OPSI_SET: ReadonlySet<string> = new Set(['A', 'B', 'C', 'D', 'E'])
const ROLE_SET: ReadonlySet<string> = new Set(['player', 'host'])

/** Tulis draf sesi + penunjuk sesi aktif. Kegagalan simpan tidak melempar error. */
export function saveSessionDraft(draft: SessionDraft): void {
  try {
    sessionStorage.setItem(
      draftKey(draft.code, draft.userId),
      JSON.stringify(draft),
    )
    sessionStorage.setItem(pointerKey(draft.userId), draft.code.toUpperCase())
  } catch {
    // sessionStorage penuh / tidak tersedia: sesi tetap jalan dari
    // state memori, hanya tidak bisa dipulihkan sesudah refresh.
  }
}

/** Kode sesi aktif terakhir milik pengguna ini, atau null bila tidak ada. */
export function loadActiveSessionCode(userId: string): string | null {
  try {
    const code = sessionStorage.getItem(pointerKey(userId))
    return code && code.length > 0 ? code : null
  } catch {
    return null
  }
}

/**
 * Baca + validasi draf untuk kode sesi dan pengguna yang diminta.
 * Mengembalikan null bila tidak ada, rusak, atau pemiliknya beda.
 * Validasi ketat karena isi sessionStorage bisa berasal dari versi
 * aplikasi lain: kode dan userId di isi harus cocok dengan kunci.
 */
export function loadSessionDraft(
  code: string,
  userId: string,
): SessionDraft | null {
  let raw: string | null
  try {
    raw = sessionStorage.getItem(draftKey(code, userId))
  } catch {
    return null
  }
  if (!raw) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null) return null
  const d = parsed as Record<string, unknown>
  if (d.version !== 1) return null
  if (typeof d.code !== 'string' || d.code.toUpperCase() !== code.toUpperCase())
    return null
  if (d.userId !== userId) return null
  if (typeof d.role !== 'string' || !ROLE_SET.has(d.role)) return null

  const answers: Record<string, Opsi> = {}
  if (typeof d.answers === 'object' && d.answers !== null) {
    for (const [id, opsi] of Object.entries(d.answers)) {
      if (typeof opsi === 'string' && OPSI_SET.has(opsi)) {
        answers[id] = opsi as Opsi
      }
    }
  }
  return {
    version: 1,
    code: d.code.toUpperCase(),
    userId,
    role: d.role as SessionDraftRole,
    answers,
  }
}

/**
 * Hapus draf satu sesi milik satu pengguna. Penunjuk sesi aktif
 * ikut dibersihkan bila masih menunjuk ke sesi ini.
 */
export function clearSessionDraft(code: string, userId: string): void {
  try {
    sessionStorage.removeItem(draftKey(code, userId))
    if (loadActiveSessionCode(userId)?.toUpperCase() === code.toUpperCase()) {
      sessionStorage.removeItem(pointerKey(userId))
    }
  } catch {
    // Abaikan: tidak ada yang perlu dibersihkan bila storage mati.
  }
}
