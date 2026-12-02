import { useState, type SVGProps } from 'react'
import { Badge } from './ui/Badge'
import { Card } from './ui/Card'
import { Mascot } from './Mascot'
import { ChevronRightIcon } from './icons'
import { formatGajiLengkap } from '../data/formasi'

/* ------------------------------------------------------------------ */
/* Tab Dokumen & Panduan (v2.18, dipindah jadi komponen tersendiri   */
/* di v2.26 revisi 1 supaya halaman Info CPNS (v2.27) tinggal         */
/* mengangkatnya): pusat dokumen resmi, penjelasan cara membaca       */
/* gaji, dan aturan khusus. Semua tautan dokumen mengarah keluar ke   */
/* situs resminya; tidak ada PDF agregator yang di-host di sini.      */
/*                                                                    */
/* Revisi 1: tautan kartu mengarah ke DOKUMENNYA langsung (berkas     */
/* PDF resmi atau halaman pengumuman resminya), bukan beranda         */
/* portal. Tiap URL diverifikasi dengan curl dari VM pada             */
/* 1 Des 2026; rincian verifikasi ada di laporan build v2.26.         */
/* ------------------------------------------------------------------ */

/** Ikon garis pola aplikasi (24 viewBox, stroke 2) untuk kartu
 * dokumen: berkas, surat, daftar, dan pengumuman. */
function IkonBerkas(props: SVGProps<SVGSVGElement>) {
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
      <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
      <path d="M14 2v4a2 2 0 0 0 2 2h4" />
      <path d="M10 9H8" />
      <path d="M16 13H8" />
      <path d="M16 17H8" />
    </svg>
  )
}

function IkonSurat(props: SVGProps<SVGSVGElement>) {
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
      <rect width="20" height="16" x="2" y="4" rx="2" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    </svg>
  )
}

function IkonDaftar(props: SVGProps<SVGSVGElement>) {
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
      <path d="M8 6h13" />
      <path d="M8 12h13" />
      <path d="M8 18h13" />
      <path d="M3.5 6h.01" />
      <path d="M3.5 12h.01" />
      <path d="M3.5 18h.01" />
    </svg>
  )
}

function IkonPengumuman(props: SVGProps<SVGSVGElement>) {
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
      <path d="m3 11 18-5v12L3 14v-3z" />
      <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
    </svg>
  )
}

export const IKON_DOKUMEN = {
  berkas: IkonBerkas,
  surat: IkonSurat,
  daftar: IkonDaftar,
  pengumuman: IkonPengumuman,
} as const

export const DOKUMEN_RESAMI: {
  nama: string
  /** Chip metadata: jenis dokumen. */
  jenis: string
  /** Chip metadata: instansi penerbit. */
  penerbit: string
  keterangan: string
  url: string
  /** Label tujuan di atas tombol: berkas/halaman yang benar-benar
   * dibuka tombolnya, bukan lagi sekadar nama domain portal. */
  labelTujuan: string
  ikon: keyof typeof IKON_DOKUMEN
  /** Strip aksen atas kartu, berbeda per dokumen mengikuti palet
   * aplikasi (sama seperti strip kartu materi per subtes). */
  aksen: string
  /** Warna cakram ikon di kepala kartu. */
  kelasIkon: string
}[] = [
  {
    nama: 'KepmenPANRB No. 674 Tahun 2026',
    jenis: 'Keputusan Menteri',
    penerbit: 'Kementerian PANRB',
    keterangan:
      'Mekanisme seleksi pengadaan PNS dan nilai ambang batas SKD Tahun Anggaran 2026. Tombol di bawah langsung membuka berkas PDF resminya di JDIH Kementerian PANRB.',
    url: 'https://data-jdih.menpan.go.id/dokumen/2026kepmenpanrb674.pdf',
    labelTujuan: 'Berkas PDF: 2026kepmenpanrb674.pdf di JDIH KemenPANRB',
    ikon: 'berkas',
    aksen: 'bg-primary-600',
    kelasIkon: 'bg-primary-100 text-primary-700',
  },
  {
    nama: 'Surat Kepala BKN No. 7758/B-KS.04.01/SD/K/2026',
    jenis: 'Surat Kepala BKN',
    penerbit: 'BKN',
    keterangan:
      'Jadwal seleksi pengadaan CPNS Tahun Anggaran 2026, 27 tahap dari pengumuman sampai usul penetapan NIP. Berkas suratnya diterbitkan BKN untuk instansi; linimasa resminya tampil di beranda portal SSCASN.',
    url: 'https://sscasn.bkn.go.id',
    labelTujuan: 'Linimasa resmi di beranda portal SSCASN',
    ikon: 'surat',
    aksen: 'bg-tiu',
    kelasIkon: 'bg-tiu-soft text-tiu',
  },
  {
    nama: 'Daftar Formasi SSCASN',
    jenis: 'Daftar formasi',
    penerbit: 'BKN (SSCASN)',
    keterangan:
      'Daftar formasi resmi yang bisa dilamar, langsung dari portal SSCASN BKN.',
    url: 'https://sscasn.bkn.go.id/daftar-formasi/',
    labelTujuan: 'Halaman daftar formasi di SSCASN',
    ikon: 'daftar',
    aksen: 'bg-accent-500',
    kelasIkon: 'bg-accent-100 text-accent-700',
  },
  {
    nama: 'Pengumuman Rekrutmen CPNS BPK 2026',
    jenis: 'Pengumuman rekrutmen',
    penerbit: 'BPK',
    keterangan:
      'Pengumuman pengadaan CPNS pada Pelaksana BPK No. 01/B/S.Peng/SETJEN/KPG.02.01/11/2026, lengkap dengan rincian formasinya. Tombol di bawah langsung membuka berkas PDF resminya.',
    url: 'https://rekrutmen-asn.bpk.go.id/wp-content/uploads/2026/11/1-S.Peng-Pengumuman-Tentang-Pengadaan-Calon-Pegawai-Negeri-Sipil-Pada-Pelaksana-Badan-Pemeriksa-Keuangan-TA-2026.pdf',
    labelTujuan: 'Berkas PDF pengumuman di portal rekrutmen BPK',
    ikon: 'pengumuman',
    aksen: 'bg-tkp',
    kelasIkon: 'bg-tkp-soft text-tkp',
  },
  {
    nama: 'Pengumuman Rekrutmen CPNS BPKP 2026',
    jenis: 'Pengumuman rekrutmen',
    penerbit: 'BPKP',
    keterangan:
      'Pengumuman pengadaan CPNS BPKP No. KP.00.01/PENG-2/SU/02/2026: 2.007 formasi untuk 10 jabatan. Tombol di bawah membuka halaman pengumuman resminya di situs BPKP.',
    url: 'https://www.bpkp.go.id/id/pengumuman/X69D/pengumuman-seleksi-cpns-bpkp-ta-2026',
    labelTujuan: 'Halaman pengumuman resmi di situs BPKP',
    ikon: 'pengumuman',
    aksen: 'bg-twk',
    kelasIkon: 'bg-twk-soft text-twk',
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

/** Isi panduan membaca gaji (v2.18), dipakai bersama oleh kartu
 * lipat di tab Dokumen dan modal dari shortcut di tab Cari Formasi
 * (v2.26). Isinya satu sumber supaya tidak ada dua versi. Diekspor
 * terpisah (v2.26 revisi 1) supaya halaman Info CPNS (v2.27) bisa
 * memakainya ulang. */
export function IsiPanduanGaji() {
  const subtotalIlustrasi = ILUSTRASI_GAJI_S1.reduce(
    (a, b) => a + (b.nilai ?? 0),
    0,
  )
  return (
    <div className="flex flex-col gap-3 text-sm leading-relaxed font-medium text-ink/70">
      <p>
        Angka penghasilan di SSCASN selalu ditulis sebagai rentang,
        bukan satu angka pasti. Alasannya, penghasilan PNS terdiri
        dari banyak komponen dan sebagian komponen nilainya berbeda
        di tiap instansi. Bagian ini membantumu membaca rentang itu.
      </p>
      <p>
        <span className="font-extrabold text-ink">
          Komponen yang sama di seluruh Indonesia:
        </span>{' '}
        gaji pokok, uang makan, tunjangan keluarga, dan tunjangan
        beras. Keempatnya diatur pusat dengan angka yang sama untuk
        semua instansi.
      </p>
      <p>
        <span className="font-extrabold text-ink">
          Komponen yang berbeda per instansi:
        </span>{' '}
        tunjangan kinerja (di daerah disebut TPP) dan tunjangan
        jabatan. Dua komponen inilah penyebab rentang gaji bisa lebar
        dan berbeda jauh antar instansi untuk jabatan yang mirip.
      </p>
      <div>
        <p className="font-extrabold text-ink">
          Gaji pokok masa kerja 0 tahun (PP No. 5 Tahun 2024):
        </p>
        <ul className="mt-1 list-disc pl-5">
          <li>
            Golongan II/c (lulusan D3): {formatGajiLengkap(2485900)}{' '}
            per bulan
          </li>
          <li>
            Golongan III/a (lulusan S1 atau D4):{' '}
            {formatGajiLengkap(2785700)} per bulan
          </li>
          <li>
            Golongan III/b (lulusan S2): {formatGajiLengkap(2903600)}{' '}
            per bulan
          </li>
        </ul>
      </div>
      <p>
        <span className="font-extrabold text-ink">Uang makan:</span>{' '}
        golongan III menerima {formatGajiLengkap(37000)} per hari
        masuk kerja (PMK No. 32 Tahun 2025), dibayar kumulatif tiap
        bulan mengikuti daftar hadir.
      </p>
      <p>
        <span className="font-extrabold text-ink">
          Tunjangan keluarga dan beras:
        </span>{' '}
        pasangan mendapat 10% dari gaji pokok, tiap anak 2% dari gaji
        pokok untuk maksimal 2 anak. Tunjangan beras sebesar{' '}
        {formatGajiLengkap(7242)} per kg, sebanyak 10 kg per orang
        dalam keluarga.
      </p>
      <p>
        <span className="font-extrabold text-ink">
          Kenapa rentangnya lebar?
        </span>{' '}
        Batas bawah rentang umumnya dihitung dari masa CPNS, saat
        gaji pokok baru dibayar 80%, sedangkan batas atas adalah masa
        PNS penuh. Selisihnya makin besar karena tunjangan kinerja
        mengikuti kelas jabatan: formasi ahli pertama umumnya masuk
        kelas jabatan 8 saat sudah PNS dan kelas 7 saat masih CPNS.
        Sebagai gambaran, tunjangan kinerja kelas 8 menurut peraturan
        resminya: BPK {formatGajiLengkap(7523000)}, BPKP{' '}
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
          Saat masih CPNS, gaji pokok pada ilustrasi di atas dibayar
          80% dulu, yaitu {formatGajiLengkap(2228560)}. Ilustrasi ini
          hanya susunan komponen, bukan janji gaji bersih: belum
          termasuk potongan seperti pajak dan iuran, dan angka
          pastinya mengikuti instansi tempatmu diterima.
        </p>
      </div>
      <p className="text-xs leading-relaxed text-ink/50">
        Catatan: angka gaji pada kartu formasi tetap angka resmi dari
        SSCASN. Bagian ini hanya alat bantu untuk membaca angka itu,
        bukan pengganti pengumuman resmi instansi.
      </p>
    </div>
  )
}

export function BagianDokumen() {
  const [bukaGaji, setBukaGaji] = useState(false)
  return (
    <div className="flex flex-col gap-5">
      {/* Kepala tab Dokumen & Panduan (v2.26 revisi 1): Osi ikut
          menyapa supaya tab ini tidak terasa seperti halaman arsip
          polos. */}
      <div className="flex items-center gap-3.5">
        <Mascot mood="kagum" size={56} className="shrink-0" />
        <div>
          <h2 className="font-display text-xl font-extrabold">
            Dokumen &amp; Panduan
          </h2>
          <p className="mt-0.5 max-w-2xl text-sm leading-relaxed text-ink/60">
            Dokumen resmi langsung dari berkas penerbitnya, panduan
            membaca gaji, dan aturan khusus yang perlu kamu tahu
            sebelum mendaftar.
          </p>
        </div>
      </div>

      {/* Pusat dokumen: tautan keluar ke dokumen resminya langsung.
          Revisi 1: kartu mengikuti standar kartu materi (strip
          aksen per jenis dokumen, ikon, chip metadata, deskripsi,
          tombol "Buka dokumen" eksplisit). Revisi 2 (koreksi
          Dhinda): grid kolom tetap, semua kartu sama lebar termasuk
          kartu terakhir; pendekatan kartu melebar dibatalkan. */}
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
          tidak menyimpan salinan PDF dari situs lain, jadi yang kamu
          baca selalu versi resmi instansi penerbitnya.
        </p>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {DOKUMEN_RESAMI.map((d) => {
            const Ikon = IKON_DOKUMEN[d.ikon]
            return (
              <li
                key={d.nama}
                className="flex"
              >
                <article className="flex w-full flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-soft">
                  <span
                    aria-hidden="true"
                    className={`h-1.5 ${d.aksen}`}
                  />
                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-start gap-3">
                      <span
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${d.kelasIkon}`}
                      >
                        <Ikon width={20} height={20} />
                      </span>
                      <h3 className="font-display text-[15px] leading-snug font-extrabold">
                        {d.nama}
                      </h3>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <Badge tone="green">{d.jenis}</Badge>
                      <Badge tone="neutral">{d.penerbit}</Badge>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed font-medium text-ink/70">
                      {d.keterangan}
                    </p>
                    <div className="mt-auto pt-3">
                      <p className="text-xs font-bold text-ink/50">
                        {d.labelTujuan}
                      </p>
                      <a
                        href={d.url}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Buka dokumen: ${d.nama}`}
                        className="mt-2 inline-flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-extrabold text-white transition hover:bg-primary-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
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
          <div className="mt-3">
            <IsiPanduanGaji />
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
