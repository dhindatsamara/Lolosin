import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ProgressBar } from '../components/ui/ProgressBar'
import { BadgeShowcase } from '../components/gamifikasi/BadgeShowcase'
import { DailyMissions } from '../components/gamifikasi/DailyMissions'
import { WeekStreak } from '../components/gamifikasi/WeekStreak'
import { Mascot } from '../components/Mascot'
import { PetCard } from '../components/PetCard'
import { LandingPage } from './LandingPage'
import { sharePet } from '../lib/share'
import {
  BookIcon,
  BriefcaseIcon,
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  FlameIcon,
  GamepadIcon,
  InfoIcon,
  ShareIcon,
  TargetIcon,
  TrophyIcon,
} from '../components/icons'
import { materiReadProgress } from '../lib/materi'
import {
  countSeenByMateri,
  countTotalByMateri,
  MATERI_LIST,
  MATERI_META,
} from '../lib/questions'
import {
  DRILL_DEFAULT_COUNT,
  ORIGINAL_MAX,
  SIMULASI_TOTAL_QUESTIONS,
  TRYOUT_MAX_PER_SECTION,
  TRYOUT_TOTAL_QUESTIONS,
} from '../lib/quiz'
import { todayFocus } from '../lib/plan'
import { predictFromHistory, type PredictionBand } from '../lib/prediction'
import { getPremiumStatus } from '../lib/premium'
import { REVIEW_SESSION_MAX, reviewCountDue } from '../lib/review'
import {
  armRevive,
  getLevel,
  MAKASSAR_TIME_ZONE,
  todayMakassar,
  useStore,
  xpProgress,
} from '../lib/store'
import { MASCOT_NAME } from '../lib/mascot'
import { getMyProfile, useAuthUser } from '../lib/auth'
import { isSupabaseConfigured } from '../lib/supabase'
import { cx } from '../lib/utils'

const MATERI_TONE = { TWK: 'twk', TIU: 'tiu', TKP: 'tkp' } as const

const MATERI_AKSEN = {
  TWK: 'bg-twk',
  TIU: 'bg-tiu',
  TKP: 'bg-tkp',
} as const

function sapaan(): string {
  const hour = Number(
    new Intl.DateTimeFormat('id-ID', {
      timeZone: MAKASSAR_TIME_ZONE,
      hour: 'numeric',
      hour12: false,
    }).format(new Date()),
  )
  if (hour < 11) return 'Selamat pagi'
  if (hour < 15) return 'Selamat siang'
  if (hour < 19) return 'Selamat sore'
  return 'Selamat malam'
}

function tanggalHariIni(): string {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: MAKASSAR_TIME_ZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date())
}

function formatTanggalTryout(iso: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: MAKASSAR_TIME_ZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso))
}

/**
 * Pintasan beranda (v2.4): tile navigasi ringkas ke menu yang sudah
 * ada (6 tile: Kisi-kisi SKB sejak v2.17, Info CPNS sejak v2.27;
 * tile Tips Osi dihapus di v2.25 karena tips per subtes pindah ke
 * halaman Belajar).
 * Tiap tile hanya ikon + judul + satu baris pendek + panah, tanpa
 * konten di dalamnya. Menggantikan kartu teaser besar (game, formasi,
 * peringkat) dan bagian "Mau ngapain hari ini?" supaya beranda tidak
 * lagi terasa penuh. Label BETA di tile Formasi dihapus di v2.31
 * karena data formasi sudah data resmi BKN, bukan contoh lagi.
 */
const NAV_TILES = [
  {
    to: '/main',
    label: 'Main',
    deskripsi: 'Battle, sesi, kuis kilat',
    icon: GamepadIcon,
    tone: 'bg-primary-100 text-primary-700',
    // Sorot (v2.6): game adalah daya jual utama app, jadi tile Main
    // dibuat paling menonjol di antara tile pintasan (badge "Seru!"
    // + aksen hijau lembut, tanpa kartu warna penuh).
    sorot: true,
  },
  {
    to: '/formasi',
    label: 'Formasi',
    deskripsi: 'Cari jabatan CPNS 2026',
    icon: BriefcaseIcon,
    tone: 'bg-tiu-soft text-tiu',
    sorot: false,
  },
  {
    // v2.27: pintasan ke halaman Info CPNS (jadwal, dokumen resmi,
    // panduan gaji, aturan penting) supaya pengunjung tahu halaman
    // itu ada tanpa harus membuka menu Lainnya.
    to: '/info-cpns',
    label: 'Info CPNS',
    deskripsi: 'Jadwal, dokumen, panduan gaji',
    icon: InfoIcon,
    tone: 'bg-primary-100 text-primary-700',
    sorot: false,
  },
  {
    to: '/latihan',
    label: 'Latihan',
    deskripsi: 'Drill per topik',
    icon: TargetIcon,
    tone: 'bg-accent-100 text-accent-700',
    sorot: false,
  },
  {
    // v2.17: pintasan ke Kisi-kisi SKB, halaman yang sama dengan
    // entry point utama di halaman Belajar.
    to: '/skb',
    label: 'Kisi-kisi SKB',
    deskripsi: 'Materi pokok SKB 460 jabatan',
    icon: BookIcon,
    tone: 'bg-twk-soft text-twk',
    sorot: false,
  },
  {
    to: '/tryout',
    label: 'Tryout',
    deskripsi: 'Kilat dan Tryout Akbar',
    icon: TrophyIcon,
    tone: 'bg-tkp-soft text-tkp',
    sorot: false,
  },
] as const

/**
 * Kartu "Bujuk Osi": tampil saat streak putus dan masih bisa dibujuk
 * kembali (mekanik "Bujuk Osi", v2.2.1). Sebelum dibujuk: jelaskan
 * streak yang putus dan tawarkan tombol Bujuk Osi (persenjatai revive
 * lalu arahkan ke Latihan; user juga boleh baca materi, flag armed
 * berlaku untuk keduanya). Sesudah dibujuk: ingatkan tinggal
 * selesaikan 1 drill atau baca 1 bagian materi. Sembunyi bila tidak
 * ada streak putus yang pending.
 */
function BujukOsiCard({ className }: { className?: string }) {
  const { streakBroken, reviveArmed } = useStore()
  const navigate = useNavigate()

  if (!streakBroken) return null
  const lostStreak = streakBroken.lostStreak

  function handleBujuk() {
    if (armRevive()) navigate('/latihan')
  }

  return (
    <Card
      className={cx('border-accent-200 bg-accent-50 p-5 lg:p-6', className)}
    >
      <div className="flex flex-col items-center gap-4 sm:flex-row sm:gap-5">
        <Mascot
          mood="marah"
          size={88}
          className="h-auto w-20 shrink-0 sm:w-24"
        />
        <div className="min-w-0 flex-1 text-center sm:text-left">
          <h2 className="font-display text-xl font-extrabold">
            Bujuk {MASCOT_NAME}
          </h2>
          {reviveArmed ? (
            <>
              <p className="mt-1 text-sm leading-relaxed font-medium text-ink/70">
                {MASCOT_NAME} udah dibujuk. Tinggal selesaikan 1 drill atau
                baca 1 bagian materi, streak {lostStreak} hari balik lagi.
              </p>
              <div className="mt-3 flex flex-wrap justify-center gap-2 sm:justify-start">
                <Button size="sm" onClick={() => navigate('/latihan')}>
                  Mulai drill
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigate('/belajar')}
                >
                  Baca materi
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="mt-1 text-sm leading-relaxed font-medium text-ink/70">
                Streak {lostStreak} hari putus karena kemarin kamu nggak
                belajar, dan {MASCOT_NAME} lagi ngambek. Ketuk tombol di
                bawah, lalu selesaikan 1 drill atau baca 1 bagian materi
                buat balikin streak ke {lostStreak} hari. Kesempatan ini
                cuma ada sekali tiap streak putus. Kalau belajar biasa
                tanpa membujuk, streak mulai lagi dari 1.
              </p>
              <Button size="sm" className="mt-3" onClick={handleBujuk}>
                Bujuk {MASCOT_NAME}
              </Button>
            </>
          )}
        </div>
      </div>
    </Card>
  )
}

/** Kata ringkas per pita prediksi, untuk kalimat satu baris di beranda. */
const BAND_WORD: Record<PredictionBand, string> = {
  aman: 'aman',
  'hampir-aman': 'hampir aman',
  'butuh-kejar': 'butuh dikejar',
  'masih-jauh': 'masih jauh',
}

/** Pesan umpan balik bagikan streak, sama seperti di PetCard. */
const BAGIKAN_STREAK_MESSAGES = {
  copied: 'Tautan disalin',
  shared: 'Dibagikan',
  failed: 'Gagal membagikan, coba lagi',
} as const

type BagikanStreakState = 'idle' | keyof typeof BAGIKAN_STREAK_MESSAGES

/**
 * Blok streak (v2.32, amendemen Dhinda atas preview v2.31): streak
 * DIPAMERKAN sebagai etalase nilai jual di area atas Beranda, tidak
 * lagi bersembunyi di tab kartu "Hari ini". Sejak v2.35 blok ini
 * DILEBUR ke dalam kartu sapaan (bukan lagi kartu aksen terpisah):
 * satu kartu lembut berisi sapaan + progres level + blok streak
 * ini, berdiri berdampingan dengan PetCard. Isinya: ikon api
 * besar + angka streak besar + titik minggu (WeekStreak,
 * satu-satunya di halaman) + satu kalimat penyemangat kontekstual
 * + tombol Bagikan streak (amendemen 3). Kalimatnya juga menjaga
 * frasa "Streak harian" yang dulu tinggal di hero.
 *
 * Tombol Bagikan memakai mekanisme yang SUDAH ADA persis seperti
 * tombol "Bagikan teks" di PetCard: sharePet(streak) dari lib/share
 * (teks streak yang sama, umpan balik yang sama), bukan jalur
 * bagikan baru. Tampilannya pun meniru tombol itu (outline kecil +
 * ikon bagikan + gelembung status di sebelahnya).
 *
 * Pembesaran desktop (v2.56, verdict Dhinda 3 Des 2026): menggantikan
 * penyebaran paksa v2.54 yang dicabut. Lencana api, angka streak,
 * kalimat, dan titik WeekStreak dibesarkan KHUSUS di breakpoint lg
 * (kelas lg:), jadi blok streak jadi elemen visual yang substansial
 * dan ruang kosong kartu menyusut secara alami. Teks, urutan, dan
 * data tidak berubah; ukuran mobile sama persis seperti sebelumnya.
 */
function BandStreak() {
  const { streak, lastActivityDate, streakBroken } = useStore()
  const amanHariIni = lastActivityDate === todayMakassar()
  const kalimat = streakBroken
    ? `Streak harianmu putus. Bujuk ${MASCOT_NAME} di bawah biar apinya nyala lagi.`
    : amanHariIni
      ? 'Streak harianmu aman hari ini. Pertahankan besok ya!'
      : 'Streak harianmu belum aman hari ini. Satu sesi belajar aja cukup buat jaga apinya.'

  const [bagikanState, setBagikanState] =
    useState<BagikanStreakState>('idle')
  const bagikanTimer = useRef<number | undefined>(undefined)
  useEffect(
    () => () => {
      window.clearTimeout(bagikanTimer.current)
    },
    [],
  )

  async function handleBagikanStreak() {
    const result = await sharePet(streak)
    // User menutup sheet berbagi: bukan kegagalan, diam saja.
    if (result === 'cancelled') return
    setBagikanState(result)
    window.clearTimeout(bagikanTimer.current)
    bagikanTimer.current = window.setTimeout(() => {
      setBagikanState('idle')
    }, 2500)
  }

  return (
    <section
      aria-label="Streak kamu"
      className="mt-5 border-t border-dashed border-line pt-5 lg:mt-6 lg:pt-7"
    >
      <div className="flex flex-wrap items-center gap-4 lg:gap-6">
        <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-accent-400 text-accent-900 shadow-soft lg:h-24 lg:w-24 lg:rounded-3xl">
          <FlameIcon
            width={34}
            height={34}
            className="h-[34px] w-[34px] lg:h-14 lg:w-14"
          />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display font-extrabold">
            <span className="text-3xl lg:text-4xl">Streak </span>
            <span className="text-3xl lg:text-7xl">{streak}</span>
            <span className="text-3xl lg:text-4xl"> hari</span>
          </h2>
          <p className="mt-0.5 text-base leading-relaxed font-medium text-ink/70 lg:mt-1 lg:text-lg">
            {kalimat}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={handleBagikanStreak}>
              <ShareIcon width={16} height={16} />
              Bagikan streak
            </Button>
            {/* Bubble status: selalu di DOM, sembunyi via opacity,
                pola yang sama seperti PetCard. */}
            <span
              role="status"
              className={cx(
                'text-xs font-extrabold transition-opacity',
                bagikanState === 'idle'
                  ? 'opacity-0'
                  : 'text-primary-700 opacity-100',
              )}
            >
              {bagikanState === 'idle'
                ? ''
                : BAGIKAN_STREAK_MESSAGES[bagikanState]}
            </span>
          </div>
        </div>
      </div>
      <div className="mt-4 lg:mt-5">
        <WeekStreak />
      </div>
    </section>
  )
}

/**
 * Banner Premium ramping satu baris (v2.34): penutup Beranda
 * login, tampil paling bawah sesudah akordeon lencana. Menggantikan
 * perbandingan Gratis vs Premium ringkas yang sejak v2.32 tinggal
 * di tengah Beranda dan dinilai Dhinda muncul tiba-tiba; Beranda
 * login kini cukup ditutup satu kalimat ajakan + tautan ke
 * /premium. Perbandingan lengkap tetap hidup di Beranda tamu dan
 * halaman /premium. User yang sudah Premium melihat kalimat
 * status, pola yang sama seperti banner v2.31 dulu.
 */
function BannerPremiumRamping({
  premiumAktif,
}: {
  premiumAktif: boolean
}) {
  return (
    <section aria-label="Premium">
      <div className="flex flex-wrap items-center justify-between gap-x-4 rounded-2xl border border-accent-200 bg-accent-50 px-4 py-2 lg:px-5">
        <p className="py-1 text-base leading-relaxed font-semibold text-ink/80">
          {premiumAktif
            ? 'Kamu sudah Premium. Semua fitur pendalaman terbuka buatmu.'
            : 'Mau latihan tanpa batas dan pembahasan langsung kebuka? Premium jawabannya.'}
        </p>
        <Link
          to="/premium"
          className="inline-flex min-h-12 items-center gap-1.5 font-display text-base font-extrabold text-primary-700"
        >
          {premiumAktif ? 'Lihat paketmu' : 'Lihat Premium'}
          <ChevronRightIcon width={18} height={18} />
        </Link>
      </div>
    </section>
  )
}

function DashboardPage() {
  const {
    xp,
    seenQuestionIds,
    readSections,
    tryoutHistory,
    reviewQueue,
    topicStats,
  } = useStore()
  const navigate = useNavigate()
  const { user } = useAuthUser()
  // Status premium untuk banner Premium ramping di paling bawah
  // Beranda (v2.34; sebelumnya untuk perbandingan ringkas v2.32).
  const [premiumAktif, setPremiumAktif] = useState(false)
  useEffect(() => {
    if (!user) return
    let cancelled = false
    getPremiumStatus(user.id).then((status) => {
      if (!cancelled) setPremiumAktif(status.premium)
    })
    return () => {
      cancelled = true
    }
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  // Nama akun untuk sapaan hero (v2.32): username profil yang login,
  // pola yang sama seperti AccountMenu. Mode lokal (tanpa Supabase)
  // atau profil belum termuat: sapa generik "Akun".
  const [namaAkun, setNamaAkun] = useState('Akun')
  useEffect(() => {
    if (!user || !isSupabaseConfigured()) return
    let cancelled = false
    getMyProfile().then((profil) => {
      if (!cancelled && profil?.username) setNamaAkun(profil.username)
    })
    return () => {
      cancelled = true
    }
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  // reviewCountDue dan todayFocus membaca store langsung, jadi
  // dihitung ulang hanya saat antrean atau tally berubah.
  const jumlahUlas = useMemo(() => reviewCountDue(), [reviewQueue])
  const fokus = useMemo(() => todayFocus(), [topicStats])
  const terlemah = fokus.weakest
  const belumDicoba = fokus.untried[0]
  const level = getLevel(xp)
  const progress = xpProgress(xp)
  const seenByMateri = countSeenByMateri(seenQuestionIds)
  const tryoutTerakhir = tryoutHistory[tryoutHistory.length - 1]
  // Prediksi satu kalimat untuk bagian Perkembanganmu (v2.31):
  // dihitung dari fungsi yang sama dengan panel rincian di halaman
  // hasil tryout, hanya ringkasannya yang tampil di beranda.
  const prediksi = useMemo(
    () => predictFromHistory(tryoutHistory),
    [tryoutHistory],
  )
  // Ringkasan tryout terakhir untuk bagian Perkembanganmu (v2.31):
  // total skor, penyebut sesuai mode (550 untuk Akbar dan Simulasi
  // CAT, 150 untuk kilat), dan label mode yang sama seperti kartu
  // tryout terakhir versi lama.
  const totalTryoutTerakhir = tryoutTerakhir
    ? tryoutTerakhir.twk + tryoutTerakhir.tiu + tryoutTerakhir.tkp
    : 0
  const tryoutTerakhirFull = tryoutTerakhir
    ? tryoutTerakhir.mode !== 'mini'
    : false
  const maxTotalTryoutTerakhir = tryoutTerakhirFull
    ? ORIGINAL_MAX.TWK + ORIGINAL_MAX.TIU + ORIGINAL_MAX.TKP
    : TRYOUT_MAX_PER_SECTION * 3
  const labelTryoutTerakhir = !tryoutTerakhir
    ? ''
    : tryoutTerakhirFull
      ? tryoutTerakhir.mode === 'simulasi'
        ? `Simulasi CAT ${SIMULASI_TOTAL_QUESTIONS} soal`
        : `Tryout Akbar ${SIMULASI_TOTAL_QUESTIONS} soal`
      : `Tryout kilat ${TRYOUT_TOTAL_QUESTIONS} soal`
  const kalimatPrediksi = prediksi
    ? `Perkiraan kelolosanmu: ${MATERI_LIST.map(
        (m) => `${m} ${BAND_WORD[prediksi.sections[m].band]}`,
      ).join(', ')}.`
    : 'Ikut tryout kilat atau Tryout Akbar dulu, nanti aku hitung perkiraan kelolosanmu.'
  return (
    <div className="flex flex-col gap-4 lg:gap-6">
      {/* Area atas (v2.35, arahan Dhinda atas preview v2.34):
          sapaan teks biasa v2.34 dinilai masih terlalu polos dan
          kurang menarik, jadi kini area atas jadi SATU kesatuan
          hidup dua kolom (desktop; mobile bertumpuk). Kiri: satu
          kartu lembut (latar kartu putih, BUKAN band hijau yang
          sudah dibuang di v2.34) berisi tanggal, sapaan berbasis
          jam + nama akun, "Sudah siap lolos CPNS?", garis progres
          level, lalu blok streak yang DILEBUR ke kartu yang sama.
          Kanan: PetCard dengan panggung Osi besar sebagai pusat
          perhatian (lihat PetCard v2.35). Pill XP/streak tetap
          tidak diduplikasi (sudah ada pill permanen di header,
          v2.31).
          Tinggi disamakan (v2.36, koreksi Dhinda atas preview
          v2.35): grid TIDAK lagi items-start, kedua kartu meregang
          setinggi baris yang sama (h-full), jadi tidak ada ruang
          kosong mendadak di bawah kartu yang lebih pendek. Di
          kartu sapaan blok streak menempel ke bawah (mt-auto);
          di PetCard konten terpusat vertikal (lihat PetCard).
          Mobile tetap bertumpuk dengan tinggi alami.
          Susunan vertikal kartu sapaan (v2.56, verdict Dhinda
          3 Des 2026 atas v2.54): penyebaran paksa justify-between
          v2.54 dinilai "aneh", jadi DICABUT (mt-auto v2.36 juga
          tidak dipakai lagi). Kartu kembali menumpuk alami dari
          atas; sisa ruang jatuh sebagai ruang kosong di BAWAH
          blok streak, bukan celah di tengah antar blok. Sebagai
          ganti penyebaran, blok streak sendiri yang DIBESARKAN
          khusus desktop (lihat BandStreak v2.56), jadi ruang
          kosong menyusut secara alami. Mobile dinilai Dhinda
          sudah aman apa adanya: tinggi kartu alami, tampilan
          dan urutan v2.46 tidak berubah sama sekali.
          Urut ulang khusus mobile (v2.37, diperbarui v2.46):
          wadah area atas kini membungkus juga Bujuk Osi dan kartu
          "Hari ini". Di mobile (grid satu kolom + order) urutannya
          jadi kartu sapaan, PetCard, Bujuk Osi (bila tampil), baru
          "Hari ini", supaya Osi tampil langsung di bawah streak
          sesuai keputusan Dhinda. Di desktop (lg, dua kolom) tata
          letak TIDAK berubah: dua kartu atas berdampingan setinggi
          sama, Bujuk Osi dan "Hari ini" selebar penuh di bawahnya. */}
      <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
        <Card className="order-1 flex h-full flex-col p-5 lg:p-6 lg:order-none">
          <p className="text-sm font-semibold text-ink/60">
            {tanggalHariIni()}
          </p>
          <h1 className="mt-1.5 font-display font-extrabold">
            <span className="block text-3xl leading-tight lg:text-4xl">
              {sapaan()}, {namaAkun}.
            </span>
            <span className="mt-1 block text-2xl leading-snug font-semibold text-ink/70 lg:text-3xl">
              Sudah siap lolos CPNS?
            </span>
          </h1>

          {/* Progres menuju level berikutnya: dulu tinggal di
              dalam hero hijau, kini garis ringkas di kartu sapaan. */}
          <div className="mt-4">
            <ProgressBar
              value={progress.current}
              max={progress.needed}
              tone="amber"
              label="Menuju level berikutnya"
            />
            <p className="mt-1.5 text-sm font-medium text-ink/60">
              {progress.needed - progress.current} XP lagi ke Level {level + 1}
            </p>
          </div>

          {/* Blok streak: dilebur ke kartu sapaan ini (v2.35).
              Pembungkus polos (v2.56): tanpa mt-auto dan tanpa
              dorongan distribusi, blok mengalir alami sesudah
              progres dengan margin atas bawaannya (mt-5); sisa
              ruang kartu jatuh di bawah blok ini. */}
          <div>
            <BandStreak />
          </div>
        </Card>
        <PetCard className="order-2 h-full lg:order-none" />

        {/* Bujuk Osi: tampil hanya saat streak putus dan masih bisa
            dibujuk. Ikut di dalam wadah area atas (v2.37) supaya
            di mobile ia tetap menempel sesudah kartu sapaan; di
            desktop ia selebar penuh di bawah dua kartu atas. */}
        <BujukOsiCard className="order-3 lg:order-none lg:col-span-2" />

      {/* Kartu Hari ini (v2.34): TAB DIBUANG TOTAL atas arahan
          Dhinda. Misi harian + fokus + ulas (isi tab "Misi & fokus"
          dulu) langsung tampil dalam satu tampilan, tanpa klik.
          PetCard tidak lagi di sini: sejak v2.34 ia berdiri di
          area atas, dan sejak v2.35 tampil dengan panggung Osi
          besar di kolom kanan area atas. Judul kartu "Hari ini"
          tetap tampil SATU kali. Sejak v2.37 section ini ikut di
          dalam wadah area atas: di mobile ia tampil SEBELUM
          PetCard (order-3), di desktop selebar penuh di bawah dua
          kartu atas (lg:col-span-2). Sejak v2.46 urutan mobile
          berubah: section ini tampil SESUDAH PetCard (order-4). */}
      <section
        aria-label="Hari ini"
        className="order-4 lg:order-none lg:col-span-2"
      >
        <Card className="p-5 lg:p-6">
          <h2 className="font-display text-xl font-extrabold">
            Hari ini
          </h2>

          <div className="mt-5">
            <div className="grid items-start gap-5 lg:grid-cols-2">
              <DailyMissions />
              <div className="flex flex-col gap-5">
    <section aria-label="Fokus hari ini">
            <div className="mb-3">
              <p className="kicker">Rencana belajarmu</p>
              <h2 className="mt-1 font-display text-xl font-extrabold">
                Fokus hari ini
              </h2>
            </div>
            <div className="rounded-2xl bg-paper p-4">
              {terlemah ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={MATERI_TONE[terlemah.materi]}>
                      {terlemah.materi}
                    </Badge>
                    <span className="text-sm font-semibold text-ink/70">
                      {MATERI_META[terlemah.materi].nama}
                    </span>
                  </div>
                  <p className="mt-2 font-display text-lg leading-snug font-extrabold">
                    {terlemah.subtopik}
                  </p>
                  <p className="mt-0.5 text-sm leading-relaxed font-medium text-ink/70">
                    {terlemah.correct} benar dari {terlemah.total} soal (
                    {Math.round(terlemah.accuracy * 100)}%). Topik ini yang
                    paling sering bikin kamu salah, gas kejar yuk.
                  </p>
                  <ProgressBar
                    value={terlemah.correct}
                    max={terlemah.total}
                    tone={MATERI_TONE[terlemah.materi]}
                    label={`Akurasi ${terlemah.subtopik}`}
                    className="mt-2"
                  />
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      onClick={() =>
                        navigate('/latihan/jalan', {
                          state: {
                            materi: terlemah.materi,
                            subtopik: terlemah.subtopik,
                          },
                        })
                      }
                    >
                      <TargetIcon width={16} height={16} />
                      Drill {DRILL_DEFAULT_COUNT} soal topik ini
                    </Button>
                    <Link to="/belajar">
                      <Button size="sm" variant="outline">
                        <BookIcon width={16} height={16} />
                        Baca materi {terlemah.materi}
                      </Button>
                    </Link>
                  </div>
                  {belumDicoba && (
                    <p className="mt-3 border-t border-dashed border-line pt-3 text-xs leading-relaxed font-medium text-ink/60">
                      Belum dicoba: {belumDicoba.materi}{' '}
                      {belumDicoba.subtopik} ({belumDicoba.questionCount}{' '}
                      soal). Siapa tahu jadi andalanmu berikutnya.
                    </p>
                  )}
                </>
              ) : (
                <div className="text-center">
                  <Mascot mood="semangat" size={64} className="mx-auto" />
                  <p className="mt-1 text-xs font-extrabold text-ink/50">
                    {MASCOT_NAME}
                  </p>
                  <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed font-medium text-ink/70">
                    Ikut drill atau tryout kilat dulu, nanti aku susun fokus
                    belajarmu.
                  </p>
                  <Link to="/latihan" className="mt-3 inline-block">
                    <Button size="sm">
                      Mulai latihan
                      <ChevronRightIcon width={16} height={16} />
                    </Button>
                  </Link>
                </div>
              )}
            </div>
          </section>
    <div className="rounded-2xl bg-paper p-4">
            <div className="flex items-start gap-3">
              <span
                className={cx(
                  'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                  jumlahUlas > 0
                    ? 'bg-accent-100 text-accent-700'
                    : 'bg-primary-100 text-primary-700',
                )}
              >
                {jumlahUlas > 0 ? (
                  <ClockIcon width={20} height={20} />
                ) : (
                  <CheckIcon width={20} height={20} />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-lg font-extrabold">
                  Ulas soal salah
                </h2>
                {jumlahUlas > 0 ? (
                  <>
                    <p className="mt-0.5 text-sm leading-relaxed font-medium text-ink/70">
                      Soal yang perlu diulas hari ini:{' '}
                      <span className="font-extrabold text-ink">
                        {jumlahUlas} soal
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed font-medium text-ink/60">
                      Soal yang pernah salah dijawab, muncul lagi biar makin
                      nempel. Satu sesi ulas {REVIEW_SESSION_MAX} soal.
                    </p>
                    <Link to="/latihan/ulas" className="mt-3 inline-block">
                      <Button size="sm" variant="secondary">
                        Mulai ulas
                        <ChevronRightIcon width={16} height={16} />
                      </Button>
                    </Link>
                  </>
                ) : (
                  <p className="mt-0.5 text-sm leading-relaxed font-medium text-ink/70">
                    Belum ada yang perlu diulas, lanjutkan belajarmu.
                  </p>
                )}
              </div>
            </div>
          </div>
              </div>
            </div>
          </div>

        </Card>
      </section>
      </div>

      {/* Pintasan: tile navigasi ringkas ke menu yang sudah ada.
          Menggantikan kartu teaser besar dan bagian "Mau ngapain hari
          ini?" (v2.4). Sejak v2.27 ada 6 tile (tile Info CPNS
          ditambah; tile Tips Osi dihapus di v2.25): di HP 2 kolom
          tiga baris, dari sm ke atas 3 kolom dua baris, semua tile
          utuh seukuran. */}
      <nav
        aria-label="Pintasan"
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:gap-4"
      >
        {NAV_TILES.map(
          ({ to, label, deskripsi, icon: Icon, tone, sorot }) => (
            <Link key={to} to={to}>
              {/* Vertikal di mobile (tile 2 kolom sempit: judul + badge
                  tidak muat sebaris dengan ikon), horizontal mulai
                  sm. Baris judul boleh membungkus supaya badge tidak
                  pernah meluber keluar tile. Tile yang disorot (Main)
                  memakai border hijau + latar hijau sangat muda,
                  tanpa kartu warna penuh (aturan Lapang). */}
              <Card
                className={cx(
                  'flex h-full flex-col gap-2 p-3.5 transition-transform hover:-translate-y-0.5 sm:flex-row sm:items-center sm:gap-3 sm:p-4',
                  sorot && 'border-primary-300 bg-primary-50/60',
                )}
              >
                <span
                  className={cx(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl sm:h-11 sm:w-11',
                    tone,
                  )}
                >
                  <Icon width={22} height={22} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5 font-display text-base font-extrabold">
                    {label}
                    {sorot && <Badge tone="green">Seru!</Badge>}
                  </span>
                  <span className="block truncate text-xs leading-snug font-medium text-ink/60">
                    {deskripsi}
                  </span>
                </span>
                <ChevronRightIcon
                  width={18}
                  height={18}
                  className="hidden shrink-0 text-ink/40 sm:block"
                />
              </Card>
            </Link>
          ),
        )}
      </nav>

      {/* Ajakan main game (v2.6): satu baris singkat di bawah tile
          pintasan, karena game adalah daya jual utama app. */}
      <p className="-mt-1 text-center text-sm font-medium text-ink/60 lg:-mt-3">
        Bosen baca materi?{' '}
        <Link
          to="/main"
          className="font-bold text-primary-700 underline decoration-primary-300 underline-offset-2 hover:text-primary-800"
        >
          Main game dulu
        </Link>
        , XP-nya tetap jalan.
      </p>

      {/* Perkembanganmu (v2.31): progres materi, tryout terakhir, dan
          prediksi digabung dalam satu kartu. Progres per materi cukup
          satu bar per subtes (baca) plus angka soal dilihat; tryout
          terakhir tampil ringkas satu baris (total, label mode,
          tanggal, status lulus); prediksi jadi satu kalimat dari
          pita per subtes. Rincian per subtes tetap lengkap di panel
          hasil tryout. */}
      <section aria-label="Perkembanganmu">
        <p className="kicker">Perkembanganmu</p>
        <h2 className="mt-1 mb-3 font-display text-xl font-extrabold">
          Progres dan perkiraan
        </h2>
        <Card className="p-5 lg:p-6">
          <div className="grid gap-3 sm:grid-cols-3 lg:gap-4">
            {MATERI_LIST.map((materi) => {
              const totalSoal = countTotalByMateri(materi)
              const seen = seenByMateri[materi]
              const baca = materiReadProgress(materi, readSections)
              return (
                <Link key={materi} to="/belajar">
                  <div className="h-full rounded-2xl bg-paper p-4 transition-transform hover:-translate-y-0.5">
                    <span
                      className={`mb-3 block h-1.5 w-12 rounded-full ${MATERI_AKSEN[materi]}`}
                    />
                    <div className="flex items-center gap-2">
                      <span className="font-display text-lg font-extrabold">
                        {materi}
                      </span>
                      <Badge tone={MATERI_TONE[materi]}>
                        {MATERI_META[materi].nama}
                      </Badge>
                    </div>
                    <div className="mt-3">
                      <div className="mb-1 flex justify-between text-xs">
                        <span className="font-semibold text-ink/70">
                          Materi dibaca
                        </span>
                        <span className="font-extrabold">
                          {baca.read}/{baca.total} bagian · {baca.percent}%
                        </span>
                      </div>
                      <ProgressBar
                        value={baca.read}
                        max={baca.total}
                        tone={MATERI_TONE[materi]}
                        label={`Progres baca ${materi}`}
                      />
                    </div>
                    <p className="mt-2.5 text-xs leading-relaxed font-medium text-ink/60">
                      {seen} dari {totalSoal} soal sudah dilihat,{' '}
                      {totalSoal - seen} soal baru tersisa.
                    </p>
                  </div>
                </Link>
              )
            })}
          </div>

          <div className="mt-5 border-t border-dashed border-line pt-5">
            <h3 className="font-display text-lg font-extrabold">
              Tryout terakhir
            </h3>
            {tryoutTerakhir ? (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-display text-2xl font-extrabold">
                    {totalTryoutTerakhir.toLocaleString('id-ID')}
                    <span className="text-base font-semibold text-ink/60">
                      {' '}
                      / {maxTotalTryoutTerakhir}
                    </span>
                  </p>
                  <p className="mt-0.5 text-sm font-medium text-ink/60">
                    {labelTryoutTerakhir} ·{' '}
                    {formatTanggalTryout(tryoutTerakhir.date)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={tryoutTerakhir.passed ? 'green' : 'neutral'}>
                    {tryoutTerakhir.passed ? 'Lulus' : 'Belum lulus'}
                  </Badge>
                  <Link to="/tryout">
                    <Button variant="outline" size="sm">
                      Coba tryout lagi
                    </Button>
                  </Link>
                </div>
              </div>
            ) : (
              <div className="mt-3 flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
                <div className="shrink-0">
                  <Mascot mood="semangat" size={72} className="mx-auto" />
                  <p className="mt-1 text-center text-xs font-extrabold text-ink/50">
                    {MASCOT_NAME}
                  </p>
                </div>
                <div>
                  <p className="font-display text-lg font-extrabold">
                    Kamu belum pernah tryout nih
                  </p>
                  <p className="mt-1 max-w-sm text-sm leading-relaxed text-ink/60">
                    Coba tryout kilat dulu yuk: 30 soal (10 TWK, 10 TIU,
                    10 TKP) dalam 27 menit, lengkap dengan skor dan
                    prediksi kelolosanmu.
                  </p>
                  <Link to="/tryout" className="mt-3 inline-block">
                    <Button size="sm">Mulai tryout kilat</Button>
                  </Link>
                </div>
              </div>
            )}
          </div>

          <div className="mt-5 border-t border-dashed border-line pt-5">
            <h3 className="font-display text-lg font-extrabold">
              Perkiraan kelolosan
            </h3>
            <p className="mt-1 text-base leading-relaxed font-medium text-ink/70">
              {kalimatPrediksi}
            </p>
          </div>
        </Card>
      </section>

      {/* Lencana pencapaian */}
      <BadgeShowcase />

      {/* Banner Premium ramping satu baris (v2.34): penutup
          Beranda login, paling bawah sesudah lencana. Perbandingan
          Gratis vs Premium TIDAK lagi tampil di Beranda login;
          perbandingan lengkap tetap hidup di Beranda tamu dan
          halaman /premium. */}
      <BannerPremiumRamping premiumAktif={premiumAktif} />
    </div>
  )
}

/**
 * Beranda kondisional (redesign v2):
 * - Supabase terkonfigurasi + belum login: landing page marketing.
 * - Sudah login, atau Supabase belum terkonfigurasi (mode lokal):
 *   dashboard seperti biasa.
 * Selama status login masih dimuat, tampilkan placeholder singkat agar
 * tidak ada kilatan konten yang salah.
 */
export function HomePage() {
  const configured = isSupabaseConfigured()
  const { user, loading } = useAuthUser()

  if (configured && loading) {
    return (
      <div className="py-24 text-center">
        <p className="text-base font-medium text-ink/60">Memuat...</p>
      </div>
    )
  }

  if (configured && !user) {
    return <LandingPage />
  }

  return <DashboardPage />
}
