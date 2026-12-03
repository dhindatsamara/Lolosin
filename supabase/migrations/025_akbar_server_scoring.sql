-- ============================================================================
-- Lolosin: migrasi 025, skor Tryout Akbar dihitung dan ditetapkan
-- server (v2.51, audit T3 PENUH, keputusan Dhinda 3 Des 2026 01:12)
-- ============================================================================
--
-- *** WAJIB DIJALANKAN MANUAL OLEH DHINDA, SEBAGAI SATU PAKET ***
-- File ini TIDAK otomatis jalan saat push kode. Urutan deploy
-- v2.51 (jangan ada yang jalan sendiri-sendiri):
--   1. Jalankan file ini (025) di SQL Editor.
--   2. Jalankan seed kunci berurutan: 026, 027, 028
--      (answer_keys_seed_part1..3, digenerate
--      scripts/gen-answer-keys.mjs dari bank kanonik).
--   3. Push app v2.51 (submit Akbar beralih ke RPC).
-- Sesudah langkah 1, app LAMA langsung ditolak server bila mengirim
-- hasil Akbar (itu disengaja, lihat gerbang di bawah), jadi jeda
-- antara langkah 1 dan 3 dibuat sekecil mungkin.
--
-- LATAR:
--   Migrasi 019 menutup sebagian T3 (jendela waktu, konsistensi
--   110 soal, gerbang gratis 2x), tapi header-nya sendiri jujur:
--   skor full yang masuk akal tetap bisa dipalsukan karena
--   kebenaran jawaban tidak diverifikasi ke kunci bank soal di
--   server. Paket ini menutupnya penuh: server kini memegang
--   salinan kunci (tabel answer_keys, diisi seed 026-028), dan
--   SATU-SATUNYA jalan melahirkan baris tryout_results mode
--   'full' adalah RPC submit_akbar_result, yang menghitung skor
--   dari jawaban peserta terhadap kunci server. Skor yang
--   dikirim klien tidak lagi dibaca sama sekali untuk Akbar.
--
-- YANG BERUBAH:
--   1. Tabel public.answer_keys: kunci server per soal berkunci
--      (8.903 baris dari seed). RLS aktif TANPA policy baca dan
--      select dicabut dari anon/authenticated: kunci tidak bisa
--      dibaca lewat API sama sekali; hanya fungsi SECURITY
--      DEFINER di file ini yang menyentuhnya.
--      - correct_index: indeks kunci A=0 .. E=4 (semua subtes).
--      - option_scores (khusus TKP): skor EFEKTIF per opsi A..E,
--        dihitung generator dengan logika yang sama persis
--        seperti scoreQuestion di app (bobot opsi dijepit 1..5;
--        tanpa bobot: kunci 5, opsi lain 1). TWK/TIU: NULL.
--   2. public.compute_akbar_score(jsonb): penghitung skor murni
--      dari attempt {questionIds, answers} terhadap answer_keys.
--      Mereproduksi scoreTryout mode full di src/lib/quiz.ts:
--      TWK/TIU benar 5 salah/kosong 0; TKP skor per opsi dari
--      option_scores; kosong 0; correct = jawaban sama kunci.
--      Execute dicabut dari semua role API: hanya pemilik fungsi
--      (dan RPC di bawah yang berjalan sebagai pemilik) yang bisa
--      menjalankannya.
--   3. public.submit_akbar_result(jsonb, timestamptz): RPC satu
--      pintu untuk hasil Akbar. Memvalidasi bentuk attempt
--      (tepat 110 id, unik, semua dikenal server, komposisi
--      persis 30 TWK / 35 TIU / 45 TKP, jawaban hanya A-E dan
--      hanya untuk soal di daftar), menghitung skor lewat
--      compute_akbar_score, lalu menulis baris tryout_results
--      resmi (mode 'full', answers = attempt) dengan penanda
--      GUC transaksi 'lolosin.akbar_rpc'. Semua gerbang migrasi
--      019 tetap berlaku karena insert-nya melewati trigger
--      validasi yang sama. Mengembalikan skor resmi sebagai
--      jsonb untuk ditampilkan app.
--   4. public.validate_tryout_result() ditulis ulang dari versi
--      migrasi 019 dengan SEMUA aturan 019 dipertahankan persis,
--      ditambah satu gerbang di blok mode 'full': insert yang
--      transaksinya tidak membawa penanda GUC 'lolosin.akbar_rpc'
--      = '1' DITOLAK. Penanda hanya dipasang di dalam RPC di
--      atas (set_config lokal transaksi); klien API tidak punya
--      jalan memasangnya (PostgREST tidak mengekspos set_config),
--      jadi insert langsung mode 'full' dari klien mana pun,
--      termasuk app lama dan skrip bot, tertolak mulai sekarang.
--      Mode 'mini' dan 'simulasi' TIDAK berubah alurnya.
--
-- KEWAJIBAN SINKRON KUNCI (penting, berulang selamanya):
--   Setiap perubahan bank soal (bankfix dst) mengubah kunci di
--   app; answer_keys WAJIB disinkronkan dengan menjalankan ulang
--   `node scripts/gen-answer-keys.mjs` lalu menjalankan ulang
--   berkas seed hasilnya di produksi. Bila seed tertinggal, soal
--   baru tidak dikenal server dan submit Akbar untuk attempt
--   yang memuatnya ditolak (fail-closed, disengaja).
--
-- Aman di-run ulang: tabel if not exists, fungsi create or
-- replace, grant/revoke idempoten.
--
-- ============================================================================

-- ----------------------------------------------------------------
-- 1. Tabel kunci server
-- ----------------------------------------------------------------
create table if not exists public.answer_keys (
  question_id text primary key,
  subject text not null check (subject in ('TWK', 'TIU', 'TKP')),
  correct_index int not null check (correct_index between 0 and 4),
  option_scores int[] null
);

comment on table public.answer_keys is
  'Salinan kunci bank soal di server (v2.51): dipakai RPC submit_akbar_result untuk menghitung skor Tryout Akbar. TIDAK boleh dibaca lewat API (RLS aktif, tanpa policy, select dicabut). Sinkronkan lewat scripts/gen-answer-keys.mjs setiap bank berubah.';

alter table public.answer_keys enable row level security;

-- Tanpa policy sama sekali: RLS menolak semua baca/tulis lewat API.
-- Cabut juga grant tabelnya supaya niatnya eksplisit.
revoke all on table public.answer_keys from anon, authenticated;

-- ----------------------------------------------------------------
-- 2. Penghitung skor Akbar (internal, bukan API)
-- ----------------------------------------------------------------
create or replace function public.compute_akbar_score(p_attempt jsonb)
returns table (
  twk int, tiu int, tkp int,
  correct_twk int, correct_tiu int, correct_tkp int,
  n_twk int, n_tiu int, n_tkp int
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ids jsonb := p_attempt -> 'questionIds';
  v_answers jsonb := p_attempt -> 'answers';
  r record;
  v_ans text;
  v_idx int;
begin
  twk := 0; tiu := 0; tkp := 0;
  correct_twk := 0; correct_tiu := 0; correct_tkp := 0;
  n_twk := 0; n_tiu := 0; n_tkp := 0;

  for r in
    select (e.value #>> '{}') as qid,
           ak.subject, ak.correct_index, ak.option_scores
    from jsonb_array_elements(v_ids) as e
    left join public.answer_keys ak
      on ak.question_id = (e.value #>> '{}')
  loop
    if r.subject is null then
      raise exception 'soal % tidak dikenal server (seed kunci belum sinkron?)', r.qid;
    end if;

    v_ans := v_answers ->> r.qid;
    if v_ans is null then
      v_idx := null;  -- tidak dijawab: 0 poin, sama seperti app
    else
      v_idx := strpos('ABCDE', v_ans) - 1;
      if v_idx < 0 or v_idx > 4 then
        raise exception 'opsi jawaban % tidak sah untuk soal %', v_ans, r.qid;
      end if;
    end if;

    if r.subject = 'TWK' then
      n_twk := n_twk + 1;
      if v_idx is not null and v_idx = r.correct_index then
        twk := twk + 5;
        correct_twk := correct_twk + 1;
      end if;
    elsif r.subject = 'TIU' then
      n_tiu := n_tiu + 1;
      if v_idx is not null and v_idx = r.correct_index then
        tiu := tiu + 5;
        correct_tiu := correct_tiu + 1;
      end if;
    else  -- TKP
      n_tkp := n_tkp + 1;
      if v_idx is not null then
        if r.option_scores is null then
          raise exception 'skor opsi TKP kosong untuk soal % (seed kunci rusak)', r.qid;
        end if;
        tkp := tkp + r.option_scores[v_idx + 1];
        if v_idx = r.correct_index then
          correct_tkp := correct_tkp + 1;
        end if;
      end if;
    end if;
  end loop;

  return next;
end;
$$;

comment on function public.compute_akbar_score(jsonb) is
  'Internal v2.51: hitung skor Akbar dari attempt terhadap answer_keys. Bukan API: execute dicabut dari role API, hanya submit_akbar_result yang memanggilnya.';

revoke execute on function public.compute_akbar_score(jsonb) from public, anon, authenticated;

-- ----------------------------------------------------------------
-- 3. RPC satu pintu submit Akbar
-- ----------------------------------------------------------------
create or replace function public.submit_akbar_result(
  p_attempt jsonb,
  p_finished_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_ids jsonb;
  v_answers jsonb;
  v_score record;
  v_passed boolean;
  v_week_start date;
  v_row public.tryout_results;
begin
  if v_user is null then
    raise exception 'wajib login untuk mengirim hasil Tryout Akbar';
  end if;
  if p_finished_at is null then
    raise exception 'finished_at wajib diisi';
  end if;

  -- Bentuk attempt: cermin isTryoutAttempt di app (lib/attempts.ts)
  -- ditambah syarat Akbar: tepat 110 soal.
  if p_attempt is null
    or jsonb_typeof(p_attempt) <> 'object'
    or jsonb_typeof(p_attempt -> 'questionIds') is distinct from 'array'
    or jsonb_typeof(p_attempt -> 'answers') is distinct from 'object' then
    raise exception 'bentuk attempt tidak sah';
  end if;
  v_ids := p_attempt -> 'questionIds';
  v_answers := p_attempt -> 'answers';

  if jsonb_array_length(v_ids) <> 110 then
    raise exception 'attempt Akbar berisi % soal, seharusnya tepat 110',
      jsonb_array_length(v_ids);
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_ids) e
    where jsonb_typeof(e.value) <> 'string' or length(e.value #>> '{}') = 0
  ) then
    raise exception 'daftar soal attempt mengandung id tidak sah';
  end if;
  if (select count(distinct e.value) from jsonb_array_elements(v_ids) e) <> 110 then
    raise exception 'daftar soal attempt mengandung duplikat';
  end if;
  if exists (
    select 1 from jsonb_each(v_answers) a
    where not (v_ids @> jsonb_build_array(a.key))
      or (a.value #>> '{}') not in ('A', 'B', 'C', 'D', 'E')
  ) then
    raise exception 'jawaban attempt mengandung soal di luar daftar atau opsi tidak sah';
  end if;

  -- Hitung skor dari kunci server (sekaligus membuktikan semua
  -- soal dikenal dan menghitung komposisinya).
  select * into v_score from public.compute_akbar_score(p_attempt);
  if v_score.n_twk <> 30 or v_score.n_tiu <> 35 or v_score.n_tkp <> 45 then
    raise exception 'komposisi attempt % TWK / % TIU / % TKP, seharusnya 30/35/45',
      v_score.n_twk, v_score.n_tiu, v_score.n_tkp;
  end if;

  v_passed :=
    v_score.twk >= 65 and v_score.tiu >= 80 and v_score.tkp >= 166;

  -- Senin (WITA) dari finished_at: rumus yang sama seperti
  -- trigger validasi dan getMondayWITA di app.
  v_week_start := (p_finished_at at time zone 'Asia/Makassar')::date
    - ((extract(isodow from (p_finished_at at time zone 'Asia/Makassar')::date)::int - 1));

  -- Penanda jalur resmi untuk trigger validasi (lihat bagian 4).
  -- Lokal transaksi: hanya berlaku di transaksi RPC ini.
  perform set_config('lolosin.akbar_rpc', '1', true);

  insert into public.tryout_results (
    user_id, mode, twk, tiu, tkp, passed,
    correct_twk, correct_tiu, correct_tkp,
    finished_at, week_start, answers
  ) values (
    v_user, 'full', v_score.twk, v_score.tiu, v_score.tkp, v_passed,
    v_score.correct_twk, v_score.correct_tiu, v_score.correct_tkp,
    p_finished_at, v_week_start, p_attempt
  )
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id,
    'twk', v_row.twk,
    'tiu', v_row.tiu,
    'tkp', v_row.tkp,
    'total', v_row.total,
    'passed', v_row.passed,
    'correct_twk', v_row.correct_twk,
    'correct_tiu', v_row.correct_tiu,
    'correct_tkp', v_row.correct_tkp,
    'finished_at', v_row.finished_at,
    'week_start', v_row.week_start
  );
end;
$$;

comment on function public.submit_akbar_result(jsonb, timestamptz) is
  'v2.51: satu-satunya jalur melahirkan hasil Tryout Akbar. Skor dihitung server dari answer_keys; skor dari klien tidak dibaca. Mengembalikan skor resmi.';

revoke execute on function public.submit_akbar_result(jsonb, timestamptz) from public, anon;
grant execute on function public.submit_akbar_result(jsonb, timestamptz) to authenticated;

-- ----------------------------------------------------------------
-- 4. validate_tryout_result: versi migrasi 019 + gerbang jalur
--    RPC khusus mode 'full'. Semua aturan 019 dipertahankan
--    persis; satu-satunya tambahan adalah blok GERBANG V2.51 di
--    awal bagian mode 'full'.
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
