/**
 * Logika murni Edge Function midtrans-payments Lolosin (v2.53).
 *
 * Berkas ini sengaja TIDAK mengimpor apa pun khusus Deno supaya
 * logika yang sama bisa diuji unit di Node (lihat
 * qa-lolosin/qa-v253-payments-unit.mjs) dan dipakai apa adanya
 * oleh index.ts. Isinya keputusan resume order pending:
 *
 *   - Order pending yang sama DILANJUTKAN (token Snap dibuka
 *     ulang) selama transaksinya masih pending di Midtrans dan
 *     belum kedaluwarsa. Ini mencegah order basi menumpuk setiap
 *     kali user menutup popup Snap lalu mencoba lagi.
 *   - Order yang ternyata sudah lunas tidak pernah dibuka ulang
 *     dan tidak digandakan: pemanggil menerima penanda
 *     already_paid, premiumnya sendiri tetap urusan webhook.
 *   - Order yang sudah mati (expire/cancel/deny/failure) ditutup
 *     dan diganti order baru.
 *
 * v2.57 menambah keputusan pembatalan eksplisit oleh user
 * (cancelPrecheck + cancelResultFromApi di bawah): order pending
 * boleh dibatalkan user dari panel pending; status lokal hasil
 * batal selalu salah satu nilai 'dead' yang sudah dikenal CHECK
 * migrasi 029 ('cancel' untuk batal aktif), tidak ada nilai
 * status baru.
 */

/** Masa berlaku order Snap sejak dibuat: 24 jam (mengikuti masa
 *  berlaku bawaan transaksi Snap dan nomor VA Midtrans). */
export const SNAP_ORDER_TTL_MS = 24 * 60 * 60 * 1000

/** Bentuk baris payments minimum untuk keputusan resume. */
export interface PendingPaymentLike {
  id: string
  order_id: string
  package: string
  status: string
  snap_token: string | null
  snap_redirect_url?: string | null
  expires_at: string | null
  created_at: string
}

/** ISO string batas waktu order Snap yang dibuat pada `from`. */
export function snapExpiresAt(from: Date): string {
  return new Date(from.getTime() + SNAP_ORDER_TTL_MS).toISOString()
}

/** True bila batas waktu sudah lewat. Nilai kosong (baris lama
 *  sebelum migrasi 030) dianggap BELUM kedaluwarsa supaya resume
 *  tetap bisa menolong baris peninggalan v2.52. */
export function isExpiredAt(
  expiresAt: string | null | undefined,
  now: Date,
): boolean {
  if (!expiresAt) return false
  const ms = Date.parse(expiresAt)
  if (Number.isNaN(ms)) return false
  return ms <= now.getTime()
}

/**
 * Pilih baris yang boleh dilanjutkan untuk (user, paket): status
 * pending, paket sama, punya snap_token, belum kedaluwarsa.
 * Baris terbaru yang menang. Null berarti buat order baru.
 * `rows` boleh berisi campuran status/paket; penyaringan penuh
 * dilakukan di sini supaya bisa diuji murni.
 */
export function pickResumableSnapRow(
  rows: PendingPaymentLike[],
  packageId: string,
  now: Date,
): PendingPaymentLike | null {
  const candidates = rows
    .filter(
      (r) =>
        r.status === 'pending' &&
        r.package === packageId &&
        typeof r.snap_token === 'string' &&
        r.snap_token !== '' &&
        !isExpiredAt(r.expires_at, now),
    )
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
  return candidates[0] ?? null
}

/** Kelas status transaksi menurut Midtrans untuk keputusan resume. */
export type MidtransStatusClass = 'resumable' | 'paid' | 'dead' | 'unknown'

/**
 * Klasifikasikan transaction_status (+ fraud_status) Midtrans:
 *   - 'resumable': masih pending, token boleh dibuka ulang.
 *   - 'paid': uang sudah diterima (settlement, capture accept,
 *     capture challenge yang menunggu tinjauan, authorize).
 *     Order tidak dibuka ulang dan tidak digandakan.
 *   - 'dead': expire/cancel/deny/failure/refund. Order ditutup,
 *     buat baru.
 *   - 'unknown': status lain atau kosong; pemanggil jatuh ke
 *     keputusan lokal (batas waktu di baris kita).
 */
export function classifyMidtransStatus(
  transactionStatus: unknown,
  fraudStatus?: unknown,
): MidtransStatusClass {
  const status =
    typeof transactionStatus === 'string' ? transactionStatus : ''
  const fraud = typeof fraudStatus === 'string' ? fraudStatus : ''
  switch (status) {
    case 'pending':
      return 'resumable'
    case 'settlement':
    case 'authorize':
      return 'paid'
    case 'capture':
      if (fraud === 'deny') return 'dead'
      return 'paid'
    case 'expire':
    case 'cancel':
    case 'deny':
    case 'failure':
    case 'refund':
    case 'partial_refund':
      return 'dead'
    default:
      return 'unknown'
  }
}

/** Status lokal payments untuk kelas 'dead' menurut Midtrans,
 *  dibatasi ke nilai yang diizinkan CHECK constraint migrasi 029. */
export function deadStatusForLocal(
  transactionStatus: unknown,
): 'expire' | 'cancel' | 'deny' | 'failure' {
  switch (transactionStatus) {
    case 'expire':
      return 'expire'
    case 'cancel':
      return 'cancel'
    case 'deny':
      return 'deny'
    default:
      return 'failure'
  }
}

/* ------------------------------------------------------------------ */
/* Pembatalan order pending oleh user (v2.57)                          */
/* ------------------------------------------------------------------ */

/**
 * Keputusan SEBELUM memanggil API cancel Midtrans, dari kelas
 * status terakhir transaksi (hasil cek status):
 *   - 'already_paid': transaksi ternyata sudah lunas. JANGAN
 *     dibatalkan dan JANGAN ditandai apa pun; pemanggil
 *     melaporkan already_paid, premium tetap urusan webhook.
 *   - 'mark_local': transaksi sudah mati di sisi Midtrans
 *     (expire/cancel/deny/failure), jadi tidak ada yang perlu
 *     dibatalkan di sana; cukup tandai baris lokal mengikuti
 *     status Midtrans-nya.
 *   - 'call_api': masih pending, atau status tidak terjangkau
 *     ('unknown'); API cancel yang memutuskan hasilnya.
 */
export type CancelPrecheck =
  | { kind: 'already_paid' }
  | {
      kind: 'mark_local'
      localStatus: 'expire' | 'cancel' | 'deny' | 'failure'
    }
  | { kind: 'call_api' }

export function cancelPrecheck(
  cls: MidtransStatusClass,
  transactionStatus: unknown,
): CancelPrecheck {
  if (cls === 'paid') return { kind: 'already_paid' }
  if (cls === 'dead') {
    return {
      kind: 'mark_local',
      localStatus: deadStatusForLocal(transactionStatus),
    }
  }
  return { kind: 'call_api' }
}

/**
 * Hasil akhir dari jawaban API cancel Midtrans
 * (POST /v2/{order_id}/cancel):
 *   - 'cancelled': gateway mengonfirmasi transaksi berakhir
 *     (status akhir kelas 'dead', umumnya 'cancel'); baris
 *     lokal ditandai localStatus.
 *   - 'already_paid': balapan dengan pembayaran: transaksi
 *     ternyata sudah lunas. Baris lokal TIDAK ditandai batal.
 *   - 'failed': jawaban tidak meyakinkan (HTTP bukan 2xx,
 *     status masih pending, atau status tidak dikenal).
 *     Pemanggil mengembalikan error jujur dan TIDAK menandai
 *     baris lokal, supaya user bisa mencoba lagi.
 */
export type CancelApiResult =
  | {
      kind: 'cancelled'
      localStatus: 'expire' | 'cancel' | 'deny' | 'failure'
    }
  | { kind: 'already_paid' }
  | { kind: 'failed' }

export function cancelResultFromApi(
  httpStatus: number,
  transactionStatus: unknown,
  fraudStatus?: unknown,
): CancelApiResult {
  const cls = classifyMidtransStatus(transactionStatus, fraudStatus)
  if (cls === 'paid') return { kind: 'already_paid' }
  if (httpStatus >= 200 && httpStatus < 300 && cls === 'dead') {
    return {
      kind: 'cancelled',
      localStatus: deadStatusForLocal(transactionStatus),
    }
  }
  return { kind: 'failed' }
}
