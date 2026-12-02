-- ============================================================================
-- Lolosin: migrasi 016, tutup kebocoran kode hadiah juara (v2.47, audit K1)
-- ============================================================================
--
-- *** WAJIB DIJALANKAN MANUAL OLEH DHINDA ***
-- File ini TIDAK otomatis jalan saat push kode. Jalankan di dashboard
-- Supabase proyek "lolosin" (SQL Editor > query baru > paste seluruh
-- isi file ini > Run), SETELAH migrasi 015 dan BERSAMAAN dengan deploy
-- app v2.47. Urutannya penting dua arah:
--   - App v2.47 membaca kode juara HANYA lewat RPC get_my_winner_code
--     di bawah; tanpa migrasi ini RPC belum ada dan kode juara tidak
--     tampil di app (daftar kemenangannya sendiri tetap tampil).
--   - App lama membaca kolom code langsung dari weekly_winners;
--     sesudah migrasi ini select itu DITOLAK server, jadi deploy app
--     v2.47 jangan sampai tertinggal jauh sesudah migrasi jalan.
--
-- LATAR (audit keamanan 2 Des 2026, temuan K1 + bughunt Temuan 7.2):
--   Policy weekly_winners_select_public (migrasi 001) memakai
--   using (true) untuk anon dan authenticated dan mencakup SEMUA
--   kolom, termasuk kolom code (ditambahkan migrasi 005): kode klaim
--   premium single-use milik juara global. Bughunt 2 Des 2026
--   membuktikan live bahwa anon (hanya publishable key, tanpa login)
--   bisa memilih kolom code. Siapa pun bisa membaca kode juara
--   terbaru lalu menebusnya lewat redeem_code atas nama akunnya
--   sendiri, dan juara asli menerima galat used_up.
--
-- YANG DILAKUKAN MIGRASI INI:
--   1. Akses baca kolom code dicabut dari peran klien (anon dan
--      authenticated). Karena Postgres menganggap hak SELECT tingkat
--      tabel mencakup semua kolom (jebakan yang sama seperti dicatat
--      migrasi 012 untuk UPDATE), pencabutan kolom sendirian tidak
--      cukup bila peran memegang hak tingkat tabel. Jadi hak SELECT
--      tingkat tabel dicabut dulu, lalu diberikan lagi HANYA untuk
--      kolom selain code. Kolom code tidak pernah diberikan ke peran
--      klien. Service role dan postgres tidak disentuh: Edge Function
--      kirim-kode-pemenang dan admin-actions tetap membaca kode
--      lewat service role seperti sekarang.
--   2. RPC security definer get_my_winner_code(): mengembalikan
--      baris kemenangan MILIK auth.uid() sendiri saja, lengkap
--      dengan kolom code, untuk tampilan in-app (banner hadiah dan
--      daftar kemenangan di Profil). Execute hanya untuk
--      authenticated, dicabut dari public dan anon (pola yang sama
--      seperti redeem_code di migrasi 004 dan set_beta_premium di
--      migrasi 012).
--
-- YANG TIDAK BERUBAH:
--   - Policy select weekly_winners tetap using (true): papan juara
--     publik tetap bisa membaca daftar pemenang (minggu, scope,
--     peringkat, user, total) seperti sekarang, hanya tanpa kolom
--     code. RLS mengatur baris; hak kolom di atas mengatur kolom.
--   - Panel admin di app (AdminPage, modul Juara) selama ini membaca
--     kolom code lewat peran authenticated, jadi sesudah migrasi ini
--     select-nya akan ditolak server. Itu jalur yang memang harus
--     pindah ke service role (admin-actions sudah membaca
--     weekly_winners lewat service role untuk kirim ulang email).
--     Perbaikannya di luar migrasi ini dan dicatat di laporan build.
--   - Kolom BARU apa pun yang ditambahkan ke weekly_winners sesudah
--     migrasi ini tidak otomatis bisa dibaca peran klien; berikan
--     grant select kolomnya secara eksplisit bila memang publik.
--
-- Aman di-run ulang: revoke dan grant idempotent, fungsi memakai
-- CREATE OR REPLACE.
--
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Cabut kolom code dari jangkauan baca peran klien
-- ----------------------------------------------------------------------------

-- Cabut hak tingkat tabel dulu (hak tingkat tabel mencakup semua
-- kolom, jadi selama hak ini ada, revoke kolom tidak berpengaruh),
-- lalu berikan lagi per kolom untuk semua kolom SELAIN code.
revoke select on public.weekly_winners from anon, authenticated;

grant select (
  id, week_start, scope, rank, user_id, total,
  premium_until, badge_awarded, email_sent_at
) on public.weekly_winners to anon, authenticated;

-- Pencabutan kolom eksplisit sesuai temuan K1: mendokumentasikan
-- niat dan berlaku sebagai lapisan tambahan. Kolom code memang
-- tidak termasuk daftar grant di atas.
revoke select (code) on public.weekly_winners from anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. RPC get_my_winner_code: kode juara hanya untuk pemiliknya
-- ----------------------------------------------------------------------------
--
-- Mengembalikan semua baris weekly_winners milik pemanggil
-- (auth.uid()), termasuk kolom code untuk juara global (NULL untuk
-- juara per formasi, sama seperti isi tabelnya). Urut minggu
-- terbaru dulu, sama seperti fetchMyWins di app. Pemanggil yang
-- belum login mendapat daftar kosong. Security definer: fungsi
-- jalan sebagai pemilik fungsi (postgres) sehingga bisa membaca
-- kolom code yang sudah dicabut dari peran klien, tapi saringannya
-- selalu auth.uid() pemanggil, jadi tidak ada jalur membaca kode
-- milik orang lain.

create or replace function public.get_my_winner_code()
returns table (
  week_start date,
  scope text,
  rank int,
  total int,
  code text,
  premium_until timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    return;
  end if;

  return query
    select
      ww.week_start,
      ww.scope,
      ww.rank,
      ww.total,
      ww.code,
      ww.premium_until
    from public.weekly_winners ww
    where ww.user_id = v_user
    order by ww.week_start desc, ww.scope asc, ww.rank asc;
end;
$$;

-- Hanya user login yang boleh memanggil (revoke dari public
-- supaya anon tidak bisa, pola yang sama seperti redeem_code).
revoke all on function public.get_my_winner_code() from public;
grant execute on function public.get_my_winner_code() to authenticated;
