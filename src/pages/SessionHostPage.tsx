/**
 * Host sesi ala Quizizz (/main/sesi/host dan /main/sesi/host/:code).
 *
 * Host adalah fitur premium: halaman ini mengecek profiles.is_premium
 * lewat lib/premium.ts. Bila bukan premium, tampil penjelasan dan link
 * ke halaman Profil, bukan form buat sesi. Bila kolom is_premium belum
 * ada di database (migrasi 003 belum jalan), dianggap bukan premium
 * dengan pesan ramah.
 *
 * Alur host: buat sesi (dapat kode 6 karakter) lalu lobi pemain,
 * mulai sesi, pantau leaderboard live, akhiri sesi, podium akhir.
 * Saat membuat sesi host memilih perannya: "Ikut main" (host tercatat
 * sebagai pemain lewat joinGameSession tepat setelah sesi dibuat,
 * ikut menjawab, dapat skor, masuk leaderboard, punya tinjauan per
 * soal) atau "Host saja" (host cuma memandu, tanpa baris pemain).
 * Peran dibaca semua klien dari ada tidaknya baris pemain milik host
 * (hostIsPlaying di lib/session.ts), tanpa kolom baru. Selama lobi,
 * host masih bisa berganti peran lewat tombol gabung/keluar pemain.
 */
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { getMyProfile, useAuthUser } from '../lib/auth'
import { getPremiumStatus, PREMIUM_BETA_MESSAGE } from '../lib/premium'
import { resolveGameQuestions } from '../lib/battle'
import type { Opsi, Question } from '../lib/questions'
import { visibleOptions } from '../lib/quiz'
import {
  createGameSession,
  finishGameSession,
  getGameSessionByCode,
  getGameSessionById,
  hostIsPlaying,
  joinGameSession,
  leaveGameSession,
  listGamePlayers,
  SESSION_DEFAULT_QUESTION_COUNT,
  SESSION_MAX_PLAYERS,
  SESSION_QUESTION_COUNTS,
  startGameSession,
  subscribeSessionChannel,
  subscribeSessionPlayers,
  updatePlayerProgress,
  type GamePlayerRow,
  type GameSessionRow,
  type SessionChannel,
} from '../lib/session'
import {
  clearSessionDraft,
  loadSessionDraft,
  saveSessionDraft,
} from '../lib/session-draft'
import { isSupabaseConfigured } from '../lib/supabase'
import { markSeen, recordActivity } from '../lib/store'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ProgressBar } from '../components/ui/ProgressBar'
import { QuestionText } from '../components/quiz/QuestionText'
import { ConfirmModal } from '../components/quiz/ConfirmModal'
import { OptionButton } from '../components/quiz/OptionButton'
import { SoalGambar } from '../components/quiz/SoalGambar'
import { SessionReviewList } from '../components/quiz/SessionReviewList'
import {
  ArrowLeftIcon,
  CrownIcon,
  InfoIcon,
  PlayIcon,
  ShareIcon,
  SparklesIcon,
  TrophyIcon,
  UsersIcon,
  XIcon,
} from '../components/icons'

const POLL_MS = 4000

type Phase =
  | 'loading'
  | 'gate'
  | 'create'
  | 'lobby'
  | 'active'
  | 'arena'
  | 'done'
  | 'finished'
  | 'error'

/** Peran yang dipilih host saat membuat sesi. */
type HostMode = 'playing' | 'host-only'

export function SessionHostPage() {
  const { code } = useParams<{ code?: string }>()
  const navigate = useNavigate()
  const { user, loading: authLoading } = useAuthUser()
  const configured = isSupabaseConfigured()

  const [phase, setPhase] = useState<Phase>('loading')
  const [session, setSession] = useState<GameSessionRow | null>(null)
  const [players, setPlayers] = useState<GamePlayerRow[]>([])
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [showFinishConfirm, setShowFinishConfirm] = useState(false)
  const [copied, setCopied] = useState(false)
  const [premiumChecked, setPremiumChecked] = useState(false)
  const [questionCount, setQuestionCount] = useState<number>(
    SESSION_DEFAULT_QUESTION_COUNT,
  )
  const [hostMode, setHostMode] = useState<HostMode>('playing')
  const [me, setMe] = useState<GamePlayerRow | null>(null)

  /* Keadaan arena host saat ikut main (meniru halaman pemain). */
  const [questions, setQuestions] = useState<Question[]>([])
  const [qIndex, setQIndex] = useState(0)
  const [selected, setSelected] = useState<Opsi | null>(null)
  const [answers, setAnswers] = useState<Record<string, Opsi>>({})

  const channelRef = useRef<SessionChannel | null>(null)
  const arenaDoneRef = useRef(false)

  const userId = user?.id ?? null

  /* Peran host di sesi ini: turunan murni dari baris pemain (satu
     sumber kebenaran, sama seperti yang dibaca klien peserta). */
  const iPlay = session ? hostIsPlaying(session, players) : false

  /* Cek premium dulu, baru muat atau siapkan sesi. */
  useEffect(() => {
    if (authLoading) return
    if (!configured || !userId) {
      setPhase('gate')
      return
    }
    let cancelled = false
    setPhase('loading')
    getPremiumStatus(userId).then((status) => {
      if (cancelled) return
      setPremiumChecked(true)
      if (!status.premium) {
        setPhase('gate')
        return
      }
      if (!code) {
        setPhase('create')
        return
      }
      getGameSessionByCode(code).then((result) => {
        if (cancelled) return
        if (!result.ok || !result.data) {
          setMessage(result.error ?? 'Sesi gagal dimuat, coba lagi ya.')
          setPhase('error')
          return
        }
        const row = result.data
        if (row.host_id !== userId) {
          setMessage('Kamu bukan host sesi ini. Ikut main lewat halaman Sesi aja ya.')
          setPhase('error')
          return
        }
        setSession(row)
        /* Pulihkan jawaban main pribadi host dari draf sesi
           (v2.45, mekanisme yang sama dengan halaman pemain):
           posisi arena nanti mengikuti answered_count server di
           efek koreksi fase. */
        const draft = loadSessionDraft(row.code, userId)
        if (draft && draft.role === 'host') setAnswers(draft.answers)
        setPhase(
          row.status === 'lobby'
            ? 'lobby'
            : row.status === 'active'
              ? 'active'
              : 'finished',
        )
      })
    })
    return () => {
      cancelled = true
    }
  }, [code, authLoading, configured, userId])

  /* Refresh daftar pemain (dipakai polling, broadcast, dan postgres changes). */
  async function refreshPlayers(sessionId: string) {
    const rows = await listGamePlayers(sessionId)
    setPlayers(rows)
    const mine = rows.find((row) => row.user_id === userId)
    if (mine) setMe(mine)
  }

  /* Polling sesi + pemain sebagai cadangan Realtime. Transisi
     lobby ke active/arena ditangani handleStart dan efek koreksi di
     bawah; di sini polling cuma menyegarkan data dan menangkap
     status finished. */
  useEffect(() => {
    if (!session) return
    if (
      phase !== 'lobby' &&
      phase !== 'active' &&
      phase !== 'arena' &&
      phase !== 'done'
    ) {
      return
    }
    void refreshPlayers(session.id)
    const timer = setInterval(() => {
      void getGameSessionById(session.id).then((result) => {
        if (!result.ok || !result.data) return
        setSession(result.data)
        if (result.data.status === 'finished') setPhase('finished')
      })
      void refreshPlayers(session.id)
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [session?.id, phase]) // eslint-disable-line react-hooks/exhaustive-deps

  /* Muat pemain sekali saat masuk layar podium. */
  useEffect(() => {
    if (phase === 'finished' && session) {
      void refreshPlayers(session.id)
    }
  }, [phase, session?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  /* Koreksi fase saat host membuka sesi yang sudah berjalan: host
     yang ikut main masuk arena (atau layar selesai bila semua soal
     sudah ia jawab), host saja tetap di layar pantau. */
  useEffect(() => {
    if (phase !== 'active' || !session) return
    if (!iPlay) return
    setQuestions((current) =>
      current.length > 0
        ? current
        : resolveGameQuestions(session.question_ids),
    )
    const mine = players.find((row) => row.user_id === userId)
    if (mine && mine.answered_count >= session.question_ids.length) {
      arenaDoneRef.current = true
      setPhase('done')
    } else {
      /* Posisi arena dipulihkan dari answered_count server (v2.45),
         bukan mulai dari soal 1 lagi sesudah refresh. */
      if (mine) setQIndex(mine.answered_count)
      setPhase('arena')
    }
  }, [phase, session?.id, iPlay]) // eslint-disable-line react-hooks/exhaustive-deps

  /* Channel broadcast + postgres changes untuk leaderboard live. */
  useEffect(() => {
    if (!session) return
    if (
      phase !== 'lobby' &&
      phase !== 'active' &&
      phase !== 'arena' &&
      phase !== 'done'
    ) {
      return
    }
    const channel = subscribeSessionChannel(session.code, {
      onPlayerJoined: () => void refreshPlayers(session.id),
      onPlayerAnswered: () => void refreshPlayers(session.id),
      onPlayerLeft: () => void refreshPlayers(session.id),
    })
    channelRef.current = channel
    const unsubscribePlayers = subscribeSessionPlayers(session.id, () => {
      void refreshPlayers(session.id)
    })
    return () => {
      channel?.unsubscribe()
      channelRef.current = null
      unsubscribePlayers?.()
    }
  }, [session?.id, session?.code, phase]) // eslint-disable-line react-hooks/exhaustive-deps

  async function handleCopyCode(codeToCopy: string) {
    try {
      await navigator.clipboard.writeText(codeToCopy)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setMessage('Gagal menyalin kode, salin manual aja ya.')
    }
  }

  async function handleCreate() {
    if (!userId) return
    setBusy(true)
    setMessage(null)
    const result = await createGameSession(userId, questionCount)
    if (!result.ok || !result.data) {
      setBusy(false)
      setMessage(result.error ?? 'Sesi gagal dibuat, coba lagi ya.')
      return
    }
    const created = result.data
    /* Simpan draf sesi host (kode + peran) supaya progres main
       pribadi host bisa dipulihkan sesudah refresh (v2.45). */
    saveSessionDraft({
      version: 1,
      code: created.code,
      userId,
      role: 'host',
      answers: {},
    })
    let warning: string | null = null
    if (hostMode === 'playing') {
      /* Catat host sebagai pemain SEKARANG, sebelum kode dibagikan:
         baris inilah yang membuat peran "Ikut main" terbaca pasti
         oleh semua klien (lihat hostIsPlaying). */
      const profile = await getMyProfile()
      const joined = await joinGameSession(
        created,
        userId,
        profile?.username || 'Host',
      )
      if (joined.ok && joined.data) {
        setMe(joined.data)
      } else {
        warning =
          'Sesi dibuat, tapi kamu belum tercatat sebagai pemain. Pakai tombol Ikut main juga di lobi ya.'
      }
    }
    setBusy(false)
    if (warning) setMessage(warning)
    navigate(`/main/sesi/host/${created.code}`)
  }

  async function handleStart() {
    if (!session || !userId) return
    setBusy(true)
    setMessage(null)
    const result = await startGameSession(session.id, userId)
    setBusy(false)
    if (!result.ok || !result.data) {
      setMessage(result.error ?? 'Sesi gagal dimulai, coba lagi ya.')
      return
    }
    setSession(result.data)
    channelRef.current?.send('started', {})
    if (iPlay) {
      setQuestions(resolveGameQuestions(result.data.question_ids))
      setPhase('arena')
    } else {
      setPhase('active')
    }
  }

  /* Berganti peran selama lobi: gabung sebagai pemain atau mundur
     jadi host saja. Keduanya mengubah baris game_players, jadi peran
     baru langsung terbaca semua klien. */
  async function handleJoinAsPlayer() {
    if (!session || !userId) return
    setBusy(true)
    setMessage(null)
    const profile = await getMyProfile()
    const joined = await joinGameSession(
      session,
      userId,
      profile?.username || 'Host',
    )
    setBusy(false)
    if (!joined.ok || !joined.data) {
      setMessage(joined.error ?? 'Gagal ikut main, coba lagi ya.')
      return
    }
    setMe(joined.data)
    /* Pastikan draf sesi host ada (dibuat ulang bila tadi sempat
       dibersihkan saat mundur jadi host saja). */
    const draft = loadSessionDraft(session.code, userId)
    saveSessionDraft({
      version: 1,
      code: session.code,
      userId,
      role: 'host',
      answers:
        draft && draft.role === 'host' && joined.data.answered_count > 0
          ? draft.answers
          : {},
    })
    if (joined.data.answered_count === 0) setAnswers({})
    channelRef.current?.send('player-joined', {
      userId,
      displayName: joined.data.display_name,
    })
    await refreshPlayers(session.id)
  }

  async function handleLeaveAsPlayer() {
    if (!session || !userId) return
    setBusy(true)
    setMessage(null)
    channelRef.current?.send('player-left', { userId })
    /* Baris pemain dihapus, jadi progres main pribadi ikut hilang:
       draf sesi host dibersihkan juga (v2.45). */
    clearSessionDraft(session.code, userId)
    setAnswers({})
    setQIndex(0)
    arenaDoneRef.current = false
    await leaveGameSession(session.id, userId)
    setMe(null)
    setBusy(false)
    await refreshPlayers(session.id)
  }

  /* Jawab satu soal sebagai pemain (sama seperti halaman pemain:
     skor tercatat di game_players dan disiarkan ke leaderboard). */
  async function handleAnswer() {
    if (!session || !userId || !me || selected === null) return
    const question = questions[qIndex]
    if (!question) return
    const correct = selected === question.kunci
    /* Soal yang sudah tercatat di draf terkunci (v2.45): progres
       server tidak dinaikkan lagi untuk soal yang sama. */
    const alreadyCounted = question.id in answers
    setBusy(true)
    const result = await updatePlayerProgress(session.id, userId, correct, {
      alreadyCounted,
    })
    setBusy(false)
    if (!result.ok || !result.data) {
      setMessage(result.error ?? 'Jawaban gagal terkirim, coba lagi ya.')
      return
    }
    setMe(result.data)
    const nextAnswers = { ...answers, [question.id]: selected }
    setAnswers(nextAnswers)
    saveSessionDraft({
      version: 1,
      code: session.code,
      userId,
      role: 'host',
      answers: nextAnswers,
    })
    channelRef.current?.send('player-answered', {
      userId,
      displayName: result.data.display_name,
      score: result.data.score,
      answered: result.data.answered_count,
    })
    setSelected(null)
    setMessage(null)
    if (qIndex + 1 >= questions.length) {
      finishArena(question.id)
    } else {
      setQIndex((i) => i + 1)
    }
  }

  function finishArena(lastQuestionId?: string) {
    if (arenaDoneRef.current) return
    arenaDoneRef.current = true
    const seenIds = [...Object.keys(answers)]
    if (lastQuestionId) seenIds.push(lastQuestionId)
    markSeen(seenIds)
    recordActivity()
    setPhase('done')
  }

  async function handleFinish() {
    if (!session || !userId) return
    setBusy(true)
    setMessage(null)
    const result = await finishGameSession(session.id, userId)
    setBusy(false)
    if (!result.ok || !result.data) {
      setMessage(result.error ?? 'Sesi gagal diakhiri, coba lagi ya.')
      return
    }
    setSession(result.data)
    channelRef.current?.send('finished', {})
    await refreshPlayers(session.id)
    setPhase('finished')
  }

  /* Daftar kemajuan semua pemain (siapa sudah selesai menjawab,
     siapa masih jalan). Dipakai di arena dan layar selesai host. */
  function renderProgressList() {
    if (!session) return null
    const totalSoal = session.question_ids.length
    return (
      <Card>
        <h2 className="font-display text-lg font-extrabold">
          Kemajuan pemain
        </h2>
        {players.length === 0 ? (
          <p className="mt-2 text-sm text-ink/60">
            Belum ada jawaban masuk.
          </p>
        ) : (
          <ol className="mt-3 flex flex-col gap-2">
            {players.map((player, i) => (
              <li
                key={player.id}
                className="flex items-center gap-3 rounded-xl bg-ink/5 px-3 py-2.5"
              >
                <span className="w-6 shrink-0 text-center font-display text-base font-extrabold">
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                  {player.display_name}
                  {player.user_id === userId && ' (kamu)'}
                </span>
                {player.answered_count >= totalSoal ? (
                  <Badge tone="green">Selesai</Badge>
                ) : (
                  <span className="shrink-0 text-xs font-bold text-ink/60">
                    {player.answered_count}/{totalSoal} soal
                  </span>
                )}
                <span className="shrink-0 rounded-full bg-primary-100 px-2.5 py-0.5 text-sm font-extrabold text-primary-700">
                  {player.score}
                </span>
              </li>
            ))}
          </ol>
        )}
      </Card>
    )
  }

  if (authLoading || phase === 'loading') {
    return (
      <div className="mx-auto w-full max-w-3xl">
        <Card className="p-6 text-center">
          <p className="text-sm font-semibold text-ink/60">
            Lagi memeriksa sesi...
          </p>
        </Card>
      </div>
    )
  }

  /* Gate premium (termasuk belum login dan Supabase belum aktif). */
  if (phase === 'gate') {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <Link
          to="/main"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-700 hover:underline"
        >
          <ArrowLeftIcon width={16} height={16} />
          Hub Game
        </Link>
        <Card className="p-6 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-100 text-accent-700">
            <CrownIcon width={28} height={28} />
          </span>
          <h1 className="mt-3 font-display text-2xl font-extrabold">
            Jadi Host itu fitur Premium
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink/60">
            {!configured
              ? 'Fitur online belum aktif, jadi sesi belum bisa dibuat. Kuis Kilat tetap bisa dimainkan tanpa login.'
              : !user
                ? 'Masuk dulu, lalu aktifkan Premium Beta dari halaman Profil biar bisa jadi host sesi.'
                : premiumChecked
                  ? `${PREMIUM_BETA_MESSAGE}. Selama beta, Premium gratis dan bisa diaktifkan langsung dari halaman Profil.`
                  : 'Aktifkan Premium Beta dulu dari halaman Profil biar bisa jadi host sesi.'}
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
            {configured && user ? (
              <Link to="/profil">
                <Button size="lg">Ke halaman Profil</Button>
              </Link>
            ) : configured ? (
              <Link to="/auth">
                <Button size="lg">Masuk / Daftar</Button>
              </Link>
            ) : (
              <Link to="/main/kuis-kilat">
                <Button size="lg">Main Kuis Kilat</Button>
              </Link>
            )}
            <Link to="/main/sesi">
              <Button size="lg" variant="outline">
                Ikut sesi aja (gratis)
              </Button>
            </Link>
          </div>
        </Card>
      </div>
    )
  }

  if (phase === 'error') {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <Link
          to="/main"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-700 hover:underline"
        >
          <ArrowLeftIcon width={16} height={16} />
          Hub Game
        </Link>
        <Card className="p-6 text-center">
          <p className="font-display text-lg font-bold">Ups, ada kendala</p>
          <p className="mt-2 text-sm text-ink/60">
            {message ?? 'Sesi gagal dimuat, coba lagi ya.'}
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Button onClick={() => navigate('/main/sesi/host')}>
              Buat sesi baru
            </Button>
            <Link to="/main/sesi">
              <Button variant="outline">Ikut sesi</Button>
            </Link>
          </div>
        </Card>
      </div>
    )
  }

  if (phase === 'create') {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        <header>
          <Link
            to="/main"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-700 hover:underline"
          >
            <ArrowLeftIcon width={16} height={16} />
            Hub Game
          </Link>
          <h1 className="mt-2 flex items-center gap-2 font-display text-3xl font-extrabold">
            <UsersIcon width={28} height={28} className="text-primary-600" />
            Jadi Host Sesi
          </h1>
          <p className="mt-1 text-sm leading-relaxed text-ink/60">
            Buat sesi, bagikan kodenya ke pemain (maks {SESSION_MAX_PLAYERS}{' '}
            orang), lalu mulai saat semua sudah siap. Semua pemain menjawab
            soal yang sama, dan kamu memantau leaderboard live.
          </p>
        </header>

        {message && (
          <p className="rounded-2xl border border-line bg-white px-4 py-3 text-sm font-medium text-ink/70 shadow-soft">
            {message}
          </p>
        )}

        <Card className="flex flex-col gap-4">
          <fieldset>
            <legend className="text-sm font-semibold text-ink/70">
              Jumlah soal sesi ini
            </legend>
            <div
              className="mt-2 flex flex-wrap gap-2"
              role="radiogroup"
              aria-label="Jumlah soal sesi"
            >
              {SESSION_QUESTION_COUNTS.map((count) => (
                <button
                  key={count}
                  type="button"
                  role="radio"
                  aria-checked={questionCount === count}
                  onClick={() => setQuestionCount(count)}
                  className={
                    questionCount === count
                      ? 'min-h-[48px] rounded-full bg-primary-600 px-5 text-base font-extrabold text-white'
                      : 'min-h-[48px] rounded-full border border-line bg-white px-5 text-base font-bold text-ink/70'
                  }
                >
                  {count} soal
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs font-medium text-ink/50">
              Semua pemain menjawab {questionCount} soal yang sama.
            </p>
          </fieldset>
          <fieldset>
            <legend className="text-sm font-semibold text-ink/70">
              Peranmu di sesi ini
            </legend>
            <div
              className="mt-2 flex flex-wrap gap-2"
              role="radiogroup"
              aria-label="Peran host"
            >
              <button
                type="button"
                role="radio"
                aria-checked={hostMode === 'playing'}
                onClick={() => setHostMode('playing')}
                className={
                  hostMode === 'playing'
                    ? 'min-h-[48px] rounded-full bg-primary-600 px-5 text-base font-extrabold text-white'
                    : 'min-h-[48px] rounded-full border border-line bg-white px-5 text-base font-bold text-ink/70'
                }
              >
                Ikut main
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={hostMode === 'host-only'}
                onClick={() => setHostMode('host-only')}
                className={
                  hostMode === 'host-only'
                    ? 'min-h-[48px] rounded-full bg-primary-600 px-5 text-base font-extrabold text-white'
                    : 'min-h-[48px] rounded-full border border-line bg-white px-5 text-base font-bold text-ink/70'
                }
              >
                Host saja
              </button>
            </div>
            <p className="mt-2 text-xs leading-relaxed font-medium text-ink/50">
              {hostMode === 'playing'
                ? 'Kamu ikut menjawab soal, dapat skor, dan masuk leaderboard bareng pemain lain. Kamu tetap yang memulai dan mengakhiri sesi.'
                : 'Kamu cuma memandu: memantau pemain, memulai, dan mengakhiri sesi. Kamu tidak menjawab soal dan tidak masuk leaderboard.'}
            </p>
          </fieldset>
          <p className="flex items-start gap-2 text-sm leading-relaxed text-ink/70">
            <InfoIcon width={18} height={18} className="mt-0.5 shrink-0" />
            Tetap buka halaman ini selama sesi berjalan, supaya kamu
            bisa memulai dan mengakhiri sesi tepat waktu.
          </p>
          <Button size="lg" onClick={handleCreate} disabled={busy}>
            <SparklesIcon width={18} height={18} />
            {busy ? 'Lagi membuat...' : 'Buat sesi baru'}
          </Button>
        </Card>
      </div>
    )
  }

  if (phase === 'lobby' && session) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        <header className="text-center">
          <p className="kicker">Lobi sesi</p>
          <h1 className="mt-2 font-display text-3xl font-extrabold">
            Pemain lagi gabung
          </h1>
          <p className="mt-1 text-sm text-ink/60">
            Bagikan kode ini, lalu mulai saat semua sudah siap.
          </p>
        </header>

        <Card className="text-center">
          <p className="text-xs font-extrabold tracking-wide text-ink/60 uppercase">
            Kode sesi
          </p>
          <p className="mt-1 font-display text-5xl font-extrabold tracking-[0.15em]">
            {session.code}
          </p>
          <Button
            variant="outline"
            className="mt-4"
            onClick={() => handleCopyCode(session.code)}
          >
            <ShareIcon width={16} height={16} />
            {copied ? 'Kode tersalin' : 'Salin kode'}
          </Button>
          <p className="mt-3 text-sm font-medium text-ink/60">
            Sesi ini berisi {session.question_ids.length} soal.
          </p>
        </Card>

        {message && (
          <p className="rounded-2xl border border-line bg-white px-4 py-3 text-sm font-medium text-ink/70 shadow-soft">
            {message}
          </p>
        )}

        <Card>
          <h2 className="flex items-center justify-between font-display text-lg font-extrabold">
            Pemain
            <Badge tone="green">
              {players.length}/{session.max_players}
            </Badge>
          </h2>
          {players.length === 0 ? (
            <p className="mt-2 flex items-center gap-2 text-sm text-ink/60">
              <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-primary-600" />
              Belum ada yang gabung. Bagikan kodenya dulu ya.
            </p>
          ) : (
            <ul className="mt-3 flex flex-col gap-2">
              {players.map((player) => (
                <li
                  key={player.id}
                  className="flex items-center gap-2 rounded-xl bg-ink/5 px-3 py-2 text-sm font-semibold"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-100 text-xs font-extrabold text-primary-700">
                    {player.display_name.slice(0, 1).toUpperCase()}
                  </span>
                  {player.display_name}
                  {player.user_id === userId && (
                    <Badge tone="amber" className="ml-auto">
                      Kamu
                    </Badge>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="flex flex-col gap-2">
          <p className="text-sm leading-relaxed font-medium text-ink/70">
            {iPlay
              ? 'Peranmu di sesi ini: Ikut main. Namamu ada di daftar pemain dan kamu menjawab soal bareng yang lain.'
              : 'Peranmu di sesi ini: Host saja. Kamu memandu sesi tanpa ikut menjawab, jadi namamu tidak ada di daftar pemain.'}
          </p>
          {iPlay ? (
            <Button
              variant="outline"
              onClick={handleLeaveAsPlayer}
              disabled={busy}
            >
              {busy ? 'Lagi mengubah...' : 'Jadi host saja'}
            </Button>
          ) : (
            <Button
              variant="outline"
              onClick={handleJoinAsPlayer}
              disabled={busy}
            >
              {busy ? 'Lagi mengubah...' : 'Ikut main juga'}
            </Button>
          )}
        </Card>

        <Button
          size="lg"
          fullWidth
          onClick={handleStart}
          disabled={busy || players.length === 0}
        >
          <PlayIcon width={18} height={18} />
          {busy
            ? 'Lagi memulai...'
            : players.length === 0
              ? 'Tunggu pemain gabung dulu'
              : `Mulai sesi (${players.length} pemain)`}
        </Button>
      </div>
    )
  }

  if (phase === 'active' && session) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        <header>
          <Link
            to="/main"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-700 hover:underline"
          >
            <ArrowLeftIcon width={16} height={16} />
            Hub Game
          </Link>
          <h1 className="mt-2 font-display text-3xl font-extrabold">
            Sesi berjalan · {session.code}
          </h1>
          <p className="mt-1 text-sm text-ink/60">
            Leaderboard live: skor berubah begitu pemain mengirim
            jawaban. Akhiri sesi saat semua sudah selesai menjawab.
          </p>
        </header>

        {message && (
          <p className="rounded-2xl border border-line bg-white px-4 py-3 text-sm font-medium text-ink/70 shadow-soft">
            {message}
          </p>
        )}

        <Card>
          <h2 className="font-display text-lg font-extrabold">
            Leaderboard live
          </h2>
          {players.length === 0 ? (
            <p className="mt-2 text-sm text-ink/60">
              Belum ada jawaban masuk.
            </p>
          ) : (
            <ol className="mt-3 flex flex-col gap-2">
              {players.map((player, i) => (
                <li
                  key={player.id}
                  className="flex items-center gap-3 rounded-xl bg-ink/5 px-3 py-2.5"
                >
                  <span className="w-6 shrink-0 text-center font-display text-base font-extrabold">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                    {player.display_name}
                  </span>
                  <span className="shrink-0 text-xs font-bold text-ink/60">
                    {player.answered_count}/{session.question_ids.length} soal
                  </span>
                  <span className="shrink-0 rounded-full bg-primary-100 px-2.5 py-0.5 text-sm font-extrabold text-primary-700">
                    {player.score}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Button
          size="lg"
          fullWidth
          variant="secondary"
          onClick={() => setShowFinishConfirm(true)}
          disabled={busy}
        >
          <TrophyIcon width={18} height={18} />
          {busy ? 'Lagi mengakhiri...' : 'Akhiri sesi dan tampilkan podium'}
        </Button>
        <ConfirmModal
          open={showFinishConfirm}
          title="Akhiri sesi sekarang?"
          body="Pemain yang belum selesai tidak bisa lanjut menjawab, dan podium langsung ditampilkan."
          confirmLabel="Ya, akhiri"
          cancelLabel="Lanjut memantau"
          icon={<XIcon width={22} height={22} />}
          onConfirm={() => {
            setShowFinishConfirm(false)
            void handleFinish()
          }}
          onCancel={() => setShowFinishConfirm(false)}
        />
      </div>
    )
  }

  /* Arena host saat ikut main: host menjawab soal yang sama seperti
     pemain lain, sambil tetap bisa mengakhiri sesi. */
  if (phase === 'arena' && session) {
    const total = questions.length || session.question_ids.length
    const question = questions[qIndex]
    const answeredCount = me?.answered_count ?? Object.keys(answers).length
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        <header>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="kicker flex items-center gap-1.5">
              <UsersIcon width={16} height={16} />
              Sesi {session.code} · Kamu ikut main
            </p>
            <Badge tone="green">Skormu: {me?.score ?? 0} benar</Badge>
          </div>
          <div className="mt-3 flex items-center gap-3">
            <ProgressBar
              value={answeredCount}
              max={total}
              label="Progres sesi"
              className="flex-1"
            />
            <span className="shrink-0 text-xs font-extrabold whitespace-nowrap text-ink/60">
              Soal {qIndex + 1} dari {total}
            </span>
          </div>
          {message && (
            <p className="mt-3 flex items-start gap-2 rounded-xl border border-line bg-white px-3 py-2 text-sm font-medium text-ink/70">
              <InfoIcon width={16} height={16} className="mt-0.5 shrink-0" />
              {message}
            </p>
          )}
        </header>

        {question ? (
          <Card>
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="neutral">{question.materi}</Badge>
                <span className="text-xs font-extrabold tracking-wide text-ink/60 uppercase">
                  Soal {qIndex + 1} dari {total}
                </span>
              </div>
              <SoalGambar svg={question.gambar} label="Gambar soal" />
              <QuestionText
                text={question.soal}
                className="text-[15px] leading-relaxed font-medium"
              />
              <div
                className="flex flex-col gap-2"
                role="radiogroup"
                aria-label="Pilihan jawaban"
              >
                {visibleOptions(question).map((opsi) => (
                  <OptionButton
                    key={opsi}
                    huruf={opsi}
                    teks={question.pilihan[opsi]}
                    gambar={question.gambar_opsi?.[opsi]}
                    state={selected === opsi ? 'selected' : 'default'}
                    onClick={() => setSelected(opsi)}
                  />
                ))}
              </div>
            </div>
          </Card>
        ) : (
          <Card className="p-6 text-center">
            <p className="text-sm font-semibold text-ink/60">
              Soal sesi lagi dimuat...
            </p>
          </Card>
        )}

        <Button
          size="lg"
          fullWidth
          onClick={handleAnswer}
          disabled={selected === null || busy || !question}
        >
          {busy
            ? 'Lagi mengirim...'
            : qIndex + 1 >= total
              ? 'Jawab dan selesai'
              : 'Jawab'}
        </Button>

        {renderProgressList()}

        <Button
          size="lg"
          fullWidth
          variant="secondary"
          onClick={() => setShowFinishConfirm(true)}
          disabled={busy}
        >
          <TrophyIcon width={18} height={18} />
          Akhiri sesi dan tampilkan podium
        </Button>
        <ConfirmModal
          open={showFinishConfirm}
          title="Akhiri sesi sekarang?"
          body="Pemain yang belum selesai tidak bisa lanjut menjawab, dan podium langsung ditampilkan."
          confirmLabel="Ya, akhiri"
          cancelLabel="Lanjut memantau"
          icon={<XIcon width={22} height={22} />}
          onConfirm={() => {
            setShowFinishConfirm(false)
            void handleFinish()
          }}
          onCancel={() => setShowFinishConfirm(false)}
        />
      </div>
    )
  }

  /* Layar selesai host yang ikut main: skor, tinjauan, kemajuan
     pemain lain, dan tombol akhiri. */
  if (phase === 'done' && session) {
    const total = questions.length || session.question_ids.length
    const myRank = players.findIndex((row) => row.user_id === userId) + 1
    const belumSelesai = players.filter(
      (row) => row.answered_count < session.question_ids.length,
    ).length
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        <Card className="p-6 text-center">
          <TrophyIcon
            width={40}
            height={40}
            className="mx-auto text-primary-600"
          />
          <h1 className="mt-3 font-display text-2xl font-extrabold">
            Kamu sudah selesai menjawab!
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-ink/60">
            Skormu: {me?.score ?? 0} benar dari {total} soal
            {myRank > 0 &&
              `, posisi ${myRank} dari ${players.length} pemain`}
            .
            {belumSelesai > 0
              ? ` Masih ada ${belumSelesai} pemain yang menjawab. Akhiri sesi saat semua sudah selesai.`
              : ' Semua pemain sudah selesai, sesi bisa diakhiri.'}
          </p>
        </Card>

        {message && (
          <p className="rounded-2xl border border-line bg-white px-4 py-3 text-sm font-medium text-ink/70 shadow-soft">
            {message}
          </p>
        )}

        {renderProgressList()}

        {questions.length > 0 && Object.keys(answers).length > 0 && (
          <section aria-label="Tinjauan jawabanmu">
            <h2 className="mb-2 font-display text-base font-extrabold">
              Tinjauan jawabanmu
            </h2>
            <p className="mb-3 text-sm text-ink/60">
              Ketuk satu soal buat lihat jawabanmu, kuncinya, dan
              pembahasannya.
            </p>
            <SessionReviewList questions={questions} answers={answers} />
          </section>
        )}

        <Button
          size="lg"
          fullWidth
          variant="secondary"
          onClick={() => setShowFinishConfirm(true)}
          disabled={busy}
        >
          <TrophyIcon width={18} height={18} />
          {busy ? 'Lagi mengakhiri...' : 'Akhiri sesi dan tampilkan podium'}
        </Button>
        <ConfirmModal
          open={showFinishConfirm}
          title="Akhiri sesi sekarang?"
          body="Pemain yang belum selesai tidak bisa lanjut menjawab, dan podium langsung ditampilkan."
          confirmLabel="Ya, akhiri"
          cancelLabel="Lanjut memantau"
          icon={<XIcon width={22} height={22} />}
          onConfirm={() => {
            setShowFinishConfirm(false)
            void handleFinish()
          }}
          onCancel={() => setShowFinishConfirm(false)}
        />
      </div>
    )
  }

  /* Podium akhir. */
  if (phase === 'finished' && session) {
    const top3 = players.slice(0, 3)
    const rest = players.slice(3)
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        <header className="text-center">
          <p className="text-4xl" aria-hidden="true">
            🏆
          </p>
          <h1 className="mt-2 font-display text-3xl font-extrabold">
            Sesi selesai!
          </h1>
          <p className="mt-1 text-sm text-ink/60">
            Podium sesi {session.code}.
          </p>
        </header>

        <Card>
          {top3.length === 0 ? (
            <p className="text-center text-sm text-ink/60">
              Tidak ada pemain yang menjawab di sesi ini.
            </p>
          ) : (
            <ol className="flex flex-col gap-3">
              {top3.map((player, i) => (
                <li
                  key={player.id}
                  className="flex items-center gap-3 rounded-2xl border border-line px-4 py-3"
                >
                  <span className="text-2xl" aria-hidden="true">
                    {i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-display text-lg font-extrabold">
                    {player.display_name}
                    {player.user_id === userId && (
                      <span className="ml-2 text-sm font-bold text-primary-700">
                        (kamu)
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 rounded-full bg-primary-100 px-3 py-1 text-sm font-extrabold text-primary-700">
                    {player.score} benar
                  </span>
                </li>
              ))}
            </ol>
          )}
          {rest.length > 0 && (
            <ol className="mt-4 flex flex-col gap-2 border-t border-line pt-4">
              {rest.map((player, i) => (
                <li
                  key={player.id}
                  className="flex items-center gap-3 text-sm font-semibold"
                >
                  <span className="w-6 text-center font-extrabold text-ink/60">
                    {i + 4}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    {player.display_name}
                    {player.user_id === userId && ' (kamu)'}
                  </span>
                  <span className="shrink-0 text-ink/60">
                    {player.score} benar
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Card>

        {iPlay && questions.length > 0 && Object.keys(answers).length > 0 && (
          <section aria-label="Tinjauan jawabanmu">
            <h2 className="mb-2 font-display text-base font-extrabold">
              Tinjauan jawabanmu
            </h2>
            <p className="mb-3 text-sm text-ink/60">
              Ketuk satu soal buat lihat jawabanmu, kuncinya, dan
              pembahasannya.
            </p>
            <SessionReviewList questions={questions} answers={answers} />
          </section>
        )}

        <div className="flex flex-col gap-2">
          <Button
            size="lg"
            fullWidth
            onClick={() => {
              /* Sesi lama selesai dan host pindah ke sesi baru:
                 draf sesi lama dibersihkan (v2.45). */
              if (userId && session) clearSessionDraft(session.code, userId)
              navigate('/main/sesi/host')
            }}
          >
            Buat sesi baru
          </Button>
          <Link to="/main" className="block">
            <Button size="lg" variant="outline" fullWidth>
              Ke Hub Game
            </Button>
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-3xl">
      <Card className="p-6 text-center">
        <p className="font-display text-lg font-bold">
          Sesi gagal dimuat
        </p>
        <p className="mt-2 text-sm text-ink/60">
          Coba buat sesi baru ya.
        </p>
        <Button className="mt-4" onClick={() => navigate('/main/sesi/host')}>
          Buat sesi baru
        </Button>
      </Card>
    </div>
  )
}
