/**
 * Data pelamar CPNS 2026 per instansi (v2.69).
 *
 * Sumber: rilis resmi BKN per 4 Desember 2026 pukul 11.00 WIB
 * (snapshot di src/data/pelamar-2026.json). BKN hanya merilis angka
 * per INSTANSI, bukan per jabatan: "pelamar" = orang yang sudah
 * memilih formasi di SSCASN, "submit" = yang sudah menuntaskan
 * pendaftaran. Angka berubah terus sampai pendaftaran ditutup
 * 21 Desember 2026, jadi semua tampilan wajib menyebut tanggal
 * rilisnya dan tidak boleh menyiratkan angka ini per jabatan.
 *
 * Nama instansi di berkas data sama persis dengan nama instansi di
 * dataset formasi (src/data/formasi), jadi pencarian memakai nama
 * persis; instansi yang tidak dikenal menghasilkan null, bukan
 * tebakan.
 */
import dataPelamar from './pelamar-2026.json'
import type { BadgeTone } from '../components/ui/Badge'

export interface PelamarInstansiMentah {
  nama: string
  pelamar: number
  submit: number
  kursiSnapshot: number
  rilis: string
}

export type TingkatPersaingan =
  | 'Longgar'
  | 'Sedang'
  | 'Ketat'
  | 'Sangat ketat'

export interface PelamarInstansi {
  nama: string
  pelamar: number
  submit: number
  kursi: number
  /** Pelamar dibagi kursi snapshot. */
  rasioPelamar: number
  /** Submit dibagi kursi snapshot. */
  rasioSubmit: number
  tingkat: TingkatPersaingan
}

/** Ambang tingkat dari rasio pelamar per kursi (paket v2.69):
 * Longgar di bawah 1, Sedang 1 sampai di bawah 5, Ketat 5 sampai
 * di bawah 20, Sangat ketat 20 ke atas. */
export function tingkatDariRasio(rasio: number): TingkatPersaingan {
  if (rasio < 1) return 'Longgar'
  if (rasio < 5) return 'Sedang'
  if (rasio < 20) return 'Ketat'
  return 'Sangat ketat'
}

export const TONE_TINGKAT: Record<TingkatPersaingan, BadgeTone> = {
  Longgar: 'green',
  Sedang: 'neutral',
  Ketat: 'amber',
  'Sangat ketat': 'twk',
}

function lengkapi(m: PelamarInstansiMentah): PelamarInstansi {
  const rasioPelamar = m.pelamar / m.kursiSnapshot
  return {
    nama: m.nama,
    pelamar: m.pelamar,
    submit: m.submit,
    kursi: m.kursiSnapshot,
    rasioPelamar,
    rasioSubmit: m.submit / m.kursiSnapshot,
    tingkat: tingkatDariRasio(rasioPelamar),
  }
}

const SEMUA: PelamarInstansi[] = (
  dataPelamar.instansi as PelamarInstansiMentah[]
).map(lengkapi)

const PETA = new Map(SEMUA.map((p) => [p.nama, p]))

/** Data pelamar satu instansi menurut nama persis dataset formasi,
 * atau null bila instansi itu tidak ada di rilis BKN. */
export function pelamarInstansi(nama: string): PelamarInstansi | null {
  return PETA.get(nama) ?? null
}

/** Semua instansi terurut dari persaingan paling longgar ke paling
 * ketat (rasio pelamar per kursi menaik). */
export const PELAMAR_TERURUT_LONGGAR: PelamarInstansi[] = [...SEMUA].sort(
  (a, b) => a.rasioPelamar - b.rasioPelamar,
)

export const META_PELAMAR = {
  /** Cap rilis mentah, mis. "2026-12-04 11:00 WIB". */
  rilis: dataPelamar.meta.rilis,
  /** Cap rilis ramah baca, mis. "4 Desember 2026 pukul 11.00 WIB". */
  rilisLabel: dataPelamar.meta.rilisLabel,
  sumber: dataPelamar.meta.sumber,
  totalPelamar: dataPelamar.meta.totalPelamar,
  totalSubmit: dataPelamar.meta.totalSubmit,
  totalKursi: dataPelamar.meta.totalKursi,
  /** Rata-rata nasional pelamar per kursi dari total rilis. */
  rasioRataRata:
    dataPelamar.meta.totalPelamar / dataPelamar.meta.totalKursi,
}

/** Angka ribuan gaya Indonesia, mis. 570.546. */
export function formatAngka(n: number): string {
  return n.toLocaleString('id-ID')
}

/** Rasio dua desimal tetap gaya Indonesia, mis. 5,97 dan 0,96. */
export function formatRasioDua(n: number): string {
  return n.toLocaleString('id-ID', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}
