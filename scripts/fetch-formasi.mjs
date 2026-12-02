#!/usr/bin/env node
/**
 * fetch-formasi.mjs — ambil data formasi resmi dari portal SSCASN (BKN)
 * dan petakan ke skema menu Formasi Lolosin.
 *
 * SUMBER (satu-satunya, resmi):
 *   Halaman publik "Daftar Formasi" SSCASN — https://sscasn.bkn.go.id/daftar-formasi/
 *   Halaman itu sendiri mengambil seluruh datanya dari satu endpoint JSON.
 *   PERUBAHAN 1 Des 2026 18:47 WITA: endpoint lama
 *     GET https://api-rekrutmen.bkn.go.id/portal/api/spf
 *   kini menjawab 404; BKN pindah ke endpoint per-event:
 *     GET https://api-rekrutmen.bkn.go.id/portal/api/spf/<event_id>
 *   Skrip mencoba endpoint per-event dulu (event id bawaan di bawah,
 *   bisa di-override lewat --event / ENV BKN_EVENT_ID), lalu jatuh
 *   kembali ke endpoint lama bila masih hidup. Bila keduanya gagal:
 *   keluar kode 2, tanpa menimpa data apa pun.
 *   (Respons per-event bentuknya sama: { status, error: false,
 *    message, data: [...] } — seluruh formasi event itu, tanpa
 *    paginasi. Server menolak koneksi tanpa header mirip browser —
 *    skrip ini mengirim User-Agent + Origin + Referer situs SSCASN.)
 *
 * CARA PAKAI:
 *   node fetch-formasi.mjs
 *     Ambil data terbaru, simpan mentahnya ke arsip
 *     ~/workspace/cpns/formasi-2026/raw/, saring event CPNS, petakan,
 *     lalu tulis JSON aplikasi + ekstrak Kemenkeu. Bila event CPNS
 *     belum tayang, skrip berhenti dengan kode 2 dan TIDAK menimpa
 *     file aplikasi (hanya arsip mentah + berkas ekstrak berstatus
 *     "belum terbit" yang ditulis).
 *   node fetch-formasi.mjs --uji <file-mentah.json>
 *     Mode uji pemetaan: petakan SEMUA baris dari berkas mentah yang
 *     sudah diunduh (apa pun event-nya) untuk membuktikan pemetaan
 *     bekerja di atas struktur API asli. Hasil uji ditulis ke lokasi
 *     yang sama dengan mode normal (lihat --out-app); arahkan dengan
 *     --out-app bila tidak ingin menimpa data aplikasi.
 *   node fetch-formasi.mjs --event <event_id>
 *     Pakai event id lain untuk endpoint per-event (bawaan event CPNS
 *     2026 di bawah; bisa juga lewat ENV BKN_EVENT_ID).
 *   node fetch-formasi.mjs --out-app <dir>
 *     Tentukan sendiri direktori data aplikasi (bawaan: bila skrip
 *     berada di <repo>/scripts/, <repo>/src/data; selain itu
 *     ~/workspace/cpns/formasi-2026). Chunk ditulis ke <dir>/formasi/
 *     dan manifes ke <dir>/formasi-index.json.
 *
 * KELUARAN:
 *   - Arsip mentah:  ~/workspace/cpns/formasi-2026/raw/spf-<waktu>.json
 *   - JSON aplikasi: array Formasi sesuai src/data/formasi-contoh.ts
 *     (satu objek aplikasi per baris resmi; kualifikasi berupa array
 *     string, satu elemen per alternatif pendidikan — lihat
 *     petakanFormasi), ditulis sebagai beberapa berkas chunk
 *     src/data/formasi/formasi-2026-<nn>.json (tiap berkas maks
 *     ±3 MB, di bawah batas praktis push per berkas) plus manifes
 *     src/data/formasi-index.json berisi daftar instansi, total
 *     baris, total kuota, dan daftar berkas chunk. Loader
 *     src/data/formasi.ts menggabungkan semua chunk; tanpa chunk,
 *     aplikasi jatuh ke data contoh.
 *   - Ekstrak Kemenkeu: ~/workspace/cpns/formasi-2026/kemenkeu-extract.json
 *     (1) formasi yang menerima S1 Teknik Informatika,
 *     (2) formasi IT berkaitan data,
 *     (3) formasi jalur khusus (termasuk cum laude) per jenis_formasi.
 *
 * SUPLEMEN PDF RESMI:
 *   Bila berkas ~/workspace/cpns/formasi-2026/suplemen-pdf-raw.json ada,
 *   barisnya (format mentah yang sama dengan baris API, hasil parse PDF
 *   pengumuman resmi instansi) digabungkan SETELAH saringan event CPNS
 *   dan SEBELUM pemetaan. Baris API ditandai sumber "api", baris
 *   suplemen sumber "pdf-resmi"; tanda itu diteruskan ke baris aplikasi.
 *   Suplemen hanya untuk instansi yang BELUM tayang di API: baris
 *   suplemen yang instansinya sudah ada di API dilewati otomatis.
 */

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/** Endpoint lama (seluruh event sekaligus). Per 1 Des 2026 18:47 WITA
 * endpoint ini menjawab 404 — BKN pindah ke endpoint per-event
 * (lihat header). Skrip mencoba endpoint per-event dulu, lalu jatuh
 * kembali ke endpoint lama bila masih hidup. Bila keduanya gagal:
 * keluar kode 2, tanpa menimpa data apa pun. */
const ENDPOINT_LAMA = 'https://api-rekrutmen.bkn.go.id/portal/api/spf'
const endpointEvent = (eventId) => `${ENDPOINT_LAMA}/${eventId}`
/** Event CPNS 2026 yang aktif (diambil langsung 1 Des 2026 18:47 WITA:
 * 22 instansi, 21.429 baris, kuota 132.498; arsip mentah di
 * ~/workspace/cpns/formasi-2026/raw/spf-20261201-1847-event.json).
 * Bisa di-override lewat argumen --event <id> atau ENV BKN_EVENT_ID. */
const EVENT_ID_CPNS =
  process.env.BKN_EVENT_ID ?? '01a1f6d0-b9de-7098-8ffc-ea929f5ad285'
const DIR_ARSIP = path.join(homedir(), 'workspace', 'cpns', 'formasi-2026')
const DIR_SCRIPT = path.dirname(fileURLToPath(import.meta.url))

const HEADER_BROWSER = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  Origin: 'https://sscasn.bkn.go.id',
  Referer: 'https://sscasn.bkn.go.id/daftar-formasi/',
}

const BERKAS_SUPLEMEN = path.join(DIR_ARSIP, 'suplemen-pdf-raw.json')

/* ------------------------------------------------------------------ */
/* Pemetaan provinsi                                                   */
/* ------------------------------------------------------------------ */

const PROVINSI = [
  'Aceh',
  'Sumatera Utara',
  'Sumatera Barat',
  'Riau',
  'Kepulauan Riau',
  'Jambi',
  'Sumatera Selatan',
  'Kepulauan Bangka Belitung',
  'Bengkulu',
  'Lampung',
  'Banten',
  'DKI Jakarta',
  'Jawa Barat',
  'Jawa Tengah',
  'DI Yogyakarta',
  'Jawa Timur',
  'Bali',
  'Nusa Tenggara Barat',
  'Nusa Tenggara Timur',
  'Kalimantan Barat',
  'Kalimantan Tengah',
  'Kalimantan Selatan',
  'Kalimantan Timur',
  'Kalimantan Utara',
  'Sulawesi Utara',
  'Gorontalo',
  'Sulawesi Tengah',
  'Sulawesi Barat',
  'Sulawesi Selatan',
  'Sulawesi Tenggara',
  'Maluku',
  'Maluku Utara',
  'Papua',
  'Papua Barat',
  'Papua Barat Daya',
  'Papua Tengah',
  'Papua Pegunungan',
  'Papua Selatan',
]

/**
 * Kamus "Kab./Kota X" -> provinsi. Diisi dari lokasi yang benar-benar
 * muncul di data SSCASN (dicakup: seluruh 163 lokasi unik per
 * 26 Nov 2026) ditambah kota-kota besar/kabupaten yang lazim muncul.
 * Lokasi yang tidak dikenal TIDAK ditebak: provinsinya "Lainnya" dan
 * skrip melaporkan daftarnya supaya kamus bisa dilengkapi.
 */
const KAB_KOTA_KE_PROVINSI = {
  'kab. aceh besar': 'Aceh',
  'kab. aceh selatan': 'Aceh',
  'kab. aceh singkil': 'Aceh',
  'kab. bireuen': 'Aceh',
  'kab. nagan raya': 'Aceh',
  'kab. pidie jaya': 'Aceh',
  'kota banda aceh': 'Aceh',
  'kota lhokseumawe': 'Aceh',
  'kota subulussalam': 'Aceh',
  'kab. deli serdang': 'Sumatera Utara',
  'kab. serdang bedagai': 'Sumatera Utara',
  'kab. tapanuli selatan': 'Sumatera Utara',
  'kota binjai': 'Sumatera Utara',
  'kota medan': 'Sumatera Utara',
  'kota padang sidimpuan': 'Sumatera Utara',
  'kota tebing tinggi': 'Sumatera Utara',
  'kab. dharmasraya': 'Sumatera Barat',
  'kab. solok': 'Sumatera Barat',
  'kota bukittinggi': 'Sumatera Barat',
  'kota padang': 'Sumatera Barat',
  'kota pariaman': 'Sumatera Barat',
  'kota payakumbuh': 'Sumatera Barat',
  'kota sawahlunto': 'Sumatera Barat',
  'kota solok': 'Sumatera Barat',
  'kab. kuantan singingi': 'Riau',
  'kab. rokan hilir': 'Riau',
  'kota dumai': 'Riau',
  'kota pekanbaru': 'Riau',
  'kab. kepulauan anambas': 'Kepulauan Riau',
  'kab. natuna': 'Kepulauan Riau',
  'kota tanjungpinang': 'Kepulauan Riau',
  'kab. tanjung jabung timur': 'Jambi',
  'kota jambi': 'Jambi',
  'kab. empat lawang': 'Sumatera Selatan',
  'kab. ogan ilir': 'Sumatera Selatan',
  'kab. ogan komering ilir': 'Sumatera Selatan',
  'kab. ogan komering ulu': 'Sumatera Selatan',
  'kota lubuklinggau': 'Sumatera Selatan',
  'kota pagar alam': 'Sumatera Selatan',
  'kota palembang': 'Sumatera Selatan',
  'kota prabumulih': 'Sumatera Selatan',
  'kab. kaur': 'Bengkulu',
  'kota bengkulu': 'Bengkulu',
  'kab. lampung selatan': 'Lampung',
  'kab. lampung timur': 'Lampung',
  'kota bandar lampung': 'Lampung',
  'kota metro': 'Lampung',
  'kab. lebak': 'Banten',
  'kab. pandeglang': 'Banten',
  'kab. serang': 'Banten',
  'kab. tangerang': 'Banten',
  'kota cilegon': 'Banten',
  'kota serang': 'Banten',
  'kota tangerang': 'Banten',
  'kota tangerang selatan': 'Banten',
  'kab. kepulauan seribu': 'DKI Jakarta',
  'kota jakarta barat': 'DKI Jakarta',
  'kota jakarta pusat': 'DKI Jakarta',
  'kota jakarta selatan': 'DKI Jakarta',
  'kota jakarta timur': 'DKI Jakarta',
  'kota jakarta utara': 'DKI Jakarta',
  'jakarta': 'DKI Jakarta',
  'kab. bandung': 'Jawa Barat',
  'kab. bandung barat': 'Jawa Barat',
  'kab. bekasi': 'Jawa Barat',
  'kab. bogor': 'Jawa Barat',
  'kab. cirebon': 'Jawa Barat',
  'kab. garut': 'Jawa Barat',
  'kab. indramayu': 'Jawa Barat',
  'kab. kuningan': 'Jawa Barat',
  'kab. majalengka': 'Jawa Barat',
  'kab. sukabumi': 'Jawa Barat',
  'kab. sumedang': 'Jawa Barat',
  'kab. tasikmalaya': 'Jawa Barat',
  'kota bandung': 'Jawa Barat',
  'kota banjar': 'Jawa Barat',
  'kota bekasi': 'Jawa Barat',
  'kota bogor': 'Jawa Barat',
  'kota cimahi': 'Jawa Barat',
  'kota cirebon': 'Jawa Barat',
  'kota depok': 'Jawa Barat',
  'kota sukabumi': 'Jawa Barat',
  'kota tasikmalaya': 'Jawa Barat',
  'kab. banjarnegara': 'Jawa Tengah',
  'kab. banyumas': 'Jawa Tengah',
  'kab. blora': 'Jawa Tengah',
  'kab. brebes': 'Jawa Tengah',
  'kab. cilacap': 'Jawa Tengah',
  'kab. jepara': 'Jawa Tengah',
  'kab. kebumen': 'Jawa Tengah',
  'kab. magelang': 'Jawa Tengah',
  'kab. pati': 'Jawa Tengah',
  'kab. rembang': 'Jawa Tengah',
  'kab. sragen': 'Jawa Tengah',
  'kab. sukoharjo': 'Jawa Tengah',
  'kab. temanggung': 'Jawa Tengah',
  'kab. wonosobo': 'Jawa Tengah',
  'kota magelang': 'Jawa Tengah',
  'kota pekalongan': 'Jawa Tengah',
  'kota salatiga': 'Jawa Tengah',
  'kota semarang': 'Jawa Tengah',
  'kota surakarta': 'Jawa Tengah',
  'kota tegal': 'Jawa Tengah',
  'kab. bantul': 'DI Yogyakarta',
  'kab. kulon progo': 'DI Yogyakarta',
  'kab. sleman': 'DI Yogyakarta',
  'kota yogyakarta': 'DI Yogyakarta',
  'kab. bangkalan': 'Jawa Timur',
  'kab. banyuwangi': 'Jawa Timur',
  'kab. bojonegoro': 'Jawa Timur',
  'kab. gresik': 'Jawa Timur',
  'kab. jember': 'Jawa Timur',
  'kab. jombang': 'Jawa Timur',
  'kab. kediri': 'Jawa Timur',
  'kab. lamongan': 'Jawa Timur',
  'kab. madiun': 'Jawa Timur',
  'kab. malang': 'Jawa Timur',
  'kab. mojokerto': 'Jawa Timur',
  'kab. nganjuk': 'Jawa Timur',
  'kab. ngawi': 'Jawa Timur',
  'kab. pacitan': 'Jawa Timur',
  'kab. pamekasan': 'Jawa Timur',
  'kab. pasuruan': 'Jawa Timur',
  'kab. ponorogo': 'Jawa Timur',
  'kab. probolinggo': 'Jawa Timur',
  'kab. sampang': 'Jawa Timur',
  'kab. sumenep': 'Jawa Timur',
  'kab. trenggalek': 'Jawa Timur',
  'kab. tuban': 'Jawa Timur',
  'kota batu': 'Jawa Timur',
  'kota blitar': 'Jawa Timur',
  'kota kediri': 'Jawa Timur',
  'kota madiun': 'Jawa Timur',
  'kota malang': 'Jawa Timur',
  'kota mojokerto': 'Jawa Timur',
  'kota pasuruan': 'Jawa Timur',
  'kota probolinggo': 'Jawa Timur',
  'kota surabaya': 'Jawa Timur',
  'kab. tabanan': 'Bali',
  'kota denpasar': 'Bali',
  'kab. lombok barat': 'Nusa Tenggara Barat',
  'kab. lombok timur': 'Nusa Tenggara Barat',
  'kab. lombok utara': 'Nusa Tenggara Barat',
  'kab. sumbawa': 'Nusa Tenggara Barat',
  'kota bima': 'Nusa Tenggara Barat',
  'kota mataram': 'Nusa Tenggara Barat',
  'kab. kupang': 'Nusa Tenggara Timur',
  'kota kupang': 'Nusa Tenggara Timur',
  'kab. ketapang': 'Kalimantan Barat',
  'kota pontianak': 'Kalimantan Barat',
  'kota singkawang': 'Kalimantan Barat',
  'kab. gunung mas': 'Kalimantan Tengah',
  'kab. katingan': 'Kalimantan Tengah',
  'kab. kotawaringin timur': 'Kalimantan Tengah',
  'kota palangka raya': 'Kalimantan Tengah',
  'kab. barito kuala': 'Kalimantan Selatan',
  'kab. tanah bumbu': 'Kalimantan Selatan',
  'kota banjarbaru': 'Kalimantan Selatan',
  'kota banjarmasin': 'Kalimantan Selatan',
  'kota balikpapan': 'Kalimantan Timur',
  'kota bontang': 'Kalimantan Timur',
  'kota samarinda': 'Kalimantan Timur',
  'kota tarakan': 'Kalimantan Utara',
  'kab. minahasa': 'Sulawesi Utara',
  'kota bitung': 'Sulawesi Utara',
  'kota kotamobagu': 'Sulawesi Utara',
  'kota manado': 'Sulawesi Utara',
  'kota tomohon': 'Sulawesi Utara',
  'kab. boalemo': 'Gorontalo',
  'kota gorontalo': 'Gorontalo',
  'kab. sigi': 'Sulawesi Tengah',
  'kab. tojo una-una': 'Sulawesi Tengah',
  'kota palu': 'Sulawesi Tengah',
  'kab. mamuju': 'Sulawesi Barat',
  'kab. polewali mandar': 'Sulawesi Barat',
  'kab. barru': 'Sulawesi Selatan',
  'kab. bone': 'Sulawesi Selatan',
  'kab. gowa': 'Sulawesi Selatan',
  'kab. luwu utara': 'Sulawesi Selatan',
  'kab. pangkajene kepulauan': 'Sulawesi Selatan',
  'kab. sidenreng rappang': 'Sulawesi Selatan',
  'kab. sinjai': 'Sulawesi Selatan',
  'kab. soppeng': 'Sulawesi Selatan',
  'kab. takalar': 'Sulawesi Selatan',
  'kab. tana toraja': 'Sulawesi Selatan',
  'kab. wajo': 'Sulawesi Selatan',
  'kota makassar': 'Sulawesi Selatan',
  'kota palopo': 'Sulawesi Selatan',
  'kota parepare': 'Sulawesi Selatan',
  'kab. buton tengah': 'Sulawesi Tenggara',
  'kota bau-bau': 'Sulawesi Tenggara',
  'kota kendari': 'Sulawesi Tenggara',
  'kab. maluku tengah': 'Maluku',
  'kota ambon': 'Maluku',
  'kota tual': 'Maluku',
  'kab. halmahera barat': 'Maluku Utara',
  'kab. halmahera utara': 'Maluku Utara',
  'kota ternate': 'Maluku Utara',
  'kota tidore kepulauan': 'Maluku Utara',
  'kab. biak numfor': 'Papua',
  'kab. jayapura': 'Papua',
  'kab. sarmi': 'Papua',
  'kota jayapura': 'Papua',
  'kab. manokwari': 'Papua Barat',
  'kab. merauke': 'Papua Selatan',
  'kab. mimika': 'Papua Tengah',
  'kota sorong': 'Papua Barat Daya',
}

const PROVINSI_NORM = new Map(
  PROVINSI.map((p) => [p.toLowerCase(), p]),
)

/** Singkatan/nama unit POLDA -> provinsi. Nama Polda = nama provinsi.
 *  Kunci multi-kata WAJIB dicocokkan terpanjang dulu ("PAPUA BARAT DAYA"
 *  bukan "PAPUA") — lihat dokumen ini §2. */
const POLDA_KE_PROVINSI = {
  ACEH: 'Aceh',
  SUMUT: 'Sumatera Utara',
  SUMBAR: 'Sumatera Barat',
  RIAU: 'Riau',
  KEPRI: 'Kepulauan Riau',
  JAMBI: 'Jambi',
  SUMSEL: 'Sumatera Selatan',
  BABEL: 'Kepulauan Bangka Belitung',
  BENGKULU: 'Bengkulu',
  LAMPUNG: 'Lampung',
  BANTEN: 'Banten',
  'METRO JAYA': 'DKI Jakarta',
  JABAR: 'Jawa Barat',
  JATENG: 'Jawa Tengah',
  DIY: 'DI Yogyakarta',
  JATIM: 'Jawa Timur',
  BALI: 'Bali',
  NTB: 'Nusa Tenggara Barat',
  NTT: 'Nusa Tenggara Timur',
  KALBAR: 'Kalimantan Barat',
  KALTENG: 'Kalimantan Tengah',
  KALSEL: 'Kalimantan Selatan',
  KALTIM: 'Kalimantan Timur',
  KALTARA: 'Kalimantan Utara',
  SULUT: 'Sulawesi Utara',
  GORONTALO: 'Gorontalo',
  SULTENG: 'Sulawesi Tengah',
  SULBAR: 'Sulawesi Barat',
  SULSEL: 'Sulawesi Selatan',
  SULTRA: 'Sulawesi Tenggara',
  MALUKU: 'Maluku',
  MALUT: 'Maluku Utara',
  PAPUA: 'Papua',
  'PAPUA BARAT': 'Papua Barat',
  'PAPUA BARAT DAYA': 'Papua Barat Daya',
  'PAPUA TENGAH': 'Papua Tengah',
  'PAPUA PEGUNUNGAN': 'Papua Pegunungan',
  'PAPUA SELATAN': 'Papua Selatan',
  'JAWA BARAT': 'Jawa Barat',
  'JAWA TENGAH': 'Jawa Tengah',
  'JAWA TIMUR': 'Jawa Timur',
  'SUMATERA UTARA': 'Sumatera Utara',
  'SUMATERA BARAT': 'Sumatera Barat',
  'SUMATERA SELATAN': 'Sumatera Selatan',
  'KALIMANTAN BARAT': 'Kalimantan Barat',
  'KALIMANTAN TENGAH': 'Kalimantan Tengah',
  'KALIMANTAN SELATAN': 'Kalimantan Selatan',
  'KALIMANTAN TIMUR': 'Kalimantan Timur',
  'KALIMANTAN UTARA': 'Kalimantan Utara',
  'SULAWESI UTARA': 'Sulawesi Utara',
  'SULAWESI TENGAH': 'Sulawesi Tengah',
  'SULAWESI BARAT': 'Sulawesi Barat',
  'SULAWESI SELATAN': 'Sulawesi Selatan',
  'SULAWESI TENGGARA': 'Sulawesi Tenggara',
  'NUSA TENGGARA BARAT': 'Nusa Tenggara Barat',
  'NUSA TENGGARA TIMUR': 'Nusa Tenggara Timur',
  'KEPULAUAN RIAU': 'Kepulauan Riau',
  'KEPULAUAN BANGKA BELITUNG': 'Kepulauan Bangka Belitung',
  'DI YOGYAKARTA': 'DI Yogyakarta',
  'DKI JAKARTA': 'DKI Jakarta',
}

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const PROVINSI_TERPANJANG_DULU = [...PROVINSI].sort((a, b) => b.length - a.length)
const KAB_KOTA_TERPANJANG_DULU = Object.entries(KAB_KOTA_KE_PROVINSI).sort((a, b) => b[0].length - a[0].length)

function provinsiDariLokasi(lokasi, takTerpetakan) {
  const mentah = String(lokasi ?? '').trim()
  if (!mentah) return 'Lainnya'
  const segmen = mentah.split('|').map((s) => s.trim()).filter(Boolean)
  // 1) Tiap segmen dicoba aturan lama (kamus Kab./Kota, "Prov. X", nama provinsi utuh).
  for (const seg of segmen) {
    const kunci = seg.toLowerCase().replace(/\s+/g, ' ')
    const dariKamus = KAB_KOTA_KE_PROVINSI[kunci]
    if (dariKamus) return dariKamus
    const polaProv = seg.match(/^(?:prov\.?|provinsi)\s+(.+)$/i)
    if (polaProv) {
      const cocok = PROVINSI_NORM.get(polaProv[1].trim().toLowerCase())
      if (cocok) return cocok
    }
    const cocokLangsung = PROVINSI_NORM.get(kunci)
    if (cocokLangsung) return cocokLangsung
  }
  // 2) "POLDA X" di segmen mana pun, nama terpanjang dulu.
  for (const seg of segmen) {
    const polda = seg.match(/\bPOLDA\b\s+(.+)$/i)
    if (!polda) continue
    const kata = polda[1].trim().toUpperCase().split(/\s+/)
    for (let n = kata.length; n >= 1; n -= 1) {
      const cocok = POLDA_KE_PROVINSI[kata.slice(0, n).join(' ')]
      if (cocok) return cocok
    }
  }
  // 3) Nama provinsi / "Jakarta" / nama kab-kota sebagai kata di teks,
  //    TAPI bukan pada segmen daftar regional multi-provinsi
  //    ("Regional Jawa", "Regional Sulawesi, Maluku, Papua, Bali, ...").
  const geo = segmen.filter((s) => !/\bregional\b/i.test(s))
  const teksGeo = geo.join(' | ').toLowerCase()
  for (const prov of PROVINSI_TERPANJANG_DULU) {
    if (new RegExp(`\\b${escapeRegExp(prov.toLowerCase())}\\b`).test(teksGeo)) return prov
  }
  if (/\bjakarta\b/.test(teksGeo)) return 'DKI Jakarta'
  for (const [kunci, prov] of KAB_KOTA_TERPANJANG_DULU) {
    if (new RegExp(`\\b${escapeRegExp(kunci)}\\b`).test(teksGeo)) return prov
  }
  takTerpetakan.add(mentah)
  return 'Lainnya'
}

/* ------------------------------------------------------------------ */
/* Pemetaan skema                                                      */
/* ------------------------------------------------------------------ */

/** Samakan gaya penulisan jenjang dengan aplikasi: "S-1" -> "S1",
 * "D-III" -> "D3", "D-IV" -> "D4". Nama jurusan dibiarkan apa adanya
 * (huruf besar dari sumber) supaya tidak merusak singkatan. */
function normalisasiKualifikasi(teks) {
  return String(teks)
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/^S-1\b/i, 'S1')
    .replace(/^S-2\b/i, 'S2')
    .replace(/^S-3\b/i, 'S3')
    .replace(/^D-IV\b/i, 'D4')
    .replace(/^D-III\b/i, 'D3')
    .replace(/^D-II\b/i, 'D2')
    .replace(/^D-I\b/i, 'D1')
}

/** Pisah daftar alternatif kualifikasi. Pemisahnya tidak seragam
 * antar instansi: kebanyakan memakai " / ", tetapi BPKP memakai
 * " | " (terverifikasi dari data mentah 28 Nov 2026), jadi keduanya
 * harus dikenali, kalau tidak baris BPKP tidak terpisah per prodi. */
function pisahAlternatifPendidikan(teks) {
  return String(teks)
    .split(/[/|]/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Alternatif kualifikasi dari satu baris resmi: nama_pendidikan bisa
 * berisi beberapa kualifikasi dipisah " / " atau " | ". */
function alternatifPendidikan(baris) {
  const sumber =
    baris.nama_pendidikan ?? baris.group_pendidikan ?? null
  if (!sumber) return ['Lihat pengumuman resmi di SSCASN']
  const daftar = pisahAlternatifPendidikan(sumber)
  return daftar.length > 0
    ? daftar
    : ['Lihat pengumuman resmi di SSCASN']
}

function jenisInstansiDari(instansi) {
  return /^Pemerintah\s+(Provinsi|Kabupaten|Kota)\b/i.test(
    String(instansi ?? ''),
  )
    ? 'daerah'
    : 'pusat'
}

/**
 * Petakan baris resmi -> objek aplikasi (skema Formasi di
 * src/data/formasi-contoh.ts). Satu baris resmi menjadi SATU objek
 * aplikasi (restruktur v2.17): kualifikasi menjadi array string,
 * satu elemen per alternatif pendidikan hasil pemisahan, dan kuota
 * adalah kuota baris resmi itu sendiri (tidak dibagi, dijumlah,
 * atau dirata-rata lintas baris). Id memakai id baris resmi apa
 * adanya, tanpa sufiks per alternatif.
 * Field tanpa sumber resmi tidak dikarang: gaji dihilangkan bila
 * penghasilan_min/max kosong (filter gaji aplikasi melewatkannya
 * secara eksplisit).
 */
function petakanFormasi(barisResmi) {
  const takTerpetakan = new Set()
  const hasil = []
  let denganGaji = 0
  for (const b of barisResmi) {
    const provinsi = provinsiDariLokasi(b.lokasi_formasi, takTerpetakan)
    const barisApp = {
      id: String(b.id),
      instansi: String(b.instansi ?? ''),
      jabatan: String(b.nama_jabatan ?? ''),
      kualifikasi: alternatifPendidikan(b).map(normalisasiKualifikasi),
      unitPenempatan: String(b.lokasi_formasi ?? ''),
      kotaKab: String(b.lokasi_formasi ?? ''),
      provinsi,
      kuota: Number(b.jumlah ?? 0),
      jenisInstansi: jenisInstansiDari(b.instansi),
    }
    if (b.jenis_formasi) barisApp.jenisFormasi = String(b.jenis_formasi)
    if (b.sumber) barisApp.sumber = String(b.sumber)
    if (b.penghasilan_min != null)
      barisApp.gajiMin = Number(b.penghasilan_min)
    if (b.penghasilan_max != null)
      barisApp.gajiMax = Number(b.penghasilan_max)
    if (barisApp.gajiMin != null || barisApp.gajiMax != null)
      denganGaji += 1
    hasil.push(barisApp)
  }
  return {
    hasil,
    takTerpetakan: [...takTerpetakan],
    denganGaji,
  }
}

/* ------------------------------------------------------------------ */
/* Ekstrak Kemenkeu                                                    */
/* ------------------------------------------------------------------ */

/** Pisah "S-1 TEKNIK INFORMATIKA" -> { jenjang: "S1", jurusan: "TEKNIK
 * INFORMATIKA" } (tanda hubung jenjang diabaikan, mengikuti logika
 * pencocokan halaman resmi SSCASN). */
function uraiPendidikan(teks) {
  const t = String(teks).trim().toUpperCase().replace(/\s+/g, ' ')
  const spasi = t.indexOf(' ')
  if (spasi === -1) return { jenjang: t.replace(/-/g, ''), jurusan: '' }
  return {
    jenjang: t.slice(0, spasi).replace(/-/g, ''),
    jurusan: t.slice(spasi + 1).trim(),
  }
}

/** Apakah satu baris resmi menerima kualifikasi target (semantik
 * halaman resmi: jenjang sama DAN jurusan sama / SEMUA JURUSAN). */
function menerimaKualifikasi(baris, target) {
  if (!baris.nama_pendidikan) return false
  const t = uraiPendidikan(target)
  return pisahAlternatifPendidikan(baris.nama_pendidikan)
    .some((alt) => {
      const a = uraiPendidikan(alt)
      return (
        a.jenjang === t.jenjang &&
        (a.jurusan === t.jurusan || a.jurusan === 'SEMUA JURUSAN')
      )
    })
}

const JURUSAN_IT_TERKAIT = [
  'INFORMATIKA',
  'SISTEM INFORMASI',
  'TEKNOLOGI INFORMASI',
  'ILMU KOMPUTER',
  'TEKNIK KOMPUTER',
  'SISTEM KOMPUTER',
  'MANAJEMEN INFORMATIKA',
  'REKAYASA PERANGKAT LUNAK',
]

function ringkasBaris(b) {
  return {
    jabatan: b.nama_jabatan ?? null,
    instansi: b.instansi ?? null,
    kualifikasi: b.nama_pendidikan ?? b.group_pendidikan ?? null,
    lokasi: b.lokasi_formasi ?? null,
    kuota: b.jumlah ?? null,
    jenisFormasi: b.jenis_formasi ?? null,
  }
}

function ekstrakKemenkeu(barisResmi) {
  // Nama instansi persis — JANGAN pakai substring "keuangan": itu ikut
  // menangkap "Badan Pemeriksa Keuangan" (BPK) dan meracuni ekstrak.
  const kemenkeu = barisResmi.filter(
    (b) => /^kementerian keuangan$/i.test(String(b.instansi ?? '').trim()),
  )
  const instansiKetemu = [
    ...new Set(kemenkeu.map((b) => b.instansi)),
  ]

  // (1) Menerima S1 Teknik Informatika (persis / semua jurusan).
  const tiPersis = kemenkeu.filter((b) =>
    menerimaKualifikasi(b, 'S1 TEKNIK INFORMATIKA'),
  )
  // (1b) Jurusan IT terkait — perlu cek manual, bukan jaminan cocok.
  const idPersis = new Set(tiPersis.map((b) => b.id))
  const tiTerkait = kemenkeu.filter((b) => {
    if (idPersis.has(b.id) || !b.nama_pendidikan) return false
    return pisahAlternatifPendidikan(b.nama_pendidikan)
      .some((alt) => {
        const a = uraiPendidikan(alt)
        return (
          (a.jenjang === 'S1' || a.jenjang === 'DIV') &&
          JURUSAN_IT_TERKAIT.includes(a.jurusan)
        )
      })
  })

  // (2) IT berkaitan data: nama jabatan menyebut data/statistik, atau
  // jabatan fungsional IT yang kualifikasinya menyebut data/statistik.
  const itData = kemenkeu.filter((b) => {
    const jabatan = String(b.nama_jabatan ?? '').toUpperCase()
    const pend = String(b.nama_pendidikan ?? '').toUpperCase()
    if (/DATA|STATISTIK/.test(jabatan)) return true
    return (
      /PRANATA KOMPUTER|PENATA KELOLA SISTEM|TEKNOLOGI INFORMASI/.test(
        jabatan,
      ) && /DATA|STATISTIK/.test(pend)
    )
  })

  // (3) Jalur khusus: semua jenis_formasi selain UMUM, disorot cum laude.
  const khusus = kemenkeu.filter(
    (b) => String(b.jenis_formasi ?? 'UMUM').toUpperCase() !== 'UMUM',
  )
  const perJenisKhusus = {}
  for (const b of khusus) {
    const k = String(b.jenis_formasi)
    perJenisKhusus[k] = (perJenisKhusus[k] ?? 0) + 1
  }
  const cumLaude = khusus.filter((b) =>
    /CUM\s*LAUDE|LULUSAN TERBAIK/i.test(String(b.jenis_formasi ?? '')),
  )

  return {
    instansiKetemu,
    jumlahBarisKemenkeu: kemenkeu.length,
    totalKuotaKemenkeu: kemenkeu.reduce(
      (s, b) => s + (Number(b.jumlah) || 0),
      0,
    ),
    menerimaS1TeknikInformatika: tiPersis.map(ringkasBaris),
    jurusanITTerkaitPerluCek: tiTerkait.map(ringkasBaris),
    itBerkaitanData: itData.map(ringkasBaris),
    jalurKhusus: {
      perJenis: perJenisKhusus,
      cumLaude: cumLaude.map(ringkasBaris),
      semuaKhusus: khusus.map(ringkasBaris),
    },
  }
}

/* ------------------------------------------------------------------ */
/* Suplemen PDF resmi                                                  */
/* ------------------------------------------------------------------ */

/** Nama instansi versi daftar resmi (mis. di FormasiPage) -> nama versi
 * API, hanya untuk uji tabrakan suplemen: suplemen TIDAK BOLEH menimpa
 * instansi yang sudah tayang di API. */
const ALIAS_INSTANSI_API = {
  'kejaksaan agung': 'kejaksaan republik indonesia',
  bpkp: 'badan pengawasan keuangan dan pembangunan',
  bpk: 'badan pemeriksa keuangan',
  bssn: 'badan siber dan sandi negara',
  'mahkamah agung': 'mahkamah agung ri',
  polri: 'kepolisian negara',
  kemenlu: 'kementerian luar negeri',
  kemenkeu: 'kementerian keuangan',
}

function normalisasiNamaInstansi(nama) {
  const n = String(nama ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
  return ALIAS_INSTANSI_API[n] ?? n
}

/** Baca suplemen-pdf-raw.json (bila ada) dan saring: hanya baris valid
 * yang instansinya BELUM ada di baris API yang lolos. Baris yang lolos
 * ditandai sumber "pdf-resmi" dan dilengkapi nama_event/jenis_pengadaan
 * CPNS supaya bentuknya sama persis dengan baris API. */
function muatSuplemenPdf(barisApi) {
  const hasil = { digabung: [], dilewati: 0 }
  if (!existsSync(BERKAS_SUPLEMEN)) return hasil
  let mentah
  try {
    mentah = JSON.parse(readFileSync(BERKAS_SUPLEMEN, 'utf8'))
  } catch {
    console.log(
      `Suplemen PDF: ${BERKAS_SUPLEMEN} tidak bisa dibaca/diurai, diabaikan.`,
    )
    return hasil
  }
  if (!Array.isArray(mentah)) {
    console.log('Suplemen PDF: isi berkas bukan array, diabaikan.')
    return hasil
  }
  const instansiApi = new Set(
    barisApi.map((b) => normalisasiNamaInstansi(b.instansi)),
  )
  for (const b of mentah) {
    if (!b || typeof b !== 'object' || !b.instansi || !b.nama_jabatan) {
      hasil.dilewati += 1
      continue
    }
    if (instansiApi.has(normalisasiNamaInstansi(b.instansi))) {
      hasil.dilewati += 1
      continue
    }
    hasil.digabung.push({
      ...b,
      sumber: 'pdf-resmi',
      nama_event: b.nama_event ?? 'Seleksi CASN Nasional 2026',
      jenis_pengadaan: b.jenis_pengadaan ?? 'CPNS',
    })
  }
  return hasil
}

/* ------------------------------------------------------------------ */
/* Penulisan chunk data aplikasi                                       */
/* ------------------------------------------------------------------ */

/** Batas ukuran satu berkas chunk (byte). Di bawah batas praktis
 * push-files per berkas (±4 MB) dengan ruang aman. */
const BATAS_BYTE_CHUNK = 3_000_000

/**
 * Tulis hasil pemetaan sebagai beberapa berkas chunk JSON di
 * <dirData>/formasi/formasi-2026-<nn>.json plus manifes
 * <dirData>/formasi-index.json. Urutan objek dipertahankan persis:
 * menggabungkan chunk menurut urutan nama menghasilkan array yang
 * sama dengan JSON monolit lama. Chunk lama dibersihkan dulu supaya
 * potongan sisa dari run sebelumnya tidak ikut termuat loader.
 */
function tulisChunkFormasi(dirData, hasil, meta) {
  const dirChunk = path.join(dirData, 'formasi')
  mkdirSync(dirChunk, { recursive: true })
  for (const nama of readdirSync(dirChunk)) {
    if (/^formasi-2026-\d+\.json$/.test(nama))
      rmSync(path.join(dirChunk, nama))
  }
  const kelompok = []
  let cur = []
  let curByte = 2 // kurung siku "[]"
  for (const baris of hasil) {
    const teks = JSON.stringify(baris, null, 1)
    // Perkiraan byte kontribusi baris di dalam array berindentasi 1:
    // teks baris + 1 spasi indent per baris teks + koma & baris baru.
    const tambahan = teks.length + teks.split('\n').length + 2
    if (cur.length > 0 && curByte + tambahan > BATAS_BYTE_CHUNK) {
      kelompok.push(cur)
      cur = []
      curByte = 2
    }
    cur.push(baris)
    curByte += tambahan
  }
  if (cur.length > 0 || kelompok.length === 0) kelompok.push(cur)
  const berkas = []
  let totalByte = 0
  kelompok.forEach((grup, i) => {
    const nama = `formasi-2026-${String(i + 1).padStart(2, '0')}.json`
    const isi = JSON.stringify(grup, null, 1)
    writeFileSync(path.join(dirChunk, nama), isi)
    berkas.push(nama)
    totalByte += Buffer.byteLength(isi)
  })
  const berkasIndex = path.join(dirData, 'formasi-index.json')
  writeFileSync(
    berkasIndex,
    JSON.stringify(
      {
        versi: 1,
        dihasilkanPada: new Date().toISOString(),
        totalBaris: hasil.length,
        totalKuota: meta.totalKuota,
        instansi: meta.daftarInstansi,
        berkas,
      },
      null,
      1,
    ),
  )
  return { berkasIndex, totalByte, jumlahChunk: berkas.length }
}

/* ------------------------------------------------------------------ */
/* Program utama                                                       */
/* ------------------------------------------------------------------ */

function kelompokEvent(barisResmi) {
  const peta = new Map()
  for (const b of barisResmi) {
    const kunci = `${b.event_id} | ${b.jenis_pengadaan}`
    if (!peta.has(kunci)) {
      peta.set(kunci, {
        event_id: b.event_id,
        nama_event: b.nama_event,
        jenis_pengadaan: b.jenis_pengadaan,
        baris: 0,
        kuota: 0,
      })
    }
    const g = peta.get(kunci)
    g.baris += 1
    g.kuota += Number(b.jumlah) || 0
  }
  return [...peta.values()]
}

function adalahCpns(baris) {
  return (
    String(baris.jenis_pengadaan ?? '').toUpperCase() === 'CPNS' ||
    /CPNS/i.test(String(baris.nama_event ?? ''))
  )
}

function stempelWaktu(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

/**
 * Ambil data dari API BKN: coba endpoint per-event dulu, lalu jatuh
 * kembali ke endpoint lama. Mengembalikan { data, sumber } dengan
 * sumber = URL yang akhirnya dipakai. Bila keduanya gagal, lempar
 * Error berkode keluar 2 (main() memakainya sebagai kode exit) —
 * pemanggil tidak boleh menulis apa pun dalam keadaan ini.
 */
async function ambilDariApi(eventId) {
  const percobaan = [
    { label: `per-event ${eventId}`, url: endpointEvent(eventId) },
    { label: 'lama (seluruh event)', url: ENDPOINT_LAMA },
  ]
  let gagalTerakhir = null
  for (const { label, url } of percobaan) {
    try {
      const respons = await fetch(url, { headers: HEADER_BROWSER })
      if (!respons.ok)
        throw new Error(`HTTP ${respons.status} dari ${url}`)
      const json = await respons.json()
      if (!json || json.error !== false || !Array.isArray(json.data))
        throw new Error(
          `Bentuk respons tidak dikenal: ${JSON.stringify(json).slice(0, 200)}`,
        )
      console.log(`Endpoint dipakai: ${label} — ${url}`)
      return { data: json.data, sumber: url }
    } catch (e) {
      console.log(
        `Endpoint ${label} gagal: ${e.message} — mencoba berikutnya...`,
      )
      gagalTerakhir = e
    }
  }
  const err = new Error(
    `Semua endpoint BKN gagal (per-event + lama): ${
      gagalTerakhir?.message ?? 'tidak diketahui'
    }`,
  )
  err.kodeKeluar = 2
  throw err
}

async function main() {
  const args = process.argv.slice(2)
  const idxUji = args.indexOf('--uji')
  const idxOut = args.indexOf('--out-app')
  const idxEvent = args.indexOf('--event')
  const modeUji = idxUji !== -1
  const outAppArg = idxOut !== -1 ? args[idxOut + 1] : null
  const eventId = idxEvent !== -1 ? args[idxEvent + 1] : EVENT_ID_CPNS

  mkdirSync(path.join(DIR_ARSIP, 'raw'), { recursive: true })

  let barisResmi
  let sumberLabel
  let urlSumber = null
  if (modeUji) {
    const berkas = args[idxUji + 1]
    const json = JSON.parse(readFileSync(berkas, 'utf8'))
    barisResmi = Array.isArray(json) ? json : json.data
    sumberLabel = `mode uji dari berkas ${berkas}`
  } else {
    const hasil = await ambilDariApi(eventId)
    barisResmi = hasil.data
    urlSumber = hasil.sumber
    const berkasMentah = path.join(
      DIR_ARSIP,
      'raw',
      `spf-${stempelWaktu()}.json`,
    )
    writeFileSync(
      berkasMentah,
      JSON.stringify(
        { status: 'ok', error: false, data: barisResmi },
        null,
        0,
      ),
    )
    console.log(`Arsip mentah disimpan: ${berkasMentah}`)
    sumberLabel = `API ${urlSumber}`
  }
  console.log(
    `Sumber: ${sumberLabel} — ${barisResmi.length} baris resmi.`,
  )

  const kelompok = kelompokEvent(barisResmi)
  console.log('Kelompok event yang sedang tayang:')
  for (const g of kelompok) {
    console.log(
      `  - [${g.jenis_pengadaan}] ${g.nama_event}: ${g.baris} baris, kuota ${g.kuota}`,
    )
  }

  let dipilih = modeUji ? barisResmi : barisResmi.filter(adalahCpns)
  const ekstrak = ekstrakKemenkeu(dipilih)
  const berkasEkstrak = path.join(DIR_ARSIP, 'kemenkeu-extract.json')

  if (!modeUji && dipilih.length === 0) {
    writeFileSync(
      berkasEkstrak,
      JSON.stringify(
        {
          diambilPada: new Date().toISOString(),
          sumber: urlSumber ?? 'mode uji',
          status: 'DATA CPNS BELUM TERBIT di API SSCASN',
          kelompokTayang: kelompok,
          ekstrak,
        },
        null,
        2,
      ),
    )
    console.log(
      '\nSTATUS: belum ada event CPNS di API SSCASN — rincian formasi CPNS belum diterbitkan.',
    )
    console.log(
      `Ekstrak Kemenkeu (kosong) ditulis ke ${berkasEkstrak}. File aplikasi TIDAK diubah.`,
    )
    process.exit(2)
  }

  // Tandai asal baris API, lalu gabungkan suplemen PDF resmi (bila ada)
  // SEBELUM pemetaan. Mode uji tidak memakai suplemen. Perilaku lama
  // terjaga: saringan event + keluar kode 2 di atas tidak berubah, dan
  // arsip mentah API tetap ditulis apa adanya.
  let suplemenDigabung = 0
  let suplemenDilewati = 0
  if (!modeUji) {
    for (const b of dipilih) b.sumber = 'api'
    const suplemen = muatSuplemenPdf(dipilih)
    suplemenDigabung = suplemen.digabung.length
    suplemenDilewati = suplemen.dilewati
    if (suplemenDigabung > 0) dipilih = [...dipilih, ...suplemen.digabung]
    console.log(
      `Suplemen PDF resmi     : ${suplemenDigabung} baris digabung, ${suplemenDilewati} dilewati.`,
    )
  }

  const { hasil, takTerpetakan, denganGaji } = petakanFormasi(dipilih)
  const totalKuota = dipilih.reduce(
    (s, b) => s + (Number(b.jumlah) || 0),
    0,
  )
  const jumlahInstansi = new Set(dipilih.map((b) => b.instansi)).size
  const terpetakanProvinsi = hasil.filter(
    (r) => r.provinsi !== 'Lainnya',
  ).length

  // Tulis sebagai beberapa berkas chunk + manifes, bukan satu JSON
  // monolit: data utuh belasan MB tidak muat batas praktis push-files
  // per berkas. Loader src/data/formasi.ts menggabungkan semua chunk.
  const dirData =
    outAppArg ??
    (existsSync(path.join(DIR_SCRIPT, '..', 'src', 'data'))
      ? path.join(DIR_SCRIPT, '..', 'src', 'data')
      : DIR_ARSIP)
  const { berkasIndex, totalByte, jumlahChunk } = tulisChunkFormasi(
    dirData,
    hasil,
    {
      totalKuota,
      daftarInstansi: [...new Set(hasil.map((r) => r.instansi))].sort(),
    },
  )

  writeFileSync(
    berkasEkstrak,
    JSON.stringify(
      {
        diambilPada: new Date().toISOString(),
        sumber: urlSumber ?? 'mode uji',
        status: modeUji
          ? 'MODE UJI — ekstrak dari seluruh baris berkas uji'
          : 'Data CPNS dari API SSCASN',
        ekstrak,
      },
      null,
      2,
    ),
  )

  console.log('\n=== Ringkasan pemetaan ===')
  console.log(`Baris resmi terpilih : ${dipilih.length}`)
  if (!modeUji)
    console.log(
      `  (API: ${dipilih.length - suplemenDigabung}, suplemen PDF: ${suplemenDigabung})`,
    )
  console.log(`Instansi             : ${jumlahInstansi}`)
  console.log(`Total kuota          : ${totalKuota}`)
  console.log(
    `Baris aplikasi       : ${hasil.length} (satu objek per baris resmi, kualifikasi array)`,
  )
  console.log(
    `Provinsi terpetakan  : ${terpetakanProvinsi}/${hasil.length} objek aplikasi`,
  )
  console.log(
    `Dengan data gaji     : ${denganGaji}/${hasil.length} objek aplikasi`,
  )
  console.log(`Ukuran JSON aplikasi : ${totalByte} byte (${jumlahChunk} berkas chunk)`)
  console.log(`JSON aplikasi ditulis: ${berkasIndex}`)
  console.log(`Ekstrak Kemenkeu     : ${berkasEkstrak}`)
  console.log(
    `  baris Kemenkeu: ${ekstrak.jumlahBarisKemenkeu} (kuota ${ekstrak.totalKuotaKemenkeu}); ` +
      `S1 TI persis: ${ekstrak.menerimaS1TeknikInformatika.length}; ` +
      `IT terkait: ${ekstrak.jurusanITTerkaitPerluCek.length}; ` +
      `IT-data: ${ekstrak.itBerkaitanData.length}; ` +
      `cum laude: ${ekstrak.jalurKhusus.cumLaude.length}`,
  )
  if (takTerpetakan.length > 0) {
    console.log(
      `\nLokasi tak terpetakan provinsi (${takTerpetakan.length}) — lengkapi kamus di skrip ini:`,
    )
    for (const l of takTerpetakan.slice(0, 30)) console.log(`  - ${l}`)
  }
}

main().catch((e) => {
  console.error(`GAGAL: ${e.message}`)
  // kodeKeluar 2 = semua endpoint BKN gagal: keluar seperti "data belum
  // terbit", tanpa menimpa data apa pun. Selain itu keluar 1.
  process.exit(e.kodeKeluar ?? 1)
})
