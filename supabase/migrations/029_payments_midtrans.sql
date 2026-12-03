-- ============================================================================
-- Lolosin: migrasi 029, tabel pembayaran gateway Midtrans (v2.52)
-- ============================================================================
--
-- CARA PAKAI:
--   1. Buka dashboard Supabase proyek "lolosin".
--   2. Masuk ke SQL Editor, buat query baru.
--   3. Paste seluruh isi file ini, lalu klik Run.
--   4. Skrip ini aman di-run ulang: tabel dan policy memakai
--      IF NOT EXISTS / DROP IF EXISTS.
--
-- NOMOR MIGRASI: paket ini direncanakan sebagai migrasi 026, tapi
-- nomor 024 dipakai v2.50 (kolom sensitif profil), 025-028 dipakai
-- v2.51 (skor Akbar server + seed kunci jawaban), jadi tabel
-- pembayaran gateway ini menjadi migrasi 029.
--
-- YANG DITAMBAH:
--   - payments: satu baris per transaksi pembayaran otomatis lewat
--     Midtrans (Snap). Baris dibuat Edge Function midtrans-payments
--     (service role) berstatus 'pending' saat user menekan tombol
--     bayar, lalu diperbarui Edge Function midtrans-webhook setiap
--     notifikasi Midtrans masuk. Premium user diaktifkan webhook
--     HANYA saat status settlement (atau capture dengan
--     fraud_status accept) dan hanya sekali per order (kolom
--     premium_applied_at menjadi penanda idempotensi).
--     Kolom: id, order_id (unik, id pesanan Midtrans), user_id
--     (ke profiles), package ('skd' atau 'monthly'), amount
--     (rupiah, dari harga server, bukan dari klien), status
--     (status transaksi Midtrans terakhir), payment_type (metode,
--     mis. bank_transfer / gopay / qris), channel (bank VA atau
--     kanal lain), snap_token, raw_notification (payload notifikasi
--     terakhir, jsonb), premium_applied_at, paid_at, created_at,
--     updated_at.
--
-- KEAMANAN (RLS):
--   - User hanya bisa SELECT baris miliknya sendiri (untuk
--     menampilkan status pembayaran di halaman Premium).
--   - Admin (profiles.is_admin) bisa SELECT semua baris.
--   - TIDAK ADA policy INSERT / UPDATE / DELETE dari client:
--     semua tulisan hanya lewat Edge Function (service role, yang
--     melewati RLS). User tidak bisa mengarang status settlement
--     untuk dirinya sendiri.
--   - GRANT hanya select ke role authenticated; anon tidak dapat
--     apa-apa.
--
-- CATATAN:
--   - Alur klaim QRIS manual (payment_claims, migrasi 011) TIDAK
--     berubah dan tetap menjadi cadangan. Tabel ini khusus jalur
--     otomatis Midtrans.
--   - Harga paket tetap BUKAN di database: sumber tunggal harga
--     adalah src/lib/pricing.ts; Edge Function midtrans-payments
--     memegang salinan harga server yang harus sama, dan kolom
--     amount mencatat nominal dari harga server itu.
--   - App tetap jalan bila migrasi ini belum dijalankan: tombol
--     bayar otomatis hanya tampil bila env client key terisi, dan
--     helper app menoleransi tabel yang belum ada.
--
-- ============================================================================

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id text not null unique,
  user_id uuid not null references public.profiles (id) on delete cascade,
  package text not null check (package in ('skd', 'monthly')),
  amount integer not null check (amount > 0),
  status text not null default 'pending'
    check (status in (
      'pending', 'settlement', 'capture', 'challenge', 'authorize',
      'deny', 'cancel', 'expire', 'failure',
      'refund', 'partial_refund'
    )),
  payment_type text,
  channel text,
  snap_token text,
  raw_notification jsonb,
  premium_applied_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indeks untuk daftar pembayaran admin (terbaru dulu) dan riwayat
-- pembayaran milik satu user.
create index if not exists payments_created_idx
  on public.payments (created_at desc);
create index if not exists payments_user_created_idx
  on public.payments (user_id, created_at desc);
create index if not exists payments_status_created_idx
  on public.payments (status, created_at desc);

alter table public.payments enable row level security;

-- User hanya bisa membaca pembayaran miliknya sendiri.
drop policy if exists payments_select_own on public.payments;
create policy payments_select_own
  on public.payments
  for select
  to authenticated
  using (auth.uid() = user_id);

-- Admin bisa membaca semua pembayaran (panel admin).
drop policy if exists payments_select_admin on public.payments;
create policy payments_select_admin
  on public.payments
  for select
  to authenticated
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = auth.uid()
        and profiles.is_admin = true
    )
  );

-- TIDAK ADA policy insert/update/delete: semua tulisan hanya lewat
-- Edge Function midtrans-payments dan midtrans-webhook (service
-- role). Sengaja tidak dibuat.

-- Hak akses tabel: select saja untuk user login.
grant select on public.payments to authenticated;
