import { Link } from 'react-router-dom'
import { Button } from './ui/Button'
import { Card } from './ui/Card'
import { CheckIcon, CrownIcon } from './icons'
import { getPackage, formatRupiah } from '../lib/pricing'
import { cx } from '../lib/utils'

/**
 * Perbandingan Gratis vs Premium RINGKAS (v2.32, amendemen 2 Dhinda
 * atas preview v2.31): tampil di Beranda tamu dan Beranda login
 * sebagai etalase penjualan, BUKAN salinan section lengkap di
 * halaman /premium (GratisPremiumSection di sana tidak berubah).
 *
 * Prinsip Dhinda: Beranda adalah etalase, jadi kontrasnya harus
 * terasa. Kartu Gratis kalem dan jujur soal batasannya (mengikuti
 * aturan final free/premium: Kilat maksimal 10x per bulan, Akbar
 * 2x seumur akun, pembahasan Akbar kebuka Senin, tanpa rencana
 * adaptif dan peta kelemahan). Semua item kartu Gratis memakai
 * ikon centang hijau yang sama (v2.33, koreksi Dhinda 2 Des 2026:
 * ikon gembok untuk item terbatas dinilai tidak konsisten, jadi
 * batasan cukup terbaca dari teks itemnya saja). Kartu
 * Premium menonjol: hijau tua Lolosin, lencana "Paling worth it",
 * harga besar dengan coret jangkar dari pricing.ts, keunggulan
 * bercentang, dan CTA jelas ke /premium.
 *
 * Catatan beta jujur (v2.37, temuan Audit Beranda 2): batasan di
 * kartu Gratis adalah aturan SETELAH beta; selama beta sampai
 * 13 Desember 2026 semua fitur Premium terbuka buat semua
 * pengguna. Catatan kecil soal itu tampil di bawah kedua kartu,
 * dengan fakta yang sama seperti catatan jujur di halaman
 * /premium, supaya Beranda tidak bercerita beda dengan /premium.
 */
const FITUR_GRATIS: { teks: string; terbatas: boolean }[] = [
  { teks: 'Materi SKD lengkap: TWK, TIU, dan TKP', terbatas: false },
  { teks: 'Latihan per topik plus ulas soal salah', terbatas: false },
  { teks: 'Tryout Kilat maksimal 10x per bulan', terbatas: true },
  { teks: 'Tryout Akbar cuma 2x seumur akun', terbatas: true },
  { teks: 'Pembahasan Akbar baru kebuka hari Senin', terbatas: true },
  { teks: 'Tanpa rencana adaptif dan peta kelemahan', terbatas: true },
]

const FITUR_PREMIUM: string[] = [
  'Tryout Kilat tanpa batas, gas sepuasnya',
  'Pembahasan Akbar langsung kebuka, tanpa nunggu Senin',
  'Ikut Tryout Akbar tiap minggu',
  'Rencana belajar adaptif plus peta kelemahan',
  'Riwayat tryout lengkap plus tren skor',
  'Bisa jadi host semua sesi Main Bareng',
]

export function GratisPremiumRingkas({
  premiumAktif,
}: {
  premiumAktif: boolean
}) {
  const skd = getPackage('skd')
  const bulanan = getPackage('monthly')

  return (
    <section aria-label="Gratis vs Premium">
      <p className="kicker">Gratis vs Premium</p>
      <h2 className="mt-2 max-w-2xl font-display text-3xl font-extrabold lg:text-4xl">
        Yang gratis cukup buat mulai, Premium buat tanpa batas
      </h2>
      <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink/70">
        Mulai aja dulu gratis. Kalau batasannya mulai kerasa, naik ke
        Premium tinggal sekali klik.
      </p>

      <div className="mt-8 grid items-stretch gap-5 lg:grid-cols-2">
        {/* Kartu Gratis: kalem, batasannya ditunjukkan apa adanya. */}
        <Card className="flex h-full flex-col p-6 lg:p-7">
          <h3 className="font-display text-xl font-extrabold">Gratis</h3>
          <p className="mt-3 flex flex-wrap items-baseline gap-x-2">
            <span className="font-display text-4xl font-extrabold">Rp0</span>
            <span className="text-sm font-semibold text-ink/60">
              selamanya, tanpa kartu kredit
            </span>
          </p>
          <ul className="mt-5 flex-1 space-y-3">
            {FITUR_GRATIS.map((fitur) => (
              <li key={fitur.teks} className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-100 text-primary-700">
                  <CheckIcon width={14} height={14} />
                </span>
                <span
                  className={cx(
                    'text-base leading-relaxed font-medium',
                    fitur.terbatas && 'text-ink/50',
                  )}
                >
                  {fitur.teks}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-5 border-t border-dashed border-line pt-4 text-sm leading-relaxed font-medium text-ink/60">
            Cukup buat mulai belajar dan ngerasain dulu serunya.
          </p>
        </Card>

        {/* Kartu Premium: menonjol, hijau tua + aksen amber. */}
        <div className="relative flex h-full flex-col rounded-3xl border-2 border-accent-400 bg-primary-800 p-6 text-white shadow-soft-lg lg:p-7">
          <span className="absolute -top-3.5 right-6 flex items-center gap-1.5 rounded-full bg-accent-400 px-3 py-1.5 text-xs font-extrabold text-accent-900 shadow-soft">
            <CrownIcon width={14} height={14} />
            {premiumAktif ? 'Premium kamu aktif' : 'Paling worth it'}
          </span>
          <h3 className="font-display text-xl font-extrabold">Premium</h3>

          {skd && (
            <div className="mt-3">
              <p className="flex flex-wrap items-baseline gap-x-2.5">
                <span className="font-display text-4xl font-extrabold lg:text-5xl">
                  {formatRupiah(skd.price)}
                </span>
                <span className="text-lg font-bold text-white/50 line-through">
                  {formatRupiah(skd.anchorPrice)}
                </span>
              </p>
              <p className="mt-1 text-sm font-semibold text-primary-200">
                Paket SKD, sekali bayar, premium selamanya
              </p>
            </div>
          )}

          {bulanan && (
            <p className="mt-3 flex flex-wrap items-baseline gap-x-2 text-base font-semibold text-primary-100">
              <span>
                atau {formatRupiah(bulanan.price)}/bulan
              </span>
              <span className="font-bold text-white/50 line-through">
                {formatRupiah(bulanan.anchorPrice)}
              </span>
            </p>
          )}

          <ul className="mt-5 flex-1 space-y-3">
            {FITUR_PREMIUM.map((fitur) => (
              <li key={fitur} className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-400 text-accent-900">
                  <CheckIcon width={14} height={14} />
                </span>
                <span className="text-base leading-relaxed font-medium">
                  {fitur}
                </span>
              </li>
            ))}
          </ul>

          <Link to="/premium" className="mt-6 block">
            <Button
              size="lg"
              className="w-full bg-accent-400 font-extrabold text-accent-900 hover:bg-accent-300"
            >
              {premiumAktif ? 'Lihat status Premium' : 'Gas Premium sekarang'}
            </Button>
          </Link>
        </div>
      </div>

      {/* Catatan beta jujur (v2.37): fakta yang sama seperti
          catatan di halaman /premium. Selama beta semua fitur
          Premium terbuka buat semua; perbandingan di atas baru
          berlaku setelah beta selesai. */}
      <p className="mt-5 rounded-xl border border-accent-200 bg-accent-50 px-4 py-3 text-sm leading-relaxed font-semibold text-ink/80">
        Kabar baik: selama beta sampai 13 Desember 2026, semua fitur
        Premium terbuka untuk semua pengguna. Perbandingan di atas
        berlaku setelah beta selesai.
      </p>
    </section>
  )
}
