import { useMemo, useState, type SVGProps } from 'react'
import { Link } from 'react-router-dom'
import { Badge } from '../components/ui/Badge'
import { Card } from '../components/ui/Card'
import { Mascot } from '../components/Mascot'
import { StickyBackButton } from '../components/belajar/StickyBackButton'
import { ChevronRightIcon, XIcon } from '../components/icons'
import {
  DOKUMEN_RESAMI,
  IKON_DOKUMEN,
  IsiPanduanGaji,
} from '../components/BagianDokumen'
import { INSTANSI_CPNS_2026, JADWAL_CPNS_2026 } from '../data/info-cpns'

/* ------------------------------------------------------------------ */
/* Halaman Info CPNS (v2.27): semua info CPNS yang dulu menumpuk di   */
/* halaman Formasi dipisah ke halaman sendiri. Satu halaman tapi      */
/* TIDAK penuh: isinya masuk 4 tab, satu panel tampil bergantian.     */
/* Urutan tab sesuai arahan Dhinda: Jadwal pertama (bawaan terbuka),  */
/* lalu Dokumen & Instansi, Panduan Gaji, Aturan Penting. Header      */
/* hanya memuat SATU Osi; panel dokumen memakai varian tanpa kepala   */
/* supaya Osi tidak dobel dalam satu layar.                           */
/* ------------------------------------------------------------------ */

type KunciTab = 'jadwal' | 'dokumen' | 'gaji' | 'aturan'

const TAB_INFO: { kunci: KunciTab; label: string }[] = [
  { kunci: 'jadwal', label: 'Jadwal' },
  { kunci: 'dokumen', label: 'Dokumen & Instansi' },
  { kunci: 'gaji', label: 'Panduan Gaji' },
  { kunci: 'aturan', label: 'Aturan Penting' },
]

/* --- ikon garis lokal (pola icons.tsx, 24 viewBox stroke 2) ------- */

function ikonGaris(jalur: string[]) {
  return function IkonTahap(props: SVGProps<SVGSVGElement>) {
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
        {jalur.map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
    )
  }
}

const IkonTulis = ikonGaris([
  'M12 20h9',
  'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z',
])
const IkonBerkasCek = ikonGaris([
  'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z',
  'M14 2v4a2 2 0 0 0 2 2h4',
  'm9 15 2 2 4-4',
])
const IkonTarget = ikonGaris([
  'M12 12h.01',
  'M12 2a10 10 0 1 0 10 10',
  'M12 6a6 6 0 1 0 6 6',
])
const IkonMonitor = ikonGaris([
  'M2 4h20v12H2z',
  'M8 20h8',
  'M12 16v4',
])
const IkonOrang = ikonGaris([
  'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2',
  'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  'M22 21v-2a4 4 0 0 0-3-3.87',
  'M16 3.13a4 4 0 0 1 0 7.75',
])
const IkonPengumuman = ikonGaris([
  'm3 11 18-5v12L3 14v-3z',
  'M11.6 16.8a3 3 0 1 1-5.8-1.6',
])
const IkonMap = ikonGaris([
  'M20 20a2 2 0 0 0 2-2V8l-6-4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2Z',
  'M14 2v4a2 2 0 0 0 2 2h4',
])
const IkonLencana = ikonGaris([
  'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12',
  'M8.21 13.89 7 23l5-3 5 3-1.21-9.12',
])

const IKON_TAHAP = [
  IkonTulis,
  IkonBerkasCek,
  IkonTarget,
  IkonMonitor,
  IkonOrang,
  IkonPengumuman,
  IkonMap,
  IkonLencana,
]

/** Warna aksen per tahap, dari palet aplikasi (primary, tiu, twk,
 * tkp, accent) bergantian supaya stepper terasa hidup, bukan garis
 * polos. */
const WARNA_TAHAP = [
  '#0E5C43',
  '#1E40AF',
  '#C2410C',
  '#7E22CE',
  '#D97706',
  '#2B8266',
  '#B45309',
  '#1E40AF',
]

/* --- penguraian tanggal jadwal ------------------------------------ */

const BULAN_ID: Record<string, number> = {
  Jan: 0,
  Feb: 1,
  Mar: 2,
  Apr: 3,
  Mei: 4,
  Jun: 5,
  Jul: 6,
  Agu: 7,
  Sep: 8,
  Okt: 9,
  Nov: 10,
  Des: 11,
}

function buatTanggal(tahun: number, bulan: number, hari: number) {
  return new Date(tahun, bulan, hari)
}

/** Urai satu sisi tanggal: "27 Nov", "21 Des 2026", atau "2" saja
 * (hari mengikuti bulan + tahun sisi kanan). */
function uraiSisi(
  teks: string,
  acuan: { bulan: number; tahun: number },
): Date | null {
  const token = teks.trim().split(/\s+/)
  if (token.length === 1) {
    const hari = Number(token[0])
    return Number.isNaN(hari)
      ? null
      : buatTanggal(acuan.tahun, acuan.bulan, hari)
  }
  const hari = Number(token[0])
  const bulan = BULAN_ID[token[1]]
  if (Number.isNaN(hari) || bulan == null) return null
  let tahun = token[2] ? Number(token[2]) : acuan.tahun
  if (token[2] == null && bulan > acuan.bulan) tahun -= 1
  return buatTanggal(tahun, bulan, hari)
}

/** Rentang satu tahap dari teks waktu JADWAL_CPNS_2026. Bentuk
 * "sampai 4 Jan 2027" berarti tahap berjalan sampai tanggal itu
 * (mulai mengikuti akhir tahap sebelumnya). */
function rentangTahap(waktu: string): { mulai: Date | null; selesai: Date | null } {
  const bersih = waktu.trim()
  if (bersih.toLowerCase().startsWith('sampai')) {
    const selesai = uraiSisi(bersih.replace(/^sampai/i, ''), {
      bulan: 0,
      tahun: 0,
    })
    return { mulai: null, selesai }
  }
  const [kiri, kanan] = bersih.split(/\s+-\s+/)
  if (!kanan) return { mulai: null, selesai: null }
  const tokenKanan = kanan.trim().split(/\s+/)
  const bulanKanan = BULAN_ID[tokenKanan[1]]
  const tahunKanan = Number(tokenKanan[2])
  if (bulanKanan == null || Number.isNaN(tahunKanan)) {
    return { mulai: null, selesai: null }
  }
  const selesai = uraiSisi(kanan, { bulan: bulanKanan, tahun: tahunKanan })
  const mulai = uraiSisi(kiri, { bulan: bulanKanan, tahun: tahunKanan })
  return { mulai, selesai }
}

type StatusTahap = 'lewat' | 'berjalan' | 'berikutnya' | 'nanti'

function statusTahapSemua(): StatusTahap[] {
  const hariIni = new Date()
  hariIni.setHours(0, 0, 0, 0)
  const rentang = JADWAL_CPNS_2026.map((t) => rentangTahap(t.waktu))
  let akhirSebelumnya: Date | null = null
  let indeksBerjalan = -1
  const status: StatusTahap[] = rentang.map((r, i) => {
    const mulaiEfektif =
      r.mulai ??
      (akhirSebelumnya
        ? buatTanggal(
            akhirSebelumnya.getFullYear(),
            akhirSebelumnya.getMonth(),
            akhirSebelumnya.getDate() + 1,
          )
        : null)
    if (r.selesai) akhirSebelumnya = r.selesai
    if (
      indeksBerjalan === -1 &&
      r.selesai != null &&
      hariIni <= r.selesai &&
      (mulaiEfektif == null || hariIni >= mulaiEfektif)
    ) {
      indeksBerjalan = i
      return 'berjalan'
    }
    if (r.selesai != null && hariIni > r.selesai) return 'lewat'
    return 'nanti'
  })
  if (indeksBerjalan === -1) {
    const berikut = status.indexOf('nanti')
    if (berikut !== -1) status[berikut] = 'berikutnya'
  }
  return status
}

/* --- panel Jadwal -------------------------------------------------- */

function PanelJadwal() {
  const status = useMemo(statusTahapSemua, [])
  const indeksSorot = status.findIndex(
    (s) => s === 'berjalan' || s === 'berikutnya',
  )
  const persenRel =
    indeksSorot > 0
      ? Math.round((indeksSorot / (JADWAL_CPNS_2026.length - 1)) * 100)
      : 0
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="green">Jadwal seleksi</Badge>
        <span className="font-display text-base font-extrabold">
          Linimasa CPNS 2026
        </span>
      </div>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed font-medium text-ink/70">
        Delapan tahap dari pendaftaran sampai usul penetapan NIP.
        Tahap yang sedang berjalan disorot, jadi kamu tahu posisi
        seleksi sekarang ada di mana.
      </p>

      {/* Stepper mendatar (desktop): lingkaran ikon berwarna per
          tahap, rel penghubung terisi sampai tahap berjalan. */}
      <div className="relative mt-6 hidden md:block">
        <div
          aria-hidden="true"
          className="absolute top-7 right-[6.25%] left-[6.25%] h-1.5 rounded-full bg-line"
        />
        <div
          aria-hidden="true"
          className="absolute top-7 left-[6.25%] h-1.5 rounded-full bg-primary-500 transition-all"
          style={{
            width: `calc(87.5% * ${persenRel / 100})`,
          }}
        />
        <ol className="relative grid grid-cols-8 gap-1">
          {JADWAL_CPNS_2026.map((t, i) => {
            const Ikon = IKON_TAHAP[i % IKON_TAHAP.length]
            const st = status[i]
            const sorot = st === 'berjalan' || st === 'berikutnya'
            return (
              <li
                key={t.tahap}
                className="flex flex-col items-center px-0.5 text-center"
              >
                <span
                  className={`relative z-10 flex h-14 w-14 items-center justify-center rounded-full text-white ${
                    sorot
                      ? 'ring-4 ring-accent-300 ring-offset-2 ring-offset-white'
                      : ''
                  } ${st === 'lewat' ? 'opacity-60' : ''}`}
                  style={{ backgroundColor: WARNA_TAHAP[i % WARNA_TAHAP.length] }}
                >
                  <Ikon width={24} height={24} />
                </span>
                <span className="mt-2.5 font-display text-[13px] leading-tight font-extrabold">
                  {t.tahap}
                </span>
                <span className="mt-0.5 text-xs leading-tight font-medium text-ink/60">
                  {t.waktu}
                </span>
                {st === 'berjalan' && (
                  <Badge tone="amber" className="mt-1.5">
                    Sedang berjalan
                  </Badge>
                )}
                {st === 'berikutnya' && (
                  <Badge tone="neutral" className="mt-1.5">
                    Berikutnya
                  </Badge>
                )}
              </li>
            )
          })}
        </ol>
      </div>

      {/* Stepper vertikal ringkas (mobile). */}
      <ol className="relative mt-5 flex flex-col gap-4 md:hidden">
        <span
          aria-hidden="true"
          className="absolute top-2 bottom-2 left-[27px] w-1 rounded-full bg-line"
        />
        {JADWAL_CPNS_2026.map((t, i) => {
          const Ikon = IKON_TAHAP[i % IKON_TAHAP.length]
          const st = status[i]
          const sorot = st === 'berjalan' || st === 'berikutnya'
          return (
            <li key={t.tahap} className="relative flex items-center gap-3">
              <span
                className={`relative z-10 flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-white ${
                  sorot
                    ? 'ring-4 ring-accent-300 ring-offset-2 ring-offset-white'
                    : ''
                } ${st === 'lewat' ? 'opacity-60' : ''}`}
                style={{ backgroundColor: WARNA_TAHAP[i % WARNA_TAHAP.length] }}
              >
                <Ikon width={24} height={24} />
              </span>
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-sm font-extrabold">
                    {t.tahap}
                  </span>
                  {st === 'berjalan' && (
                    <Badge tone="amber">Sedang berjalan</Badge>
                  )}
                  {st === 'berikutnya' && (
                    <Badge tone="neutral">Berikutnya</Badge>
                  )}
                </span>
                <span className="mt-0.5 block text-sm font-medium text-ink/60">
                  {t.waktu}
                </span>
              </span>
            </li>
          )
        })}
      </ol>

      <p className="mt-5 text-xs leading-relaxed text-ink/50">
        Sumber: Surat Kepala BKN No. 7758/B-KS.04.01/SD/K/2026.
        Jadwal bisa berubah sewaktu-waktu mengikuti keputusan BKN
        dan instansi, jadi selalu cocokkan dengan pengumuman resmi
        di portal SSCASN.
      </p>
    </Card>
  )
}

/* --- panel Dokumen & Instansi -------------------------------------- */

const WARNA_INISIAL = [
  'bg-primary-600',
  'bg-tiu',
  'bg-twk',
  'bg-tkp',
  'bg-accent-600',
  'bg-primary-500',
]

function inisialInstansi(nama: string): string {
  const kata = nama.replace(/[^A-Za-z ]/g, '').split(/\s+/).filter(Boolean)
  if (kata.length === 0) return '?'
  if (kata.length === 1) return kata[0].slice(0, 2).toUpperCase()
  return (kata[0][0] + kata[1][0]).toUpperCase()
}

function warnaInstansi(nama: string): string {
  let total = 0
  for (const huruf of nama) total += huruf.charCodeAt(0)
  return WARNA_INISIAL[total % WARNA_INISIAL.length]
}

function PanelDokumenInstansi() {
  const [cariInstansi, setCariInstansi] = useState('')
  const instansiTampil = INSTANSI_CPNS_2026.filter((nama) =>
    nama.toLowerCase().includes(cariInstansi.trim().toLowerCase()),
  )
  return (
    <div className="flex flex-col gap-5">
      {/* Grid dokumen ringkas (v2.27): data + ikon dari komponen
          BagianDokumen, dirender ulang di sini dengan kartu lebih
          kecil 4 per baris desktop supaya tidak makan tempat. */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="green">Dokumen resmi</Badge>
          <span className="font-display text-base font-extrabold">
            Pusat dokumen
          </span>
        </div>
        <p className="mt-2 text-sm leading-relaxed font-medium text-ink/70">
          Tombol di tiap kartu membuka dokumennya langsung di situs
          resmi penerbitnya, bukan halaman depan portalnya. Lolosin
          tidak menyimpan salinan PDF dari situs lain.
        </p>
        <ul
          aria-label="Daftar dokumen resmi"
          className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          {DOKUMEN_RESAMI.map((d) => {
            const Ikon = IKON_DOKUMEN[d.ikon]
            return (
              <li key={d.nama} className="flex">
                <article className="flex w-full flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-soft">
                  <span aria-hidden="true" className={`h-1.5 ${d.aksen}`} />
                  <div className="flex flex-1 flex-col p-3.5">
                    <div className="flex items-start gap-2.5">
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${d.kelasIkon}`}
                      >
                        <Ikon width={18} height={18} />
                      </span>
                      <h3 className="font-display text-sm leading-snug font-extrabold">
                        {d.nama}
                      </h3>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      <Badge tone="green">{d.jenis}</Badge>
                      <Badge tone="neutral">{d.penerbit}</Badge>
                    </div>
                    <p className="mt-2 text-[13px] leading-relaxed font-medium text-ink/70">
                      {d.keterangan}
                    </p>
                    <div className="mt-auto pt-3">
                      <a
                        href={d.url}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Buka dokumen: ${d.nama}`}
                        className="inline-flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-xl bg-primary-600 px-3 py-2.5 text-sm font-extrabold text-white transition hover:bg-primary-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
                      >
                        Buka dokumen
                        <ChevronRightIcon width={14} height={14} />
                      </a>
                    </div>
                  </div>
                </article>
              </li>
            )
          })}
        </ul>
        <p className="mt-3 text-xs leading-relaxed text-ink/50">
          Pengumuman instansi lain mengikuti portal resmi instansi
          masing-masing. Satu-satunya portal pendaftaran adalah
          sscasn.bkn.go.id.
        </p>
      </Card>

      {/* Daftar instansi: kartu kecil yang bisa dicari, BUKAN teks
          memanjang. Klik kartu membuka Formasi dengan instansi itu
          terpilih sebagai filter. */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="green">Instansi</Badge>
          <span className="font-display text-base font-extrabold">
            Instansi yang membuka formasi
          </span>
        </div>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed font-medium text-ink/70">
          {INSTANSI_CPNS_2026.length} instansi pada lampiran surat
          BKN. Ketuk kartunya untuk melihat formasinya di halaman
          Formasi.
        </p>
        <div className="relative mt-3 max-w-md">
          <input
            id="info-cari-instansi"
            type="text"
            value={cariInstansi}
            onChange={(e) => setCariInstansi(e.target.value)}
            placeholder="Cari instansi, mis. Kemenkeu"
            aria-label="Cari instansi"
            className="min-h-[48px] w-full rounded-xl border border-line bg-white pr-11 pl-4 text-base font-medium text-ink placeholder:text-ink/40 focus:border-primary-400 focus:outline-none"
          />
          {cariInstansi !== '' && (
            <button
              type="button"
              aria-label="Bersihkan pencarian instansi"
              onClick={() => setCariInstansi('')}
              className="absolute top-1/2 right-1.5 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-ink/50 hover:text-ink"
            >
              <XIcon width={18} height={18} />
            </button>
          )}
        </div>
        <p className="mt-3 text-sm font-bold text-ink/60" role="status">
          Menampilkan {instansiTampil.length} dari{' '}
          {INSTANSI_CPNS_2026.length} instansi
        </p>
        {instansiTampil.length === 0 ? (
          <p className="mt-3 text-sm leading-relaxed font-medium text-ink/70">
            Tidak ada instansi yang cocok dengan kata carimu. Coba
            kata lain, misalnya nama singkatannya.
          </p>
        ) : (
          <ul
            aria-label="Daftar instansi pembuka formasi"
            className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
          >
            {instansiTampil.map((nama) => (
              <li key={nama} className="flex">
                <Link
                  to={`/formasi?instansi=${encodeURIComponent(nama)}`}
                  aria-label={`Lihat formasi ${nama}`}
                  className="flex min-h-[48px] w-full items-center gap-3 rounded-2xl border border-line bg-white p-3 shadow-soft transition hover:border-primary-300"
                >
                  <span
                    aria-hidden="true"
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl font-display text-sm font-extrabold text-white ${warnaInstansi(nama)}`}
                  >
                    {inisialInstansi(nama)}
                  </span>
                  <span className="min-w-0 flex-1 font-display text-sm leading-snug font-extrabold">
                    {nama}
                  </span>
                  <ChevronRightIcon
                    width={16}
                    height={16}
                    className="shrink-0 text-primary-700"
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

/* --- panel Panduan Gaji --------------------------------------------- */

function PanelPanduanGaji() {
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="green">Panduan gaji</Badge>
        <span className="font-display text-base font-extrabold">
          Cara membaca gaji di SSCASN
        </span>
      </div>
      <div className="mt-3">
        <IsiPanduanGaji />
      </div>
    </Card>
  )
}

/* --- panel Aturan Penting ------------------------------------------- */

const ATURAN_PENTING: {
  judul: string
  isi: string
  sumber: string
}[] = [
  {
    judul: 'Mengundurkan diri setelah lulus? Dilarang melamar 2 tahun',
    isi: 'Peserta yang sudah dinyatakan lulus tahap akhir dan/atau mendapat NIP lalu mengundurkan diri dilarang melamar seleksi CASN selama 2 tahun anggaran berikutnya.',
    sumber: 'PermenPANRB No. 6 Tahun 2024',
  },
  {
    judul: 'BPKP: ikatan dinas 5 tahun, denda Rp50 juta',
    isi: 'Peserta yang lulus di BPKP terikat masa mengabdi 5 tahun. Mengundurkan diri sebelum masa ikatan selesai dikenai denda Rp50 juta.',
    sumber: 'Pengumuman BPKP No. KP.00.01/PENG-2/SU/02/2026',
  },
  {
    judul: 'BPK: 8 tahun mengabdi di wilayah timur',
    isi: 'Pelamar BPK untuk kelompok wilayah timur wajib mengabdi 8 tahun di wilayah timur setelah diterima.',
    sumber: 'Pengumuman BPK No. 01/B/S.Peng/SETJEN/KPG.02.01/11/2026',
  },
  {
    judul: 'Hanya boleh memilih 1 formasi',
    isi: 'Satu peserta hanya boleh memilih satu instansi dan satu jabatan. Pilihan tidak bisa diganti setelah pendaftaran dikirim, jadi putuskan dengan matang.',
    sumber: 'Ketentuan pendaftaran SSCASN BKN',
  },
  {
    judul: 'Yang diunggah transkrip nilai, bukan ijazah',
    isi: 'Dokumen pendidikan yang wajib diunggah saat pendaftaran adalah transkrip nilai. Siapkan berkasnya dari sekarang supaya tidak terburu-buru saat pendaftaran dibuka.',
    sumber: 'Ketentuan pendaftaran SSCASN BKN',
  },
  {
    judul: 'Nilai ambang batas SKD 2026',
    isi: 'TWK minimal 65, TIU minimal 80, TKP minimal 166. Ketiganya harus terpenuhi sekaligus supaya kamu lolos ambang batas SKD.',
    sumber: 'KepmenPANRB No. 674 Tahun 2026',
  },
]

function PanelAturanPenting() {
  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-2xl text-sm leading-relaxed font-medium text-ink/70">
        Hal-hal yang sering kelewat dibaca padahal akibatnya besar.
        Baca sebelum mendaftar, terutama bagian ikatan dinas dan
        sanksi mengundurkan diri.
      </p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {ATURAN_PENTING.map((a) => (
          <li key={a.judul} className="flex">
            <article className="flex w-full flex-col rounded-2xl border border-line bg-white p-4 shadow-soft">
              <h3 className="font-display text-[15px] leading-snug font-extrabold">
                {a.judul}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed font-medium text-ink/70">
                {a.isi}
              </p>
              <p className="mt-auto pt-3">
                <Badge tone="amber">Sumber: {a.sumber}</Badge>
              </p>
            </article>
          </li>
        ))}
      </ul>
      <p className="text-xs leading-relaxed text-ink/50">
        Aturan khusus instansi lain mengikuti pengumuman resmi
        instansi masing-masing. Selalu baca lampiran pengumumannya
        baik-baik sebelum mendaftar.
      </p>
    </div>
  )
}

/* --- halaman -------------------------------------------------------- */

export function InfoCpnsPage() {
  const [tab, setTab] = useState<KunciTab>('jadwal')
  return (
    <div className="flex flex-col gap-5">
      <StickyBackButton to="/" />

      <header className="flex items-start gap-3.5">
        <Mascot mood="semangat" size={72} className="shrink-0" />
        <div>
          <p className="kicker">semua info cpns 2026</p>
          <h1 className="mt-1 font-display text-3xl font-extrabold">
            Info CPNS 2026
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink/60">
            Jadwal seleksi, dokumen resmi, daftar instansi, panduan
            membaca gaji, dan aturan penting, dirangkum di satu
            halaman. Pilih tabnya, tidak perlu scroll panjang.
          </p>
        </div>
      </header>

      <div
        role="group"
        aria-label="Bagian halaman info CPNS"
        className="flex flex-wrap items-center gap-1 self-start rounded-xl border border-line bg-white p-1"
      >
        {TAB_INFO.map((t) => (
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

      {tab === 'jadwal' && <PanelJadwal />}
      {tab === 'dokumen' && <PanelDokumenInstansi />}
      {tab === 'gaji' && <PanelPanduanGaji />}
      {tab === 'aturan' && <PanelAturanPenting />}
    </div>
  )
}
