import { useState } from 'react'
import type { Opsi, Question } from '../../lib/questions'
import { QuestionText } from './QuestionText'
import { Badge } from '../ui/Badge'
import { ExplanationPanel } from './ExplanationPanel'
import { SoalGambar } from './SoalGambar'
import { CheckIcon, ChevronRightIcon, XIcon } from '../icons'
import { cx } from '../../lib/utils'

export interface SessionReviewListProps {
  /** Soal yang dimainkan di sesi ini, sesuai urutan tampil ke pemain. */
  questions: Question[]
  /** Jawaban pemain yang sedang melihat, dipetakan dari id soal. */
  answers: Record<string, Opsi>
}

/**
 * Tinjauan per soal di akhir Sesi Bareng (v2.21).
 *
 * Menjawab keluhan uji pakai: setelah selesai, pemain tidak bisa
 * melihat soal mana yang benar dan mana yang salah. Daftar ini
 * menampilkan semua soal sesi sebagai lipatan (accordion): kepala
 * lipatan memberi penanda benar/salah sekilas, isi lipatan memuat
 * soal utuh plus ExplanationPanel (pola panel pembahasan resmi
 * aplikasi: verdict tiap opsi, jawaban pemain vs kunci, dan teks
 * pembahasan).
 *
 * Status benar/salah memakai aturan skor sesi yang sama seperti di
 * arena: jawaban sama dengan kunci berarti benar. Jawaban hanya ada
 * di perangkat pemain (server hanya menyimpan skor agregat), jadi
 * tinjauan ini memang hanya untuk pemain yang sedang melihat.
 */
export function SessionReviewList({
  questions,
  answers,
}: SessionReviewListProps) {
  const [openId, setOpenId] = useState<string | null>(null)

  return (
    <div className="flex flex-col gap-2">
      {questions.map((q, i) => {
        const answer = answers[q.id]
        const dijawab = answer !== undefined
        const benar = dijawab && q.kunci !== null && answer === q.kunci
        const open = openId === q.id
        return (
          <div
            key={q.id}
            className="overflow-hidden rounded-2xl border border-line bg-white shadow-soft"
          >
            <button
              type="button"
              onClick={() => setOpenId(open ? null : q.id)}
              aria-expanded={open}
              className="flex min-h-[48px] w-full items-center gap-3 px-4 py-3 text-left"
            >
              <span
                className={cx(
                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
                  !dijawab
                    ? 'bg-ink/10 text-ink/50'
                    : benar
                      ? 'bg-primary-100 text-primary-700'
                      : 'bg-red-100 text-red-700',
                )}
                aria-hidden="true"
              >
                {dijawab ? (
                  benar ? (
                    <CheckIcon width={15} height={15} />
                  ) : (
                    <XIcon width={15} height={15} />
                  )
                ) : (
                  <span className="text-sm font-extrabold">-</span>
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">
                  Soal {i + 1} · {q.materi}
                </span>
                <span
                  className={cx(
                    'block text-xs font-medium',
                    !dijawab
                      ? 'text-ink/50'
                      : benar
                        ? 'text-primary-700'
                        : 'text-red-700',
                  )}
                >
                  {!dijawab
                    ? 'Belum dijawab'
                    : benar
                      ? 'Benar'
                      : `Salah · jawabanmu ${answer} · kunci ${q.kunci ?? '-'}`}
                </span>
              </span>
              <Badge tone="neutral" className="hidden shrink-0 sm:inline-flex">
                {q.subtopik}
              </Badge>
              <ChevronRightIcon
                width={18}
                height={18}
                className={cx(
                  'shrink-0 text-ink/40 transition-transform',
                  open && 'rotate-90',
                )}
              />
            </button>
            {open && (
              <div className="flex flex-col gap-3 border-t border-line px-4 py-4">
                <SoalGambar svg={q.gambar} label="Gambar soal" />
                <QuestionText
                  text={q.soal}
                  className="text-base leading-relaxed font-medium"
                />
                <ExplanationPanel question={q} selected={answer} />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
