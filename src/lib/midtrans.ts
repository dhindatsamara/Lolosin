/**
 * Pembayaran otomatis Midtrans Lolosin (v2.52).
 *
 * Jalur bayar kedua di samping klaim QRIS manual (lib/payments.ts,
 * yang tetap menjadi cadangan): user menekan tombol bayar
 * otomatis, app meminta Edge Function midtrans-payments membuat
 * transaksi Snap (harga ditetapkan server, bukan klien), lalu
 * membuka popup Snap. Premium TIDAK aktif dari popup: premium
 * aktif hanya setelah server menerima notifikasi settlement
 * dari Midtrans lewat Edge Function midtrans-webhook. Karena
 * itu teks sesudah popup selalu jujur: pembayaran yang statusnya
 * pending berarti "selesaikan pembayaranmu, premium menyusul
 * otomatis begitu pembayaran diterima".
 *
 * Tombol otomatis hanya tampil bila VITE_MIDTRANS_CLIENT_KEY
 * terisi (Client Key publik Midtrans, memang dirancang terlihat
 * di browser). Bila env itu kosong, helper ini melaporkan tidak
 * terkonfigurasi dan halaman Premium menyembunyikan tombol
 * otomatis dengan anggun; jalur manual tetap tampil.
 *
 * v2.53: server melanjutkan order pending yang sama (resume).
 * createMidtransTransaction dan resumeMidtransTransaction sama-
 * sama bisa mengembalikan token order lama bertanda resumed,
 * atau penanda alreadyPaid bila order itu ternyata sudah lunas;
 * order basi tidak lagi menumpuk setiap user menutup popup.
 *
 * v2.57: user juga bisa membatalkan order pending itu secara
 * eksplisit (cancelMidtransTransaction). Server membatalkan di
 * Midtrans dulu dan hanya menandai baris lokal bila gateway
 * mengonfirmasi; order yang ternyata sudah lunas dilaporkan
 * alreadyPaid, bukan dibatalkan.
 *
 * Semua fungsi aman saat Supabase belum terkonfigurasi dan tidak
 * pernah melempar error.
 */
import { isSupabaseConfigured, supabase } from './supabase'
import type { PackageId } from './pricing'

const SNAP_JS_URL = 'https://app.midtrans.com/snap/snap.js'

/** Potongan kata yang menandakan nilai env masih placeholder. */
const PLACEHOLDER_MARKERS = ['placeholder', 'contoh', 'YOUR_']

function readEnv(name: string): string {
  const value = import.meta.env[name]
  return typeof value === 'string' ? value.trim() : ''
}

/** Client Key Midtrans dari env, atau '' bila belum diisi. */
export function getMidtransClientKey(): string {
  const key = readEnv('VITE_MIDTRANS_CLIENT_KEY')
  if (key === '') return ''
  const lower = key.toLowerCase()
  if (PLACEHOLDER_MARKERS.some((m) => lower.includes(m.toLowerCase()))) {
    return ''
  }
  return key
}

/**
 * True bila pembayaran otomatis bisa ditawarkan: Client Key
 * terisi DAN Supabase terkonfigurasi (fungsi pembuat transaksi
 * butuh sesi login).
 */
export function isMidtransConfigured(): boolean {
  return getMidtransClientKey() !== '' && isSupabaseConfigured()
}

/** Status pembayaran otomatis (mengikuti status Midtrans). */
export type MidtransPaymentStatus =
  | 'pending'
  | 'settlement'
  | 'capture'
  | 'challenge'
  | 'authorize'
  | 'deny'
  | 'cancel'
  | 'expire'
  | 'failure'
  | 'refund'
  | 'partial_refund'

/** Satu baris tabel payments (milik user sendiri). */
export interface MidtransPayment {
  id: string
  order_id: string
  package: PackageId
  amount: number
  status: MidtransPaymentStatus
  payment_type: string | null
  channel: string | null
  premium_applied_at: string | null
  paid_at: string | null
  /** Batas waktu pembayaran (v2.53, migrasi 030); null untuk
   *  baris lama atau bila migrasi belum dijalankan. */
  expires_at: string | null
  created_at: string
  updated_at: string
}

/** Hasil pembuatan transaksi Snap lewat Edge Function. */
export interface CreateTransactionResult {
  ok: boolean
  token?: string
  orderId?: string
  /** True bila yang dikembalikan adalah order pending yang sama
   *  (resume v2.53), bukan order baru. */
  resumed?: boolean
  /** True bila order pending user ternyata sudah lunas di
   *  Midtrans; tidak ada token karena tidak ada yang perlu
   *  dibuka, premium sedang diaktifkan webhook. */
  alreadyPaid?: boolean
  /** Batas waktu pembayaran order ini (ISO), bila server
   *  menyertakannya. */
  expiresAt?: string | null
  /** Pesan ramah saat gagal. */
  message?: string
  /** True bila Edge Function belum ter-deploy. */
  notDeployed?: boolean
}

/** True bila error invoke menandakan function belum ter-deploy. */
function isNotDeployedError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '')
  const lower = message.toLowerCase()
  return (
    lower.includes('404') ||
    lower.includes('not found') ||
    lower.includes('failed to fetch') ||
    lower.includes('network')
  )
}

/**
 * Panggil satu aksi Edge Function midtrans-payments dan petakan
 * jawabannya. Server yang menetapkan harga; helper ini hanya
 * mengirim action + package_id. Tidak pernah melempar error.
 */
async function invokePaymentsAction(
  action: 'create_transaction' | 'resume_transaction',
  packageId: PackageId,
): Promise<CreateTransactionResult> {
  if (!isSupabaseConfigured() || !supabase) {
    return { ok: false, message: 'Fitur akun belum aktif' }
  }
  try {
    const { data, error } = await supabase.functions.invoke(
      'midtrans-payments',
      { body: { action, package_id: packageId } },
    )
    if (error) {
      return {
        ok: false,
        message: 'Pembayaran otomatis belum siap di server.',
        notDeployed: isNotDeployedError(error),
      }
    }
    const payload = (data ?? {}) as {
      ok?: unknown
      token?: unknown
      order_id?: unknown
      resumed?: unknown
      already_paid?: unknown
      expires_at?: unknown
      error?: unknown
    }
    if (payload.ok === true && payload.already_paid === true) {
      return {
        ok: true,
        alreadyPaid: true,
        orderId:
          typeof payload.order_id === 'string'
            ? payload.order_id
            : undefined,
      }
    }
    if (
      payload.ok === true &&
      typeof payload.token === 'string' &&
      typeof payload.order_id === 'string'
    ) {
      return {
        ok: true,
        token: payload.token,
        orderId: payload.order_id,
        resumed: payload.resumed === true,
        expiresAt:
          typeof payload.expires_at === 'string'
            ? payload.expires_at
            : null,
      }
    }
    return {
      ok: false,
      message:
        typeof payload.error === 'string'
          ? payload.error
          : 'Transaksi gagal dibuat, coba lagi ya.',
    }
  } catch (err) {
    return {
      ok: false,
      message: 'Pembayaran otomatis belum siap di server.',
      notDeployed: isNotDeployedError(err),
    }
  }
}

/**
 * Minta Edge Function midtrans-payments menyiapkan transaksi
 * Snap untuk paket ini. Sejak v2.53 server melanjutkan order
 * pending yang sama bila masih hidup (token yang sama dibuka
 * ulang), jadi hasil bisa bertanda resumed.
 */
export async function createMidtransTransaction(
  packageId: PackageId,
): Promise<CreateTransactionResult> {
  return invokePaymentsAction('create_transaction', packageId)
}

/**
 * Lanjutkan pembayaran pending untuk paket ini (tombol
 * "Lanjutkan pembayaran" di panel pending halaman Premium).
 * Semantik server identik dengan createMidtransTransaction:
 * token order pending yang sama dikembalikan selama order itu
 * masih pending dan belum kedaluwarsa.
 */
export async function resumeMidtransTransaction(
  packageId: PackageId,
): Promise<CreateTransactionResult> {
  return invokePaymentsAction('resume_transaction', packageId)
}

/** Hasil pembatalan transaksi lewat Edge Function (v2.57). */
export interface CancelTransactionResult {
  ok: boolean
  /** True bila order pending berhasil dibatalkan (di gateway
   *  dan ditandai di server). */
  cancelled?: boolean
  /** True bila order itu ternyata sudah lunas di Midtrans;
   *  tidak jadi dibatalkan, premium sedang diaktifkan webhook. */
  alreadyPaid?: boolean
  orderId?: string
  /** Pesan ramah saat gagal. */
  message?: string
  /** True bila Edge Function belum ter-deploy. */
  notDeployed?: boolean
}

/**
 * Batalkan order pending user untuk paket ini (tombol
 * "Batalkan pembayaran" di panel pending halaman Premium).
 * Server menanyakan status terakhir ke Midtrans dan hanya
 * menandai batal bila pembatalan terkonfirmasi; kegagalan
 * dikembalikan sebagai pesan jujur tanpa mengubah apa pun.
 * Tidak pernah melempar error.
 */
export async function cancelMidtransTransaction(
  packageId: PackageId,
): Promise<CancelTransactionResult> {
  if (!isSupabaseConfigured() || !supabase) {
    return { ok: false, message: 'Fitur akun belum aktif' }
  }
  try {
    const { data, error } = await supabase.functions.invoke(
      'midtrans-payments',
      { body: { action: 'cancel_transaction', package_id: packageId } },
    )
    if (error) {
      return {
        ok: false,
        message: 'Pembayaran otomatis belum siap di server.',
        notDeployed: isNotDeployedError(error),
      }
    }
    const payload = (data ?? {}) as {
      ok?: unknown
      cancelled?: unknown
      already_paid?: unknown
      order_id?: unknown
      error?: unknown
    }
    const orderId =
      typeof payload.order_id === 'string' ? payload.order_id : undefined
    if (payload.ok === true && payload.already_paid === true) {
      return { ok: true, alreadyPaid: true, orderId }
    }
    if (payload.ok === true && payload.cancelled === true) {
      return { ok: true, cancelled: true, orderId }
    }
    return {
      ok: false,
      message:
        typeof payload.error === 'string'
          ? payload.error
          : 'Pembatalan gagal, coba lagi ya.',
    }
  } catch (err) {
    return {
      ok: false,
      message: 'Pembayaran otomatis belum siap di server.',
      notDeployed: isNotDeployedError(err),
    }
  }
}

/* ---------------------------------------------------------------- */
/* Snap.js                                                           */
/* ---------------------------------------------------------------- */

interface SnapPayCallbacks {
  onSuccess?: (result: unknown) => void
  onPending?: (result: unknown) => void
  onError?: (result: unknown) => void
  onClose?: () => void
}

interface SnapJs {
  pay: (token: string, callbacks: SnapPayCallbacks) => void
}

declare global {
  interface Window {
    snap?: SnapJs
  }
}

let snapLoadPromise: Promise<SnapJs> | null = null

/**
 * Muat snap.js produksi sekali saja (script dengan atribut
 * data-client-key), lalu kembalikan objek window.snap. Gagal
 * memuat berarti promise ditolak dengan pesan ramah.
 */
export function loadSnapJs(): Promise<SnapJs> {
  if (typeof window !== 'undefined' && window.snap) {
    return Promise.resolve(window.snap)
  }
  if (snapLoadPromise) return snapLoadPromise
  const clientKey = getMidtransClientKey()
  snapLoadPromise = new Promise<SnapJs>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SNAP_JS_URL
    script.setAttribute('data-client-key', clientKey)
    script.async = true
    script.onload = () => {
      if (window.snap) {
        resolve(window.snap)
      } else {
        snapLoadPromise = null
        reject(new Error('Snap gagal dimuat, coba lagi ya.'))
      }
    }
    script.onerror = () => {
      snapLoadPromise = null
      reject(new Error('Snap gagal dimuat, periksa koneksimu lalu coba lagi ya.'))
    }
    document.head.appendChild(script)
  })
  return snapLoadPromise
}

/** Hasil akhir interaksi popup Snap dari sisi user. */
export type SnapOutcome = 'success' | 'pending' | 'error' | 'closed'

/**
 * Buka popup Snap untuk token ini dan tunggu hasil interaksi
 * user: success (dibayar), pending (menunggu dibayar, mis. VA
 * belum ditransfer), error (ditolak gateway), closed (popup
 * ditutup sebelum selesai). Status resmi tetap ditentukan
 * webhook di server, hasil ini hanya untuk tampilan.
 */
export async function payWithSnap(token: string): Promise<SnapOutcome> {
  const snap = await loadSnapJs()
  return new Promise<SnapOutcome>((resolve) => {
    let settled = false
    const done = (outcome: SnapOutcome) => {
      if (!settled) {
        settled = true
        resolve(outcome)
      }
    }
    try {
      snap.pay(token, {
        onSuccess: () => done('success'),
        onPending: () => done('pending'),
        onError: () => done('error'),
        onClose: () => done('closed'),
      })
    } catch {
      done('error')
    }
  })
}

/* ---------------------------------------------------------------- */
/* Riwayat pembayaran milik user (tabel payments, RLS pemilik)      */
/* ---------------------------------------------------------------- */

/** True bila error Postgres menandakan tabel payments belum ada. */
function isMissingTableError(error: { code?: string; message?: string }): boolean {
  if (error.code === '42P01' || error.code === 'PGRST205') return true
  const message = (error.message ?? '').toLowerCase()
  return message.includes('payments') && message.includes('relation')
}

const PAYMENT_COLUMNS =
  'id, order_id, package, amount, status, payment_type, channel, premium_applied_at, paid_at, expires_at, created_at, updated_at'

/** Kolom sebelum migrasi 030 (tanpa expires_at). */
const PAYMENT_COLUMNS_LEGACY =
  'id, order_id, package, amount, status, payment_type, channel, premium_applied_at, paid_at, created_at, updated_at'

/** True bila error menandakan kolom expires_at belum ada. */
function isMissingExpiresColumn(error: {
  code?: string
  message?: string
}): boolean {
  const message = (error.message ?? '').toLowerCase()
  return (
    message.includes('expires_at') &&
    (message.includes('column') || error.code === '42703')
  )
}

/**
 * Satu pembayaran milik user: 'pending' = pending terbaru,
 * 'latest' = terbaru apa pun statusnya. Bila kolom expires_at
 * belum ada (migrasi 030 belum jalan), query diulang dengan
 * kolom lama dan expires_at diisi null.
 */
async function queryMyPayment(
  userId: string,
  mode: 'pending' | 'latest',
): Promise<MidtransPayment | null> {
  if (!isSupabaseConfigured() || !supabase) return null
  const client = supabase
  const run = (columns: string) => {
    let query = client
      .from('payments')
      .select(columns)
      .eq('user_id', userId)
    if (mode === 'pending') query = query.eq('status', 'pending')
    return query
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
  }
  try {
    const first = await run(PAYMENT_COLUMNS)
    let data: unknown = first.data
    let error = first.error
    if (error && isMissingExpiresColumn(error)) {
      const retry = await run(PAYMENT_COLUMNS_LEGACY)
      error = retry.error
      data = retry.data
        ? {
            ...(retry.data as unknown as Record<string, unknown>),
            expires_at: null,
          }
        : retry.data
    }
    if (error) {
      if (!isMissingTableError(error)) {
        console.error('queryMyPayment gagal', error)
      }
      return null
    }
    return (data as MidtransPayment | null) ?? null
  } catch {
    return null
  }
}

/**
 * Pembayaran otomatis pending terbaru milik user (untuk banner
 * "ada pembayaran yang belum selesai" di halaman Premium).
 * Hasil null berarti tidak ada; tabel yang belum ada juga null.
 */
export async function getMyPendingMidtransPayment(
  userId: string | null | undefined,
): Promise<MidtransPayment | null> {
  if (!userId) return null
  return queryMyPayment(userId, 'pending')
}

/**
 * Pembayaran otomatis terbaru milik user apa pun statusnya
 * (untuk menampilkan status terakhir sesudah popup Snap).
 */
export async function getMyLatestMidtransPayment(
  userId: string | null | undefined,
): Promise<MidtransPayment | null> {
  if (!userId) return null
  return queryMyPayment(userId, 'latest')
}
