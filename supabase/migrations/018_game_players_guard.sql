-- ============================================================================
-- Lolosin: migrasi 018, penjaga integritas Main Bareng (v2.47, audit T2)
-- ============================================================================
--
-- *** WAJIB DIJALANKAN MANUAL OLEH DHINDA ***
-- File ini TIDAK otomatis jalan saat push kode. Jalankan di dashboard
-- Supabase proyek "lolosin" (SQL Editor > query baru > paste seluruh
-- isi file ini > Run), SETELAH migrasi 017. Tidak ada perubahan app
-- yang bergantung pada migrasi ini: alur app yang sah (gabung saat
-- lobby atau active, progres naik satu per jawaban) selalu lolos
-- penjaga di bawah.
--
-- LATAR (audit keamanan 2 Des 2026, temuan T2, dibuktikan live oleh
-- bughunt Temuan 4.1, 4.2, dan 4.3):
--   game_players hanya dibatasi check (score >= 0) dan
--   answered_count >= 0 (migrasi 002), tanpa kaitan apa pun antara
--   skor, jumlah terjawab, dan jumlah soal sesi. Terbukti live:
--   progres bisa melewati jumlah soal sesi (11 dari 13 pada sesi
--   10 soal), skor bisa di-PATCH ke 9999 bahkan sesudah sesi
--   finished, dan pemain baru bisa gabung ke sesi yang sudah
--   finished.
--
-- YANG DITAMBAH: trigger penjaga BEFORE INSERT dan BEFORE UPDATE
-- guard_game_player_write pada game_players, mengikuti pola
-- migrasi 012 (penjaga hanya berlaku untuk peran anon dan
-- authenticated; service role dan postgres tetap bebas):
--   - score tidak boleh melebihi answered_count.
--   - answered_count tidak boleh melebihi jumlah soal sesi itu
--     (cardinality question_ids di game_sessions; sesi app berisi
--     10, 15, 20, atau 25 soal).
--   - Skor dan answered_count tidak pernah turun pada UPDATE
--     klien, dan tidak bisa berubah sesudah sesi finished.
--   - Kolom id, session_id, dan user_id baris pemain tidak bisa
--     berubah sesudah insert.
--   - INSERT pemain baru ke sesi berstatus finished DITOLAK
--     (menutup Temuan 4.2).
--
-- KEPUTUSAN CARA BLOKIR GABUNG SESI SELESAI: lewat trigger insert,
-- BUKAN lewat policy. Alasannya konsistensi pola: seluruh penegakan
-- integritas di proyek ini sejak migrasi 012 berbentuk trigger
-- penjaga (policy RLS tidak bisa memberi pesan galat yang jelas,
-- dan policy insert game_players_insert_own tidak perlu diutak
-- atik). Trigger juga menilai status sesi yang sebenarnya saat
-- insert terjadi, sama seperti yang dibaca app.
--
-- REJOIN TIDAK PATAH: alur gabung ulang (joinGameSession di
-- src/lib/session.ts, diperbaiki Paket D v2.45) MEMBACA baris
-- pemain yang sudah ada untuk sesi apa pun termasuk finished, dan
-- hanya INSERT bila baris belum ada. Blokir di sini hanya menolak
-- INSERT baru ke sesi finished; pembacaan baris lama dan UPDATE
-- progres saat sesi active tidak disentuh aturan itu.
--
-- BATASAN JUJUR: penjaga ini membuktikan progres MASUK AKAL, bukan
-- bahwa jawaban pemain jujur. Skor tetap dilaporkan klien;
-- validasi jawaban di server adalah arsitektur baru di luar
-- migrasi ini (sama seperti catatan audit T2).
--
-- Aman di-run ulang: fungsi CREATE OR REPLACE, trigger di-drop
-- dulu.
--
-- ============================================================================

create or replace function public.guard_game_player_write()
returns trigger
language plpgsql
as $$
declare
  v_status text;
  v_qids jsonb;
  v_qcount int;
begin
  -- Pola migrasi 012: penjaga hanya untuk request langsung dari
  -- klien. Service role, security definer, dan postgres bebas.
  if current_user not in ('anon', 'authenticated') then
    return NEW;
  end if;

  -- Keadaan sesi pemilik baris ini (status dan jumlah soalnya).
  select gs.status, gs.question_ids
    into v_status, v_qids
  from public.game_sessions gs
  where gs.id = NEW.session_id;

  -- Sesi tidak ditemukan: biar foreign key yang menolaknya.
  if not found then
    return NEW;
  end if;

  if jsonb_typeof(v_qids) = 'array' then
    v_qcount := jsonb_array_length(v_qids);
  else
    v_qcount := 0;
  end if;

  if TG_OP = 'INSERT' then
    -- Temuan 4.2: tidak ada pemain baru di sesi yang sudah selesai.
    if v_status = 'finished' then
      raise exception 'sesi ini sudah selesai, tidak bisa gabung lagi';
    end if;
  else
    -- UPDATE: identitas baris pemain tidak bisa berubah.
    if NEW.id is distinct from OLD.id
      or NEW.session_id is distinct from OLD.session_id
      or NEW.user_id is distinct from OLD.user_id then
      raise exception 'identitas baris pemain tidak bisa diubah';
    end if;

    -- Progres terkunci sesudah sesi selesai (menutup Temuan 4.3).
    if v_status = 'finished'
      and (NEW.score is distinct from OLD.score
        or NEW.answered_count is distinct from OLD.answered_count) then
      raise exception 'progres tidak bisa diubah sesudah sesi selesai';
    end if;

    -- Progres hanya naik: app menaikkan answered_count satu per
    -- jawaban dan score satu per jawaban benar, tidak pernah
    -- menurunkan keduanya.
    if NEW.score < OLD.score or NEW.answered_count < OLD.answered_count then
      raise exception 'progres pemain tidak bisa mundur';
    end if;
  end if;

  -- Batas konsistensi progres (insert dan update): nilai awal app
  -- selalu 0 dan 0, dan batas ini juga menerima nilai awal lain
  -- yang masih konsisten.
  if NEW.score < 0 or NEW.answered_count < 0 then
    raise exception 'skor dan jumlah terjawab tidak boleh negatif';
  end if;
  if NEW.score > NEW.answered_count then
    raise exception 'skor % melebihi jumlah terjawab %', NEW.score, NEW.answered_count;
  end if;
  if NEW.answered_count > v_qcount then
    raise exception 'jumlah terjawab % melebihi jumlah soal sesi %', NEW.answered_count, v_qcount;
  end if;

  return NEW;
end;
$$;

drop trigger if exists game_players_guard_write on public.game_players;
create trigger game_players_guard_write
  before insert or update on public.game_players
  for each row execute function public.guard_game_player_write();
