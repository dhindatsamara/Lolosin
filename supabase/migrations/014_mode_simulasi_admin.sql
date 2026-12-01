-- ============================================================================
-- Lolosin: migrasi 014, mode 'simulasi' untuk Simulasi CAT khusus admin
-- (v2.15.13)
-- ============================================================================
--
-- *** WAJIB DIJALANKAN MANUAL OLEH DHINDA ***
-- File ini TIDAK otomatis jalan saat push kode. Jalankan di dashboard
-- Supabase proyek "lolosin" (SQL Editor > query baru > paste seluruh
-- isi file ini > Run), BERSAMAAN dengan push batch v2.15.13 dan
-- SETELAH migrasi 013. Tanpa migrasi ini, hasil Simulasi CAT khusus
-- admin (mode 'simulasi') DITOLAK server dua kali:
--   1. CHECK constraint tryout_results.mode (migrasi 001) hanya
--      mengizinkan 'mini' dan 'full'.
--   2. Trigger validate_tryout_result() (migrasi 013) memperlakukan
--      semua mode selain 'full' sebagai mini, jadi skor skala asli
--      (TWK sampai 150, TIU 175, TKP 225) di luar rentang mini dan
--      memicu exception.
-- Hasilnya tetap tersimpan di riwayat lokal perangkat admin, tapi
-- tidak pernah masuk tryout_results dan antrean kirim ulang akan
-- terus gagal diam-diam. Jadi migrasi ini syarat fitur penuhnya.
--
-- LATAR:
--   v2.15.13 menambah Simulasi CAT 110 soal yang bisa diulang tanpa
--   batas KHUSUS akun admin (permintaan Dhinda 28 Nov 2026, buat
--   latihan pribadi). Hasilnya disimpan dengan mode 'simulasi',
--   terpisah dari Tryout Akbar (mode 'full'). Semua konsumen data
--   Akbar sudah menyaring mode 'full' secara eksplisit, jadi baris
--   'simulasi' otomatis TIDAK ikut:
--     - announce_weekly_winners + kirim email pemenang (migrasi
--       006/010): where mode = 'full' + jendela event.
--     - Leaderboard mingguan (app): filter mode 'full'.
--     - Hitungan jatah gratis Akbar (fetchMyAkbarCount): mode 'full'.
--   Migrasi ini TIDAK mengubah fungsi pemenang/leaderboard sama
--   sekali; hanya membuka mode baru di constraint + trigger validasi.
--
-- YANG DIUBAH:
--   1. CHECK constraint mode diperluas: ('mini', 'full', 'simulasi').
--   2. validate_tryout_result() ditulis ulang dari versi migrasi
--      013: mode 'full' DAN 'simulasi' memakai rentang + ambang
--      skala asli (TWK 65 / TIU 80 / TKP 166, KepmenPANRB 674/2026);
--      'mini' tidak berubah. Semua aturan lain (kelipatan 5,
--      kesesuaian correct_*, finished_at, week_start Senin WITA)
--      identik dengan migrasi 013.
--
-- URUTAN: jalankan SETELAH migrasi 013. Aman di-run ulang
-- (drop constraint if exists + create or replace function).
--
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Perluas CHECK constraint mode di tryout_results
-- ----------------------------------------------------------------------------

alter table public.tryout_results
  drop constraint if exists tryout_results_mode_check;

alter table public.tryout_results
  add constraint tryout_results_mode_check
  check (mode in ('mini', 'full', 'simulasi'));

-- ----------------------------------------------------------------------------
-- 2. Validasi skor: 'simulasi' memakai rentang + ambang skala asli
--    (menimpa fungsi dari migrasi 013, isi selain cabang mode identik)
-- ----------------------------------------------------------------------------

create or replace function public.validate_tryout_result()
returns trigger
language plpgsql
as $$
declare
  v_max_twk int;
  v_max_tiu int;
  v_max_tkp int;
  v_max_ctwk int;
  v_max_ctiu int;
  v_max_ctkp int;
  v_pass_twk int;
  v_pass_tiu int;
  v_pass_tkp int;
  v_expected_passed boolean;
  v_monday date;
begin
  if NEW.mode = 'full' or NEW.mode = 'simulasi' then
    v_max_twk := 150; v_max_tiu := 175; v_max_tkp := 225;
    v_max_ctwk := 30; v_max_ctiu := 35; v_max_ctkp := 45;
    v_pass_twk := 65; v_pass_tiu := 80; v_pass_tkp := 166;
  else
    -- mini
    v_max_twk := 50; v_max_tiu := 50; v_max_tkp := 50;
    v_max_ctwk := 10; v_max_ctiu := 10; v_max_ctkp := 10;
    v_pass_twk := 22; v_pass_tiu := 23; v_pass_tkp := 37;
  end if;

  if NEW.twk < 0 or NEW.twk > v_max_twk then
    raise exception 'twk % di luar rentang 0-% (mode %)', NEW.twk, v_max_twk, NEW.mode;
  end if;
  if NEW.tiu < 0 or NEW.tiu > v_max_tiu then
    raise exception 'tiu % di luar rentang 0-% (mode %)', NEW.tiu, v_max_tiu, NEW.mode;
  end if;
  if NEW.tkp < 0 or NEW.tkp > v_max_tkp then
    raise exception 'tkp % di luar rentang 0-% (mode %)', NEW.tkp, v_max_tkp, NEW.mode;
  end if;

  -- TWK/TIU: tiap soal 0 atau 5 poin.
  if NEW.twk % 5 <> 0 then
    raise exception 'twk % bukan kelipatan 5', NEW.twk;
  end if;
  if NEW.tiu % 5 <> 0 then
    raise exception 'tiu % bukan kelipatan 5', NEW.tiu;
  end if;

  -- Jumlah benar tidak boleh melebihi jumlah soal bagian itu.
  if NEW.correct_twk is not null
    and (NEW.correct_twk < 0 or NEW.correct_twk > v_max_ctwk) then
    raise exception 'correct_twk % di luar rentang 0-%', NEW.correct_twk, v_max_ctwk;
  end if;
  if NEW.correct_tiu is not null
    and (NEW.correct_tiu < 0 or NEW.correct_tiu > v_max_ctiu) then
    raise exception 'correct_tiu % di luar rentang 0-%', NEW.correct_tiu, v_max_ctiu;
  end if;
  if NEW.correct_tkp is not null
    and (NEW.correct_tkp < 0 or NEW.correct_tkp > v_max_ctkp) then
    raise exception 'correct_tkp % di luar rentang 0-%', NEW.correct_tkp, v_max_ctkp;
  end if;

  -- Skor TWK/TIU harus cocok dengan jumlah benar (benar x 5).
  if NEW.correct_twk is not null and NEW.twk <> NEW.correct_twk * 5 then
    raise exception 'twk % tidak cocok dengan correct_twk %', NEW.twk, NEW.correct_twk;
  end if;
  if NEW.correct_tiu is not null and NEW.tiu <> NEW.correct_tiu * 5 then
    raise exception 'tiu % tidak cocok dengan correct_tiu %', NEW.tiu, NEW.correct_tiu;
  end if;

  -- Status lulus harus cocok dengan ambang mode itu.
  v_expected_passed :=
    NEW.twk >= v_pass_twk
    and NEW.tiu >= v_pass_tiu
    and NEW.tkp >= v_pass_tkp;
  if NEW.passed <> v_expected_passed then
    raise exception 'passed % tidak cocok dengan skor %/%/% (mode %)', NEW.passed, NEW.twk, NEW.tiu, NEW.tkp, NEW.mode;
  end if;

  -- finished_at tidak boleh di masa depan (toleransi 5 menit
  -- untuk beda jam antara perangkat user dan server). Skor lama
  -- dari antrean percobaan ulang tetap boleh masuk.
  if NEW.finished_at > now() + interval '5 minutes' then
    raise exception 'finished_at di masa depan';
  end if;

  -- week_start harus Senin (WITA) dari finished_at. Rumus yang
  -- sama dipakai announce_weekly_winners (migrasi 004) dan
  -- getMondayWITA di app (lib/leaderboard.ts).
  v_monday := (NEW.finished_at at time zone 'Asia/Makassar')::date
    - ((extract(isodow from (NEW.finished_at at time zone 'Asia/Makassar')::date)::int - 1));
  if NEW.week_start <> v_monday then
    raise exception 'week_start % bukan Senin dari finished_at %', NEW.week_start, NEW.finished_at;
  end if;

  return NEW;
end;
$$;
