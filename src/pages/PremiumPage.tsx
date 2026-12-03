/**
 * Halaman Premium Lolosin (v2.15): /premium.
 *
 * Dua paket (harga dari src/lib/pricing.ts, satu-satunya sumber
 * harga): Paket SKD Rp69.000 sekali bayar, premium selamanya
 * (lifetime, hero), dan Bulanan Rp20.000 per 30 hari. Pembayaran MANUAL
 * tanpa gateway: user bayar nominal pas lewat QRIS, tap "Saya
 * sudah bayar", klaim tersimpan di payment_claims (migrasi 011)
 * berstatus pending, lalu admin memverifikasi di panel admin.
 *
 * Alur halaman: daftar paket -> checkout QRIS -> konfirmasi
 * pending. User yang sudah punya klaim pending melihat statusnya
 * di atas daftar paket dan tidak bisa membuat klaim baru sampai
 * klaim itu diproses. Tamu bisa melihat paket, tapi tombol Beli
 * mengarah ke halaman masuk.
 *
 * v2.31: perbandingan kartu besar Gratis vs Premium pindah ke
 * halaman ini dari beranda (GratisPremiumSection di bawah daftar
 * paket, konten dan angka sama persis); beranda kini hanya punya
 * banner Premium satu baris yang menaut ke sini.
 *
 * Catatan jujur di bawah daftar paket: selama beta, semua fitur
 * premium masih gratis untuk semua user lewat Premium Beta di
 * Profil. Paket yang dibeli aktif begitu disetujui admin dan
 * tetap berlaku setelah beta berakhir.
 *
 * v2.15.1: halaman dipercantik atas permintaan Dhinda. Osi tampil
 * di hero (mood 'semangat') dan di kartu konfirmasi (mood
 * 'senang'), copy marketing dibuat lucu dan persuasif, tombol CTA
 * playful, dan ekspektasi verifikasi ditulis jelas: maksimal
 * 1x24 jam, status bisa dipantau di Profil, dan ada tautan email
 * admin bila lewat dari itu. Harga, logika klaim, migrasi, dan
 * Edge Function TIDAK berubah. Grace premium (premium sementara
 * langsung aktif) diputuskan TIDAK dibangun (Dhinda 2026-11-20);
 * sebagai gantinya, pembayaran QRIS otomatis pakai payment gateway
 * (webhook) akan dibangun sebagai versi terpisah nanti. Copy
 * verifikasi maksimal 1x24 jam di halaman ini berlaku untuk jalur
 * bayar manual yang sudah ada.
 *
 * v2.52: jalur bayar otomatis Midtrans jadi nyata (yang dulu
 * disebut "versi terpisah nanti" di atas). Bila
 * VITE_MIDTRANS_CLIENT_KEY terisi, tiap kartu paket punya tombol
 * bayar otomatis (popup Snap: VA bank, GoPay, dan metode aktif
 * lain di akun Midtrans) di samping tombol manual QRIS yang
 * tetap ada sebagai cadangan. Premium dari jalur otomatis aktif
 * hanya lewat webhook server sesudah pembayaran diterima, jadi
 * teks sesudah popup tidak menjanjikan aktif instan: status
 * pending ditampilkan sebagai menunggu pembayaran.
 *
 * v2.53: order pending DILANJUTKAN, bukan digandakan. Panel
 * pembayaran pending kini menampilkan batas waktu order dan
 * tombol "Lanjutkan pembayaran" yang membuka token Snap order
 * yang sama (server melanjutkan order itu selama masih pending
 * dan belum kedaluwarsa). Label tombol utama kedua kartu
 * diseragamkan menjadi "Gas Premium" (permintaan Dhinda 3 Des:
 * tidak boleh "Bayar Otomatis"), dan kalimat pembuka halaman
 * tidak lagi memakai frasa "bayar otomatis". Tombol sekunder
 * "Bayar manual via QRIS" dan alur klaim manual tidak berubah.
 * TIDAK ada jalur QRIS direct: QRIS tampil sendiri di dalam
 * popup Snap begitu aktivasi Midtrans selesai.
 *
 * v2.57: panel pending juga punya tombol "Batalkan pembayaran"
 * (sekunder, teks merah) dengan konfirmasi sebaris dua langkah.
 * Server membatalkan order itu di Midtrans dan menandainya
 * 'cancel'; sesudah batal, panel hilang, muncul pesan singkat,
 * dan user bebas membuat order baru. Bila order ternyata sudah
 * lunas, yang tampil panel sukses seperti jalur resume.
 */
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuthUser } from '../lib/auth'
import { getPremiumStatus, type PremiumStatus } from '../lib/premium'
import {
  createPaymentClaim,
  getMyPendingClaim,
  type PaymentClaim,
} from '../lib/payments'
import {
  cancelMidtransTransaction,
  createMidtransTransaction,
  getMyLatestMidtransPayment,
  getMyPendingMidtransPayment,
  isMidtransConfigured,
  payWithSnap,
  resumeMidtransTransaction,
  type MidtransPayment,
  type SnapOutcome,
} from '../lib/midtrans'
import {
  formatRupiah,
  getPackage,
  PACKAGES,
  PREMIUM_BENEFITS,
  QRIS_IMAGE_PATH,
  type Package,
} from '../lib/pricing'
import { formatTanggalIndonesia } from '../lib/redeem'
import { MASCOT_NAME } from '../lib/mascot'
import { FEEDBACK_EMAIL } from '../lib/site'
import { cx } from '../lib/utils'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Badge } from '../components/ui/Badge'
import { Mascot } from '../components/Mascot'
import { CheckIcon, CrownIcon, SparklesIcon } from '../components/icons'
import { StickyBackButton } from '../components/belajar/StickyBackButton'

type Step = 'packages' | 'checkout' | 'done'

/**
 * Benefit akun Gratis (v2.23): inti belajar gratis selamanya,
 * mengikuti DRAF-BATASAN-FREE-PREMIUM.md. Batasan kuota di sini
 * berlaku setelah beta selesai; selama beta semua fitur terbuka.
 */
const FREE_BENEFITS = [
  'Semua materi belajar TWK, TIU, dan TKP',
  'Latihan per topik tanpa batas',
  'Tryout Kilat 10x per bulan, pembahasan per soal gratis',
  'Tryout Akbar 2x seumur akun, skor pribadi langsung terlihat',
  'Pembahasan Akbar kebuka Senin jam 00:00 WIB setelah acara',
  'Rencana belajar dasar dan prediksi kelulusan',
  'Battle 1v1, game solo, dan ikut sesi orang lain',
  'Baca diskusi per soal dan cari formasi',
] as const

/**
 * Ekstra akun Premium (v2.23): semua benefit Gratis plus daftar ini.
 * Mengikuti DRAF-BATASAN-FREE-PREMIUM.md dan PREMIUM_BENEFITS di
 * lib/pricing.ts, ditambah keputusan setelah dokumen itu ditulis:
 * menulis di diskusi khusus Premium dan Simulasi CAT jadi fitur
 * Premium setelah beta (selama beta khusus admin).
 */
const PREMIUM_EXTRAS = [
  'Tryout Kilat tanpa batas',
  'Ikut Tryout Akbar tiap Minggu',
  'Pembahasan Akbar langsung kebuka, nggak usah nunggu Senin',
  'Skor realtime Akbar selama acara berlangsung',
  'Jadi host semua sesi: Quizizz, turnamen, dan room khusus',
  'Rencana belajar adaptif dan peta kelemahan',
  'Riwayat tryout lengkap plus tren skor',
  'Tulis komentar dan balasan di diskusi',
  'Simulasi CAT, hadir setelah beta',
] as const

/**
 * Daftar benefit dengan ikon centang SVG kecil sewarna aksen kartu
 * (revisi visual v2.23): nada 'green' untuk kartu terang (centang
 * hijau, teks ink), nada 'amber' untuk kartu Premium hijau penuh
 * (centang amber, teks krem) supaya tetap gampang dipindai.
 */
function BenefitList({
  items,
  tone = 'green',
}: {
  items: readonly string[]
  tone?: 'green' | 'amber'
}) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((item) => (
        <li
          key={item}
          className={cx(
            'flex items-start gap-2.5 text-base leading-relaxed font-medium',
            tone === 'amber' ? 'text-primary-50' : 'text-ink/80',
          )}
        >
          <CheckIcon
            width={20}
            height={20}
            className={cx(
              'mt-0.5 shrink-0',
              tone === 'amber' ? 'text-accent-400' : 'text-primary-600',
            )}
          />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  )
}

/**
 * Bagian "Gratis vs Premium" (v2.23, DIPINDAH ke halaman Premium di
 * v2.31): perbandingan dua kartu yang mudah dipindai, sesuai prinsip
 * dokumen acuan (tidak ada paywall tersembunyi). Harga dibaca dari
 * PACKAGES di lib/pricing.ts supaya tidak pernah basi. Selama beta,
 * catatan jujur di atas kartu menjelaskan semua fitur Premium masih
 * terbuka untuk semua pengguna. User yang status premiumnya aktif
 * (dari profil) melihat penanda "Kamu Premium" di kartu Premium.
 * Isi, angka, dan testid kedua kartu sama persis seperti saat bagian
 * ini tinggal di beranda; yang berubah hanya rumahnya dan tombol
 * "Lihat paket Premium" di bawahnya dibuang karena halaman ini
 * sendiri adalah halaman paketnya. Status premium diterima sebagai
 * prop dari PremiumPage (halaman ini sudah memuatnya).
 *
 * Revisi visual (1 Des 2026, kritik Dhinda atas versi pertama):
 * kartu Premium jadi pusat perhatian dengan latar hijau penuh
 * #0E5C43, lencana "Paling lengkap", dan DUA pilihan harga yang
 * sama-sama besar (SKD sekali bayar dan Rp20.000/bulan; di versi
 * pertama harga bulanan tenggelam jadi satu baris kecil). Isi
 * benefit kedua kartu tidak berubah sama sekali.
 */
function GratisPremiumSection({
  premiumAktif,
}: {
  premiumAktif: boolean
}) {
  const paketSkd = PACKAGES.find((p) => p.id === 'skd')
  const paketBulanan = PACKAGES.find((p) => p.id === 'monthly')

  return (
    <section aria-label="Gratis vs Premium" className="mt-10">
      <p className="kicker">Batasan akun</p>
      <h2 className="mt-1 font-display text-2xl font-extrabold">
        Gratis atau Premium?
      </h2>
      <p className="mt-1.5 max-w-2xl text-base leading-relaxed font-medium text-ink/70">
        Bedanya jelas: Gratis cukup buat belajar sampai tuntas.
        Premium bikin latihan tanpa batas, plus fitur pendalaman
        buat yang mau gas lebih jauh.
      </p>

      <p className="mt-4 rounded-xl border border-accent-200 bg-accent-50 px-4 py-3 text-base leading-relaxed font-semibold text-ink/80">
        Kabar baik: selama beta sampai 13 Desember 2026, semua fitur
        Premium terbuka untuk semua pengguna. Perbandingan di bawah
        ini berlaku setelah beta selesai.
      </p>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card data-testid="kartu-gratis" className="flex flex-col p-5 lg:p-6">
          <h3 className="font-display text-lg font-extrabold">Gratis</h3>
          <p className="mt-2">
            <span className="font-display text-3xl font-extrabold">
              Rp0
            </span>{' '}
            <span className="text-base font-medium text-ink/60">
              selamanya, tanpa kartu
            </span>
          </p>
          <div className="mt-4">
            <BenefitList items={FREE_BENEFITS} />
          </div>
        </Card>

        <Card
          data-testid="kartu-premium"
          className="relative flex flex-col border-2 border-primary-700 bg-primary-600 p-5 pt-6 text-white shadow-soft-lg lg:p-7 lg:pt-7"
        >
          <span className="absolute -top-3.5 left-5 inline-flex items-center gap-1.5 rounded-full bg-accent-400 px-3.5 py-1.5 text-xs font-extrabold tracking-[0.08em] text-accent-900 uppercase shadow-soft lg:left-6">
            <SparklesIcon width={14} height={14} />
            Paling lengkap
          </span>
          {/* Arahan Dhinda 1 Des 2026: Osi menempel absolut di pojok
              kanan atas kartu (sedikit tumpang tindih tepi, seperti
              lencana) supaya tidak memakan ruang vertikal alur konten;
              judul + blok harga jadi naik dan kartu terasa padat. */}
          <span className="absolute -top-6 right-5 flex h-16 w-16 items-center justify-center rounded-full bg-[#FAF7F2] shadow-soft sm:h-[72px] sm:w-[72px]">
            <Mascot
              mood="senang"
              size={44}
              className="h-auto w-10 shrink-0 sm:w-12"
            />
          </span>
          <div className="flex min-w-0 flex-wrap items-center gap-2 pr-16 sm:pr-20">
            <CrownIcon
              width={22}
              height={22}
              className="shrink-0 text-accent-400"
            />
            <h3 className="font-display text-lg font-extrabold">
              Premium
            </h3>
            {premiumAktif && <Badge tone="green">Kamu Premium</Badge>}
          </div>
          {paketSkd && (
            <div className="mt-4">
              <p className="text-base font-semibold text-primary-200 line-through">
                {formatRupiah(paketSkd.anchorPrice)}
              </p>
              <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <span className="font-display text-4xl font-extrabold">
                  {formatRupiah(paketSkd.price)}
                </span>
                <span className="text-base font-semibold text-primary-100">
                  sekali bayar, premium selamanya
                </span>
              </p>
            </div>
          )}
          {paketSkd && paketBulanan && (
            <div className="mt-5 flex items-center gap-3" aria-hidden="true">
              <span className="h-px flex-1 bg-white/25" />
              <span className="text-sm font-extrabold tracking-[0.14em] text-primary-100 uppercase">
                atau
              </span>
              <span className="h-px flex-1 bg-white/25" />
            </div>
          )}
          {paketBulanan && (
            <div className="mt-4">
              <p className="text-base font-semibold text-primary-200 line-through">
                {formatRupiah(paketBulanan.anchorPrice)}
              </p>
              <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="font-display text-3xl font-extrabold">
                  {formatRupiah(paketBulanan.price)}
                </span>
                <span className="text-base font-semibold text-primary-100">
                  /bulan, berhenti kapan saja
                </span>
              </p>
            </div>
          )}
          <p className="mt-5 text-base leading-relaxed font-medium text-primary-100">
            Semua benefit Gratis, plus:
          </p>
          <div className="mt-2">
            <BenefitList items={PREMIUM_EXTRAS} tone="amber" />
          </div>
        </Card>
      </div>

    </section>
  )
}

/** Hasil popup Snap yang baru selesai, untuk panel status (v2.52). */
interface AutoOutcomeState {
  outcome: SnapOutcome
  pkg: Package
}

export function PremiumPage() {
  const { user, loading: authLoading } = useAuthUser()
  const navigate = useNavigate()
  const [step, setStep] = useState<Step>('packages')
  const [selected, setSelected] = useState<Package | null>(null)
  const [pendingClaim, setPendingClaim] = useState<PaymentClaim | null>(null)
  const [premiumStatus, setPremiumStatus] = useState<PremiumStatus | null>(
    null,
  )
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const [doneClaim, setDoneClaim] = useState<PaymentClaim | null>(null)
  /* Bayar otomatis Midtrans (v2.52). autoAvailable statis per
     build: true hanya bila VITE_MIDTRANS_CLIENT_KEY terisi. */
  const autoAvailable = isMidtransConfigured()
  const [payingId, setPayingId] = useState<Package['id'] | null>(null)
  const [autoOutcome, setAutoOutcome] = useState<AutoOutcomeState | null>(
    null,
  )
  const [pendingGateway, setPendingGateway] =
    useState<MidtransPayment | null>(null)
  const [checkingStatus, setCheckingStatus] = useState(false)
  /* Melanjutkan order pending yang sama (v2.53). */
  const [resuming, setResuming] = useState(false)
  /* Membatalkan order pending (v2.57): konfirmasi sebaris dua
     langkah, lalu pesan singkat sesudah batal. */
  const [cancelling, setCancelling] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [cancelNotice, setCancelNotice] = useState('')

  // Klaim pending + pembayaran otomatis pending + status premium
  // milik user (bila login).
  useEffect(() => {
    if (!user) return
    let cancelled = false
    getMyPendingClaim(user.id).then((result) => {
      if (!cancelled) setPendingClaim(result.claim)
    })
    getPremiumStatus(user.id).then((status) => {
      if (!cancelled) setPremiumStatus(status)
    })
    if (autoAvailable) {
      getMyPendingMidtransPayment(user.id).then((payment) => {
        if (!cancelled) setPendingGateway(payment)
      })
    }
    return () => {
      cancelled = true
    }
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  function handleBuy(pkg: Package) {
    if (!user) {
      navigate('/auth')
      return
    }
    setSelected(pkg)
    setError('')
    setStep('checkout')
  }

  /** Segarkan status premium + pembayaran otomatis terakhir. */
  async function refreshPremium() {
    if (!user) return
    setCheckingStatus(true)
    const [status, latest] = await Promise.all([
      getPremiumStatus(user.id),
      autoAvailable
        ? getMyLatestMidtransPayment(user.id)
        : Promise.resolve(null),
    ])
    setPremiumStatus(status)
    if (latest) {
      setPendingGateway(latest.status === 'pending' ? latest : null)
    }
    setCheckingStatus(false)
  }

  /**
   * Alur bayar otomatis (v2.52): minta server membuat transaksi
   * Snap, buka popup Snap, lalu tampilkan panel status yang
   * jujur. Premium hanya aktif lewat webhook server, jadi
   * sesudah popup kami menyegarkan status dan membiarkan user
   * mengecek lagi, bukan mengklaim premium sudah aktif.
   */
  async function handleAutoBuy(pkg: Package) {
    if (!user) {
      navigate('/auth')
      return
    }
    if (payingId) return
    setPayingId(pkg.id)
    setError('')
    setAutoOutcome(null)
    setCancelNotice('')
    const created = await createMidtransTransaction(pkg.id)
    if (created.ok && created.alreadyPaid) {
      // Order pending untuk paket ini ternyata sudah lunas di
      // Midtrans (v2.53): tidak ada popup, premium diaktifkan
      // webhook. Tampilkan panel sukses dan segarkan status.
      setPayingId(null)
      setAutoOutcome({ outcome: 'success', pkg })
      void refreshPremium()
      return
    }
    if (!created.ok || !created.token) {
      setPayingId(null)
      setError(
        created.message ?? 'Transaksi gagal dibuat, coba lagi ya.',
      )
      return
    }
    let outcome: SnapOutcome
    try {
      outcome = await payWithSnap(created.token)
    } catch (err) {
      setPayingId(null)
      setError(
        err instanceof Error
          ? err.message
          : 'Snap gagal dimuat, coba lagi ya.',
      )
      return
    }
    setPayingId(null)
    setAutoOutcome({ outcome, pkg })
    // Segarkan status sekarang, dan sekali lagi beberapa detik
    // kemudian untuk menangkap webhook yang baru sampai.
    void refreshPremium()
    if (outcome === 'success' || outcome === 'pending') {
      window.setTimeout(() => void refreshPremium(), 5000)
    }
  }

  /**
   * Lanjutkan pembayaran pending (v2.53): minta server token
   * order pending yang SAMA (bukan order baru), lalu buka popup
   * Snap-nya lagi. Nomor VA dan batas waktu order tidak berubah.
   * Bila server melaporkan order itu sudah lunas, tampilkan
   * panel sukses; bila order ternyata sudah mati, server membuat
   * order baru dan token barunya yang dibuka.
   */
  async function handleResume() {
    if (!user || !pendingGateway || resuming || payingId) return
    const pkg = getPackage(pendingGateway.package)
    if (!pkg) return
    setResuming(true)
    setError('')
    setConfirmCancel(false)
    const resumed = await resumeMidtransTransaction(pkg.id)
    if (resumed.ok && resumed.alreadyPaid) {
      setResuming(false)
      setAutoOutcome({ outcome: 'success', pkg })
      void refreshPremium()
      return
    }
    if (!resumed.ok || !resumed.token) {
      setResuming(false)
      setError(
        resumed.message ?? 'Pembayaran gagal dilanjutkan, coba lagi ya.',
      )
      return
    }
    let outcome: SnapOutcome
    try {
      outcome = await payWithSnap(resumed.token)
    } catch (err) {
      setResuming(false)
      setError(
        err instanceof Error
          ? err.message
          : 'Snap gagal dimuat, coba lagi ya.',
      )
      return
    }
    setResuming(false)
    setAutoOutcome({ outcome, pkg })
    void refreshPremium()
    if (outcome === 'success' || outcome === 'pending') {
      window.setTimeout(() => void refreshPremium(), 5000)
    }
  }

  /**
   * Batalkan pembayaran pending (v2.57): server membatalkan
   * order yang sama di Midtrans dan menandainya batal. Sesudah
   * batal, panel pending hilang dan user bisa langsung membuat
   * order baru. Bila server melaporkan order itu ternyata sudah
   * lunas, tampilkan panel sukses seperti jalur resume.
   */
  async function handleCancel() {
    if (!user || !pendingGateway || cancelling || resuming || payingId) {
      return
    }
    const pkg = getPackage(pendingGateway.package)
    if (!pkg) return
    setCancelling(true)
    setError('')
    const result = await cancelMidtransTransaction(pkg.id)
    setCancelling(false)
    setConfirmCancel(false)
    if (result.ok && result.alreadyPaid) {
      setAutoOutcome({ outcome: 'success', pkg })
      void refreshPremium()
      return
    }
    if (!result.ok || !result.cancelled) {
      setError(result.message ?? 'Pembatalan gagal, coba lagi ya.')
      return
    }
    setPendingGateway(null)
    setCancelNotice(
      `Pembayaran ${pkg.label} ${formatRupiah(pendingGateway.amount)} sudah dibatalkan. Kamu bisa membuat pembayaran baru kapan saja.`,
    )
    void refreshPremium()
  }

  async function handlePaid() {
    if (!selected || !user || creating) return
    setCreating(true)
    setError('')
    const result = await createPaymentClaim(user.id, selected.id, selected.price)
    setCreating(false)
    if (!result.ok || !result.claim) {
      setError(result.message ?? 'Klaim gagal dibuat, coba lagi ya.')
      return
    }
    setDoneClaim(result.claim)
    setPendingClaim(result.claim)
    setStep('done')
  }

  const pendingPackage = pendingClaim
    ? getPackage(pendingClaim.package)
    : undefined

  return (
    <div className="mx-auto w-full max-w-5xl">
      <StickyBackButton to="/" />
      <header className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
        <Mascot
          mood="semangat"
          size={120}
          className="float-soft h-auto w-24 shrink-0 sm:w-28"
        />
        <div>
          <p className="kicker">premium lolosin</p>
          <h1 className="mt-1 font-display text-3xl font-extrabold">
            Gas jadi Premium, NIP makin dekat
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink/70">
            {autoAvailable
              ? 'Semua fitur pendalaman kebuka semua. Bayar lewat transfer bank atau e-wallet, premium aktif sendiri begitu pembayaranmu diterima, atau bayar manual lewat QRIS bila kamu lebih suka.'
              : 'Semua fitur pendalaman kebuka semua. Bayar lewat QRIS, tanpa kartu kredit, premium aktif begitu admin verifikasi. Semudah scan, bayar, beres.'}
          </p>
          <p className="mt-3 w-fit rounded-2xl rounded-bl-sm bg-primary-50 px-4 py-2 text-sm font-semibold text-primary-800">
            {MASCOT_NAME}: "Aku temenin belajarmu sampai lolos!"
          </p>
        </div>
      </header>

      {premiumStatus?.premium && premiumStatus.premiumUntil && (
        <p className="mt-4 rounded-xl bg-primary-50 px-4 py-3 text-sm font-semibold text-primary-800">
          Premium kamu sudah aktif sampai{' '}
          {formatTanggalIndonesia(premiumStatus.premiumUntil)}. Beli
          paket lagi akan memperpanjang masa premiummu.
        </p>
      )}

      {pendingClaim && pendingPackage && step !== 'done' && (
        <div className="mt-4 rounded-xl border border-accent-200 bg-accent-50 px-4 py-3">
          <p className="text-sm font-bold">
            Tenang, klaimmu sudah masuk. Pembayaran{' '}
            {pendingPackage.label} {formatRupiah(pendingClaim.amount)}{' '}
            sedang diverifikasi.
          </p>
          <p className="mt-1 text-sm leading-relaxed text-ink/70">
            Admin sedang memeriksa nominal dan waktu bayarmu. Premium
            aktif begitu disetujui, maksimal 1x24 jam. Kamu bisa
            melihat statusnya di Profil.
          </p>
        </div>
      )}

      {pendingGateway && !autoOutcome && step === 'packages' && (
        <div className="mt-4 rounded-xl border border-accent-200 bg-accent-50 px-4 py-3">
          <p className="text-sm font-bold">
            Kamu punya pembayaran otomatis yang belum selesai:{' '}
            {getPackage(pendingGateway.package)?.label ??
              pendingGateway.package}{' '}
            {formatRupiah(pendingGateway.amount)}.
          </p>
          <p className="mt-1 text-sm leading-relaxed text-ink/70">
            Selesaikan pembayaranmu lewat metode yang tadi kamu
            pilih sebelum batas waktunya. Begitu pembayaran
            diterima, premium aktif otomatis, tanpa perlu
            konfirmasi manual. Order: {pendingGateway.order_id}.
          </p>
          {pendingGateway.expires_at && (
            <p className="mt-1 text-sm font-semibold text-ink/80">
              Batas waktunya:{' '}
              {formatTanggalIndonesia(pendingGateway.expires_at)}{' '}
              pukul{' '}
              {new Date(pendingGateway.expires_at).toLocaleTimeString(
                'id-ID',
                { hour: '2-digit', minute: '2-digit' },
              )}
              .
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              onClick={() => void handleResume()}
              disabled={resuming || cancelling || payingId !== null}
              data-testid="tombol-lanjutkan-bayar"
            >
              {resuming
                ? 'Membuka pembayaran...'
                : 'Lanjutkan pembayaran'}
            </Button>
            {confirmCancel ? (
              <>
                <span className="text-sm font-semibold text-ink/80">
                  Yakin batalkan?
                </span>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => void handleCancel()}
                  disabled={cancelling}
                  data-testid="tombol-ya-batalkan"
                >
                  {cancelling ? 'Membatalkan...' : 'Ya, batalkan'}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setConfirmCancel(false)}
                  disabled={cancelling}
                  data-testid="tombol-urungkan-batal"
                >
                  Urungkan
                </Button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmCancel(true)}
                disabled={resuming || cancelling || payingId !== null}
                data-testid="tombol-batalkan-bayar"
                className="rounded-xl px-4 py-2.5 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:pointer-events-none disabled:opacity-50"
              >
                Batalkan pembayaran
              </button>
            )}
          </div>
        </div>
      )}

      {cancelNotice && step === 'packages' && (
        <p
          className="mt-4 rounded-xl bg-primary-50 px-4 py-3 text-sm font-semibold text-primary-800"
          data-testid="pesan-batal-bayar"
        >
          {cancelNotice}
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-800"
        >
          {error}
        </p>
      )}

      {autoOutcome && step === 'packages' && (
        <Card className="mt-5" data-testid="panel-hasil-otomatis">
          <h2 className="font-display text-xl font-extrabold">
            {autoOutcome.outcome === 'success'
              ? 'Pembayaranmu diterima'
              : autoOutcome.outcome === 'pending'
                ? 'Tinggal selesaikan pembayaranmu'
                : autoOutcome.outcome === 'error'
                  ? 'Pembayaran belum berhasil'
                  : 'Popup pembayaran ditutup'}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink/70">
            {autoOutcome.outcome === 'success' &&
              'Terima kasih sudah upgrade! Server kami mengaktifkan premium kamu begitu notifikasi pembayaran sampai, biasanya cuma beberapa detik, kadang bisa sampai beberapa menit. Status premium di halaman ini ikut diperbarui.'}
            {autoOutcome.outcome === 'pending' &&
              `Kamu sudah memilih cara bayar untuk ${autoOutcome.pkg.label}. Selesaikan pembayaranmu sebelum batas waktunya ya. Begitu pembayaran diterima, premium aktif otomatis, tanpa perlu konfirmasi manual dan tanpa perlu menekan tombol apa pun lagi.`}
            {autoOutcome.outcome === 'error' &&
              'Gateway menolak atau pembayaran gagal diproses. Tenang, percobaan ini tidak mengaktifkan premium apa pun. Kamu bisa mencoba lagi, atau memakai jalur QRIS manual di bawah.'}
            {autoOutcome.outcome === 'closed' &&
              'Kalau kamu ternyata sudah menyelesaikan pembayaran, premium aktif otomatis begitu notifikasinya sampai ke server. Kalau belum, tekan tombol bayar lagi kapan saja.'}
          </p>
          <p className="mt-3 text-sm font-semibold">
            {autoOutcome.pkg.label} · {formatRupiah(autoOutcome.pkg.price)}
          </p>
          {premiumStatus?.premium ? (
            <p className="mt-3 rounded-xl bg-primary-50 px-4 py-3 text-sm font-semibold text-primary-800">
              Premium kamu sudah aktif
              {premiumStatus.premiumUntil
                ? ` sampai ${formatTanggalIndonesia(premiumStatus.premiumUntil)}`
                : ''}
              . Selamat belajar!
            </p>
          ) : (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                onClick={() => void refreshPremium()}
                disabled={checkingStatus}
              >
                {checkingStatus ? 'Mengecek...' : 'Cek status premium'}
              </Button>
              <Button
                variant="outline"
                onClick={() => setAutoOutcome(null)}
              >
                Tutup panel ini
              </Button>
            </div>
          )}
        </Card>
      )}

      {step === 'done' && doneClaim ? (
        <Card className="mt-5">
          <div className="flex items-start gap-3">
            <Mascot
              mood="senang"
              size={72}
              className="h-auto w-16 shrink-0"
            />
            <div>
              <h2 className="font-display text-xl font-extrabold">
                Pembayaranmu sedang diverifikasi
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-ink/70">
                Tenang, klaimmu sudah masuk dan aman. Terima kasih
                sudah upgrade! Admin akan memeriksa nominal dan waktu
                bayarmu, lalu premium aktif begitu disetujui,
                maksimal 1x24 jam.
              </p>
            </div>
          </div>
          <p className="mt-3 text-sm font-semibold">
            {getPackage(doneClaim.package)?.label ?? doneClaim.package} ·{' '}
            {formatRupiah(doneClaim.amount)}
          </p>
          {FEEDBACK_EMAIL && (
            <p className="mt-3 text-sm leading-relaxed text-ink/70">
              Sudah lewat 1x24 jam tapi premium belum aktif?{' '}
              <a
                href={`mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent('Pembayaran Premium Lolosin')}`}
                className="font-semibold text-primary-700 underline"
              >
                Hubungi admin lewat email
              </a>
              .
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to="/profil">
              <Button>Lihat status di Profil</Button>
            </Link>
            <Link to="/">
              <Button variant="outline">Kembali ke beranda</Button>
            </Link>
          </div>
        </Card>
      ) : step === 'checkout' && selected ? (
        <Card className="mt-5">
          <h2 className="font-display text-xl font-extrabold">
            Bayar {selected.label}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink/70">
            Scan kode QRIS di bawah dengan aplikasi apa pun (GoPay,
            OVO, DANA, atau m-banking), lalu bayar dengan nominal yang
            persis sama.
          </p>
          <div className="mt-4 flex flex-col items-center gap-3">
            <img
              src={QRIS_IMAGE_PATH}
              alt="Kode QRIS Lolosin untuk pembayaran premium"
              className="w-64 max-w-full rounded-2xl border border-line shadow-soft"
            />
            <p className="text-center">
              <span className="block text-xs font-medium text-ink/60">
                Nominal yang harus dibayar
              </span>
              <span className="block font-display text-3xl font-extrabold">
                {formatRupiah(selected.price)}
              </span>
            </p>
          </div>
          <ol className="mt-4 list-decimal space-y-1 pl-5 text-sm leading-relaxed text-ink/70">
            <li>Bayar {formatRupiah(selected.price)} lewat QRIS di atas.</li>
            <li>
              Setelah bayar, tap tombol di bawah supaya admin bisa
              memverifikasi pembayaranmu.
            </li>
            <li>
              Premium aktif begitu admin menyetujui, maksimal 1x24
              jam.
            </li>
          </ol>
          <p className="mt-3 text-sm leading-relaxed text-ink/70">
            Pembayaran diverifikasi manual oleh admin, jadi mohon
            tunggu sebentar ya. Status klaimmu bisa dipantau di
            Profil.{' '}
            {FEEDBACK_EMAIL && (
              <>
                Kalau sudah lewat 1x24 jam dan premium belum aktif,{' '}
                <a
                  href={`mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent('Pembayaran Premium Lolosin')}`}
                  className="font-semibold text-primary-700 underline"
                >
                  hubungi admin lewat email
                </a>
                .
              </>
            )}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => void handlePaid()} disabled={creating}>
              {creating ? 'Menyimpan...' : 'Saya sudah bayar'}
            </Button>
            <Button
              variant="outline"
              onClick={() => setStep('packages')}
              disabled={creating}
            >
              Kembali ke paket
            </Button>
          </div>
        </Card>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
            {PACKAGES.map((pkg) => (
              <Card
                key={pkg.id}
                padding="lg"
                className={cx(
                  'flex flex-col gap-3',
                  pkg.hero && 'border-2 border-primary-600 bg-primary-50/50',
                )}
              >
                {pkg.hero && (
                  <span className="w-fit rounded-full bg-primary-600 px-3 py-1 text-xs font-bold text-white">
                    Paket utama
                  </span>
                )}
                <div>
                  <h2 className="font-display text-xl font-extrabold">
                    {pkg.label}
                  </h2>
                  <p className="mt-0.5 text-sm text-ink/60">
                    {pkg.durationLabel}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-primary-800">
                    {pkg.tagline}
                  </p>
                </div>
                <p>
                  <span className="text-sm text-ink/50 line-through">
                    {formatRupiah(pkg.anchorPrice)}
                  </span>{' '}
                  <span className="font-display text-3xl font-extrabold">
                    {formatRupiah(pkg.price)}
                  </span>
                  {pkg.id === 'monthly' && (
                    <span className="text-sm font-medium text-ink/60">
                      {' '}
                      /bulan
                    </span>
                  )}
                </p>
                <ul className="flex flex-1 flex-col gap-1.5 text-sm leading-relaxed text-ink/80">
                  {PREMIUM_BENEFITS.map((benefit) => (
                    <li key={benefit} className="flex gap-2">
                      <span
                        aria-hidden="true"
                        className="mt-0.5 shrink-0 text-primary-700"
                      >
                        <CheckIcon width={16} height={16} />
                      </span>
                      <span>{benefit}</span>
                    </li>
                  ))}
                </ul>
                {autoAvailable ? (
                  <div className="flex flex-col gap-2">
                    <Button
                      onClick={() => void handleAutoBuy(pkg)}
                      disabled={
                        pendingClaim !== null || payingId !== null
                      }
                      size={pkg.hero ? 'lg' : 'md'}
                      className="w-full"
                      data-testid={`tombol-otomatis-${pkg.id}`}
                    >
                      {pendingClaim !== null
                        ? 'Menunggu verifikasi'
                        : payingId === pkg.id
                          ? 'Menyiapkan pembayaran...'
                          : 'Gas Premium'}
                    </Button>
                    <Button
                      onClick={() => handleBuy(pkg)}
                      disabled={
                        pendingClaim !== null || payingId !== null
                      }
                      variant="outline"
                      className="w-full"
                    >
                      Bayar manual via QRIS
                    </Button>
                  </div>
                ) : (
                  <Button
                    onClick={() => handleBuy(pkg)}
                    disabled={pendingClaim !== null}
                    size={pkg.hero ? 'lg' : 'md'}
                    className="w-full"
                  >
                    {pendingClaim !== null
                      ? 'Menunggu verifikasi'
                      : 'Gas Premium'}
                  </Button>
                )}
              </Card>
            ))}
          </div>
          <p className="mt-4 text-xs leading-relaxed text-ink/50">
            Catatan: selama masa beta, semua fitur premium masih
            gratis untuk semua user lewat Premium Beta di Profil.
            Beta berakhir 13 Desember 2026. Paket yang kamu beli
            aktif begitu disetujui admin dan tetap berlaku setelah
            beta berakhir.
            {autoAvailable &&
              ' Pembayaran lewat transfer VA bank dan GoPay; premium aktif sendiri begitu pembayaran diterima, tanpa menunggu verifikasi admin.'}
          </p>

          {/* Perbandingan Gratis vs Premium (pindahan dari beranda,
              v2.31): konten dan angka persis seperti versi beranda. */}
          <GratisPremiumSection
            premiumAktif={premiumStatus?.premium ?? false}
          />
        </>
      )}

      {authLoading && (
        <p className="mt-4 text-sm text-ink/60">Memuat...</p>
      )}
    </div>
  )
}
