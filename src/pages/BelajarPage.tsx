import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Badge } from '../components/ui/Badge'
import { Card } from '../components/ui/Card'
import { ProgressBar } from '../components/ui/ProgressBar'
import { GuestProgressWarning } from '../components/GuestProgressWarning'
import { Mascot } from '../components/Mascot'
import { StickyBackButton } from '../components/belajar/StickyBackButton'
import {
  BookIcon,
  CheckIcon,
  ChevronRightIcon,
  InfoIcon,
  XIcon,
} from '../components/icons'
import { MateriMotifMini, MateriWatermark } from '../components/motifs'
import {
  cleanJudul,
  getCheatSheetGroupByMateri,
  getMateriGroups,
  groupEntriesBySubtopik,
  groupReadProgress,
  groupSections,
  isCheatSheetGroup,
  materiReadProgress,
  type MateriGroup,
  type SectionEntry,
} from '../lib/materi'
import {
  KISI_TOPIK,
  bagianTopikKanonik,
  daftarTopikKanonik,
  indeksKisiGrupMateri,
  topikKisiDariId,
  urutanBacaTopik,
  urutkanGrupMateriKisi,
  type KisiTopik,
  type TopikKanonik,
} from '../lib/kisi'
import { MATERI_LIST, MATERI_META, type Materi } from '../lib/questions'
import { TopikIcon } from '../components/TopikIcon'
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
 * Ikon kaca pembesar untuk bilah pencarian (gaya garis yang sama
 * dengan components/icons, digambar lokal mengikuti pola bilah
 * pencarian SKB v2.28).
 */
function SearchIcon({
  width = 24,
  height = 24,
  className,
}: {
  width?: number
  height?: number
  className?: string
}) {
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
      className={className}
    >
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  )
}

/* ------------------------------------------------------------------ */
/* Pencarian materi + topik latihan (Track G)                          */
/*                                                                     */
/* Pencarian klien murni dari data yang sudah dimuat aplikasi: grup    */
/* materi (judul, deskripsi, subtopik + judul + poin inti bagiannya)   */
/* dan topik latihan (label topik + label kelompok kisi). Tidak ada    */
/* panggilan server baru. Hasil tampil terurut subtes lalu kisi.       */
/* ------------------------------------------------------------------ */

interface HasilMateri {
  group: MateriGroup
  /** Judul bagian pertama yang cocok dari dalam grup, bila ada. */
  bagian?: string
}

interface HasilLatihan {
  materi: Materi
  topik: KisiTopik
  jumlah: number
}

function cariGrupMateri(kata: string): HasilMateri[] {
  const hasil: HasilMateri[] = []
  for (const materi of MATERI_LIST) {
    const grupSubtes = urutkanGrupMateriKisi(
      getMateriGroups().filter((g) => g.materi === materi),
    )
    for (const group of grupSubtes) {
      const labelKisi =
        KISI_TOPIK[materi][indeksKisiGrupMateri(materi, group.id)]?.label
      const cocokDangkal =
        group.judul.toLowerCase().includes(kata) ||
        group.deskripsi.toLowerCase().includes(kata) ||
        MATERI_META[materi].nama.toLowerCase().includes(kata) ||
        group.materi.toLowerCase() === kata ||
        (labelKisi?.toLowerCase().includes(kata) ?? false)
      let bagian: string | undefined
      if (!cocokDangkal) {
        const entri = groupSections(group).find(
          ({ section }) =>
            section.subtopik.toLowerCase().includes(kata) ||
            section.judul.toLowerCase().includes(kata) ||
            (section.poin_inti ?? []).some((p) =>
              p.toLowerCase().includes(kata),
            ),
        )
        bagian = entri?.section.judul
      }
      if (cocokDangkal || bagian) hasil.push({ group, bagian })
    }
  }
  return hasil
}

/**
 * Hasil latihan dicari di atas DAFTAR TOPIK KANONIK (v2.65), bukan
 * label subtopik mentah lagi: satu hasil = satu topik kisi, cocok
 * bila label topiknya, salah satu label subtopik soal di dalamnya,
 * atau nama subtesnya mengandung kata cari.
 */
function cariTopikLatihan(kata: string): HasilLatihan[] {
  const hasil: HasilLatihan[] = []
  for (const materi of MATERI_LIST) {
    for (const item of daftarTopikKanonik(materi)) {
      if (
        item.topik.label.toLowerCase().includes(kata) ||
        item.subtopikSoal.some((label) =>
          label.toLowerCase().includes(kata),
        ) ||
        MATERI_META[materi].nama.toLowerCase().includes(kata)
      ) {
        hasil.push({ materi, topik: item.topik, jumlah: item.jumlahSoal })
      }
    }
  }
  return hasil
}

/** Kartu hasil latihan: menuju halaman Latihan dengan tab subtes +
 * sorotan kartu topik kanoniknya (state navigasi dibaca LatihanPage). */
function LatihanHasilCard({ hasil }: { hasil: HasilLatihan }) {
  return (
    <Link
      to="/latihan"
      state={{ materi: hasil.materi, topikKisi: hasil.topik.id }}
      className="block"
    >
      <article className="card-lift reveal-soft flex min-h-[64px] items-center gap-3 rounded-2xl border border-line bg-white p-4 shadow-soft">
        <span
          className={cx(
            'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
            MATERI_CHIP[hasil.materi],
          )}
          aria-hidden="true"
        >
          <TopikIcon topikId={hasil.topik.id} width={22} height={22} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-display leading-snug font-extrabold">
            Latihan {hasil.topik.label}
          </h3>
          <p className="mt-0.5 text-sm leading-relaxed text-ink/60">
            {hasil.materi} • {hasil.jumlah} soal
          </p>
        </div>
        <ChevronRightIcon
          width={20}
          height={20}
          className="shrink-0 text-ink/40"
          aria-hidden="true"
        />
      </article>
    </Link>
  )
}

/**
 * Kartu satu topik kanonik di daftar Belajar (v2.65): ikon topik +
 * nama + hitungan jujur "X bagian materi · Y soal" + chevron.
 * Semua kartu strukturnya sama persis supaya ukurannya seragam
 * (aturan grid Dhinda). Ketuk kartu membuka tampilan topik.
 */
function BelajarTopikCard({
  materi,
  item,
  readSections,
}: {
  materi: Materi
  item: TopikKanonik
  readSections: string[]
}) {
  const readSet = new Set(readSections)
  const dibaca = bagianTopikKanonik(materi, item.topik.id).filter((e) =>
    readSet.has(e.section.id),
  ).length
  const selesai = item.jumlahBagian > 0 && dibaca >= item.jumlahBagian
  const subjudul =
    [
      item.jumlahBagian > 0 ? `${item.jumlahBagian} bagian materi` : null,
      item.jumlahSoal > 0 ? `${item.jumlahSoal} soal` : null,
    ]
      .filter(Boolean)
      .join(' · ') || 'Belum ada isi'

  return (
    <Link
      to={`/belajar?subtes=${materi.toLowerCase()}&topik=${item.topik.id}`}
      className="block h-full"
    >
      <article className="card-lift reveal-soft flex h-full flex-col rounded-2xl border border-line bg-white p-4 shadow-soft">
        <div className="flex items-start justify-between gap-2">
          <span
            className={cx(
              'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl',
              MATERI_CHIP[materi],
            )}
            aria-hidden="true"
          >
            <TopikIcon topikId={item.topik.id} width={24} height={24} />
          </span>
          {selesai ? (
            <Badge tone="green">
              <CheckIcon width={12} height={12} className="mr-1" />
              Selesai
            </Badge>
          ) : (
            <ChevronRightIcon
              width={20}
              height={20}
              className="mt-1 shrink-0 text-ink/40"
              aria-hidden="true"
            />
          )}
        </div>
        <h3 className="mt-3 font-display text-base leading-snug font-extrabold">
          {item.topik.label}
        </h3>
        <p className="mt-1 text-sm leading-relaxed text-ink/60">{subjudul}</p>
      </article>
    </Link>
  )
}

/**
 * Tampilan drill-down satu subtes (v2.65): header subtes + cheat
 * sheet featured (bila ada) + DAFTAR TOPIK KANONIK yang sama persis
 * dengan daftar di halaman Latihan (nama, urutan, dan jumlah topik
 * dari lib/kisi). Dokumen materi tetap terjangkau lewat pencarian
 * dan lewat bagian-bagian di dalam tampilan topik.
 */
function SubtesView({
  materi,
  readSections,
}: {
  materi: Materi
  readSections: string[]
}) {
  const navigate = useNavigate()
  const cheatSheet = getCheatSheetGroupByMateri(materi)
  const topikList = daftarTopikKanonik(materi)
  const progress = materiReadProgress(materi, readSections)
  const motif = MATERI_MOTIF[materi]
  const readSet = new Set(readSections)

  // Tujuan tombol Mulai Belajar: topik pertama dalam urutan kisi
  // yang masih punya bagian belum dibaca, supaya pengguna yang
  // sudah punya progres langsung melanjutkan. Bila semua topik
  // sudah selesai dibaca, kembali ke topik pertama.
  const topikTujuan =
    topikList.find((item) =>
      bagianTopikKanonik(materi, item.topik.id).some(
        (e) => !readSet.has(e.section.id),
      ),
    ) ?? topikList[0]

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
          {topikTujuan && (
            <button
              type="button"
              onClick={() =>
                navigate(
                  `/belajar?subtes=${materi.toLowerCase()}&topik=${topikTujuan.topik.id}`,
                )
              }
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

      {cheatSheet && (
        <GroupCard group={cheatSheet} readSections={readSections} featured />
      )}

      <section aria-label={`Topik ${materi}`}>
        <h2 className="mb-2 font-display text-base font-extrabold">
          Topik sesuai kisi-kisi
        </h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {topikList.map((item) => (
            <BelajarTopikCard
              key={item.topik.id}
              materi={materi}
              item={item}
              readSections={readSections}
            />
          ))}
        </div>
      </section>

      {/* v2.29: blok 10 tips umum diganti kartu tips umum yang bisa
          dilipat; kartu Trik Berhitung Cepat khusus TIU tetap di
          posisi yang sama seperti v2.25. */}
      <TipsUmumCard materi={materi} />
      {materi === 'TIU' && <TrikHitungCepatCard />}
    </div>
  )
}

/** Kartu satu bagian materi di tampilan topik: judul + dokumen asal
 * + status baca, menuju pembaca bagian. Meniru kartu bagian di
 * halaman detail materi, ditambah nama dokumen karena satu topik
 * mengumpulkan bagian dari banyak dokumen. */
function TopicSectionCard({
  entry,
  isRead,
  topikId,
}: {
  entry: SectionEntry
  isRead: boolean
  /** Konteks topik diteruskan ke pembaca (v2.68): back dan
   * sebelum/sesudah di pembaca terkurung topik ini. */
  topikId: string
}) {
  const { doc, section } = entry
  return (
    <Link
      to={`/belajar/${doc.id}/${section.id}?topik=${topikId}`}
      className="block h-full"
    >
      <article
        className={cx(
          'card-lift reveal-soft flex h-full items-start gap-3 rounded-2xl border p-4 shadow-soft',
          isRead
            ? 'border-primary-200 bg-primary-50'
            : 'border-line bg-white',
        )}
      >
        <span
          className={cx(
            'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border',
            isRead
              ? 'border-primary-600 bg-primary-600 text-white'
              : 'border-ink/40 text-transparent',
          )}
          aria-label={isRead ? 'Sudah dibaca' : 'Belum dibaca'}
        >
          <CheckIcon width={14} height={14} />
        </span>
        <div className="min-w-0 flex-1">
          <h4
            className={cx(
              'line-clamp-2 text-base leading-snug font-bold',
              isRead && 'text-ink/70',
            )}
          >
            {section.judul}
          </h4>
          <p className="mt-1 text-xs font-semibold text-ink/50">
            {cleanJudul(doc.judul)} ·{' '}
            {isRead ? 'Sudah dibaca' : 'Belum dibaca'}
          </p>
        </div>
        <ChevronRightIcon
          width={18}
          height={18}
          className="mt-0.5 shrink-0 text-ink/40"
          aria-hidden="true"
        />
      </article>
    </Link>
  )
}

/** Awalan judul bagian khusus (Track F3): tips per topik dan
 * cheat sheet per topik. Dipakai tampilan topik untuk memberi
 * perlakuan tampilan yang beda pada dua jenis bagian ini. */
const AWALAN_TIPS_JEBAKAN = 'Tips & Jebakan:'
const AWALAN_CHEAT_SHEET = 'Cheat Sheet:'

/**
 * Kotak Tips Osi di tampilan topik: bagian "Tips & Jebakan:"
 * dirender sebagai callout maskot, bukan kartu daftar biasa.
 * Isinya tetap isi bagian itu sendiri (judul bagian + poin inti
 * sebagai sorotan, tampil langsung tanpa lipatan), tidak ada
 * teks baru yang dikarang. Hanya SATU kotak ini per halaman
 * topik (entri tips pertama, dipilih di TopicView), mengikuti
 * aturan desain bahwa Osi tidak tampil menonjol dua kali dalam
 * satu layar.
 *
 * Rasa UI/UX (mandat Dhinda 4 Des 21:41): mobile-first, avatar
 * 56px mendampingi teks (tidak mendominasi lebar HP), keluarga
 * warna amber (krem accent-50 + strip accent-400 + pil label)
 * supaya langsung ketahuan beda dari kartu materi biasa dalam
 * sekali lirik, sementara kartu cheat sheet memakai keluarga
 * hijau; halaman topik tetap tenang, tidak ramai warna. Radius,
 * bayangan, dan padding mengikuti kartu topik v2.65.
 */
function TipsOsiCard({
  entry,
  isRead,
  topikId,
}: {
  entry: SectionEntry
  isRead: boolean
  topikId: string
}) {
  const { doc, section } = entry
  const poin = section.poin_inti ?? []
  return (
    <Link
      to={`/belajar/${doc.id}/${section.id}?topik=${topikId}`}
      className="block h-full lg:col-span-2"
    >
      <article className="card-lift reveal-soft relative flex h-full gap-3 overflow-hidden rounded-2xl border border-accent-300 bg-accent-50 p-4 shadow-soft sm:gap-4 sm:p-5">
        <span
          className="absolute inset-x-0 top-0 h-1.5 bg-accent-400"
          aria-hidden="true"
        />
        <Mascot mood="semangat" size={56} className="mt-1 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4>
              <span className="inline-flex items-center rounded-full bg-accent-400 px-3 py-1 font-display text-base leading-snug font-extrabold text-ink">
                Tips {MASCOT_NAME}
              </span>
            </h4>
            {isRead && (
              <Badge tone="green">
                <CheckIcon width={12} height={12} className="mr-1" />
                Sudah dibaca
              </Badge>
            )}
          </div>
          <p className="mt-2.5 text-base leading-snug font-bold">
            {section.judul}
          </p>
          {poin.length > 0 && (
            <ul className="mt-2 flex flex-col gap-2">
              {poin.map((p) => (
                <li
                  key={p}
                  className="flex items-start gap-2 text-base leading-relaxed text-ink/75"
                >
                  <span
                    aria-hidden="true"
                    className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-primary-600"
                  />
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs font-semibold text-ink/50">
            {cleanJudul(doc.judul)} · Ketuk untuk baca lengkapnya
          </p>
        </div>
        <ChevronRightIcon
          width={20}
          height={20}
          className="hidden shrink-0 self-center text-ink/40 sm:block"
          aria-hidden="true"
        />
      </article>
    </Link>
  )
}

/**
 * Kartu bagian "Cheat Sheet:" di tampilan topik: gaya pembeda
 * non-Osi berkeluarga hijau (border + latar primary lembut,
 * lencana bintang hijau) supaya tetap terasa istimewa tanpa
 * menampilkan Osi kedua di halaman yang sama, dan tetap satu
 * keluarga DNA dengan kotak Tips Osi yang amber.
 */
function CheatSheetSectionCard({
  entry,
  isRead,
  topikId,
}: {
  entry: SectionEntry
  isRead: boolean
  topikId: string
}) {
  const { doc, section } = entry
  return (
    <Link
      to={`/belajar/${doc.id}/${section.id}?topik=${topikId}`}
      className="block h-full"
    >
      <article className="card-lift reveal-soft flex h-full items-start gap-3 rounded-2xl border border-primary-300 bg-primary-50 p-4 shadow-soft">
        <span
          className={cx(
            'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border',
            isRead
              ? 'border-primary-600 bg-primary-600 text-white'
              : 'border-ink/40 text-transparent',
          )}
          aria-label={isRead ? 'Sudah dibaca' : 'Belum dibaca'}
        >
          <CheckIcon width={14} height={14} />
        </span>
        <div className="min-w-0 flex-1">
          <Badge tone="green">
            <span aria-hidden="true">★</span> Cheat Sheet
          </Badge>
          <h4
            className={cx(
              'mt-1.5 line-clamp-2 text-base leading-snug font-bold',
              isRead && 'text-ink/70',
            )}
          >
            {section.judul}
          </h4>
          <p className="mt-1 text-xs font-semibold text-ink/50">
            {cleanJudul(doc.judul)} ·{' '}
            {isRead ? 'Sudah dibaca' : 'Belum dibaca'}
          </p>
        </div>
        <ChevronRightIcon
          width={18}
          height={18}
          className="mt-0.5 shrink-0 text-ink/40"
          aria-hidden="true"
        />
      </article>
    </Link>
  )
}

/**
 * Tampilan satu topik kisi (v2.65): seluruh bagian materi yang
 * subtopiknya terpetakan ke topik ini, dikumpulkan lintas dokumen
 * memakai pemetaan label ke kisi di lib/kisi, dikelompokkan per
 * label subtopik. Di bawahnya ada jalan pintas ke latihan topik
 * yang sama, karena daftar topiknya kini satu untuk Belajar dan
 * Latihan.
 */
function TopicView({
  materi,
  topik,
  readSections,
}: {
  materi: Materi
  topik: KisiTopik
  readSections: string[]
}) {
  const navigate = useNavigate()
  const entries = bagianTopikKanonik(materi, topik.id)

  // Pencarian di dalam topik (v2.65b, perintah Dhinda 4 Des):
  // tampilan topik isinya paling banyak, jadi daftar bagiannya
  // perlu bisa disaring tanpa keluar dari topik ini. Cocokkan
  // judul bagian, poin inti, dan judul dokumen asal. Murni klien
  // dari data yang sudah dimuat; urutan bagian tidak berubah
  // karena saringan mempertahankan urutan lalu dikelompokkan
  // ulang per subtopik seperti tampilan penuhnya.
  const [cariTopik, setCariTopik] = useState('')
  const kataTopik = cariTopik.trim().toLowerCase()
  const mencariTopik = kataTopik.length > 0
  const entriesTampil = mencariTopik
    ? entries.filter(
        (e) =>
          e.section.judul.toLowerCase().includes(kataTopik) ||
          (e.section.poin_inti ?? []).some((p) =>
            p.toLowerCase().includes(kataTopik),
          ) ||
          cleanJudul(e.doc.judul).toLowerCase().includes(kataTopik),
      )
    : entries
  const groups = groupEntriesBySubtopik(entriesTampil)
  const readSet = new Set(readSections)
  // Tepat satu kotak Tips Osi per halaman topik: entri "Tips &
  // Jebakan:" pertama dalam urutan topik penuh (bukan hasil
  // saringan pencarian), supaya Osi tidak tampil menonjol dua
  // kali dalam satu layar. Entri tips berikutnya, bila ada,
  // tetap tampil sebagai kartu biasa.
  const entriTipsPertama = entries.find((e) =>
    e.section.judul.startsWith(AWALAN_TIPS_JEBAKAN),
  )
  const kunciTipsOsi = entriTipsPertama
    ? `${entriTipsPertama.doc.id}-${entriTipsPertama.section.id}`
    : null
  const dibaca = entries.filter((e) => readSet.has(e.section.id)).length
  const percent =
    entries.length > 0 ? Math.round((dibaca / entries.length) * 100) : 0
  // Tujuan Mulai/Lanjut baca mengikuti urutan tampil topik persis
  // (v2.68), sama seperti urutan sebelum/sesudah di pembaca, dan
  // membawa konteks topiknya ke pembaca.
  const urutanBaca = urutanBacaTopik(materi, topik.id)
  const berikut =
    urutanBaca.find((e) => !readSet.has(e.section.id)) ?? urutanBaca[0]
  const jumlahSoal =
    daftarTopikKanonik(materi).find((t) => t.topik.id === topik.id)
      ?.jumlahSoal ?? 0

  return (
    <div className="flex flex-col gap-6">
      <StickyBackButton to={`/belajar?subtes=${materi.toLowerCase()}`} />

      <Card className="reveal-soft relative overflow-hidden">
        <MateriWatermark
          materi={materi}
          className={cx(
            'absolute -top-1 right-2 h-24 w-36 text-6xl opacity-10',
            MATERI_WATERMARK[materi],
          )}
        />
        <div className="relative">
          <div className="flex items-start gap-3">
            <span
              className={cx(
                'flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl',
                MATERI_CHIP[materi],
              )}
              aria-hidden="true"
            >
              <TopikIcon topikId={topik.id} width={26} height={26} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-xl font-extrabold">
                  {topik.label}
                </h2>
                <Badge tone={MATERI_TONE[materi]}>
                  {MATERI_META[materi].nama}
                </Badge>
              </div>
              <p className="mt-1 text-sm leading-relaxed text-ink/60">
                {entries.length} bagian materi · {jumlahSoal} soal latihan
              </p>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-3">
            <ProgressBar
              value={dibaca}
              max={entries.length}
              tone={MATERI_TONE[materi]}
              label={`Progres baca ${topik.label}`}
              className="flex-1"
            />
            <span className="shrink-0 text-xs font-extrabold text-ink/60">
              {statusBaca(percent)}
            </span>
          </div>
          {berikut && (
            <button
              type="button"
              onClick={() =>
                navigate(
                  `/belajar/${berikut.doc.id}/${berikut.section.id}?topik=${topik.id}`,
                )
              }
              className="mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-primary-600 px-5 py-3 font-display text-base font-extrabold text-white hover:bg-primary-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 sm:w-auto sm:min-w-56"
            >
              {percent >= 100
                ? 'Baca ulang'
                : dibaca > 0
                  ? 'Lanjut baca'
                  : 'Mulai baca'}
              <ChevronRightIcon width={18} height={18} aria-hidden="true" />
            </button>
          )}
        </div>
      </Card>

      {/* Kotak cari di dalam topik (v2.65b): pola visual sama
          dengan pencarian akar Track G. Hanya menyaring daftar
          bagian topik yang sedang dibuka ini. */}
      {entries.length > 0 && (
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault()
            document.getElementById('belajar-cari-topik')?.blur()
          }}
        >
          <label
            htmlFor="belajar-cari-topik"
            className="mb-1 block text-xs font-extrabold tracking-wide text-ink/70 uppercase"
          >
            Cari di topik {topik.label}
          </label>
          <div className="relative">
            <SearchIcon
              width={20}
              height={20}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink/40"
            />
            <input
              id="belajar-cari-topik"
              type="search"
              value={cariTopik}
              onChange={(e) => setCariTopik(e.target.value)}
              placeholder="Cari bagian di topik ini, mis. deret"
              className="min-h-12 w-full min-w-0 rounded-xl border border-line bg-white py-2 pr-12 pl-10 text-base font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 [&::-webkit-search-cancel-button]:hidden"
            />
            {mencariTopik && (
              <button
                type="button"
                aria-label="Bersihkan pencarian topik"
                onClick={() => {
                  setCariTopik('')
                  document.getElementById('belajar-cari-topik')?.focus()
                }}
                className="absolute top-1/2 right-0.5 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-ink/50 hover:bg-primary-50 hover:text-primary-700 focus-visible:outline-2 focus-visible:outline-primary-600"
              >
                <XIcon width={18} height={18} aria-hidden="true" />
              </button>
            )}
          </div>
          {mencariTopik && entriesTampil.length > 0 && (
            <p
              className="mt-2 text-sm leading-relaxed text-ink/60"
              role="status"
            >
              {entriesTampil.length} dari {entries.length} bagian cocok
              dengan &ldquo;{cariTopik.trim()}&rdquo;.
            </p>
          )}
        </form>
      )}

      {entries.length === 0 ? (
        <Card>
          <p className="text-base leading-relaxed font-bold text-ink/80">
            Materi topik ini belum tersedia. Latihannya tetap bisa
            dikerjakan dari halaman Latihan.
          </p>
        </Card>
      ) : mencariTopik && entriesTampil.length === 0 ? (
        <Card className="flex items-start gap-3">
          <InfoIcon
            width={22}
            height={22}
            className="mt-0.5 shrink-0 text-primary-600"
            aria-hidden="true"
          />
          <div>
            <p className="text-base leading-relaxed font-bold text-ink/80">
              Tidak ketemu di topik ini untuk &ldquo;{cariTopik.trim()}
              &rdquo;. Coba kata lain, atau hapus pencarian buat lihat
              semua {entries.length} bagian topik ini lagi.
            </p>
            <button
              type="button"
              onClick={() => setCariTopik('')}
              className="mt-3 flex min-h-[48px] items-center rounded-xl border border-primary-300 bg-white px-4 font-display text-sm font-extrabold text-primary-700 hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
            >
              Hapus pencarian
            </button>
          </div>
        </Card>
      ) : (
        groups.map((g) => (
          <section
            key={g.subtopik}
            aria-label={g.subtopik}
            className="flex flex-col gap-3"
          >
            <h3 className="font-display text-base font-extrabold">
              {g.subtopik}
            </h3>
            <div className="grid gap-3 lg:grid-cols-2">
              {g.entries.map((entry) => {
                const kunci = `${entry.doc.id}-${entry.section.id}`
                const sudahDibaca = readSet.has(entry.section.id)
                if (kunci === kunciTipsOsi) {
                  return (
                    <TipsOsiCard
                      key={kunci}
                      entry={entry}
                      isRead={sudahDibaca}
                      topikId={topik.id}
                    />
                  )
                }
                if (entry.section.judul.startsWith(AWALAN_CHEAT_SHEET)) {
                  return (
                    <CheatSheetSectionCard
                      key={kunci}
                      entry={entry}
                      isRead={sudahDibaca}
                      topikId={topik.id}
                    />
                  )
                }
                return (
                  <TopicSectionCard
                    key={kunci}
                    entry={entry}
                    isRead={sudahDibaca}
                    topikId={topik.id}
                  />
                )
              })}
            </div>
          </section>
        ))
      )}

      {jumlahSoal > 0 && (
        <Link
          to="/latihan"
          state={{ materi, topikKisi: topik.id }}
          className="block"
          aria-label={`Latihan ${topik.label}: ${jumlahSoal} soal`}
        >
          <article className="card-lift reveal-soft flex min-h-[64px] items-center gap-3 rounded-2xl border border-primary-200 bg-primary-50 p-4 shadow-soft">
            <span
              className={cx(
                'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                MATERI_CHIP[materi],
              )}
              aria-hidden="true"
            >
              <TopikIcon topikId={topik.id} width={22} height={22} />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="font-display leading-snug font-extrabold">
                Latihan {topik.label}
              </h3>
              <p className="mt-0.5 text-sm leading-relaxed text-ink/60">
                {jumlahSoal} soal latihan topik ini
              </p>
            </div>
            <ChevronRightIcon
              width={20}
              height={20}
              className="shrink-0 text-ink/40"
              aria-hidden="true"
            />
          </article>
        </Link>
      )}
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
  // Tampilan topik (v2.65): ?topik=<id kisi> di dalam subtes.
  // Id yang tidak dikenal untuk subtes itu kembali ke daftar topik.
  const topikParam = searchParams.get('topik') ?? ''
  const topikAktif = subtes
    ? topikKisiDariId(subtes, topikParam)
    : undefined

  // Pencarian (Track G): hanya di tampilan akar. Kata terisi ->
  // daftar biasa diganti hasil saringan materi + topik latihan;
  // dibersihkan -> daftar penuh terurut kisi tampil lagi.
  const [cari, setCari] = useState('')
  const kata = cari.trim().toLowerCase()
  const mencari = kata.length > 0
  const hasilMateri = useMemo(
    () => (mencari ? cariGrupMateri(kata) : []),
    [mencari, kata],
  )
  const hasilLatihan = useMemo(
    () => (mencari ? cariTopikLatihan(kata) : []),
    [mencari, kata],
  )

  // ScrollToTop di App hanya bereaksi ke pathname; perubahan
  // ?subtes= tidak mengganti pathname, jadi scroll manual ke atas
  // setiap kali tampilan berubah.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [subtes, topikParam])

  return (
    <div className="flex flex-col gap-6">
      <GuestProgressWarning />

      {subtes && topikAktif ? (
        <TopicView
          materi={subtes}
          topik={topikAktif}
          readSections={readSections}
        />
      ) : subtes ? (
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

          {/* Bilah pencarian (Track G, pola v2.28 SKB): ikon kaca
              pembesar di dalam kolom, tombol "Cari" terlihat, tombol
              bersihkan (x) saat terisi. Menyaring langsung saat
              mengetik; tombol Cari hanya memperjelas. */}
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault()
              document.getElementById('belajar-cari')?.blur()
            }}
          >
            <label
              htmlFor="belajar-cari"
              className="mb-1 block text-xs font-extrabold tracking-wide text-ink/70 uppercase"
            >
              Cari materi atau topik latihan
            </label>
            <div className="flex items-stretch gap-2">
              <div className="relative min-w-0 flex-1">
                <SearchIcon
                  width={20}
                  height={20}
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink/40"
                />
                <input
                  id="belajar-cari"
                  type="search"
                  value={cari}
                  onChange={(e) => setCari(e.target.value)}
                  placeholder="Cari materi atau topik, mis. deret angka"
                  className="min-h-12 w-full min-w-0 rounded-xl border border-line bg-white py-2 pr-12 pl-10 text-base font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 [&::-webkit-search-cancel-button]:hidden"
                />
                {mencari && (
                  <button
                    type="button"
                    aria-label="Bersihkan pencarian"
                    onClick={() => {
                      setCari('')
                      document.getElementById('belajar-cari')?.focus()
                    }}
                    className="absolute top-1/2 right-0.5 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-ink/50 hover:bg-primary-50 hover:text-primary-700 focus-visible:outline-2 focus-visible:outline-primary-600"
                  >
                    <XIcon width={18} height={18} aria-hidden="true" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="flex min-h-12 shrink-0 items-center gap-1.5 rounded-xl bg-primary-600 px-4 py-2.5 font-display text-base font-extrabold text-white shadow-soft hover:bg-primary-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
              >
                <SearchIcon width={18} height={18} />
                Cari
              </button>
            </div>
          </form>

          {mencari ? (
            <div className="flex flex-col gap-6">
              <p className="text-base leading-relaxed text-ink/70" role="status">
                Hasil untuk{' '}
                <span className="font-extrabold text-ink">
                  &ldquo;{cari.trim()}&rdquo;
                </span>
                : {hasilMateri.length} materi, {hasilLatihan.length} topik
                latihan.
              </p>

              {hasilMateri.length === 0 && hasilLatihan.length === 0 && (
                <Card className="flex items-start gap-3">
                  <InfoIcon
                    width={22}
                    height={22}
                    className="mt-0.5 shrink-0 text-primary-600"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-base leading-relaxed font-bold text-ink/80">
                      Tidak ketemu untuk &ldquo;{cari.trim()}&rdquo;. Coba
                      kata lain, misalnya &ldquo;deret&rdquo;,
                      &ldquo;pancasila&rdquo;, atau
                      &ldquo;pelayanan&rdquo;.
                    </p>
                    <button
                      type="button"
                      onClick={() => setCari('')}
                      className="mt-3 flex min-h-[48px] items-center rounded-xl border border-primary-300 bg-white px-4 font-display text-sm font-extrabold text-primary-700 hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
                    >
                      Hapus pencarian
                    </button>
                  </div>
                </Card>
              )}

              {hasilMateri.length > 0 && (
                <section aria-label="Hasil materi" className="flex flex-col gap-3">
                  <h2 className="font-display text-xl font-extrabold">
                    Materi
                  </h2>
                  <div className="grid gap-3 lg:grid-cols-2">
                    {hasilMateri.map(({ group, bagian }) => {
                      const featured = isCheatSheetGroup(group)
                      return (
                        <div
                          key={group.id}
                          className={featured ? 'lg:col-span-2' : undefined}
                        >
                          <GroupCard
                            group={group}
                            readSections={readSections}
                            featured={featured}
                          />
                          {bagian && (
                            <p className="mt-1.5 px-1 text-xs leading-relaxed font-medium text-ink/60">
                              Ada bagian yang cocok: {bagian}
                            </p>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </section>
              )}

              {hasilLatihan.length > 0 && (
                <section
                  aria-label="Hasil topik latihan"
                  className="flex flex-col gap-3"
                >
                  <h2 className="font-display text-xl font-extrabold">
                    Topik latihan
                  </h2>
                  <div className="grid gap-3 lg:grid-cols-2">
                    {hasilLatihan.map((hasil) => (
                      <LatihanHasilCard
                        key={`${hasil.materi}-${hasil.topik.id}`}
                        hasil={hasil}
                      />
                    ))}
                  </div>
                </section>
              )}
            </div>
          ) : (
            <>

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
        </>
      )}
    </div>
  )
}
