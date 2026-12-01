-- ============================================================================
-- Lolosin: migrasi 013, passing grade TKP baru (v2.15.6)
-- ============================================================================
--
-- *** WAJIB DIJALANKAN MANUAL OLEH DHINDA ***
-- File ini TIDAK otomatis jalan saat push kode. Jalankan di dashboard
-- Supabase proyek "lolosin" (SQL Editor > query baru > paste seluruh
-- isi file ini > Run), idealnya BERSAMAAN dengan push batch v2.15.6
-- (1 Desember 2026). Tanpa migrasi ini, trigger validasi skor di
-- server masih memakai ambang lama dan akan MENOLAK skor full dengan
-- TKP 156-165 yang ditandai lulus oleh app baru, dan sebaliknya
-- menerima skor mini TKP 35-36 sebagai lulus.
--
-- LATAR:
--   KepmenPANRB 674/2026 (ditetapkan 20 November 2026) menggantikan
--   KepmenPANRB 406/2026 sebagai dasar nilai ambang batas SKD CPNS
--   2026. Jumlah soal dan skor maksimum TIDAK berubah (110 soal:
--   TWK 30 / TIU 35 / TKP 45; total 550; 100 menit). Yang berubah
--   hanya ambang batas TKP kebutuhan umum: 156 -> 166. Ambang TWK
--   (65) dan TIU (80) tetap.
--
-- YANG DIUBAH (satu-satunya isi migrasi ini):
--   Fungsi validate_tryout_result() (dibuat di migrasi 012, dipakai
--   trigger tryout_results_validate) ditulis ulang dengan ambang
--   baru, mengikuti lib/quiz.ts v2.15.6 persis:
--     full: lulus TWK 65 / TIU 80 / TKP 166 (sebelumnya TKP 156).
--     mini: lulus TWK 22 / TIU 23 / TKP 37 (sebelumnya TKP 35;
--           passing grade mini diturunkan proporsional dari ambang
--           asli: 166/225 x 50 ~= 36,9 -> 37).
--   Semua aturan validasi lain (rentang skor, kelipatan 5,
--   kesesuaian correct_*, finished_at, week_start) TIDAK berubah.
--   Trigger tidak perlu dibuat ulang: CREATE OR REPLACE FUNCTION
--   cukup, trigger yang ada langsung memakai fungsi baru.
--
-- URUTAN: jalankan SETELAH migrasi 006-012. Aman di-run ulang
-- (CREATE OR REPLACE).
--
-- CATATAN DATA LAMA: baris tryout_results yang sudah tersimpan
-- tidak diubah dan tidak divalidasi ulang (trigger hanya BEFORE
-- INSERT). Skor lama yang lulus dengan TKP 156-165 tetap tercatat
-- apa adanya sebagai data historis.
--
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Validasi skor tryout_results (menimpa fungsi dari migrasi 012)
-- ----------------------------------------------------------------------------
--
-- Rentang dan ambang mengikuti lib/quiz.ts persis:
--   full (110 soal: 30 TWK, 35 TIU, 45 TKP):
--     twk 0-150, tiu 0-175, tkp 0-225; lulus 65/80/166.
--   mini (30 soal: 10 per bagian):
--     tiap bagian 0-50; lulus 22/23/37 (passing grade mini).
-- TWK/TIU tiap soal bernilai 0 atau 5, jadi skornya selalu
-- kelipatan 5. TKP tiap soal bernilai 0 (tidak dijawab) atau 1-5,
-- jadi tidak ada aturan kelipatan. Soal yang tidak dijawab
-- bernilai 0 di semua bagian, jadi batas bawah semua skor adalah 0.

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
  if NEW.mode = 'full' then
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
