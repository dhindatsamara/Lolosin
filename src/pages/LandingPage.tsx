import { useEffect, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ProgressBar } from '../components/ui/ProgressBar'
import { InteractiveMascot } from '../components/InteractiveMascot'
import {
  BookIcon,
  BriefcaseIcon,
  CheckIcon,
  ClockIcon,
  FlameIcon,
  GamepadIcon,
  InfoIcon,
  TargetIcon,
  TrophyIcon,
  ZapIcon,
} from '../components/icons'
import { MASCOT_NAME } from '../lib/mascot'
import { getPetStage } from '../lib/pet'
import { MISSION_POOL, type MissionDef } from '../lib/missions'
import { getRankTitle } from '../lib/ranks'
import { REVIEW_INTERVALS } from '../lib/review'
import { getLevel, xpProgress } from '../lib/store'
import type { LeaderboardEntry } from '../lib/leaderboard'
import { GratisPremiumRingkas } from '../components/GratisPremiumRingkas'
import {
  currentEventWindow,
  fetchAkbarLeaderboard,
  formatEventLabel,
} from '../lib/tryoutAkbar'
import { cx } from '../lib/utils'

/* ------------------------------------------------------------------ */
/* Pintu utama (v2.31): kartu tautan nyata ke halaman inti.            */
/* Deskripsi Belajar dan Tryout sengaja memuat frasa fitur resmi       */
/* (Materi SKD, Latihan per topik, Tryout kilat, Tryout Akbar).        */
/* v2.32: kartu Latihan DITAMBAH (di v2.31 kelupaan) jadi enam kartu;  */
/* deskripsinya mengikuti isi halaman /latihan sebenarnya: drill per   */
/* topik + ulas soal salah (Benar/Salah Kilat tinggal di menu Main).   */
/* ------------------------------------------------------------------ */
const PINTU_UTAMA = [
  {
    to: '/belajar',
    icon: BookIcon,
    tone: 'bg-primary-100 text-primary-700',
    judul: 'Belajar',
    deskripsi:
      'Materi SKD lengkap buat TWK, TIU, dan TKP, plus latihan per topik dengan pembahasan tiap opsi.',
    baru: false,
  },
  {
    to: '/latihan',
    icon: TargetIcon,
    tone: 'bg-accent-100 text-accent-700',
    judul: 'Latihan',
    deskripsi:
      'Drill per topik, 10 soal per sesi dengan pembahasan langsung, plus ulas soal salah biar makin nempel.',
    baru: false,
  },
  {
    to: '/tryout',
    icon: TrophyIcon,
    tone: 'bg-accent-100 text-accent-700',
    judul: 'Tryout',
    deskripsi:
      'Tryout kilat buat latihan cepat, dan Tryout Akbar 110 soal tiap Minggu dengan passing grade asli.',
    baru: false,
  },
  {
    to: '/main',
    icon: GamepadIcon,
    tone: 'bg-tiu-soft text-tiu',
    judul: 'Main',
    deskripsi:
      'Battle 1v1, sesi bareng, dan kuis kilat. Soalnya tetap soal CPNS, suasananya aja yang beda.',
    baru: false,
  },
  {
    to: '/formasi',
    icon: BriefcaseIcon,
    tone: 'bg-tkp-soft text-tkp',
    judul: 'Formasi',
    deskripsi:
      'Cari jabatan CPNS 2026 yang cocok sama jurusanmu, lengkap dengan gaji dan tunjangannya.',
    baru: false,
  },
  {
    to: '/info-cpns',
    icon: InfoIcon,
    tone: 'bg-primary-100 text-primary-700',
    judul: 'Info CPNS',
    deskripsi:
      'Jadwal seleksi, dokumen resmi, panduan gaji, dan aturan penting, semuanya dari sumber resmi.',
    baru: true,
  },
] as const

/* ------------------------------------------------------------------ */
/* Data contoh untuk preview gamifikasi di akordeon "Kenapa nagih?".   */
/* Angka-angka ini dihitung dari fungsi dan data nyata app (level,     */
/* gelar, misi, jadwal ulas) supaya preview tidak ngawur; yang fiktif  */
/* hanya progres contohnya, dan panelnya diberi label jelas            */
/* "Contoh tampilan". Tidak ada nama atau skor orang palsu.            */
/* ------------------------------------------------------------------ */

/** XP contoh: 2.150 XP = Level 7, gelar "Ksatria SKD". */
const DEMO_XP = 2150
const DEMO_LEVEL = getLevel(DEMO_XP)
const DEMO_PROGRESS = xpProgress(DEMO_XP)
const DEMO_STREAK = 12
/** Stage peliharaan pada streak contoh (12 hari = kacamata keren). */
const DEMO_PET_STAGE = getPetStage(DEMO_STREAK).stage
const DEMO_ULAS_JATUH_TEMPO = 8

function misiById(id: string): MissionDef {
  return (
    MISSION_POOL.find((m) => m.id === id) ?? MISSION_POOL[0]!
  )
}

const DEMO_MISI: { def: MissionDef; progress: number }[] = [
  { def: misiById('drill-1'), progress: 1 },
  { def: misiById('benar-10'), progress: 7 },
  { def: misiById('drill-tkp'), progress: 0 },
]

const DEMO_HARI = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']

/* ------------------------------------------------------------------ */
/* Papan Peringkat landing (v2.5, poin 4b)                             */
/* ------------------------------------------------------------------ */

/** Hadiah juara leaderboard mingguan: premium + lencana prestise. */
const HADIAH_PERINGKAT = [
  { juara: 1, medali: '🥇', premium: '30 hari' },
  { juara: 2, medali: '🥈', premium: '14 hari' },
  { juara: 3, medali: '🥉', premium: '7 hari' },
] as const

/** Warna lingkaran peringkat: 1 emas, 2 perak, 3 perunggu. */
function rankCircleClass(rank: number): string {
  if (rank === 1) return 'bg-accent-400 text-ink'
  if (rank === 2) return 'bg-white text-ink'
  if (rank === 3) return 'bg-orange-200 text-orange-800'
  return 'bg-ink/5 text-ink/70'
}

/**
 * Bagian "Papan Peringkat" di landing: tiga besar minggu berjalan dari
 * leaderboard Supabase. Hanya data ASLI yang ditampilkan; bila minggu
 * ini belum ada skor, fetch gagal, atau Supabase belum aktif,
 * tampilkan struktur hadiah. Tidak pernah menampilkan nama atau skor
 * palsu.
 *
 * v2.31: tombol daftar dibuang dari bagian ini (ajakan daftar cukup di
 * hero dan CTA penutup); kedua status kini punya tautan ke peringkat
 * lengkap.
 */
function PapanPeringkatSection() {
  // null = masih mengambil data; [] = minggu ini kosong / fetch gagal.
  const [top3, setTop3] = useState<LeaderboardEntry[] | null>(null)
  const eventLabel = formatEventLabel(currentEventWindow().start)

  useEffect(() => {
    let cancelled = false
    void fetchAkbarLeaderboard(currentEventWindow())
      .then((entries) => {
        if (!cancelled) setTop3(entries.slice(0, 3))
      })
      .catch(() => {
        // fetchAkbarLeaderboard tidak pernah melempar, tapi jaga-jaga:
        // gagal fetch tampilkan fallback hadiah, jangan crash.
        if (!cancelled) setTop3([])
      })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <section aria-label="Papan peringkat minggu ini">
      <p className="kicker">Papan Peringkat</p>
      <h2 className="mt-2 max-w-2xl font-display text-3xl font-extrabold lg:text-4xl">
        Siapa yang paling siap minggu ini?
      </h2>
      <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink/70">
        Skor Tryout Akbar terbaik tiap minggu masuk papan peringkat. Tiga
        besar dapat premium gratis plus lencana prestise. Minggu ini
        (event {eventLabel}):
      </p>

      {top3 === null ? (
        <Card className="mt-8 p-6 text-center lg:p-8">
          <p className="text-sm font-bold text-ink/60">
            Lagi ngambil peringkat minggu ini...
          </p>
        </Card>
      ) : top3.length > 0 ? (
        <>
          <ol className="mt-8 space-y-3">
            {top3.map((entry) => (
              <li key={entry.userId}>
                <Card className="py-3">
                  <div className="flex items-center gap-3">
                    <span
                      className={cx(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line font-display text-base font-extrabold',
                        rankCircleClass(entry.rank),
                      )}
                    >
                      {entry.rank}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-base font-extrabold">
                        {entry.username}
                      </p>
                      <p className="mt-0.5 truncate text-xs font-medium text-ink/60">
                        {entry.formasi ?? 'Formasi belum diisi'}
                      </p>
                      <p className="mt-0.5 text-xs font-semibold text-ink/60">
                        TWK {entry.twk} · TIU {entry.tiu} · TKP {entry.tkp}
                      </p>
                    </div>
                    <p className="shrink-0 text-right font-display text-xl font-extrabold">
                      {entry.total}
                      <span className="block text-[11px] font-semibold text-ink/50">
                        dari 550
                      </span>
                    </p>
                  </div>
                </Card>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm leading-relaxed font-medium text-ink/70">
            Juara 1 dapat premium 30 hari, juara 2 premium 14 hari, juara 3
            premium 7 hari, semuanya plus lencana prestise. Masih ada
            waktu buat nyalip mereka minggu ini.
          </p>
          <div className="mt-5">
            <Link to="/leaderboard">
              <Button size="lg" variant="outline">
                Lihat peringkat lengkap
              </Button>
            </Link>
          </div>
        </>
      ) : (
        <>
          <div className="mt-8 grid gap-4 sm:grid-cols-3 lg:gap-6">
            {HADIAH_PERINGKAT.map(({ juara, medali, premium }) => (
              <Card key={juara} className="reveal card-lift p-5 text-center lg:p-6">
                <p className="text-4xl" aria-hidden="true">
                  {medali}
                </p>
                <h3 className="mt-3 font-display text-lg font-extrabold">
                  Juara {juara}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink/70">
                  Premium {premium} + lencana prestise yang bisa dipamerin.
                </p>
              </Card>
            ))}
          </div>
          <p className="mt-4 text-sm leading-relaxed font-medium text-ink/70">
            Minggu ini belum ada yang masuk papan peringkat. Kursinya
            masih kosong semua.
          </p>
          <div className="mt-5">
            <Link to="/leaderboard">
              <Button size="lg" variant="outline">
                Lihat peringkat lengkap
              </Button>
            </Link>
          </div>
        </>
      )}
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* "Kenapa nagih?" (v2.31, dibuka penuh di v2.32 amendemen 2): empat   */
/* cuplikan gamifikasi tampil LANGSUNG terbuka sebagai kartu yang      */
/* terlihat, tanpa akordeon dan tanpa klik, supaya pengunjung          */
/* langsung melihat dan tertarik. Pil "Contoh tampilan" menandai       */
/* angkanya sebagai contoh, bukan data pengguna beneran.               */
/* ------------------------------------------------------------------ */
function KenapaNagihSection() {
  return (
    <section aria-label="Fitur gamifikasi">
      <p className="kicker">Kenapa nagih?</p>
      <h2 className="mt-2 max-w-2xl font-display text-3xl font-extrabold lg:text-4xl">
        Belajar yang bikin ketagihan, bukan ketiduran
      </h2>
      <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink/70">
        Tiap jawaban benar ada hasilnya: XP naik, streak makin panjang,
        soal salah diingetin lagi pas waktunya. Contoh panel XP, streak,
        misi harian, dan ulas soalnya bisa kamu lihat langsung di bawah.
      </p>

      <Card className="reveal mt-8 p-5 lg:p-6">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-accent-100 px-3 py-1.5 text-xs font-extrabold text-accent-800">
              Contoh tampilan
            </span>
            <p className="text-xs font-bold text-ink/50">
              Angka di bawah ini contoh, bukan data pengguna beneran.
            </p>
          </div>

          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            {/* Level + XP */}
            <div className="rounded-2xl bg-paper p-4">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-100 text-accent-700">
                  <ZapIcon width={18} height={18} />
                </span>
                <h3 className="font-display text-base font-extrabold">
                  Naik level, kumpulin XP
                </h3>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-ink/70">
                Tiap drill, tryout, dan misi ngasih XP. Makin banyak XP,
                makin tinggi level dan gelarmu.
              </p>
              <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-display text-lg font-extrabold">
                  Level {DEMO_LEVEL} · {getRankTitle(DEMO_LEVEL)}
                </p>
                <p className="text-sm font-extrabold text-accent-700">
                  {DEMO_XP.toLocaleString('id-ID')} XP
                </p>
              </div>
              <div
                className="mt-2 h-3 w-full overflow-hidden rounded-full bg-ink/10"
                role="progressbar"
                aria-valuenow={DEMO_PROGRESS.current}
                aria-valuemin={0}
                aria-valuemax={DEMO_PROGRESS.needed}
                aria-label="Contoh progres XP menuju level berikutnya"
              >
                <div
                  className="xp-fill h-full bg-accent-500"
                  style={
                    {
                      '--xp-fill': DEMO_PROGRESS.current / DEMO_PROGRESS.needed,
                    } as CSSProperties
                  }
                />
              </div>
              <p className="mt-1.5 text-xs font-bold text-ink/60">
                {(DEMO_PROGRESS.needed - DEMO_PROGRESS.current).toLocaleString(
                  'id-ID',
                )}{' '}
                XP lagi ke Level {DEMO_LEVEL + 1} ·{' '}
                {getRankTitle(DEMO_LEVEL + 1)}
              </p>
            </div>

            {/* Streak */}
            <div className="rounded-2xl bg-paper p-4">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-twk-soft text-twk">
                  <FlameIcon width={18} height={18} />
                </span>
                <h3 className="font-display text-base font-extrabold">
                  Streak yang nagih dijaga
                </h3>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-ink/70">
                Belajar tiap hari biar apinya nggak padam. Sekali bolos,
                hitungan mulai dari nol lagi.
              </p>
              <p className="mt-3 font-display text-xl font-extrabold">
                🔥 {DEMO_STREAK} hari beruntun
              </p>
              <div className="mt-2.5 grid grid-cols-7 gap-1.5">
                {DEMO_HARI.map((hari, i) => {
                  const active = i < 6
                  const isToday = i === 6
                  return (
                    <div
                      key={hari}
                      className="flex flex-col items-center gap-1.5"
                    >
                      <span
                        className={cx(
                          'flex h-9 w-9 items-center justify-center rounded-full text-sm font-extrabold',
                          active
                            ? 'bg-primary-600 text-white'
                            : isToday
                              ? 'bg-accent-400 text-ink'
                              : 'bg-ink/5 text-ink/40',
                        )}
                        aria-label={`${hari} ${active ? 'belajar' : 'hari ini'}`}
                      >
                        {active ? (
                          <CheckIcon width={16} height={16} />
                        ) : (
                          hari[0]
                        )}
                      </span>
                      <span
                        className={cx(
                          'text-[11px] font-bold',
                          isToday ? 'text-ink' : 'text-ink/50',
                        )}
                      >
                        {hari}
                      </span>
                    </div>
                  )
                })}
              </div>
              <p className="mt-2.5 text-xs leading-relaxed font-bold text-ink/60">
                {MASCOT_NAME} juga ikut tumbuh: streak {DEMO_STREAK} hari
                bikin dia jadi {DEMO_PET_STAGE.nama}.
              </p>
            </div>

            {/* Misi harian */}
            <div className="rounded-2xl bg-paper p-4">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-tiu-soft text-tiu">
                  <TargetIcon width={18} height={18} />
                </span>
                <h3 className="font-display text-base font-extrabold">
                  Misi harian
                </h3>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-ink/70">
                Tiga misi baru tiap hari. Selesaikan, klaim XP-nya.
              </p>
              <div className="mt-3 space-y-2.5">
                {DEMO_MISI.map(({ def, progress }) => (
                  <div key={def.id} className="rounded-xl bg-white p-3 shadow-soft">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm leading-snug font-extrabold">
                        {def.judul}
                      </p>
                      <span className="shrink-0 text-xs font-extrabold text-ink/60">
                        {progress}/{def.target}
                      </span>
                    </div>
                    <ProgressBar
                      value={progress}
                      max={def.target}
                      tone="primary"
                      label={`Contoh progres misi ${def.judul}`}
                      className="mt-2"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Ulas soal salah */}
            <div className="rounded-2xl bg-paper p-4">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-100 text-accent-700">
                  <ClockIcon width={18} height={18} />
                </span>
                <h3 className="font-display text-base font-extrabold">
                  Ulas soal salah, sampai nempel
                </h3>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-ink/70">
                Soal yang pernah kamu jawab salah nggak hilang begitu
                aja. Lolosin ngingetin lagi pas waktunya, dengan jeda yang
                makin panjang tiap kamu berhasil jawab benar.
              </p>
              <p className="mt-3 text-xs font-extrabold tracking-wide text-ink/60 uppercase">
                Jadwal ulas (hari)
              </p>
              <ol className="mt-2 flex flex-wrap items-center gap-2">
                {REVIEW_INTERVALS.map((hari, i) => (
                  <li key={hari} className="flex items-center gap-2">
                    <span
                      className={cx(
                        'flex h-10 w-10 items-center justify-center rounded-full font-display text-base font-extrabold',
                        i === 0
                          ? 'bg-primary-600 text-white'
                          : 'bg-white text-ink shadow-soft',
                      )}
                    >
                      {hari}
                    </span>
                    {i < REVIEW_INTERVALS.length - 1 && (
                      <span
                        className="text-sm font-extrabold text-ink/30"
                        aria-hidden="true"
                      >
                        →
                      </span>
                    )}
                  </li>
                ))}
              </ol>
              <p className="mt-3 text-sm font-bold text-ink/70">
                Contoh: {DEMO_ULAS_JATUH_TEMPO} soal jatuh tempo buat diulas
                hari ini. Lima kali benar beruntun, soal dianggap nempel.
              </p>
            </div>
          </div>
      </Card>
    </section>
  )
}

/**
 * Beranda untuk pengunjung yang belum login: landing page marketing
 * yang mengajak daftar atau masuk. Muncul hanya saat Supabase
 * terkonfigurasi dan belum ada sesi login (lihat HomePage).
 *
 * v2.31 (audit Beranda 1 Des 2026): diringkas dari 9 bagian menjadi 6
 * blok: hero ramping, pintu utama 5 kartu tautan nyata, papan
 * peringkat asli, akordeon "Kenapa nagih?" yang tertutup secara
 * bawaan, perbandingan Gratis vs Premium ringkas dengan harga asli
 * dari pricing.ts, dan CTA penutup kecil. Bagian Kenalan Osi, kartu
 * fitur lama, kartu game per judul, dan cara pakai dibuang; tombol
 * daftar hanya muncul di hero dan CTA penutup.
 *
 * v2.32 (penilaian Dhinda atas preview v2.31 + amendemen 2):
 * pintu utama jadi 6 kartu (Latihan ditambah), contoh gamifikasi
 * "Kenapa nagih?" tampil langsung terbuka tanpa akordeon,
 * perbandingan Gratis vs Premium diganti section ringkas BARU yang
 * kontrasnya kuat (GratisPremiumRingkas: kartu Gratis kalem dengan
 * batasan berkunci, kartu Premium hijau tua menonjol berlencana;
 * section lengkap di halaman /premium tidak berubah), dan jarak
 * antar blok dikencangkan (gap 8/12, sebelumnya 14/20) supaya
 * halaman terasa mengalir.
 */
export function LandingPage() {
  return (
    <div className="flex flex-col gap-8 lg:gap-12">
      {/* Blok 1: Hero ramping, panel hijau solid tanpa tekstur */}
      <section className="overflow-hidden rounded-3xl bg-primary-800 px-6 py-10 text-white shadow-soft-lg lg:px-12 lg:py-14">
        <div className="grid items-center gap-10 lg:grid-cols-[1.15fr_1fr] lg:gap-6">
          <div>
            <p className="text-xs font-extrabold tracking-[0.14em] text-accent-300 uppercase">
              Belajar CPNS, anti bosan
            </p>
            <h1 className="mt-4 max-w-3xl font-display text-4xl leading-[1.05] font-extrabold lg:text-6xl">
              Belajar CPNS rasa{' '}
              {/* Titik di dalam span supaya tidak yatim di baris sendiri
                  saat judul membungkus di layar kecil. */}
              <span className="hl-marker">main game.</span>
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-primary-100 lg:text-lg">
              Naik level, kumpulin lencana, jaga streak, dan adu skor tiap
              minggu. Materi SKD, latihan per topik, tryout kilat, sampai
              Tryout Akbar, semuanya dalam satu aplikasi dan gratis buat
              mulai.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/auth?mode=daftar">
                <Button size="lg" variant="secondary">
                  Daftar gratis
                </Button>
              </Link>
              <Link to="/auth">
                <Button
                  size="lg"
                  variant="outline"
                  className="border-white/40 bg-transparent text-white hover:border-white hover:bg-white/10 hover:text-white"
                >
                  Masuk
                </Button>
              </Link>
            </div>
            <p className="mt-4 text-sm font-medium text-primary-200">
              Gratis buat mulai, tanpa ribet.
            </p>
          </div>

          {/* Panggung maskot: blob lembut + maskot interaktif */}
          <div className="relative mx-auto w-full max-w-xs sm:max-w-sm">
            <div
              className="blob-soft absolute inset-x-6 top-10 bottom-4 bg-primary-700/70"
              aria-hidden="true"
            />
            <div
              className="blob-soft absolute inset-x-14 top-4 bottom-14 bg-accent-400/25"
              aria-hidden="true"
            />
            <InteractiveMascot
              size={220}
              mascotClassName="float-soft h-auto w-44 sm:w-52 lg:w-56"
            />
            <p className="relative z-10 mt-1 text-center text-xs font-bold text-primary-200/80">
              Coba tekan {MASCOT_NAME}!
            </p>
          </div>
        </div>
      </section>

      {/* Blok 2: Pintu utama, enam kartu tautan nyata (v2.32:
          Latihan ditambah; grid 2 kolom x 3 baris di HP, 3 kolom x
          2 baris di desktop, semua kartu seragam) */}
      <section aria-label="Pintu utama">
        <p className="kicker">Mulai dari sini</p>
        <h2 className="mt-2 max-w-2xl font-display text-3xl font-extrabold lg:text-4xl">
          Mau mulai dari mana?
        </h2>
        <div className="mt-8 grid gap-4 grid-cols-2 lg:grid-cols-3 lg:gap-5">
          {PINTU_UTAMA.map(({ to, icon: Icon, tone, judul, deskripsi, baru }) => (
            <Link key={to} to={to} className="block h-full">
              <Card
                className={cx(
                  'reveal card-lift flex h-full flex-col p-5',
                  baru && 'border-primary-300 bg-primary-50/60',
                )}
              >
                <span
                  className={`flex h-12 w-12 items-center justify-center rounded-xl ${tone}`}
                >
                  <Icon width={24} height={24} />
                </span>
                <h3 className="mt-4 flex items-center gap-2 font-display text-lg font-extrabold">
                  {judul}
                  {baru && (
                    <span className="rounded-full bg-accent-400 px-2 py-0.5 text-[11px] font-extrabold text-ink">
                      Baru
                    </span>
                  )}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink/70">
                  {deskripsi}
                </p>
                <span className="mt-auto inline-flex items-center gap-1.5 pt-4 text-sm font-extrabold text-primary-700">
                  Buka
                  <span aria-hidden="true">→</span>
                </span>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      {/* Blok 3: Papan Peringkat, tiga besar minggu berjalan (data
          asli) atau struktur hadiah bila minggu ini masih kosong */}
      <PapanPeringkatSection />

      {/* Blok 4: Kenapa nagih, contoh gamifikasi tampil langsung */}
      <KenapaNagihSection />

      {/* Blok 5: Gratis vs Premium ringkas BARU (v2.32 amendemen 2):
          etalase penjualan dengan kontras kuat (GratisPremiumRingkas,
          komponen yang sama dengan di Beranda login). Section
          lengkapnya tetap hidup utuh di halaman /premium. Tamu belum
          login, jadi status premium selalu false. */}
      <GratisPremiumRingkas premiumAktif={false} />

      {/* Blok 6: CTA penutup kecil */}
      <section className="rounded-3xl bg-primary-800 px-6 py-8 text-white shadow-soft-lg lg:px-10">
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div>
            <h2 className="max-w-xl font-display text-2xl font-extrabold lg:text-3xl">
              Yuk mulai persiapan CPNS-mu hari ini.
            </h2>
            <p className="mt-2 max-w-xl text-base leading-relaxed text-primary-100">
              Daftar gratis, langsung belajar. NIP-mu nunggu.
            </p>
          </div>
          <Link to="/auth?mode=daftar" className="shrink-0">
            <Button size="lg" variant="secondary">
              Daftar gratis
            </Button>
          </Link>
        </div>
      </section>
    </div>
  )
}
