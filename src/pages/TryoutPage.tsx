import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  MATERI_LIST,
  MATERI_META,
  type Materi,
  type Opsi,
  type Question,
} from '../lib/questions'
import {
  ORIGINAL_MAX,
  ORIGINAL_PASSING,
  pickTryoutQuestions,
  scoreFromRecord,
  scoreTryout,
  SIMULASI_TIME_LIMIT_MINUTES,
  SIMULASI_TIME_LIMIT_SECONDS,
  SIMULASI_TOTAL_QUESTIONS,
  TKP_FALLBACK_CORRECT,
  TKP_FALLBACK_WRONG,
  TRYOUT_MAX_PER_SECTION,
  TRYOUT_PASSING_MINI,
  TRYOUT_QUESTIONS_PER_SECTION,
  TRYOUT_SCALE_TO_ORIGINAL,
  TRYOUT_TIME_LIMIT_MINUTES,
  TRYOUT_TIME_LIMIT_SECONDS,
  TRYOUT_TOTAL_QUESTIONS,
  TWK_TIU_CORRECT_POINTS,
  type TryoutAnswers,
  type TryoutMode,
} from '../lib/quiz'
import { useAuthUser } from '../lib/auth'
import { getAdminStatus } from '../lib/admin'
import {
  clearTryoutDraft,
  loadTryoutDraft,
  questionsFromDraft,
  saveTryoutDraft,
  tryoutUserKey,
} from '../lib/tryout-draft'
import { buildAttempt, reconstructAttempt } from '../lib/attempts'
import {
  getStore,
  markSeen,
  useStore,
  XP_SIMULASI_COMPLETE,
  XP_TRYOUT_COMPLETE,
  type TryoutRecord,
} from '../lib/store'
import {
  completeTryout,
  recordDailyActivity,
} from '../lib/gamification'
import { recordAnswer } from '../lib/review'
import { isSupabaseConfigured } from '../lib/supabase'
import {
  submitTryoutResult,
  type LeaderboardSubmitStatus,
} from '../lib/leaderboard'
import {
  eventWindowOfWeek,
  fetchMyAkbarRank,
  formatEventLabel,
  FREE_AKBAR_LIMIT,
  isEventWindowOpen,
  nextEventStart,
  type EventRank,
  type TryoutAkbarWindow,
} from '../lib/tryoutAkbar'
import {
  checkTryoutAccess,
  FREE_KILAT_LIMIT_MONTH,
  type TryoutAccess,
} from '../lib/tryoutLimits'
import { cx } from '../lib/utils'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { GuestProgressWarning } from '../components/GuestProgressWarning'
import { ConfirmModal } from '../components/quiz/ConfirmModal'
import { QuestionCard } from '../components/quiz/QuestionCard'
import { TimerDisplay } from '../components/quiz/TimerDisplay'
import { TryoutPalette } from '../components/quiz/TryoutPalette'
import { MobileQuestionNav } from '../components/quiz/MobileQuestionNav'
import { useSessionNav } from '../lib/focusNav'
import {
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  HandshakeIcon,
  InfoIcon,
  TrophyIcon,
  XIcon,
  ZapIcon,
} from '../components/icons'
import { MateriMotifMini } from '../components/motifs'
import type {
  TryoutHistoryRefState,
  TryoutResultState,
} from './TryoutHasilPage'

/** Ikon bendera kecil (gaya garis Lucide) untuk tombol ragu-ragu. */
function FlagIcon({ width = 24, height = 24 }: { width?: number; height?: number }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={width}
      height={height}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
      <line x1="4" x2="4" y1="22" y2="15" />
    </svg>
  )
}

const MATERI_TONE = { TWK: 'twk', TIU: 'tiu', TKP: 'tkp' } as const

/** Warna motif mini per subtes di kartu passing grade. */
const MATERI_WATERMARK = {
  TWK: 'text-twk',
  TIU: 'text-tiu',
  TKP: 'text-tkp',
} as const

type Mode = 'info' | 'running'

/** Label mode yang tampil di kartu pilihan dan header sesi jalan. */
const MODE_LABEL: Record<TryoutMode, string> = {
  mini: 'Tryout kilat',
  full: 'Tryout Akbar',
  simulasi: 'Simulasi CAT',
}

/** Label mode di tengah kalimat. */
const MODE_LABEL_KALIMAT: Record<TryoutMode, string> = {
  mini: 'tryout kilat',
  full: 'tryout akbar',
  simulasi: 'simulasi CAT',
}

/** Label mode di riwayat (sama dengan label mode di kartu). */
const HISTORY_LABEL: Record<TryoutMode, string> = {
  mini: 'Tryout kilat',
  full: 'Tryout Akbar',
  simulasi: 'Simulasi CAT',
}

/** Filter daftar riwayat: semua, atau satu mode saja. */
type HistoryFilter = 'semua' | TryoutMode

/** Pilihan chip filter riwayat (v2.12.1). */
const HISTORY_FILTERS: { value: HistoryFilter; label: string }[] = [
  { value: 'semua', label: 'Semua' },
  { value: 'full', label: 'Tryout Akbar' },
  { value: 'mini', label: 'Tryout Kilat' },
]

/** Total maksimum satu mode: 150 untuk mini, 550 untuk skala asli. */
const MODE_MAX_TOTAL: Record<TryoutMode, number> = {
  mini: TRYOUT_MAX_PER_SECTION * 3,
  full:
    ORIGINAL_MAX.TWK + ORIGINAL_MAX.TIU + ORIGINAL_MAX.TKP,
  simulasi:
    ORIGINAL_MAX.TWK + ORIGINAL_MAX.TIU + ORIGINAL_MAX.TKP,
}

function timeLimitSeconds(mode: TryoutMode): number {
  return mode !== 'mini'
    ? SIMULASI_TIME_LIMIT_SECONDS
    : TRYOUT_TIME_LIMIT_SECONDS
}

function xpForMode(mode: TryoutMode): number {
  return mode !== 'mini' ? XP_SIMULASI_COMPLETE : XP_TRYOUT_COMPLETE
}

/** Mode satu entri riwayat; riwayat lama (tanpa field mode) = mini. */
function recordMode(record: TryoutRecord): TryoutMode {
  return record.mode ?? 'mini'
}

/**
 * State halaman hasil untuk satu entri riwayat (v2.12.1). Bila
 * jawaban attempt tersimpan lokal dan semua soalnya masih ada di
 * bank, kembalikan state penuh (breakdown langsung tampil). Bila
 * tidak, kembalikan state referensi: halaman hasil mengambil
 * jawabannya dari server (Akbar, kolom `answers`) atau tampil skor
 * saja (attempt lama). `finishedAt` selalu tanggal selesai
 * attempt, supaya gating unlock Senin tetap berlaku.
 */
function historyResultState(
  record: TryoutRecord,
  eventRank?: EventRank | null,
): TryoutResultState | TryoutHistoryRefState {
  const score = scoreFromRecord(record)
  const rank = eventRank ?? undefined
  const rebuilt = record.attempt
    ? reconstructAttempt(record.attempt)
    : null
  if (rebuilt) {
    return {
      score,
      questions: rebuilt.questions,
      answers: rebuilt.answers,
      finishedAt: record.date,
      fromHistory: true,
      eventRank: rank,
    }
  }
  return {
    score,
    recordDate: record.date,
    fromHistory: true,
    eventRank: rank,
  }
}

/** Satu baris passing grade per bagian, dipakai kedua kelompok. */
function PassingCard({
  materi,
  passing,
  max,
  note,
}: {
  materi: Materi
  passing: number
  max: number
  note?: string
}) {
  return (
    <Card
      className={cx(
        'flex items-center justify-between gap-3 border-l-4 py-3',
        materi === 'TWK'
          ? 'border-l-twk'
          : materi === 'TIU'
            ? 'border-l-tiu'
            : 'border-l-tkp',
      )}
    >
      <div className="flex items-center gap-2">
        <Badge tone={MATERI_TONE[materi]}>{materi}</Badge>
        <MateriMotifMini
          materi={materi}
          className={MATERI_WATERMARK[materi]}
        />
        <span className="text-sm font-semibold">
          {MATERI_META[materi].nama}
        </span>
      </div>
      <p className="shrink-0 text-sm font-extrabold">
        ≥ {passing}
        <span className="ml-1 text-xs font-semibold text-ink/60">
          dari {max}
          {note ? `, ${note}` : ''}
        </span>
      </p>
    </Card>
  )
}

/** Satu kartu aturan main ala game: ikon + judul singkat + satu baris. */
function RuleCard({
  icon,
  title,
  children,
}: {
  icon: ReactNode
  title: string
  children: ReactNode
}) {
  return (
    <Card className="card-lift flex items-start gap-3 p-4">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-100 text-primary-700">
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-sm font-extrabold">{title}</p>
        <p className="mt-0.5 text-xs leading-relaxed font-medium text-ink/60">
          {children}
        </p>
      </div>
    </Card>
  )
}

/**
 * Halaman tryout: mode info (pilih tryout kilat, aturan, passing
 * grade, riwayat) dan mode jalan (timer, palet navigator, navigasi
 * bebas) dalam satu halaman. Tryout kilat (30 soal, 27 menit) bisa
 * dimulai langsung dari sini; mode full (110 soal, 100 menit) hanya
 * bisa dimulai lewat Tryout Akbar (halaman Akbar mengarahkan ke sini
 * dengan state startMode 'full'). Sesi jalan diparameterisasi dari
 * mode yang dipilih, tanpa duplikasi logika. Saat selesai, hasilnya
 * dikirim ke `/tryout/hasil`.
 */
export function TryoutPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { tryoutHistory } = useStore()
  const [mode, setMode] = useState<Mode>('info')
  const [startError, setStartError] = useState<string | null>(null)
  // Mode yang menunggu konfirmasi di modal "Mulai sekarang?".
  const [pendingMode, setPendingMode] = useState<TryoutMode | null>(null)
  // Penolakan batas gratis (v2.15.2): kartu kunci tampil di halaman
  // info bila user mengetuk Mulai tapi jatahnya sudah habis.
  const [limitBlock, setLimitBlock] = useState<TryoutAccess | null>(null)

  // Mulai otomatis dari halaman Tryout Akbar (v2.8): halaman Akbar
  // mengarahkan ke sini dengan state startMode 'full'. Modal
  // konfirmasi yang dibuka (bukan langsung mulai), supaya timer
  // tetap baru jalan setelah user mengetuk Mulai, sama seperti
  // alur mulai biasa. State dibersihkan supaya modal tidak muncul
  // lagi saat kembali ke halaman ini.
  const autoStartRef = useRef(false)
  // Permintaan mulai Simulasi CAT dari halaman khususnya (v2.15.13):
  // tidak langsung dibuka di sini, tapi menunggu hasil cek admin
  // (guard lapis kedua; guard utama di halaman /tryout/simulasi).
  const [simulasiRequested, setSimulasiRequested] = useState(false)
  useEffect(() => {
    if (autoStartRef.current) return
    const state = (location.state ?? {}) as { startMode?: unknown }
    if (
      state.startMode !== 'full' &&
      state.startMode !== 'mini' &&
      state.startMode !== 'simulasi'
    )
      return
    autoStartRef.current = true
    if (state.startMode === 'simulasi') {
      setSimulasiRequested(true)
    } else {
      setPendingMode(state.startMode)
    }
    navigate('/tryout', { replace: true })
  }, [location.state, navigate])

  // Peringkat per event Akbar (v2.12.1): untuk tiap minggu event
  // yang ada di riwayat, ambil peringkat user sekali lalu simpan
  // di state (key = ISO awal jendela event). Tamu / Supabase belum
  // aktif = tidak ada peringkat (riwayat Akbar butuh login).
  const { user, loading: authLoading } = useAuthUser()
  // Status admin (v2.15.13): hanya untuk kartu + guard Simulasi CAT.
  // Pengecekan tampilan saja, sama seperti panel admin: user lain
  // tidak melihat apa pun soal fitur ini.
  const [isAdmin, setIsAdmin] = useState(false)
  const [adminChecked, setAdminChecked] = useState(false)
  useEffect(() => {
    if (!user) {
      setIsAdmin(false)
      setAdminChecked(false)
      return
    }
    let cancelled = false
    void getAdminStatus(user.id).then((status) => {
      if (cancelled) return
      setIsAdmin(status.isAdmin)
      setAdminChecked(true)
    })
    return () => {
      cancelled = true
    }
  }, [user])
  // Buka modal Simulasi CAT hanya setelah cek admin selesai dan
  // terbukti admin; permintaan dari non-admin gugur diam-diam.
  useEffect(() => {
    if (!simulasiRequested || !adminChecked) return
    setSimulasiRequested(false)
    if (isAdmin) setPendingMode('simulasi')
  }, [simulasiRequested, adminChecked, isAdmin])
  const [eventRanks, setEventRanks] = useState<
    Map<string, EventRank | null>
  >(new Map())
  const fetchedWindowsRef = useRef<ReadonlySet<string>>(new Set())
  useEffect(() => {
    if (!user || !isSupabaseConfigured()) return
    const windows = new Map<string, TryoutAkbarWindow>()
    for (const record of tryoutHistory) {
      if ((record.mode ?? 'mini') !== 'full') continue
      const w = eventWindowOfWeek(new Date(record.date))
      windows.set(w.start.toISOString(), w)
    }
    const missing = [...windows.entries()].filter(
      ([key]) => !fetchedWindowsRef.current.has(key),
    )
    if (missing.length === 0) return
    let cancelled = false
    void (async () => {
      const next = new Map<string, EventRank | null>()
      for (const [key, w] of missing) {
        const rank = await fetchMyAkbarRank(w, user.id)
        if (cancelled) return
        next.set(key, rank)
      }
      fetchedWindowsRef.current = new Set([
        ...fetchedWindowsRef.current,
        ...missing.map(([key]) => key),
      ])
      setEventRanks((prev) => new Map([...prev, ...next]))
    })()
    return () => {
      cancelled = true
    }
  }, [tryoutHistory, user])

  // Filter daftar riwayat (v2.12.1): default semua. Chip Simulasi
  // CAT hanya untuk admin (v2.15.13), user lain tidak berubah.
  const [historyFilter, setHistoryFilter] =
    useState<HistoryFilter>('semua')
  const historyFilters: { value: HistoryFilter; label: string }[] =
    isAdmin
      ? [
          ...HISTORY_FILTERS,
          { value: 'simulasi', label: 'Simulasi CAT' },
        ]
      : HISTORY_FILTERS

  // State sesi jalan
  const [tryoutMode, setTryoutMode] = useState<TryoutMode>('mini')
  const [questions, setQuestions] = useState<Question[]>([])
  const [rotated, setRotated] = useState(false)
  const [answers, setAnswers] = useState<TryoutAnswers>({})
  const [doubted, setDoubted] = useState<ReadonlySet<string>>(new Set())
  const [currentIndex, setCurrentIndex] = useState(0)
  const [secondsLeft, setSecondsLeft] = useState(
    TRYOUT_TIME_LIMIT_SECONDS,
  )
  const [showConfirm, setShowConfirm] = useState(false)
  const [showCancelConfirm, setShowCancelConfirm] = useState(false)
  const [showPalette, setShowPalette] = useState(true)
  // Selama sesi berjalan, bilah navigasi soal menempel di bawah layar
  // HP menggantikan bottom nav aplikasi (v2.67, lib/focusNav).
  useSessionNav(mode === 'running')
  const finishedRef = useRef(false)

  // Draf anti-refresh (v2.43): identitas pemilik draf (id user bila
  // login, penanda tamu bila tidak), tenggat absolut sesi berjalan,
  // dan penanda pemulihan yang sudah dicoba per pengguna. State
  // kedatangan awal disimpan supaya kedatangan dengan startMode
  // (niat mulai baru dari halaman Akbar / Simulasi CAT) tidak
  // ditimpa pemulihan draf.
  const userKey = tryoutUserKey(user?.id)
  const userKeyRef = useRef(userKey)
  userKeyRef.current = userKey
  const deadlineRef = useRef<number | null>(null)
  const restoredForRef = useRef<string | null>(null)
  const initialStateRef = useRef(location.state)

  // Ref agar auto-submit dari timer selalu memakai jawaban terbaru.
  const answersRef = useRef(answers)
  answersRef.current = answers
  const questionsRef = useRef(questions)
  questionsRef.current = questions
  const tryoutModeRef = useRef(tryoutMode)
  tryoutModeRef.current = tryoutMode

  const finish = useCallback(
    (timedOut: boolean) => {
      if (finishedRef.current) return
      finishedRef.current = true
      // Sesi berakhir: draf anti-refresh tidak diperlukan lagi.
      clearTryoutDraft(tryoutModeRef.current, userKeyRef.current)
      deadlineRef.current = null
      const qs = questionsRef.current
      const ans = answersRef.current
      const sessionMode = tryoutModeRef.current
      const score = scoreTryout(qs, ans, sessionMode)
      // Satu stempel waktu selesai untuk catatan riwayat + state
      // hasil (v2.12: halaman hasil memakainya untuk menghitung
      // Senin 00:00 WIB saat pembahasan Akbar kebuka untuk gratis).
      const finishedAt = new Date().toISOString()
      // Jawaban attempt (v2.12.1): disimpan ke riwayat lokal dan
      // (Akbar) ke tryout_results, supaya "Lihat hasil" bisa
      // membuka pembahasan per soal kapan saja.
      const attempt = buildAttempt(qs, ans)
      completeTryout(score, { date: finishedAt, attempt })
      markSeen(qs.map((q) => q.id))
      // Catat tiap jawaban untuk antrean ulas + tally per subtopik.
      // Benar = jawaban sama dengan kunci (TKP: opsi terbaik); soal
      // kosong dihitung salah.
      for (const q of qs) {
        const answer = ans[q.id]
        recordAnswer(q, answer !== undefined && answer === q.kunci)
      }
      // Kirim skor Tryout Akbar ke leaderboard (fire-and-forget, tidak
      // menghambat navigasi ke halaman hasil). Status awal dicatat di
      // state navigasi; bila masih 'sending', halaman hasil membaca
      // hasil akhirnya dari promise yang disimpan leaderboard.ts.
      let leaderboardStatus: LeaderboardSubmitStatus = 'mini'
      if (sessionMode !== 'mini') {
        if (!isSupabaseConfigured()) {
          leaderboardStatus = 'not-configured'
        } else {
          leaderboardStatus = 'sending'
          const record: TryoutRecord = {
            date: finishedAt,
            mode: sessionMode,
            twk: score.scores.TWK,
            tiu: score.scores.TIU,
            tkp: score.scores.TKP,
            passed: score.passedOverall,
            correct: score.correct,
            attempt,
          }
          void submitTryoutResult(record)
        }
      }
      const state: TryoutResultState = {
        score,
        questions: qs,
        answers: ans,
        xpEarned: xpForMode(sessionMode),
        timedOut,
        leaderboardStatus,
        finishedAt,
      }
      navigate('/tryout/hasil', { state })
    },
    [navigate],
  )

  // Hitung mundur selama sesi berjalan.
  useEffect(() => {
    if (mode !== 'running') return
    const id = window.setInterval(() => {
      setSecondsLeft((s) => Math.max(0, s - 1))
    }, 1000)
    return () => window.clearInterval(id)
  }, [mode])

  // Auto-submit saat waktu habis.
  useEffect(() => {
    if (mode === 'running' && secondsLeft === 0) {
      finish(true)
    }
  }, [mode, secondsLeft, finish])

  // Tulis draf anti-refresh (v2.43): saat sesi mulai (mode berubah
  // ke running) dan setiap jawaban / keraguan / posisi berubah.
  // Tenggat absolut ditulis apa adanya, jadi penulisan ulang tidak
  // pernah memperpanjang waktu sesi.
  useEffect(() => {
    if (mode !== 'running') return
    if (questions.length === 0 || deadlineRef.current === null) return
    saveTryoutDraft({
      version: 1,
      mode: tryoutMode,
      userKey,
      questionIds: questions.map((q) => q.id),
      answers,
      doubted: [...doubted],
      currentIndex,
      rotated,
      deadlineEpoch: deadlineRef.current,
      startedAtEpoch:
        deadlineRef.current - timeLimitSeconds(tryoutMode) * 1000,
    })
  }, [
    mode,
    tryoutMode,
    userKey,
    questions,
    answers,
    doubted,
    currentIndex,
    rotated,
  ])

  // Pulihkan draf anti-refresh (v2.43) saat halaman dimuat: sesi
  // yang terputus karena refresh dilanjutkan LANGSUNG (tanpa layar
  // tawaran terpisah) dengan soal, jawaban, keraguan, dan posisi
  // yang sama, dan sisa waktu dihitung dari tenggat absolut.
  // Pilihan pulih langsung ini mengikuti UX halaman yang sudah
  // ada: sesi jalan memang tampil penuh begitu mode running, dan
  // tombol Batalkan tetap tersedia bila user tidak mau lanjut.
  // Draf yang tenggatnya sudah lewat tidak dihidupkan lagi: sesi
  // diselesaikan lewat alur finish yang ada (waktu habis).
  useEffect(() => {
    if (authLoading) return
    if (mode !== 'info') return
    if (restoredForRef.current === userKey) return
    restoredForRef.current = userKey
    const arrived = (initialStateRef.current ?? {}) as {
      startMode?: unknown
    }
    if (
      arrived.startMode === 'full' ||
      arrived.startMode === 'mini' ||
      arrived.startMode === 'simulasi'
    )
      return
    for (const m of ['mini', 'full', 'simulasi'] as TryoutMode[]) {
      const draft = loadTryoutDraft(m, userKey)
      if (!draft) continue
      const qs = questionsFromDraft(draft)
      if (!qs) {
        // Bank soal berubah, id di draf tidak lengkap: buang draf.
        clearTryoutDraft(m, userKey)
        continue
      }
      setTryoutMode(m)
      tryoutModeRef.current = m
      setQuestions(qs)
      questionsRef.current = qs
      setRotated(draft.rotated)
      setAnswers(draft.answers)
      answersRef.current = draft.answers
      setDoubted(new Set(draft.doubted))
      setCurrentIndex(draft.currentIndex)
      setShowConfirm(false)
      setShowPalette(true)
      finishedRef.current = false
      deadlineRef.current = draft.deadlineEpoch
      const sisa = Math.round((draft.deadlineEpoch - Date.now()) / 1000)
      if (sisa <= 0) {
        finish(true)
        return
      }
      setSecondsLeft(sisa)
      setMode('running')
      return
    }
  }, [authLoading, mode, userKey, finish])

  function startTryout(sessionMode: TryoutMode) {
    const store = getStore()
    const pick = pickTryoutQuestions(
      store.seenQuestionIds,
      sessionMode,
      store.reviewQueue.map((e) => e.questionId),
    )
    if (pick.questions.length === 0) {
      setStartError('Bank soalnya masih kosong, tryout belum bisa dimulai.')
      return
    }
    setStartError(null)
    setTryoutMode(sessionMode)
    tryoutModeRef.current = sessionMode
    setQuestions(pick.questions)
    setRotated(pick.rotated)
    setAnswers({})
    setDoubted(new Set())
    setCurrentIndex(0)
    setSecondsLeft(timeLimitSeconds(sessionMode))
    deadlineRef.current = Date.now() + timeLimitSeconds(sessionMode) * 1000
    setShowConfirm(false)
    setShowPalette(true)
    finishedRef.current = false
    recordDailyActivity()
    setMode('running')
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  /**
   * Konfirmasi mulai dari modal "Mulai sekarang?": cek dulu batas
   * gratis (v2.15.2), baru mulai. Bila jatah habis, modal ditutup
   * dan kartu kunci tampil di halaman info. Pengecekan ini
   * backstop untuk gate di halaman Akbar: state startMode 'full'
   * bisa sampai ke sini tanpa lewat gate itu.
   */
  async function handleConfirmStart() {
    const sessionMode = pendingMode
    if (!sessionMode) return
    setPendingMode(null)
    // Simulasi CAT (v2.15.13): khusus admin, tanpa batas percobaan
    // dan tanpa cek jatah gratis. Status admin dicek ulang di sini
    // sebagai guard terakhir sebelum sesi benar-benar dimulai.
    if (sessionMode === 'simulasi') {
      if (!isAdmin) return
      setLimitBlock(null)
      startTryout(sessionMode)
      return
    }
    const access = await checkTryoutAccess(sessionMode, {
      userId: user?.id ?? null,
      history: tryoutHistory,
    })
    if (!access.allowed) {
      setLimitBlock(access)
      window.scrollTo({ top: 0, behavior: 'instant' })
      return
    }
    setLimitBlock(null)
    startTryout(sessionMode)
  }

  function cancelTryout() {
    // Batal eksplisit dari user: draf anti-refresh ikut dibuang,
    // sesi tidak akan ditawarkan atau dipulihkan lagi.
    clearTryoutDraft(tryoutModeRef.current, userKeyRef.current)
    deadlineRef.current = null
    setMode('info')
    setShowConfirm(false)
  }

  if (mode === 'running') {
    const question = questions[currentIndex]
    const total = questions.length
    const answeredCount = Object.keys(answers).length
    const unansweredCount = total - answeredCount

    function selectAnswer(opsi: Opsi) {
      setAnswers((prev) => ({ ...prev, [question.id]: opsi }))
    }

    function toggleDoubt() {
      setDoubted((prev) => {
        const next = new Set(prev)
        if (next.has(question.id)) {
          next.delete(question.id)
        } else {
          next.add(question.id)
        }
        return next
      })
    }

    function goTo(index: number) {
      setCurrentIndex(Math.min(total - 1, Math.max(0, index)))
      window.scrollTo({ top: 0, behavior: 'instant' })
    }

    return (
      <div className="flex flex-col gap-4">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <TimerDisplay secondsLeft={secondsLeft} />
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-accent-400 px-2.5 py-1 text-xs font-extrabold whitespace-nowrap text-ink">
              {MODE_LABEL[tryoutMode]}
            </span>
            <span className="rounded-full bg-ink/5 px-2.5 py-1 text-xs font-extrabold whitespace-nowrap text-ink">
              {answeredCount}/{total} dijawab
            </span>
            <button
              type="button"
              onClick={() => setShowCancelConfirm(true)}
              className="text-xs font-bold text-red-700 hover:underline"
            >
              Batalkan
            </button>
          </div>
        </header>

        {rotated && (
          <p className="rounded-xl border border-accent-200 bg-accent-100 px-3 py-2 text-xs font-bold text-accent-800">
            Soal baru habis, jadi mulai mengulang dari awal.
          </p>
        )}

        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
          {/* Di HP kartu navigator ini disembunyikan (v2.67): palet
              nomor yang sama hidup di lembar bawah bilah navigasi
              soal. Di desktop tetap jadi sidebar lengket seperti
              sebelumnya. */}
          <Card padding="none" className="hidden overflow-hidden lg:order-2 lg:sticky lg:top-24 lg:block">
            <button
              type="button"
              onClick={() => setShowPalette((v) => !v)}
              aria-expanded={showPalette}
              className="flex w-full items-center justify-between px-4 py-3 text-left"
            >
              <span className="text-sm font-extrabold">Navigator soal</span>
              <ChevronRightIcon
                width={18}
                height={18}
                className={cx(
                  'text-ink/60 transition-transform',
                  showPalette && 'rotate-90',
                )}
              />
            </button>
            {showPalette && (
              <div className="border-t border-line px-4 py-3">
                <TryoutPalette
                  questions={questions}
                  answers={answers}
                  doubted={doubted}
                  currentIndex={currentIndex}
                  onSelect={goTo}
                />
            </div>
          )}
          </Card>

          <div className="flex flex-col gap-4 lg:order-1">
            <Card>
              <QuestionCard
                question={question}
                nomor={currentIndex + 1}
                total={total}
                selected={answers[question.id]}
                revealed={false}
                onSelect={selectAnswer}
                showMateriBadge
            />
          </Card>

          <Button
            variant={doubted.has(question.id) ? 'secondary' : 'outline'}
            fullWidth
            onClick={toggleDoubt}
          >
            <FlagIcon width={16} height={16} />
            {doubted.has(question.id)
              ? 'Ragu-ragu, ketuk untuk membatalkan'
              : 'Tandai ragu-ragu'}
          </Button>

          {/* Navigasi soal ikon saja (v2.6): chevron tanpa teks,
              aria-label menjelaskan tujuannya. Tetap disabled di
              ujung (soal pertama / terakhir). Di HP disembunyikan
              (v2.67) karena Sebelumnya/Berikutnya pindah ke bilah
              bawah yang menempel; desktop tidak berubah. */}
          <div className="hidden grid-cols-2 gap-2 lg:grid">
            <Button
              variant="outline"
              onClick={() => goTo(currentIndex - 1)}
              disabled={currentIndex === 0}
              aria-label="Soal sebelumnya"
              className="text-lg leading-none"
            >
              <span aria-hidden="true">‹</span>
            </Button>
            <Button
              variant="outline"
              onClick={() => goTo(currentIndex + 1)}
              disabled={currentIndex === total - 1}
              aria-label="Soal berikutnya"
              className="text-lg leading-none"
            >
              <span aria-hidden="true">›</span>
            </Button>
          </div>

          {showConfirm ? (
            <Card className="bg-accent-100">
              <p className="font-display text-base font-extrabold">
                Selesaikan {MODE_LABEL_KALIMAT[tryoutMode]}?
              </p>
              <p className="mt-1 text-sm leading-relaxed text-ink/70">
                {unansweredCount === 0
                  ? 'Semua soal beres! Skor langsung dihitung dan disimpan.'
                  : `Masih ada ${unansweredCount} soal belum dijawab, dan soal kosong bernilai 0.`}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button variant="outline" onClick={() => setShowConfirm(false)}>
                  Lanjut mengerjakan
                </Button>
                <Button onClick={() => finish(false)}>Ya, selesaikan</Button>
              </div>
            </Card>
          ) : (
            <Button size="lg" fullWidth onClick={() => setShowConfirm(true)}>
              Selesai & lihat hasil
            </Button>
          )}
          </div>
        </div>
        {/* Bilah navigasi soal menempel di bawah khusus HP (v2.67):
            Sebelumnya/Berikutnya + palet nomor yang sama persis
            (TryoutPalette) di dalam lembar bawah, jadi peserta tidak
            perlu scroll ke atas buat pindah soal. Desktop tidak
            menampilkan bilah ini sama sekali. */}
        <MobileQuestionNav
          currentIndex={currentIndex}
          total={total}
          onPrev={() => goTo(currentIndex - 1)}
          onNext={() => goTo(currentIndex + 1)}
          prevDisabled={currentIndex === 0}
          nextDisabled={currentIndex === total - 1}
          subLabel={`${answeredCount} dijawab`}
          renderPalette={(close) => (
            <TryoutPalette
              questions={questions}
              answers={answers}
              doubted={doubted}
              currentIndex={currentIndex}
              onSelect={(index) => {
                goTo(index)
                close()
              }}
            />
          )}
        />
        <ConfirmModal
          open={showCancelConfirm}
          title="Batalkan tryout ini?"
          body={`Semua jawaban yang sudah diisi (${answeredCount} dari ${total} soal) akan hilang dan tidak dapat XP.`}
          confirmLabel="Ya, batalkan"
          cancelLabel="Lanjut mengerjakan"
          icon={<XIcon width={22} height={22} />}
          onConfirm={() => {
            setShowCancelConfirm(false)
            cancelTryout()
          }}
          onCancel={() => setShowCancelConfirm(false)}
        />
      </div>
    )
  }

  const historyNewestFirst = [...tryoutHistory].reverse()
  const historyFiltered =
    historyFilter === 'semua'
      ? historyNewestFirst
      : historyNewestFirst.filter(
          (record) => recordMode(record) === historyFilter,
        )

  return (
    <div className="flex flex-col gap-5">
      <GuestProgressWarning />

      {/* Tombol peringkat di kanan atas header (poin 4a, v2.5):
          sejajar judul, tombol sekunder dengan ikon trofi. */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="kicker">simulasi beneran, deg-degan beneran</p>
          <h1 className="mt-1 font-display text-3xl font-extrabold">
            Tryout
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink/60">
            Pemanasan kilat 30 soal kapan aja, atau Tryout Akbar 110
            soal tiap Minggu bareng semua pejuang.
          </p>
        </div>
        <Link to="/leaderboard" className="shrink-0">
          <Button variant="secondary" size="sm">
            <TrophyIcon width={16} height={16} />
            Lihat peringkat
          </Button>
        </Link>
      </header>

      {/* Kartu kunci batas gratis (v2.15.2): tampil bila user
          mengetuk Mulai tapi jatah gratisnya sudah habis. */}
      {limitBlock && (
        <Card
          aria-label="Jatah gratis habis"
          className="border-accent-200 bg-accent-50 p-4"
        >
          <p className="text-sm font-extrabold">
            {limitBlock.reason === 'kilat-limit'
              ? 'Jatah tryout kilat gratis bulan ini sudah habis'
              : 'Kesempatan gratis Tryout Akbar sudah habis'}
          </p>
          <p className="mt-1 text-xs leading-relaxed font-medium text-ink/60">
            {limitBlock.reason === 'kilat-limit'
              ? `Kamu sudah memakai ${limitBlock.used}x tryout kilat bulan ini (maks ${FREE_KILAT_LIMIT_MONTH}x untuk akun gratis). Jadi premium biar bisa latihan tanpa batas, atau lanjut lagi bulan depan.`
              : `Kamu sudah memakai ${FREE_AKBAR_LIMIT}x kesempatan gratis ikut Tryout Akbar. Jadi premium biar bisa ikut tiap minggu tanpa batas.`}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link to="/profil">
              <Button size="sm">Lihat Premium</Button>
            </Link>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setLimitBlock(null)}
            >
              Tutup
            </Button>
          </div>
        </Card>
      )}

      {/* Tryout Akbar mingguan (v2.8, satu-satunya simulasi CAT sejak
          v2.11): event 110 soal bareng tiap Minggu 09:00-11:00 WIB. */}
      <Link to="/tryout-akbar" className="block">
        <Card className="flex items-center gap-3 border-primary-200 bg-primary-50 p-4 transition-all hover:shadow-soft-lg active:scale-[0.98]">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-600 text-white">
            <TrophyIcon width={22} height={22} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-extrabold">
              Tryout Akbar tiap Minggu 09:00 WIB
            </p>
            <p className="mt-0.5 text-xs leading-relaxed font-medium text-ink/60">
              {isEventWindowOpen()
                ? 'Event sedang berlangsung, ikut sekarang!'
                : `Berikutnya: ${formatEventLabel(nextEventStart())}. Adu skor bareng, ada papan peringkat khususnya.`}
            </p>
          </div>
          <ChevronRightIcon
            width={18}
            height={18}
            className="shrink-0 text-ink/60"
          />
        </Card>
      </Link>

      {/* Simulasi CAT khusus admin (v2.15.13): kartu ini HANYA
          dirender untuk akun admin (profiles.is_admin). User lain
          tidak melihatnya sama sekali; Tryout Akbar tetap satu-satunya
          simulasi 110 soal untuk mereka. */}
      {isAdmin && (
        <Link to="/tryout/simulasi" className="block">
          <Card className="flex items-center gap-3 border-accent-200 bg-accent-50 p-4 transition-all hover:shadow-soft-lg active:scale-[0.98]">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-400 text-ink">
              <ClockIcon width={22} height={22} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-extrabold">
                Simulasi CAT (khusus admin)
              </p>
              <p className="mt-0.5 text-xs leading-relaxed font-medium text-ink/60">
                {SIMULASI_TOTAL_QUESTIONS} soal ·{' '}
                {SIMULASI_TIME_LIMIT_MINUTES} menit · bisa diulang kapan
                aja tanpa batas, di luar jadwal Tryout Akbar.
              </p>
            </div>
            <ChevronRightIcon
              width={18}
              height={18}
              className="shrink-0 text-ink/60"
            />
          </Card>
        </Link>
      )}

      {/* Tryout kilat (v2.11): satu-satunya mode yang bisa dimulai
          langsung dari sini. Mode full 110 soal hanya lewat Tryout
          Akbar (kartu di atas); kartu Simulasi CAT dihapus supaya
          tidak ada dua TO yang dobel. */}
      <section aria-label="Tryout kilat">
        <h2 className="mb-2 font-display text-base font-extrabold">
          Tryout kilat
        </h2>
        <div>
          <button
            type="button"
            onClick={() => setPendingMode('mini')}
            className="relative w-full overflow-hidden rounded-2xl border border-accent-200 bg-accent-50 p-4 text-left shadow-soft transition-all hover:shadow-soft-lg active:scale-[0.98]"
          >
            <span
              aria-hidden="true"
              className="absolute inset-x-0 top-0 flex h-1.5"
            >
              <span className="flex-1 bg-twk" />
              <span className="flex-1 bg-tiu" />
              <span className="flex-1 bg-tkp" />
            </span>
            <ClockIcon
              width={88}
              height={88}
              className="pointer-events-none absolute -right-3 -bottom-5 text-accent-600 opacity-15"
            />
            <div className="relative">
              <div className="flex items-start gap-3">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-accent-400 text-ink">
                  <ClockIcon width={28} height={28} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-display text-lg font-extrabold">
                    Tryout kilat
                  </p>
                  <p className="text-xs font-semibold text-ink/60">
                    Buat pemanasan, cepat dan ringan
                  </p>
                  <p className="mt-1.5 text-sm font-bold">
                    {TRYOUT_TOTAL_QUESTIONS} soal ·{' '}
                    {TRYOUT_TIME_LIMIT_MINUTES} menit · +{XP_TRYOUT_COMPLETE}{' '}
                    XP
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed font-medium text-ink/60">
                    {TRYOUT_QUESTIONS_PER_SECTION} soal per bagian · passing
                    grade mini TWK ≥{TRYOUT_PASSING_MINI.TWK} · TIU ≥
                    {TRYOUT_PASSING_MINI.TIU} · TKP ≥
                    {TRYOUT_PASSING_MINI.TKP} (maks {TRYOUT_MAX_PER_SECTION}{' '}
                    per bagian)
                  </p>
                </div>
              </div>
              <span className="mt-3 inline-flex items-center gap-1 rounded-full bg-primary-600 px-4 py-2 text-sm font-extrabold text-white">
                Mulai tryout kilat
                <ChevronRightIcon width={16} height={16} />
              </span>
            </div>
          </button>
        </div>
        {startError && (
          <p className="mt-2 text-center text-sm font-medium text-red-700">
            {startError}
          </p>
        )}
      </section>

      <section aria-label="Aturan tryout">
        <h2 className="mb-2 font-display text-base font-extrabold">Aturan main</h2>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <RuleCard
            icon={<CheckIcon width={20} height={20} />}
            title="TWK dan TIU"
          >
            Jawaban benar {TWK_TIU_CORRECT_POINTS} poin, salah atau kosong 0.
          </RuleCard>
          <RuleCard
            icon={<HandshakeIcon width={20} height={20} />}
            title="TKP"
          >
            Tiap opsi bernilai {TKP_FALLBACK_WRONG}–{TKP_FALLBACK_CORRECT}{' '}
            poin sesuai bobot karakternya.
          </RuleCard>
          <RuleCard
            icon={<ClockIcon width={20} height={20} />}
            title="Timer jalan terus"
          >
            Kilat {TRYOUT_TIME_LIMIT_MINUTES} menit, Akbar{' '}
            {SIMULASI_TIME_LIMIT_MINUTES} menit. Waktu habis, jawabanmu
            tersimpan otomatis.
          </RuleCard>
          <RuleCard
            icon={<FlagIcon width={20} height={20} />}
            title="Tandai yang ragu"
          >
            Bebas pindah soal lewat navigator, dan boleh menandai soal yang
            masih ragu-ragu.
          </RuleCard>
          <RuleCard
            icon={<InfoIcon width={20} height={20} />}
            title="Boleh ganti jawaban"
          >
            Jawaban masih bisa diubah sampai kamu ketuk selesai.
          </RuleCard>
          <RuleCard
            icon={<ZapIcon width={20} height={20} />}
            title="Dapat XP"
          >
            +{XP_TRYOUT_COMPLETE} XP kalau selesai kilat, +
            {XP_SIMULASI_COMPLETE} XP kalau selesai Tryout Akbar.
          </RuleCard>
        </div>
      </section>

      <section aria-label="Passing grade">
        <h2 className="mb-2 font-display text-base font-extrabold">
          Passing grade
        </h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <p className="mb-2 text-sm font-bold text-ink/70">
              Tryout kilat (skor 30 soal)
            </p>
            <div className="flex flex-col gap-2">
              {MATERI_LIST.map((materi) => (
                <PassingCard
                  key={`mini-${materi}`}
                  materi={materi}
                  passing={TRYOUT_PASSING_MINI[materi]}
                  max={TRYOUT_MAX_PER_SECTION}
                  note={`skala ×${TRYOUT_SCALE_TO_ORIGINAL[materi]}`}
                />
              ))}
            </div>
          </div>
          <div>
            <p className="mb-2 text-sm font-bold text-ink/70">
              Tryout Akbar (passing grade asli)
            </p>
            <div className="flex flex-col gap-2">
              {MATERI_LIST.map((materi) => (
                <PassingCard
                  key={`asli-${materi}`}
                  materi={materi}
                  passing={ORIGINAL_PASSING[materi]}
                  max={ORIGINAL_MAX[materi]}
                />
              ))}
            </div>
          </div>
        </div>
        <p className="mt-2 text-xs leading-relaxed font-medium text-ink/60">
          Biar lulus keseluruhan, ketiga bagian harus melewati passing
          grade-nya masing-masing. Passing grade aslinya dari KepmenPANRB
          674/2026.
        </p>
      </section>

      {historyNewestFirst.length > 0 && (
        <section aria-label="Riwayat tryout">
          <h2 className="mb-2 font-display text-base font-extrabold">
            Riwayat tryout
          </h2>
          <div
            className="mb-2 flex flex-wrap gap-2"
            role="group"
            aria-label="Filter riwayat tryout"
          >
            {historyFilters.map((f) => (
              <button
                key={f.value}
                type="button"
                onClick={() => setHistoryFilter(f.value)}
                aria-pressed={historyFilter === f.value}
                className={cx(
                  'rounded-full border px-3 py-1.5 text-sm font-bold transition-all active:scale-[0.98]',
                  historyFilter === f.value
                    ? 'border-primary-600 bg-primary-600 text-white shadow-soft'
                    : 'border-line bg-white text-ink/70 shadow-soft hover:bg-paper',
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
          {historyFiltered.length === 0 ? (
            <p className="text-sm font-medium text-ink/60">
              {historyFilter === 'full'
                ? 'Belum ada Tryout Akbar di riwayatmu.'
                : historyFilter === 'simulasi'
                  ? 'Belum ada Simulasi CAT di riwayatmu.'
                  : 'Belum ada Tryout Kilat di riwayatmu.'}
            </p>
          ) : (
          <div className="flex flex-col gap-2">
            {historyFiltered.map((record, i) => {
              const sessionMode = recordMode(record)
              const total = record.twk + record.tiu + record.tkp
              // Peringkat user di event Akbar tempat attempt ini
              // selesai (v2.12.1): undefined = belum dimuat, null =
              // tidak berperingkat di event itu.
              const rankKey =
                sessionMode === 'full'
                  ? eventWindowOfWeek(
                      new Date(record.date),
                    ).start.toISOString()
                  : null
              const eventRank = rankKey
                ? eventRanks.get(rankKey)
                : undefined
              return (
                <Card key={`${record.date}-${i}`} className="py-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-sm">
                      <p className="font-extrabold">
                        {new Date(record.date).toLocaleDateString('id-ID', {
                          day: 'numeric',
                          month: 'long',
                          year: 'numeric',
                        })}{' '}
                        <span className="font-semibold text-ink/60">
                          {new Date(record.date).toLocaleTimeString('id-ID', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </p>
                      <p className="mt-0.5 font-medium text-ink/60">
                        <span className="font-extrabold text-ink">
                          {HISTORY_LABEL[sessionMode]}
                        </span>{' '}
                        · TWK {record.twk} · TIU {record.tiu} · TKP{' '}
                        {record.tkp} · total {total}/
                        {MODE_MAX_TOTAL[sessionMode]}
                      </p>
                      {eventRank && (
                        <p className="mt-0.5 text-xs font-bold text-primary-700">
                          Peringkat #{eventRank.rank} dari{' '}
                          {eventRank.total} peserta
                        </p>
                      )}
                    </div>
                    <Badge tone={record.passed ? 'green' : 'neutral'}>
                      {record.passed ? 'Lulus' : 'Belum lulus'}
                    </Badge>
                  </div>
                  <Link
                    to="/tryout/hasil"
                    state={historyResultState(record, eventRank)}
                    className="mt-2 inline-block text-sm font-semibold text-primary-700 hover:underline"
                  >
                    Lihat hasil
                  </Link>
                </Card>
              )
            })}
          </div>
          )}
        </section>
      )}

      {/* Konfirmasi sebelum mulai: timer baru jalan setelah user ketuk Mulai. */}
      <ConfirmModal
        open={pendingMode !== null}
        title="Mulai sekarang?"
        modeLabel={pendingMode ? MODE_LABEL[pendingMode] : ''}
        summary={
          pendingMode !== null && pendingMode !== 'mini'
            ? `${SIMULASI_TOTAL_QUESTIONS} soal · ${SIMULASI_TIME_LIMIT_MINUTES} menit`
            : `${TRYOUT_TOTAL_QUESTIONS} soal · ${TRYOUT_TIME_LIMIT_MINUTES} menit`
        }
        onConfirm={() => {
          void handleConfirmStart()
        }}
        onCancel={() => setPendingMode(null)}
      />
    </div>
  )
}
