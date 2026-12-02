-- ============================================================================
-- Lolosin: migrasi 015, keunikan username tidak peka huruf (v2.44)
-- ============================================================================
--
-- CARA PAKAI:
--   1. Buka dashboard Supabase proyek "lolosin".
--   2. Masuk ke SQL Editor, buat query baru.
--   3. Jalankan dulu KUERI AUDIT DUPLIKAT di bagian 0 di bawah
--      (sebagai query terpisah). Bila hasilnya tidak kosong,
--      BERHENTI: selesaikan duplikatnya manual lebih dulu
--      (lihat catatan di bagian 0), baru lanjut ke langkah 4.
--   4. Paste seluruh isi file ini, lalu klik Run.
--   5. File ini TIDAK otomatis jalan saat push kode. Migrasi ini
--      harus dijalankan manual oleh Dhinda di dashboard Supabase.
--
-- KEPUTUSAN RESMI (Dhinda, 2 Desember 2026):
--   Keunikan username bersifat TIDAK peka huruf besar/kecil.
--   "Dhinda" dan "dhinda" adalah username yang SAMA dan tidak
--   boleh dua-duanya ada. Undangan battle 1v1 dialamatkan pakai
--   username, jadi satu username harus menunjuk tepat ke satu
--   profil, tanpa ambiguitas beda huruf.
--
-- LATAR:
--   - Sisi aplikasi SUDAH aman dan TIDAK berubah di migrasi ini:
--     normalisasi huruf kecil satu pintu di src/lib/auth.ts
--     (normalizeUsername), cek ketersediaan, penanganan galat
--     unik 23505 menjadi pesan ramah, dan pencarian battle yang
--     tidak peka huruf. Selama satu-satunya penulis adalah
--     aplikasi ini, duplikat beda huruf praktis tidak terjadi.
--   - Yang kurang adalah penegakan di basis data itu sendiri.
--     Penulis mana pun yang melewati lib/auth.ts (SQL manual di
--     dashboard, edge function baru, fitur masa depan yang lupa
--     menormalisasi) selama ini masih bisa menyisipkan "Dhinda"
--     di samping "dhinda". Migrasi ini menutup celah itu.
--   - Bukti live: BUGHUNT-BOT-2026-12-02 Temuan 1.4 menunjukkan
--     pencarian username di level REST masih peka huruf
--     (username=eq.BOT_TES_2 menghasilkan 0 baris, sedangkan
--     username=eq.bot_tes_2 menghasilkan 1 baris), mengonfirmasi
--     penegakan basis data memang belum ada.
--   - Sumber audit: AUDIT-BUG-REFRESH-2026-12-02 item 10 dan
--     AUDIT-KEAMANAN-2026-12-02 temuan S3.
--
-- KAITAN DENGAN BATASAN LAMA (migrasi 001):
--   Migrasi 001 mendefinisikan profiles.username sebagai
--   "text unique not null". Batasan UNIQUE pada kolom text di
--   PostgreSQL bersifat PEKA huruf, jadi ia hanya menolak
--   duplikat yang persis sama. Batasan lama itu TETAP ADA dan
--   TIDAK diubah oleh migrasi ini, dan keduanya tidak bentrok:
--   batasan lama menjaga keunikan nilai persis, sedangkan indeks
--   unik fungsional baru di migrasi ini adalah penegakan
--   case-insensitive-nya, yaitu keunikan pada lower(username).
--   Migrasi 003 juga tidak menambah batasan username baru karena
--   mengandalkan batasan dari migrasi 001 itu.
--
-- YANG DITAMBAH (hanya ini, tidak ada perubahan skema lain):
--   1. Pengaman otomatis (bagian 1): blok DO yang memeriksa
--      duplikat lower(username) dan MEMBATALKAN migrasi dengan
--      pesan galat yang jelas bila duplikat ditemukan, supaya
--      pembuatan indeks tidak gagal di tengah dengan pesan
--      mentah dan tidak ada data yang rusak.
--   2. Indeks unik fungsional (bagian 2):
--      create unique index profiles_username_lower_unique
--        on public.profiles (lower(username));
--      Sejak itu basis data sendiri menolak duplikat beda huruf
--      dari penulis mana pun, dan pelanggaran uniknya tetap
--      berkode 23505 sehingga penanganan pesan ramah yang sudah
--      ada di aplikasi otomatis berlaku juga untuk tabrakan
--      beda huruf.
--
-- YANG SENGAJA TIDAK DILAKUKAN:
--   - Tidak mengubah kolom, batasan, atau policy apa pun.
--   - Tidak mengubah kode aplikasi (perilakunya sudah benar).
--   - Tidak menambah CHECK pola username di tabel; usul itu ada
--     di audit keamanan S3 sebagai langkah terpisah dan bukan
--     bagian dari Paket C / migrasi ini.
--
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. KUERI AUDIT DUPLIKAT (jalankan manual lebih dulu, sebagai komentar)
-- ----------------------------------------------------------------------------
--
-- Jalankan kueri berikut SEBELUM menjalankan seluruh file ini,
-- sebagai query terpisah di SQL Editor:
--
--   select
--     lower(username) as username_kecil,
--     count(*) as jumlah,
--     string_agg(username, ', ' order by username) as variasi_username,
--     string_agg(id::text, ', ' order by username) as daftar_id
--   from public.profiles
--   group by lower(username)
--   having count(*) > 1
--   order by jumlah desc, username_kecil;
--
-- Hasil yang diharapkan: KOSONG (0 baris). Kemungkinan besar
-- memang kosong karena aplikasi selalu menormalisasi username
-- ke huruf kecil, tetapi ini wajib DIBUKTIKAN di data produksi,
-- bukan diasumsikan.
--
-- Bila hasilnya TIDAK kosong: BERHENTI di sini. Jangan jalankan
-- sisa file ini. Selesaikan tiap kelompok duplikat manual lebih
-- dulu (tentukan baris mana yang dipertahankan, dan ganti atau
-- hapus baris lainnya sesuai keputusan Dhinda), lalu jalankan
-- kueri audit ini lagi sampai kosong. Pengaman di bagian 1 juga
-- akan membatalkan migrasi secara otomatis bila langkah ini
-- terlewat dan duplikat masih ada.

-- ----------------------------------------------------------------------------
-- 1. Pengaman otomatis: batalkan migrasi bila ada duplikat
-- ----------------------------------------------------------------------------

do $$
declare
  v_jumlah_kelompok integer;
  v_contoh text;
begin
  select count(*)
  into v_jumlah_kelompok
  from (
    select lower(username) as username_kecil
    from public.profiles
    group by lower(username)
    having count(*) > 1
  ) as duplikat;

  if v_jumlah_kelompok > 0 then
    select string_agg(username_kecil, ', ')
    into v_contoh
    from (
      select lower(username) as username_kecil
      from public.profiles
      group by lower(username)
      having count(*) > 1
      order by lower(username)
      limit 5
    ) as contoh;

    raise exception
      'Migrasi 015 DIBATALKAN: ditemukan % kelompok username duplikat secara case-insensitive (contoh: %). Jalankan kueri audit duplikat di bagian 0 file migrasi ini, selesaikan duplikatnya manual, lalu jalankan ulang migrasi ini. Tidak ada perubahan yang dibuat.',
      v_jumlah_kelompok, v_contoh;
  end if;

  raise notice 'Migrasi 015: tidak ada duplikat lower(username); lanjut membuat indeks unik.';
end $$;

-- ----------------------------------------------------------------------------
-- 2. Indeks unik fungsional pada lower(username)
-- ----------------------------------------------------------------------------

create unique index if not exists profiles_username_lower_unique
  on public.profiles (lower(username));
