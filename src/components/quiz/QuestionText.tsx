import { useMemo } from 'react'
import { parseQuestionBlocks, type QuestionBlock } from '../../lib/questionBlocks'
import { cx } from '../../lib/utils'
import { MathText } from '../MathText'

/**
 * Renderer teks soal/pembahasan (v2.63): blok tabel pipa, pola
 * "Baris N:", dan matriks angka dirender sebagai tabel HTML bergaya
 * DNA Lolosin; teks biasa tampil persis seperti sebelumnya
 * (whitespace-pre-line). Dipakai semua permukaan soal: latihan,
 * tryout, Akbar, battle, Main Bareng, dan pembahasan.
 */
export function QuestionText({
  text,
  className,
}: {
  text: string
  className?: string
}) {
  const blocks = useMemo(() => parseQuestionBlocks(text), [text])
  if (blocks.length === 1 && blocks[0].type === 'text') {
    return (
      <p className={cx('whitespace-pre-line', className)}>
        <MathText text={blocks[0].text} />
      </p>
    )
  }
  return (
    <div className="flex flex-col gap-3">
      {blocks.map((block, i) =>
        block.type === 'text' ? (
          <p key={i} className={cx('whitespace-pre-line', className)}>
            <MathText text={block.text} />
          </p>
        ) : (
          <QuestionTable key={i} block={block} />
        ),
      )}
    </div>
  )
}

type TableBlock = Extract<QuestionBlock, { type: 'table' }>

function QuestionTable({ block }: { block: TableBlock }) {
  const { header, rowHeaders, rows, matrix } = block
  return (
    <div className="w-fit max-w-full overflow-x-auto rounded-xl border border-line-strong bg-white shadow-soft">
      <table
        className={cx(
          'border-collapse text-center',
          matrix ? 'text-base font-bold' : 'text-[15px] font-semibold',
        )}
      >
        {header && (
          <thead>
            <tr>
              {rowHeaders && <th className="border border-line bg-primary-600 px-3 py-2" />}
              {header.map((cell, ci) => (
                <th
                  key={ci}
                  className="border border-line bg-primary-600 px-3.5 py-2 font-bold whitespace-nowrap text-paper"
                >
                  <MathText text={cell} />
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {rows.map((row, ri) => (
            <tr key={ri} className={cx(!matrix && ri % 2 === 1 && 'bg-primary-50')}>
              {rowHeaders && (
                <th
                  scope="row"
                  className="border border-line bg-primary-50 px-3 py-2 text-left font-bold whitespace-nowrap text-ink/60"
                >
                  {rowHeaders[ri]}
                </th>
              )}
              {row.map((cell, ci) => (
                <td
                  key={ci}
                  className={cx(
                    'border border-line tabular-nums',
                    matrix
                      ? 'h-11 min-w-11 px-2.5 py-2'
                      : 'px-3.5 py-2 whitespace-nowrap',
                  )}
                >
                  <MathText text={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
