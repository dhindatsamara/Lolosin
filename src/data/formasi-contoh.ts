/**
 * Data CONTOH formasi CPNS untuk menu browser formasi (v2.3, beta).
 *
 * INI BUKAN DATA RESMI. Rincian formasi CPNS 2026 belum diumumkan BKN
 * saat file ini ditulis (2026-11-15); portal SSCASN saat itu hanya
 * menampilkan Seleksi Sekolah Kedinasan 2026. Data di bawah ini dibuat
 * menyerupai struktur tabel formasi SSCASN (instansi, jabatan,
 * kualifikasi, unit penempatan, kuota, rentang penghasilan) supaya
 * pengguna bisa mencoba cara kerja menu: filter wilayah, jurusan,
 * gaji, dan instansi.
 *
 * JALUR PENGGANTIAN DATA RESMI: begitu BKN mengumumkan rincian
 * formasi 2026 di menu Informasi Formasi SSCASN, ganti isi array
 * FORMASI_CONTOH dengan data resmi itu (tidak ada API publik, jadi
 * pengambilan datanya manual per instansi), lalu ubah IS_DATA_CONTOH
 * menjadi false dan hapus banner "Data contoh" di FormasiPage.
 * Skema Formasi di bawah sudah mengikuti kolom tabel SSCASN, jadi
 * tidak perlu mengubah komponen.
 *
 * PEMBARUAN v2.15.8 (26 Nov 2026): jalur di atas tergantikan. Halaman
 * Daftar Formasi SSCASN ternyata mengambil datanya dari API JSON
 * publik BKN (api-rekrutmen.bkn.go.id/portal/api/spf), jadi sekarang
 * ada scripts/fetch-formasi.mjs yang mengambil + memetakan data resmi
 * ke berkas-berkas chunk src/data/formasi/formasi-2026-<nn>.json
 * (plus manifes src/data/formasi-index.json), dan src/data/formasi.ts
 * memuat + menggabungkannya sebagai data resmi (chunk terpisah)
 * dengan FORMASI_CONTOH di file ini sebagai cadangan selama data
 * resmi belum terbit. Status contoh kini ditentukan loader di
 * formasi.ts; IS_DATA_CONTOH di bawah hanya dipertahankan untuk
 * kompatibilitas.
 *
 * PEMBARUAN v2.17 (1 Des 2026): skema direstruktur. Satu objek
 * Formasi = satu baris resmi dengan kuotanya sendiri, dan
 * kualifikasi menjadi array string (satu elemen per alternatif).
 * Baris contoh di bawah sudah dikelompokkan dengan kunci
 * instansi+jabatan+unitPenempatan+jenisFormasi; hasilnya tetap 34
 * objek karena tidak ada dua baris contoh yang berbagi kunci yang
 * sama (tiap objek berkualifikasi satu elemen).
 *
 * Rentang gaji di sini adalah angka CONTOH yang realistis untuk
 * CPNS (gaji pokok + tunjangan, bervariasi per instansi dan golongan),
 * bukan angka resmi dari pengumuman instansi mana pun.
 */

export type JenisInstansi = 'pusat' | 'daerah'

export interface Formasi {
  id: string
  instansi: string
  jabatan: string
  /** Daftar kualifikasi yang diterima formasi ini, satu elemen per
   * alternatif (jenjang + jurusan, mis. "S1 Akuntansi"). Satu objek
   * Formasi mewakili satu baris resmi; alternatif kualifikasi TIDAK
   * lagi dipecah menjadi baris terpisah (restruktur v2.17). */
  kualifikasi: string[]
  /** Satuan kerja penempatan. */
  unitPenempatan: string
  provinsi: string
  kotaKab: string
  kuota: number
  /** Batas bawah rentang penghasilan resmi (rupiah per bulan).
   * Opsional: tidak semua pengumuman mencantumkan penghasilan;
   * kosong berarti tidak diumumkan, bukan nol. */
  gajiMin?: number
  /** Batas atas rentang penghasilan resmi (rupiah per bulan). */
  gajiMax?: number
  jenisInstansi: JenisInstansi
  /** Jenis formasi dari SSCASN, mis. "UMUM" atau "CUM LAUDE".
   * Opsional; data contoh tidak mengisinya. */
  jenisFormasi?: string
  /** Asal baris data: "api" (API SSCASN) atau "pdf-resmi" (parse PDF
   * pengumuman resmi instansi). Opsional; data contoh tidak mengisinya. */
  sumber?: string
}

/** Penanda data contoh. Ubah ke false saat data resmi sudah masuk. */
export const IS_DATA_CONTOH = true

/** Satu-satunya portal resmi seleksi CPNS. */
export const SSCASN_URL = 'https://sscasn.bkn.go.id'

export const FORMASI_CONTOH: Formasi[] = [
  {
    id: 'contoh-01',
    instansi: 'Kementerian Keuangan',
    jabatan: 'Analis Anggaran Ahli Pertama',
    kualifikasi: ['S1 Akuntansi'],
    unitPenempatan: 'Direktorat Jenderal Anggaran',
    provinsi: 'DKI Jakarta',
    kotaKab: 'Jakarta Pusat',
    kuota: 120,
    gajiMin: 6200000,
    gajiMax: 9100000,
    jenisInstansi: 'pusat',
  },
  {
    id: 'contoh-02',
    instansi: 'Kementerian Keuangan',
    jabatan: 'Pranata Keuangan APBN Terampil',
    kualifikasi: ['D3 Akuntansi'],
    unitPenempatan: 'Kantor Pelayanan Perbendaharaan Negara Jakarta',
    provinsi: 'DKI Jakarta',
    kotaKab: 'Jakarta Selatan',
    kuota: 85,
    gajiMin: 4800000,
    gajiMax: 7200000,
    jenisInstansi: 'pusat',
  },
  {
    id: 'contoh-03',
    instansi: 'Kementerian Keuangan',
    jabatan: 'Analis Kebijakan Ahli Pertama',
    kualifikasi: ['S1 Ekonomi'],
    unitPenempatan: 'Badan Kebijakan Fiskal',
    provinsi: 'DKI Jakarta',
    kotaKab: 'Jakarta Pusat',
    kuota: 45,
    gajiMin: 6200000,
    gajiMax: 9100000,
    jenisInstansi: 'pusat',
  },
  {
    id: 'contoh-04',
    instansi: 'Mahkamah Agung',
    jabatan: 'Analis Perkara Peradilan Ahli Pertama',
    kualifikasi: ['S1 Hukum'],
    unitPenempatan: 'Kepaniteraan Mahkamah Agung',
    provinsi: 'DKI Jakarta',
    kotaKab: 'Jakarta Pusat',
    kuota: 150,
    gajiMin: 5800000,
    gajiMax: 8400000,
    jenisInstansi: 'pusat',
  },
  {
    id: 'contoh-05',
    instansi: 'Mahkamah Agung',
    jabatan: 'Pengelola Perkara',
    kualifikasi: ['D3 Administrasi'],
    unitPenempatan: 'Pengadilan Negeri Surabaya',
    provinsi: 'Jawa Timur',
    kotaKab: 'Surabaya',
    kuota: 60,
    gajiMin: 4500000,
    gajiMax: 6800000,
    jenisInstansi: 'pusat',
  },
  {
    id: 'contoh-06',
    instansi: 'Mahkamah Agung',
    jabatan: 'Analis Perkara Peradilan Ahli Pertama',
    kualifikasi: ['S1 Hukum'],
    unitPenempatan: 'Pengadilan Negeri Mataram',
    provinsi: 'Nusa Tenggara Barat',
    kotaKab: 'Mataram',
    kuota: 12,
    gajiMin: 5800000,
    gajiMax: 8400000,
    jenisInstansi: 'pusat',
  },
  {
    id: 'contoh-07',
    instansi: 'Kementerian Pendidikan Tinggi, Sains, dan Teknologi',
    jabatan: 'Analis Kebijakan Ahli Pertama',
    kualifikasi: ['S1 Pendidikan'],
    unitPenempatan: 'Sekretariat Jenderal',
    provinsi: 'DKI Jakarta',
    kotaKab: 'Jakarta Pusat',
    kuota: 70,
    gajiMin: 5100000,
    gajiMax: 7500000,
    jenisInstansi: 'pusat',
  },
  {
    id: 'contoh-08',
    instansi: 'Kementerian Pendidikan Tinggi, Sains, dan Teknologi',
    jabatan: 'Pranata Laboratorium Pendidikan Terampil',
    kualifikasi: ['D3 Kimia'],
    unitPenempatan: 'Institut Teknologi Bandung',
    provinsi: 'Jawa Barat',
    kotaKab: 'Bandung',
    kuota: 30,
    gajiMin: 4200000,
    gajiMax: 6100000,
    jenisInstansi: 'pusat',
  },
  {
    id: 'contoh-09',
    instansi: 'Kementerian Kesehatan',
    jabatan: 'Dokter Ahli Pertama',
    kualifikasi: ['Profesi Dokter'],
    unitPenempatan: 'RSUP Nasional Dr. Cipto Mangunkusumo',
    provinsi: 'DKI Jakarta',
    kotaKab: 'Jakarta Pusat',
    kuota: 90,
    gajiMin: 6500000,
    gajiMax: 10200000,
    jenisInstansi: 'pusat',
  },
  {
    id: 'contoh-10',
    instansi: 'Kementerian Kesehatan',
    jabatan: 'Perawat Terampil',
    kualifikasi: ['D3 Keperawatan'],
    unitPenempatan: 'RSUP Dr. Wahidin Sudirohusodo',
    provinsi: 'Sulawesi Selatan',
    kotaKab: 'Makassar',
    kuota: 75,
    gajiMin: 4600000,
    gajiMax: 6900000,
    jenisInstansi: 'pusat',
  },
  {
    id: 'contoh-11',
    instansi: 'Kementerian Kesehatan',
    jabatan: 'Apoteker Ahli Pertama',
    kualifikasi: ['Profesi Apoteker'],
    unitPenempatan: 'RSUP Dr. Kariadi',
    provinsi: 'Jawa Tengah',
    kotaKab: 'Semarang',
    kuota: 25,
    gajiMin: 5400000,
    gajiMax: 7800000,
    jenisInstansi: 'pusat',
  },
  {
    id: 'contoh-12',
    instansi: 'Badan Kepegawaian Negara',
    jabatan: 'Analis SDM Aparatur Ahli Pertama',
    kualifikasi: ['S1 Administrasi Negara'],
    unitPenempatan: 'Kantor Regional I BKN Yogyakarta',
    provinsi: 'DI Yogyakarta',
    kotaKab: 'Yogyakarta',
    kuota: 40,
    gajiMin: 5200000,
    gajiMax: 7600000,
    jenisInstansi: 'pusat',
  },
  {
    id: 'contoh-13',
    instansi: 'Kementerian Pendayagunaan Aparatur Negara dan Reformasi Birokrasi',
    jabatan: 'Analis Kebijakan Ahli Pertama',
    kualifikasi: ['S1 Ilmu Pemerintahan'],
    unitPenempatan: 'Deputi Bidang Reformasi Birokrasi',
    provinsi: 'DKI Jakarta',
    kotaKab: 'Jakarta Selatan',
    kuota: 35,
    gajiMin: 5200000,
    gajiMax: 7600000,
    jenisInstansi: 'pusat',
  },
  {
    id: 'contoh-14',
    instansi: 'Kepolisian Negara Republik Indonesia',
    jabatan: 'Analis Kebijakan Ahli Pertama',
    kualifikasi: ['S1 Hukum'],
    unitPenempatan: 'Divisi Humas Polri',
    provinsi: 'DKI Jakarta',
    kotaKab: 'Jakarta Selatan',
    kuota: 50,
    gajiMin: 5500000,
    gajiMax: 8000000,
    jenisInstansi: 'pusat',
  },
  {
    id: 'contoh-15',
    instansi: 'Kepolisian Negara Republik Indonesia',
    jabatan: 'Pranata Komputer Ahli Pertama',
    kualifikasi: ['S1 Informatika'],
    unitPenempatan: 'Divisi Teknologi Informasi dan Komunikasi',
    provinsi: 'DKI Jakarta',
    kotaKab: 'Jakarta Selatan',
    kuota: 30,
    gajiMin: 5500000,
    gajiMax: 8000000,
    jenisInstansi: 'pusat',
  },
  {
    id: 'contoh-16',
    instansi: 'Kejaksaan Agung',
    jabatan: 'Jaksa Ahli Pertama',
    kualifikasi: ['S1 Hukum'],
    unitPenempatan: 'Kejaksaan Tinggi DKI Jakarta',
    provinsi: 'DKI Jakarta',
    kotaKab: 'Jakarta Selatan',
    kuota: 100,
    gajiMin: 6000000,
    gajiMax: 9500000,
    jenisInstansi: 'pusat',
  },
  {
    id: 'contoh-17',
    instansi: 'Kejaksaan Agung',
    jabatan: 'Pengelola Penanganan Perkara',
    kualifikasi: ['D3 Hukum'],
    unitPenempatan: 'Kejaksaan Negeri Medan',
    provinsi: 'Sumatera Utara',
    kotaKab: 'Medan',
    kuota: 45,
    gajiMin: 4400000,
    gajiMax: 6500000,
    jenisInstansi: 'pusat',
  },
  {
    id: 'contoh-18',
    instansi: 'Kementerian Komunikasi dan Digital',
    jabatan: 'Pranata Komputer Ahli Pertama',
    kualifikasi: ['S1 Informatika'],
    unitPenempatan: 'Direktorat Jenderal Aplikasi Informatika',
    provinsi: 'DKI Jakarta',
    kotaKab: 'Jakarta Pusat',
    kuota: 55,
    gajiMin: 5300000,
    gajiMax: 7900000,
    jenisInstansi: 'pusat',
  },
  {
    id: 'contoh-19',
    instansi: 'Kementerian Agraria dan Tata Ruang / BPN',
    jabatan: 'Analis Pertanahan Ahli Pertama',
    kualifikasi: ['S1 Geodesi'],
    unitPenempatan: 'Kantor Pertanahan Kabupaten Sleman',
    provinsi: 'DI Yogyakarta',
    kotaKab: 'Sleman',
    kuota: 40,
    gajiMin: 5000000,
    gajiMax: 7400000,
    jenisInstansi: 'pusat',
  },
  {
    id: 'contoh-20',
    instansi: 'Kementerian Agama',
    jabatan: 'Penghulu Ahli Pertama',
    kualifikasi: ['S1 Hukum Islam'],
    unitPenempatan: 'Kantor Urusan Agama Kecamatan Kebayoran Baru',
    provinsi: 'DKI Jakarta',
    kotaKab: 'Jakarta Selatan',
    kuota: 60,
    gajiMin: 5000000,
    gajiMax: 7300000,
    jenisInstansi: 'pusat',
  },
  {
    id: 'contoh-21',
    instansi: 'Kementerian Agama',
    jabatan: 'Penyuluh Agama Ahli Pertama',
    kualifikasi: ['S1 Komunikasi'],
    unitPenempatan: 'Kantor Kementerian Agama Kota Denpasar',
    provinsi: 'Bali',
    kotaKab: 'Denpasar',
    kuota: 25,
    gajiMin: 4900000,
    gajiMax: 7100000,
    jenisInstansi: 'pusat',
  },
  {
    id: 'contoh-22',
    instansi: 'Kementerian Pekerjaan Umum',
    jabatan: 'Analis Teknik Jalan Ahli Pertama',
    kualifikasi: ['S1 Teknik Sipil'],
    unitPenempatan: 'Balai Besar Pelaksanaan Jalan Nasional Jawa Bali',
    provinsi: 'Jawa Timur',
    kotaKab: 'Surabaya',
    kuota: 45,
    gajiMin: 5300000,
    gajiMax: 7800000,
    jenisInstansi: 'pusat',
  },
  {
    id: 'contoh-23',
    instansi: 'Badan Pusat Statistik',
    jabatan: 'Statistisi Ahli Pertama',
    kualifikasi: ['S1 Statistika'],
    unitPenempatan: 'BPS Provinsi Nusa Tenggara Barat',
    provinsi: 'Nusa Tenggara Barat',
    kotaKab: 'Mataram',
    kuota: 35,
    gajiMin: 5200000,
    gajiMax: 7700000,
    jenisInstansi: 'pusat',
  },
  {
    id: 'contoh-24',
    instansi: 'Pemerintah Provinsi Nusa Tenggara Barat',
    jabatan: 'Analis Kebijakan Ahli Pertama',
    kualifikasi: ['S1 Administrasi Publik'],
    unitPenempatan: 'Badan Perencanaan Pembangunan Daerah',
    provinsi: 'Nusa Tenggara Barat',
    kotaKab: 'Mataram',
    kuota: 20,
    gajiMin: 3900000,
    gajiMax: 5600000,
    jenisInstansi: 'daerah',
  },
  {
    id: 'contoh-25',
    instansi: 'Pemerintah Provinsi Nusa Tenggara Barat',
    jabatan: 'Guru Ahli Pertama',
    kualifikasi: ['S1 Pendidikan Matematika'],
    unitPenempatan: 'SMAN 1 Mataram',
    provinsi: 'Nusa Tenggara Barat',
    kotaKab: 'Mataram',
    kuota: 35,
    gajiMin: 3800000,
    gajiMax: 5400000,
    jenisInstansi: 'daerah',
  },
  {
    id: 'contoh-26',
    instansi: 'Pemerintah Provinsi Nusa Tenggara Barat',
    jabatan: 'Perawat Terampil',
    kualifikasi: ['D3 Keperawatan'],
    unitPenempatan: 'RSUD Provinsi NTB',
    provinsi: 'Nusa Tenggara Barat',
    kotaKab: 'Mataram',
    kuota: 15,
    gajiMin: 3700000,
    gajiMax: 5200000,
    jenisInstansi: 'daerah',
  },
  {
    id: 'contoh-27',
    instansi: 'Pemerintah Kabupaten Lombok Barat',
    jabatan: 'Analis Perencanaan Ahli Pertama',
    kualifikasi: ['S1 Ekonomi Pembangunan'],
    unitPenempatan: 'Badan Perencanaan Pembangunan Daerah',
    provinsi: 'Nusa Tenggara Barat',
    kotaKab: 'Gerung',
    kuota: 8,
    gajiMin: 3800000,
    gajiMax: 5300000,
    jenisInstansi: 'daerah',
  },
  {
    id: 'contoh-28',
    instansi: 'Pemerintah Provinsi Jawa Barat',
    jabatan: 'Analis Kebijakan Ahli Pertama',
    kualifikasi: ['S1 Ilmu Pemerintahan'],
    unitPenempatan: 'Biro Organisasi Sekretariat Daerah',
    provinsi: 'Jawa Barat',
    kotaKab: 'Bandung',
    kuota: 30,
    gajiMin: 4000000,
    gajiMax: 5800000,
    jenisInstansi: 'daerah',
  },
  {
    id: 'contoh-29',
    instansi: 'Pemerintah Provinsi Jawa Barat',
    jabatan: 'Guru Ahli Pertama',
    kualifikasi: ['S1 Pendidikan Bahasa Indonesia'],
    unitPenempatan: 'SMAN 3 Bandung',
    provinsi: 'Jawa Barat',
    kotaKab: 'Bandung',
    kuota: 50,
    gajiMin: 3800000,
    gajiMax: 5500000,
    jenisInstansi: 'daerah',
  },
  {
    id: 'contoh-30',
    instansi: 'Pemerintah Provinsi Jawa Timur',
    jabatan: 'Dokter Ahli Pertama',
    kualifikasi: ['Profesi Dokter'],
    unitPenempatan: 'RSUD Dr. Soetomo',
    provinsi: 'Jawa Timur',
    kotaKab: 'Surabaya',
    kuota: 25,
    gajiMin: 4200000,
    gajiMax: 6000000,
    jenisInstansi: 'daerah',
  },
  {
    id: 'contoh-31',
    instansi: 'Pemerintah Provinsi DKI Jakarta',
    jabatan: 'Analis Kebijakan Ahli Pertama',
    kualifikasi: ['S1 Administrasi Negara'],
    unitPenempatan: 'Badan Kepegawaian Daerah',
    provinsi: 'DKI Jakarta',
    kotaKab: 'Jakarta Pusat',
    kuota: 40,
    gajiMin: 4500000,
    gajiMax: 6500000,
    jenisInstansi: 'daerah',
  },
  {
    id: 'contoh-32',
    instansi: 'Pemerintah Provinsi Sulawesi Selatan',
    jabatan: 'Perawat Terampil',
    kualifikasi: ['D3 Keperawatan'],
    unitPenempatan: 'RSUD Labuang Baji',
    provinsi: 'Sulawesi Selatan',
    kotaKab: 'Makassar',
    kuota: 20,
    gajiMin: 3700000,
    gajiMax: 5200000,
    jenisInstansi: 'daerah',
  },
  {
    id: 'contoh-33',
    instansi: 'Pemerintah Kota Yogyakarta',
    jabatan: 'Pranata Komputer Ahli Pertama',
    kualifikasi: ['S1 Informatika'],
    unitPenempatan: 'Dinas Komunikasi Informatika dan Persandian',
    provinsi: 'DI Yogyakarta',
    kotaKab: 'Yogyakarta',
    kuota: 10,
    gajiMin: 3900000,
    gajiMax: 5600000,
    jenisInstansi: 'daerah',
  },
  {
    id: 'contoh-34',
    instansi: 'Pemerintah Provinsi Sumatera Utara',
    jabatan: 'Analis Anggaran Ahli Pertama',
    kualifikasi: ['S1 Akuntansi'],
    unitPenempatan: 'Badan Pengelolaan Keuangan dan Aset Daerah',
    provinsi: 'Sumatera Utara',
    kotaKab: 'Medan',
    kuota: 15,
    gajiMin: 3800000,
    gajiMax: 5400000,
    jenisInstansi: 'daerah',
  },
]

/** Format rupiah singkat: 5100000 jadi "Rp5,1 jt". */
export function formatGajiSingkat(nilai: number): string {
  const juta = nilai / 1_000_000
  const teks = juta.toLocaleString('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  })
  return `Rp${teks} jt`
}

/** Format rupiah lengkap: 5100000 jadi "Rp5.100.000". */
export function formatGajiLengkap(nilai: number): string {
  return `Rp${nilai.toLocaleString('id-ID')}`
}
