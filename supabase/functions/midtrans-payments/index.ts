/**
 * Edge Function Lolosin: midtrans-payments (v2.53, cancel v2.57).
 *
 * Satu-satunya pembuat transaksi pembayaran otomatis Midtrans.
 * Aksi (POST JSON { action, ...params }):
 *   - create_transaction { package_id }: buat transaksi Snap
 *     untuk user yang login, ATAU lanjutkan order pending yang
 *     sama (lihat resume di bawah). Harga diambil dari peta harga
 *     SERVER di bawah (salinan src/lib/pricing.ts, sumber harga
 *     tunggal app); nominal dari klien TIDAK pernah dipercaya
 *     dan tidak dibaca sama sekali.
 *   - resume_transaction { package_id }: penegasan aksi di atas
 *     untuk tombol "Lanjutkan pembayaran" di panel pending
 *     halaman Premium; perilaku get-or-create-nya identik.
 *   - cancel_transaction { package_id }: batalkan order pending
 *     user untuk paket ini (v2.57, tombol "Batalkan pembayaran"
 *     di panel pending). Status terakhir ditanyakan dulu ke
 *     Midtrans: sudah lunas berarti already_paid (tidak ditandai
 *     batal), sudah mati berarti cukup ditandai lokal, masih
 *     pending berarti API cancel Midtrans dipanggil dan baris
 *     ditandai 'cancel' hanya bila gateway mengonfirmasi.
 *     Kegagalan API menghasilkan error jujur TANPA tanda lokal,
 *     supaya user bisa mencoba lagi.
 *
 * RESUME ORDER PENDING (v2.53): sebelum membuat order baru,
 * fungsi mencari baris payments pending milik user untuk paket
 * yang sama yang punya snap_token dan belum kedaluwarsa
 * (keputusan murninya di logic.ts, teruji unit). Status terakhir
 * order itu ditanyakan ke Midtrans:
 *   - masih pending: token Snap order ITU dikembalikan
 *     (snap_token + snap_redirect_url disimpan sejak pembuatan,
 *     migrasi 029 + 030), popup membuka transaksi yang sama,
 *     nomor VA dan batas waktunya tidak berubah.
 *   - sudah lunas (settlement/capture): TIDAK dibuat order baru
 *     dan token tidak dibuka ulang; pemanggil menerima penanda
 *     already_paid. Premium tetap hanya diaktifkan webhook.
 *   - sudah mati (expire/cancel/deny): baris ditutup mengikuti
 *     status Midtrans, lalu order baru dibuat.
 *   - status Midtrans tidak terjangkau: jatuh ke batas waktu
 *     lokal di baris (expires_at); belum lewat berarti resume.
 * Premium TIDAK diaktifkan di sini: pengaktifan hanya oleh
 * midtrans-webhook sesudah notifikasi settlement yang tanda
 * tangannya sah.
 *
 * Keamanan: request WAJIB membawa JWT user (verify_jwt di
 * dashboard HARUS tetap AKTIF untuk fungsi ini, bedakan dengan
 * midtrans-webhook yang mati). Server Key hanya dibaca dari
 * secret MIDTRANS_SERVER_KEY, tidak pernah dikirim ke klien.
 *
 * Secret yang dipakai (diset lewat dashboard):
 *   - MIDTRANS_SERVER_KEY (wajib): Server Key Midtrans produksi
 *     (key khusus "lolosin web": Snap Checkout Write).
 * SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY disediakan otomatis
 * oleh Supabase di dalam function.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  cancelPrecheck,
  cancelResultFromApi,
  classifyMidtransStatus,
  deadStatusForLocal,
  pickResumableSnapRow,
  snapExpiresAt,
  type MidtransStatusClass,
  type PendingPaymentLike,
} from './logic.ts'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const SNAP_API_URL = 'https://app.midtrans.com/snap/v1/transactions'
const STATUS_API_BASE = 'https://api.midtrans.com/v2'

/**
 * Harga server per paket (rupiah). WAJIB sama dengan
 * src/lib/pricing.ts (PACKAGES): ubah harga di sana, ubah juga
 * di sini. Nominal dari klien tidak dipakai sama sekali.
 */
const SERVER_PACKAGES: Record<string, { label: string; price: number }> = {
  skd: { label: 'Paket SKD Lolosin', price: 69000 },
  monthly: { label: 'Bulanan Lolosin', price: 20000 },
}

const ORDER_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}

/** Acak 8 karakter untuk keunikan order_id (crypto, bukan Math.random). */
function randomSuffix(): string {
  let out = ''
  while (out.length < 8) {
    const bytes = new Uint8Array(8)
    crypto.getRandomValues(bytes)
    for (const b of bytes) {
      if (out.length >= 8) break
      if (b >= 248) continue
      out += ORDER_ALPHABET[b % ORDER_ALPHABET.length]
    }
  }
  return out
}

/** order_id unik, maksimal 50 karakter (batas Midtrans). */
function makeOrderId(packageId: string): string {
  const time = Date.now().toString(36).toUpperCase()
  return `LOLOSIN-${packageId.toUpperCase()}-${time}-${randomSuffix()}`
}

/** True bila error menandakan tabel payments belum ada (migrasi 029). */
function isMissingPaymentsTable(error: {
  code?: string
  message?: string
}): boolean {
  if (error.code === '42P01' || error.code === 'PGRST205') return true
  const message = (error.message ?? '').toLowerCase()
  return message.includes('payments') && message.includes('relation')
}

/** True bila error menandakan kolom migrasi 030 belum ada. */
function isMissingResumeColumn(error: {
  code?: string
  message?: string
}): boolean {
  const message = (error.message ?? '').toLowerCase()
  return (
    (message.includes('snap_redirect_url') ||
      message.includes('expires_at')) &&
    (message.includes('column') || error.code === '42703')
  )
}

type SupabaseClient = ReturnType<typeof createClient>

/**
 * Ambil baris pending terbaru milik user (semua paket, penyaringan
 * per paket dilakukan logic.pickResumableSnapRow). Bila kolom
 * migrasi 030 belum ada, jatuh ke kolom dasar v2.52 (resume tetap
 * jalan dari snap_token, expires_at dianggap kosong).
 */
async function fetchPendingRows(
  supabase: SupabaseClient,
  userId: string,
): Promise<PendingPaymentLike[]> {
  const full = await supabase
    .from('payments')
    .select(
      'id, order_id, package, status, snap_token, snap_redirect_url, expires_at, created_at',
    )
    .eq('user_id', userId)
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .limit(10)
  if (!full.error) {
    return (full.data ?? []) as unknown as PendingPaymentLike[]
  }
  if (!isMissingResumeColumn(full.error)) {
    if (!isMissingPaymentsTable(full.error)) {
      console.error('midtrans-payments: gagal membaca payments', full.error)
    }
    return []
  }
  const basic = await supabase
    .from('payments')
    .select('id, order_id, package, status, snap_token, created_at')
    .eq('user_id', userId)
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .limit(10)
  if (basic.error) return []
  return ((basic.data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    order_id: String(r.order_id),
    package: String(r.package),
    status: String(r.status),
    snap_token: typeof r.snap_token === 'string' ? r.snap_token : null,
    snap_redirect_url: null,
    expires_at: null,
    created_at: String(r.created_at),
  }))
}

/** Tanyakan status terakhir satu order ke Midtrans. Kegagalan
 *  jaringan/HTTP menghasilkan kelas 'unknown' (keputusan lokal). */
async function checkMidtransStatus(
  orderId: string,
  serverKey: string,
): Promise<{ cls: MidtransStatusClass; transactionStatus: string }> {
  try {
    const basic = btoa(`${serverKey}:`)
    const res = await fetch(
      `${STATUS_API_BASE}/${encodeURIComponent(orderId)}/status`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Basic ${basic}`,
        },
      },
    )
    if (res.status < 200 || res.status >= 300) {
      return { cls: 'unknown', transactionStatus: '' }
    }
    const body = (await res.json().catch(() => ({}))) as Record<
      string,
      unknown
    >
    const transactionStatus =
      typeof body.transaction_status === 'string'
        ? body.transaction_status
        : ''
    return {
      cls: classifyMidtransStatus(transactionStatus, body.fraud_status),
      transactionStatus,
    }
  } catch {
    return { cls: 'unknown', transactionStatus: '' }
  }
}

/**
 * Panggil API cancel Midtrans untuk satu order
 * (POST /v2/{order_id}/cancel, auth Server Key sama seperti cek
 * status). Mengembalikan status HTTP + status transaksi dari
 * badan jawaban; null HANYA bila jaringan gagal total (fetch
 * melempar), supaya pemanggil bisa membedakan "gateway tidak
 * terjangkau" dari "gateway menjawab tidak".
 */
async function callMidtransCancel(
  orderId: string,
  serverKey: string,
): Promise<{
  httpStatus: number
  transactionStatus: string
  fraudStatus: string
} | null> {
  try {
    const basic = btoa(`${serverKey}:`)
    const res = await fetch(
      `${STATUS_API_BASE}/${encodeURIComponent(orderId)}/cancel`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Basic ${basic}`,
        },
      },
    )
    const body = (await res.json().catch(() => ({}))) as Record<
      string,
      unknown
    >
    return {
      httpStatus: res.status,
      transactionStatus:
        typeof body.transaction_status === 'string'
          ? body.transaction_status
          : '',
      fraudStatus:
        typeof body.fraud_status === 'string' ? body.fraud_status : '',
    }
  } catch {
    return null
  }
}

/** Hasil get-or-create transaksi Snap untuk dikembalikan ke app. */
interface SnapOrderResult {
  status: number
  body: Record<string, unknown>
}

/**
 * Inti kedua aksi: lanjutkan order pending yang masih hidup bila
 * ada, selain itu buat order baru persis seperti v2.52 (baris
 * pending dulu, lalu Snap API; token + redirect + batas waktu
 * disimpan ke baris untuk resume berikutnya).
 */
async function getOrCreateSnapOrder(args: {
  supabase: SupabaseClient
  serverKey: string
  callerId: string
  callerEmail: string | null
  packageId: string
}): Promise<SnapOrderResult> {
  const { supabase, serverKey, callerId, callerEmail, packageId } = args
  const pkg = SERVER_PACKAGES[packageId]
  const now = new Date()

  // 1) Cari kandidat resume.
  const rows = await fetchPendingRows(supabase, callerId)
  const candidate = pickResumableSnapRow(rows, packageId, now)
  if (candidate) {
    const check = await checkMidtransStatus(candidate.order_id, serverKey)
    if (check.cls === 'resumable' || check.cls === 'unknown') {
      // Masih pending di Midtrans, atau Midtrans tidak terjangkau
      // dan batas waktu lokal belum lewat: buka token yang sama.
      return {
        status: 200,
        body: {
          ok: true,
          resumed: true,
          order_id: candidate.order_id,
          token: candidate.snap_token,
          redirect_url: candidate.snap_redirect_url ?? null,
          expires_at: candidate.expires_at ?? null,
        },
      }
    }
    if (check.cls === 'paid') {
      // Sudah lunas: jangan gandakan order. Premium diaktifkan
      // webhook dari notifikasinya; app cukup menyegarkan status.
      return {
        status: 200,
        body: {
          ok: true,
          already_paid: true,
          order_id: candidate.order_id,
        },
      }
    }
    // dead: tutup baris mengikuti status Midtrans, lanjut buat baru.
    await supabase
      .from('payments')
      .update({
        status: deadStatusForLocal(check.transactionStatus),
        updated_at: new Date().toISOString(),
      })
      .eq('id', candidate.id)
  }

  // 2) Buat order baru.
  const orderId = makeOrderId(packageId)
  const expiresAt = snapExpiresAt(now)

  const { data: inserted, error: insertError } = await supabase
    .from('payments')
    .insert({
      order_id: orderId,
      user_id: callerId,
      package: packageId,
      amount: pkg.price,
      status: 'pending',
    })
    .select('id')
    .single()
  if (insertError || !inserted) {
    if (insertError && isMissingPaymentsTable(insertError)) {
      return {
        status: 500,
        body: { ok: false, error: 'migrasi 029 belum dijalankan' },
      }
    }
    console.error(
      'midtrans-payments: gagal membuat baris payments',
      insertError,
    )
    return {
      status: 500,
      body: { ok: false, error: 'gagal membuat pembayaran, coba lagi ya' },
    }
  }
  const insertedId = (inserted as { id: string }).id

  let snapStatus = 0
  let snapBody: Record<string, unknown> = {}
  try {
    const basic = btoa(`${serverKey}:`)
    const res = await fetch(SNAP_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Basic ${basic}`,
      },
      body: JSON.stringify({
        transaction_details: {
          order_id: orderId,
          gross_amount: pkg.price,
        },
        item_details: [
          {
            id: packageId,
            price: pkg.price,
            quantity: 1,
            name: pkg.label,
          },
        ],
        ...(callerEmail
          ? { customer_details: { email: callerEmail } }
          : {}),
      }),
    })
    snapStatus = res.status
    snapBody = (await res.json().catch(() => ({}))) as Record<
      string,
      unknown
    >
  } catch (err) {
    console.error('midtrans-payments: Snap API tidak terjangkau', err)
    await supabase
      .from('payments')
      .update({
        status: 'failure',
        raw_notification: { create_error: 'snap tidak terjangkau' },
        updated_at: new Date().toISOString(),
      })
      .eq('id', insertedId)
    return {
      status: 502,
      body: {
        ok: false,
        error: 'gateway pembayaran tidak terjangkau, coba lagi ya',
      },
    }
  }

  const snapToken = typeof snapBody.token === 'string' ? snapBody.token : ''
  if (snapStatus < 200 || snapStatus >= 300 || !snapToken) {
    const messages = Array.isArray(snapBody.error_messages)
      ? (snapBody.error_messages as unknown[]).join('; ')
      : typeof snapBody.status_message === 'string'
        ? snapBody.status_message
        : `HTTP ${snapStatus}`
    console.error('midtrans-payments: Snap menolak transaksi', messages)
    await supabase
      .from('payments')
      .update({
        status: 'failure',
        raw_notification: { create_error: messages },
        updated_at: new Date().toISOString(),
      })
      .eq('id', insertedId)
    return {
      status: 502,
      body: {
        ok: false,
        error: 'gateway menolak transaksi, coba lagi ya',
        detail: messages,
      },
    }
  }

  const redirectUrl =
    typeof snapBody.redirect_url === 'string' ? snapBody.redirect_url : null

  // Simpan token + redirect + batas waktu untuk resume berikutnya.
  // Bila kolom migrasi 030 belum ada, simpan token saja seperti
  // v2.52 (resume tetap jalan, info batas waktu kosong).
  const fullUpdate = await supabase
    .from('payments')
    .update({
      snap_token: snapToken,
      snap_redirect_url: redirectUrl,
      expires_at: expiresAt,
      updated_at: new Date().toISOString(),
    })
    .eq('id', insertedId)
  if (fullUpdate.error && isMissingResumeColumn(fullUpdate.error)) {
    await supabase
      .from('payments')
      .update({
        snap_token: snapToken,
        updated_at: new Date().toISOString(),
      })
      .eq('id', insertedId)
  }

  return {
    status: 200,
    body: {
      ok: true,
      resumed: false,
      order_id: orderId,
      token: snapToken,
      redirect_url: redirectUrl,
      expires_at: expiresAt,
    },
  }
}

/**
 * Batalkan order pending user untuk paket ini (v2.57). Baris
 * yang dibatalkan adalah kandidat resume yang sama yang akan
 * dilanjutkan tombol "Lanjutkan pembayaran" (pending + paket
 * sama + token tersimpan + belum kedaluwarsa), jadi yang
 * dibatalkan selalu order yang sedang ditampilkan panel
 * pending. Alurnya:
 *   1. Tanya status terakhir ke Midtrans (keputusan murninya
 *      cancelPrecheck di logic.ts).
 *   2. Sudah lunas: already_paid, baris TIDAK disentuh.
 *      Sudah mati: tandai lokal mengikuti status Midtrans.
 *      Masih pending / tidak terjangkau: panggil API cancel;
 *      baris ditandai HANYA bila gateway mengonfirmasi
 *      (cancelResultFromApi). API gagal total atau jawaban
 *      tidak meyakinkan: error jujur, baris tetap pending.
 */
async function cancelSnapOrder(args: {
  supabase: SupabaseClient
  serverKey: string
  callerId: string
  packageId: string
}): Promise<SnapOrderResult> {
  const { supabase, serverKey, callerId, packageId } = args

  const rows = await fetchPendingRows(supabase, callerId)
  const candidate = pickResumableSnapRow(rows, packageId, new Date())
  if (!candidate) {
    return {
      status: 404,
      body: {
        ok: false,
        error: 'tidak ada pembayaran pending yang bisa dibatalkan',
      },
    }
  }

  const markLocal = async (
    localStatus: 'expire' | 'cancel' | 'deny' | 'failure',
  ): Promise<SnapOrderResult> => {
    await supabase
      .from('payments')
      .update({
        status: localStatus,
        updated_at: new Date().toISOString(),
      })
      .eq('id', candidate.id)
    return {
      status: 200,
      body: { ok: true, cancelled: true, order_id: candidate.order_id },
    }
  }

  const check = await checkMidtransStatus(candidate.order_id, serverKey)
  const pre = cancelPrecheck(check.cls, check.transactionStatus)
  if (pre.kind === 'already_paid') {
    return {
      status: 200,
      body: {
        ok: true,
        already_paid: true,
        order_id: candidate.order_id,
      },
    }
  }
  if (pre.kind === 'mark_local') {
    return markLocal(pre.localStatus)
  }

  const api = await callMidtransCancel(candidate.order_id, serverKey)
  if (!api) {
    return {
      status: 502,
      body: {
        ok: false,
        error: 'gateway pembayaran tidak terjangkau, coba lagi ya',
      },
    }
  }
  const outcome = cancelResultFromApi(
    api.httpStatus,
    api.transactionStatus,
    api.fraudStatus,
  )
  if (outcome.kind === 'cancelled') {
    return markLocal(outcome.localStatus)
  }
  if (outcome.kind === 'already_paid') {
    return {
      status: 200,
      body: {
        ok: true,
        already_paid: true,
        order_id: candidate.order_id,
      },
    }
  }
  console.error(
    'midtrans-payments: cancel belum dikonfirmasi gateway',
    candidate.order_id,
    api.httpStatus,
    api.transactionStatus,
  )
  return {
    status: 502,
    body: {
      ok: false,
      error: 'pembatalan belum berhasil, coba lagi ya',
    },
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: CORS_HEADERS })
  }
  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'method tidak didukung' }, 405)
  }

  const serverKey = Deno.env.get('MIDTRANS_SERVER_KEY')
  if (!serverKey) {
    console.error('midtrans-payments: MIDTRANS_SERVER_KEY belum diset')
    return jsonResponse({ ok: false, error: 'env tidak lengkap' }, 500)
  }
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceRoleKey) {
    console.error('midtrans-payments: env Supabase tidak lengkap')
    return jsonResponse({ ok: false, error: 'env tidak lengkap' }, 500)
  }
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  // Validasi JWT pemanggil (verify_jwt aktif + cek manual di sini,
  // pola yang sama seperti admin-actions).
  const authHeader = req.headers.get('Authorization') ?? ''
  const token = authHeader.startsWith('Bearer ')
    ? authHeader.slice('Bearer '.length)
    : ''
  if (!token) {
    return jsonResponse({ ok: false, error: 'unauthorized' }, 401)
  }
  const { data: userData, error: userError } =
    await supabase.auth.getUser(token)
  const callerId = userData?.user?.id ?? null
  if (userError || !callerId) {
    return jsonResponse({ ok: false, error: 'unauthorized' }, 401)
  }
  const callerEmail = userData?.user?.email ?? null

  let body: Record<string, unknown>
  try {
    body = (await req.json()) as Record<string, unknown>
  } catch {
    return jsonResponse({ ok: false, error: 'body JSON tidak sah' }, 400)
  }
  const action = typeof body.action === 'string' ? body.action : ''
  if (
    action !== 'create_transaction' &&
    action !== 'resume_transaction' &&
    action !== 'cancel_transaction'
  ) {
    return jsonResponse({ ok: false, error: 'action tidak dikenal' }, 400)
  }

  const packageId = typeof body.package_id === 'string'
    ? body.package_id
    : ''
  const pkg = SERVER_PACKAGES[packageId]
  if (!pkg) {
    return jsonResponse({ ok: false, error: 'paket tidak dikenal' }, 400)
  }

  if (action === 'cancel_transaction') {
    const cancelled = await cancelSnapOrder({
      supabase,
      serverKey,
      callerId,
      packageId,
    })
    return jsonResponse(cancelled.body, cancelled.status)
  }

  const result = await getOrCreateSnapOrder({
    supabase,
    serverKey,
    callerId,
    callerEmail,
    packageId,
  })
  return jsonResponse(result.body, result.status)
})
