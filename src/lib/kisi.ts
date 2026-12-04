/**
 * Urutan kisi-kisi SKD menurut KepmenPANRB Nomor 674 Tahun 2026.
 *
 * SATU SUMBER KEBENARAN untuk urutan tampil topik di Lolosin:
 * halaman Belajar (daftar grup materi per subtes) dan halaman
 * Latihan (daftar topik drill per subtes) sama-sama mengurutkan
 * dari konstanta di berkas ini. Jangan hardcode urutan topik di
 * komponen; tambah/ubah topik kisi di sini saja.
 *
 * Pemetaan label bebas (subtopik soal / subtopik bagian materi)
 * ke topik kisi dilakukan dengan kata kunci: label dinormalisasi
 * (huruf kecil, spasi diringkas), lalu dicocokkan ke `kataKunci`
 * tiap topik MENGIKUTI urutan kisi (topik pertama yang cocok
 * menang). Label yang tidak cocok ke mana pun jatuh ke kelompok
 * "umum/pendukung" di paling akhir; label generik mentah
 * ("Campuran", "Tes Intelegensi Umum", "Tes Karakteristik
 * Pribadi") selalu paling bontot supaya topik bernama jelas tidak
 * tenggelam di bawahnya.
 */
import { countByTopic, getTopics, type Materi } from './questions'
import {
  getDocumentsByMateri,
  groupEntriesBySubtopik,
  type SectionEntry,
} from './materi'

export interface KisiTopik {
  /** Id stabil topik kisi (dipakai pemetaan grup materi). */
  id: string
  /** Nama tampil topik kisi. */
  label: string
  /** Kata kunci huruf kecil untuk mencocokkan label subtopik. */
  kataKunci: string[]
}

/** Urutan subtes resmi: TWK, lalu TIU, lalu TKP. */
export const URUTAN_SUBTES: Materi[] = ['TWK', 'TIU', 'TKP']

export const KISI_TOPIK: Record<Materi, KisiTopik[]> = {
  TWK: [
    // "Empat Konsensus Kebangsaan" adalah payung empat konsensus
    // (Pancasila, UUD 1945, NKRI, Bhinneka Tunggal Ika); ditambatkan
    // ke Pancasila sebagai konsensus pertama supaya tampil di awal
    // kelompoknya, bukan tenggelam di kelompok umum.
    {
      id: 'pancasila',
      label: 'Pancasila',
      kataKunci: ['pancasila', 'empat konsensus'],
    },
    {
      id: 'uud-1945',
      label: 'UUD 1945',
      kataKunci: [
        'uud',
        'undang-undang dasar',
        'hak asasi',
        'ham',
        // v2.65: prosedur pemberhentian presiden adalah materi
        // konstitusi (Pasal 7A/7B), sebelumnya jatuh ke umum.
        'pemberhentian presiden',
      ],
    },
    {
      id: 'nkri',
      label: 'NKRI',
      kataKunci: [
        'nkri',
        'negara kesatuan',
        'tata negara',
        'ketatanegaraan',
        'otonomi daerah',
        'demokrasi',
        'pemilu',
        // v2.65: politik luar negeri bebas aktif adalah bagian
        // materi kenegaraan NKRI, sebelumnya jatuh ke umum.
        'politik luar negeri',
      ],
    },
    {
      id: 'bhinneka',
      label: 'Bhinneka Tunggal Ika',
      kataKunci: ['bhinneka'],
    },
    {
      id: 'bahasa-indonesia',
      label: 'Bahasa Indonesia',
      kataKunci: ['bahasa indonesia', 'berbahasa indonesia', 'pemahaman bacaan'],
    },
    {
      id: 'nasionalisme',
      label: 'Nasionalisme',
      kataKunci: [
        'nasionalisme',
        'wawasan kebangsaan',
        'sejarah',
        'kepentingan nasional',
        // v2.65: label bagian "Bangsa dan Negara" (konsep bangsa)
        // sebelumnya jatuh ke umum.
        'bangsa dan negara',
      ],
    },
    { id: 'integritas', label: 'Integritas', kataKunci: ['integritas'] },
    { id: 'bela-negara', label: 'Bela Negara', kataKunci: ['bela negara'] },
  ],
  TIU: [
    {
      id: 'verbal',
      label: 'Kemampuan Verbal',
      kataKunci: [
        'analogi',
        'sinonim',
        'antonim',
        'padanan kata',
        'wacana',
        // v2.65: label bagian seperti "Sistem cepat verbal"
        // sebelumnya jatuh ke umum.
        'verbal',
      ],
    },
    {
      id: 'numerik',
      label: 'Kemampuan Numerik',
      kataKunci: [
        'hitung',
        'berhitung',
        'deret angka',
        'deret tabel',
        'tabel',
        'estimasi',
        'soal cerita',
        'aritmetika',
        'perbandingan',
        'pecahan',
        'desimal',
        'aljabar',
        'jarak',
        'geometri',
        'pangkat',
        // v2.65: label bagian "Jebakan TIU numerik", "Jenis
        // bilangan", dan "Deret dan barisan" sebelumnya jatuh ke
        // umum. 'barisan' dipakai (bukan 'deret') supaya "Deret
        // Huruf" tetap ke Penalaran Induktif.
        'numerik',
        'bilangan',
        'barisan',
      ],
    },
    {
      id: 'figural',
      label: 'Figural & Matriks',
      kataKunci: [
        'matriks',
        'figural',
        // v2.65: ketidaksamaan gambar dan serial gambar adalah
        // jenis soal figural klasik; label bagiannya sebelumnya
        // jatuh ke umum.
        'ketidaksamaan',
        'serial gambar',
      ],
    },
    {
      id: 'induktif',
      label: 'Penalaran Induktif',
      kataKunci: ['induktif', 'deret huruf'],
    },
    {
      id: 'analisis-data',
      label: 'Analisis Data',
      kataKunci: ['analisis data', 'kecukupan data'],
    },
    {
      id: 'deduktif',
      label: 'Penalaran Deduktif',
      kataKunci: ['silogisme', 'penalaran analitis', 'penalaran logis'],
    },
  ],
  TKP: [
    {
      id: 'pelayanan-publik',
      label: 'Pelayanan Publik',
      kataKunci: ['pelayanan'],
    },
    {
      id: 'jejaring-kerja',
      label: 'Jejaring Kerja',
      kataKunci: ['jejaring', 'kerja sama', 'kerjasama'],
    },
    {
      id: 'sosial-budaya',
      label: 'Sosial Budaya',
      kataKunci: [
        'sosial budaya',
        'sosial-budaya',
        // v2.65: label bagian aspek lama "Toleransi" dan
        // "Kepedulian lingkungan" adalah materi sosial budaya.
        'toleransi',
        'kepedulian lingkungan',
      ],
    },
    {
      id: 'adaptasi-tik',
      label: 'Adaptasi terhadap Perkembangan TIK',
      kataKunci: ['teknologi informasi', 'adaptasi'],
    },
    {
      id: 'anti-radikalisme',
      label: 'Anti-Radikalisme',
      kataKunci: ['radikal'],
    },
    {
      id: 'profesionalisme',
      label: 'Profesionalisme',
      kataKunci: [
        'profesionalisme',
        'manajemen waktu',
        // v2.65: label aspek lama TKP untuk etos kerja (Integritas,
        // Kejujuran, Pengendalian Diri, Semangat Berprestasi,
        // Inisiatif, Kreativitas dan Inovasi, Ketekunan, Efisiensi
        // Kerja) digulung ke Profesionalisme, aspek etos kerja di
        // kisi 674/2026. Sebelumnya label-label ini jatuh ke umum
        // sehingga 19 bagian materi dan 15 soal "Integritas" TKP
        // tidak terhitung di topik mana pun. Kepemimpinan tetap
        // pendukung (tidak dipetakan): bukan aspek 674.
        'integritas',
        'kejujuran',
        'pengendalian diri',
        'semangat berprestasi',
        'inisiatif',
        'kreativitas',
        'ketekunan',
        'efisiensi kerja',
      ],
    },
  ],
}

/** Label generik yang selalu tampil paling akhir di daftar topik. */
const LABEL_GENERIK = new Set([
  'campuran',
  'tes intelegensi umum',
  'tes karakteristik pribadi',
])

function normalisasi(label: string): string {
  return label.toLowerCase().replace(/\s+/g, ' ').trim()
}

/**
 * Kata kunci yang wajib cocok sebagai kata utuh, bukan potongan
 * kata lain. 'ham' tanpa batas kata ikut cocok di dalam
 * "pemahaman", sehingga bagian "Pemahaman Bacaan" (TWK) sempat
 * terpetakan ke UUD 1945 (diperbaiki v2.65). Label "HAM" utuh dan
 * "(HAM)" tetap cocok karena batasnya bukan huruf.
 */
const KATA_BATAS_KATA = new Set(['ham'])

function kataCocok(label: string, kata: string): boolean {
  if (!KATA_BATAS_KATA.has(kata)) return label.includes(kata)
  return new RegExp(`(^|[^a-z])${kata}([^a-z]|$)`).test(label)
}

/** Topik kisi untuk satu label subtopik, atau `undefined` bila umum. */
export function topikKisiSubtopik(
  materi: Materi,
  subtopik: string,
): KisiTopik | undefined {
  const label = normalisasi(subtopik)
  return KISI_TOPIK[materi].find((topik) =>
    topik.kataKunci.some((kata) => kataCocok(label, kata)),
  )
}

/**
 * Kunci urut satu label subtopik: indeks topik kisinya. Label umum/
 * pendukung dapat indeks sesudah topik kisi terakhir; label generik
 * satu tingkat lagi sesudahnya.
 */
export function indeksKisiSubtopik(materi: Materi, subtopik: string): number {
  const jumlah = KISI_TOPIK[materi].length
  if (LABEL_GENERIK.has(normalisasi(subtopik))) return jumlah + 1
  const topik = topikKisiSubtopik(materi, subtopik)
  return topik ? KISI_TOPIK[materi].indexOf(topik) : jumlah
}

function bandingLabel(a: string, b: string): number {
  return a.localeCompare(b, 'id')
}

/**
 * Urutkan daftar label subtopik mengikuti kisi: kelompok topik kisi
 * berurutan resmi, di dalam kelompok urut alfabetis. Sort stabil.
 */
export function urutkanSubtopikKisi(
  materi: Materi,
  daftar: string[],
): string[] {
  return [...daftar].sort((a, b) => {
    const beda = indeksKisiSubtopik(materi, a) - indeksKisiSubtopik(materi, b)
    return beda !== 0 ? beda : bandingLabel(a, b)
  })
}

/* ------------------------------------------------------------------ */
/* Pemetaan grup materi (halaman Belajar)                              */
/* ------------------------------------------------------------------ */

/**
 * Topik kisi utama tiap grup tampilan materi, per id grup. Grup
 * adalah gabungan dokumen (lihat `lib/materi`), jadi tidak bisa
 * diturunkan dari satu label subtopik: grup campuran ditambatkan ke
 * topik kisi yang pertama dibahas dokumennya, grup ringkasan umum
 * lintas-topik tidak dipetakan (jatuh ke kelompok umum, tampil
 * sesudah grup bertopik, urutan relatif aslinya dipertahankan).
 * Cheat sheet TIDAK dipetakan di sini: posisinya diatur pemanggil
 * (tetap featured paling depan, pola lama v2.25).
 */
export const KISI_GRUP_MATERI: Record<string, string> = {
  // TWK: dua grup umum dibuka oleh Pancasila (bagian/deskripsi
  // pertama keduanya membahas Pancasila), lalu grup khusus per topik.
  'twk-bang-arya': 'pancasila',
  'twk-ringkasan': 'pancasila',
  'twk-uud-1945-kelompok-pasal': 'uud-1945',
  'twk-integritas-pilar': 'integritas',
  // Integrasi 4 Des 2026: dokumen topik-tunggal baru Track F.
  'twk-nkri': 'nkri',
  // TIU: verbal, numerik (termasuk tabel pangkat), baru figural.
  'tiu-verbal': 'verbal',
  'tiu-numerik': 'numerik',
  'tiu-tabel-pangkat': 'numerik',
  'tiu-handbook-figural': 'figural',
  'tiu-analisis-data': 'analisis-data',
  'tiu-figural-dari-nol': 'figural',
}

/** Indeks urut kisi satu grup materi dalam subtesnya. */
export function indeksKisiGrupMateri(
  materi: Materi,
  grupId: string,
): number {
  const topikId = KISI_GRUP_MATERI[grupId]
  const daftar = KISI_TOPIK[materi]
  if (!topikId) return daftar.length
  const idx = daftar.findIndex((t) => t.id === topikId)
  return idx >= 0 ? idx : daftar.length
}

/**
 * Urutkan grup materi satu subtes mengikuti kisi. Sort stabil:
 * grup dengan indeks sama (termasuk semua grup umum) menjaga
 * urutan relatif aslinya.
 */
export function urutkanGrupMateriKisi<T extends { id: string; materi: Materi }>(
  grup: T[],
): T[] {
  return [...grup].sort(
    (a, b) =>
      indeksKisiGrupMateri(a.materi, a.id) -
      indeksKisiGrupMateri(b.materi, b.id),
  )
}

/* ------------------------------------------------------------------ */
/* Daftar topik kanonik (v2.65): SATU daftar untuk Belajar & Latihan   */
/*                                                                     */
/* Halaman Belajar dan halaman Latihan sama-sama menampilkan daftar  */
/* ini: nama, urutan, dan jumlah topiknya persis sama, diambil dari  */
/* KISI_TOPIK di berkas ini. Hitungannya jujur dari data asli: soal  */
/* dihitung dari bank (label subtopik soal yang terpetakan ke        */
/* topik), bagian dihitung dari dokumen materi (label subtopik       */
/* bagian yang terpetakan ke topik yang sama). Label generik         */
/* ("Campuran", "Tes Intelegensi Umum", "Tes Karakteristik Pribadi") */
/* dan label pendukung di luar kisi (mis. TKP "Kepemimpinan") tidak  */
/* masuk topik mana pun; soal-soalnya tetap bisa dilatih lewat       */
/* kartu "Semua topik" di Latihan.                                   */
/* ------------------------------------------------------------------ */

export interface TopikKanonik {
  topik: KisiTopik
  /** Label subtopik soal (nama tampilan kanonis bank) dalam topik ini. */
  subtopikSoal: string[]
  /** Jumlah soal siap kuis dalam topik ini. */
  jumlahSoal: number
  /** Jumlah bagian materi dalam topik ini. */
  jumlahBagian: number
}

/** Satu topik kisi berdasarkan id, atau `undefined` bila tidak ada. */
export function topikKisiDariId(
  materi: Materi,
  id: string,
): KisiTopik | undefined {
  return KISI_TOPIK[materi].find((t) => t.id === id)
}

/** Label subtopik soal yang terpetakan ke satu topik kisi. */
export function subtopikSoalTopik(materi: Materi, topikId: string): string[] {
  return getTopics(materi).filter(
    (label) => topikKisiSubtopik(materi, label)?.id === topikId,
  )
}

/**
 * Seluruh bagian materi satu topik kisi, urut dokumen (urutan
 * katalog) lalu urut bagian di dalam dokumennya. Dipakai halaman
 * Belajar untuk mengumpulkan bacaan satu topik lintas dokumen.
 */
export function bagianTopikKanonik(
  materi: Materi,
  topikId: string,
): SectionEntry[] {
  const hasil: SectionEntry[] = []
  for (const doc of getDocumentsByMateri(materi)) {
    for (const section of doc.sections) {
      if (topikKisiSubtopik(materi, section.subtopik)?.id === topikId) {
        hasil.push({ doc, section })
      }
    }
  }
  return hasil
}

/**
 * Urutan baca satu topik kanonik: persis urutan tampil di
 * TopicView Belajar, yaitu bagian-bagian topik dikelompokkan per
 * label subtopik (urutan kemunculan pertama) lalu diratakan.
 * Pembaca bagian memakai urutan ini untuk tombol sebelum/sesudah
 * bila konteks bacanya topik (v2.68), supaya tombol berikutnya
 * tidak pernah melompat keluar topik yang sedang dibaca.
 */
export function urutanBacaTopik(
  materi: Materi,
  topikId: string,
): SectionEntry[] {
  return groupEntriesBySubtopik(bagianTopikKanonik(materi, topikId)).flatMap(
    (g) => g.entries,
  )
}

/** Daftar topik kanonik satu subtes beserta hitungan soal & bagian. */
export function daftarTopikKanonik(materi: Materi): TopikKanonik[] {
  const counts = countByTopic(materi)
  return KISI_TOPIK[materi].map((topik) => {
    const subtopikSoal = subtopikSoalTopik(materi, topik.id)
    return {
      topik,
      subtopikSoal,
      jumlahSoal: subtopikSoal.reduce(
        (n, label) => n + (counts[label] ?? 0),
        0,
      ),
      jumlahBagian: bagianTopikKanonik(materi, topik.id).length,
    }
  })
}
