/**
 * Edge Function Lolosin: midtrans-webhook (v2.52).
 *
 * Menerima notifikasi pembayaran dari Midtrans (Payment
 * Notification) dan menjadi SATU-SATUNYA jalur pengaktifan
 * premium dari pembayaran otomatis:
 *   1. Verifikasi signature_key = sha512(order_id + status_code
 *      + gross_amount + MIDTRANS_SERVER_KEY). Tanda tangan salah
 *      ditolak 403, tanpa pengecualian.
 *   2. Catat notifikasi ke tabel payments (status terakhir,
 *      payment_type, channel, payload mentah).
 *   3. Hanya settlement, atau capture dengan fraud_status accept,
 *      yang mengaktifkan premium, dan hanya sekali per order
 *      (idempoten lewat kolom premium_applied_at): Paket SKD
 *      premium_until 2099-12-31; Bulanan +30 hari menumpuk dari
 *      tanggal aktif terjauh. Logika keputusannya ada di
 *      logic.ts (murni, teruji unit).
 *   4. Notifikasi sah dengan status lain (pending, deny, expire,
 *      cancel, dan kawan-kawan) tetap dijawab 200 dan hanya
 *      memperbarui status baris.
 *
 * verify_jwt di dashboard WAJIB DIMATIKAN untuk fungsi ini:
 * Midtrans tidak membawa JWT Supabase, otentikasinya adalah
 * tanda tangan di atas. Jangan aktifkan verify_jwt, nanti semua
 * notifikasi Midtrans tertolak sebelum sampai ke kode ini.
 *
 * Secret yang dipakai (diset lewat dashboard):
 *   - MIDTRANS_SERVER_KEY (wajib): Server Key Midtrans produksi
 *     yang sama dengan yang dipakai midtrans-payments.
 * SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY disediakan otomatis
 * oleh Supabase di dalam function.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  computeNewPremiumUntil,
  decideWebhookAction,
  extractChannel,
  strField,
  verifyNotificationSignature,
  type MidtransNotificationLike,
} from './logic.ts'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'method tidak didukung' }, 405)
  }

  const serverKey = Deno.env.get('MIDTRANS_SERVER_KEY')
  if (!serverKey) {
    console.error('midtrans-webhook: MIDTRANS_SERVER_KEY belum diset')
    return jsonResponse({ ok: false, error: 'env tidak lengkap' }, 500)
  }
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceRoleKey) {
    console.error('midtrans-webhook: env Supabase tidak lengkap')
    return jsonResponse({ ok: false, error: 'env tidak lengkap' }, 500)
  }

  let notification: MidtransNotificationLike
  try {
    notification = (await req.json()) as MidtransNotificationLike
  } catch {
    return jsonResponse({ ok: false, error: 'body JSON tidak sah' }, 400)
  }

  // Otentikasi: tanda tangan Midtrans. Salah = 403, selesai.
  const signatureOk = await verifyNotificationSignature(
    notification,
    serverKey,
  )
  if (!signatureOk) {
    console.error(
      'midtrans-webhook: tanda tangan tidak cocok untuk order',
      strField(notification.order_id),
    )
    return jsonResponse({ ok: false, error: 'signature tidak sah' }, 403)
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const orderId = strField(notification.order_id)
  const { data: payment, error: paymentError } = await supabase
    .from('payments')
    .select(
      'id, order_id, user_id, package, amount, status, premium_applied_at',
    )
    .eq('order_id', orderId)
    .maybeSingle()
  if (paymentError) {
    console.error('midtrans-webhook: gagal membaca payments', paymentError)
    return jsonResponse({ ok: false, error: 'gagal membaca pembayaran' }, 500)
  }
  if (!payment) {
    // Tanda tangan sah tapi order tidak dikenal: tidak ada yang
    // bisa diperbarui. Tetap 200 supaya Midtrans tidak mengulang
    // pengiriman untuk order yang memang bukan milik kita.
    console.error('midtrans-webhook: order tidak dikenal', orderId)
    return jsonResponse({ ok: true, note: 'order tidak dikenal' })
  }

  // Pemeriksaan integritas tambahan: nominal notifikasi harus
  // sama dengan nominal baris (yang berasal dari harga server).
  // Tanda tangan yang sah sebenarnya sudah menutup ini, tapi bila
  // tetap tidak cocok, JANGAN aktifkan premium; catat payloadnya
  // dan jawab 200 supaya tidak diulang Midtrans.
  const notifiedAmount = Math.round(
    Number.parseFloat(strField(notification.gross_amount)),
  )
  if (!Number.isNaN(notifiedAmount) && notifiedAmount !== payment.amount) {
    console.error(
      'midtrans-webhook: nominal tidak cocok untuk order',
      orderId,
      notifiedAmount,
      payment.amount,
    )
    await supabase
      .from('payments')
      .update({
        raw_notification: notification as Record<string, unknown>,
        updated_at: new Date().toISOString(),
      })
      .eq('id', payment.id)
    return jsonResponse({ ok: true, note: 'nominal tidak cocok' })
  }

  const decision = decideWebhookAction(
    {
      status: payment.status as string,
      premium_applied_at: payment.premium_applied_at as string | null,
    },
    notification,
  )
  const nowIso = new Date().toISOString()

  // Catat notifikasi ke baris pembayaran.
  const { error: updateError } = await supabase
    .from('payments')
    .update({
      status: decision.newStatus,
      payment_type: strField(notification.payment_type) || null,
      channel: extractChannel(notification),
      raw_notification: notification as Record<string, unknown>,
      updated_at: nowIso,
      ...(decision.activate ? { paid_at: nowIso } : {}),
    })
    .eq('id', payment.id)
  if (updateError) {
    console.error('midtrans-webhook: gagal memperbarui payments', updateError)
    return jsonResponse(
      { ok: false, error: 'gagal memperbarui pembayaran' },
      500,
    )
  }

  if (!decision.activate) {
    return jsonResponse({ ok: true })
  }

  // Aktifkan / perpanjang premium pemilik pembayaran.
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, premium_until')
    .eq('id', payment.user_id)
    .maybeSingle()
  if (profileError || !profile) {
    console.error(
      'midtrans-webhook: profil pemilik tidak ditemukan',
      payment.user_id,
      profileError,
    )
    return jsonResponse({ ok: false, error: 'user tidak ditemukan' }, 500)
  }
  const newUntil = computeNewPremiumUntil(
    payment.package as string,
    (profile.premium_until as string | null) ?? null,
    new Date(),
  )
  const { error: premiumError } = await supabase
    .from('profiles')
    .update({ premium_until: newUntil })
    .eq('id', payment.user_id)
  if (premiumError) {
    console.error(
      'midtrans-webhook: gagal mengaktifkan premium',
      premiumError,
    )
    return jsonResponse(
      { ok: false, error: 'gagal mengaktifkan premium' },
      500,
    )
  }
  // Penanda idempotensi: sesudah baris ini, notifikasi settlement
  // berulang untuk order yang sama tidak mengaktifkan dua kali.
  const { error: appliedError } = await supabase
    .from('payments')
    .update({ premium_applied_at: nowIso, updated_at: nowIso })
    .eq('id', payment.id)
  if (appliedError) {
    console.error(
      'midtrans-webhook: gagal menandai premium_applied_at',
      appliedError,
    )
    return jsonResponse(
      { ok: false, error: 'gagal menandai pembayaran' },
      500,
    )
  }
  return jsonResponse({ ok: true, premium_until: newUntil })
})
