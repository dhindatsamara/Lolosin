-- ============================================================================
-- Lolosin: migrasi 024, cabut kolom premium_until + is_admin dari
-- authenticated + RPC status akun sendiri (v2.50, audit R3 lanjutan)
-- ============================================================================
--
-- *** WAJIB DIJALANKAN MANUAL OLEH DHINDA ***
-- File ini TIDAK otomatis jalan saat push kode. Jalankan di dashboard
-- Supabase proyek "lolosin" (SQL Editor > query baru > paste seluruh
-- isi file ini > Run).
--
-- ============================================================================
-- !!! PERINGATAN KOPLING DEPLOY — BACA DULU !!!
-- ============================================================================
-- Migrasi ini WAJIB dijalankan MENEMPEL push app v2.50, persis pola
-- migrasi 016: jalankan file ini, lalu SEGERA push/deploy app v2.50
-- (dan deploy ulang Edge Function admin-actions versi v2.50).
--
-- Alasannya: app versi lama (yang masih live sebelum push v2.50)
-- membaca premium_until profil sendiri langsung dari tabel profiles
-- (lib/premium.ts), membaca is_admin langsung (lib/admin.ts), dan
-- modul Statistik AdminPage membaca is_premium + premium_until
-- SEMUA user langsung dari klien. Begitu hak SELECT dua kolom itu
-- dicabut dari authenticated di bagian 4, query-query lama itu
-- langsung error (42501 permission denied). App v2.50 sudah tidak
-- memakai jalur itu sama sekali: status sendiri lewat RPC
-- get_my_account_status() (bagian 1), statistik premium lewat aksi
-- premium_split di admin-actions (service role). Jeda antara migrasi
-- ini jalan dan app v2.50 live adalah jendela di mana status premium
-- dan gerbang admin di app lama tampil gagal baca (bukan crash:
-- helper app lama toleran error dan menampilkan status bukan
-- premium / bukan admin). Jaga jeda itu sependek mungkin.
--
-- LATAR (audit keamanan 2 Des 2026, temuan R3; bughunt 2 Des 2026
-- Temuan 7.3):
--   Migrasi 021 sudah mencabut premium_until dan is_admin dari anon.
--   Sisa R3: peran authenticated masih bisa memilih dua kolom itu
--   dari profil user LAIN, karena hak kolom Postgres berlaku per
--   peran untuk seluruh tabel, tidak bisa dibedakan per baris,
--   sedangkan app yang sah perlu membaca dua kolom itu untuk baris
--   MILIK SENDIRI (lib/premium.ts status premium, lib/admin.ts
--   gerbang panel admin). Migrasi 021 mendokumentasikan penutupan
--   penuh butuh jalur baca profil sendiri berpindah ke RPC.
--   Migrasi ini melakukan perpindahan itu.
--
-- YANG DILAKUKAN MIGRASI INI:
--   1. Tiga fungsi SECURITY DEFINER (search_path terkunci, pola
--      migrasi 016/020/023), execute HANYA untuk authenticated:
--      - get_my_account_status(): premium_until + is_admin mentah
--        milik auth.uid() pemanggil. Sengaja HANYA kolom mentah:
--        logika premium efektif (is_premium selama beta ATAU
--        premium_until aktif, BETA_END 13 Des 2026) tetap hidup di
--        app (lib/premium.ts), tidak diduplikasi di SQL supaya
--        tidak ada dua aturan yang bisa basi sendiri-sendiri.
--        is_premium tetap dibaca app dari select biasa karena
--        kolom itu TIDAK dicabut (bukan kolom sensitif R3).
--      - is_current_user_premium(): ekspresi premium persis yang
--        dipakai policy migrasi 012 dan 020, dibungkus definer
--        supaya policy tidak lagi menyentuh kolom premium_until
--        secara langsung (lihat poin 3).
--      - is_current_user_admin(): padanan untuk is_admin.
--   2. validate_tryout_result() (penjaga insert tryout_results,
--      migrasi 012/013/019) diubah menjadi SECURITY DEFINER.
--      Fungsi ini membaca profiles.is_premium + premium_until pada
--      SETIAP insert hasil tryout user login (gerbang gratis Akbar
--      migrasi 019). Sebagai fungsi invoker, bacaan itu memakai hak
--      kolom authenticated dan akan ikut ditolak begitu poin 4
--      jalan, yang berarti SEMUA insert tryout gagal. Isi fungsi
--      tidak berubah sama sekali: ia tidak bercabang pada
--      current_user atau auth.uid() (terverifikasi di badan fungsi
--      migrasi 019), hanya membaca baris profil NEW.user_id,
--      menghitung baris tryout user itu, dan raise bila melanggar;
--      sebagai definer bacaan itu berjalan sebagai pemilik fungsi
--      dan hasilnya identik. search_path dikunci ke public seperti
--      fungsi definer lain di repo ini.
--   3. Empat policy yang ekspresinya membaca langsung
--      profiles.premium_until / profiles.is_admin dibuat ulang
--      memakai fungsi pembantu poin 1, dengan sisa ekspresi
--      byte-per-byte sama seperti definisi terakhirnya:
--      - discussions_insert_premium_own (terakhir migrasi 012)
--      - game_sessions_insert_host (migrasi 020)
--      - discussions_delete_own_or_admin (terakhir migrasi 021)
--      - payment_claims_select_admin (migrasi 011)
--      Langkah ini membuat keempat policy kebal terhadap
--      pencabutan kolom poin 4 di bawah tafsir hak akses mana pun:
--      policy tidak lagi mereferensikan dua kolom itu sama sekali.
--   4. R3 untuk authenticated: hak SELECT tingkat tabel profiles
--      dicabut dari authenticated, lalu diberikan lagi HANYA untuk
--      kolom selain premium_until dan is_admin, ditambah pencabutan
--      kolom eksplisit untuk dua kolom itu. Bentuk ini meniru persis
--      migrasi 021 untuk anon (hak tingkat tabel mencakup semua
--      kolom, jadi revoke kolom sendirian tidak berpengaruh selama
--      hak tingkat tabel masih dipegang). Daftar kolom profiles
--      lengkap saat ini: id, username, formasi, created_at,
--      updated_at (001), is_premium (003), premium_until (004),
--      is_admin (009).
--
-- PEMERIKSAAN JALUR APP (grep menyeluruh src/, 3 Des 2026):
--   - Baca profil SENDIRI yang menyertakan dua kolom itu, dialihkan
--     di v2.50: lib/premium.ts getPremiumStatus (premium_until kini
--     dari RPC; is_premium tetap select biasa) dan lib/admin.ts
--     getAdminStatus (is_admin kini dari RPC).
--   - Baca profil ORANG LAIN tidak ada yang meminta dua kolom itu:
--     lib/battle.ts (id, username), lib/tryoutAkbar.ts (id,
--     username, formasi), lib/discussions.ts (id, username),
--     lib/auth.ts selectProfileById (id, username, formasi,
--     created_at, is_premium; profil sendiri) dan isUsernameAvailable
--     (id). Tidak ada select bintang ke profiles yang mengembalikan
--     baris; dua query hitung head di AdminPage Statistik diganti
--     memilih kolom id secara eksplisit di v2.50.
--   - Jalur admin atas user LAIN: daftar user, grant/revoke premium,
--     dan klaim pembayaran semua lewat Edge Function admin-actions
--     (service role, tidak terpengaruh hak kolom client). Satu
--     pengecualian lama, modul Statistik AdminPage yang menghitung
--     pembagian gratis vs premium dari select langsung
--     is_premium + premium_until 1000 profil, dipindah di v2.50 ke
--     aksi premium_split di admin-actions. Badge admin di daftar
--     user AdminPage berasal dari list_users (service role), bukan
--     select langsung.
--   - Fungsi definer lama yang menyentuh premium_until
--     (redeem_code 004, announce_weekly_winners 005/006/010,
--     get_my_winner_code 016, create_redeem_code 022) berjalan
--     sebagai pemilik fungsi; tidak terpengaruh. Trigger penjaga
--     kolom profiles (012) hanya membaca NEW/OLD; akses NEW/OLD
--     tidak melewati hak SELECT kolom. Policy select profiles
--     sendiri tidak mereferensikan kolom apa pun.
--
-- Aman di-run ulang: create or replace function, alter function,
-- revoke dan grant, serta drop policy if exists sebelum create,
-- semuanya idempotent.
--
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Fungsi SECURITY DEFINER: status akun sendiri + pembantu policy
-- ----------------------------------------------------------------------------

-- Status mentah akun pemanggil. Mengembalikan nol baris bila
-- pemanggil tidak punya baris profiles (atau belum login, tapi
-- anon memang tidak diberi execute). App menafsirkan premium_until
-- dengan logika efektifnya sendiri; fungsi ini tidak tahu-menahu
-- soal beta.
create or replace function public.get_my_account_status()
returns table (
  premium_until timestamptz,
  is_admin boolean
)
language sql
security definer
set search_path = public
stable
as $$
  select
    p.premium_until,
    coalesce(p.is_admin, false)
  from public.profiles p
  where p.id = auth.uid();
$$;

revoke all on function public.get_my_account_status() from public;
revoke all on function public.get_my_account_status() from anon;
grant execute on function public.get_my_account_status() to authenticated;

-- Ekspresi premium yang sama persis dengan policy migrasi 012
-- (tulis diskusi) dan 020 (host sesi): is_premium hanya selama beta
-- (sebelum Senin 14 Desember 2026 00:00 WITA), premium_until selama
-- masih di masa depan. Tanggal beta di sini mengikuti dua policy
-- itu; bila tanggal beta berubah, ubah di ketiga tempat (app
-- lib/premium.ts BETA_END, migrasi 012/020, dan fungsi ini).
create or replace function public.is_current_user_premium()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and (
        (is_premium is true
          and now() < '2026-12-14 00:00:00+08'::timestamptz)
        or (premium_until is not null and premium_until > now())
      )
  );
$$;

revoke all on function public.is_current_user_premium() from public;
revoke all on function public.is_current_user_premium() from anon;
grant execute on function public.is_current_user_premium() to authenticated;

create or replace function public.is_current_user_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and is_admin is true
  );
$$;

revoke all on function public.is_current_user_admin() from public;
revoke all on function public.is_current_user_admin() from anon;
grant execute on function public.is_current_user_admin() to authenticated;

-- ----------------------------------------------------------------------------
-- 2. validate_tryout_result menjadi SECURITY DEFINER
-- ----------------------------------------------------------------------------
--
-- Lihat header poin 2. Hanya atribut fungsi yang berubah; badan
-- fungsi (migrasi 019) tidak ditulis ulang di sini.

alter function public.validate_tryout_result() security definer;
alter function public.validate_tryout_result() set search_path = public;

-- ----------------------------------------------------------------------------
-- 3. Definisi ulang policy yang membaca langsung dua kolom itu
-- ----------------------------------------------------------------------------

-- 3a. Tulis diskusi hanya premium (definisi terakhir migrasi 012).
drop policy if exists discussions_insert_premium_own on public.discussions;
create policy discussions_insert_premium_own
  on public.discussions
  for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and public.is_current_user_premium()
  );

-- 3b. Host sesi Main Bareng wajib premium (migrasi 020).
drop policy if exists game_sessions_insert_host on public.game_sessions;
create policy game_sessions_insert_host
  on public.game_sessions
  for insert
  to authenticated
  with check (
    auth.uid() = host_id
    and public.is_current_user_premium()
  );

-- 3c. Hapus diskusi: penulis sendiri atau admin (definisi terakhir
-- migrasi 021).
drop policy if exists discussions_delete_own_or_admin on public.discussions;
create policy discussions_delete_own_or_admin
  on public.discussions
  for delete
  to authenticated
  using (
    auth.uid() = user_id
    or public.is_current_user_admin()
  );

-- 3d. Admin membaca semua klaim pembayaran (migrasi 011).
drop policy if exists payment_claims_select_admin on public.payment_claims;
create policy payment_claims_select_admin
  on public.payment_claims
  for select
  to authenticated
  using (public.is_current_user_admin());

-- ----------------------------------------------------------------------------
-- 4. R3: cabut premium_until dan is_admin dari jangkauan authenticated
-- ----------------------------------------------------------------------------

-- Cabut hak tingkat tabel dulu (hak tingkat tabel mencakup semua
-- kolom, jadi selama hak ini ada, revoke kolom tidak berpengaruh),
-- lalu berikan lagi per kolom untuk semua kolom SELAIN
-- premium_until dan is_admin. Pola sama persis dengan migrasi 021
-- untuk anon.
revoke select on public.profiles from authenticated;

grant select (
  id, username, formasi, created_at, updated_at, is_premium
) on public.profiles to authenticated;

-- Pencabutan kolom eksplisit: mendokumentasikan niat dan berlaku
-- sebagai lapisan tambahan. Dua kolom ini memang tidak termasuk
-- daftar grant di atas.
revoke select (premium_until, is_admin) on public.profiles from authenticated;
