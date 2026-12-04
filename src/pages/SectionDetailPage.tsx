import { useEffect, useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { ProgressBar } from '../components/ui/ProgressBar'
import { MarkdownLite } from '../components/belajar/MarkdownLite'
import { PangkatTable } from '../components/belajar/PangkatTable'
import { PoinIntiCard } from '../components/belajar/PoinIntiCard'
import { StickyBackButton } from '../components/belajar/StickyBackButton'
import { CheckIcon, ChevronRightIcon } from '../components/icons'
import {
  cleanJudul,
  docReadProgress,
  getDocument,
  getGroupForDocument,
  getGroupSectionNav,
  getSection,
  getSectionNav,
  getTabelForSection,
  groupDisplayEntries,
  groupReadProgress,
  resolveMateriView,
  stripTabelContoh,
  type SectionEntry,
} from '../lib/materi'
import {
  topikKisiDariId,
  topikKisiSubtopik,
  urutanBacaTopik,
  type KisiTopik,
} from '../lib/kisi'
import { useStore, XP_SECTION_READ } from '../lib/store'
import { Mascot } from '../components/Mascot'
import { MASCOT_NAME } from '../lib/mascot'
import { getTipsUntukBagian } from '../data/tips-osi'
import { resolveGambarSrc } from '../lib/materiGambar'
import { completeSectionRead } from '../lib/gamification'
import { cx } from '../lib/utils'

const MATERI_TONE = { TWK: 'twk', TIU: 'tiu', TKP: 'tkp' } as const

export function SectionDetailPage() {
  const { materiId, sectionId } = useParams()
  const [searchParams] = useSearchParams()
  const { readSections } = useStore()
  const [showToast, setShowToast] = useState(false)

  const doc = getDocument(materiId)
  const section = getSection(materiId, sectionId)
  const navDoc = getSectionNav(materiId, sectionId)

  // Kembali ke atas setiap pindah bagian.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [sectionId])

  // Toast +5 XP hilang sendiri setelah 3 detik.
  useEffect(() => {
    if (!showToast) return
    const timer = setTimeout(() => setShowToast(false), 3000)
    return () => clearTimeout(timer)
  }, [showToast])

  if (!doc || !section) {
    return <Navigate to={doc ? `/belajar/${doc.id}` : '/belajar'} replace />
  }

  const isRead = readSections.includes(section.id)
  // Tips Osi yang terpetakan ke subtopik bagian ini (v2.29): tips
  // tidak lagi ditumpuk umum di halaman subjek, tapi nempel di
  // materi yang sesuai. Kosong berarti bagian ini tanpa kartu tips.
  const tipsBagian = getTipsUntukBagian(doc.id, section.subtopik)
  const gambarSrc = section.gambar
    ? resolveGambarSrc(section.gambar)
    : null
  const tabel = getTabelForSection(doc, section)
  const konten = tabel ? stripTabelContoh(section.konten) : section.konten

  /* ---------------------------------------------------------------- */
  /* Konteks baca (v2.68): SATU sumber kebenaran untuk tombol back    */
  /* dan tombol sebelum/sesudah. Sebelumnya pembaca selalu memakai    */
  /* konteks grup tampilan dokumen, jadi user yang masuk dari daftar  */
  /* topik kanonik (TopicView) dilempar next ke topik lain dan back   */
  /* ke halaman dokumen (kasus Dhinda 4 Des: dari Silogisme, next     */
  /* lompat ke cheat sheet Figural, back mendarat di Cheat Sheet TIU).*/
  /*                                                                  */
  /* Konteks = daftar bagian yang dilalui pembaca + tujuan back +     */
  /* akhiran query yang diteruskan ke tautan sebelum/sesudah supaya   */
  /* konteks tidak hilang di tengah jalan. Urutan penyelesaian:       */
  /* 1. Konteks eksplisit di URL: ?topik=<id kisi> dari TopicView,    */
  /*    ?grup=<id tampilan> dari halaman detail materi. Divalidasi:   */
  /*    bagian ini wajib benar-benar anggota daftar konteksnya.       */
  /* 2. Tanpa konteks (deep-link langsung, kartu Trik Berhitung       */
  /*    Cepat): topik ditebak dari label subtopik bagian ini sendiri  */
  /*    lewat pemetaan kisi, jadi perilaku tetap terkurung topik.     */
  /* 3. Jatuh terakhir: perilaku lama (grup tampilan dokumen, lalu     */
  /*    per dokumen) untuk bagian yang labelnya tidak terpetakan ke   */
  /*    topik mana pun.                                               */
  /* ---------------------------------------------------------------- */
  interface KonteksBaca {
    entries: SectionEntry[]
    backTarget: string
    suffix: string
    labelProgres: string
    progres: { read: number; total: number }
    labelKembali: string
  }

  function konteksTopik(topik: KisiTopik): KonteksBaca | undefined {
    const entries = urutanBacaTopik(doc!.materi, topik.id)
    const anggota = entries.some(
      (e) => e.doc.id === doc!.id && e.section.id === section!.id,
    )
    if (!anggota) return undefined
    return {
      entries,
      backTarget: `/belajar?subtes=${doc!.materi.toLowerCase()}&topik=${topik.id}`,
      suffix: `?topik=${topik.id}`,
      labelProgres: topik.label,
      progres: {
        read: entries.filter((e) => readSections.includes(e.section.id))
          .length,
        total: entries.length,
      },
      labelKembali: `Kembali ke topik ${topik.label}`,
    }
  }

  function konteksGrup(viewId: string): KonteksBaca | undefined {
    const view = resolveMateriView(viewId)
    if (!view || view.materi !== doc!.materi) return undefined
    const entries = groupDisplayEntries(view)
    const anggota = entries.some(
      (e) => e.doc.id === doc!.id && e.section.id === section!.id,
    )
    if (!anggota) return undefined
    const p = groupReadProgress(view, readSections)
    return {
      entries,
      backTarget: `/belajar/${view.id}`,
      suffix: `?grup=${view.id}`,
      labelProgres: view.judul,
      progres: { read: p.read, total: p.total },
      labelKembali: 'Kembali ke materi',
    }
  }

  const topikParam = searchParams.get('topik')
  const grupParam = searchParams.get('grup')
  let konteks: KonteksBaca | undefined
  if (topikParam) {
    const topik = topikKisiDariId(doc.materi, topikParam)
    if (topik) konteks = konteksTopik(topik)
  }
  if (!konteks && grupParam) konteks = konteksGrup(grupParam)
  if (!konteks) {
    const tebakan = topikKisiSubtopik(doc.materi, section.subtopik)
    if (tebakan) konteks = konteksTopik(tebakan)
  }

  // Kembali ke tampilan grup materi (judul sudah tanpa atribusi sumber).
  const group = getGroupForDocument(doc.id)

  // Navigasi sebelum/sesudah mengikuti urutan tampil grup (v2.25):
  // satu subtopik bisa tersebar di beberapa dokumen grup, jadi
  // tetangga bagian ini di daftar materi belum tentu sedokumen.
  // Jatuh kembali ke navigasi per dokumen bila bagian tidak
  // ditemukan di urutan grupnya.
  const navGrup = group
    ? getGroupSectionNav(group, doc.id, section.id)
    : undefined
  const navLama =
    navGrup && navGrup.index >= 0
      ? {
          prev: navGrup.prev
            ? { docId: navGrup.prev.doc.id, section: navGrup.prev.section }
            : undefined,
          next: navGrup.next
            ? { docId: navGrup.next.doc.id, section: navGrup.next.section }
            : undefined,
          index: navGrup.index,
          total: navGrup.total,
        }
      : {
          prev: navDoc.prev
            ? { docId: doc.id, section: navDoc.prev }
            : undefined,
          next: navDoc.next
            ? { docId: doc.id, section: navDoc.next }
            : undefined,
          index: navDoc.index,
          total: navDoc.total,
        }

  const nav = konteks
    ? (() => {
        const index = konteks.entries.findIndex(
          (e) => e.doc.id === doc.id && e.section.id === section.id,
        )
        const ke = (e: SectionEntry | undefined) =>
          e ? { docId: e.doc.id, section: e.section } : undefined
        return {
          prev: ke(konteks.entries[index - 1]),
          next: ke(konteks.entries[index + 1]),
          index,
          total: konteks.entries.length,
        }
      })()
    : navLama
  const backTarget = konteks
    ? konteks.backTarget
    : group
      ? `/belajar/${group.id}`
      : `/belajar/${doc.id}`
  const navSuffix = konteks ? konteks.suffix : ''
  const progress = konteks
    ? konteks.progres
    : docReadProgress(doc, readSections)
  const labelProgres = konteks ? konteks.labelProgres : cleanJudul(doc.judul)
  const labelKembali = konteks ? konteks.labelKembali : 'Kembali ke materi'

  function handleMarkRead() {
    if (completeSectionRead(section!.id, doc!.materi)) {
      setShowToast(true)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <StickyBackButton to={backTarget} />

      <header>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={MATERI_TONE[doc.materi]}>{doc.materi}</Badge>
          <Badge tone="neutral">{section.subtopik}</Badge>
          {isRead && (
            <Badge tone="green">
              <CheckIcon width={12} height={12} className="mr-1" />
              Sudah dibaca
            </Badge>
          )}
        </div>
        <h1 className="mt-2 font-display text-3xl leading-tight font-extrabold sm:text-4xl">
          {section.judul}
        </h1>
        <p className="mt-1 text-sm font-medium text-ink/60">
          Bagian {nav.index + 1} dari {nav.total}
        </p>
        <div className="mt-3 flex items-center gap-3">
          <ProgressBar
            value={progress.read}
            max={progress.total}
            tone={MATERI_TONE[doc.materi]}
            label={`Progres baca ${labelProgres}`}
            className="flex-1"
          />
        </div>
      </header>

      <div className="border-t border-line" aria-hidden="true" />

      {/*
        Mode baca layar penuh (v2.5): isi memakai lebar viewport penuh
        (tanpa kolom sempit di tengah). Di layar lebar, kartu Poin Inti
        menempel di kolom samping; di HP ia tampil di atas isi.
      */}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-10">
        <article className="min-w-0">
          {/* Kartu tips nempel materi (v2.29): hanya tampil bila
              subtopik bagian ini punya tips terpetakan di
              PEMETAAN_TIPS_OSI. Ditaruh paling awal isi bagian
              supaya tipsnya dibaca sebelum masuk ke materinya. */}
          {tipsBagian.length > 0 && (
            <section
              aria-label={`Tips ${MASCOT_NAME} buat materi ini`}
              className="mb-8 rounded-2xl border border-accent-300 bg-accent-50 p-4 shadow-soft sm:p-5"
            >
              <div className="flex items-center gap-2.5">
                <Mascot
                  mood={tipsBagian[0].mood}
                  size={40}
                  className="shrink-0"
                />
                <h2 className="font-display text-base leading-snug font-extrabold">
                  Tips {MASCOT_NAME} buat materi ini
                </h2>
              </div>
              <div className="mt-3 flex flex-col gap-3">
                {tipsBagian.map((tip) => (
                  <div key={tip.id}>
                    <h3 className="font-display text-sm leading-snug font-extrabold">
                      {tip.judul}
                    </h3>
                    <p className="mt-0.5 text-sm leading-relaxed text-ink/70">
                      {tip.isi}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {section.poin_inti && section.poin_inti.length > 0 && (
            <div className="mb-8 lg:hidden">
              <PoinIntiCard poinInti={section.poin_inti} />
            </div>
          )}

          {gambarSrc && (
            <figure className="mb-8">
              <img
                src={gambarSrc}
                alt={`Diagram untuk ${section.judul}`}
                className="mx-auto w-full max-w-md rounded-2xl border border-line bg-white p-3 shadow-soft"
                loading="lazy"
              />
            </figure>
          )}

          <MarkdownLite konten={konten} />
          {tabel && (
            <div className="mt-8">
              <PangkatTable pangkat={tabel.pangkat} rows={tabel.rows} />
            </div>
          )}

          {/* Tandai selesai dibaca */}
          <div className="mt-10">
            {isRead ? (
              <p className="flex items-center justify-center gap-2 rounded-xl border border-primary-200 bg-primary-100 px-4 py-3 text-sm font-bold text-primary-700">
                <CheckIcon width={16} height={16} />
                Sudah dibaca · +{XP_SECTION_READ} XP buatmu
              </p>
            ) : (
              <Button size="lg" fullWidth onClick={handleMarkRead}>
                <CheckIcon width={18} height={18} />
                Tandai selesai dibaca (+{XP_SECTION_READ} XP)
              </Button>
            )}
          </div>

          {/* Navigasi bagian (v2.6): label teks arah diganti chevron
              ikon saja; judul bagian tujuan tetap tampil karena itu
              isi navigasinya, bukan teks tombol. Aria-label
              menjelaskan arah + tujuan. */}
          <nav
            aria-label="Navigasi bagian"
            className="mt-6 grid grid-cols-2 gap-3"
          >
            {nav.prev ? (
              <Link
                to={`/belajar/${nav.prev.docId}/${nav.prev.section.id}${navSuffix}`}
                aria-label={`Bagian sebelumnya: ${nav.prev.section.judul}`}
                className="flex items-center gap-1.5 rounded-2xl border border-line bg-white p-3 shadow-soft transition-transform hover:-translate-y-px"
              >
                <span aria-hidden="true" className="text-lg leading-none font-extrabold text-ink/60">
                  ‹
                </span>
                <span className="min-w-0 truncate text-sm font-extrabold">
                  {nav.prev.section.judul}
                </span>
              </Link>
            ) : (
              <span className="rounded-2xl border border-dashed border-line-strong bg-paper p-3 text-xs font-semibold text-ink/60">
                Ini bagian pertama
              </span>
            )}
            {nav.next ? (
              <Link
                to={`/belajar/${nav.next.docId}/${nav.next.section.id}${navSuffix}`}
                aria-label={`Bagian berikutnya: ${nav.next.section.judul}`}
                className="flex items-center justify-end gap-1.5 rounded-2xl border border-line bg-white p-3 text-right shadow-soft transition-transform hover:-translate-y-px"
              >
                <span className="min-w-0 truncate text-sm font-extrabold">
                  {nav.next.section.judul}
                </span>
                <span aria-hidden="true" className="text-lg leading-none font-extrabold text-ink/60">
                  ›
                </span>
              </Link>
            ) : (
              <span className="rounded-2xl border border-dashed border-line-strong bg-paper p-3 text-right text-xs font-semibold text-ink/60">
                Ini bagian terakhir
              </span>
            )}
          </nav>

          <Link to={backTarget} className="mt-6 block">
            <Button variant="outline" fullWidth>
              {labelKembali}
              <ChevronRightIcon width={16} height={16} />
            </Button>
          </Link>
        </article>

        {/* Kolom samping: Poin Inti menempel saat menggulir (desktop). */}
        <aside className="hidden lg:block">
          <div className="sticky top-24">
            {section.poin_inti && section.poin_inti.length > 0 && (
              <PoinIntiCard poinInti={section.poin_inti} />
            )}
          </div>
        </aside>
      </div>

      {/* Toast +XP */}
      <div
        aria-live="polite"
        className={cx(
          'pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4 transition-all duration-300',
          showToast ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0',
        )}
      >
        <p className="rounded-full bg-ink px-4 py-2.5 text-sm font-bold text-white shadow-soft-lg">
          +{XP_SECTION_READ} XP! Bagian ini sudah kamu baca
        </p>
      </div>
    </div>
  )
}
