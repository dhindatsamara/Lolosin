import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type SVGProps,
} from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Mascot } from '../components/Mascot'
import { StickyBackButton } from '../components/belajar/StickyBackButton'
import {
  BookIcon,
  BriefcaseIcon,
  ChevronRightIcon,
  InfoIcon,
  UsersIcon,
} from '../components/icons'
import {
  FORMASI_CONTOH,
  SSCASN_URL,
  formatGajiLengkap,
  formatGajiSingkat,
  muatFormasi,
  type Formasi,
} from '../data/formasi'
import { JALUR_PROVINSI, PETA_VIEW_BOX } from '../data/peta-provinsi'
import {
  META_PELAMAR,
  PELAMAR_TERURUT_LONGGAR,
  TONE_TINGKAT,
  formatAngka,
  formatRasioDua,
  pelamarInstansi,
  type PelamarInstansi,
} from '../data/pelamar'

const SEMUA = 'semua'

/** Formasi per halaman: 20 (v2.26), kelipatan 4 supaya grid
 * 4 kolom selalu penuh barisnya, tidak ada baris sisa 2. */
const PER_HALAMAN = 20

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

/** Data jadwal seleksi + daftar instansi CPNS 2026 pindah ke
 * data/info-cpns.ts (v2.26 revisi 1): halaman Formasi tidak
 * lagi menampilkannya; halaman Info CPNS (v2.27) yang
 * mengimpornya dari sana. */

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
/* Jenis formasi (v2.26): nilai mentah dari data resmi (enumerasi    */
/* chunk data riil 1 Des 2026, 20.200 baris: "UMUM" 19.141,           */
/* "PUTRA/PUTRI PAPUA" 587, "PENYANDANG DISABILITAS" 357,             */
/* "LULUSAN TERBAIK" 115). Nilai dinormalkan ke kunci kelompok        */
/* supaya varian ejaan (mis. dengan atau tanpa garis miring)          */
/* tersaring sebagai satu pilihan, lalu diberi label ramah.           */
/* ------------------------------------------------------------------ */

/** Kunci kelompok jenis formasi dari nilai mentah data. Baris
 * tanpa jenis formasi (data contoh) dianggap kelompok umum. */
function kunciJenisFormasi(mentah?: string | null): string {
  const bersih = (mentah ?? '').trim().toUpperCase().replace(/\s+/g, ' ')
  if (bersih === '' || bersih === 'UMUM') return 'UMUM'
  if (bersih === 'LULUSAN TERBAIK') return 'LULUSAN TERBAIK'
  if (bersih === 'DISABILITAS' || bersih === 'PENYANDANG DISABILITAS')
    return 'DISABILITAS'
  if (
    bersih === 'PAPUA' ||
    bersih === 'PUTRA/PUTRI PAPUA' ||
    bersih === 'PUTRA PUTRI PAPUA' ||
    bersih.startsWith('PUTRA/PUTRI PAPUA')
  )
    return 'PAPUA'
  return bersih
}

/** Label ramah per kunci kelompok jenis formasi. Kunci di luar
 * peta diberi label Title Case dari nilai mentahnya. */
function labelJenisFormasi(mentah?: string | null): string {
  const kunci = kunciJenisFormasi(mentah)
  switch (kunci) {
    case 'UMUM':
      return 'Umum'
    case 'LULUSAN TERBAIK':
      return 'Cum laude (Lulusan Terbaik)'
    case 'DISABILITAS':
      return 'Disabilitas'
    case 'PAPUA':
      return 'Putra/Putri Papua'
    default:
      return kunci
        .toLowerCase()
        .replace(/\b\w/g, (c) => c.toUpperCase())
  }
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
  /** Multi-pilih wilayah (v2.26 perluasan): daftar provinsi. */
  provinsi: string[]
  /** Multi-pilih jenis instansi: 'pusat' dan/atau 'daerah'. */
  jenis: string[]
  /** Multi-pilih jenis formasi: kunci kelompok dari
   * kunciJenisFormasi. */
  jenisFormasi: string[]
  urutan: string
  gajiMin: number
}

/** Normalisasi satu field profil jadi daftar string. Profil lama
 * (v2.18 dan v2.26 awal) menyimpan provinsi/jenis/jenisFormasi
 * sebagai string tunggal atau penanda SEMUA; bentuk lama itu tetap
 * dibaca supaya profil simpanan pengguna tidak hilang. */
function profilJadiDaftar(nilai: unknown): string[] {
  if (Array.isArray(nilai))
    return nilai.filter((x): x is string => typeof x === 'string')
  if (typeof nilai === 'string' && nilai !== '' && nilai !== SEMUA)
    return [nilai]
  return []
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
      provinsi: profilJadiDaftar(data.provinsi),
      jenis: profilJadiDaftar(data.jenis),
      jenisFormasi: profilJadiDaftar(data.jenisFormasi),
      urutan: typeof data.urutan === 'string' ? data.urutan : 'bawaan',
      gajiMin: typeof data.gajiMin === 'number' ? data.gajiMin : 0,
    }
  } catch {
    return null
  }
}

/** Nama provinsi yang punya bentuk di peta SVG (v2.39, menggantikan
 * susunan petak v2.16): nama persis seperti yang dipakai data
 * aplikasi, dari berkas data jalur peta (src/data/peta-provinsi.ts).
 * Baris berprovinsi di luar daftar ini (mis. "Lainnya") tidak
 * digambar di peta. */
const PETA_NAMA = new Set(JALUR_PROVINSI.map((p) => p.nama))

/** Tingkat warna peta: 0 = belum ada, 1 = ada, 2 = banyak,
 * 3 = paling banyak. Ambangnya kuantil (tersier) dari hitungan
 * provinsi yang sedang tampil, jadi selalu mengikuti data dan
 * filter aktif, bukan angka mati. (Logika sama seperti peta petak
 * v2.16, dipertahankan apa adanya di v2.39.) */
function tingkatPeta(jumlah: number, positif: number[]): 0 | 1 | 2 | 3 {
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

/** Warna isi bentuk provinsi per tingkat: skala hijau Lolosin di
 * atas krem, sama seperti warna peta petak sebelumnya (tingkat 0
 * krem #EFECE4, lalu primary-100, primary-300, primary-600). */
const WARNA_TINGKAT_PETA = [
  '#EFECE4',
  '#D8EBE2',
  '#84BCA6',
  '#0E5C43',
] as const

/** Label legenda per tingkat, dari paling ramai ke kosong. */
const LABEL_TINGKAT_PETA = ['Belum ada', 'Ada', 'Banyak', 'Paling banyak'] as const

/** Warna teks label nama provinsi di peta (v2.40), mengikuti
 * teks peta petak v2.16: tingkat 0 tinta di atas krem (dipakai
 * dengan opacity 0,4 seperti text-ink/40 di petak), tingkat 1
 * primary-900, tingkat 2 primary-950, tingkat 3 putih di atas
 * hijau gelap. */
const WARNA_TEKS_LABEL_PETA = [
  '#1B1E1C',
  '#072E22',
  '#041F17',
  '#FFFFFF',
] as const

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
  onBukaDetail,
  pelamar,
}: {
  formasi: Formasi
  infoGrup?: InfoGrupFormasi
  terpilihBanding: boolean
  /** true bila sudah 4 formasi terpilih dan kartu ini belum terpilih. */
  bandingPenuh: boolean
  onToggleBanding: (f: Formasi) => void
  /** v2.26: detail lengkap formasi dibuka sebagai modal pop-up. */
  onBukaDetail: (f: Formasi) => void
  /** Persaingan instansi pemilik formasi ini (v2.69): angka per
   * instansi dari rilis BKN, bukan per jabatan. Diisi pemanggil
   * hanya saat data resmi termuat; null menyembunyikan strip. */
  pelamar: PelamarInstansi | null
}) {
  const kunciJalur = kunciJenisFormasi(formasi.jenisFormasi)
  return (
    <article
      onClick={() => onBukaDetail(formasi)}
      className="flex h-full cursor-pointer flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-soft transition hover:border-primary-300"
    >
      {/* Strip aksen atas seperti kartu materi: hijau untuk instansi
          pusat, amber untuk instansi daerah. */}
      <span
        aria-hidden="true"
        className={
          formasi.jenisInstansi === 'pusat'
            ? 'h-1.5 bg-primary-600'
            : 'h-1.5 bg-accent-500'
        }
      />
      <div className="flex flex-1 flex-col p-3.5">
        <span className="flex flex-wrap items-center gap-1.5">
          <Badge tone={formasi.jenisInstansi === 'pusat' ? 'green' : 'amber'}>
            {formasi.jenisInstansi === 'pusat'
              ? 'Instansi pusat'
              : 'Instansi daerah'}
          </Badge>
          <Badge tone="neutral">{formasi.provinsi}</Badge>
          {kunciJalur !== 'UMUM' && (
            <Badge tone="amber">
              Khusus: {labelJenisFormasi(formasi.jenisFormasi)}
            </Badge>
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
              Kuota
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
          </span>
        </span>
        {pelamar && (
          <span className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-dashed border-line pt-2.5 text-xs">
            <span className="font-semibold text-ink/50">
              Persaingan instansi ini
            </span>
            <span className="font-bold">
              {formatRasioDua(pelamar.rasioPelamar)} pelamar per kursi
            </span>
            <Badge tone={TONE_TINGKAT[pelamar.tingkat]}>
              {pelamar.tingkat}
            </Badge>
          </span>
        )}
        <span className="mt-auto flex flex-wrap gap-2 border-t border-dashed border-line pt-2.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onBukaDetail(formasi)
            }}
            aria-label={`Lihat detail ${formasi.jabatan} di ${formasi.instansi}`}
            className="min-h-[48px] flex-1 rounded-xl bg-primary-600 px-3 py-2 text-xs font-extrabold text-white"
          >
            Lihat detail
          </button>
          <button
            type="button"
            aria-pressed={terpilihBanding}
            disabled={!terpilihBanding && bandingPenuh}
            onClick={(e) => {
              e.stopPropagation()
              onToggleBanding(formasi)
            }}
            className={
              terpilihBanding
                ? 'min-h-[48px] flex-1 rounded-xl bg-primary-800 px-3 py-2 text-xs font-extrabold text-white'
                : 'min-h-[48px] flex-1 rounded-xl border border-primary-600 px-3 py-2 text-xs font-extrabold text-primary-700 disabled:cursor-not-allowed disabled:border-line disabled:text-ink/40'
            }
          >
            {terpilihBanding
              ? 'Masuk perbandingan'
              : bandingPenuh
                ? 'Bandingkan (penuh)'
                : '+ Bandingkan'}
          </button>
        </span>
      </div>
    </article>
  )
}

/* ------------------------------------------------------------------ */
/* Detail formasi (v2.26): pop-up modal berisi seluruh rincian satu   */
/* formasi, mengikuti pola modal perbandingan: backdrop menutup,      */
/* tombol tutup >=48px, isi bisa di-scroll. Kualifikasi lengkap,      */
/* lokasi lengkap, rasio + penjelasannya, dan panel prospek karir     */
/* (pindahan dari lipatan kartu v2.18) tinggal di sini, supaya daftar */
/* hasil bersih dan tidak penuh.                                      */
/* ------------------------------------------------------------------ */

/** Ikon garis kecil pola aplikasi (24 viewBox, stroke 2) untuk
 * kepala sub-bagian modal detail: pin lokasi, uang, dan grafik. */
function IkonPin(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  )
}

function IkonUang(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <rect width="20" height="12" x="2" y="6" rx="2" />
      <circle cx="12" cy="12" r="2" />
      <path d="M6 12h.01M18 12h.01" />
    </svg>
  )
}

function IkonGrafik(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M3 3v18h18" />
      <path d="M18 17V9" />
      <path d="M13 17V5" />
      <path d="M8 17v-3" />
    </svg>
  )
}

/** Kepala sub-bagian modal detail (revisi 1): ikon kecil dalam
 * cakram beraksen warna berbeda per bagian + label tebal, mengikuti
 * bahasa kartu aplikasi. */
function KepalaBagianModal({
  ikon,
  kelasIkon,
  judul,
}: {
  ikon: ReactNode
  kelasIkon: string
  judul: string
}) {
  return (
    <h3 className="flex items-center gap-2 text-sm font-extrabold">
      <span
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${kelasIkon}`}
      >
        {ikon}
      </span>
      {judul}
    </h3>
  )
}

function ModalDetailFormasi({
  formasi,
  terpilihBanding,
  bandingPenuh,
  onToggleBanding,
  onTutup,
  pelamar: pelamarModal,
}: {
  formasi: Formasi
  terpilihBanding: boolean
  bandingPenuh: boolean
  onToggleBanding: (f: Formasi) => void
  onTutup: () => void
  /** Sama seperti prop pelamar KartuFormasi (v2.69). */
  pelamar: PelamarInstansi | null
}) {
  const info = infoFormasi(formasi)
  const karir = infoKarir(formasi)
  const kunciJalur = kunciJenisFormasi(formasi.jenisFormasi)
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Detail formasi ${formasi.jabatan}`}
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 p-0 sm:items-center sm:p-4"
      onClick={onTutup}
    >
      <div
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white shadow-soft sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <span
          aria-hidden="true"
          className={
            formasi.jenisInstansi === 'pusat'
              ? 'block h-1.5 bg-primary-600'
              : 'block h-1.5 bg-accent-500'
          }
        />
        <div className="flex flex-col gap-5 p-4 sm:p-6">
          {/* Kepala modal (revisi 1): Osi kecil mendampingi judul
              jabatan yang besar, instansi tepat di bawahnya. */}
          <div className="flex items-start gap-3">
            <Mascot mood="semangat" size={44} className="mt-1 shrink-0" />
            <div className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-1.5">
                <Badge
                  tone={formasi.jenisInstansi === 'pusat' ? 'green' : 'amber'}
                >
                  {formasi.jenisInstansi === 'pusat'
                    ? 'Instansi pusat'
                    : 'Instansi daerah'}
                </Badge>
                <Badge tone="neutral">{formasi.provinsi}</Badge>
                {kunciJalur !== 'UMUM' && (
                  <Badge tone="amber">
                    Khusus: {labelJenisFormasi(formasi.jenisFormasi)}
                  </Badge>
                )}
              </span>
              <h2 className="mt-2 font-display text-2xl leading-tight font-extrabold">
                {formasi.jabatan}
              </h2>
              <p className="mt-1 text-sm font-semibold text-ink/70">
                {formasi.instansi}
              </p>
            </div>
            <button
              type="button"
              onClick={onTutup}
              aria-label="Tutup detail formasi"
              className="min-h-[48px] shrink-0 rounded-xl border border-line px-3 py-2 text-sm font-extrabold text-ink/70 hover:border-primary-300 hover:text-primary-700"
            >
              Tutup
            </button>
          </div>

          {/* Sorotan angka: kuota dan rasio sebagai chip besar yang
              gampang dipindai, jenis formasi ikut di chip kuota. */}
          <section>
            <KepalaBagianModal
              ikon={<UsersIcon width={15} height={15} />}
              kelasIkon="bg-primary-100 text-primary-700"
              judul="Kuota dan jenis formasi"
            />
            <div className="mt-2.5 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-primary-100 bg-primary-50 p-3.5">
                <span className="block text-[11px] font-extrabold tracking-wide text-primary-700 uppercase">
                  Kuota
                </span>
                <span className="mt-1 block font-display text-2xl leading-none font-extrabold text-primary-900">
                  {formasi.kuota.toLocaleString('id-ID')} formasi
                </span>
                <span className="mt-1.5 block text-xs font-semibold text-ink/60">
                  Jenis formasi: {labelJenisFormasi(formasi.jenisFormasi)}
                </span>
              </div>
              <div className="rounded-xl border border-accent-200 bg-accent-50 p-3.5">
                <span className="block text-[11px] font-extrabold tracking-wide text-accent-700 uppercase">
                  Rasio kuota/prodi
                </span>
                <span className="mt-1 block font-display text-2xl leading-none font-extrabold">
                  {info.semuaJurusan
                    ? 'Semua jurusan'
                    : `${formatRasio(info.rasio ?? 0)} per prodi`}
                </span>
                <span className="mt-1.5 block text-xs font-semibold text-ink/60">
                  {info.semuaJurusan
                    ? 'Terbuka untuk semua jurusan'
                    : `dari ${info.jumlahProdi} prodi yang diterima`}
                </span>
              </div>
            </div>
          </section>

          {/* Persaingan instansi pemilik formasi ini (v2.69): angka
              per instansi dari rilis BKN, bukan per jabatan. */}
          {pelamarModal && (
            <section>
              <KepalaBagianModal
                ikon={<UsersIcon width={15} height={15} />}
                kelasIkon="bg-tkp-soft text-tkp"
                judul="Persaingan instansi ini"
              />
              <div className="mt-2.5 rounded-xl border border-line bg-paper p-4">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-lg leading-snug font-extrabold">
                    {formatRasioDua(pelamarModal.rasioPelamar)} pelamar
                    per kursi
                  </span>
                  <Badge tone={TONE_TINGKAT[pelamarModal.tingkat]}>
                    {pelamarModal.tingkat}
                  </Badge>
                </span>
                <span className="mt-1.5 block text-xs leading-relaxed font-semibold text-ink/60">
                  {formatAngka(pelamarModal.pelamar)} pelamar dan{' '}
                  {formatAngka(pelamarModal.submit)} yang sudah submit
                  untuk {formatAngka(pelamarModal.kursi)} kursi di
                  seluruh {formasi.instansi}. Ini angka per instansi
                  dari rilis BKN per {META_PELAMAR.rilisLabel}, bukan
                  per jabatan, dan masih berubah sampai pendaftaran
                  ditutup 21 Desember 2026.
                </span>
              </div>
            </section>
          )}

          {/* Gaji sebagai panel sorotan hijau muda. */}
          <section>
            <KepalaBagianModal
              ikon={<IkonUang width={15} height={15} />}
              kelasIkon="bg-primary-100 text-primary-700"
              judul="Gaji resmi"
            />
            <div className="mt-2.5 rounded-xl bg-primary-50 p-4">
              <span className="block font-display text-lg leading-snug font-extrabold text-primary-900">
                {formasi.gajiMin != null && formasi.gajiMax != null
                  ? `${formatGajiLengkap(formasi.gajiMin)} - ${formatGajiLengkap(formasi.gajiMax)} per bulan`
                  : teksGaji(formasi)}
              </span>
              <span className="mt-1 block text-xs font-semibold text-ink/60">
                Rentang penghasilan resmi dari SSCASN.
              </span>
            </div>
          </section>

          <section>
            <KepalaBagianModal
              ikon={<IkonPin width={15} height={15} />}
              kelasIkon="bg-twk-soft text-twk"
              judul="Lokasi penempatan"
            />
            <dl className="mt-2.5 grid gap-2.5 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold text-ink/50">
                  Unit penempatan
                </dt>
                <dd className="font-bold">{formasi.unitPenempatan}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-ink/50">
                  Lokasi lengkap
                </dt>
                <dd className="font-bold">
                  {formasi.kotaKab}, {formasi.provinsi}
                </dd>
              </div>
            </dl>
          </section>

          <section>
            <KepalaBagianModal
              ikon={<BookIcon width={15} height={15} />}
              kelasIkon="bg-tiu-soft text-tiu"
              judul={`Kualifikasi yang diterima (${formasi.kualifikasi.length})`}
            />
            <ul className="mt-2.5 flex flex-wrap gap-1.5">
              {formasi.kualifikasi.map((k) => (
                <li key={k}>
                  <Badge tone="green" className="px-3 py-1 text-[13px]">
                    {k}
                  </Badge>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <KepalaBagianModal
              ikon={<IkonGrafik width={15} height={15} />}
              kelasIkon="bg-accent-100 text-accent-700"
              judul="Rasio kuota/prodi"
            />
            <p className="mt-2 text-sm leading-relaxed text-ink/60">
              Rasio kuota/prodi = kuota formasi dibagi jumlah prodi yang
              diterima formasi itu
              {info.semuaJurusan
                ? '. Formasi ini terbuka untuk semua jurusan, jadi rasionya tidak dihitung per prodi.'
                : `, di sini dari ${info.jumlahProdi} prodi yang diterima.`}{' '}
              Ini perkiraan kasar untuk membandingkan formasi, bukan
              jaminan lolos, karena jumlah peminat tiap prodi tidak sama.
            </p>
          </section>

          {/* Prospek karir (v2.18, pindah ke modal di v2.26). */}
          <section className="rounded-xl bg-primary-50 p-4 text-sm leading-relaxed font-medium text-ink/80">
            <KepalaBagianModal
              ikon={<BriefcaseIcon width={15} height={15} />}
              kelasIkon="bg-tkp-soft text-tkp"
              judul="Prospek karir"
            />
            <p className="mt-2">
              <span className="font-extrabold text-ink">
                Golongan awal:{' '}
              </span>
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
          </section>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={terpilihBanding}
              disabled={!terpilihBanding && bandingPenuh}
              onClick={() => onToggleBanding(formasi)}
              className={
                terpilihBanding
                  ? 'min-h-[48px] flex-1 rounded-xl bg-primary-800 px-3 py-2 text-sm font-extrabold text-white'
                  : 'min-h-[48px] flex-1 rounded-xl border border-primary-600 px-3 py-2 text-sm font-extrabold text-primary-700 disabled:cursor-not-allowed disabled:border-line disabled:text-ink/40'
              }
            >
              {terpilihBanding
                ? 'Masuk perbandingan'
                : bandingPenuh
                  ? 'Bandingkan (penuh)'
                  : '+ Bandingkan formasi ini'}
            </button>
            <a
              href={SSCASN_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1 rounded-xl border border-line px-3 py-2 text-sm font-extrabold text-primary-700 hover:border-primary-300"
            >
              Pengumuman resmi &amp; batas waktu di SSCASN
              <ChevronRightIcon width={14} height={14} />
            </a>
          </div>
        </div>
      </div>
    </div>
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
  {
    label: 'Jenis formasi',
    nilai: (f) => labelJenisFormasi(f.jenisFormasi),
  },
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
/* Panel multi-pilih bersama (v2.26 perluasan): satu pola kontrol     */
/* untuk semua kolom filter yang bisa memilih banyak nilai: tombol    */
/* pemicu menampilkan ringkasan pilihan, panel berisi kotak cari +    */
/* daftar centang + tombol Bersihkan/Selesai, menutup saat klik di    */
/* luar. Dipakai wilayah, jurusan, jenis instansi, dan jenis formasi. */
/* ------------------------------------------------------------------ */

interface OpsiMulti {
  nilai: string
  label: string
}

function PanelMultiPilih({
  id,
  opsi,
  terpilih,
  onUbah,
  teksSemua,
  satuan,
  placeholderCari,
}: {
  id: string
  opsi: OpsiMulti[]
  terpilih: string[]
  onUbah: (next: string[]) => void
  /** Teks tombol saat belum ada pilihan, mis. "Semua provinsi". */
  teksSemua: string
  /** Kata satuan untuk ringkasan banyak, mis. "provinsi". */
  satuan: string
  placeholderCari: string
}) {
  const [buka, setBuka] = useState(false)
  const [kata, setKata] = useState('')
  const wadahRef = useRef<HTMLDivElement>(null)

  /** Menutup panel sekaligus membersihkan kata cari, supaya panel
   * selalu dibuka dalam keadaan bersih dan tidak ada opsi yang
   * tersembunyi sisa pencarian sebelumnya. */
  function tutupPanel() {
    setBuka(false)
    setKata('')
  }

  // Panel tertutup bila pengguna mengklik di luar panel.
  useEffect(() => {
    if (!buka) return
    function onKlikDokumen(e: MouseEvent) {
      if (
        wadahRef.current &&
        !wadahRef.current.contains(e.target as Node)
      ) {
        tutupPanel()
      }
    }
    document.addEventListener('mousedown', onKlikDokumen)
    return () => document.removeEventListener('mousedown', onKlikDokumen)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buka])

  const bersih = kata.trim().toLowerCase()
  const tampil = bersih
    ? opsi.filter((o) => o.label.toLowerCase().includes(bersih))
    : opsi
  const ringkasan =
    terpilih.length === 0
      ? teksSemua
      : terpilih.length === 1
        ? (opsi.find((o) => o.nilai === terpilih[0])?.label ?? terpilih[0])
        : `${terpilih.length} ${satuan} dipilih`

  function toggle(nilai: string) {
    onUbah(
      terpilih.includes(nilai)
        ? terpilih.filter((x) => x !== nilai)
        : [...terpilih, nilai],
    )
  }

  return (
    <div className="relative" ref={wadahRef}>
      <button
        id={id}
        type="button"
        aria-haspopup="true"
        aria-expanded={buka}
        onClick={() => setBuka((b) => !b)}
        className={`${KELAS_SELECT} flex min-h-[48px] items-center justify-between gap-2 text-left`}
      >
        <span className="truncate">{ringkasan}</span>
        <span aria-hidden="true" className="shrink-0 text-ink/50">
          ▾
        </span>
      </button>
      {buka && (
        <div className="absolute inset-x-0 top-full z-30 mt-1 min-w-[260px] rounded-xl border border-line bg-white p-2 shadow-soft">
          <input
            id={`${id}-cari`}
            type="search"
            value={kata}
            onChange={(e) => setKata(e.target.value)}
            placeholder={placeholderCari}
            aria-label={placeholderCari}
            className="w-full min-w-0 rounded-lg border border-line bg-white px-3 py-2 text-sm font-bold placeholder:font-medium placeholder:text-ink/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
          />
          <div className="mt-1 max-h-56 overflow-y-auto">
            {tampil.map((o) => (
              <label
                key={o.nilai}
                className="flex min-h-[48px] cursor-pointer items-center gap-2 rounded-lg px-2 text-sm font-semibold text-ink/80 hover:bg-primary-50"
              >
                <input
                  type="checkbox"
                  data-opsi={o.nilai}
                  checked={terpilih.includes(o.nilai)}
                  onChange={() => toggle(o.nilai)}
                  className="h-5 w-5 shrink-0 accent-[#0E5C43]"
                />
                <span>{o.label}</span>
              </label>
            ))}
            {tampil.length === 0 && (
              <p className="px-2 py-3 text-sm font-medium text-ink/50">
                Tidak ada pilihan yang cocok dengan pencarian itu.
              </p>
            )}
          </div>
          <div className="mt-1 flex gap-2 border-t border-line pt-2">
            <button
              type="button"
              disabled={terpilih.length === 0}
              onClick={() => onUbah([])}
              className="min-h-[48px] flex-1 rounded-xl border border-line px-3 py-2 text-sm font-extrabold text-ink/70 disabled:cursor-not-allowed disabled:text-ink/40"
            >
              Bersihkan pilihan
            </button>
            <button
              type="button"
              onClick={tutupPanel}
              className="min-h-[48px] flex-1 rounded-xl bg-primary-600 px-3 py-2 text-sm font-extrabold text-white"
            >
              Selesai
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Panel pilih-satu (Revisi 2): pola visual + interaksi yang sama    */
/* persis seperti PanelMultiPilih (tombol pemicu beringkasan, panel  */
/* berisi kotak cari + daftar opsi + Bersihkan/Selesai, menutup saat */
/* klik di luar, kata cari dibersihkan saat panel ditutup), tetapi   */
/* semantiknya PILIHAN TUNGGAL: memilih satu opsi langsung           */
/* menerapkannya, menggantikan pilihan sebelumnya, lalu menutup      */
/* panel. Dipakai filter gaji minimal (ambang batas).                */
/* v2.38 (2 Des 2026): komponen digenerikkan ke nilai string |       */
/* number (prop nilaiReset + labelGrup) supaya filter instansi       */
/* (nilai string) memakai panel yang sama, menggantikan <select>     */
/* bawaan yang tidak bisa dicari. Perilaku gaji tidak berubah:       */
/* nilaiReset 0 dan labelGrup "Pilihan ambang gaji".                 */
/* ------------------------------------------------------------------ */

interface OpsiSatu<T extends string | number> {
  nilai: T
  label: string
}

function PanelPilihSatu<T extends string | number>({
  id,
  opsi,
  terpilih,
  onUbah,
  placeholderCari,
  nilaiReset,
  labelGrup,
}: {
  id: string
  opsi: readonly OpsiSatu<T>[]
  terpilih: T
  onUbah: (nilai: T) => void
  placeholderCari: string
  /** Nilai yang diterapkan tombol "Bersihkan pilihan": 0 untuk
   * gaji (semua gaji), SEMUA untuk instansi (semua instansi). */
  nilaiReset: T
  /** Label grup radio untuk pembaca layar. */
  labelGrup: string
}) {
  const [buka, setBuka] = useState(false)
  const [kata, setKata] = useState('')
  const wadahRef = useRef<HTMLDivElement>(null)

  /** Menutup panel sekaligus membersihkan kata cari, sama seperti
   * PanelMultiPilih. */
  function tutupPanel() {
    setBuka(false)
    setKata('')
  }

  // Panel tertutup bila pengguna mengklik di luar panel.
  useEffect(() => {
    if (!buka) return
    function onKlikDokumen(e: MouseEvent) {
      if (
        wadahRef.current &&
        !wadahRef.current.contains(e.target as Node)
      ) {
        tutupPanel()
      }
    }
    document.addEventListener('mousedown', onKlikDokumen)
    return () => document.removeEventListener('mousedown', onKlikDokumen)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buka])

  const bersih = kata.trim().toLowerCase()
  const tampil = bersih
    ? opsi.filter((o) => o.label.toLowerCase().includes(bersih))
    : opsi
  const ringkasan =
    opsi.find((o) => o.nilai === terpilih)?.label ?? opsi[0].label

  function pilih(nilai: T) {
    onUbah(nilai)
    tutupPanel()
  }

  return (
    <div className="relative" ref={wadahRef}>
      <button
        id={id}
        type="button"
        aria-haspopup="true"
        aria-expanded={buka}
        onClick={() => setBuka((b) => !b)}
        className={`${KELAS_SELECT} flex min-h-[48px] items-center justify-between gap-2 text-left`}
      >
        <span className="truncate">{ringkasan}</span>
        <span aria-hidden="true" className="shrink-0 text-ink/50">
          ▾
        </span>
      </button>
      {buka && (
        <div className="absolute inset-x-0 top-full z-30 mt-1 min-w-[260px] rounded-xl border border-line bg-white p-2 shadow-soft">
          <input
            id={`${id}-cari`}
            type="search"
            value={kata}
            onChange={(e) => setKata(e.target.value)}
            placeholder={placeholderCari}
            aria-label={placeholderCari}
            className="w-full min-w-0 rounded-lg border border-line bg-white px-3 py-2 text-sm font-bold placeholder:font-medium placeholder:text-ink/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
          />
          <div
            className="mt-1 max-h-56 overflow-y-auto"
            role="radiogroup"
            aria-label={labelGrup}
          >
            {tampil.map((o) => (
              <label
                key={o.nilai}
                className="flex min-h-[48px] cursor-pointer items-center gap-2 rounded-lg px-2 text-sm font-semibold text-ink/80 hover:bg-primary-50"
              >
                <input
                  type="radio"
                  name={`${id}-opsi`}
                  data-opsi={o.nilai}
                  checked={terpilih === o.nilai}
                  onChange={() => pilih(o.nilai)}
                  className="h-5 w-5 shrink-0 accent-[#0E5C43]"
                />
                <span>{o.label}</span>
              </label>
            ))}
            {tampil.length === 0 && (
              <p className="px-2 py-3 text-sm font-medium text-ink/50">
                Tidak ada pilihan yang cocok dengan pencarian itu.
              </p>
            )}
          </div>
          <div className="mt-1 flex gap-2 border-t border-line pt-2">
            <button
              type="button"
              disabled={terpilih === nilaiReset}
              onClick={() => pilih(nilaiReset)}
              className="min-h-[48px] flex-1 rounded-xl border border-line px-3 py-2 text-sm font-extrabold text-ink/70 disabled:cursor-not-allowed disabled:text-ink/40"
            >
              Bersihkan pilihan
            </button>
            <button
              type="button"
              onClick={tutupPanel}
              className="min-h-[48px] flex-1 rounded-xl bg-primary-600 px-3 py-2 text-sm font-extrabold text-white"
            >
              Selesai
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

/** Kartu pintu masuk Info CPNS (v2.26 revisi 1): ramping, satu
 * baris, ditaruh di tempat lama blok Sekilas. Isinya menyebut
 * jadwal seleksi, daftar instansi, dokumen resmi, dan panduan
 * gaji, semuanya pindah ke halaman Info CPNS. Route /info-cpns
 * dibuat di paket v2.27; tautannya sudah dipasang dari sekarang
 * supaya halaman itu tinggal terhubung begitu terbit. */
function KartuPintuInfoCpns() {
  return (
    <Link
      to="/info-cpns"
      className="flex min-h-[48px] flex-wrap items-center gap-3 rounded-2xl border border-line bg-white p-4 shadow-soft transition hover:border-primary-300"
    >
      <Mascot mood="semangat" size={44} className="shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <Badge tone="green">Halaman khusus</Badge>
          <span className="font-display text-base font-extrabold">
            Info CPNS 2026
          </span>
        </span>
        <span className="mt-0.5 block text-sm leading-relaxed font-medium text-ink/70">
          Jadwal seleksi, daftar instansi yang membuka formasi,
          dokumen resmi, dan panduan gaji dirangkum di satu halaman
          khusus.
        </span>
      </span>
      <span className="inline-flex items-center gap-1 text-sm font-extrabold text-primary-700">
        Buka
        <ChevronRightIcon width={15} height={15} />
      </span>
    </Link>
  )
}

/** Alias nama singkat instansi di halaman Info CPNS (lampiran
 * surat BKN) ke nama resmi instansi pada data formasi, untuk
 * dukungan parameter URL ?instansi= (v2.27). */
const ALIAS_INSTANSI: Record<string, string> = {
  kemenkeu: 'Kementerian Keuangan',
  kemenag: 'Kementerian Agama',
  kemenkes: 'Kementerian Kesehatan',
  bps: 'Badan Pusat Statistik',
  polri: 'Kepolisian Negara Republik Indonesia',
  kemdiktisaintek: 'Kementerian Pendidikan Tinggi, Sains, dan Teknologi',
  kemdikdasmen: 'Kementerian Pendidikan Dasar dan Menengah',
  bpk: 'Badan Pemeriksa Keuangan',
  bpkp: 'Badan Pengawasan Keuangan dan Pembangunan',
  bin: 'Badan Intelijen Negara',
  bssn: 'Badan Siber dan Sandi Negara',
  kemenlu: 'Kementerian Luar Negeri',
  kemenpora: 'Kementerian Pemuda dan Olahraga',
  kemenhut: 'Kementerian Kehutanan',
  kemenhukam: 'Kementerian Hukum',
}

/** Cocokkan nilai parameter ?instansi= dengan nama instansi yang
 * benar-benar ada di data: persis sama, lewat alias, atau
 * kandungan dua arah setelah dinormalkan. Null bila tidak ada
 * yang cocok (parameter diabaikan). */
function cocokkanInstansi(
  param: string,
  daftarInstansi: string[],
): string | null {
  const bersih = param.trim()
  if (!bersih) return null
  const persis = daftarInstansi.find((n) => n === bersih)
  if (persis) return persis
  const alias = ALIAS_INSTANSI[bersih.toLowerCase()]
  if (alias) {
    const dariAlias = daftarInstansi.find((n) => n === alias)
    if (dariAlias) return dariAlias
  }
  const norm = (s: string) =>
    s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
  const p = norm(alias ?? bersih)
  return (
    daftarInstansi.find((n) => {
      const nn = norm(n)
      return nn.includes(p) || p.includes(nn)
    }) ?? null
  )
}

/* ------------------------------------------------------------------ */
/* Data pelamar per instansi (v2.69): ringkasan persaingan dari      */
/* rilis resmi BKN. BKN hanya merilis angka per instansi, bukan per  */
/* jabatan, jadi bagian ini wajib membawa penjelasan itu di dekat    */
/* angkanya dan selalu menyebut tanggal rilisnya. Sejak v2.71       */
/* bagian ini hidup di tab "Data Pelamar" dan urutannya menjadi     */
/* filter segmented: Semua (22 instansi, longgar ke ketat),         */
/* Paling longgar (10 terlonggar), Paling ketat (10 terketat).      */
/* ------------------------------------------------------------------ */
function BagianDataPelamar() {
  const [filter, setFilter] = useState<'semua' | 'longgar' | 'ketat'>(
    'semua',
  )
  const daftar =
    filter === 'ketat'
      ? [...PELAMAR_TERURUT_LONGGAR].reverse().slice(0, 10)
      : filter === 'longgar'
        ? PELAMAR_TERURUT_LONGGAR.slice(0, 10)
        : PELAMAR_TERURUT_LONGGAR
  return (
    <Card className="p-5" id="formasi-pelamar">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="kicker">data pelamar bkn</p>
          <h2
            id="judul-data-pelamar"
            className="mt-1 font-display text-2xl font-extrabold"
          >
            Persaingan per Instansi
          </h2>
        </div>
        <div
          role="group"
          aria-label="Filter persaingan instansi"
          className="flex items-center gap-1 rounded-xl border border-line bg-white p-1"
        >
          {(
            [
              { kunci: 'semua', label: 'Semua' },
              { kunci: 'longgar', label: 'Paling longgar' },
              { kunci: 'ketat', label: 'Paling ketat' },
            ] as const
          ).map((t) => (
            <button
              key={t.kunci}
              type="button"
              aria-pressed={filter === t.kunci}
              onClick={() => setFilter(t.kunci)}
              className={
                filter === t.kunci
                  ? 'min-h-[48px] rounded-lg bg-primary-600 px-3 py-1.5 text-sm font-extrabold text-white'
                  : 'min-h-[48px] rounded-lg px-3 py-1.5 text-sm font-extrabold text-ink/60 hover:text-primary-700'
              }
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Penjelasan kejujuran data (wajib tampil dekat angka):
          per instansi bukan per jabatan, ada cap tanggal rilis,
          dan angka masih bergerak sampai pendaftaran ditutup. */}
      <p className="mt-3 max-w-3xl text-sm leading-relaxed text-ink/70">
        Angka ini per instansi, bukan per jabatan. BKN merilis jumlah
        pelamar per instansi, jadi satu instansi bisa terasa longgar
        secara rata-rata padahal jabatan incaranmu tetap ramai, atau
        sebaliknya. Pelamar artinya sudah memilih formasi di SSCASN,
        sedangkan submit artinya sudah menuntaskan pendaftaran.
        Sumber: rilis resmi BKN per {META_PELAMAR.rilisLabel}. Angka
        masih berubah terus sampai pendaftaran ditutup 21 Desember
        2026, jadi cek lagi menjelang kamu submit.
      </p>

      <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          {
            label: 'Total pelamar',
            nilai: formatAngka(META_PELAMAR.totalPelamar),
          },
          {
            label: 'Sudah submit',
            nilai: formatAngka(META_PELAMAR.totalSubmit),
          },
          {
            label: 'Total kursi',
            nilai: formatAngka(META_PELAMAR.totalKursi),
          },
          {
            label: 'Rata-rata nasional',
            nilai: `${formatRasioDua(META_PELAMAR.rasioRataRata)} pelamar per kursi`,
          },
        ].map((s) => (
          <div
            key={s.label}
            className="rounded-2xl border border-line bg-paper px-4 py-3"
          >
            <dt className="text-[11px] font-semibold tracking-wide text-ink/50 uppercase">
              {s.label}
            </dt>
            <dd className="mt-0.5 font-display text-base font-extrabold">
              {s.nilai}
            </dd>
          </div>
        ))}
      </dl>

      <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {daftar.map((p) => (
          <li
            key={p.nama}
            className="flex flex-col rounded-2xl border border-line bg-white p-4"
          >
            <span className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 font-display text-base leading-snug font-extrabold">
                {p.nama}
              </span>
              <Badge tone={TONE_TINGKAT[p.tingkat]}>{p.tingkat}</Badge>
            </span>
            <span className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5 border-t border-dashed border-line pt-3">
              <span>
                <span className="block text-[11px] font-semibold text-ink/50">
                  Pelamar
                </span>
                <span className="text-base font-bold">
                  {formatAngka(p.pelamar)}
                </span>
              </span>
              <span>
                <span className="block text-[11px] font-semibold text-ink/50">
                  Sudah submit
                </span>
                <span className="text-base font-bold">
                  {formatAngka(p.submit)}
                </span>
              </span>
              <span>
                <span className="block text-[11px] font-semibold text-ink/50">
                  Kursi
                </span>
                <span className="text-base font-bold">
                  {formatAngka(p.kursi)}
                </span>
              </span>
              <span>
                <span className="block text-[11px] font-semibold text-ink/50">
                  Pelamar per kursi
                </span>
                <span className="text-base font-bold">
                  {formatRasioDua(p.rasioPelamar)}
                </span>
              </span>
              <span>
                <span className="block text-[11px] font-semibold text-ink/50">
                  Submit per kursi
                </span>
                <span className="text-base font-bold">
                  {formatRasioDua(p.rasioSubmit)}
                </span>
              </span>
            </span>
          </li>
        ))}
      </ul>
    </Card>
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

  /* Tab halaman (v2.18) DIHAPUS di v2.27 (1 Des 2026): tab
     "Dokumen & Panduan" pindah sepenuhnya ke halaman Info CPNS;
     halaman ini tinggal satu bagian pencarian formasi. */

  const [cari, setCari] = useState('')
  /** Filter wilayah multi-pilih (v2.26 perluasan): daftar provinsi
   * yang dicentang. Kosong berarti semua provinsi. */
  const [provinsiPilihan, setProvinsiPilihan] = useState<string[]>([])
  /** Filter jurusan multi-pilih (v2.18): daftar kualifikasi yang
   * dicentang pengguna. Kosong berarti semua kualifikasi. */
  const [jurusan, setJurusan] = useState<string[]>([])
  const [gajiMin, setGajiMin] = useState(0)
  const [instansi, setInstansi] = useState(SEMUA)
  /** Filter jenis instansi multi-pilih (v2.26 perluasan):
   * 'pusat' dan/atau 'daerah'. Kosong berarti keduanya. */
  const [jenisPilihan, setJenisPilihan] = useState<string[]>([])
  /** Filter jenis formasi multi-pilih (v2.26): kunci kelompok dari
   * kunciJenisFormasi. Kosong berarti semua jenis formasi. */
  const [jenisFormasiPilihan, setJenisFormasiPilihan] = useState<string[]>([])
  /** Formasi yang sedang dibuka detailnya sebagai modal (v2.26). */
  const [detailFormasi, setDetailFormasi] = useState<Formasi | null>(null)
  const [urutan, setUrutan] = useState<
    'bawaan' | 'kuota' | 'rasio' | 'gaji'
  >('bawaan')
  const [halaman, setHalaman] = useState(1)
  /** Tampilan hasil (v2.16): daftar kartu atau peta provinsi. */
  const [tampilan, setTampilan] = useState<'daftar' | 'peta'>('daftar')
  /** Tab halaman (v2.71): "cari" = pencarian + daftar formasi,
   * "pelamar" = data pelamar per instansi. Mengikuti pola tab
   * app ini (AuthPage): state biasa tanpa penyimpanan tab
   * terakhir, jadi halaman selalu dibuka dari tab Cari Formasi. */
  const [tab, setTab] = useState<'cari' | 'pelamar'>('cari')
  /** Tab yang benar-benar tampil: selama data yang dimuat masih
   * data contoh, tab Data Pelamar belum ada (gerbang yang sama
   * seperti bagian pelamar di v2.69), jadi yang tampil selalu
   * tab cari. */
  const tabEfektif: 'cari' | 'pelamar' =
    !isContoh && tab === 'pelamar' ? 'pelamar' : 'cari'
  /** Provinsi yang sedang disorot di peta (arahan kursor atau
   * fokus papan ketik), untuk baris keterangan di bawah peta
   * (v2.39). */
  const [provinsiSorot, setProvinsiSorot] = useState<string | null>(null)

  /** Profil filter tersimpan (v2.18), dibaca sekali dari
   * localStorage. Tidak pernah diterapkan otomatis. */
  const [profilTersimpan, setProfilTersimpan] =
    useState<ProfilFilterFormasi | null>(() => bacaProfilTersimpan())

  /** Umpan balik simpan profil (v2.58): toast sukses yang hilang
   * sendiri dan pesan gagal yang menetap di dekat tombol. Tanpa
   * ini, menekan Simpan profil tidak mengubah apa pun yang
   * terlihat, jadi terasa seperti tidak terjadi apa-apa. */
  const [toastSimpan, setToastSimpan] = useState(false)
  const [errorSimpan, setErrorSimpan] = useState('')

  // Toast simpan hilang sendiri setelah 3 detik (pola yang sama
  // seperti toast di halaman materi).
  useEffect(() => {
    if (!toastSimpan) return
    const timer = setTimeout(() => setToastSimpan(false), 3000)
    return () => clearTimeout(timer)
  }, [toastSimpan])

  /** Pilihan perbandingan (v2.18): id formasi, maksimal MAKS_BANDING. */
  const [pilihanBanding, setPilihanBanding] = useState<string[]>([])
  const [tampilBanding, setTampilBanding] = useState(false)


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
  const daftarInstansi = useMemo(
    () => nilaiUnik(daftar, (f) => f.instansi),
    [daftar],
  )

  /* Parameter URL ?instansi= (v2.27, 1 Des 2026): kartu instansi
     di halaman Info CPNS menaut ke sini dengan instansi terpilih.
     Diterapkan sekali per nilai parameter begitu daftar instansi
     dari data memuat padanannya; pilihan manual pengguna sesudah
     itu tidak ditimpa. */
  const [searchParams] = useSearchParams()
  const paramInstansi = searchParams.get('instansi')
  const paramInstansiTerapan = useRef<string | null>(null)
  useEffect(() => {
    if (!paramInstansi || paramInstansiTerapan.current === paramInstansi)
      return
    const cocok = cocokkanInstansi(paramInstansi, daftarInstansi)
    if (cocok) {
      setInstansi(cocok)
      paramInstansiTerapan.current = paramInstansi
    }
  }, [paramInstansi, daftarInstansi])
  /** Pilihan filter jenis formasi (v2.26): kunci kelompok yang
   * benar-benar ada di data, diurutkan umum dulu lalu jalur khusus
   * sesuai urutan tampil yang wajar. */
  const daftarJenisFormasi = useMemo(() => {
    const urutanPrioritas = ['UMUM', 'LULUSAN TERBAIK', 'DISABILITAS', 'PAPUA']
    const ada = new Set(daftar.map((f) => kunciJenisFormasi(f.jenisFormasi)))
    return [...ada].sort((a, b) => {
      const ia = urutanPrioritas.indexOf(a)
      const ib = urutanPrioritas.indexOf(b)
      if (ia !== -1 && ib !== -1) return ia - ib
      if (ia !== -1) return -1
      if (ib !== -1) return 1
      return a.localeCompare(b, 'id-ID')
    })
  }, [daftar])

  const filterAktif =
    cari.trim() !== '' ||
    provinsiPilihan.length > 0 ||
    jurusan.length > 0 ||
    gajiMin > 0 ||
    instansi !== SEMUA ||
    jenisPilihan.length > 0 ||
    jenisFormasiPilihan.length > 0

  /* --- profil filter (v2.18) --- */
  const snapshotSekarang: ProfilFilterFormasi = {
    jurusan: [...jurusan].sort((a, b) => a.localeCompare(b, 'id-ID')),
    instansi,
    provinsi: [...provinsiPilihan].sort((a, b) =>
      a.localeCompare(b, 'id-ID'),
    ),
    jenis: [...jenisPilihan].sort(),
    jenisFormasi: [...jenisFormasiPilihan].sort(),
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
      provinsi: [...profilTersimpan.provinsi].sort((a, b) =>
        a.localeCompare(b, 'id-ID'),
      ),
      jenis: [...profilTersimpan.jenis].sort(),
      jenisFormasi: [...profilTersimpan.jenisFormasi].sort(),
    }) !== JSON.stringify(snapshotSekarang)

  function simpanProfil() {
    setErrorSimpan('')
    try {
      window.localStorage.setItem(
        KUNCI_PROFIL,
        JSON.stringify(snapshotSekarang),
      )
    } catch {
      // Penyimpanan tidak tersedia (mode privat dsb.): profil tetap
      // berlaku selama halaman terbuka, tapi kabari dengan jujur
      // bahwa ia tidak tersimpan di perangkat dan hilang begitu
      // halaman ditutup atau dimuat ulang.
      setProfilTersimpan(snapshotSekarang)
      setErrorSimpan(
        'Profil belum tersimpan di perangkat ini, jadi bakal hilang begitu halaman ditutup. Coba lagi di luar mode privat ya.',
      )
      return
    }
    setProfilTersimpan(snapshotSekarang)
    setToastSimpan(true)
  }

  function terapkanProfil() {
    if (!profilTersimpan) return
    setJurusan(profilTersimpan.jurusan)
    setInstansi(profilTersimpan.instansi)
    setProvinsiPilihan(profilTersimpan.provinsi)
    setJenisPilihan(profilTersimpan.jenis)
    setJenisFormasiPilihan(profilTersimpan.jenisFormasi)
    setUrutan(
      profilTersimpan.urutan as 'bawaan' | 'kuota' | 'rasio' | 'gaji',
    )
    setGajiMin(profilTersimpan.gajiMin)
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
   * langsung mengubah warna provinsi di peta tanpa wilayah yang
   * sedang dipilih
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
      // Filter jenis instansi multi-pilih (v2.26 perluasan).
      if (
        jenisPilihan.length > 0 &&
        !jenisPilihan.includes(f.jenisInstansi)
      )
        return false
      // Filter jenis formasi multi-pilih (v2.26): cocok bila
      // kelompok nilai mentah formasi ada di pilihan pengguna.
      if (
        jenisFormasiPilihan.length > 0 &&
        !jenisFormasiPilihan.includes(kunciJenisFormasi(f.jenisFormasi))
      )
        return false
      return true
    })
  }, [cari, jurusan, gajiMin, instansi, jenisPilihan, jenisFormasiPilihan, daftar])

  /** Hitungan FORMASI (objek, bukan per alternatif kualifikasi)
   * per provinsi dari baris faceted di atas.
   * Baris yang provinsinya tidak ada di peta (mis.
   * "Lainnya", belum terpetakan) dihitung terpisah sebagai catatan
   * kaki peta, tidak digambar di peta. */
  const hitunganProvinsi = useMemo(() => {
    const perProvinsi = new Map<string, number>()
    let lainnya = 0
    for (const f of hasilSelainProvinsi) {
      if (PETA_NAMA.has(f.provinsi)) {
        perProvinsi.set(f.provinsi, (perProvinsi.get(f.provinsi) ?? 0) + 1)
      } else {
        lainnya += 1
      }
    }
    return { perProvinsi, lainnya }
  }, [hasilSelainProvinsi])

  const hasil = useMemo(() => {
    const terfilter =
      provinsiPilihan.length === 0
        ? hasilSelainProvinsi
        : hasilSelainProvinsi.filter((f) =>
            provinsiPilihan.includes(f.provinsi),
          )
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
  }, [hasilSelainProvinsi, provinsiPilihan, urutan])

  function resetFilter() {
    setCari('')
    setProvinsiPilihan([])
    setJurusan([])
    setGajiMin(0)
    setInstansi(SEMUA)
    setJenisPilihan([])
    setJenisFormasiPilihan([])
    setUrutan('bawaan')
  }

  // Ganti filter apa pun kembali ke halaman 1, supaya tidak terjebak
  // di halaman yang sudah tidak ada setelah hasil menyusut.
  useEffect(() => {
    setHalaman(1)
  }, [cari, provinsiPilihan, jurusan, gajiMin, instansi, jenisPilihan, jenisFormasiPilihan, urutan])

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

  /** Klik provinsi di peta (asal v2.16, bentuk SVG sejak v2.39,
   * disesuaikan multi-pilih v2.26):
   * pilihan wilayah diatur menjadi tepat provinsi itu saja (ganti,
   * bukan tambah) supaya maksud "lihat daftar provinsi ini" tetap
   * jelas, lalu kembali ke tampilan daftar supaya hasilnya bisa
   * dibaca. Provinsi lain bisa ditambah lagi lewat panel wilayah. */
  function pilihProvinsiDariPeta(nama: string) {
    setProvinsiPilihan([nama])
    setProvinsiSorot(null)
    setTampilan('daftar')
    document
      .getElementById('formasi-hasil')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  /** Hitungan positif terurut untuk ambang warna peta. */
  const positifPeta = useMemo(
    () =>
      [...hitunganProvinsi.perProvinsi.values()]
        .filter((n) => n > 0)
        .sort((a, b) => a - b),
    [hitunganProvinsi],
  )

  /** Urutan gambar peta: provinsi terpilih digambar paling akhir
   * supaya garis tepi tegasnya tidak tertutup bentuk tetangga. */
  const jalurPetaTerurut = useMemo(
    () =>
      [...JALUR_PROVINSI].sort(
        (a, b) =>
          Number(provinsiPilihan.includes(a.nama)) -
          Number(provinsiPilihan.includes(b.nama)),
      ),
    [provinsiPilihan],
  )

  /** Baris keterangan tetap di bawah peta (v2.39): provinsi yang
   * sedang disorot didahulukan; tanpa sorotan, baris menyebut
   * pilihan aktif dari filter wilayah (bila ada) atau petunjuk
   * singkat. Jumlah mengikuti hitungan faceted yang sama dengan
   * warna peta. */
  const teksKeteranganPeta = useMemo(() => {
    const formatJumlah = (nama: string) =>
      (
        hitunganProvinsi.perProvinsi.get(nama) ?? 0
      ).toLocaleString('id-ID')
    if (provinsiSorot && PETA_NAMA.has(provinsiSorot)) {
      return `${provinsiSorot}, ${formatJumlah(provinsiSorot)} formasi`
    }
    if (provinsiPilihan.length === 1) {
      const nama = provinsiPilihan[0]
      return `Pilihan aktif: ${nama}, ${formatJumlah(nama)} formasi. Batalkan lewat filter Wilayah atau tombol Reset filter.`
    }
    if (provinsiPilihan.length > 1) {
      return `Pilihan aktif: ${provinsiPilihan.length} provinsi dari filter Wilayah.`
    }
    return 'Arahkan kursor atau ketuk provinsi untuk melihat jumlah formasinya.'
  }, [provinsiSorot, provinsiPilihan, hitunganProvinsi])

  return (
    <div className="flex flex-col gap-5">
      {/* Tombol back (v2.9): kembali ke Beranda. */}
      <StickyBackButton to="/" />

      <header className="flex items-start gap-3.5">
        <Mascot mood="semangat" size={72} className="shrink-0" />
        <div>
          <p className="kicker">cari formasi impianmu</p>
          <h1 className="mt-1 font-display text-3xl font-extrabold">
            Formasi CPNS
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink/60">
            CPNS 2026 dibuka November ini, total 154.052 formasi. Cari
            jabatan yang cocok dengan jurusanmu, lalu filter
            berdasarkan wilayah, gaji, dan instansi.
          </p>
        </div>
      </header>

      {/* Kartu pintu Info CPNS (v2.26 revisi 1): halaman
          Formasi langsung mulai dari formasi. Jadwal seleksi,
          daftar instansi, dokumen resmi, dan panduan gaji
          pindah ke halaman Info CPNS (paket v2.27); kartu
          ramping ini pintu masuknya. */}
      <KartuPintuInfoCpns />

      {/* Tab halaman (v2.71): data pelamar per instansi (v2.69)
          dulu duduk di atas daftar formasi sehingga pengguna
          scroll jauh sebelum bisa mencari. Sekarang halaman ini
          dua tab: Cari Formasi (bawaan) dan Data Pelamar. Bilah
          tab hanya tampil saat data formasi resmi yang dimuat,
          gerbang yang sama seperti bagian pelamar di v2.69,
          karena angka rilis BKN merujuk instansi resmi 2026,
          bukan data contoh. */}
      {!isContoh && (
        <div
          role="tablist"
          aria-label="Bagian halaman Formasi"
          className="grid grid-cols-2 gap-1 rounded-2xl border border-line bg-white p-1"
        >
          {(
            [
              { kunci: 'cari', label: 'Cari Formasi' },
              { kunci: 'pelamar', label: 'Data Pelamar' },
            ] as const
          ).map((t) => (
            <button
              key={t.kunci}
              type="button"
              role="tab"
              aria-selected={tabEfektif === t.kunci}
              onClick={() => setTab(t.kunci)}
              className={
                tabEfektif === t.kunci
                  ? 'min-h-[48px] rounded-xl bg-primary-600 px-4 py-2 text-sm font-extrabold text-white'
                  : 'min-h-[48px] rounded-xl px-4 py-2 text-sm font-extrabold text-ink/60 hover:text-primary-700'
              }
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {/* Isi tab Data Pelamar: persis bagian persaingan v2.69. */}
      {tabEfektif === 'pelamar' && <BagianDataPelamar />}

      {/* Isi tab Cari Formasi: banner contoh, bilah profil,
          kartu filter, dan hasil, persis seperti sebelum v2.71. */}
      {tabEfektif === 'cari' && (
        <>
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
          {/* Filter wilayah multi-pilih (v2.26 perluasan): panel
              bersama PanelMultiPilih, bisa dicari + centang banyak
              provinsi sekaligus. */}
          <div>
            <LabelFilter htmlFor="formasi-provinsi">Wilayah</LabelFilter>
            <PanelMultiPilih
              id="formasi-provinsi"
              opsi={daftarProvinsi.map((p) => ({ nilai: p, label: p }))}
              terpilih={provinsiPilihan}
              onUbah={setProvinsiPilihan}
              teksSemua="Semua provinsi"
              satuan="provinsi"
              placeholderCari="Cari provinsi"
            />
          </div>
          {/* Filter jurusan multi-pilih (v2.18, diseragamkan ke
              PanelMultiPilih di v2.26): formasi cocok bila salah
              satu kualifikasinya dicentang. */}
          <div>
            <LabelFilter htmlFor="formasi-kualifikasi">
              Jurusan / kualifikasi
            </LabelFilter>
            <PanelMultiPilih
              id="formasi-kualifikasi"
              opsi={daftarKualifikasi.map((k) => ({
                nilai: k,
                label: k,
              }))}
              terpilih={jurusan}
              onUbah={setJurusan}
              teksSemua="Semua kualifikasi"
              satuan="jurusan"
              placeholderCari="Cari jurusan"
            />
          </div>
          {/* Gaji minimal (Revisi 2): disamakan tampilannya
              dengan filter lain memakai PanelPilihSatu (pola
              PanelMultiPilih: pemicu beringkasan + panel berisi
              kotak cari + daftar opsi + Bersihkan), tetapi
              semantiknya tetap pilihan tunggal. Nilai ambang
              PILIHAN_GAJI tidak berubah. */}
          <div>
            <LabelFilter htmlFor="formasi-gaji">
              Gaji minimal
            </LabelFilter>
            <PanelPilihSatu
              id="formasi-gaji"
              opsi={PILIHAN_GAJI}
              terpilih={gajiMin}
              onUbah={setGajiMin}
              placeholderCari="Cari ambang gaji"
              nilaiReset={0}
              labelGrup="Pilihan ambang gaji"
            />
          </div>
          {/* Filter instansi (v2.38, 2 Des 2026): <select> bawaan
              diganti PanelPilihSatu, pola yang sama seperti gaji
              minimal, supaya daftar instansi yang panjang bisa
              dicari dari kolom cari panel dan panelnya tidak
              memenuhi layar seperti daftar bawaan peramban.
              Nilai SEMUA, daftarInstansi, dan seluruh logika
              saringannya tidak berubah. */}
          <div>
            <LabelFilter htmlFor="formasi-instansi">Instansi</LabelFilter>
            <PanelPilihSatu
              id="formasi-instansi"
              opsi={[
                { nilai: SEMUA, label: 'Semua instansi' },
                ...daftarInstansi.map((nama) => ({
                  nilai: nama,
                  label: nama,
                })),
              ]}
              terpilih={instansi}
              onUbah={setInstansi}
              placeholderCari="Cari instansi"
              nilaiReset={SEMUA}
              labelGrup="Pilihan instansi"
            />
          </div>
          {/* Filter jenis instansi multi-pilih (v2.26 perluasan). */}
          <div>
            <LabelFilter htmlFor="formasi-jenis">Jenis instansi</LabelFilter>
            <PanelMultiPilih
              id="formasi-jenis"
              opsi={[
                { nilai: 'pusat', label: 'Instansi pusat' },
                { nilai: 'daerah', label: 'Instansi daerah' },
              ]}
              terpilih={jenisPilihan}
              onUbah={setJenisPilihan}
              teksSemua="Pusat dan daerah"
              satuan="jenis instansi"
              placeholderCari="Cari jenis instansi"
            />
          </div>
          {/* Filter jenis formasi multi-pilih (v2.26): jalur
              pendaftaran dari data resmi, mis. Umum, Cum laude
              (Lulusan Terbaik), Disabilitas, Putra/Putri Papua. */}
          <div>
            <LabelFilter htmlFor="formasi-jenis-formasi">
              Jenis formasi
            </LabelFilter>
            <PanelMultiPilih
              id="formasi-jenis-formasi"
              opsi={daftarJenisFormasi.map((kunci) => ({
                nilai: kunci,
                label: labelJenisFormasi(kunci),
              }))}
              terpilih={jenisFormasiPilihan}
              onUbah={setJenisFormasiPilihan}
              teksSemua="Semua jenis formasi"
              satuan="jenis formasi"
              placeholderCari="Cari jenis formasi"
            />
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
            {profilTersimpan != null && !profilBerbeda
              ? 'Profil tersimpan di perangkat ini, sama dengan filter sekarang. Besok tinggal tekan Terapkan profil.'
              : 'Simpan filtermu saat ini di perangkat ini. Besok tinggal tekan Terapkan profil, tidak perlu mengulang dari nol.'}
          </span>
        </div>
        {errorSimpan && (
          <p
            role="alert"
            className="mt-3 rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-800"
          >
            {errorSimpan}
          </p>
        )}
      </Card>

      {/* Jumlah hasil + reset */}
      <div
        id="formasi-hasil"
        className="flex flex-wrap items-center justify-between gap-3 scroll-mt-24"
      >
        <p className="text-sm font-bold" aria-live="polite">
          {hasil.length === 0
            ? 'Menampilkan 0 formasi'
            : `Menampilkan ${awal.toLocaleString('id-ID')}–${akhir.toLocaleString('id-ID')} dari ${hasil.length.toLocaleString('id-ID')} formasi`}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {/* Toggle tampilan hasil (v2.16): daftar kartu atau peta
              provinsi. Perilaku daftar tidak berubah. */}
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

      {/* Peta provinsi SVG (v2.39, menggantikan peta petak v2.16):
          hitungan faceted dari filter aktif selain wilayah. Klik
          provinsi memfilter daftar, sama seperti petak dulu. */}
      {tampilan === 'peta' ? (
        <Card className="p-4 sm:p-5">
          <p className="text-sm leading-relaxed font-medium text-ink/70">
            Setiap provinsi di peta ini diwarnai menurut jumlah
            formasi yang cocok dengan filtermu saat ini (kecuali
            filter wilayah). Klik provinsi untuk melihat daftar
            formasi di provinsi itu.
          </p>
          <svg
            viewBox={PETA_VIEW_BOX}
            className="mt-4 h-auto w-full"
            role="group"
            aria-label="Peta formasi per provinsi"
          >
            {jalurPetaTerurut.map((p) => {
              const jumlah = hitunganProvinsi.perProvinsi.get(p.nama) ?? 0
              const tingkat = tingkatPeta(jumlah, positifPeta)
              const terpilih = provinsiPilihan.includes(p.nama)
              const tersorot = provinsiSorot === p.nama
              return (
                <path
                  key={p.nama}
                  d={p.jalur}
                  data-provinsi={p.nama}
                  role="button"
                  tabIndex={0}
                  aria-pressed={terpilih}
                  aria-label={`${p.nama}: ${jumlah} formasi. Klik untuk memfilter provinsi ini.`}
                  fill={WARNA_TINGKAT_PETA[tingkat]}
                  stroke={
                    terpilih ? '#072E22' : tersorot ? '#0B4A36' : '#FAF7F2'
                  }
                  strokeWidth={terpilih ? 2.5 : tersorot ? 1.8 : 0.8}
                  strokeLinejoin="round"
                  className="cursor-pointer"
                  onClick={() => pilihProvinsiDariPeta(p.nama)}
                  onMouseEnter={() => setProvinsiSorot(p.nama)}
                  onMouseLeave={() => setProvinsiSorot(null)}
                  onFocus={() => setProvinsiSorot(p.nama)}
                  onBlur={() => setProvinsiSorot(null)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      pilihProvinsiDariPeta(p.nama)
                    }
                  }}
                >
                  <title>{`${p.nama}: ${jumlah} formasi`}</title>
                </path>
              )
            })}
            {/* Label nama provinsi (v2.40, arahan Dhinda: tanpa
                label orang bingung provinsi yang mana, apalagi
                di HP tidak ada arahan kursor). Nama singkat sama
                seperti label peta petak v2.16, di titik label
                dari berkas data peta. Teks tidak menangkap klik
                (pointerEvents none) supaya klik tetap mengenai
                bentuk di bawahnya. Lingkupan tipis sewarna isian
                provinsi (paintOrder stroke) menjaga label tetap
                terbaca saat meluber keluar dari bentuk provinsi
                kecil. Lapisan ini digambar paling akhir, di atas
                semua bentuk termasuk yang terpilih. */}
            {JALUR_PROVINSI.map((p) => {
              const jumlah = hitunganProvinsi.perProvinsi.get(p.nama) ?? 0
              const tingkat = tingkatPeta(jumlah, positifPeta)
              return (
                <text
                  key={p.nama}
                  data-label-provinsi={p.nama}
                  x={p.labelX}
                  y={p.labelY}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={p.labelUkuran}
                  fontWeight={700}
                  fill={WARNA_TEKS_LABEL_PETA[tingkat]}
                  fillOpacity={tingkat === 0 ? 0.4 : 1}
                  stroke={WARNA_TINGKAT_PETA[tingkat]}
                  strokeWidth={p.labelUkuran * 0.22}
                  strokeLinejoin="round"
                  paintOrder="stroke"
                  style={{ pointerEvents: 'none' }}
                  aria-hidden="true"
                >
                  {p.singkat}
                </text>
              )
            })}
          </svg>
          <p
            aria-live="polite"
            className="mt-3 min-h-6 text-base font-bold text-ink"
          >
            {teksKeteranganPeta}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-bold text-ink/60">
            <span>Legenda:</span>
            {[3, 2, 1, 0].map((t) => (
              <span key={t} className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-3.5 w-3.5 rounded border border-line"
                  style={{ backgroundColor: WARNA_TINGKAT_PETA[t] }}
                />
                {LABEL_TINGKAT_PETA[t]}
              </span>
            ))}
          </div>
          {hitunganProvinsi.lainnya > 0 && (
            <p className="mt-3 text-xs leading-relaxed text-ink/50">
              {hitunganProvinsi.lainnya.toLocaleString('id-ID')} formasi
              belum terpetakan provinsinya, jadi belum tampil di peta
              ini.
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
          {/* Revisi 2 (koreksi Dhinda): grid kolom tetap, semua
              kartu sama lebar di semua baris termasuk baris
              terakhir; yang menjaga kerapian adalah ukuran halaman
              20 (kelipatan 4 kolom), bukan kartu yang diregangkan. */}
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
                onBukaDetail={setDetailFormasi}
                pelamar={isContoh ? null : pelamarInstansi(f.instansi)}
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
        </>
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

      {/* Toast profil tersimpan (v2.58): pola toast yang sama
          seperti toast XP di halaman materi, pil gelap di bawah
          yang hilang sendiri setelah 3 detik. */}
      <div
        aria-live="polite"
        className={`pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4 transition-all duration-300 ${
          toastSimpan
            ? 'translate-y-0 opacity-100'
            : 'translate-y-2 opacity-0'
        }`}
      >
        <p className="rounded-full bg-ink px-4 py-2.5 text-sm font-bold text-white shadow-soft-lg">
          Profil tersimpan.
        </p>
      </div>

      {/* Detail formasi sebagai pop-up (v2.26). */}
      {detailFormasi && (
        <ModalDetailFormasi
          formasi={detailFormasi}
          terpilihBanding={pilihanBanding.includes(detailFormasi.id)}
          bandingPenuh={pilihanBanding.length >= MAKS_BANDING}
          onToggleBanding={toggleBanding}
          onTutup={() => setDetailFormasi(null)}
          pelamar={
            isContoh ? null : pelamarInstansi(detailFormasi.instansi)
          }
        />
      )}
    </div>
  )
}
