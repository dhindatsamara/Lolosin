import { useMemo } from 'react'
import { cx } from '../../lib/utils'

/**
 * Penampil gambar SVG soal figural (v2.66).
 *
 * Bank soal boleh membawa field `gambar` (SVG matriks untuk stem) dan
 * `gambar_opsi` (SVG per opsi) sebagai string SVG sebaris. SVG hanya
 * berasal dari bank soal kita sendiri (dibangkitkan generator figural),
 * tetapi string tetap disanitasi sederhana sebelum disuntik inline:
 * elemen `<script>`/`<foreignObject>` dibuang, atribut event (`on*=`)
 * dan href `javascript:` dibuang, dan string yang sesudah dibersihkan
 * masih mengandung pola berbahaya ditolak seluruhnya. String yang
 * bukan SVG utuh juga ditolak: pemanggil jatuh kembali ke tampilan
 * teks seperti biasa (tidak pernah layar kosong).
 */
export function sanitizeSvg(raw: string | undefined | null): string | null {
  if (!raw) return null
  let s = raw.trim()
  if (!/^<svg[\s>]/i.test(s) || !/<\/svg>\s*$/.test(s)) return null
  s = s.replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
  s = s.replace(/<foreignObject\b[\s\S]*?<\/foreignObject\s*>/gi, '')
  s = s.replace(/\son[\w-]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
  s = s.replace(
    /\s(?:href|xlink:href)\s*=\s*("\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi,
    '',
  )
  if (
    /<script\b|<foreignObject\b|\son[\w-]+\s*=|javascript\s*:/i.test(s)
  ) {
    return null
  }
  return s
}

export interface SoalGambarProps {
  /** String SVG mentah dari field `gambar`/`gambar_opsi` soal. */
  svg?: string | null
  /**
   * stem: gambar utama soal (matriks), lebar mengikuti kontainer.
   * opsi: gambar isi tombol opsi, lebih kecil dan terpusat.
   * mini: gambar kecil di baris verdict pembahasan.
   */
  varian?: 'stem' | 'opsi' | 'mini'
  /** Label aksesibel gambar (mis. teks opsi untuk gambar opsi). */
  label?: string
}

const WRAPPER_CLASSES: Record<NonNullable<SoalGambarProps['varian']>, string> =
  {
    stem: 'rounded-2xl border border-line bg-accent-50 p-3 [&>svg]:mx-auto [&>svg]:block [&>svg]:h-auto [&>svg]:w-full [&>svg]:max-w-[400px]',
    opsi: 'w-full [&>svg]:mx-auto [&>svg]:block [&>svg]:h-auto [&>svg]:w-full [&>svg]:max-w-[180px]',
    mini: 'shrink-0 [&>svg]:block [&>svg]:h-auto [&>svg]:w-16',
  }

/**
 * Render SVG soal secara inline dan responsif. Mengembalikan `null`
 * bila SVG kosong/tidak sah, supaya pemanggil menampilkan teks seperti
 * biasa (fallback jujur, tidak ada error dan tidak ada kotak kosong).
 */
export function SoalGambar({ svg, varian = 'stem', label }: SoalGambarProps) {
  const bersih = useMemo(() => sanitizeSvg(svg), [svg])
  if (!bersih) return null
  return (
    <div
      role="img"
      aria-label={label}
      className={cx(WRAPPER_CLASSES[varian])}
      dangerouslySetInnerHTML={{ __html: bersih }}
    />
  )
}
