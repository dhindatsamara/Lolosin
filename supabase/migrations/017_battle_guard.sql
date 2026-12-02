-- ============================================================================
-- Lolosin: migrasi 017, penjaga integritas battle 1v1 (v2.47, audit T1)
-- ============================================================================
--
-- *** WAJIB DIJALANKAN MANUAL OLEH DHINDA ***
-- File ini TIDAK otomatis jalan saat push kode. Jalankan di dashboard
-- Supabase proyek "lolosin" (SQL Editor > query baru > paste seluruh
-- isi file ini > Run), SETELAH migrasi 016. Tidak ada perubahan app
-- yang bergantung pada migrasi ini: app v2.42 dan sebelumnya sudah
-- hanya menulis jalur yang diizinkan penjaga di bawah, jadi migrasi
-- ini aman dijalankan sebelum atau sesudah deploy app v2.47.
--
-- LATAR (audit keamanan 2 Des 2026, temuan T1, dibuktikan live oleh
-- bughunt Temuan 1.1, 1.2, dan 1.3):
--   Policy battle_sessions_update_players (migrasi 002) mengizinkan
--   host atau guest mengubah SELURUH baris battle: skor lawan, skor
--   arbitrer (999999), question_ids di tengah battle, bahkan
--   host_id dan guest_id. Skor yang sudah finished juga bisa ditimpa
--   kirim ulang. Semua itu terbukti bisa dilakukan lewat PATCH REST
--   biasa dengan sesi salah satu pemain.
--
-- YANG DITAMBAH:
--   1. Trigger penjaga BEFORE UPDATE guard_battle_session_update,
--      mengikuti pola guard_profiles_protected_columns (migrasi
--      012): penjaga hanya berlaku untuk peran anon dan
--      authenticated. Service role, fungsi security definer, dan
--      dashboard (postgres) tetap bebas.
--   2. CHECK constraint battle_sessions_no_self_guest:
--      guest_id tidak boleh sama dengan host_id (menutup Temuan
--      1.3 di semua jalur tulis, termasuk insert langsung).
--
-- PEMETAAN ALUR SAH APP (src/lib/battle.ts, semua harus tetap lolos):
--   - createBattle: INSERT host, status waiting, guest_id NULL.
--     Bukan UPDATE, tidak disentuh trigger ini; self-guest saat
--     insert ditolak CHECK baru.
--   - inviteGuestToBattle (host): UPDATE { guest_id } saja, status
--     tetap waiting, guest_id dari NULL terisi satu kali.
--   - acceptBattleInvite (guest): UPDATE { status: active } dari
--     waiting.
--   - submitBattleResult (host atau guest): UPDATE kolom skor dan
--     waktu MILIK SENDIRI saja, status tetap active. Sesudah kedua
--     waktu terisi, pemain yang sama menindaklanjuti dengan UPDATE
--     { status: finished, finished_at } dari active.
--   - finishBattleEarly (host atau guest): UPDATE { status:
--     finished, finished_at } dari active.
--   - declineBattleInvite (guest): UPDATE { status: cancelled,
--     finished_at } dari waiting.
--   - abandonBattle (host atau guest): UPDATE { status: cancelled }
--     dari waiting atau active, tanpa finished_at.
--   Tidak ada alur app lain yang meng-UPDATE battle_sessions
--   (pencarian menyeluruh di src/ saat migrasi ini ditulis).
--
-- ATURAN PENJAGA (ringkas):
--   - Kolom id, host_id, code, question_ids, created_at tidak bisa
--     berubah sama sekali untuk peran klien.
--   - guest_id hanya boleh berubah dari NULL menjadi terisi, hanya
--     oleh host, hanya saat status tetap waiting.
--   - Skor dan waktu hanya bisa ditulis pemilik kolomnya (host:
--     host_score dan host_time_ms; guest: guest_score dan
--     guest_time_ms), hanya saat battle active, dan waktu yang
--     sudah terisi tidak bisa diubah atau dikosongkan lagi (skor
--     terkirim terkunci, menutup Temuan 1.1 di server).
--   - Skor dibatasi 0 sampai jumlah soal battle
--     (cardinality question_ids, 10 soal untuk battle app).
--   - Transisi status yang sah hanya: tetap, waiting ke active
--     (oleh guest), waiting ke cancelled, active ke finished,
--     active ke cancelled.
--   - finished_at hanya boleh berubah bersamaan dengan transisi ke
--     finished atau ke cancelled (penanda penolakan tamu).
--   - Battle berstatus finished atau cancelled terkunci total
--     untuk peran klien.
--
-- BATASAN JUJUR: penjaga ini membuktikan SIAPA menulis kolom apa
-- dan nilainya masuk akal, bukan bahwa skor itu jujur. Skor tetap
-- dilaporkan klien; validasi jawaban di server adalah arsitektur
-- baru di luar migrasi ini (sama seperti catatan audit T1).
--
-- Aman di-run ulang: fungsi CREATE OR REPLACE, trigger di-drop
-- dulu, constraint ditambah dengan penjagaan not exists.
--
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. CHECK: host tidak bisa menjadi guest battle-nya sendiri
-- ----------------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'battle_sessions_no_self_guest'
      and conrelid = 'public.battle_sessions'::regclass
  ) then
    alter table public.battle_sessions
      add constraint battle_sessions_no_self_guest
      check (guest_id is null or host_id <> guest_id);
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 2. Trigger penjaga BEFORE UPDATE battle_sessions
-- ----------------------------------------------------------------------------

create or replace function public.guard_battle_session_update()
returns trigger
language plpgsql
as $$
declare
  v_uid uuid := auth.uid();
  v_is_host boolean;
  v_is_guest boolean;
  v_qcount int;
begin
  -- Pola migrasi 012: penjaga hanya untuk request langsung dari
  -- klien. Service role, security definer, dan postgres bebas.
  if current_user not in ('anon', 'authenticated') then
    return NEW;
  end if;

  v_is_host := v_uid is not null and v_uid = OLD.host_id;
  v_is_guest := v_uid is not null and v_uid = OLD.guest_id;

  if not v_is_host and not v_is_guest then
    raise exception 'hanya pemain battle ini yang bisa mengubahnya';
  end if;

  -- Battle yang sudah berakhir terkunci total.
  if OLD.status in ('finished', 'cancelled') then
    raise exception 'battle yang sudah berakhir tidak bisa diubah lagi';
  end if;

  -- Kolom identitas dan soal tidak pernah berubah sesudah dibuat.
  if NEW.id is distinct from OLD.id
    or NEW.host_id is distinct from OLD.host_id
    or NEW.code is distinct from OLD.code
    or NEW.question_ids is distinct from OLD.question_ids
    or NEW.created_at is distinct from OLD.created_at then
    raise exception 'kolom identitas battle tidak bisa diubah';
  end if;

  -- guest_id: hanya host yang mengisi, hanya dari NULL, hanya satu
  -- kali, hanya saat battle masih waiting dan tetap waiting.
  if NEW.guest_id is distinct from OLD.guest_id then
    if OLD.guest_id is not null then
      raise exception 'lawan battle sudah terisi dan tidak bisa diganti';
    end if;
    if not v_is_host then
      raise exception 'hanya host yang bisa mengundang lawan';
    end if;
    if OLD.status <> 'waiting' or NEW.status <> 'waiting' then
      raise exception 'undangan hanya bisa dikirim saat battle menunggu';
    end if;
    if NEW.guest_id = OLD.host_id then
      raise exception 'host tidak bisa mengundang diri sendiri';
    end if;
  end if;

  -- Batas skor: 0 sampai jumlah soal battle ini.
  if jsonb_typeof(OLD.question_ids) = 'array' then
    v_qcount := jsonb_array_length(OLD.question_ids);
  else
    v_qcount := 0;
  end if;
  if NEW.host_score < 0 or NEW.host_score > v_qcount
    or NEW.guest_score < 0 or NEW.guest_score > v_qcount then
    raise exception 'skor battle di luar rentang 0-%', v_qcount;
  end if;

  -- Skor dan waktu hanya ditulis pemilik kolomnya, hanya saat
  -- battle active dan status tidak berubah (alur submit skor).
  if NEW.host_score is distinct from OLD.host_score
    or NEW.host_time_ms is distinct from OLD.host_time_ms then
    if not v_is_host then
      raise exception 'skor host hanya bisa ditulis host';
    end if;
    if OLD.status <> 'active' or NEW.status <> 'active' then
      raise exception 'skor hanya bisa dikirim saat battle berjalan';
    end if;
  end if;
  if NEW.guest_score is distinct from OLD.guest_score
    or NEW.guest_time_ms is distinct from OLD.guest_time_ms then
    if not v_is_guest then
      raise exception 'skor guest hanya bisa ditulis guest';
    end if;
    if OLD.status <> 'active' or NEW.status <> 'active' then
      raise exception 'skor hanya bisa dikirim saat battle berjalan';
    end if;
  end if;

  -- Waktu kirim yang sudah terisi adalah penanda skor terkirim:
  -- tidak bisa diubah atau dikosongkan lagi.
  if OLD.host_time_ms is not null
    and NEW.host_time_ms is distinct from OLD.host_time_ms then
    raise exception 'skor host yang sudah terkirim terkunci';
  end if;
  if OLD.guest_time_ms is not null
    and NEW.guest_time_ms is distinct from OLD.guest_time_ms then
    raise exception 'skor guest yang sudah terkirim terkunci';
  end if;

  -- Transisi status yang sah (lihat pemetaan alur di header).
  if NEW.status is distinct from OLD.status then
    if OLD.status = 'waiting' and NEW.status = 'active' then
      if not v_is_guest then
        raise exception 'hanya guest yang bisa menerima undangan battle';
      end if;
    elsif OLD.status = 'waiting' and NEW.status = 'cancelled' then
      -- Host membatalkan atau guest menolak: keduanya sah.
      null;
    elsif OLD.status = 'active' and NEW.status in ('finished', 'cancelled') then
      -- Selesai normal, selesai lebih awal, atau ditinggal: sah
      -- untuk kedua pemain.
      null;
    else
      raise exception 'transisi status battle % ke % tidak sah', OLD.status, NEW.status;
    end if;
  end if;

  -- finished_at hanya berubah bersama transisi status ke finished
  -- atau cancelled (penanda selesai atau ditolak tamu).
  if NEW.finished_at is distinct from OLD.finished_at then
    if NEW.status is not distinct from OLD.status
      or NEW.status not in ('finished', 'cancelled') then
      raise exception 'finished_at hanya berubah saat battle berakhir';
    end if;
  end if;

  return NEW;
end;
$$;

drop trigger if exists battle_sessions_guard_update on public.battle_sessions;
create trigger battle_sessions_guard_update
  before update on public.battle_sessions
  for each row execute function public.guard_battle_session_update();
