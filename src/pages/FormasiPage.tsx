import { useEffect, useMemo, useRef, useState } from 'react'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Mascot } from '../components/Mascot'
import { StickyBackButton } from '../components/belajar/StickyBackButton'
import { ChevronRightIcon, InfoIcon } from '../components/icons'
import {
  FORMASI_CONTOH,
  SSCASN_URL,
  formatGajiLengkap,
  formatGajiSingkat,
  muatFormasi,
  type Formasi,
  type JenisInstansi,
} from '../data/formasi'

const SEMUA = 'semua'

/** Formasi per halaman (poin 5, v2.5): 34 formasi contoh jadi 2 halaman. */
const PER_HALAMAN = 18

/** Batas formasi yang bisa dibandingkan sekaligus (v2.18). */
const MAKS_BANDING = 4

/** Kunci localStorage profil filter formasi (v2.18). */
const KUNCI_PROFIL = 'lolosin.profilFormasi.v1'

/** Pilihan filter gaji minimal (batas bawah rentang gaji, rupiah). */
const PILIHAN_GAJI = [
  { label: 'Semua gaji', nilai: 0 },
  { label: 'Rp3 jt ke atas', nilai: 3_000_000 },
  { label: 'Rp4 jt ke atas', nilai: 4_000_000 },
  { label: 'Rp5 jt ke atas', nilai: 5_000_000 },
  { label: 'Rp6 jt ke atas', nilai: 6_000_000 },
  { label: 'Rp7 jt ke atas', nilai: 7_000_000 },
] as const

function nilaiUnik<T>(items: Formasi[], ambil: (f: Formasi) => T): T[] {
  return [...new Set(items.map(ambil))].sort((a, b) =>
    String(a).localeCompare(String(b), 'id-ID'),
  )
}

const KELAS_SELECT =
  'w-full min-w-0 rounded-xl border border-line bg-white px-3 py-2 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600'

function LabelFilter({
  htmlFor,
  children,
}: {
  htmlFor: string
  children: string
}) {
  return (
    <label
      htmlFor={htmlFor}
      className="mb-1 block text-xs font-extrabold tracking-wide text-ink/70 uppercase"
    >
      {children}
    </label>
  )
}

/** Nomor halaman yang ditampilkan: maksimal 7 tombol (awal, akhir, dan
 * sekitar halaman aktif) dengan penanda "…" untuk lompatan. Data
 * resmi bisa ribuan baris, jadi semua nomor halaman tidak muat. */
function nomorHalamanTampil(
  aktif: number,
  total: number,
): (number | '…')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  const inti = [...new Set([1, aktif - 1, aktif, aktif + 1, total])]
    .filter((n) => n >= 1 && n <= total)
    .sort((a, b) => a - b)
  const hasil: (number | '…')[] = []
  let sebelumnya = 0
  for (const n of inti) {
    if (sebelumnya && n - sebelumnya > 1) hasil.push('…')
    hasil.push(n)
    sebelumnya = n
  }
  return hasil
}

/** Jadwal ringkas CPNS 2026 dari surat BKN yang beredar (lihat
 * catatan sumber di kartu Sekilas Info pada halaman ini). */
const JADWAL_CPNS_2026 = [
  { tahap: 'Pendaftaran', waktu: '27 Nov - 21 Des 2026' },
  { tahap: 'Seleksi administrasi', waktu: 'sampai 4 Jan 2027' },
  { tahap: 'SKD', waktu: '2 - 21 Feb 2027' },
  { tahap: 'SKB CAT', waktu: '30 Mar - 6 Apr 2027' },
  { tahap: 'SKB Non CAT', waktu: '3 - 12 Apr 2027' },
  { tahap: 'Pengumuman final', waktu: '15 - 20 Apr 2027' },
  { tahap: 'Pengisian DRH', waktu: '3 - 17 Mei 2027' },
  { tahap: 'Usul penetapan NIP', waktu: '8 - 22 Mei 2027' },
] as const

/** 24 instansi pada lampiran surat BKN yang sama. */
const INSTANSI_CPNS_2026 = [
  'Kemdiktisaintek',
  'Kemdikdasmen',
  'Kemenkes',
  'Kemenag',
  'Kementerian Kehutanan',
  'BPKP',
  'Kementerian Koperasi',
  'Badan Gizi Nasional',
  'Mahkamah Agung',
  'Kemenpora',
  'Kejaksaan Agung',
  'BPS',
  'BPK',
  'Kementerian Kelautan dan Perikanan',
  'Kementerian Hukum',
  'Kementerian Imigrasi dan Pemasyarakatan',
  'Kementerian HAM',
  'BIN',
  'Kementerian Kependudukan dan Pembangunan Keluarga',
  'Kemenlu',
  'Kemenkeu',
  'Kementerian Pertanian',
  'BSSN',
  'Polri',
] as const

interface InfoGrupFormasi {
  /** Jumlah prodi berbeda yang diterima formasi ini. */
  jumlahProdi: number
  /** true bila salah satu kualifikasinya terbuka untuk semua jurusan. */
  semuaJurusan: boolean
  /** Kuota dibagi jumlah prodi; null bila semua jurusan. */
  rasio: number | null
}

/** Info rasio satu formasi (restruktur v2.17): satu objek Formasi
 * sudah mewakili satu baris resmi utuh, jadi jumlah prodi adalah
 * jumlah elemen array kualifikasinya dan rasio adalah kuota baris
 * itu sendiri dibagi jumlah prodinya. Kuota besar saja belum tentu
 * longgar bila jumlah prodinya juga banyak, jadi rasio ini yang
 * dibandingkan. */
function infoFormasi(f: Formasi): InfoGrupFormasi {
  const prodi = new Set(f.kualifikasi)
  const semuaJurusan = f.kualifikasi.some((k) => /semua jurusan/i.test(k))
  return {
    jumlahProdi: prodi.size,
    semuaJurusan,
    rasio: semuaJurusan ? null : f.kuota / prodi.size,
  }
}

/** Format rasio: maksimal dua angka di belakang koma. */
function formatRasio(rasio: number): string {
  return rasio.toLocaleString('id-ID', { maximumFractionDigits: 2 })
}

/* ------------------------------------------------------------------ */
/* Prospek karir (v2.18): turunan sederhana dari kualifikasi + nama   */
/* jabatan. Golongan awal mengikuti jenjang pendidikan tertinggi      */
/* yang diterima formasi (ketentuan pengangkatan CPNS, PP 5/2024),    */
/* dan jalur karir mengikuti pola nama jabatan fungsional pada        */
/* PermenPANRB No. 1 Tahun 2023. Semua ini gambaran umum, bukan       */
/* janji penempatan atau pangkat.                                     */
/* ------------------------------------------------------------------ */

const PERINGKAT_JENJANG: Record<string, number> = {
  S3: 8,
  S2: 7,
  S1: 6,
  D4: 6,
  D3: 5,
  D2: 4,
  D1: 3,
  SMA: 2,
  SMK: 2,
  MA: 2,
}

const GOLONGAN_JENJANG: Record<string, string> = {
  S3: 'III/c',
  S2: 'III/b',
  S1: 'III/a',
  D4: 'III/a',
  D3: 'II/c',
  D2: 'II/b',
  D1: 'I/c',
  SMA: 'II/a',
  SMK: 'II/a',
  MA: 'II/a',
}

/** Jenjang pendidikan di awal satu elemen kualifikasi, mis. "S1"
 * dari "S1 Akuntansi" atau "D3" dari "D3 Akuntansi". Null bila
 * elemen tidak diawali jenjang yang dikenal (mis. "Semua jurusan"). */
function jenjangSatu(kualifikasi: string): string | null {
  const m = kualifikasi
    .toUpperCase()
    .match(/^(S\s?-?\s?[123]|D\s?-?\s?(?:IV|III|II|I|[1234])|SMA|SMK|MA)\b/)
  if (!m) return null
  const mentah = m[1].replace(/[\s-]/g, '')
  if (mentah === 'DIV') return 'D4'
  if (mentah === 'DIII') return 'D3'
  if (mentah === 'DII') return 'D2'
  if (mentah === 'DI') return 'D1'
  return mentah
}

interface InfoKarir {
  /** Golongan awal, mis. "III/a"; null bila jenjang tidak terbaca. */
  golongan: string | null
  /** Jenjang tertinggi yang diterima, mis. "S1". */
  jenjang: string | null
  jalur: 'ahli' | 'keterampilan' | null
}

function infoKarir(f: Formasi): InfoKarir {
  let terbaik: string | null = null
  for (const k of f.kualifikasi) {
    const j = jenjangSatu(k)
    if (
      j &&
      (terbaik == null || PERINGKAT_JENJANG[j] > PERINGKAT_JENJANG[terbaik])
    ) {
      terbaik = j
    }
  }
  const jalur = /(Ahli Pertama|Ahli Muda|Ahli Madya|Ahli Utama)/.test(
    f.jabatan,
  )
    ? 'ahli'
    : /(Terampil|Pemula|Mahir|Penyelia|Pelaksana)/.test(f.jabatan)
      ? 'keterampilan'
      : null
  return {
    golongan: terbaik ? GOLONGAN_JENJANG[terbaik] : null,
    jenjang: terbaik,
    jalur,
  }
}

const TEKS_JALUR_KARIR: Record<'ahli' | 'keterampilan', string> = {
  ahli: 'Jalur ahli: jenjang karir sampai Ahli Utama, pangkat puncak sampai IV/e.',
  keterampilan:
    'Jalur keterampilan: puncak karir Penyelia dengan pangkat III/d. Untuk tembus golongan IV perlu lanjut kuliah S1 lalu pindah ke jalur ahli.',
}

/* ------------------------------------------------------------------ */
/* Profil filter tersimpan (v2.18): seluruh keadaan filter disimpan   */
/* ke localStorage supaya besok tidak mengulang dari nol. Tidak       */
/* pernah diterapkan otomatis; pengguna menekan tombolnya sendiri.    */
/* ------------------------------------------------------------------ */

interface ProfilFilterFormasi {
  jurusan: string[]
  instansi: string
  provinsi: string
  jenis: string
  urutan: string
  gajiMin: number
}

function bacaProfilTersimpan(): ProfilFilterFormasi | null {
  try {
    const mentah = window.localStorage.getItem(KUNCI_PROFIL)
    if (!mentah) return null
    const data = JSON.parse(mentah) as Partial<ProfilFilterFormasi>
    if (!Array.isArray(data.jurusan)) return null
    return {
      jurusan: data.jurusan.filter(
        (j): j is string => typeof j === 'string',
      ),
      instansi: typeof data.instansi === 'string' ? data.instansi : SEMUA,
      provinsi: typeof data.provinsi === 'string' ? data.provinsi : SEMUA,
      jenis: typeof data.jenis === 'string' ? data.jenis : SEMUA,
      urutan: typeof data.urutan === 'string' ? data.urutan : 'bawaan',
      gajiMin: typeof data.gajiMin === 'number' ? data.gajiMin : 0,
    }
  } catch {
    return null
  }
}

/** Susunan petak peta provinsi (v2.16): choropleth petak orisinal,
 * satu petak per provinsi, diposisikan kurang lebih mengikuti letak
 * geografisnya dari barat ke timur. Nama provinsi persis seperti
 * yang dipakai data aplikasi (lihat kamus provinsi di
 * scripts/fetch-formasi.mjs); baris berprovinsi di luar daftar ini
 * (mis. "Lainnya") tidak digambar sebagai petak. */
const PETAK_PROVINSI: {
  nama: string
  singkat: string
  kolom: number
  baris: number
}[] = [
  { nama: 'Aceh', singkat: 'Aceh', kolom: 1, baris: 1 },
  { nama: 'Sumatera Utara', singkat: 'Sumut', kolom: 2, baris: 1 },
  { nama: 'Kalimantan Utara', singkat: 'Kaltara', kolom: 7, baris: 1 },
  { nama: 'Maluku Utara', singkat: 'Malut', kolom: 10, baris: 1 },
  { nama: 'Sumatera Barat', singkat: 'Sumbar', kolom: 1, baris: 2 },
  { nama: 'Riau', singkat: 'Riau', kolom: 2, baris: 2 },
  { nama: 'Kepulauan Riau', singkat: 'Kepri', kolom: 3, baris: 2 },
  { nama: 'Kalimantan Barat', singkat: 'Kalbar', kolom: 5, baris: 2 },
  { nama: 'Kalimantan Timur', singkat: 'Kaltim', kolom: 7, baris: 2 },
  { nama: 'Sulawesi Utara', singkat: 'Sulut', kolom: 9, baris: 2 },
  { nama: 'Papua Barat Daya', singkat: 'PBD', kolom: 11, baris: 2 },
  { nama: 'Bengkulu', singkat: 'Bengkulu', kolom: 1, baris: 3 },
  { nama: 'Jambi', singkat: 'Jambi', kolom: 2, baris: 3 },
  { nama: 'Kalimantan Tengah', singkat: 'Kalteng', kolom: 6, baris: 3 },
  { nama: 'Gorontalo', singkat: 'Gorontalo', kolom: 8, baris: 3 },
  { nama: 'Papua Barat', singkat: 'Pabar', kolom: 10, baris: 3 },
  { nama: 'Papua Tengah', singkat: 'Pateng', kolom: 11, baris: 3 },
  { nama: 'Sumatera Selatan', singkat: 'Sumsel', kolom: 2, baris: 4 },
  { nama: 'Kepulauan Bangka Belitung', singkat: 'Babel', kolom: 3, baris: 4 },
  { nama: 'Kalimantan Selatan', singkat: 'Kalsel', kolom: 6, baris: 4 },
  { nama: 'Sulawesi Tengah', singkat: 'Sulteng', kolom: 7, baris: 4 },
  { nama: 'Sulawesi Barat', singkat: 'Sulbar', kolom: 8, baris: 4 },
  { nama: 'Maluku', singkat: 'Maluku', kolom: 9, baris: 4 },
  { nama: 'Papua Pegunungan', singkat: 'Papeg', kolom: 10, baris: 4 },
  { nama: 'Papua', singkat: 'Papua', kolom: 11, baris: 4 },
  { nama: 'Lampung', singkat: 'Lampung', kolom: 3, baris: 5 },
  { nama: 'Sulawesi Selatan', singkat: 'Sulsel', kolom: 8, baris: 5 },
  { nama: 'Sulawesi Tenggara', singkat: 'Sultra', kolom: 9, baris: 5 },
  { nama: 'Papua Selatan', singkat: 'Pasel', kolom: 11, baris: 5 },
  { nama: 'Banten', singkat: 'Banten', kolom: 3, baris: 6 },
  { nama: 'DKI Jakarta', singkat: 'Jakarta', kolom: 4, baris: 6 },
  { nama: 'Jawa Barat', singkat: 'Jabar', kolom: 5, baris: 6 },
  { nama: 'Jawa Tengah', singkat: 'Jateng', kolom: 6, baris: 6 },
  { nama: 'DI Yogyakarta', singkat: 'DIY', kolom: 7, baris: 6 },
  { nama: 'Jawa Timur', singkat: 'Jatim', kolom: 8, baris: 6 },
  { nama: 'Bali', singkat: 'Bali', kolom: 9, baris: 6 },
  { nama: 'Nusa Tenggara Barat', singkat: 'NTB', kolom: 10, baris: 6 },
  { nama: 'Nusa Tenggara Timur', singkat: 'NTT', kolom: 11, baris: 6 },
]

const PETAK_NAMA = new Set(PETAK_PROVINSI.map((p) => p.nama))

/** Tingkat warna petak: 0 = belum ada, 1 = ada, 2 = banyak,
 * 3 = paling banyak. Ambangnya kuantil (tersier) dari hitungan
 * provinsi yang sedang tampil, jadi selalu mengikuti data dan
 * filter aktif, bukan angka mati. */
function tingkatPetak(jumlah: number, positif: number[]): 0 | 1 | 2 | 3 {
  if (jumlah === 0 || positif.length === 0) return 0
  const terkecil = positif[0]
  const terbesar = positif[positif.length - 1]
  if (terkecil === terbesar) return 3
  const t1 = positif[Math.floor((positif.length - 1) / 3)]
  const t2 = positif[Math.floor((2 * (positif.length - 1)) / 3)]
  if (jumlah <= t1) return 1
  if (jumlah <= t2) return 2
  return 3
}

/** Kelas warna petak per tingkat: skala hijau Lolosin di atas krem. */
const KELAS_TINGKAT_PETAK = [
  'border-line bg-[#EFECE4] text-ink/40 hover:border-line-strong',
  'border-primary-200 bg-primary-100 text-primary-900 hover:border-primary-300',
  'border-primary-300 bg-primary-300 text-primary-950 hover:border-primary-400',
  'border-primary-600 bg-primary-600 text-white hover:bg-primary-700',
] as const

/** Label legenda per tingkat, dari paling ramai ke kosong. */
const LABEL_TINGKAT_PETAK = ['Belum ada', 'Ada', 'Banyak', 'Paling banyak'] as const

/** Teks sel gaji. Penghasilan tidak selalu diumumkan instansi; bila
 * kosong tampilkan arahan ke pengumuman, jangan angka karangan. */
function teksGaji(formasi: Formasi): string {
  const { gajiMin, gajiMax } = formasi
  if (gajiMin != null && gajiMax != null)
    return `${formatGajiSingkat(gajiMin)} - ${formatGajiSingkat(gajiMax)}`
  if (gajiMin != null) return `Mulai ${formatGajiSingkat(gajiMin)}`
  if (gajiMax != null) return `Sampai ${formatGajiSingkat(gajiMax)}`
  return 'Lihat pengumuman'
}

/**
 * Satu kartu formasi, compact (poin 5, v2.5): padding kecil, teks
 * dipadatkan, hanya field esensial: jabatan, instansi, jumlah
 * formasi, lokasi, pendidikan, gaji, plus tautan pengumuman resmi.
 *
 * v2.18: kartu dapat dua tombol baru, toggle "+ Bandingkan" untuk
 * perbandingan sampai 4 formasi dan lipatan "Prospek karir" yang
 * menampilkan golongan awal + jalur karir turunan.
 *
 * Batas waktu: data contoh tidak punya kolom batas waktu (lihat
 * data/formasi-contoh.ts), jadi tidak ada tanggal yang ditampilkan
 * (tanggal karangan akan menyesatkan). Batas waktu ada di pengumuman
 * resmi, makanya tautan SSCASN-nya diberi label yang menyebutnya.
 */
function KartuFormasi({
  formasi,
  infoGrup,
  terpilihBanding,
  bandingPenuh,
  onToggleBanding,
}: {
  formasi: Formasi
  infoGrup?: InfoGrupFormasi
  terpilihBanding: boolean
  /** true bila sudah 4 formasi terpilih dan kartu ini belum terpilih. */
  bandingPenuh: boolean
  onToggleBanding: (f: Formasi) => void
}) {
  const [bukaKarir, setBukaKarir] = useState(false)
  const karir = infoKarir(formasi)
  return (
    <article className="flex h-full flex-col rounded-2xl border border-line bg-white p-3.5 shadow-soft">
      <span className="flex flex-wrap items-center gap-1.5">
        <Badge tone={formasi.jenisInstansi === 'pusat' ? 'green' : 'amber'}>
          {formasi.jenisInstansi === 'pusat'
            ? 'Instansi pusat'
            : 'Instansi daerah'}
        </Badge>
        <Badge tone="neutral">{formasi.provinsi}</Badge>
        {formasi.jenisFormasi &&
          formasi.jenisFormasi.toUpperCase() !== 'UMUM' && (
            <Badge tone="amber">Khusus: {formasi.jenisFormasi}</Badge>
          )}
      </span>
      <span className="mt-2 font-display text-base leading-snug font-extrabold">
        {formasi.jabatan}
      </span>
      <span className="mt-0.5 text-xs leading-snug font-semibold text-ink/70">
        {formasi.instansi}
      </span>
      <span className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-dashed border-line pt-2.5 text-xs">
        <span>
          <span className="block text-[11px] font-semibold text-ink/50">
            Formasi
          </span>
          <span className="font-bold">
            {formasi.kuota.toLocaleString('id-ID')} formasi
          </span>
        </span>
        <span>
          <span className="block text-[11px] font-semibold text-ink/50">
            Lokasi
          </span>
          <span className="font-bold">{formasi.kotaKab}</span>
        </span>
        <span>
          <span className="block text-[11px] font-semibold text-ink/50">
            Pendidikan
          </span>
          <span className="font-bold">{formasi.kualifikasi.join(', ')}</span>
        </span>
        <span>
          <span className="block text-[11px] font-semibold text-ink/50">
            Gaji
          </span>
          <span className="font-bold">{teksGaji(formasi)}</span>
        </span>
        <span>
          <span className="block text-[11px] font-semibold text-ink/50">
            Rasio kuota/prodi
          </span>
          <span className="font-bold">
            {infoGrup == null
              ? '-'
              : infoGrup.semuaJurusan
                ? 'Semua jurusan'
                : `${formatRasio(infoGrup.rasio ?? 0)} per prodi`}
          </span>
          {infoGrup != null && !infoGrup.semuaJurusan && (
            <span className="block text-[11px] font-medium text-ink/50">
              dari {infoGrup.jumlahProdi} prodi diterima
            </span>
          )}
        </span>
        <span>
          <span className="block text-[11px] font-semibold text-ink/50">
            Golongan awal
          </span>
          <span className="font-bold">
            {karir.golongan ?? 'Ikuti jenjang pelamar'}
          </span>
        </span>
      </span>

      {/* Lipatan prospek karir (v2.18). */}
      {bukaKarir && (
        <div className="mt-2.5 rounded-xl bg-primary-50 p-3 text-xs leading-relaxed font-medium text-ink/80">
          <p>
            <span className="font-extrabold text-ink">Golongan awal: </span>
            {karir.golongan
              ? `${karir.golongan}, dari kualifikasi tertinggi ${karir.jenjang} yang diterima formasi ini.`
              : 'mengikuti jenjang pendidikan yang kamu pakai untuk melamar.'}
          </p>
          <p className="mt-1.5">
            <span className="font-extrabold text-ink">Jalur karir: </span>
            {karir.jalur
              ? TEKS_JALUR_KARIR[karir.jalur]
              : 'Puncak karir mengikuti ketentuan jabatan fungsionalnya.'}
          </p>
          <p className="mt-1.5 text-ink/60">
            Gambaran umum berdasarkan PermenPANRB No. 1 Tahun 2023
            tentang Jabatan Fungsional dan ketentuan golongan awal PP
            No. 5 Tahun 2024. Bukan janji penempatan atau pangkat;
            ketentuan pastinya ada di pengumuman resmi instansi.
          </p>
        </div>
      )}

      <span className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-2.5">
        <a
          href={SSCASN_URL}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-xs font-extrabold text-primary-700 underline-offset-2 hover:underline"
        >
          Pengumuman resmi &amp; batas waktu di SSCASN
          <ChevronRightIcon width={14} height={14} />
        </a>
      </span>
      <span className="mt-2 flex flex-wrap gap-2 border-t border-dashed border-line pt-2.5">
        <button
          type="button"
          aria-pressed={terpilihBanding}
          disabled={!terpilihBanding && bandingPenuh}
          onClick={() => onToggleBanding(formasi)}
          className={
            terpilihBanding
              ? 'min-h-[48px] flex-1 rounded-xl bg-primary-600 px-3 py-2 text-xs font-extrabold text-white'
              : 'min-h-[48px] flex-1 rounded-xl border border-primary-600 px-3 py-2 text-xs font-extrabold text-primary-700 disabled:cursor-not-allowed disabled:border-line disabled:text-ink/40'
          }
        >
          {terpilihBanding
            ? 'Masuk perbandingan'
            : bandingPenuh
              ? 'Bandingkan (penuh)'
              : '+ Bandingkan'}
        </button>
        <button
          type="button"
          aria-expanded={bukaKarir}
          onClick={() => setBukaKarir((b) => !b)}
          className="min-h-[48px] flex-1 rounded-xl border border-line px-3 py-2 text-xs font-extrabold text-ink/70 hover:border-primary-300 hover:text-primary-700"
        >
          {bukaKarir ? 'Tutup prospek karir' : 'Prospek karir'}
        </button>
      </span>
    </article>
  )
}

/* ------------------------------------------------------------------ */
/* Bandingkan formasi (v2.18): sampai 4 formasi disandingkan dalam    */
/* satu tabel. Barisnya atribut, kolomnya formasi.                    */
/* ------------------------------------------------------------------ */

const BARIS_BANDING: {
  label: string
  nilai: (f: Formasi) => string
}[] = [
  { label: 'Jabatan', nilai: (f) => f.jabatan },
  { label: 'Instansi', nilai: (f) => f.instansi },
  { label: 'Unit penempatan', nilai: (f) => f.unitPenempatan },
  { label: 'Provinsi', nilai: (f) => f.provinsi },
  {
    label: 'Kuota',
    nilai: (f) => `${f.kuota.toLocaleString('id-ID')} formasi`,
  },
  {
    label: 'Rasio kuota/prodi',
    nilai: (f) => {
      const info = infoFormasi(f)
      return info.semuaJurusan
        ? 'Semua jurusan'
        : `${formatRasio(info.rasio ?? 0)} per prodi`
    },
  },
  { label: 'Gaji resmi', nilai: (f) => teksGaji(f) },
  { label: 'Jenis formasi', nilai: (f) => f.jenisFormasi ?? 'Umum' },
  {
    label: 'Kualifikasi',
    nilai: (f) =>
      `${f.kualifikasi.length} kualifikasi: ${f.kualifikasi.join(', ')}`,
  },
  {
    label: 'Golongan awal',
    nilai: (f) => {
      const karir = infoKarir(f)
      return karir.golongan
        ? `${karir.golongan} (dari ${karir.jenjang})`
        : 'Mengikuti jenjang pelamar'
    },
  },
]

function ModalBandingkan({
  pilihan,
  onHapus,
  onBersihkan,
  onTutup,
}: {
  pilihan: Formasi[]
  onHapus: (id: string) => void
  onBersihkan: () => void
  onTutup: () => void
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Perbandingan formasi"
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 p-0 sm:items-center sm:p-4"
      onClick={onTutup}
    >
      <div
        className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-t-2xl bg-white p-4 shadow-soft sm:rounded-2xl sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-extrabold">
            Perbandingan formasi
          </h2>
          <button
            type="button"
            onClick={onTutup}
            aria-label="Tutup perbandingan"
            className="min-h-[48px] rounded-xl border border-line px-3 py-2 text-sm font-extrabold text-ink/70 hover:border-primary-300 hover:text-primary-700"
          >
            Tutup
          </button>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr>
                <th className="min-w-[110px] p-2 align-bottom text-xs font-extrabold tracking-wide text-ink/50 uppercase">
                  Atribut
                </th>
                {pilihan.map((f) => (
                  <th
                    key={f.id}
                    className="min-w-[180px] p-2 align-bottom"
                  >
                    <span className="block font-display text-sm leading-snug font-extrabold">
                      {f.jabatan}
                    </span>
                    <button
                      type="button"
                      onClick={() => onHapus(f.id)}
                      aria-label={`Hapus ${f.jabatan} dari perbandingan`}
                      className="mt-1 min-h-[48px] rounded-lg border border-line px-2.5 py-1.5 text-xs font-extrabold text-ink/60 hover:border-accent-300 hover:text-accent-700"
                    >
                      Hapus
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {BARIS_BANDING.map((baris) => (
                <tr key={baris.label} className="border-t border-line">
                  <th className="p-2 align-top text-xs font-extrabold text-ink/50">
                    {baris.label}
                  </th>
                  {pilihan.map((f) => (
                    <td
                      key={f.id}
                      className="p-2 align-top font-semibold text-ink/80"
                    >
                      {baris.nilai(f)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="outline" onClick={onBersihkan}>
            Bersihkan semua
          </Button>
          <Button onClick={onTutup}>Selesai membandingkan</Button>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Tab Dokumen & Panduan (v2.18): pusat dokumen resmi, penjelasan     */
/* cara membaca gaji, dan aturan khusus. Semua tautan dokumen         */
/* mengarah keluar ke situs resminya; tidak ada PDF agregator yang    */
/* di-host di sini.                                                   */
/* ------------------------------------------------------------------ */

const DOKUMEN_RESAMI: {
  nama: string
  keterangan: string
  url: string
  domain: string
}[] = [
  {
    nama: 'KepmenPANRB No. 674 Tahun 2026',
    keterangan:
      'Mekanisme seleksi pengadaan PNS dan nilai ambang batas SKD Tahun Anggaran 2026. Cari dokumennya di JDIH Kementerian PANRB.',
    url: 'https://jdih.menpan.go.id',
    domain: 'jdih.menpan.go.id',
  },
  {
    nama: 'Surat Kepala BKN No. 7758/B-KS.04.01/SD/K/2026',
    keterangan:
      'Jadwal seleksi pengadaan CPNS Tahun Anggaran 2026. Linimasa resminya tampil di beranda portal SSCASN.',
    url: 'https://sscasn.bkn.go.id',
    domain: 'sscasn.bkn.go.id',
  },
  {
    nama: 'Daftar Formasi SSCASN',
    keterangan:
      'Daftar formasi resmi yang bisa dilamar, langsung dari portal SSCASN BKN.',
    url: 'https://sscasn.bkn.go.id/daftar-formasi/',
    domain: 'sscasn.bkn.go.id',
  },
  {
    nama: 'Portal Rekrutmen ASN BPK',
    keterangan:
      'Pengumuman dan lampiran formasi CPNS Badan Pemeriksa Keuangan di portal rekrutmen resminya.',
    url: 'https://rekrutmen-asn.bpk.go.id',
    domain: 'rekrutmen-asn.bpk.go.id',
  },
  {
    nama: 'Portal Rekrutmen BPKP',
    keterangan:
      'Pengumuman dan lampiran formasi CPNS Badan Pengawasan Keuangan dan Pembangunan di portal rekrutmen resminya.',
    url: 'https://rekrutmen.bpkp.go.id',
    domain: 'rekrutmen.bpkp.go.id',
  },
]

/** Ilustrasi komponen gaji S1 lajang (v2.18), dihitung dari angka
 * peraturan pada daftar di BagianDokumen: gaji pokok III/a masa
 * kerja 0 Rp2.785.700 (PP 5/2024), uang makan golongan III
 * Rp37.000 per hari (PMK 32/2025) dengan asumsi 20 hari masuk,
 * tunjangan beras 1 orang x 10 kg x Rp7.242, tanpa tunjangan
 * keluarga. Subtotal 2.785.700 + 740.000 + 72.420 = 3.598.120;
 * ditambah contoh tunjangan kinerja standar kelas 8 Rp4.595.150
 * menjadi 8.193.270. */
const ILUSTRASI_GAJI_S1: { komponen: string; nilai: number | null }[] = [
  { komponen: 'Gaji pokok golongan III/a (masa kerja 0)', nilai: 2785700 },
  { komponen: 'Uang makan, 20 hari masuk x Rp37.000', nilai: 740000 },
  { komponen: 'Tunjangan beras, 1 orang x 10 kg x Rp7.242', nilai: 72420 },
  { komponen: 'Tunjangan keluarga (lajang, belum ada)', nilai: 0 },
]

function BagianDokumen() {
  const [bukaGaji, setBukaGaji] = useState(false)
  const subtotalIlustrasi = ILUSTRASI_GAJI_S1.reduce(
    (a, b) => a + (b.nilai ?? 0),
    0,
  )
  return (
    <div className="flex flex-col gap-5">
      {/* Pusat dokumen: tautan keluar ke situs resmi saja. */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="green">Dokumen resmi</Badge>
          <span className="font-display text-base font-extrabold">
            Pusat dokumen
          </span>
        </div>
        <p className="mt-2 text-sm leading-relaxed font-medium text-ink/70">
          Dokumen dan pengumuman di bawah dibuka di situs resminya.
          Lolosin tidak menyimpan salinan PDF dari situs lain, jadi
          yang kamu baca selalu versi resmi instansi penerbitnya.
        </p>
        <ul className="mt-3 flex flex-col gap-2.5">
          {DOKUMEN_RESAMI.map((d) => (
            <li
              key={d.nama}
              className="rounded-xl border border-line p-3.5"
            >
              <a
                href={d.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[48px] flex-wrap items-center gap-1 font-display text-sm font-extrabold text-primary-700 underline-offset-2 hover:underline"
              >
                {d.nama}
                <ChevronRightIcon width={14} height={14} />
              </a>
              <p className="text-sm leading-relaxed font-medium text-ink/70">
                {d.keterangan}
              </p>
              <p className="mt-0.5 text-xs font-bold text-ink/50">
                Situs resmi: {d.domain}
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs leading-relaxed text-ink/50">
          Pengumuman instansi lain mengikuti portal resmi instansi
          masing-masing. Selalu cocokkan alamat situsnya sebelum
          memasukkan data pribadi; satu-satunya portal pendaftaran
          adalah sscasn.bkn.go.id.
        </p>
      </Card>

      {/* Cara membaca gaji di SSCASN: penjelasan lipat, tulisan
          sendiri dari ketentuan PP 5/2024, PMK 32/2025, dan aturan
          tunjangan yang berlaku umum. */}
      <Card className="p-5">
        <button
          type="button"
          aria-expanded={bukaGaji}
          onClick={() => setBukaGaji((b) => !b)}
          className="flex min-h-[48px] w-full flex-wrap items-center gap-2 text-left"
        >
          <Badge tone="green">Panduan gaji</Badge>
          <span className="font-display text-base font-extrabold">
            Cara membaca gaji di SSCASN
          </span>
          <span className="ml-auto text-sm font-extrabold text-primary-700">
            {bukaGaji ? 'Tutup' : 'Buka'}
          </span>
        </button>
        {bukaGaji && (
          <div className="mt-3 flex flex-col gap-3 text-sm leading-relaxed font-medium text-ink/70">
            <p>
              Angka penghasilan di SSCASN selalu ditulis sebagai
              rentang, bukan satu angka pasti. Alasannya, penghasilan
              PNS terdiri dari banyak komponen dan sebagian komponen
              nilainya berbeda di tiap instansi. Bagian ini membantumu
              membaca rentang itu.
            </p>
            <p>
              <span className="font-extrabold text-ink">
                Komponen yang sama di seluruh Indonesia:
              </span>{' '}
              gaji pokok, uang makan, tunjangan keluarga, dan
              tunjangan beras. Keempatnya diatur pusat dengan angka
              yang sama untuk semua instansi.
            </p>
            <p>
              <span className="font-extrabold text-ink">
                Komponen yang berbeda per instansi:
              </span>{' '}
              tunjangan kinerja (di daerah disebut TPP) dan tunjangan
              jabatan. Dua komponen inilah penyebab rentang gaji bisa
              lebar dan berbeda jauh antar instansi untuk jabatan yang
              mirip.
            </p>
            <div>
              <p className="font-extrabold text-ink">
                Gaji pokok masa kerja 0 tahun (PP No. 5 Tahun 2024):
              </p>
              <ul className="mt-1 list-disc pl-5">
                <li>
                  Golongan II/c (lulusan D3):{' '}
                  {formatGajiLengkap(2485900)} per bulan
                </li>
                <li>
                  Golongan III/a (lulusan S1 atau D4):{' '}
                  {formatGajiLengkap(2785700)} per bulan
                </li>
                <li>
                  Golongan III/b (lulusan S2):{' '}
                  {formatGajiLengkap(2903600)} per bulan
                </li>
              </ul>
            </div>
            <p>
              <span className="font-extrabold text-ink">
                Uang makan:
              </span>{' '}
              golongan III menerima {formatGajiLengkap(37000)} per
              hari masuk kerja (PMK No. 32 Tahun 2025), dibayar
              kumulatif tiap bulan mengikuti daftar hadir.
            </p>
            <p>
              <span className="font-extrabold text-ink">
                Tunjangan keluarga dan beras:
              </span>{' '}
              pasangan mendapat 10% dari gaji pokok, tiap anak 2%
              dari gaji pokok untuk maksimal 2 anak. Tunjangan beras
              sebesar {formatGajiLengkap(7242)} per kg, sebanyak 10
              kg per orang dalam keluarga.
            </p>
            <p>
              <span className="font-extrabold text-ink">
                Kenapa rentangnya lebar?
              </span>{' '}
              Batas bawah rentang umumnya dihitung dari masa CPNS,
              saat gaji pokok baru dibayar 80%, sedangkan batas atas
              adalah masa PNS penuh. Selisihnya makin besar karena
              tunjangan kinerja mengikuti kelas jabatan: formasi ahli
              pertama umumnya masuk kelas jabatan 8 saat sudah PNS
              dan kelas 7 saat masih CPNS. Sebagai gambaran,
              tunjangan kinerja kelas 8 menurut peraturan resminya:
              BPK {formatGajiLengkap(7523000)}, BPKP{' '}
              {formatGajiLengkap(6349000)}, dan tabel standar banyak
              instansi {formatGajiLengkap(4595150)} per bulan.
            </p>
            <div className="rounded-xl bg-primary-50 p-3.5">
              <p className="font-extrabold text-ink">
                Ilustrasi hitungan untuk lulusan S1 yang lajang
              </p>
              <ul className="mt-1.5 flex flex-col gap-1">
                {ILUSTRASI_GAJI_S1.map((baris) => (
                  <li
                    key={baris.komponen}
                    className="flex flex-wrap justify-between gap-x-3"
                  >
                    <span>{baris.komponen}</span>
                    <span className="font-bold text-ink">
                      {baris.nilai == null
                        ? '-'
                        : formatGajiLengkap(baris.nilai)}
                    </span>
                  </li>
                ))}
                <li className="flex flex-wrap justify-between gap-x-3 border-t border-dashed border-line pt-1.5">
                  <span className="font-bold text-ink">
                    Subtotal komponen tetap
                  </span>
                  <span className="font-extrabold text-ink">
                    {formatGajiLengkap(subtotalIlustrasi)}
                  </span>
                </li>
                <li className="flex flex-wrap justify-between gap-x-3">
                  <span>
                    Ditambah contoh tunjangan kinerja standar kelas 8
                  </span>
                  <span className="font-bold text-ink">
                    {formatGajiLengkap(4595150)}
                  </span>
                </li>
                <li className="flex flex-wrap justify-between gap-x-3">
                  <span className="font-bold text-ink">
                    Total ilustrasi per bulan
                  </span>
                  <span className="font-extrabold text-ink">
                    {formatGajiLengkap(subtotalIlustrasi + 4595150)}
                  </span>
                </li>
              </ul>
              <p className="mt-2 text-xs leading-relaxed text-ink/60">
                Saat masih CPNS, gaji pokok pada ilustrasi di atas
                dibayar 80% dulu, yaitu {formatGajiLengkap(2228560)}.
                Ilustrasi ini hanya susunan komponen, bukan janji
                gaji bersih: belum termasuk potongan seperti pajak
                dan iuran, dan angka pastinya mengikuti instansi
                tempatmu diterima.
              </p>
            </div>
            <p className="text-xs leading-relaxed text-ink/50">
              Catatan: angka gaji pada kartu formasi tetap angka
              resmi dari SSCASN. Bagian ini hanya alat bantu untuk
              membaca angka itu, bukan pengganti pengumuman resmi
              instansi.
            </p>
          </div>
        )}
      </Card>

      {/* Aturan khusus: yang nasional berlaku untuk semua, catatan
          per instansi hanya dari pengumuman resmi yang sudah
          terverifikasi di berkas riset. */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="amber">Aturan khusus</Badge>
          <span className="font-display text-base font-extrabold">
            Aturan khusus &amp; ikatan dinas
          </span>
        </div>
        <p className="mt-2 font-extrabold text-ink">
          Aturan umum yang berlaku nasional
        </p>
        <ul className="mt-1 list-disc pl-5 text-sm leading-relaxed font-medium text-ink/70">
          <li>
            Peserta yang sudah dinyatakan lulus tahap akhir dan/atau
            mendapat NIP lalu mengundurkan diri dilarang melamar
            CASN selama 2 tahun anggaran berikutnya (PermenPANRB
            No. 6 Tahun 2024).
          </li>
          <li>
            CPNS wajib mengabdi paling singkat 5 tahun sebelum bisa
            mengajukan mutasi atau pindah instansi (PermenPANRB
            No. 4 Tahun 2024). Pindah sebelum waktunya dianggap
            mengundurkan diri.
          </li>
        </ul>
        <p className="mt-3 font-extrabold text-ink">
          Catatan per instansi yang sudah terverifikasi
        </p>
        <ul className="mt-1 list-disc pl-5 text-sm leading-relaxed font-medium text-ink/70">
          <li>
            <span className="font-bold text-ink">BPKP:</span> ada
            ikatan mengabdi 5 tahun; mengundurkan diri sebelum masa
            ikatan selesai dikenai denda Rp50 juta (Pengumuman BPKP
            No. KP.00.01/PENG-2/SU/02/2026).
          </li>
          <li>
            <span className="font-bold text-ink">BPK:</span> pelamar
            kelompok wilayah timur wajib mengabdi 8 tahun di wilayah
            timur (Pengumuman BPK No.
            01/B/S.Peng/SETJEN/KPG.02.01/11/2026).
          </li>
        </ul>
        <p className="mt-3 text-sm leading-relaxed font-medium text-ink/70">
          Aturan khusus instansi lain mengikuti pengumuman resmi
          instansi masing-masing. Baca lampiran pengumumannya baik
          baik sebelum mendaftar, terutama bagian masa mengabdi dan
          sanksi mengundurkan diri.
        </p>
      </Card>
    </div>
  )
}

export function FormasiPage() {
  // Data resmi dimuat sebagai chunk terpisah oleh loader di
  // data/formasi.ts; selama berkas resmi kosong (belum terbit),
  // loader mengembalikan data contoh dan banner contoh ditampilkan.
  const [daftar, setDaftar] = useState<Formasi[]>(FORMASI_CONTOH)
  const [isContoh, setIsContoh] = useState(true)

  useEffect(() => {
    let hidup = true
    muatFormasi().then((hasil) => {
      if (!hidup) return
      setDaftar(hasil.daftar)
      setIsContoh(hasil.contoh)
    })
    return () => {
      hidup = false
    }
  }, [])

  /** Tab halaman (v2.18): pencarian formasi atau dokumen & panduan. */
  const [tab, setTab] = useState<'formasi' | 'dokumen'>('formasi')

  const [cari, setCari] = useState('')
  const [provinsi, setProvinsi] = useState(SEMUA)
  /** Filter jurusan multi-pilih (v2.18): daftar kualifikasi yang
   * dicentang pengguna. Kosong berarti semua kualifikasi. */
  const [jurusan, setJurusan] = useState<string[]>([])
  const [panelJurusan, setPanelJurusan] = useState(false)
  const [cariJurusan, setCariJurusan] = useState('')
  const wadahJurusanRef = useRef<HTMLDivElement>(null)
  const [gajiMin, setGajiMin] = useState(0)
  const [instansi, setInstansi] = useState(SEMUA)
  const [jenis, setJenis] = useState<JenisInstansi | typeof SEMUA>(SEMUA)
  const [urutan, setUrutan] = useState<
    'bawaan' | 'kuota' | 'rasio' | 'gaji'
  >('bawaan')
  const [halaman, setHalaman] = useState(1)
  /** Tampilan hasil (v2.16): daftar kartu atau peta petak provinsi. */
  const [tampilan, setTampilan] = useState<'daftar' | 'peta'>('daftar')

  /** Profil filter tersimpan (v2.18), dibaca sekali dari
   * localStorage. Tidak pernah diterapkan otomatis. */
  const [profilTersimpan, setProfilTersimpan] =
    useState<ProfilFilterFormasi | null>(() => bacaProfilTersimpan())

  /** Pilihan perbandingan (v2.18): id formasi, maksimal MAKS_BANDING. */
  const [pilihanBanding, setPilihanBanding] = useState<string[]>([])
  const [tampilBanding, setTampilBanding] = useState(false)

  // Panel jurusan tertutup bila pengguna mengklik di luar panel.
  useEffect(() => {
    if (!panelJurusan) return
    function onKlikDokumen(e: MouseEvent) {
      if (
        wadahJurusanRef.current &&
        !wadahJurusanRef.current.contains(e.target as Node)
      ) {
        setPanelJurusan(false)
      }
    }
    document.addEventListener('mousedown', onKlikDokumen)
    return () => document.removeEventListener('mousedown', onKlikDokumen)
  }, [panelJurusan])

  const daftarProvinsi = useMemo(
    () => nilaiUnik(daftar, (f) => f.provinsi),
    [daftar],
  )
  /** Pilihan filter jurusan: semua elemen kualifikasi dari semua
   * formasi, unik dan terurut (kualifikasi kini array per formasi). */
  const daftarKualifikasi = useMemo(
    () =>
      [...new Set(daftar.flatMap((f) => f.kualifikasi))].sort((a, b) =>
        a.localeCompare(b, 'id-ID'),
      ),
    [daftar],
  )
  /** Pilihan jurusan yang tampil di panel, disaring kata cari panel. */
  const opsiJurusanTampil = useMemo(() => {
    const kata = cariJurusan.trim().toLowerCase()
    if (!kata) return daftarKualifikasi
    return daftarKualifikasi.filter((k) =>
      k.toLowerCase().includes(kata),
    )
  }, [daftarKualifikasi, cariJurusan])
  const daftarInstansi = useMemo(
    () => nilaiUnik(daftar, (f) => f.instansi),
    [daftar],
  )

  const filterAktif =
    cari.trim() !== '' ||
    provinsi !== SEMUA ||
    jurusan.length > 0 ||
    gajiMin > 0 ||
    instansi !== SEMUA ||
    jenis !== SEMUA

  /* --- profil filter (v2.18) --- */
  const snapshotSekarang: ProfilFilterFormasi = {
    jurusan: [...jurusan].sort((a, b) => a.localeCompare(b, 'id-ID')),
    instansi,
    provinsi,
    jenis,
    urutan,
    gajiMin,
  }
  const profilBerbeda =
    profilTersimpan != null &&
    JSON.stringify({
      ...profilTersimpan,
      jurusan: [...profilTersimpan.jurusan].sort((a, b) =>
        a.localeCompare(b, 'id-ID'),
      ),
    }) !== JSON.stringify(snapshotSekarang)

  function simpanProfil() {
    try {
      window.localStorage.setItem(
        KUNCI_PROFIL,
        JSON.stringify(snapshotSekarang),
      )
    } catch {
      // Penyimpanan tidak tersedia (mode privat dsb.): profil tetap
      // berlaku selama halaman terbuka.
    }
    setProfilTersimpan(snapshotSekarang)
  }

  function terapkanProfil() {
    if (!profilTersimpan) return
    setJurusan(profilTersimpan.jurusan)
    setInstansi(profilTersimpan.instansi)
    setProvinsi(profilTersimpan.provinsi)
    setJenis(profilTersimpan.jenis as JenisInstansi | typeof SEMUA)
    setUrutan(
      profilTersimpan.urutan as 'bawaan' | 'kuota' | 'rasio' | 'gaji',
    )
    setGajiMin(profilTersimpan.gajiMin)
    setPanelJurusan(false)
  }

  function hapusProfil() {
    try {
      window.localStorage.removeItem(KUNCI_PROFIL)
    } catch {
      // Abaikan: state di bawah tetap menghapus profil dari tampilan.
    }
    setProfilTersimpan(null)
  }

  /* --- bandingkan (v2.18) --- */
  function toggleBanding(f: Formasi) {
    setPilihanBanding((prev) => {
      if (prev.includes(f.id)) return prev.filter((id) => id !== f.id)
      if (prev.length >= MAKS_BANDING) return prev
      return [...prev, f.id]
    })
  }

  const formasiBanding = useMemo(
    () =>
      pilihanBanding
        .map((id) => daftar.find((f) => f.id === id))
        .filter((f): f is Formasi => f != null),
    [pilihanBanding, daftar],
  )

  /** Baris yang lolos semua filter KECUALI wilayah. Dipakai daftar
   * (setelah ditambah filter wilayah) dan peta provinsi: hitungan
   * peta bersifat faceted, jadi mengganti jurusan atau filter lain
   * langsung mengubah warna petak tanpa wilayah yang sedang dipilih
   * mengunci hitungannya sendiri. */
  const hasilSelainProvinsi = useMemo(() => {
    const kata = cari.trim().toLowerCase()
    const himpunanJurusan = new Set(jurusan)
    return daftar.filter((f) => {
      if (kata) {
        const cocok =
          f.jabatan.toLowerCase().includes(kata) ||
          f.instansi.toLowerCase().includes(kata) ||
          f.unitPenempatan.toLowerCase().includes(kata)
        if (!cocok) return false
      }
      // Filter jurusan multi-pilih (v2.18): formasi cocok bila SALAH
      // SATU elemen array kualifikasinya ada di pilihan pengguna.
      if (
        himpunanJurusan.size > 0 &&
        !f.kualifikasi.some((k) => himpunanJurusan.has(k))
      )
        return false
      // Formasi tanpa data gaji resmi tidak bisa dipastikan memenuhi
      // ambang gaji, jadi disembunyikan saat filter gaji aktif.
      if (gajiMin > 0 && (f.gajiMin == null || f.gajiMin < gajiMin))
        return false
      if (instansi !== SEMUA && f.instansi !== instansi) return false
      if (jenis !== SEMUA && f.jenisInstansi !== jenis) return false
      return true
    })
  }, [cari, jurusan, gajiMin, instansi, jenis, daftar])

  /** Hitungan FORMASI (objek, bukan per alternatif kualifikasi)
   * per provinsi dari baris faceted di atas.
   * Baris yang provinsinya tidak ada di susunan petak (mis.
   * "Lainnya", belum terpetakan) dihitung terpisah sebagai catatan
   * kaki peta, tidak digambar sebagai petak. */
  const hitunganProvinsi = useMemo(() => {
    const perProvinsi = new Map<string, number>()
    let lainnya = 0
    for (const f of hasilSelainProvinsi) {
      if (PETAK_NAMA.has(f.provinsi)) {
        perProvinsi.set(f.provinsi, (perProvinsi.get(f.provinsi) ?? 0) + 1)
      } else {
        lainnya += 1
      }
    }
    return { perProvinsi, lainnya }
  }, [hasilSelainProvinsi])

  const hasil = useMemo(() => {
    const terfilter =
      provinsi === SEMUA
        ? hasilSelainProvinsi
        : hasilSelainProvinsi.filter((f) => f.provinsi === provinsi)
    if (urutan === 'bawaan') return terfilter
    const salinan = [...terfilter]
    if (urutan === 'kuota') {
      salinan.sort((a, b) => b.kuota - a.kuota)
    } else if (urutan === 'gaji') {
      salinan.sort((a, b) => (b.gajiMin ?? -1) - (a.gajiMin ?? -1))
    } else {
      // Rasio tertinggi dulu; formasi semua jurusan (rasio null)
      // ditaruh paling belakang.
      const rasioDari = (f: Formasi) => infoFormasi(f).rasio ?? -1
      salinan.sort((a, b) => rasioDari(b) - rasioDari(a))
    }
    return salinan
  }, [hasilSelainProvinsi, provinsi, urutan])

  function resetFilter() {
    setCari('')
    setProvinsi(SEMUA)
    setJurusan([])
    setCariJurusan('')
    setPanelJurusan(false)
    setGajiMin(0)
    setInstansi(SEMUA)
    setJenis(SEMUA)
    setUrutan('bawaan')
  }

  // Ganti filter apa pun kembali ke halaman 1, supaya tidak terjebak
  // di halaman yang sudah tidak ada setelah hasil menyusut.
  useEffect(() => {
    setHalaman(1)
  }, [cari, provinsi, jurusan, gajiMin, instansi, jenis, urutan])

  const totalHalaman = Math.max(
    1,
    Math.ceil(hasil.length / PER_HALAMAN),
  )
  const halamanAktif = Math.min(halaman, totalHalaman)
  const awal = hasil.length === 0 ? 0 : (halamanAktif - 1) * PER_HALAMAN + 1
  const akhir = Math.min(halamanAktif * PER_HALAMAN, hasil.length)
  const tampil = hasil.slice(
    (halamanAktif - 1) * PER_HALAMAN,
    halamanAktif * PER_HALAMAN,
  )

  function pindahHalaman(nomor: number) {
    setHalaman(nomor)
    document
      .getElementById('formasi-hasil')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  /** Klik petak peta (v2.16): terapkan filter wilayah provinsi itu
   * lalu kembali ke tampilan daftar supaya hasilnya bisa dibaca. */
  function pilihProvinsiDariPeta(nama: string) {
    setProvinsi(nama)
    setTampilan('daftar')
    document
      .getElementById('formasi-hasil')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  /** Hitungan positif terurut untuk ambang warna petak. */
  const positifPetak = useMemo(
    () =>
      [...hitunganProvinsi.perProvinsi.values()]
        .filter((n) => n > 0)
        .sort((a, b) => a - b),
    [hitunganProvinsi],
  )

  return (
    <div className="flex flex-col gap-5">
      {/* Tombol back (v2.9): kembali ke Beranda. */}
      <StickyBackButton to="/" />

      <header>
        <p className="kicker">cari formasi impianmu</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold">
          Formasi CPNS
        </h1>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink/60">
          CPNS 2026 dibuka November ini, total 154.052 formasi. Cari
          jabatan yang cocok dengan jurusanmu, lalu filter berdasarkan
          wilayah, gaji, dan instansi.
        </p>
      </header>

      {/* Tab halaman (v2.18): pencarian formasi atau dokumen resmi
          plus panduan membaca gaji dan aturan khusus. */}
      <div
        role="group"
        aria-label="Bagian halaman formasi"
        className="flex items-center gap-1 self-start rounded-xl border border-line bg-white p-1"
      >
        {(
          [
            { kunci: 'formasi', label: 'Cari Formasi' },
            { kunci: 'dokumen', label: 'Dokumen & Panduan' },
          ] as const
        ).map((t) => (
          <button
            key={t.kunci}
            type="button"
            aria-pressed={tab === t.kunci}
            onClick={() => setTab(t.kunci)}
            className={
              tab === t.kunci
                ? 'min-h-[48px] rounded-lg bg-primary-600 px-4 py-2 text-sm font-extrabold text-white'
                : 'min-h-[48px] rounded-lg px-4 py-2 text-sm font-extrabold text-ink/60 hover:text-primary-700'
            }
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'dokumen' ? (
        <BagianDokumen />
      ) : (
        <>
      {/* Sekilas info CPNS 2026: jadwal + daftar instansi dari surat
          BKN yang beredar. Catatan sumbernya ditulis jelas supaya
          tidak dikira jadwal final; kepastiannya di SSCASN. */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="green">Info CPNS 2026</Badge>
          <span className="font-display text-base font-extrabold">
            Sekilas jadwal seleksi
          </span>
        </div>
        <ul className="mt-3 grid gap-x-6 gap-y-1.5 text-sm font-medium text-ink/70 sm:grid-cols-2">
          {JADWAL_CPNS_2026.map((j) => (
            <li key={j.tahap} className="flex flex-wrap gap-x-2">
              <span className="font-bold text-ink">{j.tahap}</span>
              <span>{j.waktu}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm leading-relaxed font-medium text-ink/70">
          <span className="font-bold text-ink">
            24 instansi yang membuka formasi:
          </span>{' '}
          {INSTANSI_CPNS_2026.join(', ')}.
        </p>
        <p className="mt-2 text-xs leading-relaxed text-ink/50">
          Berdasarkan surat BKN No. 7758/B-KS.04.01/SD/K/2026 yang
          beredar (24 Nov 2026). Jadwal dan daftar ini bisa berubah;
          kepastian terakhir selalu di pengumuman resmi SSCASN dan
          instansi masing-masing.
        </p>
      </Card>

      {/* Banner beta + data contoh. Sengaja mencolok dan eksplisit:
          pengguna tidak boleh mengira data contoh ini formasi resmi. */}
      {isContoh && (
        <Card className="border-accent-200 bg-accent-50 p-5" role="note">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="amber">BETA</Badge>
            <Badge tone="amber">Data contoh</Badge>
            <span className="font-display text-base font-extrabold">
              Menu ini masih versi beta
            </span>
          </div>
          <p className="mt-2 text-sm leading-relaxed font-medium text-ink/70">
            Formasi di bawah ini adalah <strong>data contoh</strong> untuk
            melihat cara kerja menu, <strong>bukan formasi resmi 2026</strong>.
            Rincian formasi resmi belum diumumkan BKN; begitu diumumkan,
            datanya akan diganti dengan data resmi dan label ini hilang.
          </p>
          <p className="mt-2 flex items-start gap-1.5 text-sm leading-relaxed font-medium text-ink/70">
            <InfoIcon
              width={16}
              height={16}
              className="mt-0.5 shrink-0 text-accent-700"
            />
            <span>
              Satu-satunya portal resmi seleksi CPNS adalah{' '}
              <a
                href={SSCASN_URL}
                target="_blank"
                rel="noreferrer"
                className="font-extrabold text-primary-700 underline-offset-2 hover:underline"
              >
                sscasn.bkn.go.id
              </a>
              . Hati-hati situs palsu yang mirip (mis. sacasn, ssacsn,
              atau scasn) dan jangan pernah memasukkan NIK atau nomor KK
              di situs yang bukan SSCASN.
            </span>
          </p>
        </Card>
      )}

      {/* Bilah profil tersimpan (v2.18): hanya muncul bila ada
          profil dan filter sekarang berbeda darinya. Tidak pernah
          menerapkan sendiri. */}
      {profilTersimpan != null && profilBerbeda && (
        <div
          role="note"
          className="flex flex-wrap items-center gap-2 rounded-2xl border border-primary-200 bg-primary-50 p-3.5"
        >
          <span className="text-sm font-extrabold text-primary-900">
            Ada profil tersimpan
          </span>
          <span className="text-sm font-medium text-ink/70">
            Terapkan filter simpananmu biar tidak mengulang dari nol.
          </span>
          <span className="ml-auto flex flex-wrap gap-2">
            <button
              type="button"
              onClick={terapkanProfil}
              className="min-h-[48px] rounded-xl bg-primary-600 px-3 py-2 text-sm font-extrabold text-white"
            >
              Terapkan profil
            </button>
            <button
              type="button"
              onClick={hapusProfil}
              className="min-h-[48px] rounded-xl border border-line bg-white px-3 py-2 text-sm font-extrabold text-ink/70 hover:border-accent-300 hover:text-accent-700"
            >
              Hapus
            </button>
          </span>
        </div>
      )}

      {/* Filter */}
      <Card className="relative z-20 p-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="sm:col-span-2 lg:col-span-1">
            <LabelFilter htmlFor="formasi-cari">
              Cari jabatan atau instansi
            </LabelFilter>
            <input
              id="formasi-cari"
              type="search"
              value={cari}
              onChange={(e) => setCari(e.target.value)}
              placeholder="Mis. analis, dokter, Kemenkeu"
              className="w-full min-w-0 rounded-xl border border-line bg-white px-3 py-2 text-sm font-bold placeholder:font-medium placeholder:text-ink/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
            />
          </div>
          <div>
            <LabelFilter htmlFor="formasi-provinsi">Wilayah</LabelFilter>
            <select
              id="formasi-provinsi"
              value={provinsi}
              onChange={(e) => setProvinsi(e.target.value)}
              className={KELAS_SELECT}
            >
              <option value={SEMUA}>Semua provinsi</option>
              {daftarProvinsi.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          {/* Filter jurusan multi-pilih (v2.18): tombol membuka panel
              centang; formasi cocok bila salah satu kualifikasinya
              dicentang. Panel bisa dicari karena data resmi punya
              ribuan jurusan. */}
          <div className="relative" ref={wadahJurusanRef}>
            <LabelFilter htmlFor="formasi-kualifikasi">
              Jurusan / kualifikasi
            </LabelFilter>
            <button
              id="formasi-kualifikasi"
              type="button"
              aria-haspopup="true"
              aria-expanded={panelJurusan}
              onClick={() => setPanelJurusan((b) => !b)}
              className={`${KELAS_SELECT} flex items-center justify-between gap-2 text-left`}
            >
              <span className="truncate">
                {jurusan.length === 0
                  ? 'Semua kualifikasi'
                  : `${jurusan.length} jurusan dipilih`}
              </span>
              <span aria-hidden="true" className="shrink-0 text-ink/50">
                ▾
              </span>
            </button>
            {panelJurusan && (
              <div className="absolute inset-x-0 top-full z-30 mt-1 min-w-[260px] rounded-xl border border-line bg-white p-2 shadow-soft">
                <input
                  id="formasi-cari-jurusan"
                  type="search"
                  value={cariJurusan}
                  onChange={(e) => setCariJurusan(e.target.value)}
                  placeholder="Cari jurusan"
                  aria-label="Cari jurusan di daftar kualifikasi"
                  className="w-full min-w-0 rounded-lg border border-line bg-white px-3 py-2 text-sm font-bold placeholder:font-medium placeholder:text-ink/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
                />
                <div className="mt-1 max-h-56 overflow-y-auto">
                  {opsiJurusanTampil.map((k) => (
                    <label
                      key={k}
                      className="flex min-h-[48px] cursor-pointer items-center gap-2 rounded-lg px-2 text-sm font-semibold text-ink/80 hover:bg-primary-50"
                    >
                      <input
                        type="checkbox"
                        data-jurusan={k}
                        checked={jurusan.includes(k)}
                        onChange={() =>
                          setJurusan((prev) =>
                            prev.includes(k)
                              ? prev.filter((x) => x !== k)
                              : [...prev, k],
                          )
                        }
                        className="h-5 w-5 shrink-0 accent-[#0E5C43]"
                      />
                      <span>{k}</span>
                    </label>
                  ))}
                  {opsiJurusanTampil.length === 0 && (
                    <p className="px-2 py-3 text-sm font-medium text-ink/50">
                      Tidak ada jurusan yang cocok dengan pencarian itu.
                    </p>
                  )}
                </div>
                <div className="mt-1 flex gap-2 border-t border-line pt-2">
                  <button
                    type="button"
                    disabled={jurusan.length === 0}
                    onClick={() => setJurusan([])}
                    className="min-h-[48px] flex-1 rounded-xl border border-line px-3 py-2 text-sm font-extrabold text-ink/70 disabled:cursor-not-allowed disabled:text-ink/40"
                  >
                    Bersihkan pilihan
                  </button>
                  <button
                    type="button"
                    onClick={() => setPanelJurusan(false)}
                    className="min-h-[48px] flex-1 rounded-xl bg-primary-600 px-3 py-2 text-sm font-extrabold text-white"
                  >
                    Selesai
                  </button>
                </div>
              </div>
            )}
          </div>
          <div>
            <LabelFilter htmlFor="formasi-gaji">Gaji minimal</LabelFilter>
            <select
              id="formasi-gaji"
              value={gajiMin}
              onChange={(e) => setGajiMin(Number(e.target.value))}
              className={KELAS_SELECT}
            >
              {PILIHAN_GAJI.map((p) => (
                <option key={p.nilai} value={p.nilai}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <LabelFilter htmlFor="formasi-instansi">Instansi</LabelFilter>
            <select
              id="formasi-instansi"
              value={instansi}
              onChange={(e) => setInstansi(e.target.value)}
              className={KELAS_SELECT}
            >
              <option value={SEMUA}>Semua instansi</option>
              {daftarInstansi.map((nama) => (
                <option key={nama} value={nama}>
                  {nama}
                </option>
              ))}
            </select>
          </div>
          <div>
            <LabelFilter htmlFor="formasi-jenis">Jenis instansi</LabelFilter>
            <select
              id="formasi-jenis"
              value={jenis}
              onChange={(e) =>
                setJenis(e.target.value as JenisInstansi | typeof SEMUA)
              }
              className={KELAS_SELECT}
            >
              <option value={SEMUA}>Pusat dan daerah</option>
              <option value="pusat">Instansi pusat</option>
              <option value="daerah">Instansi daerah</option>
            </select>
          </div>
          <div>
            <LabelFilter htmlFor="formasi-urutan">Urutkan</LabelFilter>
            <select
              id="formasi-urutan"
              value={urutan}
              onChange={(e) =>
                setUrutan(
                  e.target.value as 'bawaan' | 'kuota' | 'rasio' | 'gaji',
                )
              }
              className={KELAS_SELECT}
            >
              <option value="bawaan">Urutan bawaan</option>
              <option value="kuota">Kuota terbanyak</option>
              <option value="rasio">Rasio kuota/prodi tertinggi</option>
              <option value="gaji">Gaji tertinggi</option>
            </select>
          </div>
        </div>
        {/* Simpan profil (v2.18): menyimpan seluruh keadaan filter
            saat ini ke localStorage perangkat ini. */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-dashed border-line pt-3">
          <button
            type="button"
            onClick={simpanProfil}
            className="min-h-[48px] rounded-xl bg-primary-600 px-4 py-2 text-sm font-extrabold text-white"
          >
            Simpan profil
          </button>
          <span className="text-xs leading-relaxed font-medium text-ink/50">
            Simpan filtermu saat ini di perangkat ini. Besok tinggal
            tekan Terapkan profil, tidak perlu mengulang dari nol.
          </span>
        </div>
      </Card>

      {/* Jumlah hasil + reset */}
      <div
        id="formasi-hasil"
        className="flex flex-wrap items-center justify-between gap-3 scroll-mt-24"
      >
        <p className="text-sm font-bold" aria-live="polite">
          {hasil.length === 0
            ? 'Menampilkan 0 formasi'
            : `Menampilkan ${awal}–${akhir} dari ${hasil.length} formasi`}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {/* Toggle tampilan hasil (v2.16): daftar kartu atau peta
              petak provinsi. Perilaku daftar tidak berubah. */}
          <div
            role="group"
            aria-label="Tampilan hasil"
            className="flex items-center gap-1 rounded-xl border border-line bg-white p-1"
          >
            {(
              [
                { kunci: 'daftar', label: 'Daftar' },
                { kunci: 'peta', label: 'Peta' },
              ] as const
            ).map((t) => (
              <button
                key={t.kunci}
                type="button"
                aria-pressed={tampilan === t.kunci}
                onClick={() => setTampilan(t.kunci)}
                className={
                  tampilan === t.kunci
                    ? 'rounded-lg bg-primary-600 px-3 py-1.5 text-sm font-extrabold text-white'
                    : 'rounded-lg px-3 py-1.5 text-sm font-extrabold text-ink/60 hover:text-primary-700'
                }
              >
                {t.label}
              </button>
            ))}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={resetFilter}
            disabled={!filterAktif && urutan === 'bawaan'}
          >
            Reset filter
          </Button>
        </div>
      </div>

      {/* Penjelasan rasio: angka pembanding kasar, bukan jaminan. */}
      <p className="-mt-2 text-xs leading-relaxed text-ink/50">
        Rasio kuota/prodi = kuota formasi dibagi jumlah prodi yang
        diterima formasi itu. Makin besar angkanya, makin longgar
        persaingan per prodinya. Ini perkiraan kasar untuk membandingkan
        formasi, bukan jaminan lolos, karena jumlah peminat tiap prodi
        tidak sama.
      </p>

      {/* Peta petak provinsi (v2.16): hitungan faceted dari filter
          aktif selain wilayah. Klik petak memfilter daftar. */}
      {tampilan === 'peta' ? (
        <Card className="p-4 sm:p-5">
          <p className="text-sm leading-relaxed font-medium text-ink/70">
            Setiap petak adalah satu provinsi; angkanya jumlah formasi
            yang cocok dengan filtermu saat ini (kecuali filter
            wilayah). Klik petak untuk melihat daftar formasi di
            provinsi itu.
          </p>
          <div className="mt-4 overflow-x-auto pb-1">
            <div
              className="grid min-w-[660px] gap-1.5"
              style={{
                gridTemplateColumns: 'repeat(11, minmax(0, 1fr))',
              }}
              aria-label="Peta formasi per provinsi"
            >
              {PETAK_PROVINSI.map((p) => {
                const jumlah = hitunganProvinsi.perProvinsi.get(p.nama) ?? 0
                const tingkat = tingkatPetak(jumlah, positifPetak)
                return (
                  <button
                    key={p.nama}
                    type="button"
                    onClick={() => pilihProvinsiDariPeta(p.nama)}
                    aria-pressed={provinsi === p.nama}
                    aria-label={`${p.nama}: ${jumlah} formasi. Klik untuk memfilter provinsi ini.`}
                    title={`${p.nama}: ${jumlah} formasi`}
                    style={{
                      gridColumnStart: p.kolom,
                      gridRowStart: p.baris,
                    }}
                    className={`flex min-h-[52px] flex-col items-center justify-center rounded-xl border px-1 py-1.5 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 ${KELAS_TINGKAT_PETAK[tingkat]} ${
                      provinsi === p.nama
                        ? 'ring-2 ring-primary-600 ring-offset-2 ring-offset-paper'
                        : ''
                    }`}
                  >
                    <span className="text-[11px] leading-tight font-extrabold">
                      {p.singkat}
                    </span>
                    <span className="text-sm leading-tight font-extrabold">
                      {jumlah.toLocaleString('id-ID')}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-bold text-ink/60">
            <span>Legenda:</span>
            {[3, 2, 1, 0].map((t) => (
              <span key={t} className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={`h-3.5 w-3.5 rounded border ${KELAS_TINGKAT_PETAK[t]}`}
                />
                {LABEL_TINGKAT_PETAK[t]}
              </span>
            ))}
          </div>
          {hitunganProvinsi.lainnya > 0 && (
            <p className="mt-3 text-xs leading-relaxed text-ink/50">
              {hitunganProvinsi.lainnya.toLocaleString('id-ID')} formasi
              belum terpetakan provinsinya, jadi belum tampil sebagai
              petak di peta ini.
            </p>
          )}
        </Card>
      ) : hasil.length === 0 ? (
        <Card className="p-6 text-center">
          <Mascot mood="semangat" size={72} className="mx-auto" />
          <p className="mt-2 font-display text-lg font-extrabold">
            Nggak ada formasi yang cocok
          </p>
          <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-ink/60">
            Coba longgarkan filternya, mis. ganti wilayah atau hapus kata
            pencarian, lalu lihat lagi.
          </p>
          <Button variant="outline" className="mt-4" onClick={resetFilter}>
            Reset filter
          </Button>
        </Card>
      ) : (
        <>
          <div
            aria-label="Daftar formasi"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
          >
            {tampil.map((f) => (
              <KartuFormasi
                key={f.id}
                formasi={f}
                infoGrup={infoFormasi(f)}
                terpilihBanding={pilihanBanding.includes(f.id)}
                bandingPenuh={pilihanBanding.length >= MAKS_BANDING}
                onToggleBanding={toggleBanding}
              />
            ))}
          </div>

          {/* Pagination: prev/next + nomor halaman, muncul bila hasil
              lebih dari satu halaman. */}
          {totalHalaman > 1 && (
            <nav
              aria-label="Halaman formasi"
              className="flex flex-wrap items-center justify-center gap-2"
            >
              {/* Ikon saja (v2.6): chevron tanpa teks, aria-label
                  menjelaskan tujuannya. Tetap disabled di halaman
                  pertama. */}
              <Button
                variant="outline"
                size="sm"
                disabled={halamanAktif === 1}
                onClick={() => pindahHalaman(halamanAktif - 1)}
                aria-label="Halaman sebelumnya"
                className="px-2.5 text-base leading-none"
              >
                <span aria-hidden="true">‹</span>
              </Button>
              {nomorHalamanTampil(halamanAktif, totalHalaman).map(
                (nomor, i) =>
                  nomor === '…' ? (
                    <span
                      key={`elip-${i}`}
                      aria-hidden="true"
                      className="px-1 text-sm font-extrabold text-ink/40"
                    >
                      …
                    </span>
                  ) : (
                    <button
                      key={nomor}
                      type="button"
                      onClick={() => pindahHalaman(nomor)}
                      aria-current={
                        nomor === halamanAktif ? 'page' : undefined
                      }
                      aria-label={`Halaman ${nomor}`}
                      className={
                        nomor === halamanAktif
                          ? 'rounded-xl border border-primary-600 bg-primary-600 px-3 py-1.5 text-sm font-extrabold text-white'
                          : 'rounded-xl border border-line bg-white px-3 py-1.5 text-sm font-extrabold text-ink hover:border-primary-300 hover:text-primary-700'
                      }
                    >
                      {nomor}
                    </button>
                  ),
              )}
              <Button
                variant="outline"
                size="sm"
                disabled={halamanAktif === totalHalaman}
                onClick={() => pindahHalaman(halamanAktif + 1)}
                aria-label="Halaman berikutnya"
                className="px-2.5 text-base leading-none"
              >
                <span aria-hidden="true">›</span>
              </Button>
            </nav>
          )}
        </>
      )}

      {/* Bilah perbandingan (v2.18): muncul selama ada formasi yang
          dipilih untuk dibandingkan. */}
      {formasiBanding.length > 0 && (
        <div className="sticky bottom-4 z-30 flex flex-wrap items-center gap-2 rounded-2xl border border-primary-200 bg-white p-3.5 shadow-soft">
          <span className="text-sm font-extrabold" aria-live="polite">
            {formasiBanding.length} dari {MAKS_BANDING} formasi dipilih
            untuk dibandingkan
          </span>
          <span className="ml-auto flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTampilBanding(true)}
              className="min-h-[48px] rounded-xl bg-primary-600 px-4 py-2 text-sm font-extrabold text-white"
            >
              Lihat perbandingan
            </button>
            <button
              type="button"
              onClick={() => setPilihanBanding([])}
              className="min-h-[48px] rounded-xl border border-line px-3 py-2 text-sm font-extrabold text-ink/70 hover:border-accent-300 hover:text-accent-700"
            >
              Bersihkan
            </button>
          </span>
        </div>
      )}

      {tampilBanding && formasiBanding.length > 0 && (
        <ModalBandingkan
          pilihan={formasiBanding}
          onHapus={(id) =>
            setPilihanBanding((prev) => prev.filter((x) => x !== id))
          }
          onBersihkan={() => {
            setPilihanBanding([])
            setTampilBanding(false)
          }}
          onTutup={() => setTampilBanding(false)}
        />
      )}
        </>
      )}
    </div>
  )
}
