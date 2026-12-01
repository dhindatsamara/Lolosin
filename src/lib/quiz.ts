/**
 * Mesin kuis Lolosin: pemilihan soal drill & tryout, dan penskoran.
 *
 * Semua pool berasal dari `getQuestions()`. Soal tanpa kunci sudah
 * dikecualikan di lapisan itu.
 *
 * Penskoran tryout mini (30 soal, maks 50 per bagian):
 * - TWK/TIU: jawaban benar = 5 poin, salah/kosong = 0.
 * - TKP: nilai = bobot opsi (1–5). Kalau bobot tidak ada, fallback:
 *   opsi terbaik (kunci) = 5, opsi lain = 1, kosong = 0.
 *
 * Simulasi CAT lengkap (110 soal, 100 menit) memakai aturan penskoran
 * yang sama, tapi skornya sudah skala asli CAT (maks 150/175/225) dan
 * lulusnya dinilai langsung dengan passing grade asli, tanpa penskalaan.
 *
 * Passing grade mini diturunkan proporsional dari passing grade asli
 * (KepmenPANRB 674/2026: TWK 65/150, TIU 80/175, TKP 166/225):
 * - TWK: 65/150 × 50 ≈ 21,7 → 22
 * - TIU: 80/175 × 50 ≈ 22,9 → 23
 * - TKP: 166/225 × 50 ≈ 36,9 → 37
 * Lulus keseluruhan = ketiga bagian lulus.
 */
import {
  getQuestions,
  MATERI_LIST,
  type Materi,
  type Opsi,
  type Question,
} from './questions'
import type { TryoutRecord } from './store'

/* ------------------------------------------------------------------ */
/* Konstanta (diekspor agar halaman UI memakai nilai yang sama)         */
/* ------------------------------------------------------------------ */

/** Jumlah soal per bagian dalam satu tryout mini. */
export const TRYOUT_QUESTIONS_PER_SECTION = 10
/** Total soal tryout mini (10 TWK + 10 TIU + 10 TKP). */
export const TRYOUT_TOTAL_QUESTIONS = 30
/** Batas waktu tryout mini. */
export const TRYOUT_TIME_LIMIT_MINUTES = 27
export const TRYOUT_TIME_LIMIT_SECONDS = TRYOUT_TIME_LIMIT_MINUTES * 60
/** Jumlah soal per bagian dalam satu simulasi CAT lengkap. */
export const SIMULASI_QUESTIONS_PER_SECTION: Record<Materi, number> = {
  TWK: 30,
  TIU: 35,
  TKP: 45,
}
/** Total soal simulasi CAT lengkap (30 TWK + 35 TIU + 45 TKP). */
export const SIMULASI_TOTAL_QUESTIONS = 110
/** Batas waktu simulasi CAT lengkap. */
export const SIMULASI_TIME_LIMIT_MINUTES = 100
export const SIMULASI_TIME_LIMIT_SECONDS = SIMULASI_TIME_LIMIT_MINUTES * 60
/** Jumlah soal default satu sesi drill. */
export const DRILL_DEFAULT_COUNT = 10
/** Skor maksimum per bagian dalam skala mini. */
export const TRYOUT_MAX_PER_SECTION = 50
/** Passing grade mini per bagian (skala maks 50). */
export const TRYOUT_PASSING_MINI: Record<Materi, number> = {
  TWK: 22,
  TIU: 23,
  TKP: 37,
}
/** Faktor penskalaan skor mini → skor skala asli CAT. */
export const TRYOUT_SCALE_TO_ORIGINAL: Record<Materi, number> = {
  TWK: 3,
  TIU: 3.5,
  TKP: 4.5,
}
/** Passing grade asli CAT (KepmenPANRB 674/2026). */
export const ORIGINAL_PASSING: Record<Materi, number> = {
  TWK: 65,
  TIU: 80,
  TKP: 166,
}
/** Skor maksimum asli CAT per bagian. */
export const ORIGINAL_MAX: Record<Materi, number> = {
  TWK: 150,
  TIU: 175,
  TKP: 225,
}
/** Poin jawaban benar TWK/TIU. */
export const TWK_TIU_CORRECT_POINTS = 5
/** Fallback TKP tanpa bobot: opsi terbaik. */
export const TKP_FALLBACK_CORRECT = 5
/** Fallback TKP tanpa bobot: opsi lain. */
export const TKP_FALLBACK_WRONG = 1

/* ------------------------------------------------------------------ */
/* Tipe                                                                */
/* ------------------------------------------------------------------ */

/**
 * Mode tryout: mini (30 soal), simulasi CAT lengkap event mingguan
 * (110 soal, 'full' = Tryout Akbar), atau simulasi CAT lengkap
 * latihan khusus admin (110 soal, 'simulasi', v2.15.13). 'full' dan
 * 'simulasi' sama-sama skala asli; bedanya hanya jalur masuk dan
 * pencatatan: 'full' masuk leaderboard + pengumuman pemenang,
 * 'simulasi' tidak.
 */
export type TryoutMode = 'mini' | 'full' | 'simulasi'

/** True untuk mode berskala asli CAT (110 soal): 'full' dan 'simulasi'. */
export function isFullScaleMode(mode: TryoutMode): boolean {
  return mode !== 'mini'
}

/** Jawaban pengguna: id soal → opsi yang dipilih. */
export type TryoutAnswers = Record<string, Opsi>

export interface DrillPick {
  questions: Question[]
  /** `true` bila pool soal baru habis sehingga ada soal lama yang dirotasi. */
  rotated: boolean
}

export interface TryoutPick {
  questions: Question[]
  /** `true` bila ada bagian yang pool soal barunya habis. */
  rotated: boolean
}

export interface TryoutScore {
  /** Mode tryout: 'mini' atau simulasi lengkap 'full'. */
  mode: TryoutMode
  /** Skor per bagian: mini maks 50, simulasi maks asli (150/175/225). */
  scores: Record<Materi, number>
  /** Skor terskala ke nilai asli CAT (simulasi: sama dengan `scores`). */
  scaled: Record<Materi, number>
  /** Lulus per bagian (mini: passing grade mini, simulasi: passing asli). */
  passed: Record<Materi, boolean>
  /** Lulus keseluruhan: ketiga bagian lulus. */
  passedOverall: boolean
  /** Jumlah jawaban benar (TKP: opsi terbaik) per bagian. Opsional saat skor direkonstruksi dari riwayat lama. */
  correct?: Record<Materi, number>
  /** Total skor (mini maks 150, simulasi maks 550). */
  total: number
  /** Total skor terskala (maks 550; simulasi: sama dengan `total`). */
  scaledTotal: number
}

/* ------------------------------------------------------------------ */
/* Util                                                                */
/* ------------------------------------------------------------------ */

/** Daftar huruf opsi lengkap (A–E). */
export const OPSI_LIST: Opsi[] = ['A', 'B', 'C', 'D', 'E']

/**
 * Opsi yang punya isi (teksnya bukan kosong/whitespace), urutan huruf
 * tetap A–E. Dipakai di SATU tempat (QuestionCard) untuk menyembunyikan
 * opsi kosong di drill, ulas, dan tryout, jadi soal 4 opsi hanya
 * menampilkan 4 tombol. Ini hanya filter tampilan: huruf kunci dan
 * pemetaan bobot TKP tidak berubah.
 */
export function visibleOptions(question: Question): Opsi[] {
  return OPSI_LIST.filter((opsi) => {
    // Bank soal berisi entri pilihan null/undefined (519 soal, mis. opsi E
    // tidak ada): tanpa cek tipe, .trim() melempar dan halaman jadi blank.
    const teks = question.pilihan[opsi]
    return typeof teks === 'string' && teks.trim().length > 0
  })
}

/** Acak (Fisher–Yates), mengembalikan array baru. */
export function shuffle<T>(items: readonly T[]): T[] {
  const arr = [...items]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const tmp = arr[i]
    arr[i] = arr[j]
    arr[j] = tmp
  }
  return arr
}

function toSeenSet(seenIds: Iterable<string>): ReadonlySet<string> {
  return seenIds instanceof Set ? seenIds : new Set(seenIds)
}

/**
 * Urutan id soal yang sudah dilihat, pertama dilihat dulu. Array
 * dipertahankan apa adanya (store menyimpan seenQuestionIds urut
 * pertama dilihat); Set diubah jadi array dengan urutan sisipannya.
 */
function toSeenOrder(seenIds: Iterable<string>): readonly string[] {
  return Array.isArray(seenIds) ? seenIds : [...seenIds]
}

/**
 * Ambil `n` soal dari pool: utamakan yang belum dilihat; kalau soal baru
 * tidak cukup, lengkapi dengan soal lama dan tandai `rotated`.
 *
 * Aturan daur ulang (v2.11, keputusan Dhinda 2026-11-19): soal lama
 * diambil urut, BUKAN acak: (1) yang pernah dijawab salah dulu
 * (ada di `wrongIds`, nyambung ke antrean ulas spaced repetition),
 * (2) di dalam tiap kelompok, yang terlama dilihat dulu (indeks
 * terkecil di `seenOrder`, yaitu urutan pertama kali soal itu
 * dilihat). Jadi pengulangan selalu mengarah ke soal yang paling
 * layak diulas, bukan soal sembarang.
 */
function pickFromPool(
  pool: Question[],
  n: number,
  seenOrder: readonly string[],
  wrongIds: ReadonlySet<string>,
): DrillPick {
  const seen = new Set(seenOrder)
  const unseen = shuffle(pool.filter((q) => !seen.has(q.id)))
  if (unseen.length >= n) {
    return { questions: unseen.slice(0, n), rotated: false }
  }
  const seenIndex = new Map<string, number>()
  seenOrder.forEach((id, i) => {
    if (!seenIndex.has(id)) seenIndex.set(id, i)
  })
  const seenPool = pool
    .filter((q) => seen.has(q.id))
    .sort((a, b) => {
      const aWrong = wrongIds.has(a.id) ? 0 : 1
      const bWrong = wrongIds.has(b.id) ? 0 : 1
      if (aWrong !== bWrong) return aWrong - bWrong
      const aIdx = seenIndex.get(a.id) ?? Number.MAX_SAFE_INTEGER
      const bIdx = seenIndex.get(b.id) ?? Number.MAX_SAFE_INTEGER
      return aIdx - bIdx
    })
  return { questions: [...unseen, ...seenPool].slice(0, n), rotated: true }
}

/* ------------------------------------------------------------------ */
/* Pemilihan soal                                                      */
/* ------------------------------------------------------------------ */

/**
 * Pilih soal untuk satu sesi drill.
 * @param materi - TWK | TIU | TKP
 * @param subtopik - subtopik tertentu, atau null untuk semua subtopik
 * @param n - jumlah soal (default 10)
 * @param seenIds - id soal yang sudah pernah dilihat, urut pertama
 *   dilihat dulu (dipakai aturan daur ulang: terlama dulu)
 * @param wrongIds - id soal yang pernah dijawab salah (dipakai
 *   aturan daur ulang: yang pernah salah didahulukan)
 */
export function pickDrillQuestions(
  materi: Materi,
  subtopik: string | null,
  n: number = DRILL_DEFAULT_COUNT,
  seenIds: Iterable<string> = [],
  wrongIds: Iterable<string> = [],
): DrillPick {
  const pool = getQuestions(materi, subtopik)
  return pickFromPool(
    pool,
    n,
    toSeenOrder(seenIds),
    toSeenSet(wrongIds),
  )
}

/* ------------------------------------------------------------------ */
/* Kuota subtopik TIU untuk tryout (bankfix6, v2.15.7)                 */
/* ------------------------------------------------------------------ */

/**
 * Kisi-kisi KepmenPANRB 674/2026 mencantumkan penalaran induktif
 * (verbal) dan penalaran matriks (figural) secara eksplisit, sedangkan
 * analogi kata tidak lagi disebut. Sampling uniform murni membuat
 * komposisi tryout mengikuti porsi pool apa adanya (sesudah bankfix6:
 * induktif 199/3.979 = 5,0%, matriks 40/3.979 = 1,0%, analogi
 * 448/3.979 = 11,3%), sehingga matriks praktis tidak pernah muncul
 * (ekspektasi 0,35 soal per Akbar) dan analogi justru mendominasi
 * kelompok verbal (ekspektasi 3,9 soal per Akbar).
 *
 * Kuota di bawah menyeimbangkan komposisi ke arah penekanan
 * kisi-kisi, tanpa mengarang proporsi resmi (Kepmen tidak menetapkan
 * jumlah soal per subtopik):
 * - Akbar (35 TIU): induktif minimal 3 (8,6%), matriks minimal 2
 *   (5,7%; ia memikul hampir seluruh wakil figural karena pool
 *   'Figural' lama tinggal 12 soal), analogi maksimal 2.
 * - Kilat (10 TIU): induktif minimal 1, matriks minimal 1,
 *   analogi maksimal 1.
 * Minimum adalah LANTAI, bukan plafon: sisa slot diisi dari seluruh
 * pool non-analogi (termasuk sisa induktif/matriks), baru kemudian
 * analogi sampai cap-nya, dan terakhir (hanya bila pool nyaris habis)
 * sisa pool apa pun, supaya jumlah soal tidak pernah kurang.
 * Kuota hanya berlaku di tryout; drill per topik (pickDrillQuestions)
 * tidak berubah. TWK dan TKP tetap uniform.
 */
const TIU_KEY_INDUKTIF = 'penalaran induktif'
const TIU_KEY_MATRIKS = 'penalaran matriks'
const TIU_KEYS_ANALOGI: ReadonlySet<string> = new Set([
  'analogi verbal',
  'analogi pasangan kata',
  'analogi kalimat',
])

interface TiuQuota {
  induktifMin: number
  matriksMin: number
  analogiMax: number
}

const TIU_QUOTA_FULL: TiuQuota = { induktifMin: 3, matriksMin: 2, analogiMax: 2 }
const TIU_QUOTA_MINI: TiuQuota = { induktifMin: 1, matriksMin: 1, analogiMax: 1 }

function topicKeyOf(q: Question): string {
  return q.subtopik.toLowerCase().trim()
}

/**
 * Pilih soal TIU untuk tryout dengan kuota subtopik (lihat komentar
 * TIU_QUOTA di atas). Memakai ulang pickFromPool per kelompok supaya
 * aturan anti-ulang (belum dilihat dulu, daur ulang salah-dulu) tetap
 * berlaku di dalam setiap kelompok.
 */
function pickTryoutTiu(
  n: number,
  seenOrder: readonly string[],
  wrongIds: ReadonlySet<string>,
  quota: TiuQuota,
): DrillPick {
  const pool = getQuestions('TIU')
  const picked: Question[] = []
  const pickedIds = new Set<string>()
  let rotated = false
  const take = (sub: Question[], count: number) => {
    if (count <= 0) return
    const fresh = sub.filter((q) => !pickedIds.has(q.id))
    if (fresh.length === 0) return
    const p = pickFromPool(fresh, count, seenOrder, wrongIds)
    for (const q of p.questions) {
      picked.push(q)
      pickedIds.add(q.id)
    }
    rotated = rotated || p.rotated
  }
  take(pool.filter((q) => topicKeyOf(q) === TIU_KEY_MATRIKS), quota.matriksMin)
  take(pool.filter((q) => topicKeyOf(q) === TIU_KEY_INDUKTIF), quota.induktifMin)
  take(pool.filter((q) => !TIU_KEYS_ANALOGI.has(topicKeyOf(q))), n - picked.length)
  take(
    pool.filter((q) => TIU_KEYS_ANALOGI.has(topicKeyOf(q))),
    Math.min(quota.analogiMax, n - picked.length),
  )
  // Fallback terakhir: pool non-analogi + analogi di bawah cap belum
  // cukup (hanya mungkin bila pool TIU nyaris habis), ambil sisa apa
  // pun supaya jumlah soal tryout tidak pernah kurang.
  take(pool, n - picked.length)
  return { questions: shuffle(picked), rotated }
}

/**
 * Pilih soal tryout: mini 30 soal (10 TWK + 10 TIU + 10 TKP) atau
 * simulasi lengkap 110 soal (30 TWK + 35 TIU + 45 TKP), urutan per bagian.
 * Mengutamakan soal yang belum dilihat di tiap bagian.
 * Bagian TIU memakai kuota subtopik (pickTryoutTiu); TWK/TKP uniform.
 * @param mode - 'mini' (default) atau 'full'
 * @param wrongIds - id soal yang pernah dijawab salah (aturan daur
 *   ulang v2.11: yang pernah salah didahulukan saat soal baru habis)
 */
export function pickTryoutQuestions(
  seenIds: Iterable<string> = [],
  mode: TryoutMode = 'mini',
  wrongIds: Iterable<string> = [],
): TryoutPick {
  const seenOrder = toSeenOrder(seenIds)
  const wrong = toSeenSet(wrongIds)
  const questions: Question[] = []
  let rotated = false
  for (const materi of MATERI_LIST) {
    const n = isFullScaleMode(mode)
      ? SIMULASI_QUESTIONS_PER_SECTION[materi]
      : TRYOUT_QUESTIONS_PER_SECTION
    const pick =
      materi === 'TIU'
        ? pickTryoutTiu(n, seenOrder, wrong, isFullScaleMode(mode) ? TIU_QUOTA_FULL : TIU_QUOTA_MINI)
        : pickFromPool(getQuestions(materi), n, seenOrder, wrong)
    questions.push(...pick.questions)
    rotated = rotated || pick.rotated
  }
  return { questions, rotated }
}

/* ------------------------------------------------------------------ */
/* Penskoran                                                           */
/* ------------------------------------------------------------------ */

/** Skor satu soal untuk satu jawaban (`undefined` = tidak dijawab → 0). */
export function scoreQuestion(
  question: Question,
  answer: Opsi | undefined,
): number {
  if (answer === undefined) return 0
  if (question.materi === 'TKP') {
    const bobot = question.bobot?.[answer]
    if (typeof bobot === 'number') {
      return Math.min(5, Math.max(1, bobot))
    }
    return answer === question.kunci ? TKP_FALLBACK_CORRECT : TKP_FALLBACK_WRONG
  }
  return answer === question.kunci ? TWK_TIU_CORRECT_POINTS : 0
}

/**
 * Nilai satu set jawaban tryout.
 * - Mini (default): skor maks 50 per bagian, diskalakan ke nilai asli,
 *   lulus per bagian vs passing grade mini.
 * - Simulasi ('full'): skor sudah skala asli (maks 150/175/225),
 *   `scaled` sama dengan `scores`, lulus vs passing grade asli.
 */
export function scoreTryout(
  questions: readonly Question[],
  answers: TryoutAnswers,
  mode: TryoutMode = 'mini',
): TryoutScore {
  const scores: Record<Materi, number> = { TWK: 0, TIU: 0, TKP: 0 }
  const correct: Record<Materi, number> = { TWK: 0, TIU: 0, TKP: 0 }

  for (const q of questions) {
    const answer = answers[q.id]
    scores[q.materi] += scoreQuestion(q, answer)
    if (answer !== undefined && answer === q.kunci) {
      correct[q.materi] += 1
    }
  }

  const full = isFullScaleMode(mode)
  const scaled: Record<Materi, number> = full
    ? { ...scores }
    : {
        TWK: scores.TWK * TRYOUT_SCALE_TO_ORIGINAL.TWK,
        TIU: scores.TIU * TRYOUT_SCALE_TO_ORIGINAL.TIU,
        TKP: scores.TKP * TRYOUT_SCALE_TO_ORIGINAL.TKP,
      }
  const passing = full ? ORIGINAL_PASSING : TRYOUT_PASSING_MINI
  const passed: Record<Materi, boolean> = {
    TWK: scores.TWK >= passing.TWK,
    TIU: scores.TIU >= passing.TIU,
    TKP: scores.TKP >= passing.TKP,
  }

  return {
    mode,
    scores,
    scaled,
    passed,
    passedOverall: passed.TWK && passed.TIU && passed.TKP,
    correct,
    total: scores.TWK + scores.TIU + scores.TKP,
    scaledTotal: scaled.TWK + scaled.TIU + scaled.TKP,
  }
}

/**
 * Rekonstruksi TryoutScore dari satu entri riwayat (tanpa breakdown soal).
 * Rekaman simulasi ('full') memakai skor mentah tanpa skala + passing
 * grade asli; rekaman mini atau lama (tanpa mode) diskalakan seperti dulu.
 */
export function scoreFromRecord(record: TryoutRecord): TryoutScore {
  const mode: TryoutMode = record.mode ?? 'mini'
  const full = isFullScaleMode(mode)
  const scores: Record<Materi, number> = {
    TWK: record.twk,
    TIU: record.tiu,
    TKP: record.tkp,
  }
  const scaled: Record<Materi, number> = full
    ? { ...scores }
    : {
        TWK: record.twk * TRYOUT_SCALE_TO_ORIGINAL.TWK,
        TIU: record.tiu * TRYOUT_SCALE_TO_ORIGINAL.TIU,
        TKP: record.tkp * TRYOUT_SCALE_TO_ORIGINAL.TKP,
      }
  const passing = full ? ORIGINAL_PASSING : TRYOUT_PASSING_MINI
  const passed: Record<Materi, boolean> = {
    TWK: record.twk >= passing.TWK,
    TIU: record.tiu >= passing.TIU,
    TKP: record.tkp >= passing.TKP,
  }
  return {
    mode,
    scores,
    scaled,
    passed,
    passedOverall: record.passed,
    correct: record.correct,
    total: record.twk + record.tiu + record.tkp,
    scaledTotal: scaled.TWK + scaled.TIU + scaled.TKP,
  }
}
