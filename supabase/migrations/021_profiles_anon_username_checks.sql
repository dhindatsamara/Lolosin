-- ============================================================================
-- Lolosin: migrasi 021, cabut kolom sensitif profil dari anon + CHECK
-- username + moderasi diskusi berbasis is_admin (v2.47, audit R3 + sisa S3)
-- ============================================================================
--
-- *** WAJIB DIJALANKAN MANUAL OLEH DHINDA ***
-- File ini TIDAK otomatis jalan saat push kode. Jalankan di dashboard
-- Supabase proyek "lolosin" (SQL Editor > query baru > paste seluruh
-- isi file ini > Run), SETELAH migrasi 020 dan BERSAMAAN dengan deploy
-- app v2.47 gabungan. Bagian 1 (pengaman username) bisa MEMBATALKAN
-- migrasi ini dengan pesan yang jelas bila ada baris profiles lama
-- yang usernamenya belum ternormalisasi; selesaikan baris itu manual
-- dulu, lalu jalankan ulang file ini.
--
-- LATAR:
--   - R3 (audit keamanan 2 Des 2026 + bughunt Temuan 7.3): policy
--     profiles_select_public (migrasi 001) mengembalikan semua kolom
--     ke anon dan authenticated, termasuk premium_until dan is_admin
--     seluruh user. Bughunt membuktikan live bahwa anon (hanya
--     publishable key, tanpa login) bisa memilih kolom
--     premium_until dan is_admin. Itu memudahkan scraping daftar
--     user dan penargetan: siapa admin, siapa premium dan sampai
--     kapan.
--   - Sisa S3 (audit keamanan 2 Des 2026): normalisasi username
--     selama ini hanya ditegakkan aplikasi (src/lib/auth.ts,
--     normalizeUsername + pola ^[a-z0-9_]+$ dengan panjang 3-20).
--     Migrasi 015 sudah menutup keunikan case-insensitive lewat
--     indeks unik lower(username), tapi insert atau update langsung
--     lewat API masih bisa menyimpan username yang tidak
--     ternormalisasi (mis. huruf besar atau karakter di luar pola).
--     Pemeriksaan otorisasi berbasis username persis juga masih
--     tersisa di policy hapus diskusi (migrasi 005 memakai
--     username = 'dhindaimup'), padahal sejak migrasi 009 penanda
--     admin resmi adalah kolom is_admin.
--
-- YANG DILAKUKAN MIGRASI INI:
--   1. R3 untuk anon: hak SELECT tingkat tabel profiles dicabut dari
--      anon, lalu diberikan lagi HANYA untuk kolom selain
--      premium_until dan is_admin, ditambah pencabutan kolom
--      eksplisit untuk dua kolom itu. Bentuk ini mengikuti pelajaran
--      migrasi 012 dan 016: hak SELECT tingkat tabel di Postgres
--      mencakup semua kolom, jadi revoke kolom sendirian tidak
--      berpengaruh selama hak tingkat tabel masih dipegang peran
--      itu. Untuk authenticated TIDAK ada perubahan di migrasi ini;
--      alasannya didokumentasikan di bagian 1 bawah.
--   2. Sisa S3: pengaman otomatis (blok DO, pola migrasi 015) yang
--      membatalkan migrasi bila ada username lama yang melanggar,
--      lalu dua CHECK pada profiles: username = lower(username) dan
--      username ~ '^[a-z0-9_]{3,20}$' (pola dan rentang panjang sama
--      persis dengan USERNAME_PATTERN, USERNAME_MIN_LENGTH, dan
--      USERNAME_MAX_LENGTH di src/lib/auth.ts).
--   3. Sisa S3: policy hapus diskusi dibuat ulang supaya pemeriksaan
--      moderasinya berbasis is_admin (migrasi 009), bukan username
--      persis.
--
-- PEMERIKSAAN SELECT PROFILES SEBAGAI ANON (grep menyeluruh src/,
-- 2 Des 2026): semua jalur yang bisa berjalan tanpa login memakai
-- daftar kolom eksplisit dan TIDAK ada yang meminta premium_until
-- atau is_admin, dan tidak ada select bintang ke profiles:
--   - lib/tryoutAkbar.ts (papan Akbar, bisa dibuka tamu): select
--     id, username, formasi.
--   - lib/auth.ts isUsernameAvailable (cek ketersediaan saat
--     daftar, berjalan sebagai anon): select id.
--   - lib/discussions.ts (daftar diskusi bisa dibaca tamu, profil
--     penulis dimuat dari sini): select id, username.
--   - lib/leaderboard.ts tidak membaca profiles langsung; profil
--     untuk papan datang dari lib/tryoutAkbar.ts di atas.
--   Jalur yang meminta premium_until atau is_admin semuanya
--   berjalan sebagai authenticated untuk baris MILIK SENDIRI:
--   lib/premium.ts (is_premium, premium_until profil sendiri),
--   lib/admin.ts getAdminStatus (is_admin profil sendiri), dan
--   modul Statistik AdminPage (authenticated admin). Karena itu
--   pencabutan untuk anon tidak mematahkan jalur app mana pun, dan
--   TIDAK ada daftar kolom select di src/lib yang perlu diubah
--   untuk migrasi ini.
--
-- KEPUTUSAN R3 UNTUK AUTHENTICATED (didokumentasikan, tidak
-- dipaksakan): akses kolom premium_until dan is_admin untuk peran
-- authenticated TIDAK dicabut di migrasi ini. Alasannya teknis:
-- hak kolom di Postgres berlaku per peran untuk seluruh tabel,
-- tidak bisa dibedakan per baris, sedangkan app yang sah memang
-- perlu membaca premium_until profil SENDIRI (lib/premium.ts,
-- status premium) dan is_admin profil SENDIRI (lib/admin.ts,
-- gerbang tampilan panel admin) sebagai authenticated. Mencabut
-- dua kolom itu dari authenticated akan mematahkan kedua jalur
-- tersebut. Sisa risikonya diterima dengan sadar: user login mana
-- pun masih bisa membaca premium_until dan is_admin user lain
-- lewat API (informasi penargetan, bukan kredensial; status admin
-- sendiri memang dinyatakan bukan rahasia di migrasi 009, dan
-- penegakan aksi admin tetap di server lewat Edge Function
-- admin-actions). Penutupan penuh untuk authenticated butuh jalur
-- baca profil sendiri berpindah ke RPC atau view khusus, itu
-- perubahan arsitektur di luar migrasi ini.
--
-- Aman di-run ulang: revoke dan grant idempotent, CHECK di-drop
-- dulu sebelum ditambahkan lagi, policy di-drop dulu sebelum
-- dibuat ulang, dan blok pengaman hanya membaca.
--
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. R3: cabut premium_until dan is_admin dari jangkauan anon
-- ----------------------------------------------------------------------------

-- Cabut hak tingkat tabel dulu (hak tingkat tabel mencakup semua
-- kolom, jadi selama hak ini ada, revoke kolom tidak berpengaruh),
-- lalu berikan lagi per kolom untuk semua kolom SELAIN
-- premium_until dan is_admin. Kolom profiles lengkap saat ini:
-- id, username, formasi, created_at, updated_at (migrasi 001),
-- is_premium (003), premium_until (004), is_admin (009).
revoke select on public.profiles from anon;

grant select (
  id, username, formasi, created_at, updated_at, is_premium
) on public.profiles to anon;

-- Pencabutan kolom eksplisit sesuai temuan R3: mendokumentasikan
-- niat dan berlaku sebagai lapisan tambahan. Dua kolom ini memang
-- tidak termasuk daftar grant di atas.
revoke select (premium_until, is_admin) on public.profiles from anon;

-- ----------------------------------------------------------------------------
-- 2. Sisa S3: pengaman otomatis username lama
-- ----------------------------------------------------------------------------
--
-- Pola migrasi 015: periksa dulu, batalkan dengan pesan jelas bila
-- ada baris yang akan melanggar CHECK baru, supaya penambahan
-- CHECK tidak gagal di tengah dengan pesan mentah dan tidak ada
-- tebakan soal baris mana yang bermasalah.

do $$
declare
  v_jumlah integer;
  v_contoh text;
begin
  select count(*)
  into v_jumlah
  from public.profiles
  where username <> lower(username)
    or username !~ '^[a-z0-9_]{3,20}$';

  if v_jumlah > 0 then
    select string_agg(username, ', ')
    into v_contoh
    from (
      select username
      from public.profiles
      where username <> lower(username)
        or username !~ '^[a-z0-9_]{3,20}$'
      order by username
      limit 5
    ) as contoh;

    raise exception
      'Migrasi 021 DIBATALKAN: ditemukan % baris profiles dengan username yang belum ternormalisasi (contoh: %). Normalisasi atau ganti username baris itu manual lebih dulu (huruf kecil semua, hanya huruf kecil, angka, atau underscore, panjang 3-20), lalu jalankan ulang migrasi ini. Tidak ada perubahan yang dibuat oleh bagian pengaman ini.',
      v_jumlah, v_contoh;
  end if;

  raise notice 'Migrasi 021: semua username sudah ternormalisasi; lanjut menambah CHECK.';
end $$;

-- ----------------------------------------------------------------------------
-- 3. Sisa S3: CHECK username ternormalisasi di profiles
-- ----------------------------------------------------------------------------

alter table public.profiles
  drop constraint if exists profiles_username_lowercase;
alter table public.profiles
  add constraint profiles_username_lowercase
  check (username = lower(username));

alter table public.profiles
  drop constraint if exists profiles_username_pattern;
alter table public.profiles
  add constraint profiles_username_pattern
  check (username ~ '^[a-z0-9_]{3,20}$');

-- ----------------------------------------------------------------------------
-- 4. Sisa S3: moderasi hapus diskusi berbasis is_admin
-- ----------------------------------------------------------------------------
--
-- Definisi ulang policy dari migrasi 005 dengan isi yang sama,
-- kecuali pemeriksaan moderatornya: dulu username persis, sekarang
-- kolom is_admin (migrasi 009). Penulis tetap bisa menghapus
-- komentarnya sendiri.

drop policy if exists discussions_delete_own_or_admin on public.discussions;
create policy discussions_delete_own_or_admin
  on public.discussions
  for delete
  to authenticated
  using (
    auth.uid() = user_id
    or exists (
      select 1
      from public.profiles
      where id = auth.uid()
        and is_admin is true
    )
  );
