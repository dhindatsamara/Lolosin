import { useEffect, useMemo, useState } from 'react'
import { Badge } from '../components/ui/Badge'
import { Card } from '../components/ui/Card'
import { StickyBackButton } from '../components/belajar/StickyBackButton'
import { ChevronRightIcon, InfoIcon } from '../components/icons'
import { muatSkb, type SkbJabatan } from '../data/skb'
import { cx } from '../lib/utils'

/**
 * Satu jabatan pada daftar: tombol akordeon selebar penuh (target
 * sentuh minimal 48px). Saat terbuka, rincian bagian dan poin materi
 * pokoknya tampil di bawah nama jabatan.
 */
function JabatanItem({
  jabatan,
  terbuka,
  onToggle,
}: {
  jabatan: SkbJabatan
  terbuka: boolean
  onToggle: () => void
}) {
  return (
    <Card className="overflow-hidden p-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={terbuka}
        className="flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
      >
        <span className="min-w-0 flex-1 font-display text-base font-bold leading-snug">
          {jabatan.nama}
        </span>
        <ChevronRightIcon
          width={20}
          height={20}
          aria-hidden="true"
          className={cx(
            'shrink-0 text-primary-600 transition-transform',
            terbuka && 'rotate-90',
          )}
        />
      </button>
      {terbuka && (
        <div className="flex flex-col gap-4 border-t border-line px-4 py-4">
          {jabatan.bagian.map((bagian) => (
            <section key={bagian.judul}>
              <h3 className="text-xs font-extrabold tracking-wide text-primary-700 uppercase">
                {bagian.judul}
              </h3>
              <ol className="mt-2 flex list-decimal flex-col gap-1.5 pl-5">
                {bagian.poin.map((poin, i) => (
                  <li
                    key={i}
                    className="text-base leading-relaxed text-ink/80"
                  >
                    {poin}
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}
    </Card>
  )
}

/**
 * Halaman Kisi-kisi SKB (v2.17): daftar 460 jabatan beserta materi
 * pokok SKB dengan CAT-nya, dari Lampiran Surat Menteri PANRB Nomor
 * B/5457/M.SM.01.00/2024 (CPNS 2024). Ada kotak pencarian nama jabatan
 * dan akordeon rincian per jabatan. Masuk dari kartu di halaman
 * Belajar dan tile pintasan di Beranda.
 */
export function SkbPage() {
  const [daftar, setDaftar] = useState<SkbJabatan[] | null>(null)
  const [cari, setCari] = useState('')
  const [terbuka, setTerbuka] = useState<string | null>(null)

  useEffect(() => {
    let aktif = true
    muatSkb().then((hasil) => {
      if (aktif) setDaftar(hasil)
    })
    return () => {
      aktif = false
    }
  }, [])

  const tampil = useMemo(() => {
    if (!daftar) return []
    const kata = cari.trim().toLowerCase()
    if (!kata) return daftar
    return daftar.filter((j) => j.nama.toLowerCase().includes(kata))
  }, [daftar, cari])

  return (
    <div className="flex flex-col gap-6">
      <StickyBackButton to="/belajar" />

      <header>
        <p className="kicker">setelah SKD, ada SKB menunggu</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold">
          Kisi-kisi SKB
        </h1>
        <p className="mt-1 text-sm leading-relaxed text-ink/60">
          Materi pokok soal Seleksi Kompetensi Bidang (SKB) dengan CAT
          untuk pengadaan CPNS tahun 2024, berdasarkan surat resmi
          Kementerian PANRB Nomor B/5457/M.SM.01.00/2024 tanggal 4
          November 2024. Pakai daftar ini sebagai gambaran persiapan
          sesuai jabatan yang kamu incar. Materi pokok resmi untuk CPNS
          2026 menunggu rilis berikutnya, jadi anggap daftar ini
          referensi awal, bukan kisi-kisi final tahun ini.
        </p>
      </header>

      <div>
        <label
          htmlFor="skb-cari"
          className="mb-1 block text-xs font-extrabold tracking-wide text-ink/70 uppercase"
        >
          Cari jabatan
        </label>
        <input
          id="skb-cari"
          type="search"
          value={cari}
          onChange={(e) => setCari(e.target.value)}
          placeholder="mis. Pranata Komputer"
          className="min-h-12 w-full min-w-0 rounded-xl border border-line bg-white px-3 py-2 text-base font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
        />
      </div>

      {daftar === null ? (
        <p className="text-base text-ink/60">Memuat daftar jabatan...</p>
      ) : daftar.length === 0 ? (
        <Card className="flex items-start gap-3">
          <InfoIcon
            width={22}
            height={22}
            className="mt-0.5 shrink-0 text-primary-600"
            aria-hidden="true"
          />
          <p className="text-base leading-relaxed text-ink/80">
            Daftar jabatan belum bisa dimuat. Coba muat ulang halamannya
            ya.
          </p>
        </Card>
      ) : (
        <>
          <p className="text-sm font-bold text-ink/60" role="status">
            {cari.trim()
              ? `${tampil.length} dari ${daftar.length} jabatan`
              : `${daftar.length} jabatan`}
          </p>

          {tampil.length === 0 ? (
            <Card className="flex items-start gap-3">
              <InfoIcon
                width={22}
                height={22}
                className="mt-0.5 shrink-0 text-primary-600"
                aria-hidden="true"
              />
              <p className="text-base leading-relaxed text-ink/80">
                Tidak ada jabatan yang cocok dengan &ldquo;{cari.trim()}
                &rdquo;. Coba kata kunci yang lebih pendek ya.
              </p>
            </Card>
          ) : (
            <div className="flex flex-col gap-3">
              {tampil.map((jabatan) => (
                <JabatanItem
                  key={jabatan.nama}
                  jabatan={jabatan}
                  terbuka={terbuka === jabatan.nama}
                  onToggle={() =>
                    setTerbuka((prev) =>
                      prev === jabatan.nama ? null : jabatan.nama,
                    )
                  }
                />
              ))}
            </div>
          )}

          <p className="flex items-center gap-2 text-xs leading-relaxed text-ink/50">
            <Badge tone="amber">2024</Badge>
            Sumber: Lampiran Surat Menteri PANRB Nomor
            B/5457/M.SM.01.00/2024, Materi Pokok Soal SKB dengan CAT
            CPNS Tahun Anggaran 2024.
          </p>
        </>
      )}
    </div>
  )
}
