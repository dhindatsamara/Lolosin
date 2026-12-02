-- ============================================================================
-- Lolosin: migrasi 023, perbaiki gabung Main Bareng (regresi migrasi 020
-- + sisa celah gabung sesi finished)
-- ============================================================================
--
-- *** WAJIB DIJALANKAN MANUAL OLEH DHINDA ***
-- File ini TIDAK otomatis jalan saat push kode. Jalankan di dashboard
-- Supabase proyek "lolosin" (SQL Editor > query baru > paste seluruh
-- isi file ini > Run), SETELAH migrasi 022. Tidak ada perubahan app
-- yang menyertai migrasi ini: app yang live sekarang (v2.48) langsung
-- pulih alur gabungnya begitu migrasi ini jalan.
--
-- LATAR (verifikasi bot 3 Des 2026, laporan BUGHUNT-VERIFIKASI-
-- 2026-12-03.md Probe 4b dan 4c; keduanya dibuktikan LIVE):
--
--   Masalah 1 (REGRESI, alur sah rusak): pemain BARU yang gabung
--   Main Bareng memakai pola app (.insert().select(), PostgREST
--   Prefer: return=representation) ditolak HTTP 403/42501 "new row
--   violates row-level security policy for table game_players" dan
--   barisnya tidak tercipta. Penyebab: policy select game_players
--   migrasi 020 menilai visibilitas baris hasil insert HANYA lewat
--   fungsi keanggotaan is_game_session_member, yang mengkueri
--   game_players. Pada pernyataan INSERT yang sama, baris yang baru
--   disisipkan belum terlihat oleh kueri di dalam fungsi itu
--   (snapshot pernyataan), jadi baris baru gagal uji visibilitas
--   select dan seluruh insert dibatalkan. Insert return=minimal
--   lolos karena tidak ada baca balik. Host tidak kena (host menilai
--   keanggotaan dari game_sessions), pemain lama tidak kena
--   (barisnya sudah ter-commit dari pernyataan sebelumnya). Yang
--   patah persis: pemain non-host yang pertama kali gabung.
--
--   Masalah 2 (celah lama belum tertutup): gabung ke sesi finished
--   lolos lewat insert return=minimal (HTTP 201, dua kali terbukti).
--   Penyebab: fungsi penjaga migrasi 018 (guard_game_player_write)
--   membaca status sesi dengan select biasa ke game_sessions DI
--   BAWAH RLS pemanggil, dan fungsi itu bukan security definer.
--   Sesudah migrasi 020, policy select game_sessions hanya
--   mengizinkan host dan pemain sesi, jadi bagi calon pemain baru
--   baris sesi TIDAK TERLIHAT oleh penjaga; penjaga mengira sesi
--   tidak ditemukan (cabang "if not found then return NEW") dan
--   SEMUA pemeriksaan insert dilewati, termasuk blokir finished
--   dan batas jumlah soal untuk nilai awal. Bagi user yang sudah
--   jadi pemain, sesi terlihat dan penjaga bekerja normal (itulah
--   kenapa serangan UPDATE di Probe 4a tertolak semua).
--
--   Akar kedua masalah sama: pembacaan keadaan sesi dan keanggotaan
--   tidak boleh bergantung pada visibilitas RLS pemanggil pada saat
--   baris sedang ditulis.
--
-- YANG DILAKUKAN MIGRASI INI:
--   1. Fungsi pembantu security definer get_game_session_guard_state
--      (uuid): mengembalikan status sesi dan JUMLAH soal sesi
--      (panjang question_ids, BUKAN isi question_ids) berdasarkan id
--      sesi, melewati RLS. search_path dikunci. Execute dicabut dari
--      public dan anon; hanya authenticated yang diberi, karena
--      satu-satunya pemanggil adalah trigger penjaga pada tulis
--      game_players, dan policy tulis game_players (migrasi 002)
--      hanya ada untuk authenticated: tidak ada jalur tulis anon
--      yang sah ke tabel ini. Yang bisa dibocorkan fungsi ini
--      maksimal status + jumlah soal dari satu sesi yang id-nya
--      sudah diketahui pemanggil; id sesi adalah UUID yang tidak
--      dibagikan (yang dibagikan host adalah kode 6 karakter, dan
--      lookup pakai kode memang sudah disediakan RPC migrasi 020).
--   2. guard_game_player_write (migrasi 018) ditulis ulang identik,
--      kecuali keadaan sesi dibaca lewat fungsi pembantu di poin 1,
--      bukan select langsung di bawah RLS. Semua pemeriksaan dan
--      semua bunyi pesan galat dipertahankan persis: blokir gabung
--      sesi finished, kunci progres sesudah finished, progres tidak
--      mundur, skor <= terjawab, terjawab <= jumlah soal sesi,
--      identitas baris tidak berubah. Karena pembacaannya sekarang
--      melewati RLS, pemeriksaan itu berlaku untuk SEMUA jalur
--      insert dan update, termasuk insert return=minimal oleh
--      calon pemain baru dan nilai awal yang digelembungkan.
--      Cabang "sesi tidak ditemukan" dipertahankan untuk id sesi
--      yang memang tidak ada: biar foreign key yang menolaknya.
--   3. Policy select game_players ditambah satu disjungsi kondisi
--      langsung pada baris itu sendiri: user_id = auth.uid().
--      Baris MILIK SENDIRI selalu terlihat oleh pemiliknya, tanpa
--      kueri keanggotaan. Pada INSERT ... RETURNING, policy select
--      menilai baris baru dari nilai kolom baris itu sendiri, jadi
--      baris pemain baru yang sah lolos uji visibilitas dan pola
--      .insert().select() app berhasil lagi. Disjungsi keanggotaan
--      migrasi 020 dipertahankan apa adanya untuk membaca baris
--      sesama pemain dan host.
--
-- YANG TIDAK BERUBAH (cek silang penutupan migrasi 020, tidak ada
-- yang terbuka kembali):
--   - Policy select battle_sessions: tetap host/guest baris itu.
--   - Policy select game_sessions: tetap host atau pemain sesi.
--     Pihak ketiga tetap tidak bisa membaca sesi orang lain.
--   - Policy select game_players untuk baris ORANG LAIN: tetap
--     wajib anggota sesi (host atau sesama pemain). Disjungsi baru
--     hanya mencocokkan baris yang user_id-nya pemanggil sendiri,
--     jadi pihak ketiga yang membaca pemain sesi orang lain tetap
--     mendapat 0 baris. Membaca baris pemain MILIK SENDIRI memang
--     selalu termasuk keanggotaan (punya baris = anggota), jadi
--     tidak ada visibilitas baru di luar soal waktu pernyataan.
--   - Policy insert/update/delete game_players (migrasi 002) dan
--     gerbang premium host (migrasi 020): tidak disentuh.
--   - Penjaga battle (017), Akbar (019), dan penutupan lain
--     (015, 016, 021, 022): tidak disentuh.
--
-- REJOIN TIDAK PATAH: pemain lama yang masuk lagi membaca barisnya
-- sendiri (sekarang lolos juga lewat disjungsi user_id), dan blokir
-- insert hanya menolak INSERT BARU ke sesi finished, sama seperti
-- keputusan migrasi 018.
--
-- Aman di-run ulang: fungsi CREATE OR REPLACE, policy di-drop dulu
-- sebelum dibuat ulang, revoke dan grant idempotent, trigger
-- di-drop dulu seperti pola migrasi 018.
--
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Fungsi pembantu penjaga: baca keadaan sesi melewati RLS
-- ----------------------------------------------------------------------------
--
-- Security definer: fungsi jalan sebagai pemiliknya (postgres), jadi
-- select di dalamnya TIDAK memicu RLS game_sessions. Inilah jalur
-- baca yang dipakai trigger penjaga, menggantikan select langsung
-- migrasi 018 yang buta terhadap sesi bagi calon pemain baru.
-- Mengembalikan paling banyak satu baris: status sesi apa adanya
-- ('lobby', 'active', 'finished') dan jumlah soalnya. question_ids
-- sendiri tidak pernah keluar dari fungsi ini.

create or replace function public.get_game_session_guard_state(p_session_id uuid)
returns table (
  status text,
  question_count int
)
language sql
security definer
set search_path = public
stable
as $$
  select
    gs.status,
    case
      when jsonb_typeof(gs.question_ids) = 'array'
        then jsonb_array_length(gs.question_ids)
      else 0
    end
  from public.game_sessions gs
  where gs.id = p_session_id;
$$;

-- Satu-satunya pemanggil adalah trigger penjaga saat peran
-- authenticated menulis game_players (lihat header poin 1).
revoke all on function public.get_game_session_guard_state(uuid) from public;
revoke all on function public.get_game_session_guard_state(uuid) from anon;
grant execute on function public.get_game_session_guard_state(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 2. Penjaga game_players: keadaan sesi dibaca lewat fungsi pembantu
-- ----------------------------------------------------------------------------
--
-- Isi penjaga SAMA PERSIS dengan migrasi 018 selain sumber bacaan
-- keadaan sesi: sekarang dari get_game_session_guard_state
-- (security definer), bukan select langsung ke game_sessions.
-- Fungsi penjaga sendiri tetap BUKAN security definer, mengikuti
-- pola migrasi 012: pemeriksaan current_user harus membaca peran
-- pemanggil yang sebenarnya.

create or replace function public.guard_game_player_write()
returns trigger
language plpgsql
as $$
declare
  v_status text;
  v_qcount int;
begin
  -- Pola migrasi 012: penjaga hanya untuk request langsung dari
  -- klien. Service role, security definer, dan postgres bebas.
  if current_user not in ('anon', 'authenticated') then
    return NEW;
  end if;

  -- Keadaan sesi pemilik baris ini (status dan jumlah soalnya),
  -- dibaca melewati RLS lewat fungsi pembantu security definer
  -- migrasi 023. Sebelumnya select langsung di sini buta terhadap
  -- sesi bagi calon pemain baru sesudah migrasi 020, sehingga
  -- seluruh pemeriksaan insert terlewati untuk mereka.
  select g.status, g.question_count
    into v_status, v_qcount
  from public.get_game_session_guard_state(NEW.session_id) as g;

  -- Sesi tidak ditemukan: biar foreign key yang menolaknya.
  if not found then
    return NEW;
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

-- ----------------------------------------------------------------------------
-- 3. Policy select game_players: baris milik sendiri selalu terlihat
-- ----------------------------------------------------------------------------
--
-- Disjungsi pertama adalah kondisi langsung pada baris yang sedang
-- dinilai (user_id baris itu = pemanggil), tanpa subquery dan tanpa
-- fungsi keanggotaan, jadi baris hasil INSERT ... RETURNING pemain
-- baru lolos uji visibilitas pada pernyataan yang sama. Disjungsi
-- kedua mempertahankan persis cakupan migrasi 020 untuk baris
-- sesama pemain dan host.

drop policy if exists game_players_select_auth on public.game_players;
create policy game_players_select_auth
  on public.game_players
  for select
  to authenticated
  using (
    user_id = auth.uid()
    or public.is_game_session_member(session_id)
  );
