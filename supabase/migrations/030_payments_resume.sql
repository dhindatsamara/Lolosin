-- ============================================================================
-- Lolosin: migrasi 030, kolom resume pembayaran Midtrans (v2.53)
-- ============================================================================
--
-- CARA PAKAI:
--   1. Buka dashboard Supabase proyek "lolosin".
--   2. Masuk ke SQL Editor, buat query baru.
--   3. Paste seluruh isi file ini, lalu klik Run.
--   4. Skrip ini aman di-run ulang: semua kolom memakai
--      ADD COLUMN IF NOT EXISTS.
--
-- LATAR (v2.53): sampai v2.52, setiap klik tombol bayar di halaman
-- Premium membuat order Midtrans BARU; order pending lama menumpuk
-- sampai kedaluwarsa dan user yang menutup popup Snap harus mulai
-- dari nol. Mulai v2.53, Edge Function midtrans-payments
-- MELANJUTKAN order pending yang sama: token Snap order lama
-- dibuka ulang selama transaksinya masih pending dan belum
-- kedaluwarsa (token Snap memang bisa dibuka ulang selama
-- transaksi belum berakhir).
--
-- YANG DITAMBAH ke tabel payments (migrasi 029):
--   - snap_redirect_url: URL halaman pembayaran Snap dari respons
--     pembuatan transaksi, disimpan sejak awal supaya bisa
--     dikembalikan lagi saat resume (snap_token sudah ada sejak
--     migrasi 029).
--   - expires_at: batas waktu pembayaran order ini. Untuk order
--     Snap diisi waktu pembuatan + 24 jam (mengikuti masa berlaku
--     bawaan transaksi Snap/VA Midtrans). Dipakai fungsi untuk
--     memutuskan resume vs buat baru, dan ditampilkan ke user di
--     panel pending halaman Premium ("berlaku sampai ...").
--
-- KEAMANAN: tidak ada perubahan RLS atau grant. Kolom baru ikut
-- terbaca pemilik lewat policy SELECT yang sudah ada (pemilik
-- memang boleh membaca barisnya sendiri); semua tulisan tetap
-- hanya lewat Edge Function (service role).
--
-- CATATAN:
--   - App dan fungsi tetap jalan bila migrasi ini belum
--     dijalankan: fungsi menoleransi kolom yang belum ada (resume
--     nonaktif, pembuatan order seperti v2.52), dan app
--     menoleransi expires_at kosong (info batas waktu disembunyikan).
--   - Urutan deploy v2.53: migrasi ini dijalankan MENEMPEL dengan
--     deploy ulang fungsi midtrans-payments dan push app.
--
-- ============================================================================

alter table public.payments
  add column if not exists snap_redirect_url text;

alter table public.payments
  add column if not exists expires_at timestamptz;

comment on column public.payments.snap_redirect_url is
  'URL halaman pembayaran Snap (v2.53), dikembalikan lagi saat order pending dilanjutkan.';
comment on column public.payments.expires_at is
  'Batas waktu pembayaran order (v2.53). Order Snap: pembuatan + 24 jam. Dipakai keputusan resume dan info batas waktu ke user.';
