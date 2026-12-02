import { useEffect, useMemo, useState } from 'react'
import { Badge } from '../components/ui/Badge'
import { Card } from '../components/ui/Card'
import { Mascot } from '../components/Mascot'
import { StickyBackButton } from '../components/belajar/StickyBackButton'
import { BookIcon, ChevronRightIcon, InfoIcon, XIcon } from '../components/icons'
import { muatSkb, type SkbJabatan } from '../data/skb'
import { MASCOT_NAME } from '../lib/mascot'

/**
 * Ikon kaca pembesar untuk bilah pencarian (gaya garis yang sama
 * dengan components/icons, digambar lokal karena berkas ikon
 * bersama tidak diubah di paket ini).
 */
function SearchIcon({
  width = 24,
  height = 24,
  className,
}: {
  width?: number
  height?: number
  className?: string
}) {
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
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  )
}

/** Jumlah jabatan yang dirender dalam satu halaman daftar. */
const PER_HALAMAN = 5

/** Total poin materi pokok satu jabatan, dari semua bagiannya. */
function jumlahPoin(jabatan: SkbJabatan): number {
  return jabatan.bagian.reduce((total, bagian) => total + bagian.poin.length, 0)
}

/**
 * Kartu satu jabatan: seluruh kartu adalah tombol (target sentuh
 * besar) yang membuka pop-up materi pokok jabatan itu. Isinya ikon
 * buku, nama jabatan, dan dua chip ringkas (jumlah materi pokok dan
 * jumlah bagian) supaya daftar gampang dipindai.
 */
function JabatanCard({
  jabatan,
  onBuka,
}: {
  jabatan: SkbJabatan
  onBuka: () => void
}) {
  return (
    <button
      type="button"
      onClick={onBuka}
      aria-haspopup="dialog"
      className="card-lift block w-full rounded-2xl border border-line bg-white p-4 text-left shadow-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
    >
      <span className="flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-100 text-primary-700">
          <BookIcon width={22} height={22} aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-base font-bold leading-snug">
            {jabatan.nama}
          </span>
          <span className="mt-2 flex flex-wrap gap-1.5">
            <span className="rounded-full bg-accent-100 px-2.5 py-0.5 text-xs font-extrabold text-accent-700">
              {jumlahPoin(jabatan)} materi pokok
            </span>
            <span className="rounded-full bg-primary-50 px-2.5 py-0.5 text-xs font-extrabold text-primary-700">
              {jabatan.bagian.length} bagian
            </span>
          </span>
        </span>
        <ChevronRightIcon
          width={20}
          height={20}
          aria-hidden="true"
          className="shrink-0 text-primary-600"
        />
      </span>
    </button>
  )
}

/**
 * Pop-up materi pokok satu jabatan (v2.25, menggantikan akordeon
 * lama): pola modal yang sama dengan modal banding di FormasiPage.
 * Bisa ditutup lewat tombol Tutup, klik latar di luar kartu, atau
 * tombol Escape. Isi modal bisa digulir bila daftarnya panjang.
 * Judul modal adalah nama jabatannya, ditemani Osi.
 */
function ModalMateriPokok({
  jabatan,
  onTutup,
}: {
  jabatan: SkbJabatan
  onTutup: () => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onTutup()
    }
    document.addEventListener('keydown', onKey)
    const overflowLama = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflowLama
    }
  }, [onTutup])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Materi pokok ${jabatan.nama}`}
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 p-0 sm:items-center sm:p-4"
      onClick={onTutup}
    >
      <div
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-4 shadow-soft sm:rounded-2xl sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <Mascot mood="kagum" size={52} className="shrink-0" />
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-extrabold leading-snug">
              {jabatan.nama}
            </h2>
            <p className="mt-1 flex flex-wrap gap-1.5">
              <span className="rounded-full bg-accent-100 px-2.5 py-0.5 text-xs font-extrabold text-accent-700">
                {jumlahPoin(jabatan)} materi pokok
              </span>
              <span className="rounded-full bg-primary-50 px-2.5 py-0.5 text-xs font-extrabold text-primary-700">
                {jabatan.bagian.length} bagian
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onTutup}
            aria-label="Tutup materi pokok"
            className="min-h-[48px] shrink-0 rounded-xl border border-line px-3 py-2 text-sm font-extrabold text-ink/70 hover:border-primary-300 hover:text-primary-700"
          >
            Tutup
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-4">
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

        <p className="mt-4 flex items-center gap-2 text-xs leading-relaxed text-ink/50">
          <Badge tone="amber">2024</Badge>
          Sumber: Lampiran Surat Menteri PANRB Nomor B/5457/M.SM.01.00/2024,
          Materi Pokok Soal SKB dengan CAT CPNS Tahun Anggaran 2024.
        </p>

        <button
          type="button"
          onClick={onTutup}
          className="mt-4 min-h-[48px] w-full rounded-xl bg-primary-600 px-4 py-2.5 font-display text-base font-extrabold text-white hover:bg-primary-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
        >
          Selesai membaca
        </button>
      </div>
    </div>
  )
}

/**
 * Halaman Kisi-kisi SKB (v2.17, dirombak v2.25): daftar 460 jabatan
 * beserta materi pokok SKB dengan CAT-nya, dari Lampiran Surat
 * Menteri PANRB Nomor B/5457/M.SM.01.00/2024 (CPNS 2024).
 *
 * Rombakan v2.25: daftar tidak lagi dirender semua sekaligus dan
 * rincian tidak lagi mengembang di tempat. Daftar dipaginasi 5
 * jabatan per halaman dengan tombol Sebelumnya/Berikutnya, dan
 * mengetuk kartu jabatan membuka pop-up materi pokoknya.
 * Pencarian tetap ada dan hasilnya ikut dipaginasi; mengganti
 * kata kunci kembali ke halaman 1. Masuk dari bagian SKB di
 * halaman Belajar dan tile pintasan di Beranda.
 *
 * Penjelasan v2.28: bilah pencarian dibuat jelas sebagai
 * pencarian (ikon kaca pembesar di dalam kolom, tombol "Cari"
 * yang terlihat, tombol bersihkan saat kata kunci terisi),
 * heading huruf awal dihapus dari aliran daftar (urutan alfabetis
 * tetap, kartu tampil bersih), dan di atas daftar tampil teks
 * rentang hasil gaya halaman Formasi ("Menampilkan 1-5 dari 460
 * jabatan").
 */
export function SkbPage() {
  const [daftar, setDaftar] = useState<SkbJabatan[] | null>(null)
  const [cari, setCari] = useState('')
  const [halaman, setHalaman] = useState(1)
  const [pilihan, setPilihan] = useState<SkbJabatan | null>(null)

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
    const urut = [...daftar].sort((a, b) =>
      a.nama.localeCompare(b.nama, 'id'),
    )
    const kata = cari.trim().toLowerCase()
    if (!kata) return urut
    return urut.filter((j) => j.nama.toLowerCase().includes(kata))
  }, [daftar, cari])

  const totalHalaman = Math.max(1, Math.ceil(tampil.length / PER_HALAMAN))
  const halamanAman = Math.min(halaman, totalHalaman)
  const potongan = tampil.slice(
    (halamanAman - 1) * PER_HALAMAN,
    halamanAman * PER_HALAMAN,
  )

  // Teks rentang hasil di atas daftar (gaya halaman Formasi):
  // nomor pertama dan terakhir yang sedang tampil dari total
  // hasil, diperbarui mengikuti halaman dan kata kunci.
  const kataKunci = cari.trim()
  const awalRentang =
    tampil.length === 0 ? 0 : (halamanAman - 1) * PER_HALAMAN + 1
  const akhirRentang = Math.min(halamanAman * PER_HALAMAN, tampil.length)

  return (
    <div className="flex flex-col gap-6">
      <StickyBackButton to="/belajar" />

      <header>
        <p className="kicker">setelah SKD, ada SKB menunggu</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold">
          Kisi-kisi SKB
        </h1>
      </header>

      <Card className="reveal relative overflow-hidden">
        <span
          className="absolute inset-x-0 top-0 h-1 bg-accent-400"
          aria-hidden="true"
        />
        <div className="flex items-start gap-4 pt-1">
          <Mascot mood="semangat" size={72} className="shrink-0" />
          <div className="min-w-0">
            <p className="text-base leading-relaxed text-ink/70">
              Halo, aku {MASCOT_NAME}. Di halaman ini kamu bisa
              mengintip materi pokok Seleksi Kompetensi Bidang (SKB)
              untuk jabatan yang kamu incar. Ketuk kartunya, nanti aku
              tunjukkan daftar materinya.
            </p>
            <p className="mt-2 text-base leading-relaxed text-ink/70">
              Daftar ini berasal dari surat resmi Kementerian PANRB
              Nomor B/5457/M.SM.01.00/2024 tanggal 4 November 2024
              untuk pengadaan CPNS tahun 2024. Materi pokok resmi
              untuk CPNS 2026 menunggu rilis berikutnya, jadi anggap
              daftar ini referensi awal, bukan kisi-kisi final tahun
              ini.
            </p>
          </div>
        </div>
      </Card>

      {/* Bilah pencarian (dijelaskan v2.28): ikon kaca pembesar di
          dalam kolom, tombol "Cari" yang terlihat di kanan kolom,
          dan tombol bersihkan (x) di dalam kolom saat kata kunci
          terisi. Pencarian tetap live saat mengetik; tombol Cari
          hanya memperjelas, tidak mengubah perilaku. */}
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          setHalaman(1)
          document.getElementById('skb-cari')?.blur()
        }}
      >
        <label
          htmlFor="skb-cari"
          className="mb-1 block text-xs font-extrabold tracking-wide text-ink/70 uppercase"
        >
          Cari jabatan
        </label>
        <div className="flex items-stretch gap-2">
          <div className="relative min-w-0 flex-1">
            <SearchIcon
              width={20}
              height={20}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink/40"
            />
            <input
              id="skb-cari"
              type="search"
              value={cari}
              onChange={(e) => {
                setCari(e.target.value)
                setHalaman(1)
              }}
              placeholder="Cari jabatan, mis. Pranata Komputer"
              className="min-h-12 w-full min-w-0 rounded-xl border border-line bg-white py-2 pr-12 pl-10 text-base font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 [&::-webkit-search-cancel-button]:hidden"
            />
            {kataKunci && (
              <button
                type="button"
                aria-label="Bersihkan pencarian"
                onClick={() => {
                  setCari('')
                  setHalaman(1)
                  document.getElementById('skb-cari')?.focus()
                }}
                className="absolute top-1/2 right-0.5 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-ink/50 hover:bg-primary-50 hover:text-primary-700 focus-visible:outline-2 focus-visible:outline-primary-600"
              >
                <XIcon width={18} height={18} aria-hidden="true" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="flex min-h-12 shrink-0 items-center gap-1.5 rounded-xl bg-primary-600 px-4 py-2.5 font-display text-base font-extrabold text-white shadow-soft hover:bg-primary-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
          >
            <SearchIcon width={18} height={18} />
            Cari
          </button>
        </div>
      </form>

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
          {tampil.length === 0 ? (
            <Card className="flex items-start gap-3">
              <InfoIcon
                width={22}
                height={22}
                className="mt-0.5 shrink-0 text-primary-600"
                aria-hidden="true"
              />
              <p className="text-base leading-relaxed text-ink/80">
                Tidak ada jabatan yang cocok dengan &ldquo;{kataKunci}
                &rdquo;. Coba kata kunci yang lebih pendek ya.
              </p>
            </Card>
          ) : (
            <>
              {/* Teks rentang hasil (v2.28, gaya halaman Formasi). */}
              <p className="text-sm font-bold text-ink/60" role="status">
                {kataKunci
                  ? `Menampilkan ${awalRentang}–${akhirRentang} dari ${tampil.length} jabatan untuk kata kunci "${kataKunci}"`
                  : `Menampilkan ${awalRentang}–${akhirRentang} dari ${tampil.length} jabatan`}
              </p>

              <div className="flex flex-col gap-3">
                {potongan.map((jabatan) => (
                  <JabatanCard
                    key={jabatan.nama}
                    jabatan={jabatan}
                    onBuka={() => setPilihan(jabatan)}
                  />
                ))}
              </div>

              <nav
                aria-label="Navigasi halaman daftar jabatan"
                className="flex flex-col gap-2"
              >
                <p
                  className="text-center text-sm font-bold text-ink/60"
                  role="status"
                >
                  Halaman {halamanAman} dari {totalHalaman}
                </p>
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={halamanAman <= 1}
                    onClick={() =>
                      setHalaman((h) => Math.max(1, Math.min(h, totalHalaman) - 1))
                    }
                    className="flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm font-extrabold text-ink/70 shadow-soft hover:border-primary-300 hover:text-primary-700 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-line disabled:hover:text-ink/70"
                  >
                    <ChevronRightIcon
                      width={18}
                      height={18}
                      aria-hidden="true"
                      className="rotate-180"
                    />
                    Sebelumnya
                  </button>
                  <button
                    type="button"
                    disabled={halamanAman >= totalHalaman}
                    onClick={() =>
                      setHalaman((h) =>
                        Math.min(totalHalaman, Math.min(h, totalHalaman) + 1),
                      )
                    }
                    className="flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm font-extrabold text-ink/70 shadow-soft hover:border-primary-300 hover:text-primary-700 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-line disabled:hover:text-ink/70"
                  >
                    Berikutnya
                    <ChevronRightIcon
                      width={18}
                      height={18}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </nav>
            </>
          )}

          <p className="flex items-center gap-2 text-xs leading-relaxed text-ink/50">
            <Badge tone="amber">2024</Badge>
            Sumber: Lampiran Surat Menteri PANRB Nomor
            B/5457/M.SM.01.00/2024, Materi Pokok Soal SKB dengan CAT
            CPNS Tahun Anggaran 2024.
          </p>
        </>
      )}

      {pilihan && (
        <ModalMateriPokok
          jabatan={pilihan}
          onTutup={() => setPilihan(null)}
        />
      )}
    </div>
  )
}
