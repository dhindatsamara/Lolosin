/**
 * Status Premium Lolosin: is_premium dibaca dari kolom
 * profiles.is_premium, premium_until dibaca lewat RPC
 * get_my_account_status (lib/accountStatus.ts).
 *
 * Sejak migrasi 024 (v2.50, audit R3), kolom premium_until tidak
 * lagi bisa dipilih oleh peran authenticated, bahkan untuk baris
 * sendiri, jadi jalur bacanya pindah ke RPC SECURITY DEFINER yang
 * menyaring auth.uid() pemanggil. Kolom is_premium tidak dicabut
 * dan tetap dibaca dengan select biasa. Logika premium efektif
 * tetap di sini, bukan di SQL, supaya hanya ada satu aturan.
 *
 * Kolom is_premium ditambahkan worker lain di migrasi 003, dan kolom
 * premium_until di migrasi 004, jadi kode di sini harus toleran bila
 * salah satu kolom belum ada: bila query select gagal karena kolom
 * belum dikenal Postgres (kode 42703), kolom yang hilang dianggap
 * tidak ada (bukan premium dari jalur itu) dan pemanggil menampilkan
 * pesan ramah, bukan crash. RPC yang belum terpasang (migrasi 024
 * belum jalan) ditoleransi dengan cara yang sama: premiumUntil
 * dianggap null.
 *
 * Premium = (is_premium true SELAMA beta) ATAU premium_until masih
 * di masa depan. is_premium diatur toggle "Premium Beta" di halaman
 * Profil (gratis selama beta); premium_until diisi redeem code dan
 * hadiah juara mingguan. Toggle beta tidak pernah menyentuh
 * premium_until. Sejak v2.15.2, is_premium diabaikan setelah beta
 * berakhir (BETA_END di bawah), supaya nilai toggle yang tertinggal
 * tidak memberi premium selamanya; definisi yang sama dipakai
 * policy tulis diskusi (migrasi 012).
 *
 * Selama beta, Premium diaktifkan manual dari halaman Profil
 * ("Premium Beta", gratis). Host sesi ala Quizizz wajib premium,
 * pemain yang ikut sesi tidak wajib.
 */
import { getMyAccountStatus } from './accountStatus'
import { isSupabaseConfigured, supabase } from './supabase'

/**
 * Akhir masa beta: Minggu 13 Desember 2026, akhir hari WITA.
 * Disimpan sebagai UTC (Senin 14 Desember 2026 00:00 WITA =
 * 13 Desember 2026 16:00 UTC). Dipakai getPremiumStatus dan
 * halaman Profil (toggle beta disembunyikan sesudah tanggal
 * ini). Nilai yang sama dipakai di SQL (migrasi 012); bila
 * tanggal beta berubah, ubah di kedua tempat.
 */
export const BETA_END = new Date('2026-12-13T16:00:00Z')

/** True bila `now` masih di dalam masa beta. */
export function isBetaActive(now = new Date()): boolean {
  return now.getTime() < BETA_END.getTime()
}

/** Pesan ramah saat host sesi belum premium. */
export const PREMIUM_BETA_MESSAGE =
  'Aktifkan Premium Beta dulu dari halaman Profil'

/** Hasil cek status premium satu user. */
export interface PremiumStatus {
  /** True bila is_premium true atau premium_until masih di masa depan. */
  premium: boolean
  /** Tanggal kedaluwarsa premium (ISO timestamptz) atau null bila tidak ada. */
  premiumUntil: string | null
  /** True bila kolom is_premium belum ada di database (migrasi 003 belum jalan). */
  columnMissing: boolean
  /** True bila pengecekan berhasil dibaca (bukan gagal total). */
  checked: boolean
}

const NOT_PREMIUM: PremiumStatus = {
  premium: false,
  premiumUntil: null,
  columnMissing: false,
  checked: false,
}

/** True bila error Postgres menandakan kolom is_premium belum ada. */
function isMissingColumnError(error: {
  code?: string
  message?: string
}): boolean {
  if (error.code === '42703') return true
  const message = (error.message ?? '').toLowerCase()
  return message.includes('is_premium') && message.includes('column')
}

/** True bila tanggal premium_until masih di masa depan (nilai tidak valid = tidak). */
function isPremiumUntilActive(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const time = Date.parse(value)
  return !Number.isNaN(time) && time > Date.now()
}

/**
 * Cek apakah user ini premium. Tidak pernah melempar error.
 * Bila Supabase belum terkonfigurasi atau userId kosong, hasilnya
 * bukan premium dengan checked false. is_premium dibaca dari select
 * biasa (kolom itu tidak dicabut migrasi 024); bila kolomnya belum
 * ada, hasilnya columnMissing seperti dulu. premium_until dibaca
 * lewat RPC get_my_account_status (lib/accountStatus.ts): bila RPC
 * belum terpasang, premiumUntil dianggap null dan status dinilai
 * dari is_premium saja; bila RPC gagal total, hasilnya NOT_PREMIUM
 * seperti kegagalan baca sebelumnya.
 */
export async function getPremiumStatus(
  userId: string | null | undefined,
): Promise<PremiumStatus> {
  if (!userId) return NOT_PREMIUM
  if (!isSupabaseConfigured() || !supabase) return NOT_PREMIUM
  try {
    // Select is_premium dan RPC status akun berjalan paralel: dua
    // bacaan independen, supaya status premium selesai dalam satu
    // waktu tunggu jaringan, bukan dua (v2.50).
    const [profileResult, account] = await Promise.all([
      supabase
        .from('profiles')
        .select('is_premium')
        .eq('id', userId)
        .maybeSingle(),
      getMyAccountStatus(),
    ])
    const { data, error } = profileResult
    if (error) {
      if (isMissingColumnError(error)) {
        return {
          premium: false,
          premiumUntil: null,
          columnMissing: true,
          checked: true,
        }
      }
      return NOT_PREMIUM
    }
    const row = data as { is_premium?: unknown } | null
    if (!account.checked) return NOT_PREMIUM
    // functionMissing (migrasi 024 belum jalan) berarti premiumUntil
    // tidak bisa dibaca: nilainya memang null di hasil RPC helper.
    const premiumUntil = isPremiumUntilActive(account.premiumUntil)
      ? account.premiumUntil
      : null
    // is_premium hanya dihitung selama beta (v2.15.2): nilai toggle
    // yang tertinggal setelah beta berakhir tidak memberi premium.
    return {
      premium:
        (row?.is_premium === true && isBetaActive()) ||
        premiumUntil !== null,
      premiumUntil,
      columnMissing: false,
      checked: true,
    }
  } catch {
    return NOT_PREMIUM
  }
}
