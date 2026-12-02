/**
 * Data Info CPNS 2026 (v2.26 revisi 1): jadwal ringkas seleksi dan
 * daftar instansi pembuka formasi. Dipindah dari FormasiPage ke
 * file data tersendiri supaya halaman Info CPNS (paket v2.27)
 * mengimpornya dari sini; halaman Formasi tidak lagi menampilkannya
 * karena halaman Formasi langsung mulai dari daftar formasi.
 */

/** Jadwal ringkas CPNS 2026 dari surat BKN yang beredar (lihat
 * catatan sumber di halaman Info CPNS). */
export const JADWAL_CPNS_2026 = [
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
export const INSTANSI_CPNS_2026 = [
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
