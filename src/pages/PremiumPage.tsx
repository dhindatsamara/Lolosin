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

  // Klaim pending + status premium milik user (bila login).
  useEffect(() => {
    if (!user) return
    let cancelled = false
    getMyPendingClaim(user.id).then((result) => {
      if (!cancelled) setPendingClaim(result.claim)
    })
    getPremiumStatus(user.id).then((status) => {
      if (!cancelled) setPremiumStatus(status)
    })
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
            Semua fitur pendalaman kebuka semua. Bayar lewat QRIS,
            tanpa kartu kredit, premium aktif begitu admin
            verifikasi. Semudah scan, bayar, beres.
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

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-800"
        >
          {error}
        </p>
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
                <Button
                  onClick={() => handleBuy(pkg)}
                  disabled={pendingClaim !== null}
                  size={pkg.hero ? 'lg' : 'md'}
                  className="w-full"
                >
                  {pendingClaim !== null
                    ? 'Menunggu verifikasi'
                    : pkg.hero
                      ? 'Gas jadi Premium'
                      : 'Coba Bulanan dulu'}
                </Button>
              </Card>
            ))}
          </div>
          <p className="mt-4 text-xs leading-relaxed text-ink/50">
            Catatan: selama masa beta, semua fitur premium masih
            gratis untuk semua user lewat Premium Beta di Profil.
            Beta berakhir 13 Desember 2026. Paket yang kamu beli
            aktif begitu disetujui admin dan tetap berlaku setelah
            beta berakhir.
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
