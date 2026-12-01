/**
 * Loader data menu Kisi-kisi SKB (v2.17).
 *
 * Data berasal dari dokumen resmi: Lampiran Surat Menteri PANRB
 * Nomor B/5457/M.SM.01.00/2024 tanggal 4 November 2024, "Materi Pokok
 * Soal Seleksi Kompetensi Bidang dengan CAT untuk Seleksi Pengadaan
 * CPNS Tahun Anggaran 2024". Berkas skb-2024.json berisi 460 jabatan,
 * masing-masing dengan rincian materi pokoknya, dan dimuat sebagai
 * chunk terpisah (dynamic import, pola yang sama dengan data formasi)
 * supaya bundle utama tidak membengkak.
 */

/** Satu bagian rincian materi dalam satu jabatan, misal
 * "Kemampuan Umum" atau "Kemampuan Khusus". Jabatan tanpa pembagian
 * bagian di dokumen sumber memakai satu bagian "Materi Pokok". */
export interface SkbBagian {
  judul: string
  poin: string[]
}

/** Satu jabatan beserta rincian materi pokok SKB-nya. */
export interface SkbJabatan {
  nama: string
  bagian: SkbBagian[]
}

const pemuatSkb = import.meta.glob<{ default: SkbJabatan[] }>(
  './skb-2024.json',
)

/** Muat daftar jabatan SKB; daftar kosong bila berkas gagal dimuat. */
export async function muatSkb(): Promise<SkbJabatan[]> {
  const pemuat = Object.values(pemuatSkb)[0]
  if (pemuat) {
    try {
      const modul = await pemuat()
      if (Array.isArray(modul.default)) return modul.default
    } catch {
      // Berkas data gagal dimuat: halaman menampilkan pesan kosong.
    }
  }
  return []
}
