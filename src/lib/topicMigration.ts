/**
 * Migrasi satu kali kunci topicStats sesudah bankfix5b (v2.15.4),
 * diperluas bankfix6 (v2.15.7).
 *
 * bankfix5b menormalisasi 233 label subtopik menjadi 60 label kanonis
 * (Dhinda, 21 Nov 2026: "Bersihin semua topik kecil sekalian").
 * bankfix6 (26 Nov 2026, menyelaraskan bank dengan kisi-kisi
 * KepmenPANRB 674/2026) menambahkan pemetaan label yang berganti nama
 * atau habis di bank:
 * - 'Memperkuat & Memperlemah Argumen' -> 'Penalaran Induktif'
 *   (108 soal dipindah ke label kisi-kisi; entri lama
 *   'penguatan & pelemahan argumen' diarahkan ulang ke label akhir
 *   yang sama supaya tidak ada rantai).
 * - 'Pilar Negara' -> 'Empat Konsensus Kebangsaan' (TWK, 133 soal).
 * - 'Teknologi Informasi' (TKP) -> 'Adaptasi terhadap Perkembangan
 *   Teknologi Informasi dan Komunikasi'; semua varian 'tik ...' lama
 *   diarahkan ulang ke label akhir yang sama.
 * - 'Penalaran Logis' -> 'Silogisme': label lama habis karena 37
 *   soalnya diklasifikasi ulang per soal (26 silogisme, 11 numerik/
 *   lain-lain); statistik lama diarahkan ke tujuan mayoritasnya.
 *   Entri 'Logika'/'penalaran logis' ikut diarahkan ke 'Silogisme'.
 * topicStats di store berkunci `MATERI|Subtopik` berlabel lama, dan
 * groupStats (lib/plan.ts) hanya menormalisasi huruf besar/kecil,
 * jadi baris peta kelemahan berlabel lama tampil sebagai baris yatim
 * sampai pengguna menjawab soal lagi. Migrasi ini memetakan kunci
 * lama ke kunci kanonis saat store dimuat, sekali saja.
 *
 * Peta di bawah digenerate dari
 * `~/workspace/cpns/bank-soal/subtopik-map-bankfix5b.json` (178
 * entri) + 1 bawaan bankfix5a ('Aljabar Cepat' -> 'Aljabar': label
 * itu sudah dihapus dari bank di 5a tanpa migrasi topicStats).
 * Materi dipertahankan: hanya bagian label sesudah `|` yang dipetakan,
 * jadi `TIU|Hitung Cepat Bertingkat` menjadi `TIU|Hitung Cepat`.
 * Satu-satunya label lama yang muncul di dua materi ('integritas' di
 * TKP dan TWK) memetakan ke label baru yang sama di keduanya.
 *
 * Bila beberapa kunci lama jatuh ke satu kunci baru yang sama dalam
 * materi yang sama, statistiknya digabung (correct + total
 * dijumlahkan). Kunci yang sudah kanonis atau tidak ada di peta
 * dibiarkan apa adanya. Idempotent: tidak ada label baru yang juga
 * menjadi kunci di peta, jadi menjalankan ulang tidak mengubah
 * apa-apa (diverifikasi saat generate: 0 rantai).
 */
import { getScopedItem, setScopedItem } from './storage'
import type { TopicStat } from './store'

/** Versi migrasi (nilai flag di penyimpanan ber-scope). */
export const TOPIC_MIGRATION_VERSION = 'bankfix6'

/** Kunci dasar flag migrasi (di-scope per user oleh storage.ts). */
export const TOPIC_MIGRATION_KEY = 'lolosin:topic-migration'

/** Label lama -> label kanonis baru (bankfix5b + 1 bawaan bankfix5a). */
export const TOPIC_LABEL_MIGRATION: Record<string, string> = {
  "Adaptasi": "Tes Karakteristik Pribadi",
  "aljabar": "Aljabar",
  "Aljabar Cepat": "Aljabar",
  "Analisis Data Tabel": "Campuran",
  "Analitis": "Penalaran Analitis",
  "analitis": "Penalaran Analitis",
  "Analogi": "Analogi Verbal",
  "analogi": "Analogi Verbal",
  "Analogi & Hubungan Kata": "Analogi Verbal",
  "Analogi Dua Kata": "Analogi Verbal",
  "Analogi Kata": "Analogi Verbal",
  "Analogi Tiga Kata": "Analogi Verbal",
  "analogi verbal": "Analogi Verbal",
  "anti radikalisme": "Anti-Radikalisme",
  "anti-radikalisme": "Anti-Radikalisme",
  "antiradikal": "Anti-Radikalisme",
  "antonim": "Antonim",
  "Aproksimasi": "Estimasi",
  "Aritmatika Sosial & Persentase": "Aritmetika Sosial",
  "Aritmetika": "Berhitung",
  "aritmetika": "Berhitung",
  "bahasa": "Bahasa Indonesia",
  "bahasa indonesia": "Bahasa Indonesia",
  "bahasa negara": "Bahasa Indonesia",
  "Bekerja Sama dalam Kelompok": "Kerja Sama Tim",
  "bela negara": "Bela Negara",
  "berhitung": "Berhitung",
  "bhinneka": "Bhinneka Tunggal Ika",
  "bhinneka tunggal ika": "Bhinneka Tunggal Ika",
  "Bilangan Berpangkat": "Aljabar",
  "deret": "Deret Angka",
  "deret angka": "Deret Angka",
  "Deret Angka & Barisan": "Deret Angka",
  "Deret Angka Bentuk Tabel": "Deret Tabel",
  "Deret Angka Model Tabel": "Deret Tabel",
  "Deret Aritmatika": "Deret Angka",
  "Deret Bilangan": "Deret Angka",
  "Deret Tabel & Matriks Suku ke-n": "Deret Tabel",
  "Efisiensi Kerja/Skala Prioritas": "Manajemen Waktu",
  "Estimasi Dasar": "Estimasi",
  "Estimasi Lanjutan": "Estimasi",
  "Estimasi Menengah": "Estimasi",
  "figural": "Figural",
  "figural ketidaksamaan": "Figural",
  "figural serial": "Figural",
  "Figural/Pola": "Figural",
  "Himpunan": "Berhitung",
  "Hitung Cepat / Kesetaraan Bilangan": "Hitung Cepat",
  "Hitung Cepat Bertingkat": "Hitung Cepat",
  "Hitung Cepat Estimasi": "Hitung Cepat",
  "Hitung Cepat Pembagian": "Hitung Cepat",
  "Hitung Cepat Perkalian": "Hitung Cepat",
  "Hitung Cepat: Kesetaraan Pembagian": "Hitung Cepat",
  "Hitung Cepat: Kesetaraan Perkalian": "Hitung Cepat",
  "Hubungan Kuantitas X dan Y": "Perbandingan Kuantitatif",
  "Implementasi Nasionalisme": "Nasionalisme",
  "Inisiatif": "Tes Karakteristik Pribadi",
  "integritas": "Integritas",
  "Integritas & Anti-Korupsi": "Integritas",
  "integritas asn": "Integritas",
  "intelegensi umum": "Tes Intelegensi Umum",
  "jejaring": "Jejaring Kerja",
  "jejaring kerja": "Jejaring Kerja",
  "jejaring kerja & kolaborasi": "Jejaring Kerja",
  "Jejaring Kerja & Komunikasi": "Jejaring Kerja",
  "karakteristik pribadi": "Tes Karakteristik Pribadi",
  "Kecukupan Data (Data Sufficiency)": "Kecukupan Data",
  "kecukupan data (p & q)": "Kecukupan Data",
  "Kejujuran": "Integritas",
  "Kemampuan Bekerja Mandiri": "Tes Karakteristik Pribadi",
  "Kemampuan Beradaptasi": "Tes Karakteristik Pribadi",
  "Kemampuan Pengendalian Diri": "Tes Karakteristik Pribadi",
  "Kemauan dan Kemampuan Belajar Berkelanjutan": "Tes Karakteristik Pribadi",
  "Kepedulian Lingkungan": "Sosial Budaya",
  "Kepemimpinan/Menggerakkan dan Mengoordinir Orang Lain": "Kepemimpinan",
  "Kepercayaan Diri": "Tes Karakteristik Pribadi",
  "Ketegasan": "Tes Karakteristik Pribadi",
  "Ketekunan": "Tes Karakteristik Pribadi",
  "Ketidaksamaan": "Figural",
  "Komunikasi": "Jejaring Kerja",
  "Konsep Nasionalisme": "Nasionalisme",
  "Konstitusi RI": "UUD 1945",
  "Kreativitas & Inovasi": "Tes Karakteristik Pribadi",
  "Kreativitas Kerja dan Inovasi": "Tes Karakteristik Pribadi",
  "Logika": "Silogisme",
  "Logika Aritmatika": "Berhitung",
  "Matematika Dasar": "Aljabar",
  "Menghargai Orang Lain": "Tes Karakteristik Pribadi",
  "Memperkuat & Memperlemah Argumen": "Penalaran Induktif",
  "nasionalisme": "Nasionalisme",
  "Nasionalisme & Bela Negara": "Nasionalisme",
  "Nasionalisme dan Bhineka Tunggal Ika": "Nasionalisme",
  "Nilai Setara": "Hitung Cepat",
  "Nilai-Nilai Pancasila": "Pancasila",
  "nkri": "NKRI",
  "nkri & otonomi": "NKRI",
  "numerik berhitung": "Berhitung",
  "numerik berhitung cepat": "Hitung Cepat",
  "numerik persen bertingkat": "Pecahan dan Desimal",
  "Operasi Hitung Setara & Aljabar Cepat": "Aljabar",
  "Operasi Progresif": "Berhitung",
  "Optimasi Paling Hemat": "Soal Cerita",
  "Orientasi pada Pelayanan": "Pelayanan Publik",
  "pancasila": "Pancasila",
  "Pancasila & Ideologi": "Pancasila",
  "pancasila sejarah": "Pancasila",
  "Pecahan": "Pecahan dan Desimal",
  "pelayanan": "Pelayanan Publik",
  "pelayanan publik": "Pelayanan Publik",
  "Peluang": "Berhitung",
  "penalaran analitik": "Penalaran Analitis",
  "Penalaran Analitis - Jalur Maksimal dalam Jaringan": "Penalaran Analitis",
  "Penalaran Analitis - Penataan dan Hubungan Posisi": "Penalaran Analitis",
  "Penalaran Analitis - Penataan Lingkaran": "Penalaran Analitis",
  "Penalaran Kuantitatif": "Perbandingan Pekerja",
  "penalaran logis": "Silogisme",
  "Penalaran Logis": "Silogisme",
  "Pengelompokan Kata": "Analogi Verbal",
  "Pengembangan Diri": "Tes Karakteristik Pribadi",
  "Pengendalian Diri": "Tes Karakteristik Pribadi",
  "penguatan & pelemahan argumen": "Penalaran Induktif",
  "Penyelesaian Konflik": "Kerja Sama Tim",
  "perbandingan": "Perbandingan",
  "perbandingan kuantitatif": "Perbandingan Kuantitatif",
  "Perbandingan Kuantitatif (Cerita)": "Perbandingan",
  "Perbandingan Kuantitatif (P vs Q)": "Perbandingan Kuantitatif",
  "Peribahasa": "Pemahaman Wacana",
  "persen": "Pecahan dan Desimal",
  "pilar negara": "Empat Konsensus Kebangsaan",
  "Pilar Negara": "Empat Konsensus Kebangsaan",
  "pilar pancasila": "Pancasila",
  "pilar uud 1945": "UUD 1945",
  "pola bilangan dalam tabel": "Deret Tabel",
  "profesional": "Profesionalisme",
  "profesionalisme": "Profesionalisme",
  "Profesionalisme Kerja": "Profesionalisme",
  "Sejarah Indonesia": "Sejarah Nasional",
  "sejarah kebangsaan": "Sejarah Nasional",
  "Selisih Bertingkat": "Deret Angka",
  "Semangat Berprestasi": "Tes Karakteristik Pribadi",
  "silogisme": "Silogisme",
  "Silogisme & Logika Posisi": "Silogisme",
  "Silogisme 3 Premis": "Silogisme",
  "Silogisme Dua Premis": "Silogisme",
  "Silogisme Tiga Premis": "Silogisme",
  "Simbol-Simbol Negara": "NKRI",
  "Sinonim": "Sinonim/Padanan Kata",
  "sinonim": "Sinonim/Padanan Kata",
  "Sistem Penjumlahan": "Sistem Angka",
  "Skala Kematangan Pribadi": "Tes Karakteristik Pribadi",
  "soal cerita": "Soal Cerita",
  "soal cerita jarak kecepatan": "Soal Cerita",
  "soal cerita numerik": "Soal Cerita",
  "Soal Cerita Optimasi & Efisiensi": "Soal Cerita",
  "Soal Cerita Perbandingan": "Soal Cerita",
  "soal cerita perbandingan berbalik nilai": "Soal Cerita",
  "soal cerita tabel": "Soal Cerita",
  "Soal Cerita Umur": "Soal Cerita",
  "sosial": "Sosial Budaya",
  "sosial budaya": "Sosial Budaya",
  "Sosial Budaya & Toleransi": "Sosial Budaya",
  "Statistika Tabel & Proporsi Tersembunyi": "Campuran",
  "Suku ke-n dari Tabel": "Deret Tabel",
  "Tabel Urutan Aritmetika": "Deret Angka",
  "Tata Negara & Lembaga": "Sistem Tata Negara",
  "Teknik Pemecahan Masalah": "Tes Karakteristik Pribadi",
  "teknologi": "Adaptasi terhadap Perkembangan Teknologi Informasi dan Komunikasi",
  "teknologi informasi": "Adaptasi terhadap Perkembangan Teknologi Informasi dan Komunikasi",
  "Teknologi Informasi": "Adaptasi terhadap Perkembangan Teknologi Informasi dan Komunikasi",
  "Teknologi Informasi (TIK)": "Adaptasi terhadap Perkembangan Teknologi Informasi dan Komunikasi",
  "Tes Wawasan Kebangsaan": "Wawasan Kebangsaan",
  "tik & adaptasi kerja": "Adaptasi terhadap Perkembangan Teknologi Informasi dan Komunikasi",
  "tik & keamanan siber": "Adaptasi terhadap Perkembangan Teknologi Informasi dan Komunikasi",
  "tik & sistem baru": "Adaptasi terhadap Perkembangan Teknologi Informasi dan Komunikasi",
  "Toleransi": "Sosial Budaya",
  "uud": "UUD 1945",
  "UUD 1945 & Konstitusi": "UUD 1945",
  "UUD 1945 dan Tata Perundang-undangan RI": "UUD 1945",
  "verbal analitis": "Penalaran Analitis",
  "verbal analogi": "Analogi Verbal",
  "verbal silogisme": "Silogisme",
  "wawasan kebangsaan": "Wawasan Kebangsaan",
  "Wawasan Nusantara": "Wawasan Kebangsaan"
}


/**
 * Migrasikan topicStats ke label kanonis. Mengembalikan state baru
 * + penanda berubah. Kunci tanpa `|` dibiarkan apa adanya.
 */
export function migrateTopicStats(
  stats: Record<string, TopicStat>,
): { stats: Record<string, TopicStat>; changed: boolean } {
  let changed = false
  const next: Record<string, TopicStat> = {}
  for (const [key, stat] of Object.entries(stats)) {
    let newKey = key
    const sep = key.indexOf('|')
    if (sep !== -1) {
      const baru = TOPIC_LABEL_MIGRATION[key.slice(sep + 1)]
      if (baru !== undefined) {
        newKey = `${key.slice(0, sep)}|${baru}`
        changed = true
      }
    }
    const prev = next[newKey]
    next[newKey] = prev
      ? { correct: prev.correct + stat.correct, total: prev.total + stat.total }
      : { ...stat }
  }
  return { stats: next, changed }
}

/**
 * Jalankan migrasi sekali per namespace saat store dimuat. Flag versi
 * disimpan di penyimpanan ber-scope (localStorage untuk user login,
 * memori untuk tamu). Bila flag sudah ada DAN tidak ada lagi kunci
 * lama, lewati. Bila kunci lama masih ditemukan (misalnya masuk lewat
 * sinkronisasi server sesudah migrasi), migrasi jalan lagi karena
 * transform bersifat idempotent jadi aman. Mengembalikan true bila topicStats
 * berubah (panggil persist sesudahnya).
 */
export function runTopicMigrationOnce(state: {
  topicStats: Record<string, TopicStat>
}): boolean {
  const hasOldKeys = Object.keys(state.topicStats).some((key) => {
    const sep = key.indexOf('|')
    return (
      sep !== -1 && TOPIC_LABEL_MIGRATION[key.slice(sep + 1)] !== undefined
    )
  })
  let flagSet = false
  try {
    flagSet =
      getScopedItem(TOPIC_MIGRATION_KEY) === TOPIC_MIGRATION_VERSION
  } catch {
    // Penyimpanan tidak tersedia: anggap flag belum ada.
  }
  if (flagSet && !hasOldKeys) return false
  const { stats, changed } = migrateTopicStats(state.topicStats)
  if (changed) state.topicStats = stats
  try {
    setScopedItem(TOPIC_MIGRATION_KEY, TOPIC_MIGRATION_VERSION)
  } catch {
    // Gagal menulis flag: migrasi tetap jalan lagi di load berikutnya
    // (idempotent), jadi aman diabaikan.
  }
  return changed
}
