/**
 * Status akun sendiri lewat RPC get_my_account_status (v2.50,
 * migrasi 024).
 *
 * Sejak migrasi 024, kolom profiles.premium_until dan
 * profiles.is_admin TIDAK lagi bisa dipilih oleh peran
 * authenticated, termasuk dari baris profil sendiri: hak kolom
 * Postgres berlaku per peran untuk seluruh tabel, jadi dua kolom
 * itu dicabut untuk semua baris. Pembacaan yang sah untuk baris
 * SENDIRI pindah ke RPC ini, yang berjalan SECURITY DEFINER dan
 * selalu menyaring auth.uid() pemanggil, jadi tidak bisa dipakai
 * untuk membaca status orang lain.
 *
 * RPC mengembalikan kolom MENTAH (premium_until apa adanya dan
 * is_admin). Logika premium efektif (is_premium selama beta ATAU
 * premium_until aktif) tetap di lib/premium.ts; gerbang admin
 * sesungguhnya tetap di Edge Function admin-actions. Modul ini
 * hanya kurir bacanya.
 *
 * Tidak pernah melempar error: kegagalan dikembalikan sebagai
 * hasil dengan checked false, atau functionMissing true bila RPC
 * belum terpasang (migrasi 024 belum jalan), supaya pemanggil bisa
 * bersikap toleran seperti pola kolom-hilang sebelumnya.
 */
import { isSupabaseConfigured, supabase } from './supabase'

/** Hasil baca status akun sendiri. */
export interface MyAccountStatus {
  /** premium_until mentah (ISO timestamptz) atau null. */
  premiumUntil: string | null
  /** True bila profiles.is_admin true. */
  isAdmin: boolean
  /** True bila RPC belum ada di database (migrasi 024 belum jalan). */
  functionMissing: boolean
  /** True bila pembacaan berhasil (bukan gagal total). */
  checked: boolean
}

const UNKNOWN_STATUS: MyAccountStatus = {
  premiumUntil: null,
  isAdmin: false,
  functionMissing: false,
  checked: false,
}

/** True bila error PostgREST menandakan RPC belum ada di database. */
function isFunctionMissingError(error: {
  code?: string
  message?: string
}): boolean {
  if (error.code === '42883' || error.code === 'PGRST202') return true
  const message = (error.message ?? '').toLowerCase()
  return (
    message.includes('get_my_account_status') &&
    (message.includes('does not exist') ||
      message.includes('could not find'))
  )
}

/**
 * Baca premium_until + is_admin milik user yang sedang login.
 * Tidak pernah melempar error. Bila Supabase belum terkonfigurasi,
 * hasilnya checked false.
 */
export async function getMyAccountStatus(): Promise<MyAccountStatus> {
  if (!isSupabaseConfigured() || !supabase) return UNKNOWN_STATUS
  try {
    const { data, error } = await supabase.rpc('get_my_account_status')
    if (error) {
      if (isFunctionMissingError(error)) {
        return {
          premiumUntil: null,
          isAdmin: false,
          functionMissing: true,
          checked: true,
        }
      }
      return UNKNOWN_STATUS
    }
    const rows = (Array.isArray(data) ? data : []) as Array<{
      premium_until?: unknown
      is_admin?: unknown
    }>
    const row = rows[0]
    if (!row) {
      // User login tapi belum punya baris profiles: bukan premium,
      // bukan admin, dan itu jawaban yang sah (checked true).
      return {
        premiumUntil: null,
        isAdmin: false,
        functionMissing: false,
        checked: true,
      }
    }
    return {
      premiumUntil:
        typeof row.premium_until === 'string' ? row.premium_until : null,
      isAdmin: row.is_admin === true,
      functionMissing: false,
      checked: true,
    }
  } catch {
    return UNKNOWN_STATUS
  }
}
