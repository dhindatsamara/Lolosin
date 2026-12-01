import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuthUser } from '../lib/auth'
import { getAdminStatus, type AdminStatus } from '../lib/admin'
import {
  ORIGINAL_PASSING,
  SIMULASI_TIME_LIMIT_MINUTES,
  SIMULASI_TOTAL_QUESTIONS,
} from '../lib/quiz'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { StickyBackButton } from '../components/belajar/StickyBackButton'
import { ClockIcon, TrophyIcon } from '../components/icons'

/**
 * Halaman Simulasi CAT khusus admin (v2.15.13, permintaan Dhinda
 * 28 Nov 2026): simulasi CAT lengkap 110 soal yang bisa diulang
 * kapan aja tanpa batas, di luar jendela Tryout Akbar, supaya admin
 * bisa latihan lebih banyak dengan suasana ujian beneran.
 *
 * Guard: halaman ini hanya untuk akun admin (profiles.is_admin,
 * migrasi 009). Non-admin dan tamu langsung diarahkan pergi ke
 * halaman Tryout begitu statusnya jelas. User biasa tidak berubah
 * sama sekali: simulasi 110 soal mereka tetap Tryout Akbar mingguan.
 *
 * Hasil tersimpan dengan mode 'simulasi' (bukan 'full'), jadi:
 * - tidak masuk papan peringkat dan pengumuman pemenang Akbar
 *   (semua query itu menyaring mode 'full'),
 * - tidak mengurangi jatah gratis Tryout Akbar,
 * - pembahasan per soal langsung terbuka di halaman hasil, tanpa
 *   menunggu Senin seperti Akbar untuk user gratis.
 *
 * Tombol mulai memakai alur yang sama seperti Tryout Akbar:
 * diarahkan ke halaman Tryout dengan state startMode 'simulasi',
 * lalu halaman Tryout membuka modal konfirmasi (dengan cek admin
 * ulang) dan menjalankan sesi 110 soal / 100 menit.
 */
export function SimulasiCatPage() {
  const navigate = useNavigate()
  const { user, loading: authLoading } = useAuthUser()
  const [adminStatus, setAdminStatus] = useState<AdminStatus | null>(null)

  useEffect(() => {
    if (!user) {
      setAdminStatus(null)
      return
    }
    let cancelled = false
    void getAdminStatus(user.id).then((status) => {
      if (!cancelled) setAdminStatus(status)
    })
    return () => {
      cancelled = true
    }
  }, [user])

  // Status belum jelas: tampilkan kartu memuat, jangan arahkan dulu.
  const checking = authLoading || (user !== null && adminStatus === null)
  if (checking) {
    return (
      <div className="flex flex-col gap-5">
        <StickyBackButton to="/tryout" />
        <Card className="p-6 text-center">
          <p className="text-sm font-medium text-ink/60">
            Memeriksa akses...
          </p>
        </Card>
      </div>
    )
  }

  // Bukan admin (atau belum login): arahkan pergi.
  if (!user || adminStatus?.isAdmin !== true) {
    return <Navigate to="/tryout" replace />
  }

  function handleStart() {
    navigate('/tryout', { state: { startMode: 'simulasi' } })
  }

  return (
    <div className="flex flex-col gap-5">
      <StickyBackButton to="/tryout" />

      <header>
        <p className="kicker">latihan khusus admin</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold">
          Simulasi CAT
        </h1>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink/60">
          Simulasi CAT lengkap {SIMULASI_TOTAL_QUESTIONS} soal buat
          latihanmu sendiri, kapan aja dan bisa diulang tanpa batas.
          Ini di luar Tryout Akbar, jadi hasilnya tidak masuk papan
          peringkat dan tidak mengurangi jatah Akbar siapa pun.
        </p>
      </header>

      <Card className="border-primary-200 bg-primary-50">
        <div className="flex flex-col gap-4">
          <div>
            <p className="flex items-center gap-2 text-sm font-extrabold">
              <ClockIcon width={18} height={18} className="text-primary-700" />
              {SIMULASI_TOTAL_QUESTIONS} soal · {SIMULASI_TIME_LIMIT_MINUTES}{' '}
              menit
            </p>
            <p className="mt-1 text-xs leading-relaxed font-medium text-ink/60">
              TWK 30 soal, TIU 35 soal, TKP 45 soal. Passing grade asli
              KepmenPANRB 674/2026: TWK {ORIGINAL_PASSING.TWK}, TIU{' '}
              {ORIGINAL_PASSING.TIU}, TKP {ORIGINAL_PASSING.TKP}. Skor,
              prediksi lulus, dan pembahasan tiap soal langsung tampil
              setelah selesai.
            </p>
          </div>
          <Button size="lg" fullWidth onClick={handleStart}>
            <TrophyIcon width={18} height={18} />
            Mulai Simulasi CAT
          </Button>
        </div>
      </Card>

      <p className="text-center text-xs font-medium text-ink/60">
        Berubah pikiran?{' '}
        <Link
          to="/tryout-akbar"
          className="font-bold text-primary-700 hover:underline"
        >
          Ke Tryout Akbar
        </Link>{' '}
        buat ikut event mingguan bareng peserta lain.
      </p>
    </div>
  )
}
