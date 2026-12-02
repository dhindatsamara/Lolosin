/**
 * Tips & Trik Osi (v2.20): cara mengerjakan soal SKD yang ditulis
 * sendiri dengan suara Osi, DIPISAH per subtes. Permintaan user:
 * tips TWK, TIU, dan TKP tidak boleh dicampur dalam satu daftar,
 * jadi data ini memang tiga kelompok terpisah dan halaman hanya
 * menampilkan satu kelompok dalam satu waktu.
 *
 * ATURAN KONTEN: semua tips original, tanpa bocoran soal, tanpa
 * statistik palsu, tanpa janji lolos. Angka resmi mengikuti
 * KepmenPANRB Nomor 674 Tahun 2026: SKD 110 soal dalam 100 menit
 * (TWK 30, TIU 35, TKP 45) dengan nilai ambang batas TWK 65,
 * TIU 80, dan TKP 166. Mood 'marah' tidak dipakai di sini: 'marah'
 * hanya untuk streak putus (lihat src/components/Mascot.tsx).
 */
import type { MascotMood } from '../components/Mascot'
import type { Materi } from '../lib/questions'

export interface TipOsi {
  /** Id unik, dipakai sebagai key React. */
  id: string
  /** Judul singkat, satu baris. */
  judul: string
  /** Isi tips, 1 sampai 3 kalimat bahasa Indonesia santai. */
  isi: string
  /** Ekspresi Osi di kartu tips ini. */
  mood: MascotMood
}

export interface SubtesTipsOsi {
  subtes: Materi
  /** Jumlah soal resmi subtes ini di SKD (KepmenPANRB 674/2026). */
  jumlahSoal: number
  /** Skor maksimal subtes (jumlah soal kali 5). */
  skorMaks: number
  /** Nilai ambang batas resmi (KepmenPANRB 674/2026). */
  ambang: number
  /** Kalimat penutup dari Osi di akhir bagian subtes ini. */
  penutup: string
  tips: TipOsi[]
}

export const TIPS_OSI_TWK: SubtesTipsOsi = {
  subtes: 'TWK',
  jumlahSoal: 30,
  skorMaks: 150,
  ambang: 65,
  penutup:
    'TWK itu modalnya ingatan yang rapi dan pemahaman, bukan hafalan semalam. Cicil sedikit tiap hari, nanti pas ujian tinggal panen.',
  tips: [
    {
      id: 'twk-yakin-dulu',
      judul: 'Kerjakan yang paling yakin dulu',
      isi: 'Dari 30 soal TWK, banyak yang murni hafalan dan pemahaman. Jawab dulu yang kamu yakin benar, tandai yang ragu, lalu kembali lagi kalau waktu masih ada. Nilai ambang TWK itu 65 dari 150, jadi kumpulkan dulu poin yang sudah pasti.',
      mood: 'semangat',
    },
    {
      id: 'twk-empat-konsensus',
      judul: 'Kuasai Empat Konsensus Kebangsaan',
      isi: 'Kisi-kisi terbaru memakai istilah Empat Konsensus Kebangsaan: Pancasila, UUD 1945, NKRI, dan Bhinneka Tunggal Ika. Banyak soal TWK berputar di empat hal ini, jadi pastikan kamu paham isi dan contoh penerapan masing-masing.',
      mood: 'kagum',
    },
    {
      id: 'twk-pasal-isi',
      judul: 'Hafalkan isi pasal, bukan cuma nomornya',
      isi: 'Pasal yang sering keluar antara lain Pasal 27, 28, 29, 30, 31, 33, dan 34 UUD 1945. Hubungkan tiap nomor dengan isinya memakai cerita atau jembatan keledai buatanmu sendiri, jauh lebih nempel daripada menghafal nomor secara kering.',
      mood: 'senang',
    },
    {
      id: 'twk-kecuali-bukan',
      judul: 'Lingkari kata kecuali dan bukan',
      isi: 'Soal dengan kata kecuali atau bukan itu pertanyaan terbalik: yang dicari justru pilihan yang tidak termasuk. Baca ulang pertanyaannya sebelum menjawab, karena jebakan ini paling sering menjerat orang yang terburu-buru.',
      mood: 'tekad',
    },
    {
      id: 'twk-eliminasi-kata-kunci',
      judul: 'Eliminasi dari kata kunci soal',
      isi: 'Tiap soal biasanya punya kata kunci, misalnya musyawarah mengarah ke sila keempat dan gotong royong mengarah ke nilai Pancasila. Cocokkan kata kunci itu dengan pilihan jawaban untuk menyingkirkan opsi yang jelas melenceng.',
      mood: 'kagum',
    },
    {
      id: 'twk-kata-mutlak',
      judul: 'Curigai pilihan yang terlalu mutlak',
      isi: 'Pilihan berisi kata selalu, tidak pernah, atau semua patut dicurigai. Pernyataan yang terlalu mutlak sering jadi jebakan, kecuali memang persis bunyi aturan yang kamu hafal.',
      mood: 'tekad',
    },
    {
      id: 'twk-pancasila-pengamalan',
      judul: 'Pancasila diuji lewat pengamalannya',
      isi: 'Soal Pancasila sering berbentuk situasi sehari-hari, lalu kamu diminta menentukan sila yang sesuai. Latih dirimu memasangkan tiap sila dengan contoh perilaku nyata, bukan sekadar menghafal bunyi kelima sila.',
      mood: 'senang',
    },
    {
      id: 'twk-bahasa-indonesia',
      judul: 'Bahasa Indonesia: ejaan dan kalimat efektif',
      isi: 'Untuk soal Bahasa Indonesia, perhatikan ejaan sesuai EYD, tanda baca, dan kata baku. Kalimat efektif itu subjek dan predikatnya jelas, hemat kata, dan tidak bertele-tele, jadi pilihan yang paling ringkas dan jelas biasanya yang dicari.',
      mood: 'senang',
    },
    {
      id: 'twk-garis-waktu',
      judul: 'Sejarah lebih gampang sebagai garis waktu',
      isi: 'Susun peristiwa penting sebagai satu cerita berurutan, misalnya Sumpah Pemuda 1928, lalu Proklamasi 1945, sampai reformasi 1998. Mengingat urutan cerita jauh lebih mudah daripada mengingat tanggal lepas satu per satu.',
      mood: 'kagum',
    },
    {
      id: 'twk-jangan-kosong',
      judul: 'Jangan pernah mengosongkan jawaban',
      isi: 'SKD tidak memakai nilai minus, jadi jawaban kosong itu poin yang terbuang percuma. Kalau sudah mentok, singkirkan pilihan yang paling tidak mungkin lalu pilih tebakanmu yang paling masuk akal.',
      mood: 'semangat',
    },
  ],
}

export const TIPS_OSI_TIU: SubtesTipsOsi = {
  subtes: 'TIU',
  jumlahSoal: 35,
  skorMaks: 175,
  ambang: 80,
  penutup:
    'TIU itu lomba melawan waktu, bukan lomba siapa paling pintar. Tenang, pakai pola, dan berani melewati soal yang alot adalah separuh kemenangan.',
  tips: [
    {
      id: 'tiu-atur-waktu',
      judul: 'Bagi waktu, jangan lebih dari semenit per soal',
      isi: 'Total SKD hanya 100 menit untuk 110 soal, jadi rata-rata tiap soal kurang dari satu menit. TIU berisi 35 soal dengan nilai ambang 80 dari 175, jangan biarkan satu soal hitungan memakan jatah soal lain yang sebenarnya mudah.',
      mood: 'tekad',
    },
    {
      id: 'tiu-jangan-terpaku',
      judul: 'Jangan terpaku di satu soal',
      isi: 'Soal alot dan soal gampang nilainya sama. Kalau dalam waktu sekitar satu menit belum ketemu jalannya, tandai, lewati, dan kembali lagi setelah soal lain beres. Waktu sisa selalu lebih berharga daripada gengsi menaklukkan satu soal.',
      mood: 'semangat',
    },
    {
      id: 'tiu-deret-angka',
      judul: 'Deret angka: cek selisihnya dulu',
      isi: 'Langkah pertama deret angka selalu hitung selisih antarangka. Kalau selisihnya tidak beraturan, coba pola loncat dua larik, pola kali lalu tambah, atau gabungan keduanya. Tulis selisih kecil-kecil di atas deretnya supaya pola cepat terlihat.',
      mood: 'kagum',
    },
    {
      id: 'tiu-silogisme',
      judul: 'Silogisme: gambar lingkaran di coretan',
      isi: 'Ubah premis jadi gambar lingkaran atau himpunan sederhana di kertas coretan. Kesimpulan hanya boleh lahir dari premis yang diberikan, bukan dari pengetahuan umummu, karena di situlah jebakannya bersembunyi.',
      mood: 'senang',
    },
    {
      id: 'tiu-analogi',
      judul: 'Analogi kata: buat kalimat jembatan',
      isi: 'Temukan hubungan dua kata pertama lewat satu kalimat pendek, misalnya "pisau untuk memotong". Lalu uji hubungan yang sama persis ke pasangan kata lain. Hubungan yang mirip tapi tidak sama biasanya pilihan pengecoh.',
      mood: 'senang',
    },
    {
      id: 'tiu-induktif',
      judul: 'Penalaran induktif: serang kesimpulannya',
      isi: 'Kisi-kisi baru TIU memuat penalaran induktif, termasuk memperkuat dan memperlemah argumen. Untuk soal memperlemah, cari pilihan yang paling langsung meruntuhkan kesimpulan. Pilihan yang bahasannya di luar topik argumen hampir selalu lemah.',
      mood: 'tekad',
    },
    {
      id: 'tiu-matriks',
      judul: 'Penalaran matriks: baca baris dan kolom',
      isi: 'Untuk pola gambar matriks, periksa aturan per baris lalu per kolom: jumlah sisi, arah putar, arsiran, atau gabungan bentuk. Aturan yang benar harus konsisten di kedua arah, bukan cuma cocok di satu baris.',
      mood: 'kagum',
    },
    {
      id: 'tiu-soal-cerita',
      judul: 'Soal cerita: tulis diketahui dan ditanya',
      isi: 'Sebelum menghitung, tulis singkat apa yang diketahui dan apa yang ditanyakan, lalu coret informasi yang tidak dipakai. Mengubah cerita jadi model matematika pendek mencegahmu salah memakai angka.',
      mood: 'senang',
    },
    {
      id: 'tiu-hitung-cepat',
      judul: 'Kuasai trik hitung cepat',
      isi: 'Persentase, pecahan, dan perbandingan muncul terus di TIU, dan semuanya bisa dikerjakan jauh lebih cepat dengan trik khusus. Osi sudah menyiapkan bagian materi khusus buat ini, namanya Trik Berhitung Cepat di materi TIU, buka dan pelajari bagian itu ya.',
      mood: 'semangat',
    },
    {
      id: 'tiu-estimasi',
      judul: 'Periksa jawaban pakai estimasi',
      isi: 'Setelah menghitung, bulatkan angka dan perkirakan kisaran hasil yang masuk akal. Kalau hasil hitunganmu jauh dari kisaran itu, hampir pasti ada salah hitung, jadi lebih baik periksa sekarang daripada menyesal belakangan.',
      mood: 'tekad',
    },
  ],
}

export const TIPS_OSI_TKP: SubtesTipsOsi = {
  subtes: 'TKP',
  jumlahSoal: 45,
  skorMaks: 225,
  ambang: 166,
  penutup:
    'TKP tidak mencari orang yang sempurna, tapi calon ASN yang bisa diandalkan. Jawab sebagai versi terbaik dirimu saat bekerja, bukan versi paling santaimu.',
  tips: [
    {
      id: 'tkp-tidak-ada-nol',
      judul: 'Tidak ada jawaban nol di TKP',
      isi: 'Setiap pilihan TKP bernilai 1 sampai 5, jadi tidak ada jawaban yang benar-benar nol. Tugasmu bukan mencari yang benar mutlak, tapi yang paling tepat. Ingat juga nilai ambang TKP itu 166 dari 225, paling tinggi di antara tiga subtes.',
      mood: 'kagum',
    },
    {
      id: 'tkp-baik-vs-paling-baik',
      judul: 'Bedakan baik dan paling baik',
      isi: 'Sering ada dua atau tiga pilihan yang sama-sama terdengar baik. Yang bernilai 5 biasanya paling lengkap: masalah selesai, aturan tetap dipatuhi, dan tidak ada pihak yang dirugikan. Pilihan yang baik tapi setengah-setengah biasanya bernilai di tengah.',
      mood: 'tekad',
    },
    {
      id: 'tkp-proaktif',
      judul: 'Pilih tindakan yang proaktif',
      isi: 'Jawaban bernilai tinggi biasanya mengambil tindakan: berinisiatif membantu, melaporkan lewat jalur resmi, atau mencari solusi. Jawaban pasif seperti menunggu perintah, membiarkan saja, atau pura-pura tidak tahu hampir selalu bernilai rendah.',
      mood: 'semangat',
    },
    {
      id: 'tkp-kepentingan-umum',
      judul: 'Dahulukan kepentingan umum',
      isi: 'Saat kepentingan pribadi berbenturan dengan tugas, pilihan yang mengutamakan pelayanan publik dan kepentingan masyarakat biasanya berbobot paling tinggi. Menunda urusan pribadi demi warga yang sedang dilayani adalah pola jawaban yang dicari.',
      mood: 'senang',
    },
    {
      id: 'tkp-integritas',
      judul: 'Integritas tidak bisa ditawar',
      isi: 'Tolak pemberian yang berhubungan dengan jabatan, jangan memanfaatkan posisi untuk keuntungan pribadi, dan akui kesalahan dengan jujur. Pilihan yang melanggar aturan atau menutupi kesalahan hampir selalu bernilai 1.',
      mood: 'tekad',
    },
    {
      id: 'tkp-kenali-peran',
      judul: 'Baca dulu posisimu di dalam soal',
      isi: 'Perhatikan peranmu di soal: atasan, rekan sejawat, bawahan, atau petugas yang melayani masyarakat. Tindakan terbaik berbeda menurut posisi dan wewenangmu, jadi jangan sampai menjawab seolah kamu punya wewenang yang tidak kamu miliki.',
      mood: 'kagum',
    },
    {
      id: 'tkp-hindari-ekstrem',
      judul: 'Hindari jawaban yang ekstrem',
      isi: 'Pilihan yang emosional, membalas perlakuan orang lain, mengabaikan warga, atau main hakim sendiri adalah jebakan bernilai rendah. Jawaban terbaik biasanya tetap tenang, proporsional, dan mengikuti prosedur.',
      mood: 'senang',
    },
    {
      id: 'tkp-kerja-sama',
      judul: 'Selesaikan konflik dengan komunikasi',
      isi: 'Untuk soal konflik tim, pola bernilai tinggi itu musyawarah dan komunikasi terbuka: dengarkan dulu, cari jalan tengah, dan jaga hubungan kerja. Menghindar, mengadu ke sana kemari, atau membalas sikap rekan biasanya bernilai rendah.',
      mood: 'senang',
    },
    {
      id: 'tkp-adaptasi-teknologi',
      judul: 'Tunjukkan mau beradaptasi dengan teknologi',
      isi: 'Kisi-kisi terbaru menekankan adaptasi terhadap perkembangan teknologi informasi. Jawaban yang mau belajar hal baru dan memakai teknologi untuk mempercepat pelayanan biasanya lebih tinggi daripada jawaban yang menolak perubahan atau bertahan dengan cara lama.',
      mood: 'semangat',
    },
    {
      id: 'tkp-nilai-asn',
      judul: 'Ragu? Kembali ke nilai dasar ASN',
      isi: 'Kalau bimbang di antara dua pilihan, tanya ke dirimu: mana yang paling mencerminkan pelayanan, profesionalisme, dan tanggung jawab? Dan karena semua jawaban memberi poin, jangan pernah mengosongkan soal TKP.',
      mood: 'semangat',
    },
  ],
}

/** Urutan tampil tab: TWK, TIU, lalu TKP, mengikuti urutan subtes SKD. */
export const TIPS_OSI_PER_SUBTES: SubtesTipsOsi[] = [
  TIPS_OSI_TWK,
  TIPS_OSI_TIU,
  TIPS_OSI_TKP,
]

/* ------------------------------------------------------------------ */
/* Pemetaan tips ke materi (v2.29)                                     */
/* ------------------------------------------------------------------ */

/**
 * Sebaran tips ke materi (v2.29): Dhinda menilai 10 tips yang ditumpuk
 * umum di halaman subjek bikin overwhelmed, jadi tips yang jelas
 * nyambung ke satu topik DIPINDAH ke pembaca materi topik itu.
 * Pemetaan ini pasangan (id dokumen, subtopik persis seperti di data
 * materi): kartu "Tips Osi buat materi ini" tampil di pembaca untuk
 * semua bagian yang dokumen + subtopiknya cocok.
 *
 * Tips yang TIDAK punya entri di tabel ini adalah tips umum (strategi
 * ujian: atur waktu, eliminasi, urutan pengerjaan, sikap dasar TKP,
 * dan sejenisnya). Tips umum tidak dipaksakan ke materi; ia tetap di
 * halaman subjek dalam satu kartu ringkas yang bisa dilipat. Isi dan
 * judul semua tips tidak berubah, hanya penempatannya.
 */
export interface TujuanTipsOsi {
  /** Id dokumen materi, mis. `tiu-handbook-numerik`. */
  docId: string
  /** Nama subtopik di dalam dokumen itu, persis seperti data materi. */
  subtopik: string
}

export const PEMETAAN_TIPS_OSI: Record<string, TujuanTipsOsi[]> = {
  /* TWK: 5 terpetakan, 5 umum. */
  'twk-empat-konsensus': [
    { docId: 'twk-cheat-sheet', subtopik: 'Empat Konsensus Kebangsaan' },
    { docId: 'twk-integritas-pilar', subtopik: 'Empat Konsensus Kebangsaan' },
  ],
  'twk-pasal-isi': [
    { docId: 'twk-uud-1945-kelompok-pasal', subtopik: 'UUD 1945' },
    { docId: 'twk-modul-ringkasan', subtopik: 'UUD 1945' },
  ],
  'twk-pancasila-pengamalan': [
    { docId: 'twk-bang-arya', subtopik: 'Pancasila' },
    {
      docId: 'twk-rangkuman-temenasn',
      subtopik: 'Pancasila sebagai Ideologi Terbuka',
    },
    { docId: 'twk-modul-ringkasan', subtopik: 'Pancasila' },
  ],
  'twk-bahasa-indonesia': [
    {
      docId: 'twk-modul-ringkasan',
      subtopik: 'Kemampuan Berbahasa Indonesia',
    },
    { docId: 'twk-cheat-sheet', subtopik: 'Bahasa Indonesia' },
    { docId: 'twk-bang-arya', subtopik: 'Bahasa Indonesia' },
  ],
  'twk-garis-waktu': [
    // Bagian tunggal subtopik ini adalah "Timeline UUD 1945".
    { docId: 'twk-bang-arya', subtopik: 'Bela Negara' },
    {
      docId: 'twk-rangkuman-temenasn',
      subtopik: 'Sejarah Perumusan Pancasila',
    },
  ],

  /* TIU: 7 terpetakan, 3 umum. */
  'tiu-deret-angka': [
    { docId: 'tiu-handbook-numerik', subtopik: 'Deret angka' },
    { docId: 'tiu-cheat-sheet', subtopik: 'Deret dan barisan' },
  ],
  'tiu-silogisme': [
    { docId: 'tiu-handbook-verbal', subtopik: 'Silogisme' },
    { docId: 'tiu-cheat-sheet', subtopik: 'Silogisme dan logika' },
    { docId: 'tiu-modul', subtopik: 'Silogisme' },
  ],
  'tiu-analogi': [
    { docId: 'tiu-handbook-verbal', subtopik: 'Analogi' },
    { docId: 'tiu-analogi-verbal', subtopik: 'Definisi analogi verbal' },
    {
      docId: 'tiu-analogi-verbal',
      subtopik: 'Bentuk-bentuk soal analogi (tiga kata)',
    },
    {
      docId: 'tiu-cheat-sheet',
      subtopik: 'Analogi dan sinonim-antonim verbal',
    },
  ],
  'tiu-induktif': [
    { docId: 'tiu-handbook-verbal', subtopik: 'Penalaran Induktif' },
  ],
  'tiu-matriks': [
    { docId: 'tiu-handbook-figural', subtopik: 'Penalaran Matriks' },
  ],
  'tiu-soal-cerita': [
    { docId: 'tiu-handbook-numerik', subtopik: 'Soal cerita' },
    { docId: 'tiu-cheat-sheet', subtopik: 'Soal cerita numerik' },
  ],
  'tiu-hitung-cepat': [
    { docId: 'tiu-handbook-numerik', subtopik: 'Hitung cepat' },
    { docId: 'tiu-hitung-cepat', subtopik: 'Teknik hitung cepat' },
    { docId: 'tiu-cheat-sheet', subtopik: 'Hitung cepat dan persen' },
  ],

  /* TKP: 6 terpetakan, 4 umum. */
  'tkp-proaktif': [
    { docId: 'tkp-modul', subtopik: 'Inisiatif' },
    { docId: 'tkp-karakter-perilaku', subtopik: 'Inisiatif' },
  ],
  'tkp-kepentingan-umum': [
    { docId: 'tkp-modul', subtopik: 'Orientasi pelayanan' },
    { docId: 'tkp-karakter-perilaku', subtopik: 'Orientasi pelayanan' },
    { docId: 'tkp-cheat-sheet', subtopik: 'Pelayanan publik' },
  ],
  'tkp-integritas': [
    { docId: 'tkp-modul', subtopik: 'Integritas' },
    { docId: 'tkp-karakter-perilaku', subtopik: 'Integritas' },
  ],
  'tkp-hindari-ekstrem': [
    { docId: 'tkp-modul', subtopik: 'Pengendalian diri' },
    { docId: 'tkp-karakter-perilaku', subtopik: 'Pengendalian diri' },
  ],
  'tkp-kerja-sama': [
    { docId: 'tkp-cheat-sheet', subtopik: 'Jejaring kerja' },
    { docId: 'tkp-rangkuman-temenasn', subtopik: 'Jejaring kerja' },
    { docId: 'tkp-kartu-sakti', subtopik: 'Jejaring kerja' },
  ],
  'tkp-adaptasi-teknologi': [
    {
      docId: 'tkp-cheat-sheet',
      subtopik:
        'Adaptasi terhadap Perkembangan Teknologi Informasi dan Komunikasi',
    },
    {
      docId: 'tkp-rangkuman-temenasn',
      subtopik:
        'Adaptasi terhadap Perkembangan Teknologi Informasi dan Komunikasi',
    },
    {
      docId: 'tkp-kartu-sakti',
      subtopik:
        'Adaptasi terhadap Perkembangan Teknologi Informasi dan Komunikasi',
    },
  ],
}

/** Seluruh tips dari tiga subtes, urutan kanonis TWK, TIU, TKP. */
const SEMUA_TIPS_OSI: TipOsi[] = TIPS_OSI_PER_SUBTES.flatMap((d) => d.tips)

/**
 * Tips yang terpetakan ke satu pasangan dokumen + subtopik, dalam
 * urutan kanonis daftar tips subtesnya. Array kosong berarti bagian
 * itu tidak punya tips nempel (kartu tidak dirender).
 */
export function getTipsUntukBagian(
  docId: string,
  subtopik: string,
): TipOsi[] {
  return SEMUA_TIPS_OSI.filter((tip) =>
    (PEMETAAN_TIPS_OSI[tip.id] ?? []).some(
      (t) => t.docId === docId && t.subtopik === subtopik,
    ),
  )
}

/**
 * Tips umum satu subtes: tips yang tidak punya entri pemetaan sama
 * sekali. Inilah isi kartu ringkas "Tips umum menghadapi ..." di
 * halaman subjek.
 */
export function getTipsUmum(materi: Materi): TipOsi[] {
  const data = TIPS_OSI_PER_SUBTES.find((d) => d.subtes === materi)
  if (!data) return []
  return data.tips.filter((tip) => !PEMETAAN_TIPS_OSI[tip.id])
}

/** Apakah satu dokumen memuat minimal satu tips terpetakan. */
export function dokumenPunyaTips(docId: string): boolean {
  return Object.values(PEMETAAN_TIPS_OSI).some((tujuan) =>
    tujuan.some((t) => t.docId === docId),
  )
}
