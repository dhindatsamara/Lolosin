/**
 * Misi harian Lolosin: 3 misi per hari, dipilih DETERMINISTIK dari
 * tanggal WITA (seed dari tanggal), jadi semua pengguna mendapat set
 * misi yang sama di hari yang sama. Set berganti tiap tengah malam WITA.
 *
 * Di hari Minggu, satu slot diisi misi Tryout Akbar (MISI_AKBAR_MINGGU,
 * bukan bagian pool rotasi) supaya misi harian selalu bisa dikerjakan:
 * Akbar hanya ada tiap Minggu 09:00-11:00 WIB, jadi misi Akbar tidak
 * boleh muncul di hari lain (v2.11; sebelumnya misi 'simulasi-1'
 * masuk rotasi harian padahal eventnya mingguan).
 *
 * Misi Tryout Kilat ('tryout-1') HANYA muncul TEPAT 2 hari per minggu
 * (Senin-Sabtu, tidak pernah Minggu karena sudah ada misi Akbar) dan
 * maksimal 1x sehari (v2.15.4). Alasannya: batas akun free cuma 10
 * Tryout Kilat per bulan, jadi misi harian yang minta 2 Kilat sehari
 * tidak masuk akal; misi 'kilat-2' dihapus dan diganti drill TKP.
 * Dua hari Kilat dipilih deterministik dari hari Senin minggu itu,
 * jadi semua pengguna dapat hari Kilat yang sama di minggu yang sama.
 * Bila semua misi Kilat dikerjakan, totalnya 2 per minggu (sekitar
 * 8-9 per bulan), masih muat di batas free.
 *
 * Progres misi disimpan di store (`missions`) dan di-reset saat tanggal
 * berganti. Reward XP diklaim manual lewat tombol klaim di dashboard
 * (lihat `claimMission` di `src/lib/gamification.ts`).
 */
import type { Materi } from './questions'
import type { MissionProgressState } from './store'

/** Jenis event yang menaikkan progres misi. */
export type MissionKind =
  | 'drill'
  | 'drillMateri'
  | 'baca'
  | 'bacaMateri'
  | 'benar'
  | 'tryout'
  | 'simulasi'

export interface MissionDef {
  /** Id stabil, dipakai sebagai kunci progres di store. */
  id: string
  kind: MissionKind
  /** Materi yang dituju (hanya untuk kind `drillMateri` / `bacaMateri`). */
  materi?: Materi
  /** Jumlah yang harus dicapai. */
  target: number
  /** Reward XP saat diklaim. */
  xp: number
  judul: string
  deskripsi: string
}

/** Jumlah misi yang tampil setiap hari. */
export const DAILY_MISSION_COUNT = 3

/** Pool misi yang dirotasi. */
export const MISSION_POOL: MissionDef[] = [
  {
    id: 'drill-1',
    kind: 'drill',
    target: 1,
    xp: 15,
    judul: 'Kerjakan 1 drill',
    deskripsi: 'Satu sesi drill aja, biar otak tetap panas.',
  },
  {
    id: 'baca-2',
    kind: 'baca',
    target: 2,
    xp: 20,
    judul: 'Baca 2 bagian materi',
    deskripsi: 'Dua bagian hari ini, besok terasa bedanya.',
  },
  {
    id: 'benar-10',
    kind: 'benar',
    target: 10,
    xp: 25,
    judul: 'Jawab 10 soal dengan benar',
    deskripsi: 'Sepuluh jawaban benar. Kamu bisa!',
  },
  {
    id: 'drill-tiu',
    kind: 'drillMateri',
    materi: 'TIU',
    target: 1,
    xp: 15,
    judul: 'Kerjakan 1 drill TIU',
    deskripsi: 'Asah logika dan hitung-hitunganmu.',
  },
  {
    id: 'baca-twk',
    kind: 'bacaMateri',
    materi: 'TWK',
    target: 1,
    xp: 15,
    judul: 'Baca 1 bagian TWK',
    deskripsi: 'Pancasila dan wawasan kebangsaan, gas!',
  },
  {
    id: 'benar-5',
    kind: 'benar',
    target: 5,
    xp: 15,
    judul: 'Jawab 5 soal dengan benar',
    deskripsi: 'Lima jawaban benar buat pemanasan.',
  },
  {
    id: 'drill-2',
    kind: 'drill',
    target: 2,
    xp: 25,
    judul: 'Kerjakan 2 drill',
    deskripsi: 'Dua sesi drill. Ambisius, suka!',
  },
  {
    id: 'baca-tkp',
    kind: 'bacaMateri',
    materi: 'TKP',
    target: 1,
    xp: 15,
    judul: 'Baca 1 bagian TKP',
    deskripsi: 'Latih karakter dan cara berpikir ASN.',
  },
  {
    id: 'tryout-1',
    kind: 'tryout',
    target: 1,
    xp: 25,
    judul: 'Selesaikan 1 Tryout Kilat',
    deskripsi: 'Rasain deg-degan Tryout Kilat 30 soal.',
  },
  {
    id: 'drill-tkp',
    kind: 'drillMateri',
    materi: 'TKP',
    target: 1,
    xp: 15,
    judul: 'Kerjakan 1 drill TKP',
    deskripsi: 'Asah penalaran dan karakter ASN-mu.',
  },
]

/**
 * Misi Tryout Akbar, HANYA tampil di hari Minggu (bukan bagian pool
 * rotasi). Kind 'simulasi' naik saat satu tryout mode 'full' selesai
 * (lihat `completeTryout` di gamification.ts); karena mode 'full'
 * hanya bisa dimulai lewat Tryout Akbar sejak v2.11, misi ini
 * otomatis berarti "ikut Tryout Akbar".
 */
export const MISI_AKBAR_MINGGU: MissionDef = {
  id: 'akbar-minggu',
  kind: 'simulasi',
  target: 1,
  xp: 40,
  judul: 'Ikut Tryout Akbar',
  deskripsi: '110 soal bareng semua pejuang, Minggu 09:00-11:00 WIB.',
}

/**
 * Tujuan tiap jenis misi (deep-link kartu misi di dashboard):
 * drill/benar ke Latihan, baca ke Belajar (per subtes bila ada),
 * tryout kilat ke Tryout, simulasi (Akbar) ke halaman Akbar.
 */
export function missionRoute(def: MissionDef): string {
  switch (def.kind) {
    case 'drill':
    case 'drillMateri':
    case 'benar':
      return '/latihan'
    case 'baca':
      return '/belajar'
    case 'bacaMateri':
      return `/belajar?subtes=${(def.materi ?? '').toLowerCase()}`
    case 'tryout':
      return '/tryout'
    case 'simulasi':
      return '/tryout-akbar'
  }
}

/** Hash FNV-1a 32-bit dari string tanggal, dipakai sebagai seed. */
function hashDate(date: string): number {
  let h = 2166136261
  for (let i = 0; i < date.length; i++) {
    h ^= date.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** PRNG kecil yang deterministik (mulberry32). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * 3 misi untuk tanggal `YYYY-MM-DD` tertentu. Deterministik: tanggal
 * yang sama selalu menghasilkan set yang sama. Di hari Minggu, misi
 * Tryout Akbar mengisi slot pertama dan 2 slot sisanya dari rotasi
 * pool (jadi total tetap 3). Misi Tryout Kilat ('tryout-1') hanya
 * muncul di TEPAT 2 hari per minggu (Senin-Sabtu): dua hari itu
 * dipilih deterministik dari hari Senin minggu yang sama (seed
 * tanggal Senin), jadi tanggal yang sama di minggu yang sama selalu
 * menghasilkan hari Kilat yang sama. Di hari Kilat, tryout-1 mengisi
 * slot pertama dan 2 slot sisanya dari rotasi pool tanpa tryout-1;
 * di hari lain, ketiga slot dari rotasi pool tanpa tryout-1.
 */
export function getDailyMissions(date: string): MissionDef[] {
  // Hari dalam minggu atas tanggal kalender (diparse sebagai UTC
  // murni supaya tidak bergeser zona waktu): 0 Minggu .. 6 Sabtu.
  const [y, m, d] = date.split('-').map(Number)
  const day = new Date(Date.UTC(y, m - 1, d))
  const dow = day.getUTCDay()
  const isSunday = dow === 0
  // Offset dari Senin minggu ini: Senin 0 .. Minggu 6.
  const offsetToday = (dow + 6) % 7
  // Hari Senin minggu ini (untuk Minggu, 6 hari ke belakang).
  const monday = new Date(day.getTime() - offsetToday * 86400000)
  const mondayIso = monday.toISOString().slice(0, 10)
  // Dua hari Kilat minggu ini: seed dari tanggal Senin, pilih 2
  // offset berbeda dari 0..5 (Senin-Sabtu). Minggu tidak pernah
  // jadi hari Kilat karena sudah ada misi Akbar.
  const weekRand = mulberry32(hashDate(`kilat-${mondayIso}`))
  const offsets = [0, 1, 2, 3, 4, 5]
  for (let i = 0; i < 2; i++) {
    const j = i + Math.floor(weekRand() * (offsets.length - i))
    const tmp = offsets[i]
    offsets[i] = offsets[j]
    offsets[j] = tmp
  }
  const kilatOffsets = new Set(offsets.slice(0, 2))
  const isKilatDay = !isSunday && kilatOffsets.has(offsetToday)
  // Rotasi pool tanpa tryout-1 (diacak dengan seed tanggal hari ini).
  const rand = mulberry32(hashDate(date))
  const pool = MISSION_POOL.filter((mission) => mission.id !== 'tryout-1')
  // Fisher-Yates parsial: acak 3 posisi pertama saja.
  for (let i = 0; i < DAILY_MISSION_COUNT; i++) {
    const j = i + Math.floor(rand() * (pool.length - i))
    const tmp = pool[i]
    pool[i] = pool[j]
    pool[j] = tmp
  }
  const picked = pool.slice(0, DAILY_MISSION_COUNT)
  if (isSunday) {
    return [MISI_AKBAR_MINGGU, ...picked.slice(0, DAILY_MISSION_COUNT - 1)]
  }
  if (isKilatDay) {
    const tryout = MISSION_POOL.find((mission) => mission.id === 'tryout-1')!
    return [tryout, ...picked.slice(0, DAILY_MISSION_COUNT - 1)]
  }
  return picked
}

export interface MissionStatus {
  def: MissionDef
  /** Progres tercapai hari ini (0 bila state misi sudah basi). */
  progress: number
  done: boolean
  claimed: boolean
}

/**
 * Status misi hari ini dari state store. Bila `missions.date` bukan
 * tanggal hari ini, progres dianggap kosong (reset terjadi saat event
 * berikutnya lewat `ensureMissionsToday`).
 */
export function getMissionStatuses(
  missions: MissionProgressState,
  date: string,
): MissionStatus[] {
  const fresh = missions.date === date
  return getDailyMissions(date).map((def) => {
    const progress = fresh ? (missions.progress[def.id] ?? 0) : 0
    return {
      def,
      progress,
      done: progress >= def.target,
      claimed: fresh && missions.claimed.includes(def.id),
    }
  })
}
