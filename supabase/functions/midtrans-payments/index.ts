/**
 * Edge Function Lolosin: midtrans-payments (v2.52).
 *
 * Satu-satunya pembuat transaksi pembayaran otomatis Midtrans.
 * Aksi (POST JSON { action, ...params }):
 *   - create_transaction { package_id }: buat transaksi Snap
 *     untuk user yang login. Harga diambil dari peta harga
 *     SERVER di bawah (salinan src/lib/pricing.ts, sumber harga
 *     tunggal app); nominal dari klien TIDAK pernah dipercaya
 *     dan tidak dibaca sama sekali. Baris payments berstatus
 *     pending dibuat dulu, lalu Snap API Midtrans produksi
 *     dipanggil; snap token + order_id dikembalikan ke app
 *     untuk membuka popup Snap. Premium TIDAK diaktifkan di
 *     sini: pengaktifan hanya oleh midtrans-webhook sesudah
 *     notifikasi settlement yang tanda tangannya sah.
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

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const SNAP_API_URL = 'https://app.midtrans.com/snap/v1/transactions'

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
  if (action !== 'create_transaction') {
    return jsonResponse({ ok: false, error: 'action tidak dikenal' }, 400)
  }

  const packageId = typeof body.package_id === 'string'
    ? body.package_id
    : ''
  const pkg = SERVER_PACKAGES[packageId]
  if (!pkg) {
    return jsonResponse({ ok: false, error: 'paket tidak dikenal' }, 400)
  }

  const orderId = makeOrderId(packageId)

  // Baris pembayaran dibuat dulu berstatus pending; webhook yang
  // akan mengubah statusnya mengikuti notifikasi Midtrans.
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
      return jsonResponse(
        { ok: false, error: 'migrasi 029 belum dijalankan' },
        500,
      )
    }
    console.error('midtrans-payments: gagal membuat baris payments', insertError)
    return jsonResponse(
      { ok: false, error: 'gagal membuat pembayaran, coba lagi ya' },
      500,
    )
  }

  // Panggil Snap API Midtrans produksi.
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
      .eq('id', inserted.id)
    return jsonResponse(
      { ok: false, error: 'gateway pembayaran tidak terjangkau, coba lagi ya' },
      502,
    )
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
      .eq('id', inserted.id)
    return jsonResponse(
      {
        ok: false,
        error: 'gateway menolak transaksi, coba lagi ya',
        detail: messages,
      },
      502,
    )
  }

  await supabase
    .from('payments')
    .update({
      snap_token: snapToken,
      updated_at: new Date().toISOString(),
    })
    .eq('id', inserted.id)

  return jsonResponse({
    ok: true,
    order_id: orderId,
    token: snapToken,
    redirect_url:
      typeof snapBody.redirect_url === 'string'
        ? snapBody.redirect_url
        : null,
  })
})
