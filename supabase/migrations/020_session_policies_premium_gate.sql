-- ============================================================================
-- Lolosin: migrasi 020, gerbang premium host sesi + persempit baca sesi
-- (v2.47, audit S1 + S4)
-- ============================================================================
--
-- *** WAJIB DIJALANKAN MANUAL OLEH DHINDA ***
-- File ini TIDAK otomatis jalan saat push kode. Jalankan di dashboard
-- Supabase proyek "lolosin" (SQL Editor > query baru > paste seluruh
-- isi file ini > Run), SETELAH migrasi 019 dan BERSAMAAN dengan deploy
-- app v2.47 gabungan. App v2.47 membaca sesi Main Bareng lewat RPC
-- get_session_by_code di bawah; app lama membaca game_sessions
-- langsung dan sesudah migrasi ini hanya host dan pemain sesi yang
-- bisa membacanya, jadi deploy app jangan tertinggal jauh.
--
-- LATAR:
--   - S1 (audit keamanan 2 Des 2026): policy insert game_sessions
--     (migrasi 002) hanya memeriksa auth.uid() = host_id. Komentar
--     migrasi 002 sendiri mengakui gerbang premium menjadi host
--     "dicek di client saat membuka halaman host, bukan di policy
--     ini". Lewat API langsung, akun non-premium bisa membuat sesi
--     Main Bareng tanpa batas, melewati fitur berbayar.
--   - S4 (audit keamanan 2 Des 2026 + bughunt Temuan 7.1): policy
--     select battle_sessions, game_sessions, dan game_players
--     (migrasi 002) semuanya using (true) untuk authenticated. User
--     login mana pun bisa meng-enumerasi seluruh battle dan sesi
--     yang sedang berjalan, termasuk kode gabung 6 karakter,
--     question_ids, dan pasangan pemain. Bughunt membuktikan live:
--     bot yang tidak terlibat bisa membaca battle bot lain lengkap
--     dengan kodenya. Trade-off v1 itu dibuat sebelum undangan
--     battle per-username (v2.24) menggantikan gabung pakai kode
--     untuk battle, jadi dasar keputusannya sudah berubah.
--
-- YANG DILAKUKAN MIGRASI INI:
--   1. S1: policy insert game_sessions ditambah subquery premium
--      yang sama seperti policy tulis diskusi di migrasi 012
--      (is_premium selama beta ATAU premium_until aktif).
--   2. S4: policy select dipersempit:
--      - battle_sessions: hanya host atau guest baris itu.
--      - game_sessions: hanya host sesi atau pemain sesi itu.
--      - game_players: hanya host sesi atau sesama pemain sesi itu
--        (host termasuk, walau host tidak selalu punya baris pemain).
--      Pemeriksaan keanggotaan sesi memakai dua fungsi security
--      definer pembantu di bawah, BUKAN subquery langsung ke
--      game_players di dalam policy game_players, supaya tidak ada
--      rekursi policy (policy game_players yang men-subquery tabel
--      game_players sendiri akan memicu policy itu lagi).
--   3. RPC security definer get_session_by_code(text): lookup gabung
--      Main Bareng pakai kode bagi yang BELUM jadi peserta. Hanya
--      mengembalikan satu baris sesi dengan kolom yang dibutuhkan
--      alur gabung sebelum masuk (id, code, host_id, status,
--      question_ids, max_players, created_at), persis bentuk baris
--      game_sessions yang dipakai app (GameSessionRow di
--      src/lib/session.ts). src/lib/session.ts memakai RPC ini di
--      getGameSessionByCode.
--   4. RPC security definer get_session_player_count(uuid): jumlah
--      pemain satu sesi. Sesudah policy game_players dipersempit,
--      hitungan langsung dari klien untuk user yang belum jadi
--      peserta hanya akan menghitung 0 (baris pemain lain tidak
--      terlihat), jadi pemeriksaan sesi penuh di joinGameSession
--      memakai RPC ini.
--
-- PEMETAAN JALUR BACA APP (grep menyeluruh src/, 2 Des 2026):
--   - battle.ts getIncomingInvites: guest_id = pemanggil, lolos
--     policy baru (pemanggil adalah guest baris itu).
--   - battle.ts getDeclinedBattleInvites: host_id = pemanggil, lolos
--     (pemanggil adalah host).
--   - battle.ts getBattleById: hanya dipanggil untuk battle yang
--     pemanggilnya host atau guest (polling arena dan tunggu lawan).
--   - battle.ts getBattleByCode: dipanggil BattlePage dari kode di
--     URL. Dalam alur app, yang membuka URL itu adalah host (baru
--     membuat battle) atau guest yang SUDAH diundang (guest_id
--     sudah terisi sebelum tautan dibuka, undangan diterima dari
--     pop-up atau lonceng lalu diarahkan ke URL ini). Keduanya
--     lolos policy baru. Orang yang bukan peserta mendapat hasil
--     kosong dan BattlePage menampilkan layar galat, sama seperti
--     perilaku untuk battle yang bukan miliknya selama ini (pesan
--     beda redaksi saja: "tidak ditemukan").
--   - Langganan Realtime postgres_changes undangan battle
--     (BattleInvitePopup, NotificationBell): saringannya
--     guest_id = pemanggil, dan RLS Realtime memakai policy select
--     yang sama, jadi undangan untuk pemanggil tetap mengalir.
--   - session.ts getGameSessionByCode: PINDAH ke RPC
--     get_session_by_code (pemanggil belum tentu peserta).
--   - session.ts getGameSessionById: hanya dipanggil sesudah
--     pemanggil jadi host atau pemain sesi (polling lobi, arena,
--     podium), lolos policy baru.
--   - session.ts joinGameSession: membaca baris pemain milik sendiri
--     (lolos, pemanggil adalah pemain baris itu), hitungan pemain
--     PINDAH ke RPC get_session_player_count, dan insert pemain
--     baru tidak berubah (policy insert game_players tidak diubah).
--   - session.ts listGamePlayers: dipanggil host dan pemain sesi
--     untuk leaderboard dan podium, lolos policy baru. Untuk sesi
--     finished di jalur masuk lagi (SessionJoinPage), pemain lama
--     tetap bisa membaca daftarnya; orang yang tidak ikut sesi itu
--     mendapat daftar kosong dan halaman menampilkan pesan bahwa
--     ia tidak tercatat di sesi itu, hasil akhirnya sama.
--   - session.ts updatePlayerProgress: membaca baris pemain milik
--     sendiri, lolos.
--   - Langganan Realtime postgres_changes game_players
--     (subscribeSessionPlayers): host termasuk anggota sesi lewat
--     fungsi pembantu, pemain adalah anggota, jadi perubahan
--     leaderboard sesi tetap mengalir ke keduanya.
--   Tidak ada jalur baca lain ke ketiga tabel ini di src/.
--
-- YANG TIDAK BERUBAH:
--   - Policy insert, update, dan delete ketiga tabel (selain insert
--     game_sessions di poin 1). Penjaga integritas skor tetap dari
--     migrasi 017 dan 018.
--   - Policy game_players_insert_own tetap mengizinkan insert baris
--     diri sendiri ke sesi mana pun yang diketahui id-nya; blokir
--     gabung ke sesi finished tetap dari trigger migrasi 018.
--
-- Aman di-run ulang: policy di-drop dulu sebelum dibuat ulang,
-- fungsi memakai CREATE OR REPLACE, revoke dan grant idempotent.
--
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Fungsi pembantu keanggotaan sesi (security definer, anti rekursi)
-- ----------------------------------------------------------------------------
--
-- Kedua fungsi ini jalan sebagai pemilik fungsi (postgres), jadi
-- kueri di dalamnya TIDAK memicu RLS tabel game_players atau
-- game_sessions. Itulah yang membuat policy game_players bisa
-- memeriksa keanggotaan tanpa rekursi. Saringannya selalu
-- auth.uid() pemanggil, jadi fungsi ini tidak bisa dipakai untuk
-- memeriksa keanggotaan orang lain: ia hanya menjawab "apakah
-- pemanggil anggota sesi ini".

create or replace function public.is_game_session_player(p_session_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.game_players gp
    where gp.session_id = p_session_id
      and gp.user_id = auth.uid()
  );
$$;

create or replace function public.is_game_session_member(p_session_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.game_sessions gs
    where gs.id = p_session_id
      and gs.host_id = auth.uid()
  ) or exists (
    select 1
    from public.game_players gp
    where gp.session_id = p_session_id
      and gp.user_id = auth.uid()
  );
$$;

-- Policy RLS memanggil fungsi ini sebagai peran pemanggil, jadi
-- peran authenticated perlu hak execute. Dicabut dari public supaya
-- anon tidak bisa memanggilnya langsung.
revoke all on function public.is_game_session_player(uuid) from public;
revoke all on function public.is_game_session_member(uuid) from public;
grant execute on function public.is_game_session_player(uuid) to authenticated;
grant execute on function public.is_game_session_member(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 2. S1: gerbang premium pada insert game_sessions
-- ----------------------------------------------------------------------------
--
-- Definisi premium persis seperti policy tulis diskusi di migrasi
-- 012: is_premium hanya dihitung selama beta (sebelum Senin
-- 14 Desember 2026 00:00 WITA), premium_until dihitung selama masih
-- di masa depan. Host yang tidak premium sekarang ditolak di
-- server, bukan hanya di halaman host.

drop policy if exists game_sessions_insert_host on public.game_sessions;
create policy game_sessions_insert_host
  on public.game_sessions
  for insert
  to authenticated
  with check (
    auth.uid() = host_id
    and exists (
      select 1
      from public.profiles
      where id = auth.uid()
        and (
          (is_premium is true
            and now() < '2026-12-14 00:00:00+08'::timestamptz)
          or (premium_until is not null and premium_until > now())
        )
    )
  );

-- ----------------------------------------------------------------------------
-- 3. S4: persempit policy select battle_sessions
-- ----------------------------------------------------------------------------

drop policy if exists battle_sessions_select_auth on public.battle_sessions;
create policy battle_sessions_select_auth
  on public.battle_sessions
  for select
  to authenticated
  using (auth.uid() = host_id or auth.uid() = guest_id);

-- ----------------------------------------------------------------------------
-- 4. S4: persempit policy select game_sessions
-- ----------------------------------------------------------------------------

drop policy if exists game_sessions_select_auth on public.game_sessions;
create policy game_sessions_select_auth
  on public.game_sessions
  for select
  to authenticated
  using (
    auth.uid() = host_id
    or public.is_game_session_player(id)
  );

-- ----------------------------------------------------------------------------
-- 5. S4: persempit policy select game_players
-- ----------------------------------------------------------------------------

drop policy if exists game_players_select_auth on public.game_players;
create policy game_players_select_auth
  on public.game_players
  for select
  to authenticated
  using (public.is_game_session_member(session_id));

-- ----------------------------------------------------------------------------
-- 6. RPC get_session_by_code: lookup gabung Main Bareng pakai kode
-- ----------------------------------------------------------------------------
--
-- Untuk pemanggil yang BELUM jadi peserta sesi (baru memasukkan
-- kode di halaman gabung, atau host yang memulihkan sesinya dari
-- kode di URL). Mengembalikan paling banyak satu baris dengan
-- kolom persis kebutuhan alur gabung dan layar sesudahnya: status
-- untuk menolak sesi selesai, max_players untuk pemeriksaan penuh,
-- question_ids untuk arena, host_id untuk membedakan peran.
-- Kode dinormalisasi di sini juga (trim + huruf besar), sama
-- seperti normalizeGameCode di app. Pemanggil yang belum login
-- mendapat daftar kosong. Security definer: fungsi bisa membaca
-- baris sesi mana pun, tapi yang dikembalikan hanya baris dengan
-- kode persis yang diminta pemanggil, dan kode sesi memang
-- dibagikan host untuk tujuan gabung ini.

create or replace function public.get_session_by_code(p_code text)
returns table (
  id uuid,
  code text,
  host_id uuid,
  status text,
  question_ids jsonb,
  max_players int,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return;
  end if;

  return query
    select
      gs.id,
      gs.code,
      gs.host_id,
      gs.status,
      gs.question_ids,
      gs.max_players,
      gs.created_at
    from public.game_sessions gs
    where gs.code = upper(btrim(coalesce(p_code, '')))
    limit 1;
end;
$$;

revoke all on function public.get_session_by_code(text) from public;
grant execute on function public.get_session_by_code(text) to authenticated;

-- ----------------------------------------------------------------------------
-- 7. RPC get_session_player_count: jumlah pemain satu sesi
-- ----------------------------------------------------------------------------
--
-- Pendamping poin 6 untuk pemeriksaan sesi penuh di alur gabung:
-- pemanggil yang belum jadi peserta tidak bisa menghitung baris
-- game_players sesi itu lagi lewat select langsung sesudah policy
-- dipersempit. Yang dikembalikan hanya satu angka hitungan, tanpa
-- data pemain apa pun.

create or replace function public.get_session_player_count(p_session_id uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  if auth.uid() is null then
    return 0;
  end if;

  select count(*)::int
  into v_count
  from public.game_players gp
  where gp.session_id = p_session_id;

  return coalesce(v_count, 0);
end;
$$;

revoke all on function public.get_session_player_count(uuid) from public;
grant execute on function public.get_session_player_count(uuid) to authenticated;
