import { useEffect, useSyncExternalStore } from 'react'

/**
 * Bendera "sesi pengerjaan soal sedang aktif" (v2.67).
 *
 * Selama sesi berjalan di HP, bottom nav aplikasi harus minggir supaya
 * tidak bertumpuk dengan bilah navigasi soal yang menempel di bawah
 * (lihat components/quiz/MobileQuestionNav). Halaman sesi menyalakan
 * bendera ini lewat `useSessionNav`, Layout membacanya lewat
 * `useSessionNavActive` untuk menyembunyikan MobileBottomNav dan
 * JumpButtons (khusus mobile; desktop tidak berubah sama sekali).
 *
 * Pola store eksternal yang sama seperti lib/store.ts
 * (useSyncExternalStore), tanpa dependensi baru.
 */
let sessionNavActive = false
const listeners = new Set<() => void>()

export function setSessionNavActive(active: boolean): void {
  if (sessionNavActive === active) return
  sessionNavActive = active
  for (const listener of listeners) listener()
}

function subscribe(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange)
  return () => {
    listeners.delete(onStoreChange)
  }
}

/** Baca status sesi aktif (dipakai Layout). */
export function useSessionNavActive(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => sessionNavActive,
    () => sessionNavActive,
  )
}

/**
 * Tandai sesi pengerjaan sedang aktif selama `active` bernilai true.
 * Bendera otomatis mati saat kondisi berhenti atau komponen unmount,
 * jadi halaman info/hasil selalu mendapat bottom nav aplikasi lagi.
 */
export function useSessionNav(active: boolean): void {
  useEffect(() => {
    if (!active) return
    setSessionNavActive(true)
    return () => {
      setSessionNavActive(false)
    }
  }, [active])
}
