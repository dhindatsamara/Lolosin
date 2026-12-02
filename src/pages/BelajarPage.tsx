import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Badge } from '../components/ui/Badge'
import { Card } from '../components/ui/Card'
import { ProgressBar } from '../components/ui/ProgressBar'
import { GuestProgressWarning } from '../components/GuestProgressWarning'
import { Mascot } from '../components/Mascot'
import { StickyBackButton } from '../components/belajar/StickyBackButton'
import { BookIcon, CheckIcon, ChevronRightIcon } from '../components/icons'
import { MateriMotifMini, MateriWatermark } from '../components/motifs'
import {
  getCheatSheetGroupByMateri,
  getMateriGroupsByMateri,
  groupReadProgress,
  isCheatSheetGroup,
  materiReadProgress,
  sortGroupsCheatSheetFirst,
  type MateriGroup,
} from '../lib/materi'
import { MATERI_LIST, MATERI_META, type Materi } from '../lib/questions'
import {
  TIPS_OSI_PER_SUBTES,
  dokumenPunyaTips,
  getTipsUmum,
  type TipOsi,
} from '../data/tips-osi'
import { MASCOT_NAME } from '../lib/mascot'
import { useStore } from '../lib/store'
import { cx } from '../lib/utils'

const MATERI_TONE = { TWK: 'twk', TIU: 'tiu', TKP: 'tkp' } as const

const MATERI_CHIP: Record<Materi, string> = {
  TWK: 'bg-twk-soft text-twk',
  TIU: 'bg-tiu-soft text-tiu',
  TKP: 'bg-tkp-soft text-tkp',
}

/** Warna motif per subtes, dipakai dengan opacity rendah untuk watermark. */
const MATERI_WATERMARK: Record<Materi, string> = {
  TWK: 'text-twk',
  TIU: 'text-tiu',
  TKP: 'text-tkp',
}

/** Strip aksen atas kartu grup: TWK merah, TIU biru, TKP ungu. */
const MATERI_STRIP: Record<Materi, string> = {
  TWK: 'bg-red-600',
  TIU: 'bg-tiu',
  TKP: 'bg-tkp',
}

/**
 * Motif aksen tiap subtes (aksen kecil, bukan kartu full-color):
 * TWK merah putih, TIU logika dan angka, TKP karakter dan kerja sama.
 */
const MATERI_MOTIF: Record<
  Materi,
  { pill: string; pillClass: string }
> = {
  TWK: { pill: 'Merah Putih', pillClass: 'bg-red-50 text-red-700' },
  TIU: { pill: 'Logika & Angka', pillClass: 'bg-tiu-soft text-tiu' },
  TKP: {
    pill: 'Karakter & Kerja Sama',
    pillClass: 'bg-tkp-soft text-tkp',
  },
}

/** Deskripsi singkat statis per grup materi: satu baris, tanpa angka. */
const DESKRIPSI_GRUP: Record<string, string> = {
  'twk-bang-arya':
    'Pembahasan TWK yang enak dibaca, dari dasar sampai paham.',
  'twk-cheat-sheet': 'Kartu ringkas TWK buat hafalan kilat sebelum ujian.',
  'twk-ringkasan':
    'Ringkasan lengkap TWK: Pancasila, UUD 1945, sampai sejarah nasional.',
  'tiu-verbal':
    'Analogi, silogisme, dan penalaran bahasa, plus trik eliminasi.',
  'tiu-handbook-figural':
    'Pola gambar dan bentuk, dilatih sampai mata jeli.',
  'tiu-numerik':
    'Berhitung, deret angka, dan soal cerita, plus hitung cepat.',
  'tiu-modul':
    'Ringkasan TIU dari semua kemampuan, buat pengulangan cepat.',
  'tiu-tabel-pangkat': 'Hafalan pangkat biar hitung cepatmu makin ngebut.',
  'tkp-cheat-sheet':
    'Kartu ringkas TKP: ciri soal dan petunjuk per aspek.',
  'tkp-ringkasan':
    'Ringkasan TKP per aspek, lengkap dengan contoh situasional.',
}

const DESKRIPSI_DEFAULT =
  'Materi buat persiapan SKD, baca dikit-dikit tiap hari.'

/**
 * Deskripsi satu grup: entri khusus dulu, lalu deskripsi generik
 * untuk cheat sheet baru yang belum punya entri (mis. TIU), lalu
 * deskripsi default.
 */
function deskripsiGrup(group: MateriGroup): string {
  const khusus = DESKRIPSI_GRUP[group.id]
  if (khusus) return khusus
  if (isCheatSheetGroup(group)) {
    return `Kartu ringkas ${group.materi} buat hafalan kilat sebelum ujian.`
  }
  return DESKRIPSI_DEFAULT
}

/** Status baca dalam bentuk teks, bukan angka. */
function statusBaca(percent: number): string {
  if (percent >= 100) return 'Selesai dibaca'
  if (percent > 0) return 'Lagi berjalan'
  return 'Belum mulai'
}

/** Strip aksen subtes: TWK merah putih, TIU biru, TKP ungu. */
function MotifStrip({ materi }: { materi: Materi }) {
  if (materi === 'TWK') {
    return (
      <span
        className="flex h-3.5 w-12 flex-col overflow-hidden rounded-full border border-line"
        aria-hidden="true"
      >
        <span className="h-1/2 bg-red-600" />
        <span className="h-1/2 bg-white" />
      </span>
    )
  }
  return (
    <span
      className={cx(
        'block h-1.5 w-12 rounded-full',
        materi === 'TIU' ? 'bg-tiu' : 'bg-tkp',
      )}
      aria-hidden="true"
    />
  )
}

/**
 * Kartu utama satu subtes di halaman Belajar: nama + deskripsi +
 * bar progres visual tanpa angka + petunjuk cheat sheet bila ada.
 * Kartu satu tujuan (single-destination): satu Link membungkus satu
 * <article>, tanpa tombol atau tautan lain di dalamnya.
 */
function SubtesCard({
  materi,
  readSections,
}: {
  materi: Materi
  readSections: string[]
}) {
  const progress = materiReadProgress(materi, readSections)
  const motif = MATERI_MOTIF[materi]
  const cheatSheet = getCheatSheetGroupByMateri(materi)

  return (
    <Link
      to={`/belajar?subtes=${materi.toLowerCase()}`}
      className="block h-full"
    >
      <article className="card-lift reveal-soft relative h-full overflow-hidden rounded-2xl border border-line bg-white shadow-soft">
        <span
          className={cx(
            'absolute inset-x-0 top-0 h-1',
            MATERI_STRIP[materi],
          )}
          aria-hidden="true"
        />
        <MateriWatermark
          materi={materi}
          className={cx(
            'absolute -right-1 bottom-1 h-20 w-28 text-5xl opacity-10',
            MATERI_WATERMARK[materi],
          )}
        />
        <div className="relative z-10 flex h-full flex-col p-5 lg:p-6">
          <MotifStrip materi={materi} />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="font-display text-2xl font-extrabold">
              {materi}
            </span>
            <Badge tone={MATERI_TONE[materi]}>
              {MATERI_META[materi].nama}
            </Badge>
            <span
              className={cx(
                'rounded-full px-2.5 py-0.5 text-xs font-extrabold',
                motif.pillClass,
              )}
            >
              {motif.pill}
            </span>
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-ink/60">
            {MATERI_META[materi].deskripsi}
          </p>
          {cheatSheet && (
            <p className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-accent-700">
              <span aria-hidden="true" className="text-base text-accent-500">
                ★
              </span>
              Termasuk {cheatSheet.judul}
            </p>
          )}
          <div className="mt-auto pt-5">
            <div className="flex items-center gap-3">
              <ProgressBar
                value={progress.read}
                max={progress.total}
                tone={MATERI_TONE[materi]}
                label={`Progres baca ${materi}`}
                className="flex-1"
              />
              <span className="shrink-0 text-xs font-extrabold text-ink/60">
                {statusBaca(progress.percent)}
              </span>
            </div>
            <p className="mt-3 flex items-center gap-1 text-sm font-bold text-primary-600">
              Lihat materi
              <ChevronRightIcon width={16} height={16} aria-hidden="true" />
            </p>
          </div>
        </div>
      </article>
    </Link>
  )
}

/**
 * Kartu satu grup materi: nama + satu baris deskripsi + bar progres
 * visual tanpa angka. Kartu satu tujuan (single-destination): satu
 * Link membungkus satu <article>, tanpa tombol atau tautan lain di
 * dalamnya.
 *
 * `featured` dipakai untuk cheat sheet: kartu lebih besar, aksen
 * amber hemat (border, latar lembut, badge bintang), dan judul
 * lebih besar. Di grid drill-down, kartu featured membentang
 * selebar penuh lewat `className`.
 */
function GroupCard({
  group,
  readSections,
  featured = false,
  className,
}: {
  group: MateriGroup
  readSections: string[]
  featured?: boolean
  className?: string
}) {
  const progress = groupReadProgress(group, readSections)
  const selesai = progress.percent === 100
  const deskripsi = deskripsiGrup(group)
  // Penanda tips nempel (v2.29): grup ini memuat minimal satu
  // dokumen yang subtopiknya punya tips Osi terpetakan.
  const adaTips = group.docs.some((doc) => dokumenPunyaTips(doc.id))

  return (
    <Link to={`/belajar/${group.id}`} className={cx('block h-full', className)}>
      <article
        className={cx(
          'card-lift reveal-soft relative h-full overflow-hidden rounded-2xl border shadow-soft',
          featured ? 'border-accent-300 bg-accent-50' : 'border-line bg-white',
        )}
      >
        <span
          className={cx(
            'absolute inset-x-0 top-0',
            featured ? 'h-1.5 bg-accent-400' : 'h-1',
            !featured && MATERI_STRIP[group.materi],
          )}
          aria-hidden="true"
        />
        <MateriWatermark
          materi={group.materi}
          className={cx(
            'absolute -right-1 bottom-1 text-4xl opacity-10',
            featured ? 'h-20 w-28' : 'h-16 w-24',
            MATERI_WATERMARK[group.materi],
          )}
        />
        <div
          className={cx(
            'relative z-10 flex h-full flex-col',
            featured ? 'p-5 lg:p-6' : 'p-4 lg:p-5',
          )}
        >
          <div className="flex items-start justify-between gap-3">
            <span className="flex items-center gap-2">
              <span
                className={cx(
                  'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-display text-xs font-extrabold',
                  MATERI_CHIP[group.materi],
                )}
                aria-hidden="true"
              >
                {group.materi}
              </span>
              <MateriMotifMini
                materi={group.materi}
                className={MATERI_WATERMARK[group.materi]}
              />
            </span>
            <span className="flex shrink-0 flex-wrap items-center justify-end gap-2">
              {featured && (
                <Badge tone="amber">
                  <span aria-hidden="true">★</span> Bintang utama
                </Badge>
              )}
              {adaTips && <Badge tone="amber">Ada tips {MASCOT_NAME}</Badge>}
              {selesai && (
                <Badge tone="green">
                  <CheckIcon width={12} height={12} className="mr-1" />
                  Selesai
                </Badge>
              )}
            </span>
          </div>
          <h3
            className={cx(
              'mt-3 font-display font-extrabold leading-snug',
              featured && 'text-lg lg:text-xl',
            )}
          >
            {group.judul}
          </h3>
          <p className="mt-1 text-sm leading-relaxed text-ink/60">
            {deskripsi}
          </p>
          <div className="mt-auto pt-4">
            <ProgressBar
              value={progress.read}
              max={progress.total}
              tone={MATERI_TONE[group.materi]}
              label={`Progres baca ${group.judul}`}
            />
            {/* v2.25: tombol baca yang terlihat jelas menggantikan
                teks kecil "Mulai baca" di pojok kartu. Ini <span>
                bergaya tombol, bukan <button>, karena seluruh kartu
                sudah satu Link (tombol asli di dalam link tidak
                sah). Target sentuhnya 48px lewat min-h. */}
            <span
              className={cx(
                'mt-3 flex min-h-[48px] items-center justify-center rounded-xl px-4 font-display text-sm font-extrabold',
                selesai
                  ? 'border border-primary-300 bg-white text-primary-700'
                  : 'bg-primary-600 text-white',
              )}
            >
              {selesai
                ? 'Baca ulang'
                : progress.read > 0
                  ? 'Lanjut baca'
                  : 'Mulai baca'}
            </span>
          </div>
        </div>
      </article>
    </Link>
  )
}

/** Kartu satu tip Osi: maskot dengan mood yang cocok, judul, isi. */
function TipCard({ tip }: { tip: TipOsi }) {
  return (
    <article className="card-lift reveal-soft flex h-full flex-col rounded-2xl border border-line bg-white p-5 shadow-soft">
      <Mascot mood={tip.mood} size={48} />
      <h3 className="mt-3 font-display text-lg font-extrabold leading-snug">
        {tip.judul}
      </h3>
      <p className="mt-1.5 text-base leading-relaxed text-ink/70">
        {tip.isi}
      </p>
    </article>
  )
}

/**
 * Kartu tautan ke materi Trik Berhitung Cepat (Bagian XII handbook
 * numerik TIU). Hanya tampil di tampilan subjek TIU, karena trik
 * hitung cepat memang jurusannya subtes itu.
 */
function TrikHitungCepatCard() {
  return (
    <Link
      to="/belajar/tiu-handbook-numerik/tiu-handbook-numerik-s14"
      className="block"
      aria-label="Buka materi Trik Berhitung Cepat di handbook numerik TIU"
    >
      <article className="card-lift reveal-soft relative overflow-hidden rounded-2xl border border-accent-300 bg-accent-50 shadow-soft">
        <div className="flex items-center gap-4 p-5">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-accent-100 text-accent-700">
            <BookIcon width={24} height={24} />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="font-display text-lg font-extrabold leading-snug">
              Materi Trik Berhitung Cepat
            </h3>
            <p className="mt-0.5 text-base leading-relaxed text-ink/60">
              Sepuluh trik hitung cepat buat persen, pecahan, dan
              perbandingan, lengkap dengan contoh hitungan yang sudah
              diperiksa ulang. Ada di handbook numerik TIU, Bagian XII.
            </p>
          </div>
          <ChevronRightIcon
            width={20}
            height={20}
            className="shrink-0 text-accent-700"
            aria-hidden="true"
          />
        </div>
      </article>
    </Link>
  )
}

/**
 * Kartu tips umum satu subtes (v2.29): sejak v2.25 semua 10 tips
 * subtes ditumpuk sebagai satu blok di halaman subjek, dan Dhinda
 * menilai itu bikin overwhelmed. Sekarang tips yang nyambung ke
 * topik tertentu tersebar ke pembaca materinya (lihat
 * PEMETAAN_TIPS_OSI di src/data/tips-osi.ts); yang tinggal di sini
 * hanya tips yang benar-benar umum (strategi ujian), dalam SATU
 * kartu ringkas yang default-nya tertutup dan bisa dibuka. Kalimat
 * penutup Osi ikut tampil di dalam lipatan, di akhir daftar tips
 * umum. Angka resmi mengikuti KepmenPANRB Nomor 674 Tahun 2026.
 */
function TipsUmumCard({ materi }: { materi: Materi }) {
  const [terbuka, setTerbuka] = useState(false)
  const data = TIPS_OSI_PER_SUBTES.find((d) => d.subtes === materi)
  const umum = getTipsUmum(materi)
  if (!data || umum.length === 0) return null

  return (
    <section aria-label={`Tips umum menghadapi ${materi}`}>
      <Card className="reveal-soft">
        <div className="flex flex-wrap items-center gap-3">
          <Mascot mood="semangat" size={48} className="shrink-0" />
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg leading-snug font-extrabold">
              Tips umum menghadapi {materi}
            </h2>
            <p className="mt-0.5 text-sm leading-relaxed text-ink/60">
              {data.jumlahSoal} soal, skor maksimal {data.skorMaks},
              nilai ambang batas {data.ambang}. Tips khususnya sekarang
              nempel di materi yang sesuai; yang umum ada {umum.length}{' '}
              di kartu ini.
            </p>
          </div>
          <button
            type="button"
            aria-expanded={terbuka}
            onClick={() => setTerbuka((v) => !v)}
            className="flex min-h-[48px] items-center rounded-xl border border-primary-300 bg-white px-4 font-display text-sm font-extrabold text-primary-700 hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
          >
            {terbuka ? 'Tutup tips' : 'Lihat tips'}
          </button>
        </div>

        {terbuka && (
          <div className="mt-4 flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {umum.map((tip) => (
                <TipCard key={tip.id} tip={tip} />
              ))}
            </div>
            <p className="flex items-start gap-3 text-base leading-relaxed text-ink/70">
              <Mascot mood="tekad" size={44} className="shrink-0" />
              <span>
                <span className="font-display font-extrabold text-ink">
                  Kata {MASCOT_NAME}:{' '}
                </span>
                {data.penutup}
              </span>
            </p>
          </div>
        )}
      </Card>
    </section>
  )
}

/**
 * Tampilan drill-down satu subtes: header subtes + daftar dokumennya.
 * Cheat sheet (bila ada) tampil pertama, membentang selebar penuh,
 * dengan kartu featured. Subtes tanpa cheat sheet tampil biasa saja.
 */
function SubtesView({
  materi,
  readSections,
}: {
  materi: Materi
  readSections: string[]
}) {
  const navigate = useNavigate()
  const groups = sortGroupsCheatSheetFirst(getMateriGroupsByMateri(materi))
  const progress = materiReadProgress(materi, readSections)
  const motif = MATERI_MOTIF[materi]

  // Tujuan tombol Mulai Belajar (v2.25): dokumen pertama dalam
  // urutan tampil yang belum selesai dibaca, supaya pengguna yang
  // sudah punya progres langsung melanjutkan. Bila semua dokumen
  // sudah selesai, kembali ke dokumen pertama.
  const grupTujuan =
    groups.find(
      (group) => groupReadProgress(group, readSections).percent < 100,
    ) ?? groups[0]

  return (
    <div className="flex flex-col gap-6">
      <StickyBackButton to="/belajar" />

      <Card className="reveal-soft relative overflow-hidden">
        <MateriWatermark
          materi={materi}
          className={cx(
            'absolute -top-1 right-2 h-24 w-36 text-6xl opacity-10 lg:h-28 lg:w-44',
            MATERI_WATERMARK[materi],
            materi === 'TWK' && 'motif-melayang',
          )}
        />
        <div className="relative">
          <MotifStrip materi={materi} />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="font-display text-xl font-extrabold">
              {materi}
            </span>
            <Badge tone={MATERI_TONE[materi]}>
              {MATERI_META[materi].nama}
            </Badge>
            <span
              className={cx(
                'rounded-full px-2.5 py-0.5 text-xs font-extrabold',
                motif.pillClass,
              )}
            >
              {motif.pill}
            </span>
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-ink/60">
            {MATERI_META[materi].deskripsi}
          </p>
          <div className="mt-3 flex items-center gap-3">
            <ProgressBar
              value={progress.read}
              max={progress.total}
              tone={MATERI_TONE[materi]}
              label={`Progres baca ${materi}`}
              className="flex-1"
            />
            <span className="shrink-0 text-xs font-extrabold text-ink/60">
              {statusBaca(progress.percent)}
            </span>
          </div>
          {/* Tombol primer Mulai Belajar (v2.25): jalan pintas ke
              dokumen berikutnya yang belum selesai, tanpa harus
              memilih kartu satu per satu. */}
          {grupTujuan && (
            <button
              type="button"
              onClick={() => navigate(`/belajar/${grupTujuan.id}`)}
              className="mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-primary-600 px-5 py-3 font-display text-base font-extrabold text-white hover:bg-primary-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 sm:w-auto sm:min-w-56"
            >
              Mulai Belajar
              <ChevronRightIcon
                width={18}
                height={18}
                aria-hidden="true"
              />
            </button>
          )}
        </div>
      </Card>

      <div className="grid gap-3 lg:grid-cols-2">
        {groups.map((group) => {
          const featured = isCheatSheetGroup(group)
          return (
            <GroupCard
              key={group.id}
              group={group}
              readSections={readSections}
              featured={featured}
              className={featured ? 'lg:col-span-2' : undefined}
            />
          )
        })}
      </div>

      {/* v2.29: blok 10 tips umum diganti kartu tips umum yang bisa
          dilipat; kartu Trik Berhitung Cepat khusus TIU tetap di
          posisi yang sama seperti v2.25. */}
      <TipsUmumCard materi={materi} />
      {materi === 'TIU' && <TrikHitungCepatCard />}
    </div>
  )
}

/**
 * Halaman Belajar v2.6: tiga kartu utama subtes dulu (TWK, TIU, TKP).
 * Ketuk satu kartu untuk masuk ke daftar dokumen subtes itu.
 *
 * Drill-down memakai query param `?subtes=twk` (bukan rute baru):
 * rute `/belajar/:materiId` sudah dipakai halaman detail materi, dan
 * App.tsx di luar cakupan worker ini. Query param tetap memberi
 * deep-link yang bisa dibagikan, dan tombol back browser kembali ke
 * tiga kartu karena perpindahan ini tercatat di history. Nilai
 * param yang tidak dikenal kembali ke tampilan tiga kartu.
 */
export function BelajarPage() {
  const { readSections } = useStore()
  const [searchParams] = useSearchParams()
  const subtesParam = searchParams.get('subtes')?.toUpperCase()
  const subtes = MATERI_LIST.includes(subtesParam as Materi)
    ? (subtesParam as Materi)
    : undefined

  // ScrollToTop di App hanya bereaksi ke pathname; perubahan
  // ?subtes= tidak mengganti pathname, jadi scroll manual ke atas
  // setiap kali tampilan berubah.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [subtes])

  return (
    <div className="flex flex-col gap-6">
      <GuestProgressWarning />

      {subtes ? (
        <SubtesView materi={subtes} readSections={readSections} />
      ) : (
        <>
          <header>
            <p className="kicker">baca dikit-dikit, lama-lama lolos</p>
            <h1 className="mt-1 font-display text-3xl font-extrabold">
              Belajar
            </h1>
            <p className="mt-1 text-sm leading-relaxed text-ink/60">
              Materi SKD yang sudah dirapikan per topik. Tiap bagian yang
              selesai dibaca dapat 5 XP.
            </p>
          </header>

          {/* v2.25: tiga banner lama (Tips & Trik Jawab, Kisi-kisi
              SKB, Tips & Trik Osi) dihapus dari sini. Tips per subtes
              pindah ke dalam tampilan tiap subtes, dan SKB jadi satu
              bagian tersendiri di bawah kartu subtes. */}
          <div className="grid gap-4 lg:grid-cols-3">
            {MATERI_LIST.map((materi) => (
              <SubtesCard
                key={materi}
                materi={materi}
                readSections={readSections}
              />
            ))}
          </div>

          {/* Bagian SKB (v2.25): section tersendiri dengan heading
              sendiri, terpisah dari materi SKD di atasnya karena SKB
              adalah tahap setelah SKD. Isinya satu kartu Kisi-kisi
              SKB menuju /skb. Aksen amber membedakannya dari kartu
              subtes tanpa keluar dari palet aplikasi.
              aria-label eksplisit: link membungkus <article> + <h3>,
              dan Chromium menghitung nama aksesibel link seperti itu
              sebagai KOSONG. Label ini juga yang dipakai QA. */}
          <section aria-label="Bagian SKB" className="flex flex-col gap-3">
            <header>
              <p className="kicker">setelah SKD, ada SKB menunggu</p>
              <h2 className="mt-1 font-display text-2xl font-extrabold">
                Bagian SKB
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-ink/60">
                Lolos SKD itu baru separuh jalan. Intip materi pokok
                Seleksi Kompetensi Bidang (SKB) sesuai jabatan yang
                kamu incar, biar persiapanmu nyambung sampai tahap
                berikutnya.
              </p>
            </header>

            <Link
              to="/skb"
              className="block"
              aria-label="Kisi-kisi SKB: materi pokok SKB dengan CAT untuk 460 jabatan"
            >
              <article className="card-lift reveal-soft relative overflow-hidden rounded-2xl border border-accent-300 bg-accent-50 shadow-soft">
                <span
                  className="absolute inset-x-0 top-0 h-1 bg-accent-400"
                  aria-hidden="true"
                />
                <div className="flex items-center gap-4 p-4 lg:p-5">
                  <Mascot mood="semangat" size={56} className="shrink-0" />
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display text-lg font-extrabold leading-snug">
                      Kisi-kisi SKB
                    </h3>
                    <p className="mt-0.5 text-sm leading-relaxed text-ink/60">
                      Materi pokok SKB dengan CAT untuk 460 jabatan
                      dari surat resmi Kementerian PANRB, buat
                      gambaran persiapan setelah SKD.
                    </p>
                  </div>
                  <ChevronRightIcon
                    width={20}
                    height={20}
                    className="shrink-0 text-accent-700"
                    aria-hidden="true"
                  />
                </div>
              </article>
            </Link>
          </section>
        </>
      )}
    </div>
  )
}
