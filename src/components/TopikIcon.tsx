/**
 * Ikon SVG garis buatan sendiri per topik kisi (v2.65), satu ikon
 * untuk satu topik di daftar topik kanonik `lib/kisi`. Dipakai
 * bersama oleh kartu topik di halaman Belajar dan halaman Latihan
 * supaya kedua daftar tampil identik. Gaya garis mengikuti
 * `components/icons` (stroke 2, ujung membulat), digambar manual
 * per topik, bukan emoji dan bukan aset pihak ketiga.
 */
import type { ReactNode, SVGProps } from 'react'

const JALUR: Record<string, ReactNode> = {
  // TWK
  pancasila: (
    <path d="M12 3.2 14.4 8.4 20 9l-4.2 3.9 1.1 5.6L12 15.7l-4.9 2.8 1.1-5.6L4 9l5.6-.6z" />
  ),
  'uud-1945': (
    <>
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
    </>
  ),
  nkri: (
    <>
      <path d="M4 22V4" />
      <path d="M4 4.5C7 3.2 9.5 5.8 13 4.7c1.7-.5 3-.4 4 .1v8.4c-1-.5-2.3-.6-4-.1-3.5 1.1-6-1.5-9-0.2" />
    </>
  ),
  bhinneka: (
    <>
      <circle cx="9" cy="12" r="6" />
      <circle cx="15" cy="12" r="6" />
    </>
  ),
  'bahasa-indonesia': (
    <>
      <path d="M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 8.5-8.5 8.38 8.38 0 0 1 8.5 8.5z" />
      <path d="M8.5 10.5h7" />
      <path d="M8.5 13.5h4" />
    </>
  ),
  nasionalisme: (
    <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
  ),
  integritas: (
    <>
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
      <path d="m9 11.5 2 2 4-4" />
    </>
  ),
  'bela-negara': (
    <>
      <circle cx="12" cy="14.5" r="4.5" />
      <path d="M8.6 10.8 4.8 3.5h4.4L10.5 6" />
      <path d="M15.4 10.8 19.2 3.5h-4.4L13.5 6" />
      <path d="M12 12.3v4.4" />
      <path d="M9.8 14.5h4.4" />
    </>
  ),
  // TIU
  verbal: (
    <>
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      <path d="M8 8h8" />
      <path d="M8 12h5" />
    </>
  ),
  numerik: (
    <>
      <rect x="5" y="2.5" width="14" height="19" rx="2" />
      <path d="M8.5 6.5h7" />
      <path d="M8.5 11h.01" />
      <path d="M12 11h.01" />
      <path d="M15.5 11h.01" />
      <path d="M8.5 15h.01" />
      <path d="M12 15h.01" />
      <path d="M15.5 15h.01" />
      <path d="M8.5 19h.01" />
      <path d="M12 19h.01" />
      <path d="M15.5 19h.01" />
    </>
  ),
  figural: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="1" />
      <path d="M9 3v18" />
      <path d="M15 3v18" />
      <path d="M3 9h18" />
      <path d="M3 15h18" />
      <circle cx="12" cy="12" r="1.4" />
    </>
  ),
  induktif: (
    <>
      <path d="m3 17 6-5 4 3 7-8" />
      <path d="M15 7h5v5" />
      <circle cx="9" cy="12" r="1.3" />
      <circle cx="13" cy="15" r="1.3" />
    </>
  ),
  'analisis-data': (
    <>
      <path d="M3 3v16a2 2 0 0 0 2 2h16" />
      <path d="M8 17v-5" />
      <path d="M13 17V8" />
      <path d="M18 17v-8" />
    </>
  ),
  deduktif: (
    <>
      <rect x="8" y="2.5" width="8" height="5" rx="1" />
      <path d="M12 7.5v4" />
      <path d="m9.8 9.6 2.2 2.2 2.2-2.2" />
      <rect x="8" y="14" width="8" height="5" rx="1" />
      <path d="M12 11.5V14" />
    </>
  ),
  // TKP
  'pelayanan-publik': (
    <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7z" />
  ),
  'jejaring-kerja': (
    <>
      <circle cx="12" cy="5" r="2.5" />
      <circle cx="5" cy="19" r="2.5" />
      <circle cx="19" cy="19" r="2.5" />
      <path d="M10.4 6.8 6.7 16.7" />
      <path d="M13.6 6.8l3.7 9.9" />
      <path d="M7.5 19h9" />
    </>
  ),
  'sosial-budaya': (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M3.5 20c.6-3.2 2.8-4.8 5.5-4.8s4.9 1.6 5.5 4.8" />
      <circle cx="17" cy="9" r="2.5" />
      <path d="M15.8 15.4c2.2.3 3.8 1.7 4.3 4.1" />
    </>
  ),
  'adaptasi-tik': (
    <>
      <rect x="7" y="2" width="10" height="20" rx="2" />
      <path d="M12 18h.01" />
    </>
  ),
  'anti-radikalisme': (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m5.8 5.8 12.4 12.4" />
    </>
  ),
  profesionalisme: (
    <>
      <rect x="2.5" y="7" width="19" height="13" rx="2" />
      <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" />
      <path d="M2.5 13h19" />
    </>
  ),
}

export function TopikIcon({
  topikId,
  width = 24,
  height = 24,
  className,
}: {
  topikId: string
} & SVGProps<SVGSVGElement>) {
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
      className={className}
    >
      {JALUR[topikId] ?? (
        <>
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="4.5" />
          <circle cx="12" cy="12" r="1" />
        </>
      )}
    </svg>
  )
}
