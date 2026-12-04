import { useEffect, useState, type ReactNode } from 'react'
import { cx } from '../../lib/utils'

/** Ikon grid nomor (gaya garis, pola ikon lokal seperti FlagIcon). */
function GridIcon({ width = 22, height = 22 }: { width?: number; height?: number }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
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
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </svg>
  )
}

function XIcon({ width = 22, height = 22 }: { width?: number; height?: number }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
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
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  )
}

export interface MobileQuestionNavProps {
  /** Indeks soal aktif (0-based). */
  currentIndex: number
  /** Total soal dalam sesi. */
  total: number
  onPrev?: () => void
  onNext?: () => void
  prevDisabled?: boolean
  nextDisabled?: boolean
  /** Teks pendamping di bawah indikator posisi (mis. "12 dijawab"). */
  subLabel?: string
  /**
   * Isi palet nomor soal yang dirender di dalam lembar bawah. Terima
   * fungsi `close` supaya pilihan nomor bisa menutup lembar sesudah
   * melompat. Bila tidak diisi, tombol "Nomor" tidak tampil.
   */
  renderPalette?: (close: () => void) => ReactNode
  /**
   * Aksi utama kontekstual (mode drill: Jawab / Lanjut / Lihat hasil).
   * Bila diisi, bilah menampilkan indikator posisi + aksi ini saja,
   * tanpa tombol sebelum/sesudah dan tanpa palet, karena alur drill
   * memang linear dan tidak mendukung lompat nomor.
   */
  action?: ReactNode
}

/**
 * Bilah navigasi soal yang menempel di bawah layar HP (v2.67, mobile
 * saja; desktop tidak berubah sama sekali).
 *
 * Dhinda (4 Des 2026): kotak-kotak nomor soal selama ini hidup di atas
 * halaman pengerjaan, jadi tiap mau pindah soal peserta harus scroll
 * ke atas dulu. Bilah ini membalik keadaannya: Sebelumnya, indikator
 * "Soal X dari Y" + progres, tombol Nomor yang membuka palet nomor
 * sebagai lembar dari bawah, dan Berikutnya selalu dalam jangkauan
 * jempol, nol scroll ke atas.
 *
 * Selama bilah ini aktif, halaman sesi menyalakan bendera
 * lib/focusNav supaya bottom nav aplikasi minggir (tidak ada dua
 * bilah bertumpuk). Konten halaman sudah punya padding bawah dari
 * Layout (pb-28) yang lebih besar dari tinggi bilah ini, jadi opsi
 * terbawah tidak tertutup.
 */
export function MobileQuestionNav({
  currentIndex,
  total,
  onPrev,
  onNext,
  prevDisabled = false,
  nextDisabled = false,
  subLabel,
  renderPalette,
  action,
}: MobileQuestionNavProps) {
  const [sheetOpen, setSheetOpen] = useState(false)

  useEffect(() => {
    if (!sheetOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSheetOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [sheetOpen])

  const progress = total > 0 ? ((currentIndex + 1) / total) * 100 : 0
  const closeSheet = () => setSheetOpen(false)

  const navButtonClass = (disabled: boolean) =>
    cx(
      'flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl border border-line bg-white px-2 text-xl leading-none font-extrabold text-ink transition-all active:scale-[0.98]',
      disabled && 'pointer-events-none opacity-40',
    )

  return (
    <>
      <div className="fixed inset-x-0 bottom-0 z-40 lg:hidden">
        <div className="relative border-t border-line bg-white/95 backdrop-blur">
          {/* Rel progres posisi soal, menempel di tepi atas bilah. */}
          <div className="absolute inset-x-0 top-0 h-[3px] bg-ink/10">
            <div
              className="h-full bg-primary-600 transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div
            className="mx-auto flex w-full max-w-2xl items-center gap-2 px-3 pt-2.5 pb-2"
            style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}
          >
            {action ? (
              <>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-extrabold whitespace-nowrap">
                    Soal {currentIndex + 1} dari {total}
                  </p>
                  {subLabel && (
                    <p className="text-[11px] font-semibold text-ink/60">
                      {subLabel}
                    </p>
                  )}
                </div>
                <div className="shrink-0">{action}</div>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onPrev}
                  disabled={prevDisabled}
                  aria-label="Soal sebelumnya"
                  className={navButtonClass(prevDisabled)}
                >
                  <span aria-hidden="true">‹</span>
                </button>
                <div className="min-w-0 flex-1 text-center">
                  <p className="text-sm font-extrabold whitespace-nowrap">
                    Soal {currentIndex + 1} dari {total}
                  </p>
                  {subLabel && (
                    <p className="text-[11px] font-semibold text-ink/60">
                      {subLabel}
                    </p>
                  )}
                </div>
                {renderPalette && (
                  <button
                    type="button"
                    onClick={() => setSheetOpen(true)}
                    aria-haspopup="dialog"
                    aria-expanded={sheetOpen}
                    className="flex min-h-[48px] items-center gap-1.5 rounded-xl bg-primary-600 px-3 text-sm font-extrabold text-white transition-all active:scale-[0.98]"
                  >
                    <GridIcon width={20} height={20} />
                    Nomor
                  </button>
                )}
                <button
                  type="button"
                  onClick={onNext}
                  disabled={nextDisabled}
                  aria-label="Soal berikutnya"
                  className={navButtonClass(nextDisabled)}
                >
                  <span aria-hidden="true">›</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {sheetOpen && renderPalette && (
        <>
          <div
            aria-hidden="true"
            onClick={closeSheet}
            className="fixed inset-0 z-50 bg-ink/40 lg:hidden"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Nomor soal"
            className="fixed inset-x-0 bottom-0 z-50 flex max-h-[78dvh] flex-col rounded-t-3xl border-t border-line bg-white shadow-soft-lg lg:hidden"
          >
            <div className="flex items-center justify-between px-4 pt-3 pb-1">
              <p className="font-display text-base font-extrabold">
                Nomor soal
              </p>
              <button
                type="button"
                onClick={closeSheet}
                aria-label="Tutup nomor soal"
                className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl text-ink/60 transition-colors hover:bg-paper hover:text-ink"
              >
                <XIcon />
              </button>
            </div>
            <div
              className="overflow-y-auto px-4 pt-1 pb-6"
              style={{
                paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))',
              }}
            >
              {renderPalette(closeSheet)}
            </div>
          </div>
        </>
      )}
    </>
  )
}
