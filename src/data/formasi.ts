/**
 * Loader data menu Formasi.
 *
 * Data resmi berasal dari API JSON publik SSCASN (BKN) dan ditulis
 * oleh scripts/fetch-formasi.mjs sebagai beberapa berkas chunk
 * src/data/formasi/formasi-2026-<nn>.json (satu berkas monolit
 * belasan MB tidak muat batas praktis pengiriman per berkas).
 * Semua chunk dimuat sebagai berkas terpisah (dynamic import, pola
 * yang sama dengan chunk soal di lib/questions.ts) lalu digabungkan
 * menurut urutan nama berkas, supaya bundle utama tidak membengkak
 * saat data resmi berisi ribuan baris. Manifes formasi-index.json
 * (daftar instansi, total baris, total kuota, daftar chunk) ditulis
 * fetcher untuk kebutuhan pemantauan; loader tidak membutuhkannya.
 *
 * Selama belum ada chunk data resmi (rincian resmi belum terbit),
 * halaman menampilkan FORMASI_CONTOH dan banner "Data contoh".
 */
import { FORMASI_CONTOH } from './formasi-contoh'
import type { Formasi } from './formasi-contoh'

export {
  FORMASI_CONTOH,
  SSCASN_URL,
  formatGajiLengkap,
  formatGajiSingkat,
} from './formasi-contoh'
export type { Formasi, JenisInstansi } from './formasi-contoh'

const pemuatChunk = import.meta.glob<{ default: Formasi[] }>(
  './formasi/formasi-2026-*.json',
)

export interface HasilMuatFormasi {
  daftar: Formasi[]
  /** true bila yang ditampilkan masih data contoh. */
  contoh: boolean
}

/** Muat data formasi resmi (gabungan semua chunk); jatuh ke data
 * contoh bila belum ada chunk resmi atau gagal dimuat. */
export async function muatFormasi(): Promise<HasilMuatFormasi> {
  const kunciChunk = Object.keys(pemuatChunk).sort()
  if (kunciChunk.length > 0) {
    try {
      const bagian = await Promise.all(
        kunciChunk.map((kunci) => pemuatChunk[kunci]()),
      )
      const daftar = bagian.flatMap((modul) =>
        Array.isArray(modul.default) ? modul.default : [],
      )
      if (daftar.length > 0) {
        return { daftar, contoh: false }
      }
    } catch {
      // Berkas data resmi gagal dimuat: jatuh ke data contoh di bawah.
    }
  }
  return { daftar: FORMASI_CONTOH, contoh: true }
}
