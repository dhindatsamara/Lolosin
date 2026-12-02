-- ============================================================================
-- Lolosin: migrasi 019, perkuat validasi Akbar di tryout_results
-- (v2.47, audit T3 + bughunt Temuan 5.1)
-- ============================================================================
--
-- *** WAJIB DIJALANKAN MANUAL OLEH DHINDA ***
-- File ini TIDAK otomatis jalan saat push kode. Jalankan di dashboard
-- Supabase proyek "lolosin" (SQL Editor > query baru > paste seluruh
-- isi file ini > Run), SETELAH migrasi 018. Tidak ada perubahan app
-- yang bergantung pada migrasi ini: hasil Akbar yang sah dari app
-- selalu lolos aturan baru di bawah (lihat keputusan toleransi).
--
-- LATAR:
--   - Audit T3: trigger validate_tryout_result (terakhir ditulis
--     migrasi 014) hanya memeriksa kewajaran skor. Untuk mode full,
--     finished_at di masa lalu kapan pun diterima, padahal hasil
--     full yang sah HANYA berasal dari Tryout Akbar (jendela event
--     Minggu 02:00-04:00 UTC, definisi migrasi 006 dan 010). Satu
--     insert skor sempurna yang konsisten di luar jam event pun
--     bisa ikut diumumkan sebagai juara mingguan.
--   - Bughunt Temuan 5.1 (terbukti live): gerbang Akbar gratis 2x
--     seumur akun (FREE_AKBAR_LIMIT di src/lib/tryoutLimits.ts dan
--     src/lib/tryoutAkbar.ts) hanya ditegakkan di klien. Tiga insert
--     full berturut-turut dari akun gratis diterima server semua.
--
-- YANG BERUBAH (fungsi validate_tryout_result ditulis ulang dari
-- versi migrasi 014; semua aturan 014 dipertahankan persis, yang
-- di bawah ini TAMBAHANNYA, khusus mode full):
--   1. Jendela Akbar: finished_at wajib jatuh di dalam jendela
--      event Akbar minggu dari week_start baris itu sendiri, dengan
--      rumus yang sama seperti migrasi 006 dan 010: Minggu adalah
--      week_start + 6 hari, jendela [02:00 UTC, 04:00 UTC).
--      KEPUTUSAN TOLERANSI (diperiksa dari app, lihat laporan
--      build): peserta boleh MULAI kapan pun selama jendela
--      terbuka, dan tenggat pengerjaannya dihitung dari waktu
--      mulai (deadline sesi di TryoutPage = mulai + batas waktu
--      mode full 100 menit, SIMULASI_TIME_LIMIT_MINUTES di
--      lib/quiz.ts), BUKAN dipotong di tutup jendela. Jadi peserta
--      yang mulai 10:59 WIB sah selesai sampai sekitar 100 menit
--      sesudah jendela tutup. Toleransi yang diberikan persis
--      sebesar itu: finished_at diterima sampai tutup jendela +
--      100 menit, tidak lebih. Di sisi awal ada toleransi 5 menit
--      sebelum jendela buka untuk beda jam perangkat, konsisten
--      dengan toleransi finished_at masa depan yang sudah ada.
--      finished_at di masa depan tetap ditolak aturan lama.
--      Antrean kirim ulang app tidak terpengaruh: yang dinilai
--      finished_at (waktu selesai asli), bukan waktu insert.
--   2. Konsistensi answers bila terisi: untuk mode full, bila
--      kolom answers (migrasi 007) terisi, daftar questionIds di
--      dalamnya wajib berisi tepat 110 id soal (jumlah soal bank
--      Akbar mode full). Answers TIDAK diwajibkan: app memang bisa
--      mengirim tanpa answers (kirim ulang tanpa jawaban bila
--      kolom belum ada, dan antrean lama tanpa attempt), jadi
--      baris tanpa answers tetap diterima seperti sekarang.
--   3. Gerbang Akbar gratis (Temuan 5.1): insert mode full ke-3
--      dan seterusnya dari user yang TIDAK premium ditolak.
--      Definisi premium persis migrasi 012: is_premium true selama
--      beta (sebelum 14 Des 2026 00:00 WITA) ATAU premium_until
--      masih aktif. Batasnya 2 baris full sebelumnya, sama seperti
--      FREE_AKBAR_LIMIT di app. Insert full satu user dikunci
--      dengan advisory lock per user selama transaksi supaya dua
--      insert serentak tidak sama sama lolos hitungan.
--
-- YANG SENGAJA TIDAK DITUTUP (jujur, sesuai audit T3):
--   Migrasi ini hanya memperkecil ruang palsu, BUKAN menutupnya.
--   Skor full yang masuk akal, selesai di dalam jendela (atau
--   toleransinya), dan answers-nya berisi 110 id soal tetap bisa
--   lolos tanpa benar benar mengerjakan, karena kebenaran jawaban
--   TIDAK diverifikasi ke kunci bank soal di server. Bank soal dan
--   kuncinya hanya ada di klien; verifikasi penuh butuh salinan
--   kunci di server dan penghitungan ulang skor TWK, TIU, dan TKP
--   dari answers, dan itu arsitektur baru di luar migrasi ini.
--
-- Trigger tryout_results_validate TIDAK dibuat ulang: CREATE OR
-- REPLACE pada fungsi otomatis berlaku untuk trigger yang sudah
-- ada sejak migrasi 012.
--
-- Aman di-run ulang: fungsi memakai CREATE OR REPLACE.
--
-- ============================================================================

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
  v_akbar_start timestamptz;
  v_akbar_end timestamptz;
  v_is_premium boolean;
  v_full_count bigint;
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

  -- ==================================================================
  -- Tambahan v2.47 (migrasi 019), khusus mode 'full' (Tryout Akbar).
  -- Mode 'mini' dan 'simulasi' tidak disentuh aturan di bawah.
  -- ==================================================================
  if NEW.mode = 'full' then
    -- 1. Jendela Akbar minggu dari week_start baris ini, rumus
    -- sama seperti migrasi 006 dan 010. Toleransi: 5 menit sebelum
    -- buka (beda jam perangkat) dan 100 menit sesudah tutup
    -- (tenggat pengerjaan dihitung dari waktu mulai, lihat header).
    v_akbar_start := ((NEW.week_start + interval '6 days')::timestamp + interval '2 hours') at time zone 'UTC';
    v_akbar_end := ((NEW.week_start + interval '6 days')::timestamp + interval '4 hours') at time zone 'UTC';
    if NEW.finished_at < v_akbar_start - interval '5 minutes'
      or NEW.finished_at >= v_akbar_end + interval '100 minutes' then
      raise exception 'finished_at % di luar jendela Tryout Akbar minggu %', NEW.finished_at, NEW.week_start;
    end if;

    -- 2. Answers bila terisi: daftar soal harus tepat 110.
    if NEW.answers is not null then
      if jsonb_typeof(NEW.answers) <> 'object'
        or jsonb_typeof(NEW.answers -> 'questionIds') is distinct from 'array' then
        raise exception 'answers mode full tidak berbentuk daftar soal yang sah';
      end if;
      if jsonb_array_length(NEW.answers -> 'questionIds') <> 110 then
        raise exception 'answers mode full berisi % soal, seharusnya 110',
          jsonb_array_length(NEW.answers -> 'questionIds');
      end if;
    end if;

    -- 3. Gerbang gratis Akbar: maks 2 baris full untuk user tidak
    -- premium (FREE_AKBAR_LIMIT di app). Advisory lock per user
    -- menahan insert full serentak dari user yang sama sampai
    -- transaksi ini selesai, supaya hitungannya tidak balapan.
    perform pg_advisory_xact_lock(hashtext('lolosin-akbar:' || NEW.user_id::text));

    select exists (
      select 1
      from public.profiles p
      where p.id = NEW.user_id
        and (
          (p.is_premium is true
            and now() < '2026-12-14 00:00:00+08'::timestamptz)
          or (p.premium_until is not null and p.premium_until > now())
        )
    ) into v_is_premium;

    if not coalesce(v_is_premium, false) then
      select count(*)
        into v_full_count
      from public.tryout_results t
      where t.user_id = NEW.user_id
        and t.mode = 'full';

      if v_full_count >= 2 then
        raise exception 'jatah gratis Tryout Akbar sudah habis: akun gratis maks 2x, berikutnya perlu premium';
      end if;
    end if;
  end if;

  return NEW;
end;
$$;
