/**
 * Logika murni webhook Midtrans Lolosin (v2.52).
 *
 * Berkas ini sengaja TIDAK mengimpor apa pun khusus Deno supaya
 * logika yang sama bisa diuji unit di Node (lihat
 * qa-lolosin/qa-v252-webhook-unit.mjs) dan dipakai apa adanya oleh
 * index.ts fungsi midtrans-webhook. Yang tinggal di sini:
 * verifikasi tanda tangan, keputusan status, keputusan aktivasi
 * premium (idempoten), dan matematika perpanjangan premium.
 *
 * Aturan premium mengikuti keputusan yang sudah berjalan di jalur
 * manual (admin-actions approve_payment):
 *   - Paket SKD: premium_until = 31 Desember 2099 (representasi
 *     lifetime), atau tanggal aktif yang sudah lebih jauh.
 *   - Bulanan: +30 hari menumpuk dari tanggal aktif terjauh
 *     (premium_until berjalan bila masih aktif, kalau tidak dari
 *     sekarang).
 */

/** Representasi lifetime Paket SKD (sama seperti admin-actions). */
export const LIFETIME_PREMIUM_UNTIL = '2099-12-31T15:59:59.000Z'

/** Potongan notifikasi Midtrans yang relevan untuk keputusan. */
export interface MidtransNotificationLike {
  order_id?: unknown
  status_code?: unknown
  gross_amount?: unknown
  signature_key?: unknown
  transaction_status?: unknown
  fraud_status?: unknown
  payment_type?: unknown
}

/** Ambil field string dari notifikasi, atau '' bila bukan string. */
export function strField(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/** SHA-512 heksadesimal dari teks (Web Crypto, ada di Deno + Node). */
export async function sha512Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input)
  const digest = await globalThis.crypto.subtle.digest('SHA-512', bytes)
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/**
 * signature_key Midtrans = sha512(order_id + status_code +
 * gross_amount + server_key). gross_amount dipakai PERSIS seperti
 * string yang dikirim Midtrans (mis. "20000.00"), jangan diformat
 * ulang, karena tanda tangan dihitung dari string aslinya.
 */
export async function computeSignatureKey(
  orderId: string,
  statusCode: string,
  grossAmount: string,
  serverKey: string,
): Promise<string> {
  return sha512Hex(orderId + statusCode + grossAmount + serverKey)
}

/** Bandingkan dua string heks dengan waktu konstan sederhana. */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

/** True bila signature_key notifikasi cocok dengan server key kita. */
export async function verifyNotificationSignature(
  n: MidtransNotificationLike,
  serverKey: string,
): Promise<boolean> {
  const orderId = strField(n.order_id)
  const statusCode = strField(n.status_code)
  const grossAmount = strField(n.gross_amount)
  const signature = strField(n.signature_key).toLowerCase()
  if (!orderId || !statusCode || !grossAmount || !signature) return false
  const expected = await computeSignatureKey(
    orderId,
    statusCode,
    grossAmount,
    serverKey,
  )
  return timingSafeEqual(signature, expected)
}

/**
 * True bila notifikasi ini menyatakan pembayaran BERHASIL dan
 * premium boleh diaktifkan: status settlement, atau capture
 * dengan fraud_status accept (alur kartu kredit). Capture dengan
 * fraud challenge/deny TIDAK mengaktifkan apa pun.
 */
export function isActivatingNotification(
  n: MidtransNotificationLike,
): boolean {
  const status = strField(n.transaction_status)
  if (status === 'settlement') return true
  if (status === 'capture') {
    return strField(n.fraud_status) === 'accept'
  }
  return false
}

/**
 * Status yang disimpan ke tabel payments untuk notifikasi ini.
 * Capture yang diterima dinormalkan menjadi 'settlement' supaya
 * kolom status punya satu arti "lunas"; payload mentah tetap
 * tersimpan utuh di raw_notification. Capture challenge/deny
 * disimpan apa adanya.
 */
export function mapNotificationStatus(
  n: MidtransNotificationLike,
): string {
  const status = strField(n.transaction_status)
  if (status === 'capture') {
    const fraud = strField(n.fraud_status)
    if (fraud === 'accept') return 'settlement'
    if (fraud === 'challenge') return 'challenge'
    if (fraud === 'deny') return 'deny'
    return 'capture'
  }
  return status || 'pending'
}

/**
 * Kanal pembayaran untuk ditampilkan di admin: bank VA dari
 * va_numbers bila ada, selain itu tipe pembayaran lain yang
 * informatif (permata memakai permata_va_number).
 */
export function extractChannel(n: MidtransNotificationLike): string | null {
  const raw = n as Record<string, unknown>
  const vaNumbers = raw.va_numbers
  if (Array.isArray(vaNumbers) && vaNumbers.length > 0) {
    const bank = (vaNumbers[0] as Record<string, unknown>)?.bank
    if (typeof bank === 'string' && bank) return bank
  }
  if (typeof raw.permata_va_number === 'string' && raw.permata_va_number) {
    return 'permata'
  }
  if (typeof raw.bank === 'string' && raw.bank) return raw.bank
  return null
}

/**
 * Hitung premium_until baru untuk satu pembayaran yang berhasil.
 * Murni: tanggal berjalan dan tanggal sekarang diberikan pemanggil
 * supaya bisa diuji deterministik.
 */
export function computeNewPremiumUntil(
  packageId: string,
  currentPremiumUntil: string | null,
  now: Date,
): string {
  const currentMs = currentPremiumUntil
    ? Date.parse(currentPremiumUntil)
    : NaN
  const activeMs =
    !Number.isNaN(currentMs) && currentMs > now.getTime()
      ? currentMs
      : null
  if (packageId === 'skd') {
    const lifetimeMs = Date.parse(LIFETIME_PREMIUM_UNTIL)
    return new Date(Math.max(activeMs ?? 0, lifetimeMs)).toISOString()
  }
  // Bulanan: +30 hari dari tanggal aktif terjauh.
  const base = activeMs ?? now.getTime()
  return new Date(base + 30 * 86400000).toISOString()
}

/** Bentuk baris payments yang dibutuhkan keputusan webhook. */
export interface PaymentDecisionRow {
  status: string
  premium_applied_at: string | null
}

/** Keputusan webhook untuk satu notifikasi atas satu baris. */
export interface WebhookDecision {
  /** Status baru yang disimpan ke baris payments. */
  newStatus: string
  /** True bila premium user harus diaktifkan/diperpanjang sekarang. */
  activate: boolean
}

/**
 * Keputusan idempoten webhook:
 *   - Premium hanya diaktifkan bila notifikasi menyatakan lunas
 *     DAN baris ini belum pernah mengaktifkan premium
 *     (premium_applied_at masih kosong). Notifikasi settlement
 *     berulang sesudahnya tidak memperpanjang dua kali.
 *   - Baris yang premiumnya sudah diterapkan tidak pernah mundur
 *     statusnya dari 'settlement' walau notifikasi lama (pending)
 *     datang terlambat.
 */
export function decideWebhookAction(
  payment: PaymentDecisionRow,
  n: MidtransNotificationLike,
): WebhookDecision {
  const mapped = mapNotificationStatus(n)
  const alreadyApplied = payment.premium_applied_at !== null
  const activate = isActivatingNotification(n) && !alreadyApplied
  const newStatus = alreadyApplied ? 'settlement' : mapped
  return { newStatus, activate }
}
