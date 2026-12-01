/**
 * Lonceng notifikasi di header (v2.3.4): satu-satunya pintu masuk
 * global untuk undangan battle 1v1.
 *
 * Masalah yang dipecahkan: undangan battle sebelumnya HANYA terlihat
 * di halaman Battle ("Undangan battle masuk"), jadi user yang diundang
 * tidak tahu kalau tidak membuka halaman itu. Sekarang lonceng di
 * header menampilkan badge jumlah undangan yang belum dibaca, dan
 * panel dropdown-nya memuat daftar undangan dengan tombol Terima dan
 * Tolak yang sama seperti di lobi battle.
 *
 * Aturan:
 * - Hanya tampil saat user login (undangan butuh akun). Mode tamu
 *   dan Supabase belum terkonfigurasi: tidak ada lonceng sama sekali.
 * - Undangan dimuat saat mount lalu polling tiap 3 detik, mengikuti
 *   pola polling BattlePage (POLL_MS). Tanpa Realtime baru.
 * - Badge hilang begitu panel dibuka; undangan tetap ada di panel
 *   sampai diterima atau ditolak. Undangan BARU yang datang setelah
 *   panel dibuka memunculkan badge lagi.
 * - Terima: acceptBattleInvite lalu navigasi ke arena battle
 *   (/main/battle/:code, BattlePage langsung masuk arena karena
 *   status battle sudah 'active'). Tolak: declineBattleInvite lalu
 *   undangan hilang dari daftar, sama seperti di lobi battle.
 * - Kabar penolakan (arahan Dhinda 1 Des 2026): pengundang juga
 *   dikabari di sini bila undangannya DITOLAK tamu, walau sedang di
 *   halaman lain. Penolakan dikenali dari penanda finished_at yang
 *   ditulis declineBattleInvite; battle yang dibatalkan sendiri oleh
 *   host (abandonBattle, tanpa penanda) TIDAK pernah tampil sebagai
 *   ditolak. Entri penolakan bisa ditutup per entri (tersimpan di
 *   localStorage perangkat ini).
 * - Hanya soal battle. Bukan sistem notifikasi umum (hadiah juara
 *   mingguan dan semacamnya tidak masuk sini).
 */
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuthUser } from '../lib/auth'
import {
  acceptBattleInvite,
  declineBattleInvite,
  deriveBattleCategoryFromIds,
  getBattleUsernames,
  getDeclinedBattleInvites,
  getIncomingInvites,
  type BattleCategory,
  type BattleRow,
} from '../lib/battle'
import { isSupabaseConfigured } from '../lib/supabase'
import { Button } from './ui/Button'

/** Interval polling undangan, sama seperti BattlePage (POLL_MS). */
const POLL_MS = 3000

/** Kunci localStorage daftar id penolakan yang sudah ditutup user. */
function dismissedKey(userId: string): string {
  return `lolosin:battle:declined-dismissed:${userId}`
}

function loadDismissed(userId: string): string[] {
  try {
    const raw = localStorage.getItem(dismissedKey(userId))
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string')
      : []
  } catch {
    return []
  }
}

/** Label kategori untuk chip tampilan (sama seperti di BattlePage). */
const CATEGORY_LABEL: Record<BattleCategory, string> = {
  TWK: 'TWK',
  TIU: 'TIU',
  TKP: 'TKP',
  campur: 'Campur',
}

/** Warna chip kategori, mengikuti aksen subtes (sama seperti BattlePage). */
const CATEGORY_CHIP: Record<BattleCategory, string> = {
  TWK: 'bg-twk-soft text-twk',
  TIU: 'bg-tiu-soft text-tiu',
  TKP: 'bg-tkp-soft text-tkp',
  campur: 'bg-primary-50 text-primary-700',
}

/** Ikon lonceng inline (gaya Lucide, seperti ikon di Layout). */
function BellIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  )
}

export function NotificationBell() {
  const configured = isSupabaseConfigured()
  const { user, loading } = useAuthUser()
  const navigate = useNavigate()
  const userId = user?.id ?? null

  const [invites, setInvites] = useState<BattleRow[]>([])
  /** Undangan saya yang ditolak tamu (untuk saya sebagai host). */
  const [declined, setDeclined] = useState<BattleRow[]>([])
  /** Id penolakan yang sudah ditutup user di perangkat ini. */
  const [dismissedIds, setDismissedIds] = useState<string[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [open, setOpen] = useState(false)
  /** Id undangan yang sudah dilihat (panel pernah dibuka saat undangan
      itu ada). Dipakai menghitung badge; undangan baru yang belum
      pernah dilihat tetap memunculkan badge. */
  const [seenIds, setSeenIds] = useState<string[]>([])
  /** Id undangan yang sedang diproses (Terima/Tolak), supaya tombol
      tidak bisa ditekan dua kali. */
  const [busyId, setBusyId] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)

  /* Muat undangan saat mount + polling. Gagal baca tidak merusak
     header, daftarnya tinggal kosong (getIncomingInvites tidak
     pernah melempar). */
  useEffect(() => {
    if (!configured || !userId) {
      setInvites([])
      setDeclined([])
      return
    }
    setDismissedIds(loadDismissed(userId))
    let cancelled = false
    const load = () => {
      getIncomingInvites(userId).then((rows) => {
        if (cancelled) return
        setInvites(rows)
        const hostIds = rows.map((row) => row.host_id)
        if (hostIds.length > 0) {
          getBattleUsernames(hostIds).then((map) => {
            if (!cancelled) {
              setNames((prev) => ({ ...prev, ...map }))
            }
          })
        }
      })
      getDeclinedBattleInvites(userId).then((rows) => {
        if (cancelled) return
        setDeclined(rows)
        const guestIds = rows
          .map((row) => row.guest_id)
          .filter((id): id is string => id !== null)
        if (guestIds.length > 0) {
          getBattleUsernames(guestIds).then((map) => {
            if (!cancelled) {
              setNames((prev) => ({ ...prev, ...map }))
            }
          })
        }
      })
    }
    load()
    const timer = setInterval(load, POLL_MS)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [configured, userId])

  /* Klik di luar panel atau tombol Escape menutup panel. */
  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent) => {
      if (
        wrapRef.current &&
        !wrapRef.current.contains(event.target as Node)
      ) {
        setOpen(false)
      }
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open ])

  /* Lonceng hanya untuk user login. Loading auth: sembunyi dulu
     supaya tidak berkedip. */
  if (!configured || loading || !user) return null

  const visibleDeclined = declined.filter(
    (row) => !dismissedIds.includes(row.id),
  )
  const unseenInvites = invites.filter(
    (invite) => !seenIds.includes(invite.id),
  )
  const unseenDeclined = visibleDeclined.filter(
    (row) => !seenIds.includes(row.id),
  )
  const unseenCount = unseenInvites.length + unseenDeclined.length

  function toggleOpen() {
    if (open) {
      setOpen(false)
      return
    }
    // Badge hilang begitu panel dibuka; undangan tetap ada sampai
    // diterima atau ditolak, entri penolakan sampai ditutup user.
    setSeenIds((prev) =>
      Array.from(
        new Set([
          ...prev,
          ...invites.map((i) => i.id),
          ...visibleDeclined.map((i) => i.id),
        ]),
      ),
    )
    setMessage(null)
    setOpen(true)
  }

  /* Terima undangan: battle langsung mulai, navigasi ke arena. */
  async function handleAccept(invite: BattleRow) {
    if (!userId || busyId) return
    setBusyId(invite.id)
    setMessage(null)
    const accepted = await acceptBattleInvite(invite, userId)
    setBusyId(null)
    if (!accepted.ok || !accepted.data) {
      setMessage(accepted.error ?? 'Gagal menerima undangan, coba lagi ya.')
      return
    }
    setInvites((prev) => prev.filter((row) => row.id !== invite.id))
    setOpen(false)
    navigate(`/main/battle/${accepted.data.code}`)
  }

  /* Tolak undangan: sesi dibatalkan lewat jalur penolakan tamu
     (ada penanda penolakan), undangan hilang dari daftar. */
  async function handleDecline(invite: BattleRow) {
    if (busyId) return
    setBusyId(invite.id)
    await declineBattleInvite(invite.id)
    setBusyId(null)
    setInvites((prev) => prev.filter((row) => row.id !== invite.id))
  }

  /* Tutup satu entri penolakan: hilang permanen di perangkat ini. */
  function handleDismissDeclined(row: BattleRow) {
    if (!userId) return
    const next = Array.from(new Set([...dismissedIds, row.id]))
    setDismissedIds(next)
    try {
      localStorage.setItem(dismissedKey(userId), JSON.stringify(next))
    } catch {
      // localStorage penuh/mati: entri tetap tertutup sesi ini.
    }
  }

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        type="button"
        onClick={toggleOpen}
        aria-label={
          unseenCount > 0
            ? `Notifikasi, ${unseenCount} pemberitahuan battle baru`
            : 'Notifikasi'
        }
        aria-expanded={open}
        aria-haspopup="true"
        title="Notifikasi"
        className="relative flex h-10 w-10 items-center justify-center rounded-full border border-line bg-white text-ink/70 shadow-soft transition-colors hover:bg-primary-50 hover:text-primary-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500"
      >
        <BellIcon />
        {unseenCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-extrabold text-white"
          >
            {unseenCount > 9 ? '9+' : unseenCount}
          </span>
        )}
      </button>
      {open && (
        <div
          role="region"
          aria-label="Notifikasi undangan battle"
          /* v2.15.3: di HP panel memakai fixed + inset-x-4 supaya
             tidak keluar layar ke kiri. Sebelumnya absolute right-0
             selebar 320px yang berjangkar ke lonceng, padahal di
             kanan lonceng masih ada menu akun, jadi di layar
             360-390px panelnya mulai dari luar layar dan tombol
             Terima tidak bisa ditekan. Di sm ke atas kembali ke
             dropdown absolute di bawah lonceng. */
          className="fixed inset-x-4 top-16 z-50 mt-2 rounded-2xl border border-line bg-white p-3 shadow-soft sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:w-80"
        >
          <p className="px-1 font-display text-base font-extrabold">
            Notifikasi
          </p>
          <p className="mt-0.5 px-1 text-xs font-medium text-ink/60">
            Undangan battle 1v1 dari temanmu.
          </p>
          {message && (
            <p className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
              {message}
            </p>
          )}
          {invites.length === 0 && visibleDeclined.length === 0 ? (
            <p className="py-6 text-center text-sm font-medium text-ink/60">
              Belum ada undangan
            </p>
          ) : invites.length === 0 ? null : (
            <ul className="mt-2 flex max-h-80 flex-col gap-2 overflow-y-auto">
              {invites.map((invite) => {
                const category = deriveBattleCategoryFromIds(
                  invite.question_ids,
                )
                const busy = busyId === invite.id
                return (
                  <li
                    key={invite.id}
                    className="flex flex-col gap-2 rounded-xl border border-line bg-paper px-3 py-2.5"
                  >
                    <p className="text-sm leading-snug text-ink/70">
                      <span className="font-bold text-ink">
                        {names[invite.host_id] ?? 'Seorang pejuang'}
                      </span>{' '}
                      mengajakmu battle 1v1.
                    </p>
                    <p>
                      <span
                        className={`inline-block rounded-full px-2.5 py-1 text-xs font-extrabold ${CATEGORY_CHIP[category]}`}
                      >
                        Kategori: {CATEGORY_LABEL[category]}
                      </span>
                    </p>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        onClick={() => handleAccept(invite)}
                        disabled={busyId !== null}
                      >
                        {busy ? 'Sebentar...' : 'Terima'}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleDecline(invite)}
                        disabled={busyId !== null}
                      >
                        Tolak
                      </Button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
          {visibleDeclined.length > 0 && (
            <>
              <p className="mt-3 px-1 text-xs font-extrabold tracking-wide text-ink/50 uppercase">
                Kabar undanganmu
              </p>
              <ul className="mt-1.5 flex flex-col gap-2">
                {visibleDeclined.map((row) => {
                  const category = deriveBattleCategoryFromIds(
                    row.question_ids,
                  )
                  const guestName = row.guest_id
                    ? (names[row.guest_id] ?? 'Seorang pejuang')
                    : 'Seorang pejuang'
                  return (
                    <li
                      key={row.id}
                      className="flex flex-col gap-2 rounded-xl border border-line bg-paper px-3 py-2.5"
                    >
                      <p className="text-sm leading-snug text-ink/70">
                        Undangan battle kamu ditolak{' '}
                        <span className="font-bold text-ink">
                          @{guestName}
                        </span>
                        . Nggak apa-apa, tantang teman lain aja.
                      </p>
                      <p>
                        <span
                          className={`inline-block rounded-full px-2.5 py-1 text-xs font-extrabold ${CATEGORY_CHIP[category]}`}
                        >
                          Kategori: {CATEGORY_LABEL[category]}
                        </span>
                      </p>
                      <div>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="min-h-12"
                          onClick={() => handleDismissDeclined(row)}
                        >
                          Tutup kabar ini
                        </Button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
          <Link
            to="/main/battle"
            onClick={() => setOpen(false)}
            className="mt-2 block rounded-xl px-1 py-2 text-center text-sm font-bold text-primary-700 hover:bg-primary-50"
          >
            Buka halaman Battle
          </Link>
        </div>
      )}
    </div>
  )
}
