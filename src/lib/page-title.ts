import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * Judul dokumen per halaman (v2.31, SEO ringan): tiap rute utama
 * punya document.title sendiri berbahasa Indonesia dengan kata
 * kunci yang wajar, supaya hasil pencarian dan tab browser tidak
 * semuanya berjudul sama. Meta dan OG global di index.html tidak
 * diubah; judul bawaan di bawah ini sama persis dengan title di
 * index.html dan dipakai untuk Beranda serta rute yang belum
 * terdaftar.
 */
export const DEFAULT_PAGE_TITLE = 'Lolosin | Belajar CPNS Jadi Menyenangkan'

/**
 * Peta awalan rute ke judul. Urutan penting: awalan yang lebih
 * panjang dicek lebih dulu (mis. /tryout-akbar sebelum /tryout
 * tidak perlu karena judulnya sama; /belajar mencakup halaman
 * bacaan di bawahnya).
 */
const ROUTE_TITLES: readonly { prefix: string; title: string }[] = [
  {
    prefix: '/info-cpns',
    title: 'Info CPNS 2026 - Jadwal, Dokumen, dan Aturan Penting | Lolosin',
  },
  {
    prefix: '/formasi',
    title: 'Formasi CPNS 2026: Cari Jabatan dan Instansi | Lolosin',
  },
  {
    prefix: '/belajar',
    title: 'Belajar Materi SKD TWK, TIU, dan TKP | Lolosin',
  },
  {
    prefix: '/tryout',
    title: 'Tryout CPNS: Tryout Kilat dan Tryout Akbar | Lolosin',
  },
  {
    prefix: '/skb',
    title: 'Kisi-kisi SKB CPNS: Materi Pokok 460 Jabatan | Lolosin',
  },
  {
    prefix: '/premium',
    title: 'Premium Lolosin: Paket SKD dan Bulanan | Lolosin',
  },
  {
    prefix: '/main',
    title: 'Main Game Belajar CPNS | Lolosin',
  },
]

/** Judul untuk sebuah pathname; bawaan bila tidak ada yang cocok. */
export function pageTitleForPath(pathname: string): string {
  if (pathname === '/') return DEFAULT_PAGE_TITLE
  const match = ROUTE_TITLES.find(
    (r) => pathname === r.prefix || pathname.startsWith(`${r.prefix}/`),
  )
  return match ? match.title : DEFAULT_PAGE_TITLE
}

/** Pasang di Layout: perbarui document.title tiap rute berubah. */
export function usePageTitle(): void {
  const { pathname } = useLocation()
  useEffect(() => {
    document.title = pageTitleForPath(pathname)
  }, [pathname])
}
