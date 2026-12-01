/**
 * Pop-up undangan battle 1v1 (v2.24): undangan yang BARU masuk
 * langsung muncul sebagai pop-up ala game online, tanpa user harus
 * membuka lonceng notifikasi dulu.
 *
 * Cara deteksi undangan baru:
 * - Utama: Supabase Realtime postgres_changes pada battle_sessions
 *   (tabelnya sudah masuk publikasi supabase_realtime sejak migrasi
 *   002, jadi tanpa migrasi). Setiap perubahan pada baris yang
 *   guest_id-nya user ini memicu penyegaran daftar undangan.
 * - Cadangan: polling ringan tiap 5 detik dengan query yang sama
 *   (getIncomingInvites), karena koneksi Realtime bisa gagal diam
 *   diam. Di lingkungan QA (mock REST saja) jalur inilah yang
 *   membuktikan pop-up bekerja.
 *
 * Aturan antrean:
 * - Undangan yang sudah ada saat komponen pertama dimuat jadi garis
 *   dasar: TIDAK di-pop-up (tetap menunggu di lonceng notifikasi),
 *   yang di-pop-up hanya undangan yang datang setelahnya.
 * - Satu pop-up dalam satu waktu, antrean FIFO menurut waktu buat.
 * - Undangan yang sudah ditutup (tombol X / tombol Nanti dulu),
 *   ditolak, atau diterima tidak pernah di-pop-up lagi dalam sesi
 *   ini, walau statusnya di server masih menunggu (kasus ditutup).
 * - Bila undangan yang sedang tampil dibatalkan host atau berubah
 *   status di tempat lain, penyegaran berikutnya membuangnya dari
 *   antrean dan pop-up menutup sendiri / lanjut ke undangan
 *   berikutnya.
 * - Terima dan Tolak memakai alur yang persis sama seperti lonceng
 *   dan lobi battle: Terima = acceptBattleInvite lalu masuk arena
 *   (/main/battle/:code); Tolak = declineBattleInvite (battle jadi
 *   'cancelled' dengan penanda penolakan, pengundang dikabari lewat
 *   lonceng notifikasi dan lobi battle).
 * - Komponen ini dipasang di Layout, jadi tidak pernah muncul di
 *   halaman admin (/admin dirender di luar Layout) dan tidak muncul
 *   untuk tamu / saat Supabase belum terkonfigurasi.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthUser } from '../lib/auth'
import {
  acceptBattleInvite,
  declineBattleInvite,
  deriveBattleCategoryFromIds,
  GAME_QUESTION_COUNT,
  getBattleUsernames,
  getIncomingInvites,
  subscribeIncomingBattleInvites,
  type BattleCategory,
  type BattleRow,
} from '../lib/battle'
import { isSupabaseConfigured } from '../lib/supabase'
import { Mascot } from './Mascot'
import { XIcon } from './icons'
import { Button } from './ui/Button'

/** Interval polling cadangan undangan (query kecil satu user). */
const POLL_MS = 5000

/** Label kategori untuk chip tampilan (sama seperti NotificationBell). */
const CATEGORY_LABEL: Record<BattleCategory, string> = {
  TWK: 'TWK',
  TIU: 'TIU',
  TKP: 'TKP',
  campur: 'Campur',
}

/** Warna chip kategori, mengikuti aksen subtes (sama seperti NotificationBell). */
const CATEGORY_CHIP: Record<BattleCategory, string> = {
  TWK: 'bg-twk-soft text-twk',
  TIU: 'bg-tiu-soft text-tiu',
  TKP: 'bg-tkp-soft text-tkp',
  campur: 'bg-primary-50 text-primary-700',
}

export function BattleInvitePopup() {
  const configured = isSupabaseConfigured()
  const { user, loading } = useAuthUser()
  const navigate = useNavigate()
  const userId = user?.id ?? null

  /** Antrean pop-up: undangan baru yang belum dijawab/ditutup. */
  const [queue, setQueueState] = useState<BattleRow[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  /** Id undangan yang pernah terlihat sesi ini (garis dasar + yang
      sudah masuk antrean). Sekali terlihat, tidak di-pop-up lagi. */
  const seenRef = useRef<Set<string>>(new Set())
  /** Muat pertama selesai: undangan lama jadi garis dasar senyap. */
  const baselineRef = useRef(false)
  /** Cermin antrean untuk logika penyegaran tanpa state basi. */
  const queueRef = useRef<BattleRow[]>([])

  const setQueue = useCallback((next: BattleRow[]) => {
    queueRef.current = next
    setQueueState(next)
  }, [])

  /* Segarkan daftar undangan: buang yang sudah tidak menunggu,
     antrekan yang benar-benar baru. Semua blok sesudah await di
     sini sinkron, jadi dua penyegaran bersamaan tidak bisa
     menggandakan antrean. */
  const refresh = useCallback(async () => {
    if (!userId) return
    const rows = await getIncomingInvites(userId)
    const byId = new Map(rows.map((row) => [row.id, row]))
    let next = queueRef.current
      .filter((item) => byId.has(item.id))
      .map((item) => byId.get(item.id) ?? item)
    if (!baselineRef.current) {
      for (const row of rows) seenRef.current.add(row.id)
      baselineRef.current = true
    } else {
      const fresh = rows
        .filter((row) => !seenRef.current.has(row.id))
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
      for (const row of fresh) {
        seenRef.current.add(row.id)
        if (!next.some((item) => item.id === row.id)) next.push(row)
      }
      if (fresh.length > 0) {
        getBattleUsernames(fresh.map((row) => row.host_id)).then(
          (map) => {
            setNames((prev) => ({ ...prev, ...map }))
          },
        )
      }
    }
    setQueue(next)
  }, [userId, setQueue])

  /* Muat awal + langganan Realtime + polling cadangan. Ganti akun
     mereset garis dasar dan antrean. */
  useEffect(() => {
    if (!configured || !userId) return
    seenRef.current = new Set()
    baselineRef.current = false
    setQueue([])
    setNames({})
    void refresh()
    const subscription = subscribeIncomingBattleInvites(userId, () => {
      void refresh()
    })
    const timer = setInterval(() => {
      void refresh()
    }, POLL_MS)
    return () => {
      subscription?.unsubscribe()
      clearInterval(timer)
    }
  }, [configured, userId, refresh, setQueue])

  const current = queue[0] ?? null
  const currentId = current?.id ?? null

  /* Pesan error dan status sibuk hanya milik undangan yang tampil. */
  useEffect(() => {
    setMessage(null)
    setBusy(false)
  }, [currentId])

  /* Nama pengundang untuk undangan yang tampil: ambil bila belum ada. */
  useEffect(() => {
    if (!current) return
    if (names[current.host_id]) return
    let cancelled = false
    getBattleUsernames([current.host_id]).then((map) => {
      if (!cancelled) setNames((prev) => ({ ...prev, ...map }))
    })
    return () => {
      cancelled = true
    }
  }, [current, names])

  const removeFromQueue = useCallback(
    (id: string) => {
      setQueue(queueRef.current.filter((item) => item.id !== id))
    },
    [setQueue],
  )

  /* Terima undangan: battle langsung mulai, navigasi ke arena. */
  async function handleAccept() {
    if (!current || !userId || busy) return
    const invite = current
    setBusy(true)
    setMessage(null)
    const accepted = await acceptBattleInvite(invite, userId)
    setBusy(false)
    if (!accepted.ok || !accepted.data) {
      // Gagal (misal undangan keburu dibatalkan): tampilkan alasannya
      // di pop-up; penyegaran berkala membuang undangan mati ini
      // dari antrean, atau user bisa menutupnya sendiri.
      setMessage(accepted.error ?? 'Gagal menerima undangan, coba lagi ya.')
      return
    }
    removeFromQueue(invite.id)
    navigate(`/main/battle/${accepted.data.code}`)
  }

  /* Tolak undangan: battle dibatalkan lewat jalur penolakan tamu
     (declineBattleInvite, ada penanda penolakan), jadi pengundang
     juga dikabari lewat lonceng notifikasi, bukan cuma di lobi. */
  async function handleDecline() {
    if (!current || busy) return
    const invite = current
    setBusy(true)
    await declineBattleInvite(invite.id)
    setBusy(false)
    removeFromQueue(invite.id)
  }

  /* Tutup tanpa menjawab: undangan tetap menunggu di lonceng, tapi
     tidak di-pop-up lagi dalam sesi ini. */
  const handleDismiss = useCallback(() => {
    if (!currentId || busy) return
    removeFromQueue(currentId)
  }, [currentId, busy, removeFromQueue])

  /* Escape menutup pop-up (sama seperti tombol tutup). */
  useEffect(() => {
    if (!currentId) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') handleDismiss()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
    }
  }, [currentId, handleDismiss])

  if (!configured || loading || !user || !current) return null

  const category = deriveBattleCategoryFromIds(current.question_ids)
  const hostName = names[current.host_id]

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center p-4 sm:items-center">
      <button
        type="button"
        aria-label="Tutup undangan"
        onClick={handleDismiss}
        className="absolute inset-0 h-full w-full cursor-default bg-ink/60 backdrop-blur-[2px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Undangan battle masuk"
        className="bubble-pop relative w-full max-w-sm rounded-3xl border border-line bg-white p-5 shadow-soft-lg"
      >
        <button
          type="button"
          aria-label="Tutup undangan"
          onClick={handleDismiss}
          disabled={busy}
          className="absolute top-3 right-3 flex h-12 w-12 items-center justify-center rounded-full text-ink/50 transition-colors hover:bg-paper hover:text-ink disabled:opacity-50"
        >
          <XIcon width={20} height={20} />
        </button>
        <div className="flex items-center gap-3 pr-10">
          <Mascot mood="semangat" size={56} />
          <p className="text-xs font-extrabold tracking-widest text-primary-600 uppercase">
            Undangan battle 1v1
          </p>
        </div>
        <p className="mt-3 font-display text-2xl leading-tight font-extrabold">
          {hostName
            ? `@${hostName} nantang kamu buat duel!`
            : 'Kamu ditantang buat duel!'}
        </p>
        <p className="mt-2 text-base leading-relaxed text-ink/70">
          Buktiin siapa yang lebih siap lolos. Siapa cepat dan tepat,
          dia yang menang.
        </p>
        <p className="mt-2.5 flex flex-wrap items-center gap-2">
          <span
            className={`inline-block rounded-full px-2.5 py-1 text-xs font-extrabold ${CATEGORY_CHIP[category]}`}
          >
            Kategori: {CATEGORY_LABEL[category]}
          </span>
          <span className="inline-block rounded-full bg-paper px-2.5 py-1 text-xs font-extrabold text-ink/60">
            {GAME_QUESTION_COUNT} soal
          </span>
        </p>
        {message && (
          <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
            {message}
          </p>
        )}
        {/* Arahan Dhinda 1 Des 2026: tombol sejajar kanan-kiri,
            Tolak merah di kiri, Terima tantangan hijau di kanan. */}
        <div className="mt-4 flex gap-2">
          <Button
            size="lg"
            variant="danger"
            className="min-h-12 flex-1"
            onClick={() => void handleDecline()}
            disabled={busy}
          >
            Tolak
          </Button>
          <Button
            size="lg"
            className="min-h-12 flex-1"
            onClick={() => void handleAccept()}
            disabled={busy}
          >
            {busy ? 'Sebentar...' : 'Terima tantangan'}
          </Button>
        </div>
        {queue.length > 1 && (
          <p className="mt-3 text-center text-xs font-medium text-ink/50">
            Ada {queue.length - 1} undangan lain lagi setelah ini.
          </p>
        )}
      </div>
    </div>
  )
}
