-- ============================================================================
-- Lolosin: migrasi 031, perbaikan aturan beta (v2.70, putusan Dhinda
-- 4 Des 2026)
-- ============================================================================
--
-- *** WAJIB DIJALANKAN MANUAL OLEH DHINDA ***
-- File ini TIDAK otomatis jalan saat push kode. Jalankan di dashboard
-- Supabase proyek "lolosin" (SQL Editor > query baru > paste seluruh
-- isi file ini > Run), SETELAH migrasi 030. Pasangannya app v2.70
-- (filter yang sama di fetchMyAkbarCount). Urutan app dan migrasi
-- tidak kritis: selama beta, is_premium membuat gerbang kuota tidak
-- mengikat siapa pun, dan redeem sebelum migrasi ini jalan hanya
-- memakai aturan lama; keduanya bertemu di aturan baru begitu
-- migrasi ini jalan dan app v2.70 live. SELESAIKAN SEBELUM
-- pengumuman pemenang Akbar Senin 7 Des 2026: pemenang menebus
-- kodenya sesudah pengumuman, jadi aturan redeem baru harus sudah
-- berlaku saat itu.
--
-- LATAR (dua putusan Dhinda 4 Des 2026):
--   1. Kuota Akbar gratis 2x seumur hidup TIDAK menghitung
--      percobaan selama beta. Kode live menghitung SEMUA riwayat:
--      gerbang server di validate_tryout_result (terakhir ditulis
--      migrasi 025, badan asalnya migrasi 019) menghitung semua
--      baris mode 'full', dan sisi app (fetchMyAkbarCount) sama.
--      Tanpa perbaikan ini, peserta Akbar beta (6 Des, 13 Des)
--      kehilangan jatah gratisnya sebelum masa gratis pasca-beta
--      dimulai.
--   2. Hadiah premium pemenang Akbar masa beta (30/14/7 hari)
--      dihitung mulai AKHIR BETA (14 Des 2026 00:00 WITA), bukan
--      dari tanggal redeem. Tanpa perbaikan ini, pemenang yang
--      menebus kode 30 hari pada 7 Des hanya premium sampai 6 Jan,
--      padahal sampai 13 Des ia memang sudah premium gratis dari
--      beta: 7 hari hadiahnya hangus ditelan masa beta.
--
-- YANG BERUBAH (hanya dua titik; semua aturan lain dipertahankan
-- persis dari versi live):
--   1. validate_tryout_result(): disalin PERSIS dari migrasi 025.
--      Satu-satunya perubahan: hitungan gerbang gratis Akbar kini
--      hanya menghitung baris mode 'full' dengan
--      finished_at >= '2026-12-14 00:00:00+08'::timestamptz
--      (= BETA_END, 2026-12-13T16:00:00Z, konstanta yang sama
--      seperti di src/lib/premium.ts). Sesudah fungsi, dua ALTER
--      dari migrasi 024 (security definer + search_path) dipasang
--      lagi untuk mengunci keadaan akhir fungsi sesuai maksud
--      migrasi 024, apa pun semantik CREATE OR REPLACE.
--   2. redeem_code(text): disalin PERSIS dari migrasi 004 (jalur
--      redeem satu-satunya; sejak migrasi 010 premium juara TIDAK
--      lagi diberikan langsung oleh announce_weekly_winners,
--      juara menerima kode single-use dan premium hanya lahir
--      dari redeem_code ini). Satu-satunya perubahan: basis
--      perpanjangan premium. Bila redeem terjadi sebelum akhir
--      beta, basisnya minimal akhir beta, jadi premium_until =
--      max(premium_until berjalan, now(), akhir beta) + hari kode.
--      Premium yang sudah berjalan lebih jauh TIDAK pernah
--      memendek (basis tetap tanggal aktif terjauh). Redeem pada
--      atau sesudah akhir beta berperilaku persis seperti aturan
--      lama. Karena jalurnya satu, aturan ini berlaku untuk semua
--      kode yang ditebus selama beta (kode juara maupun kode
--      manual Dhinda); itu konsisten dengan putusannya: selama
--      beta semua user sudah premium gratis, jadi hari dari kode
--      apa pun yang ditebus di masa beta memang seharusnya mulai
--      berjalan sesudah beta berakhir.
--
-- Trigger tryout_results_validate TIDAK dibuat ulang: CREATE OR
-- REPLACE pada fungsi otomatis berlaku untuk trigger yang sudah
-- ada sejak migrasi 012.
--
-- Aman di-run ulang: fungsi memakai CREATE OR REPLACE, alter dan
-- grant/revoke idempotent.
--
-- ============================================================================

-- ----------------------------------------------------------------
-- 1. validate_tryout_result: versi migrasi 025 + filter tanggal
--    beta pada hitungan gerbang gratis Akbar
-- ----------------------------------------------------------------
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
    -- GERBANG V2.51 (migrasi 025): hasil Akbar hanya boleh lahir
    -- dari RPC submit_akbar_result yang menghitung skor dari
    -- kunci server. RPC memasang penanda GUC transaksi ini;
    -- insert langsung dari klien mana pun tidak membawanya dan
    -- ditolak di sini, sebelum aturan lain dinilai.
    if coalesce(current_setting('lolosin.akbar_rpc', true), '') <> '1' then
      raise exception 'hasil Tryout Akbar wajib dikirim lewat RPC submit_akbar_result (skor dihitung server)';
    end if;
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
      -- PERUBAHAN v2.70 (migrasi 031): hanya baris full yang
      -- selesai pada atau sesudah akhir beta yang dihitung.
      -- Percobaan Akbar selama beta (finished_at sebelum
      -- 14 Des 2026 00:00 WITA) tidak mengurangi jatah gratis
      -- pasca-beta (putusan Dhinda 4 Des 2026).
      select count(*)
        into v_full_count
      from public.tryout_results t
      where t.user_id = NEW.user_id
        and t.mode = 'full'
        and t.finished_at >= '2026-12-14 00:00:00+08'::timestamptz;

      if v_full_count >= 2 then
        raise exception 'jatah gratis Tryout Akbar sudah habis: akun gratis maks 2x, berikutnya perlu premium';
      end if;
    end if;
  end if;

  return NEW;
end;
$$;

-- Kunci keadaan akhir fungsi sesuai maksud migrasi 024 (security
-- definer + search_path), apa pun semantik CREATE OR REPLACE di
-- atas terhadap atribut fungsi.
alter function public.validate_tryout_result() security definer;
alter function public.validate_tryout_result() set search_path = public;

-- ----------------------------------------------------------------
-- 2. redeem_code: versi migrasi 004 + basis akhir beta selama masa
--    beta (hadiah dihitung mulai akhir beta, bukan tanggal redeem)
-- ----------------------------------------------------------------
create or replace function public.redeem_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_row public.codes%rowtype;
  v_user uuid := auth.uid();
  v_current_until timestamptz;
  v_base timestamptz;
  v_new_until timestamptz;
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'error', 'not_signed_in');
  end if;

  if not exists (
    select 1 from public.profiles where id = v_user
  ) then
    return jsonb_build_object('ok', false, 'error', 'no_profile');
  end if;

  select * into v_row
  from public.codes
  where code = v_code
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  if v_row.expires_at is not null and v_row.expires_at < now() then
    return jsonb_build_object('ok', false, 'error', 'expired');
  end if;

  if exists (
    select 1
    from public.code_redemptions r
    where r.user_id = v_user
      and r.code = v_row.code
  ) then
    return jsonb_build_object('ok', false, 'error', 'already_redeemed');
  end if;

  if v_row.uses >= v_row.max_uses then
    return jsonb_build_object('ok', false, 'error', 'used_up');
  end if;

  insert into public.code_redemptions (user_id, code)
  values (v_user, v_row.code);

  update public.codes
  set uses = uses + 1
  where code = v_row.code;

  -- Basis perpanjangan (diubah v2.70, lihat header): tanggal aktif
  -- terjauh, supaya sisa premium tidak hangus (aturan lama migrasi
  -- 004). Selama redeem terjadi sebelum akhir beta, basis minimal
  -- akhir beta (14 Des 2026 00:00 WITA): hari kode mulai berjalan
  -- sesudah beta berakhir, bukan ditelan masa premium gratis beta.
  -- Basis tidak pernah lebih awal dari premium_until yang sudah
  -- berjalan, jadi masa aktif tidak pernah memendek.
  select premium_until into v_current_until
  from public.profiles
  where id = v_user;

  v_base := greatest(coalesce(v_current_until, now()), now());
  if now() < '2026-12-14 00:00:00+08'::timestamptz then
    v_base := greatest(v_base, '2026-12-14 00:00:00+08'::timestamptz);
  end if;

  update public.profiles
  set premium_until = v_base + make_interval(days => v_row.premium_days)
  where id = v_user
  returning premium_until into v_new_until;

  return jsonb_build_object(
    'ok', true,
    'days', v_row.premium_days,
    'premium_until', v_new_until
  );
end;
$$;

-- Hanya user login yang boleh memanggil. (Secara default Postgres
-- memberi execute ke public; revoke dulu supaya anon tidak bisa.
-- Sama seperti migrasi 004; CREATE OR REPLACE mempertahankan
-- grant yang ada, baris ini pengunci idempotent.)
revoke all on function public.redeem_code(text) from public;
grant execute on function public.redeem_code(text) to authenticated;
