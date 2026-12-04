import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  countNewByTopic,
  countTotalByMateri,
  MATERI_LIST,
  MATERI_META,
  type Materi,
} from '../lib/questions'
import {
  daftarTopikKanonik,
  topikKisiDariId,
  topikKisiSubtopik,
  type TopikKanonik,
} from '../lib/kisi'
import { TopikIcon } from '../components/TopikIcon'
import { DRILL_DEFAULT_COUNT } from '../lib/quiz'
import { reviewCountDue } from '../lib/review'
import { useStore } from '../lib/store'
import { cx } from '../lib/utils'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ProgressBar } from '../components/ui/ProgressBar'
import { GuestProgressWarning } from '../components/GuestProgressWarning'
import {
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  CrownIcon,
  TargetIcon,
} from '../components/icons'

const MATERI_BUTTON: Record<Materi, string> = {
  TWK: 'border-twk bg-twk-soft text-twk',
  TIU: 'border-tiu bg-tiu-soft text-tiu',
  TKP: 'border-tkp bg-tkp-soft text-tkp',
}

const MATERI_FEATURED: Record<Materi, string> = {
  TWK: 'border-l-4 border-l-twk',
  TIU: 'border-l-4 border-l-tiu',
  TKP: 'border-l-4 border-l-tkp',
}

const MATERI_TONE = { TWK: 'twk', TIU: 'tiu', TKP: 'tkp' } as const

/** Warna ubin ikon per subtes (sama dengan kartu topik di Belajar). */
const MATERI_CHIP: Record<Materi, string> = {
  TWK: 'bg-twk-soft text-twk',
  TIU: 'bg-tiu-soft text-tiu',
  TKP: 'bg-tkp-soft text-tkp',
}

/**
 * Halaman pemilih drill: pilih materi (TWK/TIU/TKP) lalu topik.
 * Sejak v2.65 daftar topiknya adalah DAFTAR TOPIK KANONIK yang sama
 * persis dengan halaman Belajar (nama, urutan, jumlah topik; dari
 * lib/kisi), tampil sebagai kartu seragam berisi jumlah soal,
 * yang sudah dijawab, dan yang masih baru. Satu sesi = 10 soal,
 * soal baru selalu didahulukan.
 */
export function LatihanPage() {
  const location = useLocation()
  const { seenQuestionIds, reviewQueue } = useStore()

  // Pintu masuk dari pencarian Belajar: state navigasi memilih tab
  // subtes awal dan menyorot kartu topik tujuannya. Sejak v2.65
  // state memakai id topik kisi ({ topikKisi }); state lama
  // ({ subtopik } label mentah) tetap diterima dan dipetakan ke
  // topik kisinya. Tanpa state, perilaku lama (tab TIU) berlaku.
  const stateAwal = location.state as
    | { materi?: string; subtopik?: string; topikKisi?: string }
    | null
  const materiAwal: Materi = MATERI_LIST.includes(
    stateAwal?.materi as Materi,
  )
    ? (stateAwal?.materi as Materi)
    : 'TIU'
  const sorotAwal: string | null =
    stateAwal?.materi === materiAwal
      ? stateAwal?.topikKisi &&
        topikKisiDariId(materiAwal, stateAwal.topikKisi)
        ? stateAwal.topikKisi
        : stateAwal?.subtopik
          ? (topikKisiSubtopik(materiAwal, stateAwal.subtopik)?.id ?? null)
          : null
      : null
  const [materi, setMateri] = useState<Materi>(materiAwal)
  const [sorot, setSorot] = useState<string | null>(sorotAwal)

  // Daftar topik = DAFTAR TOPIK KANONIK yang sama persis dengan
  // halaman Belajar (nama, urutan, jumlah topik; dari lib/kisi).
  const daftar = useMemo(() => daftarTopikKanonik(materi), [materi])
  const newCounts = useMemo(
    () => countNewByTopic(materi, seenQuestionIds),
    [materi, seenQuestionIds],
  )
  const jumlahUlas = useMemo(() => reviewCountDue(), [reviewQueue])

  // Gulir baris topik tersorot ke tengah layar sekali saat tampil.
  useEffect(() => {
    if (!sorot) return
    const el = document.getElementById('topik-sorot')
    if (el) {
      const t = setTimeout(
        () => el.scrollIntoView({ behavior: 'smooth', block: 'center' }),
        350,
      )
      return () => clearTimeout(t)
    }
  }, [sorot, materi])

  const totalAll = useMemo(() => countTotalByMateri(materi), [materi])
  const newAll = Object.values(newCounts).reduce((a, b) => a + b, 0)

  /** State drill satu topik kanonik: label tampil topik + daftar
   * label subtopik bank di dalamnya (dibaca LatihanJalanPage). */
  function drillState(item: TopikKanonik) {
    return {
      materi,
      subtopik: item.topik.label,
      subtopikList: item.subtopikSoal,
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <GuestProgressWarning />

      <header>
        <p className="kicker">latihan terus, biar makin jago</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold">Latihan</h1>
        <p className="mt-1 text-sm leading-relaxed text-ink/60">
          Drill {DRILL_DEFAULT_COUNT} soal per sesi, pembahasannya langsung
          keluar. Soal baru selalu didahulukan, jadi nggak gampang ketemu
          soal yang sama.
        </p>
      </header>

      {/* Ulas soal salah: selalu gampang ditemukan di atas daftar topik */}
      <Card padding="none" className="flex items-center gap-3 p-3">
        <span
          className={cx(
            'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
            jumlahUlas > 0
              ? 'bg-accent-100 text-accent-700'
              : 'bg-primary-100 text-primary-700',
          )}
        >
          {jumlahUlas > 0 ? (
            <ClockIcon width={20} height={20} />
          ) : (
            <CheckIcon width={20} height={20} />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold">Ulas soal salah</p>
          <p className="mt-0.5 text-xs leading-relaxed font-medium text-ink/60">
            {jumlahUlas > 0
              ? `${jumlahUlas} soal perlu diulas hari ini, biar makin nempel.`
              : 'Belum ada yang perlu diulas hari ini.'}
          </p>
        </div>
        <Link to="/latihan/ulas" className="shrink-0">
          <Button
            size="sm"
            variant={jumlahUlas > 0 ? 'secondary' : 'outline'}
          >
            Mulai ulas
            <ChevronRightIcon width={16} height={16} />
          </Button>
        </Link>
      </Card>

      {/* Peta Kelemahan (v2.8, Premium): akurasi per subtopik + latihan
          yang disarankan untuk bagian yang paling lemah. */}
      <Link to="/peta-kelemahan" className="block">
        <Card
          padding="none"
          className="flex items-center gap-3 border-accent-200 bg-accent-50 p-3 transition-all hover:shadow-soft-lg active:scale-[0.98]"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-400 text-ink">
            <CrownIcon width={20} height={20} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-extrabold">Peta Kelemahan</p>
            <p className="mt-0.5 text-xs leading-relaxed font-medium text-ink/60">
              Lihat bagian mana yang paling perlu diasah, plus latihan
              yang disarankan. Fitur Premium.
            </p>
          </div>
          <ChevronRightIcon
            width={18}
            height={18}
            className="shrink-0 text-ink/60"
          />
        </Card>
      </Link>

      <section aria-label="Pilih materi">
        <h2 className="mb-2 font-display text-base font-extrabold">Pilih materi</h2>
        <div className="grid grid-cols-3 gap-2">
          {MATERI_LIST.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMateri(m)
                if (m !== materiAwal) setSorot(null)
              }}
              aria-pressed={materi === m}
              className={cx(
                'rounded-2xl border px-2 py-2.5 text-center transition-all active:scale-[0.98]',
                materi === m
                  ? MATERI_BUTTON[m]
                  : 'border-line bg-white text-ink/70 shadow-soft hover:bg-paper',
              )}
            >
              <span className="block font-display font-extrabold">{m}</span>
              <span className="mt-0.5 block text-[11px] leading-tight font-semibold">
                {MATERI_META[m].nama}
              </span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs leading-relaxed font-medium text-ink/60">
          {MATERI_META[materi].deskripsi}
        </p>
      </section>

      <section aria-label="Pilih topik">
        <h2 className="mb-2 font-display text-base font-extrabold">
          Pilih topik {materi}
        </h2>

        {/* Semua topik: campuran seluruh bank subtes, termasuk label
            generik dan pendukung yang tidak masuk topik kisi. */}
        <Link
          to="/latihan/jalan"
          state={{ materi, subtopik: null }}
          className="block"
        >
          <article
            className={cx(
              'card-lift reveal-soft flex flex-col gap-2 rounded-2xl border border-line bg-white p-4 shadow-soft',
              MATERI_FEATURED[materi],
            )}
          >
            <div className="flex items-center gap-3">
              <span
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-100 text-primary-700"
                aria-hidden="true"
              >
                <TargetIcon width={22} height={22} />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="font-display text-base font-extrabold">
                  Semua topik {materi}
                </h3>
                <p className="mt-0.5 text-sm leading-relaxed text-ink/60">
                  Campuran dari seluruh topik · {totalAll} soal latihan
                </p>
              </div>
              <span className="flex shrink-0 items-center gap-1 font-display text-sm font-extrabold text-primary-700">
                Mulai
                <ChevronRightIcon width={16} height={16} aria-hidden="true" />
              </span>
            </div>
            <div className="flex items-center gap-2">
              <ProgressBar
                value={totalAll - newAll}
                max={totalAll}
                tone={MATERI_TONE[materi]}
                label={`Progres semua topik ${materi}`}
                className="flex-1"
              />
              <p className="shrink-0 text-[11px] font-medium whitespace-nowrap text-ink/60">
                {totalAll - newAll}/{totalAll} dijawab
              </p>
              {newAll > 0 && (
                <Badge tone={MATERI_TONE[materi]} className="shrink-0">
                  {newAll} baru
                </Badge>
              )}
            </div>
          </article>
        </Link>

        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-3">
          {daftar.map((item) => (
            <KanonikTopicCard
              key={item.topik.id}
              item={item}
              materi={materi}
              baru={item.subtopikSoal.reduce(
                (n, label) => n + (newCounts[label] ?? 0),
                0,
              )}
              highlighted={sorot === item.topik.id}
              state={drillState(item)}
            />
          ))}
        </div>

        {daftar.length === 0 && (
          <p className="mt-2 text-sm text-ink/60">
            Waduh, soal {materi} belum ada di bank soal.
          </p>
        )}
      </section>
    </div>
  )
}

/**
 * Kartu satu topik kanonik di daftar Latihan (v2.65): ikon topik +
 * nama + "Y soal latihan" + progres, strukturnya sama persis
 * dengan kartu topik di Belajar (nama dan urutannya pun sama,
 * dari lib/kisi) supaya ukurannya seragam. Seluruh kartu satu
 * tautan menuju sesi drill topik itu.
 */
function KanonikTopicCard({
  item,
  materi,
  baru,
  highlighted = false,
  state,
}: {
  item: TopikKanonik
  materi: Materi
  baru: number
  /** Kartu tujuan dari pencarian Belajar: diberi cincin penanda. */
  highlighted?: boolean
  state: { materi: Materi; subtopik: string; subtopikList: string[] }
}) {
  const total = item.jumlahSoal
  const dijawab = total - baru
  return (
    <Link
      to="/latihan/jalan"
      state={state}
      className="block h-full"
      id={highlighted ? 'topik-sorot' : undefined}
    >
      <article
        className={cx(
          'card-lift flex h-full flex-col rounded-2xl border border-line bg-white p-4 shadow-soft',
          highlighted && 'ring-2 ring-primary-500 ring-offset-2',
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <span
            className={cx(
              'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl',
              MATERI_CHIP[materi],
            )}
            aria-hidden="true"
          >
            <TopikIcon topikId={item.topik.id} width={24} height={24} />
          </span>
          {baru > 0 && (
            <Badge tone={MATERI_TONE[materi]} className="shrink-0">
              {baru} baru
            </Badge>
          )}
        </div>
        <h3 className="mt-3 font-display text-base leading-snug font-extrabold">
          {item.topik.label}
        </h3>
        <p className="mt-1 text-sm leading-relaxed text-ink/60">
          {total} soal latihan
        </p>
        <div className="mt-3">
          <ProgressBar
            value={dijawab}
            max={total}
            tone={MATERI_TONE[materi]}
            label={`Progres ${item.topik.label}`}
          />
          <p className="mt-1 text-[11px] font-medium whitespace-nowrap text-ink/60">
            {dijawab}/{total} dijawab
          </p>
        </div>
        <p className="mt-auto flex items-center gap-1 pt-3 font-display text-sm font-extrabold text-primary-700">
          Mulai latihan
          <ChevronRightIcon width={16} height={16} aria-hidden="true" />
        </p>
      </article>
    </Link>
  )
}
