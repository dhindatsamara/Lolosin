import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { getLevel, useStore } from '../lib/store'
import { useSessionNavActive } from '../lib/focusNav'
import { getRankTitle } from '../lib/ranks'
import { usePageTitle } from '../lib/page-title'
import { FEEDBACK_EMAIL, FEEDBACK_SUBJECT, OFFICIAL_LINKS } from '../lib/site'
import { cx } from '../lib/utils'
import { Mascot } from './Mascot'
import { AccountMenu } from './AccountMenu'
import { NotificationBell } from './NotificationBell'
import { BattleInvitePopup } from './BattleInvitePopup'
import { CelebrationHost } from './gamifikasi/Celebration'
import {
  BookIcon,
  BriefcaseIcon,
  FlameIcon,
  GamepadIcon,
  HomeIcon,
  InfoIcon,
  RankingIcon,
  TargetIcon,
  TrophyIcon,
  ZapIcon,
} from './icons'

/**
 * Navigasi utama (v2.6): Main KEMBALI ke baris header karena game
 * adalah daya jual utama app. Lima tautan: Beranda, Belajar,
 * Latihan, Tryout, Main. Dropdown "Lainnya" berisi Formasi +
 * Peringkat, ditambah Info CPNS sejak v2.27.
 */
const NAV_ITEMS = [
  { to: '/', label: 'Beranda', icon: HomeIcon, end: true },
  { to: '/belajar', label: 'Belajar', icon: BookIcon, end: false },
  { to: '/latihan', label: 'Latihan', icon: TargetIcon, end: false },
  { to: '/tryout', label: 'Tryout', icon: TrophyIcon, end: false },
  { to: '/main', label: 'Main', icon: GamepadIcon, end: false },
]

/**
 * Navigasi desktop (v2.6): kelima item utama di baris header,
 * dropdown "Lainnya" menampung Formasi + Peringkat (+ Info CPNS
 * sejak v2.27). Peringkat tetap
 * terjangkau juga lewat footer ("Jelajahi") dan tombol "Lihat
 * peringkat" di halaman Tryout.
 *
 * Dulu Formasi dan Peringkat sengaja TIDAK masuk bottom nav
 * mobile (grid bawah penuh 5 item) dan hanya terjangkau lewat
 * footer dan tile pintasan di dashboard. Keputusan itu dibatalkan
 * di v2.41 (2 Des 2026, laporan Dhinda dari HP-nya: menu tidak
 * ketemu): bottom nav mobile kini 6 kolom dengan tombol "Lainnya"
 * di paling kanan yang membuka lembar berisi NAV_ITEMS_MORE yang
 * sama seperti dropdown desktop.
 */
const NAV_ITEMS_MAIN = NAV_ITEMS
const NAV_ITEMS_MORE = [
  { to: '/formasi', label: 'Formasi', icon: BriefcaseIcon, end: false },
  {
    to: '/info-cpns',
    label: 'Info CPNS',
    icon: InfoIcon,
    end: false,
  },
  {
    to: '/leaderboard',
    label: 'Peringkat',
    icon: RankingIcon,
    end: false,
  },
]

function LogoMark() {
  return (
    <span className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl bg-primary-100">
      {/* Mood senang eksplisit: wajah ramah, paling terbaca di ukuran kecil. */}
      <Mascot mood="senang" size={40} className="h-10 w-10" />
      <span className="sr-only">Lolosin</span>
    </span>
  )
}

const FOOTER_LINKS = [
  { to: '/belajar', label: 'Belajar' },
  { to: '/latihan', label: 'Latihan' },
  { to: '/tryout', label: 'Tryout' },
  { to: '/leaderboard', label: 'Peringkat' },
  { to: '/formasi', label: 'Formasi' },
  // v2.31: SKB dan Info CPNS ikut di footer supaya dua halaman
  // penting ini gampang ditemukan dari mana pun.
  { to: '/skb', label: 'Kisi-kisi SKB' },
  { to: '/info-cpns', label: 'Info CPNS' },
] as const

/** Ikon chevron atas/bawah inline (gaya Lucide, seperti icons.tsx):
    icons.tsx hanya punya ChevronRightIcon, dan file itu milik
    subagent lain. */
function ChevronUpIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points="18 15 12 9 6 15" />
    </svg>
  )
}

function ChevronDownIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points="6 9 12 15 18 9" />
    </svg>
  )
}

/** Ikon grid 2x2 (gaya Lucide "layout-grid") untuk tombol
    "Lainnya" di bottom nav mobile (v2.41). Lokal di berkas ini
    seperti ChevronUp/Down di atas: icons.tsx tidak punya ikon
    grid dan berkas itu bukan cakupan paket ini. */
function GridIcon({
  width = 24,
  height = 24,
}: {
  width?: number
  height?: number
}) {
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="7" height="7" x="3" y="3" rx="1" />
      <rect width="7" height="7" x="14" y="3" rx="1" />
      <rect width="7" height="7" x="14" y="14" rx="1" />
      <rect width="7" height="7" x="3" y="14" rx="1" />
    </svg>
  )
}

/**
 * Dropdown "Lainnya" di navigasi desktop (v2.6): menampung Formasi
 * dan Peringkat supaya header tidak kepenuhan.
 *
 * - Buka/tutup dengan klik tombol. Tombol ikut aktif (gaya aktif)
 *   saat rute saat ini adalah salah satu isinya.
 * - Tertutup saat klik di luar, tekan Escape, atau setelah memilih
 *   item (pola yang sama seperti NotificationBell).
 * - Bisa diakses keyboard: tombol dan itemnya fokusable, pakai
 *   aria-expanded dan aria-haspopup.
 */
function MoreMenu() {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const { pathname } = useLocation()
  const isActive = NAV_ITEMS_MORE.some(
    (item) => pathname === item.to || pathname.startsWith(`${item.to}/`),
  )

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
  }, [open])

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="true"
        className={cx(
          'flex items-center gap-1 rounded-lg px-2.5 py-2 text-[15px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500',
          isActive
            ? 'bg-primary-50 text-primary-700'
            : 'text-ink/65 hover:bg-ink/5 hover:text-ink',
        )}
      >
        Lainnya
        <span
          aria-hidden="true"
          className={cx(
            'flex transition-transform [&>svg]:h-4 [&>svg]:w-4',
            open && 'rotate-180',
          )}
        >
          <ChevronDownIcon />
        </span>
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Menu lainnya"
          className="absolute top-full left-0 z-50 mt-2 w-48 rounded-2xl border border-line bg-white p-1.5 shadow-soft"
        >
          {NAV_ITEMS_MORE.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              role="menuitem"
              onClick={() => setOpen(false)}
              className={({ isActive: itemActive }) =>
                cx(
                  'flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-bold transition-colors',
                  itemActive
                    ? 'bg-primary-50 text-primary-700'
                    : 'text-ink hover:bg-ink/5',
                )
              }
            >
              <Icon width={18} height={18} />
              {label}
            </NavLink>
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * Bottom nav mobile + lembar "Lainnya" (v2.41, 2 Des 2026).
 *
 * Dhinda melaporkan dari HP-nya bahwa Formasi, Info CPNS, dan
 * Peringkat tidak terjangkau dari navigasi mobile: bottom nav
 * hanya berisi 5 item utama dan dropdown "Lainnya" hanya ada di
 * header desktop. Kini bottom nav 6 kolom: lima item lama tidak
 * berubah urutan, ikon, maupun tautannya, ditambah tombol
 * "Lainnya" di paling kanan.
 *
 * - Mengetuk "Lainnya" membuka lembar menu tepat di atas nav,
 *   berisi persis NAV_ITEMS_MORE (sama seperti dropdown desktop),
 *   tiap baris tinggi sentuh minimal 48px.
 * - Lembar tertutup saat memilih item, mengetuk lapisan gelap di
 *   luarnya, menekan Escape, atau berpindah rute.
 * - Tombol "Lainnya" ikut bergaya aktif saat rute saat ini salah
 *   satu isi NAV_ITEMS_MORE (pola yang sama seperti MoreMenu
 *   desktop); item yang aktif di dalam lembar ikut tertandai.
 * - Komponen ini dirender SETELAH JumpButtons di Layout supaya
 *   lembarnya (sesama z-40, urutan DOM yang menang) tidak tertutup
 *   tombol jump saat sedang terbuka.
 */
function MobileBottomNav() {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  // Selama sesi pengerjaan soal aktif (v2.67), bilah navigasi soal
  // menempel di bawah menggantikan bottom nav ini supaya tidak ada
  // dua bilah bertumpuk di HP. Desktop tidak terpengaruh (komponen
  // ini memang khusus mobile).
  const sessionNav = useSessionNavActive()
  const moreActive = NAV_ITEMS_MORE.some(
    (item) => pathname === item.to || pathname.startsWith(`${item.to}/`),
  )

  // Berpindah rute selalu menutup lembar (termasuk tombol back).
  useEffect(() => {
    setOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open ])

  const itemClass = (isActive: boolean) =>
    cx(
      'flex flex-col items-center gap-0.5 rounded-xl py-2 text-[11px] font-bold transition-colors',
      isActive
        ? 'bg-primary-50 text-primary-700'
        : 'text-ink/60 hover:bg-paper hover:text-ink',
    )

  if (sessionNav) return null

  return (
    <>
      {open && (
        <div
          aria-hidden="true"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-40 bg-ink/40 lg:hidden"
        />
      )}
      <div className="fixed inset-x-0 bottom-0 z-40 lg:hidden">
        {open && (
          <div
            role="menu"
            aria-label="Menu lainnya"
            className="border-t border-line bg-white"
          >
            <div className="mx-auto w-full max-w-2xl px-2 py-2">
              <p className="px-3 pt-1 pb-1 text-[11px] font-extrabold tracking-[0.14em] text-ink/45 uppercase">
                Lainnya
              </p>
              {NAV_ITEMS_MORE.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    cx(
                      'flex min-h-[48px] items-center gap-3 rounded-xl px-3 py-3 text-sm font-bold transition-colors',
                      isActive
                        ? 'bg-primary-50 text-primary-700'
                        : 'text-ink hover:bg-paper',
                    )
                  }
                >
                  <Icon width={22} height={22} />
                  {label}
                </NavLink>
              ))}
            </div>
          </div>
        )}
        <nav
          aria-label="Navigasi bawah"
          className="border-t border-line bg-white/95 backdrop-blur"
        >
          <div className="mx-auto grid w-full max-w-2xl grid-cols-6 gap-1 px-2 py-2">
            {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) => itemClass(isActive)}
              >
                <Icon width={22} height={22} />
                {label}
              </NavLink>
            ))}
            <button
              type="button"
              onClick={() => setOpen((prev) => !prev)}
              aria-haspopup="true"
              aria-expanded={open}
              className={itemClass(moreActive || open)}
            >
              <GridIcon width={22} height={22} />
              Lainnya
            </button>
          </div>
        </nav>
      </div>
    </>
  )
}

/**
 * Tombol melayang "ke atas" dan "ke bawah", berlaku di semua page
 * karena tinggal di Layout.
 *
 * Aturan tampil: tombol atas muncul setelah scroll >400px; tombol
 * bawah muncul setelah user mulai scroll dan hilang saat sudah dekat
 * dasar halaman (sisa <100px); keduanya sembunyi saat di paling atas
 * dan saat halaman tidak bisa di-scroll.
 *
 * Posisi: fixed kanan bawah, bottom-20 di mobile supaya tidak
 * bertumpuk dengan bottom nav (tingginya sekitar 72px), bottom-6 di
 * desktop (tanpa bottom nav). Scroll halus, kecuali user mengaktifkan
 * prefers-reduced-motion (langsung loncat).
 */
function JumpButtons() {
  const [showUp, setShowUp] = useState(false)
  const [showDown, setShowDown] = useState(false)
  // Selama sesi pengerjaan soal aktif (v2.67), tombol jump di HP
  // disembunyikan supaya tidak melayang menutupi bilah navigasi soal
  // di bawah. Di desktop tampil seperti biasa.
  const sessionNav = useSessionNavActive()

  useEffect(() => {
    let raf = 0
    const update = () => {
      raf = 0
      const y = window.scrollY
      const sisa =
        document.documentElement.scrollHeight - window.innerHeight - y
      setShowUp(y > 400)
      setShowDown(y > 0 && sisa > 100)
    }
    const onScroll = () => {
      if (raf === 0) raf = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (raf !== 0) cancelAnimationFrame(raf)
    }
  }, [])

  const jump = (to: 'top' | 'bottom') => {
    const reduce = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches
    window.scrollTo({
      top: to === 'top' ? 0 : document.documentElement.scrollHeight,
      behavior: reduce ? 'auto' : 'smooth',
    })
  }

  const btnClass = (visible: boolean) =>
    cx(
      'flex h-11 w-11 items-center justify-center rounded-full border border-line bg-white text-primary-700 shadow-soft transition-all duration-200 hover:bg-primary-50 hover:text-primary-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500 motion-reduce:transition-none',
      visible
        ? 'pointer-events-auto visible translate-y-0 opacity-100'
        : 'pointer-events-none invisible translate-y-2 opacity-0',
    )

  return (
    <div
      className={cx(
        'pointer-events-none fixed right-4 bottom-20 z-40 flex flex-col gap-2 lg:bottom-6',
        sessionNav && 'max-lg:hidden',
      )}
    >
      <button
        type="button"
        aria-label="Ke atas"
        onClick={() => jump('top')}
        className={btnClass(showUp)}
      >
        <ChevronUpIcon />
      </button>
      <button
        type="button"
        aria-label="Ke bawah"
        onClick={() => jump('bottom')}
        className={btnClass(showDown)}
      >
        <ChevronDownIcon />
      </button>
    </div>
  )
}

export function Layout() {
  const { xp, streak } = useStore()
  const level = getLevel(xp)
  const rankTitle = getRankTitle(level)
  // Judul dokumen per rute (v2.31): Beranda, Belajar, Tryout,
  // Formasi, Info CPNS, SKB, Premium, dan Main punya title sendiri.
  usePageTitle()

  return (
    <div className="min-h-dvh">
      {/* Top bar */}
      <header className="sticky top-0 z-40 border-b border-line bg-paper/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-3 lg:px-8">
          <NavLink to="/" className="flex shrink-0 items-center gap-2.5">
            <LogoMark />
            <span className="leading-tight">
              <span className="block font-display text-lg font-extrabold lg:text-xl">
                Lolosin
              </span>
              <span className="hidden text-xs font-medium text-ink/60 md:block">
                Belajar CPNS, jadi menyenangkan
              </span>
            </span>
          </NavLink>

          {/* Navigasi atas (desktop, v2.6): 5 item utama (Main
              kembali ke baris header) + dropdown "Lainnya" (Formasi,
              Peringkat). Peringkat tetap ada lewat footer dan tombol
              "Lihat peringkat" di halaman Tryout. */}
          <nav
            aria-label="Navigasi utama"
            className="hidden items-center gap-1 lg:flex"
          >
            {NAV_ITEMS_MAIN.map(({ to, label, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cx(
                    'rounded-lg px-2.5 py-2 text-[15px] font-semibold transition-colors',
                    isActive
                      ? 'bg-primary-50 text-primary-700'
                      : 'text-ink/65 hover:bg-ink/5 hover:text-ink',
                  )
                }
              >
                {label}
              </NavLink>
            ))}
            <MoreMenu />
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {/* Satu pill ringkas (v2.5): XP + level + streak digabung,
                dulu dua pill terpisah. Sembunyi di layar paling kecil
                supaya header mobile hanya berisi logo, lonceng, dan
                avatar. */}
            <span
              className="hidden items-center gap-1.5 rounded-full bg-accent-100 px-3 py-2 text-sm font-bold whitespace-nowrap text-accent-800 sm:inline-flex"
              title={`XP dan level. Gelar: ${rankTitle}. Streak harian: ${streak} hari.`}
            >
              <ZapIcon width={15} height={15} />
              {xp} XP · Lv {level}
              <span aria-hidden="true" className="text-accent-800/50">
                ·
              </span>
              <FlameIcon width={15} height={15} />
              {streak} hari
            </span>
            <NotificationBell />
            <AccountMenu />
          </div>
        </div>
      </header>

      {/* Konten halaman */}
      <main className="mx-auto w-full max-w-7xl px-4 pt-5 pb-28 lg:px-8 lg:pt-8 lg:pb-6">
        <Outlet />
      </main>

      {/* Footer lengkap, tampil di semua viewport. Identitas visual
          sendiri (hijau sangat tua + garis atas amber) supaya header,
          body, dan footer terlihat jelas bedanya. */}
      <footer className="border-t-4 border-accent-500 bg-primary-900 pb-24 text-white lg:pb-8">
        {/* Grid 3 kolom seimbang (v2.5): brand | Jelajahi | Tautan
            resmi, masing-masing satu kolom grid yang sama lebarnya,
            di container max-w-7xl yang sama dengan konten halaman.
            Padding horizontal dilegakan (px-6, lg:px-10) supaya isi
            tidak mepet ujung layar. Di mobile kolom menumpuk satu
            per satu, bukan tiga kolom sempit. */}
        <div className="mx-auto w-full max-w-7xl px-6 pt-10 lg:px-10">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-3 md:gap-10">
            <div>
              <span className="flex items-center gap-2.5">
                <LogoMark />
                <span className="font-display text-lg font-extrabold">
                  Lolosin
                </span>
              </span>
              <p className="mt-3 text-sm leading-relaxed font-medium text-white/70">
                Belajar CPNS jadi menyenangkan: materi SKD, latihan per
                topik, tryout kilat, dan Tryout Akbar dalam satu aplikasi,
                ditemani maskot yang ikut tumbuh bareng streak-mu.
              </p>
              {/* Kirim saran: hanya tampil bila FEEDBACK_EMAIL sudah
                  diisi di lib/site.ts. Selama null, tombol disembunyikan
                  total, bukan placeholder mailto. */}
              {FEEDBACK_EMAIL && (
                <>
                  <a
                    href={`mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(FEEDBACK_SUBJECT)}`}
                    className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-accent-300 hover:text-accent-200"
                  >
                    Kirim saran atau laporkan soal bermasalah
                  </a>
                  <p className="mt-1 text-xs leading-relaxed font-medium text-white/50">
                    Nemu soal atau kunci jawaban yang keliru? Kirim
                    lewat email di atas, sertakan screenshot soalnya
                    ya.
                  </p>
                </>
              )}
            </div>
            <nav aria-label="Navigasi footer">
              <p className="text-xs font-extrabold tracking-[0.14em] text-accent-300 uppercase">
                Jelajahi
              </p>
              <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 sm:flex-col sm:gap-2">
                {FOOTER_LINKS.map(({ to, label }) => (
                  <li key={to}>
                    <Link
                      to={to}
                      className="text-sm font-semibold text-white/80 hover:text-accent-300"
                    >
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            {/* Tautan resmi (v2.4): situs pemerintah terkait seleksi
                CPNS, dibuka di tab baru. Disclaimer jujur di bawahnya:
                Lolosin bukan situs resmi pemerintah. */}
            <nav aria-label="Tautan resmi">
              <p className="text-xs font-extrabold tracking-[0.14em] text-accent-300 uppercase">
                Tautan resmi
              </p>
              <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 sm:flex-col sm:gap-2">
                {OFFICIAL_LINKS.map(({ label, href }) => (
                  <li key={href}>
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm font-semibold text-white/80 hover:text-accent-300"
                    >
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
              <p className="mt-3 max-w-xs text-xs leading-relaxed font-medium text-white/50">
                Lolosin bukan situs resmi pemerintah. Tautan di atas
                adalah situs resmi terkait seleksi CPNS.
              </p>
            </nav>
          </div>
          <p className="mt-10 border-t border-white/15 pt-4 text-xs leading-relaxed font-medium text-white/50">
            © 2026 Lolosin. Dibuat untuk pejuang CPNS.
          </p>
        </div>
      </footer>

      {/* Tombol jump ke atas/bawah, tampil di semua page */}
      <JumpButtons />
      {/* Bottom nav (mobile saja) + lembar Lainnya (v2.41).
          Dirender sesudah JumpButtons supaya lembar Lainnya yang
          terbuka tidak tertutup tombol jump (sama-sama z-40). */}
      <MobileBottomNav />
      {/* Host perayaan gamifikasi (naik level, lencana, milestone streak) */}
      <CelebrationHost />
      {/* Pop-up undangan battle 1v1 yang baru masuk (v2.24). Di
          Layout berarti tampil di semua halaman app, tapi tidak di
          /admin yang dirender di luar Layout. */}
      <BattleInvitePopup />
    </div>
  )
}
