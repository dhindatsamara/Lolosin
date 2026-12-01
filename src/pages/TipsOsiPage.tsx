import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, type BadgeTone } from '../components/ui/Badge'
import { Card } from '../components/ui/Card'
import { Mascot } from '../components/Mascot'
import { StickyBackButton } from '../components/belajar/StickyBackButton'
import { BookIcon, ChevronRightIcon } from '../components/icons'
import {
  TIPS_OSI_PER_SUBTES,
  type SubtesTipsOsi,
  type TipOsi,
} from '../data/tips-osi'
import { MATERI_META, type Materi } from '../lib/questions'
import { MASCOT_NAME } from '../lib/mascot'
import { cx } from '../lib/utils'

/** Warna badge dan aksen per subtes, mengikuti tone yang sudah ada. */
const SUBTES_TONE: Record<Materi, BadgeTone> = {
  TWK: 'twk',
  TIU: 'tiu',
  TKP: 'tkp',
}

/** Kelas tab saat aktif, seirama dengan tone subtesnya. */
const TAB_AKTIF: Record<Materi, string> = {
  TWK: 'border-twk bg-twk-soft text-twk',
  TIU: 'border-tiu bg-tiu-soft text-tiu',
  TKP: 'border-tkp bg-tkp-soft text-tkp',
}

/** Strip aksen atas kartu bagian: TWK merah, TIU biru, TKP ungu. */
const SUBTES_STRIP: Record<Materi, string> = {
  TWK: 'bg-red-600',
  TIU: 'bg-tiu',
  TKP: 'bg-tkp',
}

/** Kartu satu tip: Osi dengan mood yang cocok, judul, lalu isi. */
function TipCard({ tip }: { tip: TipOsi }) {
  return (
    <article className="card-lift reveal flex h-full flex-col rounded-2xl border border-line bg-white p-5 shadow-soft">
      <Mascot mood={tip.mood} size={48} />
      <h3 className="mt-3 font-display text-lg font-extrabold leading-snug">
        {tip.judul}
      </h3>
      <p className="mt-1.5 text-base leading-relaxed text-ink/70">
        {tip.isi}
      </p>
    </article>
  )
}

/**
 * Kartu tautan ke materi Trik Berhitung Cepat (bagian XII handbook
 * numerik TIU). Hanya tampil di bagian TIU, karena trik hitung cepat
 * memang jurusannya subtes itu.
 */
function TrikHitungCepatCard() {
  return (
    <Link
      to="/belajar/tiu-handbook-numerik/tiu-handbook-numerik-s14"
      className="block"
      aria-label="Buka materi Trik Berhitung Cepat di handbook numerik TIU"
    >
      <article className="card-lift reveal relative overflow-hidden rounded-2xl border border-accent-300 bg-accent-50 shadow-soft">
        <div className="flex items-center gap-4 p-5">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-accent-100 text-accent-700">
            <BookIcon width={24} height={24} />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="font-display text-lg font-extrabold leading-snug">
              Materi Trik Berhitung Cepat
            </h3>
            <p className="mt-0.5 text-base leading-relaxed text-ink/60">
              Sepuluh trik hitung cepat buat persen, pecahan, dan
              perbandingan, lengkap dengan contoh hitungan yang sudah
              diperiksa ulang. Ada di handbook numerik TIU, Bagian XII.
            </p>
          </div>
          <ChevronRightIcon
            width={20}
            height={20}
            className="shrink-0 text-accent-700"
            aria-hidden="true"
          />
        </div>
      </article>
    </Link>
  )
}

/**
 * Satu bagian subtes: kepala bagian (nama, jumlah soal, nilai
 * ambang), kartu-kartu tipsnya, tambahan khusus TIU, lalu penutup
 * dari Osi. Halaman hanya me-render bagian yang dipilih, jadi isi
 * antar subtes tidak pernah tercampur dalam satu daftar.
 */
function SubtesSection({ data }: { data: SubtesTipsOsi }) {
  const meta = MATERI_META[data.subtes]
  return (
    <section
      aria-label={`Tips ${data.subtes}: ${meta.nama}`}
      className="flex flex-col gap-4"
    >
      <Card className="reveal relative overflow-hidden">
        <span
          className={cx(
            'absolute inset-x-0 top-0 h-1',
            SUBTES_STRIP[data.subtes],
          )}
          aria-hidden="true"
        />
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="font-display text-2xl font-extrabold">
            {data.subtes}
          </span>
          <Badge tone={SUBTES_TONE[data.subtes]}>{meta.nama}</Badge>
        </div>
        <p className="mt-2 text-base leading-relaxed text-ink/60">
          {data.jumlahSoal} soal, skor maksimal {data.skorMaks}, nilai
          ambang batas {data.ambang}. Di bawah ini {data.tips.length}{' '}
          tips khusus {data.subtes} dari {MASCOT_NAME}.
        </p>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        {data.tips.map((tip) => (
          <TipCard key={tip.id} tip={tip} />
        ))}
      </div>

      {data.subtes === 'TIU' && <TrikHitungCepatCard />}

      <Card className="reveal bg-primary-50/60">
        <div className="flex items-center gap-4">
          <Mascot mood="tekad" size={56} className="shrink-0" />
          <p className="text-base leading-relaxed text-ink/70">
            <span className="font-display font-extrabold text-ink">
              Kata {MASCOT_NAME}:{' '}
            </span>
            {data.penutup}
          </p>
        </div>
      </Card>
    </section>
  )
}

/**
 * Halaman Tips & Trik Osi (v2.20): cara mengerjakan soal SKD
 * langsung dari Osi, DIPISAH per subtes (permintaan user: jangan
 * digabung). Tiga tab subtes di atas, isi yang tampil hanya bagian
 * subtes yang dipilih. Angka resmi mengikuti KepmenPANRB Nomor 674
 * Tahun 2026. Berbeda dari halaman Tips & Trik Jawab (/tips-trik)
 * yang daftarnya campuran; halaman ini pengganti cara baca per
 * subtes, bukan penghapus halaman lama.
 */
export function TipsOsiPage() {
  const [aktif, setAktif] = useState<Materi>('TWK')
  const dataAktif =
    TIPS_OSI_PER_SUBTES.find((d) => d.subtes === aktif) ??
    TIPS_OSI_PER_SUBTES[0]

  return (
    <div className="flex flex-col gap-6">
      <StickyBackButton to="/belajar" />

      <header>
        <p className="kicker">cara mengerjakan soal, langsung dari osi</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold">
          Tips &amp; Trik {MASCOT_NAME}
        </h1>
      </header>

      <Card className="reveal">
        <div className="flex items-start gap-4">
          <Mascot mood="semangat" size={72} className="shrink-0" />
          <div className="min-w-0">
            <p className="text-base leading-relaxed text-ink/70">
              Halo, aku {MASCOT_NAME}. Di halaman ini aku kumpulkan cara
              mengerjakan soal SKD per jenis tes, aku pisah jadi tiga
              bagian supaya kamu bisa fokus: TWK sendiri, TIU sendiri,
              TKP sendiri. Pilih subtesnya di bawah, lalu baca tipsnya
              satu per satu.
            </p>
            <p className="mt-2 text-base leading-relaxed text-ink/70">
              Sebagai pegangan: SKD itu 110 soal dalam 100 menit, TWK
              30 soal, TIU 35 soal, dan TKP 45 soal. Nilai ambang
              batasnya TWK 65, TIU 80, dan TKP 166, sesuai KepmenPANRB
              Nomor 674 Tahun 2026.
            </p>
          </div>
        </div>
      </Card>

      <div
        className="grid grid-cols-3 gap-2"
        role="tablist"
        aria-label="Pilih subtes tips"
      >
        {TIPS_OSI_PER_SUBTES.map((data) => (
          <button
            key={data.subtes}
            type="button"
            role="tab"
            aria-selected={aktif === data.subtes}
            onClick={() => setAktif(data.subtes)}
            className={cx(
              'flex min-h-12 flex-col items-center justify-center rounded-2xl border px-2 py-2.5 transition-all active:scale-[0.98]',
              aktif === data.subtes
                ? TAB_AKTIF[data.subtes]
                : 'border-line bg-white text-ink/70 shadow-soft hover:bg-paper',
            )}
          >
            <span className="font-display text-base font-extrabold">
              {data.subtes}
            </span>
            <span className="text-xs font-bold opacity-80">
              {data.jumlahSoal} soal, ambang {data.ambang}
            </span>
          </button>
        ))}
      </div>

      <SubtesSection key={dataAktif.subtes} data={dataAktif} />
    </div>
  )
}
