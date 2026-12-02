/**
 * Draf sesi tryout anti-refresh (v2.43, Paket B audit refresh
 * 2 Des 2026 item 7): sesi tryout yang sedang berjalan (Kilat mini,
 * Akbar full 110 soal, Simulasi CAT) dulu murni useState di
 * TryoutPage, jadi satu refresh menghapus seluruh pengerjaan.
 *
 * Draf disimpan di sessionStorage (bukan localStorage) supaya mati
 * bersama tab, sama seperti draf arena battle v2.42. Isinya:
 * - daftar id soal terpilih (urutan pengerjaan),
 * - jawaban dan daftar soal yang ditandai ragu-ragu,
 * - posisi soal terakhir,
 * - tenggat waktu ABSOLUT (epoch ms): sisa waktu saat pemulihan
 *   dihitung dari tenggat ini, bukan mengulang waktu penuh.
 *
 * Draf terikat ke mode DAN pengguna: kunci memuat mode + identitas
 * pengguna (id user bila login, penanda 'tamu' bila tidak), dan isi
 * draf ikut mencatat keduanya. Pemulihan hanya terjadi bila mode
 * dan pengguna cocok persis, jadi draf satu mode tidak bocor ke
 * mode lain dan draf satu akun tidak kebaca akun lain di tab sama.
 *
 * Draf ditulis saat sesi mulai dan setiap jawaban / keraguan /
 * posisi berubah, lalu dihapus saat sesi selesai (finish) atau
 * dibatalkan secara eksplisit.
 */
import type { Opsi } from './questions'
import { getQuestionById, type Question } from './questions'
import type { TryoutAnswers, TryoutMode } from './quiz'

/** Penanda identitas untuk pengguna yang belum login. */
export const GUEST_USER_KEY = 'tamu'

/** Identitas pemilik draf: id user bila login, penanda tamu bila tidak. */
export function tryoutUserKey(userId: string | null | undefined): string {
  return userId ?? GUEST_USER_KEY
}

function draftKey(mode: TryoutMode, userKey: string): string {
  return `lolosin:tryout-draft:${mode}:${userKey}`
}

/** Bentuk draf sesi tryout yang tersimpan di sessionStorage. */
export interface TryoutDraft {
  version: 1
  /** Mode sesi pemilik draf (harus sama dengan kunci). */
  mode: TryoutMode
  /** Identitas pemilik draf (harus sama dengan kunci). */
  userKey: string
  /** Id soal berurutan sesuai urutan pengerjaan. */
  questionIds: string[]
  /** Id soal ke opsi yang dipilih (soal kosong tidak punya entri). */
  answers: TryoutAnswers
  /** Id soal yang ditandai ragu-ragu. */
  doubted: string[]
  /** Posisi soal terakhir yang dibuka (indeks 0-based). */
  currentIndex: number
  /** True bila bank soal sempat berputar (soal mulai mengulang). */
  rotated: boolean
  /** Tenggat waktu absolut sesi (epoch ms). */
  deadlineEpoch: number
  /** Waktu sesi mulai (epoch ms), untuk catatan. */
  startedAtEpoch: number
}

const OPSI_SET: ReadonlySet<string> = new Set(['A', 'B', 'C', 'D', 'E'])
const MODE_SET: ReadonlySet<string> = new Set(['mini', 'full', 'simulasi'])

/** Tulis draf sesi berjalan. Kegagalan simpan tidak melempar error. */
export function saveTryoutDraft(draft: TryoutDraft): void {
  try {
    sessionStorage.setItem(
      draftKey(draft.mode, draft.userKey),
      JSON.stringify(draft),
    )
  } catch {
    // sessionStorage penuh / tidak tersedia: sesi tetap jalan dari
    // state memori, hanya tidak bisa dipulihkan sesudah refresh.
  }
}

/** Hapus draf satu mode milik satu pengguna (selesai / batal). */
export function clearTryoutDraft(mode: TryoutMode, userKey: string): void {
  try {
    sessionStorage.removeItem(draftKey(mode, userKey))
  } catch {
    // Abaikan: tidak ada yang perlu dibersihkan bila storage mati.
  }
}

/**
 * Baca + validasi draf untuk mode dan pengguna yang diminta.
 * Mengembalikan null bila tidak ada, rusak, atau pemiliknya beda.
 * Validasi ketat karena isi sessionStorage bisa berasal dari versi
 * aplikasi lain: mode dan userKey di isi harus cocok dengan kunci,
 * semua id soal harus masih ada di bank, dan tenggat harus angka.
 */
export function loadTryoutDraft(
  mode: TryoutMode,
  userKey: string,
): TryoutDraft | null {
  let raw: string | null
  try {
    raw = sessionStorage.getItem(draftKey(mode, userKey))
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
  if (d.mode !== mode || !MODE_SET.has(d.mode as string)) return null
  if (d.userKey !== userKey) return null
  if (!Array.isArray(d.questionIds) || d.questionIds.length === 0) return null
  if (!d.questionIds.every((id) => typeof id === 'string')) return null
  if (typeof d.deadlineEpoch !== 'number' || !Number.isFinite(d.deadlineEpoch))
    return null
  if (typeof d.startedAtEpoch !== 'number' || !Number.isFinite(d.startedAtEpoch))
    return null

  const answers: TryoutAnswers = {}
  if (typeof d.answers === 'object' && d.answers !== null) {
    for (const [id, opsi] of Object.entries(d.answers)) {
      if (typeof opsi === 'string' && OPSI_SET.has(opsi)) {
        answers[id] = opsi as Opsi
      }
    }
  }
  const doubted = Array.isArray(d.doubted)
    ? d.doubted.filter((id): id is string => typeof id === 'string')
    : []
  const currentIndex =
    typeof d.currentIndex === 'number' && Number.isFinite(d.currentIndex)
      ? Math.min(
          Math.max(0, Math.floor(d.currentIndex)),
          d.questionIds.length - 1,
        )
      : 0
  return {
    version: 1,
    mode,
    userKey,
    questionIds: d.questionIds as string[],
    answers,
    doubted,
    currentIndex,
    rotated: d.rotated === true,
    deadlineEpoch: d.deadlineEpoch,
    startedAtEpoch: d.startedAtEpoch,
  }
}

/**
 * Susun ulang daftar soal dari id di draf. Mengembalikan null bila
 * ada id yang sudah tidak ada di bank (bank berubah di tengah sesi:
 * draf tidak bisa dipercaya lagi, lebih aman dibuang).
 */
export function questionsFromDraft(draft: TryoutDraft): Question[] | null {
  const questions: Question[] = []
  for (const id of draft.questionIds) {
    const q = getQuestionById(id)
    if (!q) return null
    questions.push(q)
  }
  return questions
}
