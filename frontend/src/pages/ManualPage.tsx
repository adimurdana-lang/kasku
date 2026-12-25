import { useEffect, useMemo, useRef, useState } from 'react'
import {
  LayoutDashboard,
  ArrowLeftRight,
  Wallet,
  Tags,
  BarChart3,
  Target,
  Repeat,
  CreditCard,
  Clock,
  Sparkles,
  BookOpen,
  ShieldCheck,
  Settings,
  Search,
  HelpCircle,
  ArrowUpRight,
  Timer,
  CalendarCheck2,
  TrendingUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  X,
  Keyboard,
  Fuel,
  Percent,
} from 'lucide-react'
import type { PageRoute } from '../types'
import { formatMoney } from '../lib/format'
import { usePreferences } from '../lib/preferences'
import { KasKuLogo } from '../components/KasKuLogo'
import { RangeSlider } from '../components/ui/RangeSlider'
import { GlidingTabs, useVerticalGlidingPill } from '../components/ui/GlidingTabs'
import { AnimatedMoney, AnimatedNumber } from '../components/ui/AnimatedMoney'
import { hasOpenBlockingOverlay, isTypingTarget } from '../lib/shortcuts'
import { useSlideDirection } from '../lib/useSlideDirection'

interface Props {
  isAdmin: boolean
  onNavigate: (r: PageRoute) => void
  onStartPageTour: (r: PageRoute) => void
  onTryAiPrompt?: (prompt: string) => void
  onOpenFloatingAi?: () => void
}

type ManualGroup = 'all' | 'main' | 'finance' | 'plan' | 'tools' | 'system'

interface ManualStep {
  titleId: string
  titleEn: string
  bodyId: string
  bodyEn: string
}

interface ManualFaq {
  qId: string
  qEn: string
  aId: string
  aEn: string
}

interface ManualEntry {
  route: PageRoute
  group: Exclude<ManualGroup, 'all'>
  groupLabelId: string
  groupLabelEn: string
  titleId: string
  titleEn: string
  summaryId: string
  summaryEn: string
  principleId: string
  principleEn: string
  pitfallId: string
  pitfallEn: string
  keywords: string[]
  steps: ManualStep[]
  faqs: ManualFaq[]
  Icon: typeof LayoutDashboard
  adminOnly?: boolean
}

const MANUAL_ENTRIES: ManualEntry[] = [
  {
    route: 'overview',
    group: 'main',
    groupLabelId: 'Utama',
    groupLabelEn: 'Main',
    titleId: 'Ringkasan / Overview',
    titleEn: 'Overview',
    summaryId: 'Dashboard dipecah jadi 4 tab di atas biar saldo, kartu 3D, analitik, dan fokus harian nggak numpuk.',
    summaryEn: 'Split into 4 top pill tabs so balances, 3D cards, charts, and daily focus stay uncluttered.',
    principleId: 'Tinjau satu angka utama dulu (Kekayaan Bersih = Aset − Utang) baru turun ke detail harian.',
    principleEn: 'Scan one north-star figure first (Net Worth = Assets − Debt) before diving into details.',
    pitfallId: 'Hanya melihat saldo rekening tanpa mengurangi tagihan PayLater yang sudah menunggu jatuh tempo.',
    pitfallEn: 'Checking bank balance alone while ignoring upcoming PayLater bills.',
    keywords: ['ringkasan', 'saldo', 'vault', '3d', 'check-in', 'jatah'],
    Icon: LayoutDashboard,
    steps: [
      { titleId: 'Cek tab Ringkasan', titleEn: 'Open Overview tab', bodyId: 'Lihat Total Saldo, tombol sembunyi mata, kartu Pemasukan/Pengeluaran, dan 3D KasKu Vault.', bodyEn: 'Check Total Balance, privacy eye toggle, Income/Spending sparklines, and the 3D KasKu Vault.' },
      { titleId: 'Buka Jatah / Hari', titleEn: 'Expand Daily Limit', bodyId: 'Klik pill Jatah / Hari di kanan sapaan buat lihat rumus sisa anggaran dibagi sisa hari bulan ini.', bodyEn: 'Click the Daily Limit pill beside the greeting to see exact remaining cash per day.' },
      { titleId: 'Pindah ke Pos & Fokus', titleEn: 'Switch to Envelopes & Focus', bodyId: 'Geser tab atas untuk memutar tumpukan kartu dompet 3D atau menyelesaikan ceklis harian.', bodyEn: 'Switch tabs above to cycle your 3D wallet deck or finish daily focus checks.' },
    ],
    faqs: [
      { qId: 'Kenapa dashboard dipisah jadi 4 tab?', qEn: 'Why 4 tabs on Overview?', aId: 'Supaya layar pertama tetap tenang dan kamu bisa baca kondisi kas utama dalam 5 detik tanpa tenggelam di grafik.', aEn: 'So your opening screen stays calm and readable in 5 seconds without chart overload.' },
      { qId: 'Di mana tombol Asisten AI?', qEn: 'Where did the AI bar go?', aId: 'Sekarang mengambang di pojok kanan bawah atau tekan Ctrl+K / / dari halaman mana saja.', aEn: 'It floats at the bottom right now, or press Ctrl+K / / from any screen.' },
    ],
  },
  {
    route: 'transactions',
    group: 'finance',
    groupLabelId: 'Keuangan',
    groupLabelEn: 'Finance',
    titleId: 'Transaksi & Bensin Bali',
    titleEn: 'Transactions & Fuel',
    summaryId: 'Catat pemasukan, pengeluaran, bensin per liter harga Bali, dan impor CSV bank tanpa login bank.',
    summaryEn: 'Log entries, per-liter Bali fuel refills, and bank CSV imports with zero bank credentials.',
    principleId: 'Fokus mencatat transaksi berdampak besar dan tandai Worth / Nyesel untuk evaluasi pola belanja.',
    principleEn: 'Prioritize meaningful transactions and tag Worth / Regret to spot real spending patterns.',
    pitfallId: 'Lelah mencatat receh kecil sampai akhirnya berhenti menggunakan pencatatan keuangan sama sekali.',
    pitfallEn: 'Burning out logging tiny coins and abandoning money tracking altogether.',
    keywords: ['bensin', 'pertalite', 'pertamax', 'bali', 'liter', 'csv', 'bca', 'mandiri', 'worth', 'nyesel', 'duplikat'],
    Icon: ArrowLeftRight,
    steps: [
      { titleId: 'Catat manual atau bensin liter', titleEn: 'Log manual or fuel liters', bodyId: 'Pilih kategori Bensin & Transport untuk mengisi berdasarkan liter (Pertalite/Pertamax harga Bali) otomatis.', bodyEn: 'Pick Fuel & Transport to calculate totals directly from liters at local fuel prices.' },
      { titleId: 'Tandai Worth / Biasa / Nyesel', titleEn: 'Tag Worth / Neutral / Regret', bodyId: 'Klik badge evaluasi langsung di baris tabel buat melacak belanja mana yang paling sering bikin nyesel.', bodyEn: 'Click the inline worth badge on any row to review which buys paid off.' },
      { titleId: 'Impor mutasi bank CSV', titleEn: 'Import bank CSV', bodyId: 'Pakai preset BCA, Mandiri, BRImo, atau Jago. Guard anti-duplikat otomatis mencegah catatan dobel.', bodyEn: 'Use built-in bank CSV presets. Duplicate detection catches double entries automatically.' },
    ],
    faqs: [
      { qId: 'Apakah harus menghubungkan password m-banking?', qEn: 'Do I share bank logins?', aId: 'Nggak pernah. Kamu cukup unduh mutasi CSV dari aplikasi bank lalu unggah ke KasKu.', aEn: 'Never. Just upload exported CSV statements manually.' },
      { qId: 'Kenapa muncul popup konfirmasi dobel?', qEn: 'Why did a duplicate prompt appear?', aId: 'KasKu mengecek nama, nominal, dan tanggal yang mirip supaya kamu nggak nggak sengaja nyatat dua kali.', aEn: 'KasKu flags matching names, amounts, and dates to prevent accidental double logging.' },
    ],
  },
  {
    route: 'accounts',
    group: 'finance',
    groupLabelId: 'Keuangan',
    groupLabelEn: 'Finance',
    titleId: 'Dompet, Kurs & Bunga Harian',
    titleEn: 'Wallets, FX & Daily Interest',
    summaryId: 'Kelola multi mata uang, biaya admin transfer, dan estimasi bunga tabungan harian otomatis.',
    summaryEn: 'Track multi-currency wallets, transfer admin fees, and automatic daily bank interest.',
    principleId: 'Pisahkan dompet harian dari tabungan darurat supaya batas belanja terlihat jelas di saldo fisik.',
    principleEn: 'Keep daily spending wallets separate from emergency reserves so real limits stay obvious.',
    pitfallId: 'Menyatukan semua uang di satu rekening utama hingga dana darurat ikut tergesek QRIS harian.',
    pitfallEn: 'Pooling all cash in one main account until emergency funds get drained by daily taps.',
    keywords: ['dompet', 'bank', 'bunga', 'harian', '3.5', 'kurs', 'usd', 'transfer', 'admin', 'cocokkan'],
    Icon: Wallet,
    steps: [
      { titleId: 'Atur suku bunga p.a.', titleEn: 'Set annual interest rate', bodyId: 'Isi bunga bank tahunan (mis. 3,5%). KasKu menghitung estimasi harian (saldo x 3,5% / 365) tanpa potongan otomatis.', bodyEn: 'Enter an annual bank rate (e.g. 3.5%). KasKu estimates daily yield (balance x 3.5% / 365).' },
      { titleId: 'Hitung biaya admin transfer', titleEn: 'Include transfer admin fee', bodyId: 'Saat transfer antar bank, isi biaya admin biar saldo pengirim tetap akurat sampai rupiah terakhir.', bodyEn: 'Record transfer fees right inside transfers so wallet balances stay exact.' },
      { titleId: 'Cocokkan saldo berkala', titleEn: 'Reconcile balances', bodyId: 'Kalau sempat skip catat beberapa hari, klik Cocokkan Saldo daripada repot menebak transaksi receh.', bodyEn: 'If you skipped logging for days, use Reconcile Balance instead of guessing every coin.' },
    ],
    faqs: [
      { qId: 'Apakah bunga harian langsung terhitung ke transaksi?', qEn: 'Are daily yields recorded?', aId: 'Kamu bisa cek proyeksi bunga harian langsung di kartu bank dan memasukkannya sebagai pemasukan Bunga Bank kapan pun.', aEn: 'Preview daily interest on your bank card and log Bank Interest income whenever credited.' },
    ],
  },
  {
    route: 'categories',
    group: 'finance',
    groupLabelId: 'Keuangan',
    groupLabelEn: 'Finance',
    titleId: 'Kategori & Kerja AI',
    titleEn: 'Categories & Work AI',
    summaryId: 'Petakan setiap kategori pengeluaran (termasuk Kerja & AI) ke pos amplop dengan warna bebas.',
    summaryEn: 'Map expense categories (including Work & AI) into budget envelopes with custom colors.',
    principleId: 'Kelompokkan pengeluaran berdasarkan fungsi nyata: Wajib, Belajar/Kerja, Hedon, atau Tabungan.',
    principleEn: 'Classify spending by honest purpose: Needs, Growth/Work, Fun, or Savings.',
    pitfallId: 'Membuat terlalu banyak kategori mirip sehingga laporan bulanan sulit dibaca dalam sekejap.',
    pitfallEn: 'Creating too many overlapping categories until monthly reports become noisy.',
    keywords: ['kategori', 'warna', 'kerja', 'ai', 'langganan', 'arsip'],
    Icon: Tags,
    steps: [
      { titleId: 'Pilih pos tujuan', titleEn: 'Pick target envelope', bodyId: 'Setiap kategori pengeluaran otomatis masuk ke Wajib, Belajar & Skill, Hedon, atau Tabungan.', bodyEn: 'Every expense category rolls directly into Essentials, Growth, Fun, or Savings.' },
      { titleId: 'Ganti warna dari dropdown', titleEn: 'Pick custom color', bodyId: 'Pakai dropdown palet & hue slider tanpa menuhin layar dengan deretan lingkaran warna.', bodyEn: 'Use the compact palette dropdown and hue slider for any custom swatch.' },
      { titleId: 'Arsipkan yang jarang dipakai', titleEn: 'Archive cleanly', bodyId: 'Arsip kategori lama supaya daftar input tetap ringkas tanpa menghapus histori laporan.', bodyEn: 'Archive unused categories without breaking past charts or reports.' },
    ],
    faqs: [
      { qId: 'Langganan tools AI masuk kategori mana?', qEn: 'Where do AI subscriptions belong?', aId: 'Pakai kategori bawaan Kerja & AI supaya terpisah dari makan atau hiburan.', aEn: 'Use the dedicated Work & AI category so tools stay distinct from food or fun.' },
    ],
  },
  {
    route: 'reports',
    group: 'finance',
    groupLabelId: 'Keuangan',
    groupLabelEn: 'Finance',
    titleId: 'Laporan & Radar Biaya',
    titleEn: 'Reports & Cost Radar',
    summaryId: 'Grafik tahunan Batang/Kurva, rekap kuartal, inflasi pribadi, bocor halus, & kenaikan harga langganan.',
    summaryEn: 'Annual Bars/Curve charts, quarterly rollups, personal inflation, micro-leaks, and price hikes.',
    principleId: 'Bandingkan tren 3 sampai 12 bulan agar kenaikan biaya hidup terdeteksi lebih awal dari inflasi pribadi.',
    principleEn: 'Compare 3-to-12-month trends so creeping expenses show up early in personal inflation.',
    pitfallId: 'Hanya mengevaluasi satu minggu boros lalu panik, padahal yang berbahaya adalah bocor berulang tiap bulan.',
    pitfallEn: 'Overreacting to one loud week while missing quiet recurring leaks every month.',
    keywords: ['laporan', 'tahunan', 'kuartal', 'inflasi', 'bocor halus', 'kurva', 'batang', 'trial'],
    Icon: BarChart3,
    steps: [
      { titleId: 'Buka Tahunan & Kuartal', titleEn: 'Scan Annual & Quarterly', bodyId: 'Ganti mode Batang atau Kurva di grafik 12 bulan untuk membandingkan arus masuk vs keluar.', bodyEn: 'Toggle Bars or Curve on the 12-month chart to compare cashflow visually.' },
      { titleId: 'Cek Inflasi Pribadi', titleEn: 'Review Personal Inflation', bodyId: 'Lihat kategori mana yang naik dibanding rata-rata 3 bulan sebelumnya.', bodyEn: 'Spot categories climbing past your 3-month rolling average.' },
      { titleId: 'Pantau Bocor Halus & Langganan', titleEn: 'Catch Micro-Leaks & Hikes', bodyId: 'Temukan akumulasi transaksi kecil, biaya admin, serta badge kenaikan harga otomatis.', bodyEn: 'Catch small repeat fees and subscription price hikes early.' },
    ],
    faqs: [
      { qId: 'Kapan waktu terbaik cek Laporan?', qEn: 'When should I check Reports?', aId: 'Cukup sekali di akhir bulan sekitar 5 menit buat mengevaluasi kategori yang membengkak.', aEn: 'Once at month end for about 5 minutes to catch creeping categories.' },
    ],
  },
  {
    route: 'budgets',
    group: 'plan',
    groupLabelId: 'Perencanaan',
    groupLabelEn: 'Planning',
    titleId: 'Pos Anggaran & Dana Darurat',
    titleEn: 'Budget Envelopes & Emergency',
    summaryId: 'Patok batas bulanan tetap, pisahkan Tabungan 2 Kantong, dan lihat tangga dana darurat 1-6 bulan.',
    summaryEn: 'Set fixed monthly limits, split dual savings jars, and track a 1-6 month emergency ladder.',
    principleId: 'Gunakan nominal batas tetap untuk kebutuhan dasar lalu sisihkan tabungan di awal bulan (Pay Yourself First).',
    principleEn: 'Anchor basics with fixed caps and fund savings upfront before discretionary spending.',
    pitfallId: 'Menggunakan persentase kaku saat pemasukan sedang turun hingga pos makan dasar tidak realistis.',
    pitfallEn: 'Forcing rigid percentages during lean months until essential food caps break.',
    keywords: ['anggaran', 'amplop', 'darurat', 'target', 'bonus', 'windfall', 'preset'],
    Icon: Target,
    steps: [
      { titleId: 'Atur batas anggaran', titleEn: 'Set envelope caps', bodyId: 'Pakai nominal tetap atau preset 500rb / 800rb agar rencana tidak goyang saat pemasukan naik-turun.', bodyEn: 'Use fixed amounts or 500k / 800k presets so plans hold steady across income swings.' },
      { titleId: 'Pisahkan Tabungan 2 Kantong', titleEn: 'Separate dual savings jars', bodyId: 'Darurat Cair dipakai hanya saat kepepet; Target Kunci dilindungi buat tujuan jangka menengah.', bodyEn: 'Keep liquid emergency reserves apart from locked medium-term goals.' },
      { titleId: 'Pakai kalkulator Bonus', titleEn: 'Use the Windfall splitter', bodyId: 'Bagi honor proyek 50% Tabungan / 30% Belajar / 20% Hedon sebelum sempat terpakai impulsif.', bodyEn: 'Split bonuses 50% Savings / 30% Growth / 20% Fun upfront.' },
    ],
    faqs: [
      { qId: 'Semua input uang otomatis pakai titik?', qEn: 'Do money inputs auto-format?', aId: 'Ya, semua field nominal Rupiah otomatis memformat pemisah ribuan agar mudah dibaca.', aEn: 'Yes, every currency field auto-formats thousand separators as you type.' },
    ],
  },
  {
    route: 'recurring',
    group: 'plan',
    groupLabelId: 'Perencanaan',
    groupLabelEn: 'Planning',
    titleId: 'Tagihan Rutin & Edit Penuh',
    titleEn: 'Recurring Bills & Full Edit',
    summaryId: 'Ubah kategori, frekuensi (mingguan/bulanan/tahunan), status Wajib/Bisa Di-cut, & pengingat trial.',
    summaryEn: 'Edit category, frequency (weekly/monthly/yearly), essential flags, and free-trial alerts.',
    principleId: 'Setiap beban autodebit wajib diberi status Wajib atau Bisa Di-cut agar mudah dipangkas saat bulan ketat.',
    principleEn: 'Label every auto-renew bill Essential or Cuttable so lean-month trimming is instant.',
    pitfallId: 'Lupa membatalkan masa coba gratis (free trial) atau tidak sadar harga langganan naik diam-diam.',
    pitfallEn: 'Forgetting free-trial endings or missing silent subscription price increases.',
    keywords: ['rutin', 'tagihan', 'langganan', 'trial', 'naik harga', 'edit', 'mingguan', 'bulanan'],
    Icon: Repeat,
    steps: [
      { titleId: 'Edit lengkap kapan saja', titleEn: 'Edit any rule fully', bodyId: 'Klik Edit untuk mengganti kategori, dompet, frekuensi mingguan/bulanan/tahunan, dan tanggal jatuh tempo.', bodyEn: 'Click Edit to update category, wallet, frequency, and next due date.' },
      { titleId: 'Tandai Wajib atau Bisa Di-cut', titleEn: 'Mark Essential vs Cuttable', bodyId: 'Memudahkan kamu melihat tagihan mana yang aman dipangkas saat bulan ketat.', bodyEn: 'Clearly separates bills you must pay from subscriptions you can pause.' },
      { titleId: 'Pantau badge Naik +X% & Trial', titleEn: 'Watch hike & trial badges', bodyId: 'Ubah nominal saat langganan naik harga agar riwayat kenaikannya langsung tercatat.', bodyEn: 'Update amounts when prices rise to keep hike history automatic.' },
    ],
    faqs: [
      { qId: 'Kalau klik Catat di tagihan rutin ada notif?', qEn: 'Does logging a bill confirm?', aId: 'Ya, toast konfirmasi selalu muncul dan tanggal jatuh tempo otomatis maju ke periode berikutnya.', aEn: 'Yes, a toast confirms it and the due date advances automatically.' },
    ],
  },
  {
    route: 'debts',
    group: 'plan',
    groupLabelId: 'Perencanaan',
    groupLabelEn: 'Planning',
    titleId: 'Utang, PayLater & Piutang',
    titleEn: 'Debts, PayLater & Splits',
    summaryId: 'Jadwal cicilan berbeda tiap bulan, peringatan saldo kurang, batas PayLater 10%, & catat piutang teman.',
    summaryEn: 'Variable monthly installments, shortfall warnings, 10% PayLater cap, and friend splits.',
    principleId: 'Jaga rasio total cicilan maksimal 10% dari pemasukan bersih dan hitung total biaya termasuk admin.',
    principleEn: 'Keep combined installments under 10% of net income and always include admin fees.',
    pitfallId: 'Mengambil beberapa cicilan kecil berbeda aplikasi yang masing-masing tampak ringan namun menumpuk.',
    pitfallEn: 'Stacking multiple small installments across apps that suddenly collide on payday.',
    keywords: ['utang', 'paylater', 'cicilan', 'slik', 'piutang', 'split bill', 'pinjam', 'kalender'],
    Icon: CreditCard,
    steps: [
      { titleId: 'Pilih jadwal cicilan fleksibel', titleEn: 'Add variable installments', bodyId: 'Saat menambah PayLater, isi nominal bulan ke-1, ke-2, ke-3 sesuai tagihan asli yang berbeda-beda.', bodyEn: 'Enter exact differing amounts for month 1, 2, 3 instead of forcing equal averages.' },
      { titleId: 'Cek warning saldo kurang', titleEn: 'Watch shortfall alerts', bodyId: 'Jika saldo cair lebih kecil dari cicilan bulan berjalan, banner peringatan muncul di Dashboard & Utang.', bodyEn: 'Alerts trigger automatically when liquid cash cannot cover this month’s bills.' },
      { titleId: 'Catat piutang & split bill', titleEn: 'Track friend splits & IOUs', bodyId: 'Uang yang dipinjamkan ke teman otomatis memotong saldo dompet dan muncul di Kalender Jatuh Tempo.', bodyEn: 'Lending cash to friends deducts wallet balance and tracks due dates in the calendar.' },
    ],
    faqs: [
      { qId: 'Berapa batas aman cicilan PayLater?', qEn: 'What is the safe PayLater cap?', aId: 'Patokan KasKu adalah maksimal 10% dari pemasukan bulanan supaya arus kas tetap lega.', aEn: 'KasKu recommends staying at or below 10% of monthly income.' },
    ],
  },
  {
    route: 'cooling',
    group: 'plan',
    groupLabelId: 'Perencanaan',
    groupLabelEn: 'Planning',
    titleId: 'Tunggu 48 Jam & Cost-per-Use',
    titleEn: '48h Pause & Cost-per-Use',
    summaryId: 'Parkir barang non-wajib selama 2 hari dan cek biaya per pemakaian sebelum terlanjur checkout.',
    summaryEn: 'Cool off non-essential wants for 48 hours and check real cost per use first.',
    principleId: 'Menunda keputusan 48 jam menurunkan dorongan emosional dan menilai barang berdasarkan biaya per pakai.',
    principleEn: 'A 48-hour pause removes emotional urgency and lets you judge real cost per use.',
    pitfallId: 'Tergoda timer flash sale dan membeli barang mahal yang akhirnya jarang dipakai sebulan sekali.',
    pitfallEn: 'Chasing countdown flash sales for items used only a handful of times.',
    keywords: ['tunggu', '48 jam', 'parkir', 'cooling', 'cost per use', 'impuls'],
    Icon: Clock,
    steps: [
      { titleId: 'Masukkan harga & perkiraan pakai', titleEn: 'Enter price & expected uses', bodyId: 'Lihat langsung biaya asli tiap kali dipakai untuk skenario 10x, 50x, atau 365x.', bodyEn: 'See real cost per use across 10x, 50x, or 365x usage scenarios.' },
      { titleId: 'Tunggu timer 48 jam', titleEn: 'Let the 48h timer run', bodyId: 'Barang tetap tercatat dengan tenang sehingga kamu tidak perlu takut kehilangan tautan atau lupa.', bodyEn: 'Items stay safely parked while checkout urgency fades.' },
      { titleId: 'Tandai Batal atau Beli', titleEn: 'Decide Skip or Buy', bodyId: 'Setiap barang yang batal dibeli langsung menambah skor Uang Diselamatkan di Overview & Lab Praktik.', bodyEn: 'Every skipped item immediately adds to your Money Saved counter.' },
    ],
    faqs: [
      { qId: 'Bisa ubah ambang nominal otomatisnya?', qEn: 'Can I edit the pause threshold?', aId: 'Bisa, atur batas nominal sesuai kemampuanmu di halaman Pengaturan.', aEn: 'Yes, customize your personal threshold anytime in Settings.' },
    ],
  },
  {
    route: 'ai',
    group: 'tools',
    groupLabelId: 'Alat',
    groupLabelEn: 'Tools',
    titleId: 'Asisten AI (Mengambang & Penuh)',
    titleEn: 'AI Assistant (Float & Full)',
    summaryId: 'Buka widget Tanya AI di kanan bawah (Ctrl+K / /) buat input 1 baris, atau masuk ruang chat penuh & scan struk.',
    summaryEn: 'Pop the floating AI pill (Ctrl+K / /) for 1-line logging, or open full chat & receipt scanning.',
    principleId: 'Gunakan Asisten AI sebagai pemeriksa kelayakan belanja sebelum uang keluar, bukan sekadar pencatat.',
    principleEn: 'Use AI as a calm pre-purchase sounding board before spending, not just a logger.',
    pitfallId: 'Langsung menekan simpan draf dari AI/OCR tanpa memverifikasi nominal, kategori, dan dompet.',
    pitfallEn: 'Blindly confirming AI or receipt drafts without checking amount, category, and wallet.',
    keywords: ['ai', 'gemini', 'ctrl+k', 'struk', 'ocr', 'floating', 'chat', 'prompt'],
    Icon: Sparkles,
    steps: [
      { titleId: 'Panggil cepat pakai Ctrl+K', titleEn: 'Summon with Ctrl+K', bodyId: 'Widget mengambang di pojok kanan bawah siap menampung perintah cepat kayak "kopi 25rb cash".', bodyEn: 'The bottom-right floating launcher handles 1-line entries like "coffee 3 usd".' },
      { titleId: 'Cek keputusan sebelum beli', titleEn: 'Sanity-check purchases', bodyId: 'Tanya "aman gak beli router 350rb?" agar Gemini membaca sisa pos dan guardrail PayLater-mu.', bodyEn: 'Ask "can I buy a 350k router?" so Gemini reads your live buckets and PayLater cap.' },
      { titleId: 'Buka Chat Penuh & Scan Struk', titleEn: 'Full Chat & Receipt OCR', bodyId: 'Lampirkan foto struk di ruang chat penuh agar otomatis diekstrak menjadi draf transaksi.', bodyEn: 'Upload receipt photos in full chat to draft entries automatically.' },
    ],
    faqs: [
      { qId: 'Apakah harus punya API key sendiri?', qEn: 'Do I need my own API key?', aId: 'Kalau admin mengaktifkan Berbagi Gemini Key, akun undangan langsung bisa memakai Gemini. Kamu juga bisa pasang key pribadi di Pengaturan.', aEn: 'When the admin enables shared Gemini access, invited accounts work out of the box. Personal keys also work in Settings.' },
    ],
  },
  {
    route: 'learn',
    group: 'tools',
    groupLabelId: 'Alat',
    groupLabelEn: 'Tools',
    titleId: 'Lab Praktik Interaktif',
    titleEn: 'Interactive Practice Lab',
    summaryId: 'Latih keputusan lewat 8 kasus interaktif, pembagi gaji Custom %, 4 alat uji belanja, & skor kebiasaan.',
    summaryEn: 'Practice with 8 interactive cases, custom income splitting, 4 spend calculators, and habit score.',
    principleId: 'Menguji keputusan lewat simulasi angka membuat bias finansial terlihat nyata sebelum terjadi kerugian.',
    principleEn: 'Simulating real-money choices exposes cognitive biases safely before cash is lost.',
    pitfallId: 'Membaca tips hemat secara teori tanpa pernah berlatih menghadapi godaan promo dan cicilan nyata.',
    pitfallEn: 'Reading saving tips passively without practicing against real promo traps.',
    keywords: ['lab', 'praktik', 'kasus', 'simulator', 'bagi pemasukan', 'skor', 'kebiasaan'],
    Icon: BookOpen,
    steps: [
      { titleId: 'Mainkan 8 Latihan Kasus', titleEn: 'Complete 8 Case Drills', bodyId: 'Pilih opsi terbaik lalu baca teori, rumus, dan grafik dampak Rupiah agar jebakan belanja makin cepat dikenali.', bodyEn: 'Pick an option and inspect the concept, formula, and Rupiah impact chart.' },
      { titleId: 'Simulasi Bagi Pemasukan', titleEn: 'Simulate Income Split', bodyId: 'Pilih Bulanan, Bonus 50/30/20, atau Custom % untuk mencatat & memperbarui batas anggaran sekaligus.', bodyEn: 'Use Monthly, Bonus, or Custom % modes to log income and update buckets together.' },
      { titleId: 'Pantau Peta Kemahiran', titleEn: 'Track Mastery Map', bodyId: 'Gabungkan skor kasus, kebiasaan harian, check-in mingguan, dan penghematan 48 jam.', bodyEn: 'Combines drills, habits, weekly check-ins, and 48h cooling saves.' },
    ],
    faqs: [
      { qId: 'Apakah progres kasus tersimpan?', qEn: 'Is drill progress saved?', aId: 'Ya, progres kasus & ceklis kebiasaan tersimpan otomatis di browser perangkatmu.', aEn: 'Yes, case progress and checked habits persist locally in your browser.' },
    ],
  },
  {
    route: 'admin',
    group: 'system',
    groupLabelId: 'Sistem',
    groupLabelEn: 'System',
    titleId: 'Portal Admin Privat',
    titleEn: 'Private Admin Portal',
    summaryId: 'Atur akun terdaftar, link undangan privat, reset sandi sementara, & bagikan Gemini API key tanpa intip kas user.',
    summaryEn: 'Manage users, invite links, temp password resets, and shared Gemini key with zero cash visibility.',
    principleId: 'Pisahkan hak kelola akun (akses/undangan) dari data buku besar keuangan agar privasi pengguna terjaga mutlak.',
    principleEn: 'Isolate account administration strictly from financial ledgers to protect privacy.',
    pitfallId: 'Membagikan API key mentah ke sisi klien atau membuka akses pendaftaran publik tanpa kontrol undangan.',
    pitfallEn: 'Exposing raw API keys client-side or leaving private instances open without invites.',
    keywords: ['admin', 'undangan', 'invite', 'reset', 'password', 'gemini', 'privasi'],
    Icon: ShieldCheck,
    adminOnly: true,
    steps: [
      { titleId: 'Buat link undangan privat', titleEn: 'Share invite links', bodyId: 'Aktifkan mode Undangan Saja, buat kode, lalu Salin Link agar kode otomatis terisi saat teman mendaftar.', bodyEn: 'Enable Invite Only, generate a code, and copy the prefilled signup URL.' },
      { titleId: 'Toggle Berbagi Gemini Key', titleEn: 'Toggle shared Gemini key', bodyId: 'Aktifkan agar semua user undangan memakai key server admin tanpa melihat isi key-nya.', bodyEn: 'Let invited users access Gemini server-side without exposing your key.' },
      { titleId: 'Kontrol akun tanpa intip kas', titleEn: 'Manage accounts privately', bodyId: 'Reset sandi sementara, bekukan akun, atau cabut sesi tanpa pernah mengakses saldo user.', bodyEn: 'Reset passwords or revoke sessions without ever querying user financial tables.' },
    ],
    faqs: [
      { qId: 'Bisakah admin melihat transaksi teman?', qEn: 'Can admin read user ledgers?', aId: 'Tidak. Seluruh endpoint admin terpisah total dari tabel saldo, transaksi, anggaran, dan utang.', aEn: 'No. Admin routes are strictly isolated from financial tables.' },
    ],
  },
  {
    route: 'settings',
    group: 'system',
    groupLabelId: 'Sistem',
    groupLabelEn: 'System',
    titleId: 'Pengaturan & Keamanan',
    titleEn: 'Settings & Security',
    summaryId: 'Ubah bahasa (ID/EN), mode gelap, privasi nominal, password kuat, backup CSV/JSON, & API key Gemini.',
    summaryEn: 'Switch ID/EN, dark mode, privacy blur, strong password, CSV/JSON backups, and AI settings.',
    principleId: 'Lakukan cadangan data (backup CSV/JSON) berkala dan aktifkan Mode Privasi saat membuka saldo di ruang publik.',
    principleEn: 'Export periodic CSV/JSON backups and enable Privacy Blur in public places.',
    pitfallId: 'Menggunakan kata sandi yang sama di banyak layanan atau lupa meninjau daftar sesi perangkat aktif.',
    pitfallEn: 'Reusing passwords across sites or forgetting to audit active device sessions.',
    keywords: ['pengaturan', 'bahasa', 'dark mode', 'gelap', 'privasi', 'backup', 'export', 'gemini'],
    Icon: Settings,
    steps: [
      { titleId: 'Sesuaikan tampilan seragam', titleEn: 'Adjust display options', bodyId: 'Sakelar Bahasa, Mode Gelap, dan Mode Privasi Nominal ada di satu panel rapi.', bodyEn: 'Language, Dark Mode, and Privacy Blur live together in one panel.' },
      { titleId: 'Amankan akun & sesi', titleEn: 'Manage account security', bodyId: 'Ganti password kuat, cek perangkat login aktif, dan unduh backup data berkala.', bodyEn: 'Update strong passwords, review active sessions, and export backups anytime.' },
      { titleId: 'Ulangi wizard atau tur', titleEn: 'Replay setup or tours', bodyId: 'Kamu bisa mengulang setup 4 langkah awal atau tur halaman mana pun kapan saja.', bodyEn: 'Replay the 4-step setup wizard or any page walkthrough whenever needed.' },
    ],
    faqs: [
      { qId: 'Bagaimana cara kembali ke mode terang?', qEn: 'How to toggle light/dark mode?', aId: 'Buka Pengaturan lalu pilih Sistem, Terang, atau Gelap pada panel Preferensi Tampilan.', aEn: 'Open Settings and choose System, Light, or Dark inside Display Preferences.' },
    ],
  },
]

function ManualMiniSandbox({
  route,
  onTryAiPrompt,
  onNavigate,
}: {
  route: PageRoute
  onTryAiPrompt?: (prompt: string) => void
  onNavigate?: (r: PageRoute) => void
}) {
  const { lang, bi } = usePreferences()
  const [miniDashTab, setMiniDashTab] = useState(0)
  const [worthState, setWorthState] = useState<'worth' | 'neutral' | 'regret'>('worth')
  const [fuelType, setFuelType] = useState<'pertalite' | 'pertamax'>('pertalite')
  const [fuelLiters, setFuelLiters] = useState(3)
  const [bankBalance, setBankBalance] = useState(2_000_000)
  const [coolingUses, setCoolingUses] = useState(50)
  const [payLaterSel, setPayLaterSel] = useState(0)
  const [aiPick, setAiPick] = useState(0)
  const [catPick, setCatPick] = useState(0)
  const [leakAmt, setLeakAmt] = useState(20000)
  const [leakDays, setLeakDays] = useState(16)
  const [emNeed, setEmNeed] = useState(1_200_000)
  const [emMonths, setEmMonths] = useState(3)
  const [subsCut, setSubsCut] = useState<Record<string, boolean>>({ s1: false, s2: true, s3: false })
  const [miniQuiz, setMiniQuiz] = useState<'cash' | 'paylater' | null>(null)
  const [demoMask, setDemoMask] = useState(false)
  const [adminView, setAdminView] = useState<'admin' | 'user'>('admin')

  if (route === 'overview') {
    const labels = [
      { t: bi('Ringkasan', 'Overview'), d: bi('Saldo, Sparkline Mint/Rose, 3D Vault', 'Balance, Mint/Rose Sparklines, 3D Vault') },
      { t: bi('Pos & Dompet', 'Envelopes & Wallets'), d: bi('Kartu Tumpuk 3D & Net Worth Gauge', '3D Card Fan & Net Worth Gauge') },
      { t: bi('Analitik', 'Analytics'), d: bi('Grafik Kumulatif & Simulasi Tabungan', 'Cumulative Chart & Savings Simulator') },
      { t: bi('Fokus', 'Focus'), d: bi('Ceklis Harian & Radar Pengeluaran', 'Daily Checklist & Spend Radar') },
    ]
    return (
      <div className="rounded-[16px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col gap-3">
        <div className="text-[11px] font-bold text-[var(--accent-primary)]">{bi('Coba Langsung: Tab Dashboard', 'Try Live: Dashboard Tabs')}</div>
        <div className="max-w-full overflow-x-auto">
          <GlidingTabs
            variant="compact"
            roleMode="group"
            ariaLabel={bi('Contoh tab dashboard', 'Sample dashboard tabs')}
            value={String(miniDashTab)}
            onChange={(id) => setMiniDashTab(Number(id))}
            items={labels.map((it, idx) => ({ id: String(idx), label: it.t }))}
          />
        </div>
        <div key={miniDashTab} className="kasku-tab-enter rounded-[12px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-3.5 py-2.5 text-xs font-medium text-[var(--ink-primary)]">
          {labels[miniDashTab].d}
        </div>
      </div>
    )
  }

  if (route === 'transactions') {
    const pricePerL = fuelType === 'pertalite' ? 10000 : 12100
    const total = pricePerL * fuelLiters
    return (
      <div className="rounded-[16px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[var(--accent-primary)]">
            <Fuel size={13} aria-hidden="true" />
            {bi('Coba Langsung: Bensin per Liter (Bali)', 'Try Live: Per-Liter Fuel')}
          </span>
          <GlidingTabs
            variant="compact"
            roleMode="group"
            ariaLabel={bi('Jenis BBM', 'Fuel type')}
            value={fuelType}
            onChange={(id) => setFuelType(id)}
            items={[
              { id: 'pertalite', label: 'Pertalite' },
              { id: 'pertamax', label: 'Pertamax' },
            ]}
          />
        </div>
        <RangeSlider
          id="man-fuel"
          label={bi('Jumlah liter', 'Liters')}
          valueText={`${fuelLiters} L = ${formatMoney(total, 'IDR', lang)}`}
          min={1}
          max={8}
          step={0.5}
          value={fuelLiters}
          onChange={setFuelLiters}
        />
        <div className="flex items-center justify-between text-xs px-3 py-2 rounded-[12px] bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
          <span className="text-[var(--ink-secondary)]">{bi('Estimasi isi bensin', 'Estimated refill')}</span>
          <span className="font-mono-num font-bold text-[var(--ink-primary)]">
            <AnimatedMoney value={total} format={(n) => formatMoney(n, 'IDR', lang)} />
          </span>
        </div>
        <div className="pt-2 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[var(--ink-secondary)] font-medium">{bi('Klik badge evaluasi:', 'Click worth tag:')}</span>
          <button
            type="button"
            onClick={() => setWorthState((w) => (w === 'worth' ? 'neutral' : w === 'neutral' ? 'regret' : 'worth'))}
            className={`px-3 py-1 rounded-full font-bold border-0 cursor-pointer transition-colors ${
              worthState === 'worth'
                ? 'bg-[var(--pos-bg)] text-[var(--pos-text)]'
                : worthState === 'regret'
                ? 'bg-[var(--neg-bg)] text-[var(--neg-text)]'
                : 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)]'
            }`}
          >
            {worthState === 'worth' ? 'Worth It' : worthState === 'regret' ? bi('Nyesel', 'Regret') : bi('Biasa', 'Neutral')}
          </button>
        </div>
      </div>
    )
  }

  if (route === 'accounts') {
    const dailyYield = Math.round((bankBalance * 0.035) / 365)
    const monthlyYield = dailyYield * 30
    return (
      <div className="rounded-[16px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col gap-3">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[var(--accent-primary)]">
          <Percent size={13} aria-hidden="true" />
          {bi('Coba Langsung: Simulasi Bunga 3,5% / Tahun', 'Try Live: 3.5% p.a. Daily Interest')}
        </span>
        <RangeSlider
          id="man-bank"
          label={bi('Saldo tabungan', 'Savings balance')}
          valueText={formatMoney(bankBalance, 'IDR', lang)}
          min={500000}
          max={10000000}
          step={500000}
          value={bankBalance}
          onChange={setBankBalance}
        />
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-[12px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3">
            <div className="text-[var(--ink-muted)]">{bi('Per hari (/365)', 'Per day (/365)')}</div>
            <div className="font-mono-num font-bold text-[var(--pos-text)] text-sm mt-0.5">
              <AnimatedMoney value={dailyYield} format={(n) => formatMoney(n, 'IDR', lang)} />
            </div>
          </div>
          <div className="rounded-[12px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3">
            <div className="text-[var(--ink-muted)]">{bi('Estimasi 30 hari', '30-day est.')}</div>
            <div className="font-mono-num font-bold text-[var(--ink-primary)] text-sm mt-0.5">
              <AnimatedMoney value={monthlyYield} format={(n) => formatMoney(n, 'IDR', lang)} />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (route === 'debts') {
    const months = [
      { m: bi('Bulan 1', 'Month 1'), v: 185000 },
      { m: bi('Bulan 2', 'Month 2'), v: 140000 },
      { m: bi('Bulan 3', 'Month 3'), v: 95000 },
    ]
    const activeAmt = months[payLaterSel].v
    const pct = (activeAmt / 1500000) * 100
    return (
      <div className="rounded-[16px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col gap-3">
        <div className="text-[11px] font-bold text-[var(--accent-primary)]">{bi('Coba Langsung: Cicilan Berbeda Tiap Bulan', 'Try Live: Variable Monthly Plan')}</div>
        <div className="grid grid-cols-3 gap-2">
          {months.map((it, idx) => (
            <button
              key={it.m}
              type="button"
              onClick={() => setPayLaterSel(idx)}
              className={`p-2.5 rounded-[12px] border text-left cursor-pointer transition-colors ${
                payLaterSel === idx
                  ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] border-transparent'
                  : 'bg-[var(--bg-surface)] text-[var(--ink-primary)] border-[var(--border-hairline)]'
              }`}
            >
              <div className="text-[10.5px] opacity-75">{it.m}</div>
              <div className="text-xs font-bold font-mono-num mt-0.5">{formatMoney(it.v, 'IDR', lang)}</div>
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between text-xs">
          <span className="text-[var(--ink-secondary)]">{bi('Rasio terhadap gaji Rp 1,5jt:', 'Ratio vs Rp 1.5M income:')}</span>
          <span className={`font-mono-num font-bold ${pct > 10 ? 'text-[var(--neg-text)]' : 'text-[var(--pos-text)]'}`}>
            <AnimatedNumber value={pct} decimals={1} suffix="%" /> {pct > 10 ? bi('(Lewat 10%)', '(Over 10%)') : bi('(Aman)', '(Safe)')}
          </span>
        </div>
      </div>
    )
  }

  if (route === 'cooling') {
    const cpu = Math.round(350000 / coolingUses)
    return (
      <div className="rounded-[16px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-[var(--accent-primary)]">{bi('Coba Langsung: Cost-per-Use (Rp 350rb)', 'Try Live: Cost-per-Use (Rp 350k)')}</span>
          <GlidingTabs
            variant="compact"
            roleMode="group"
            ariaLabel={bi('Jumlah pemakaian', 'Estimated uses')}
            value={String(coolingUses)}
            onChange={(id) => setCoolingUses(Number(id))}
            items={[10, 50, 365].map((u) => ({ id: String(u), label: `${u}x` }))}
          />
        </div>
        <div className="text-lg font-bold font-mono-num text-[var(--ink-primary)]">
          <AnimatedMoney value={cpu} format={(n) => formatMoney(n, 'IDR', lang)} /> <span className="text-xs font-medium text-[var(--ink-muted)]">/ {bi('pakai', 'use')}</span>
        </div>
      </div>
    )
  }

  if (route === 'ai') {
    const samples = [
      { p: 'kopi 25rb cash', out: bi('Pengeluaran · Makan & Minum · Rp 25.000 · Tunai', 'Expense · Food & Drinks · Rp 25,000 · Cash') },
      { p: 'aman gak beli router 350rb?', out: bi('Cek sisa pos Hedon + batas tunggu 48 jam + saran Gemini', 'Checks Fun bucket + 48h rule + Gemini advice') },
      { p: 'isi pertalite 3 liter', out: bi('Bensin & Transport · 3 L x harga Bali · Rp 30.000', 'Fuel & Transport · 3 L x local price · Rp 30,000') },
    ]
    return (
      <div className="rounded-[16px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col gap-3">
        <div className="text-[11px] font-bold text-[var(--accent-primary)]">{bi('Klik Contoh Prompt & Uji di KasKu AI', 'Click a Prompt Sample to Preview')}</div>
        <div className="flex flex-wrap gap-1.5">
          {samples.map((s, idx) => (
            <button
              key={s.p}
              type="button"
              onClick={() => setAiPick(idx)}
              className={`px-3 py-1.5 rounded-full text-[11.5px] font-medium border cursor-pointer ${
                aiPick === idx
                  ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] border-transparent'
                  : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-hairline)]'
              }`}
            >
              "{s.p}"
            </button>
          ))}
        </div>
        <div className="rounded-[12px] bg-[#0E0F12] text-white px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[#86EFAC] font-medium">{samples[aiPick].out}</span>
          {onTryAiPrompt && (
            <button
              type="button"
              onClick={() => onTryAiPrompt(samples[aiPick].p)}
              className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-white text-[#0E0F12] border-0 cursor-pointer shrink-0"
            >
              {bi('Coba di AI →', 'Try in AI →')}
            </button>
          )}
        </div>
      </div>
    )
  }

  if (route === 'categories') {
    const samples = [
      { name: bi('Kos & Listrik', 'Rent & Power'), bucket: bi('Wajib', 'Essentials'), color: '#0E7490', note: bi('Beban dasar bulanan tetap.', 'Fixed essential monthly bill.') },
      { name: bi('Langganan AI', 'AI Tools'), bucket: bi('Belajar & Kerja', 'Growth & Work'), color: '#3B82F6', note: bi('Terpisah dari jajan & makan.', 'Separated from food & snacks.') },
      { name: bi('Kopi QRIS', 'QRIS Coffee'), bucket: bi('Hedon', 'Fun'), color: '#E8960C', note: bi('Terpantau batas jajan mingguan.', 'Tracked under weekly fun cap.') },
      { name: bi('Tabungan Darurat', 'Emergency Jar'), bucket: bi('Tabungan', 'Savings'), color: '#2EC37C', note: bi('Dilindungi dari belanja harian.', 'Shielded from daily spending.') },
    ]
    const cur = samples[catPick]
    return (
      <div className="rounded-[16px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col gap-3">
        <div className="text-[11px] font-bold text-[var(--accent-primary)]">{bi('Coba Langsung: Pemetaan Kategori ke Pos', 'Try Live: Category-to-Envelope Map')}</div>
        <div className="max-w-full overflow-x-auto">
          <GlidingTabs
            variant="compact"
            roleMode="group"
            ariaLabel={bi('Contoh kategori', 'Sample categories')}
            value={String(catPick)}
            onChange={(id) => setCatPick(Number(id))}
            items={samples.map((s, idx) => ({ id: String(idx), label: s.name }))}
          />
        </div>
        <div key={catPick} className="kasku-tab-enter rounded-[12px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: cur.color }} aria-hidden="true" />
            <span className="font-bold text-[var(--ink-primary)]">{cur.bucket}</span>
          </div>
          <span className="text-[11.5px] text-[var(--ink-secondary)] text-right">{cur.note}</span>
        </div>
      </div>
    )
  }

  if (route === 'reports') {
    const yearly = leakAmt * leakDays * 12
    const sharePct = Math.round(((leakAmt * leakDays) / 1_500_000) * 100)
    return (
      <div className="rounded-[16px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col gap-3">
        <div className="text-[11px] font-bold text-[var(--accent-primary)]">{bi('Coba Langsung: Radar Bocor Halus 1 Tahun', 'Try Live: 1-Year Micro-Leak Radar')}</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <RangeSlider id="man-leak-amt" label={bi('Sekali jajan kecil', 'Per small spend')} valueText={formatMoney(leakAmt, 'IDR', lang)} min={15000} max={50000} step={5000} value={leakAmt} onChange={setLeakAmt} />
          <RangeSlider id="man-leak-days" label={bi('Hari / bulan', 'Days / month')} valueText={`${leakDays} ${bi('hari', 'days')}`} min={4} max={28} step={2} value={leakDays} onChange={setLeakDays} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
          <span className="text-[var(--ink-secondary)]">
            {bi('Akumulasi setahun:', '1-year drain:')}{' '}
            <strong className="font-mono-num text-[var(--neg-text)]">
              <AnimatedMoney value={yearly} format={(n) => formatMoney(n, 'IDR', lang)} />
            </strong>
          </span>
          <span className="font-mono-num font-bold text-[var(--ink-primary)]">
            <AnimatedNumber value={sharePct} suffix="%" /> {bi('dari budget Rp 1,5jt', 'of Rp 1.5M plan')}
          </span>
        </div>
      </div>
    )
  }

  if (route === 'budgets') {
    const totalTarget = emNeed * emMonths
    const liquid = Math.round(totalTarget * 0.65)
    const locked = totalTarget - liquid
    return (
      <div className="rounded-[16px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col gap-3">
        <div className="text-[11px] font-bold text-[var(--accent-primary)]">{bi('Coba Langsung: Tangga Dana Darurat', 'Try Live: Emergency Fund Ladder')}</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <RangeSlider id="man-em-need" label={bi('Biaya wajib / bln', 'Monthly basics')} valueText={formatMoney(emNeed, 'IDR', lang)} min={500000} max={5000000} step={100000} value={emNeed} onChange={setEmNeed} />
          <RangeSlider id="man-em-mo" label={bi('Target cadangan', 'Reserve months')} valueText={`${emMonths} ${bi('bulan', 'mo')}`} min={1} max={6} step={1} value={emMonths} onChange={setEmMonths} />
        </div>
        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-[12px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-3 py-2">
            <div className="text-[10.5px] text-[var(--ink-muted)]">{bi('Darurat Cair (65%)', 'Liquid Reserve')}</div>
            <div className="font-mono-num font-bold text-[var(--pos-text)] mt-0.5">
              <AnimatedMoney value={liquid} format={(n) => formatMoney(n, 'IDR', lang)} />
            </div>
          </div>
          <div className="rounded-[12px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-3 py-2">
            <div className="text-[10.5px] text-[var(--ink-muted)]">{bi('Target Kunci (35%)', 'Locked Goal')}</div>
            <div className="font-mono-num font-bold text-[var(--ink-primary)] mt-0.5">
              <AnimatedMoney value={locked} format={(n) => formatMoney(n, 'IDR', lang)} />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (route === 'recurring') {
    const subs = [
      { id: 's1', name: 'Cloud Storage', price: 29000 },
      { id: 's2', name: 'Streaming Video', price: 54000 },
      { id: 's3', name: 'Paket Musik', price: 35000 },
    ]
    const savedYr = subs.reduce((sum, s) => sum + (subsCut[s.id] ? s.price * 12 : 0), 0)
    return (
      <div className="rounded-[16px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
          <span className="text-[var(--accent-primary)]">{bi('Coba Langsung: Simulasi Pangkas Langganan', 'Try Live: Subscription Cut Sim')}</span>
          <span className="font-mono-num text-[var(--pos-text)]">
            {bi('Hemat:', 'Saved:')} <AnimatedMoney value={savedYr} format={(n) => formatMoney(n, 'IDR', lang)} />/{bi('thn', 'yr')}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {subs.map((s) => {
            const cut = Boolean(subsCut[s.id])
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setSubsCut((p) => ({ ...p, [s.id]: !p[s.id] }))}
                className={`p-2.5 rounded-[12px] border text-left cursor-pointer transition-colors ${
                  cut
                    ? 'bg-[var(--pos-bg)] border-[var(--pos-border)] text-[var(--pos-text)]'
                    : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--ink-primary)]'
                }`}
              >
                <div className="text-[12px] font-bold">{s.name}</div>
                <div className="text-[11px] font-mono-num opacity-80">{formatMoney(s.price, 'IDR', lang)}/bln · {cut ? bi('Di-cut', 'Cut') : bi('Wajib', 'Keep')}</div>
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  if (route === 'learn') {
    return (
      <div className="rounded-[16px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col gap-3">
        <div className="text-[11px] font-bold text-[var(--accent-primary)]">{bi('Kuis Kilat: Beli Barang Rp 450rb', 'Quick Quiz: Rp 450k Item')}</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setMiniQuiz('paylater')}
            className={`px-3 py-2.5 rounded-[12px] border text-left text-xs font-semibold cursor-pointer ${
              miniQuiz === 'paylater'
                ? 'bg-[var(--neg-bg)] border-[var(--neg-border)] text-[var(--neg-text)]'
                : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--ink-primary)]'
            }`}
          >
            {bi('PayLater 0% + admin Rp 28,5rb', '0% PayLater + Rp 28.5k fees')}
          </button>
          <button
            type="button"
            onClick={() => setMiniQuiz('cash')}
            className={`px-3 py-2.5 rounded-[12px] border text-left text-xs font-semibold cursor-pointer ${
              miniQuiz === 'cash'
                ? 'bg-[var(--pos-bg)] border-[var(--pos-border)] text-[var(--pos-text)]'
                : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--ink-primary)]'
            }`}
          >
            {bi('Tunda 48 jam & bayar tunai', 'Pause 48h & pay cash')}
          </button>
        </div>
        {miniQuiz && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className={miniQuiz === 'cash' ? 'text-[var(--pos-text)] font-semibold' : 'text-[var(--neg-text)] font-semibold'}>
              {miniQuiz === 'cash'
                ? bi('Tepat! Hemat Rp 28.500 biaya admin & rasio utang tetap 0%.', 'Right! Saves Rp 28,500 in fees with 0% debt ratio.')
                : bi('Kurang pas: label 0% tetap menguras biaya admin Rp 28.500.', 'Watch out: 0% still adds Rp 28,500 in hidden fees.')}
            </span>
            {onNavigate && (
              <button type="button" onClick={() => onNavigate('learn')} className="btn btn-primary rounded-full min-h-[30px] px-3 text-[11px]">
                {bi('Buka Lab Praktik →', 'Open Lab →')}
              </button>
            )}
          </div>
        )}
      </div>
    )
  }

  if (route === 'settings') {
    return (
      <div className="rounded-[16px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold text-[var(--accent-primary)]">{bi('Coba Langsung: Mode Privasi Nominal', 'Try Live: Privacy Blur')}</div>
          <div className={`text-lg font-bold font-mono-num text-[var(--ink-primary)] mt-1 ${demoMask ? 'blur-[6px] select-none' : ''}`}>
            Rp 2.450.000
          </div>
        </div>
        <button
          type="button"
          onClick={() => setDemoMask((v) => !v)}
          className="btn btn-secondary rounded-full min-h-[34px] px-4 text-xs"
        >
          {demoMask ? bi('Tampilkan Nominal', 'Show Balance') : bi('Samarkan Nominal', 'Blur Balance')}
        </button>
      </div>
    )
  }

  if (route === 'admin') {
    return (
      <div className="rounded-[16px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-[var(--accent-primary)]">{bi('Isolasi Data Admin vs Finansial', 'Admin vs Ledger Isolation')}</span>
          <GlidingTabs
            variant="compact"
            roleMode="group"
            ariaLabel={bi('Pilih tampilan data', 'Choose data view')}
            value={adminView}
            onChange={(id) => setAdminView(id)}
            items={[
              { id: 'admin', label: bi('Akses Admin', 'Admin Access') },
              { id: 'user', label: bi('Data Finansial User', 'User Ledger') },
            ]}
          />
        </div>
        <div key={adminView} className="kasku-tab-enter text-xs text-[var(--ink-secondary)] rounded-[12px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-3.5 py-2.5">
          {adminView === 'admin'
            ? bi('Boleh: kelola kode undangan, status akun, reset sandi sementara, dan berbagi Gemini key server.', 'Allowed: invite codes, account status, temp resets, and shared Gemini server key.')
            : bi('Terkunci penuh: admin tidak pernah bisa membaca saldo, transaksi, anggaran, atau catatan utang pengguna.', 'Strictly blocked: admin can never view user balances, transactions, budgets, or debts.')}
        </div>
      </div>
    )
  }

  return null
}

export function ManualPage({ isAdmin, onNavigate, onStartPageTour, onTryAiPrompt, onOpenFloatingAi }: Props) {
  const { lang, bi } = usePreferences()
  const searchRef = useRef<HTMLInputElement>(null)
  const suppressSlashUntilRef = useRef(0)
  const chapterRailRef = useRef<HTMLDivElement>(null)
  const chapterPillRef = useRef<HTMLSpanElement>(null)
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<ManualGroup>('all')
  const [selectedRoute, setSelectedRoute] = useState<PageRoute>('overview')
  const [activeStepIdx, setActiveStepIdx] = useState(0)
  const [openFaq, setOpenFaq] = useState<number | null>(0)
  const [understood, setUnderstood] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem('kasku_manual_read_v2') || '{}')
    } catch {
      return {}
    }
  })

  // Keyboard shortcut `/` (without Shift) in capture phase to focus search cleanly with zero stray `/`
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return
      if (e.key === '/' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        e.stopPropagation()
        suppressSlashUntilRef.current = performance.now() + 180
        window.requestAnimationFrame(() => searchRef.current?.focus())
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const visibleAll = useMemo(
    () => MANUAL_ENTRIES.filter((e) => !e.adminOnly || isAdmin),
    [isAdmin],
  )

  const items = useMemo(() => {
    const q = query.trim().toLowerCase()
    return visibleAll.filter((entry) => {
      if (group !== 'all' && entry.group !== group) return false
      if (!q) return true
      const hay = [
        entry.titleId,
        entry.titleEn,
        entry.summaryId,
        entry.summaryEn,
        entry.groupLabelId,
        entry.groupLabelEn,
        ...entry.keywords,
        ...entry.steps.flatMap((s) => [s.titleId, s.titleEn, s.bodyId, s.bodyEn]),
      ]
        .join(' ')
        .toLowerCase()
      return hay.includes(q)
    })
  }, [visibleAll, group, query])

  const activeEntry = items.find((i) => i.route === selectedRoute) || items[0] || visibleAll[0]
  const activeEntryIdx = Math.max(0, items.findIndex((i) => i.route === activeEntry?.route))
  const chapterSlideCls = useSlideDirection(activeEntryIdx)
  const stepSlideCls = useSlideDirection(activeStepIdx)
  useVerticalGlidingPill(chapterRailRef, chapterPillRef, `${group}:${query}:${activeEntry?.route || ''}`)

  const selectChapter = (r: PageRoute) => {
    setSelectedRoute(r)
    setActiveStepIdx(0)
    setOpenFaq(0)
  }

  // Global ArrowLeft / ArrowRight to step between Manual Book chapters when not typing or in an overlay
  useEffect(() => {
    if (items.length <= 1) return
    const onArrowKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
      if (isTypingTarget(e.target) || hasOpenBlockingOverlay()) return
      const targetEl = e.target instanceof HTMLElement ? e.target : null
      if (targetEl?.closest('[role="tablist"], [role="group"], [role="slider"], input[type="range"]')) return
      const idx = items.findIndex((i) => i.route === activeEntry?.route)
      if (idx < 0) return
      e.preventDefault()
      const next =
        e.key === 'ArrowRight'
          ? items[(idx + 1) % items.length]
          : items[(idx - 1 + items.length) % items.length]
      selectChapter(next.route)
    }
    window.addEventListener('keydown', onArrowKey)
    return () => window.removeEventListener('keydown', onArrowKey)
  }, [items, activeEntry?.route])

  const toggleUnderstood = (r: PageRoute) => {
    setUnderstood((prev) => {
      const next = { ...prev, [r]: !prev[r] }
      try {
        localStorage.setItem('kasku_manual_read_v2', JSON.stringify(next))
      } catch {
        /* ignore */
      }
      return next
    })
  }

  const readCount = visibleAll.filter((e) => understood[e.route]).length
  const readPct = Math.round((readCount / Math.max(1, visibleAll.length)) * 100)

  const groups: { id: ManualGroup; label: string }[] = [
    { id: 'all', label: bi('Semua', 'All') },
    { id: 'main', label: bi('Utama', 'Main') },
    { id: 'finance', label: bi('Keuangan', 'Finance') },
    { id: 'plan', label: bi('Perencanaan', 'Planning') },
    { id: 'tools', label: bi('Alat', 'Tools') },
    { id: 'system', label: bi('Sistem', 'System') },
  ]

  return (
    <div className="flex flex-col gap-5 sm:gap-6 pb-16 md:pb-8">
      {/* Jordan Hughes Support & Docs Studio Hero */}
      <section data-tour="manual-header" className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 surface-card p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <KasKuLogo size={32} />
                <h2 className="text-[20px] sm:text-[22px] font-bold tracking-[-0.025em] text-[var(--ink-primary)] m-0">
                  {bi('Manual Book KasKu', 'KasKu Manual Book')}
                </h2>
                <span className="text-[11px] font-bold font-mono-num px-2.5 py-0.5 rounded-full bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                  v1.2.1
                </span>
              </div>
              <span className="text-[11.5px] font-mono-num font-semibold text-[var(--ink-secondary)]">
                <AnimatedNumber value={readCount} />/{visibleAll.length} {bi('paham', 'read')}
              </span>
            </div>

            <p className="text-[13px] text-[var(--ink-secondary)] m-0 leading-relaxed">
              {bi(
                'Panduan ringkas & interaktif semua fitur v1.2.1. Pilih bab di kiri untuk mencoba mini-simulasi atau mulai tur halaman langsung.',
                'An interactive field guide for every v1.2.1 screen. Pick any chapter to test its mini-sandbox or launch its live tour.',
              )}
            </p>

            {/* Instant Search Bar */}
            <div className="relative">
              <label htmlFor="manual-search" className="sr-only">
                {bi('Cari bab panduan', 'Search guide chapter')}
              </label>
              <Search
                size={15}
                aria-hidden="true"
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] pointer-events-none"
              />
              <input
                ref={searchRef}
                id="manual-search"
                type="search"
                value={query}
                onBeforeInput={(e) => {
                  const data = (e.nativeEvent as InputEvent).data
                  if (performance.now() < suppressSlashUntilRef.current && data === '/') {
                    e.preventDefault()
                    suppressSlashUntilRef.current = 0
                  }
                }}
                onChange={(e) => {
                  const next = e.target.value
                  if (performance.now() < suppressSlashUntilRef.current && next === '/' && query === '') {
                    suppressSlashUntilRef.current = 0
                    return
                  }
                  setQuery(next)
                }}
                placeholder={bi('Cari topik: bensin, bunga, AI...', 'Search: fuel, interest, AI...')}
                className="input-field min-h-[42px] pl-10 pr-16 text-[13px]"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label={bi('Bersihkan pencarian', 'Clear search')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] text-[var(--ink-secondary)] border-0 flex items-center justify-center cursor-pointer"
                >
                  <X size={12} />
                </button>
              ) : (
                <span className="hidden sm:inline-flex items-center justify-center absolute right-3 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-[6px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[10.5px] font-mono-num font-bold text-[var(--ink-muted)] pointer-events-none">
                  /
                </span>
              )}
            </div>
            {/* Topik Populer quick jumps (balances Hero height cleanly with zero dead void) */}
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[11px] font-semibold text-[var(--ink-muted)] mr-1">
                {bi('Topik populer:', 'Popular:')}
              </span>
              {(
                [
                  { label: bi('Bensin Bali', 'Fuel Bali'), route: 'transactions' as PageRoute },
                  { label: bi('Bunga 3,5%', '3.5% Yield'), route: 'accounts' as PageRoute },
                  { label: bi('PayLater 10%', 'PayLater 10%'), route: 'debts' as PageRoute },
                  { label: bi('Tunggu 48 Jam', '48h Pause'), route: 'cooling' as PageRoute },
                  { label: bi('Asisten AI', 'AI Assistant'), route: 'ai' as PageRoute },
                ]
              ).map((chip) => (
                <button
                  key={chip.route}
                  type="button"
                  onClick={() => {
                    setGroup('all')
                    setQuery('')
                    selectChapter(chip.route)
                  }}
                  className="px-2.5 py-1 rounded-full bg-[var(--bg-canvas)] hover:bg-[var(--accent-primary-soft)] border border-[var(--border-hairline)] hover:border-[var(--accent-primary-border)] text-[11px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--accent-primary)] cursor-pointer transition-colors"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-3">
            {/* Gliding Group Chips (sized cleanly so all 6 fit without clipping) */}
            <div className="max-w-full overflow-x-auto">
              <GlidingTabs
                variant="finstack"
                roleMode="group"
                ariaLabel={bi('Filter kelompok menu', 'Filter menu group')}
                value={group}
                onChange={(id) => setGroup(id)}
                className="!p-[5px] !gap-0.5"
                buttonClassName="!min-h-[32px] !px-2.5 !text-[11.5px]"
                items={groups.map((g) => ({ id: g.id, label: g.label }))}
              />
            </div>

            {/* Reading Progress */}
            <div className="h-[6px] rounded-full bg-[var(--bar-track-bg)] overflow-hidden">
              <div className="h-full rounded-full bg-[#2EC37C] transition-[width] duration-300" style={{ width: `${readPct}%` }} />
            </div>
          </div>
        </div>

        {/* Right: Square-proportioned Alif Frosted Glass Active Chapter Card */}
        <div className="lg:col-span-5 flex">
          <div className="w-full h-full surface-card p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent-primary)]">
                  {bi('Pusat Bab Aktif', 'Active Chapter')}
                </span>
                <div className="text-[18px] font-bold tracking-[-0.02em] text-[var(--ink-primary)] mt-1 truncate">
                  {activeEntry ? bi(activeEntry.titleId, activeEntry.titleEn) : ''}
                </div>
                <div className="text-[12px] text-[var(--ink-secondary)] mt-0.5">
                  {activeEntry ? `${bi(activeEntry.groupLabelId, activeEntry.groupLabelEn)} · ${activeEntry.steps.length} ${bi('langkah panduan', 'guide steps')}` : ''}
                </div>
              </div>

              <div className="relative w-[72px] h-[72px] shrink-0">
                <svg viewBox="0 0 80 80" className="w-full h-full -rotate-90" aria-hidden="true">
                  <circle cx="40" cy="40" r="32" fill="none" stroke="var(--bar-track-bg)" strokeWidth="7" />
                  <circle
                    cx="40"
                    cy="40"
                    r="32"
                    fill="none"
                    stroke="var(--accent-mint-vivid)"
                    strokeWidth="7"
                    strokeLinecap="round"
                    strokeDasharray={`${Math.max(0.05, readPct / 100) * 201} 201`}
                    className="transition-[stroke-dasharray] duration-300 ease-out"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-[16px] font-bold font-mono-num leading-none text-[var(--ink-primary)]">{readCount}/{visibleAll.length}</span>
                  <span className="text-[9px] font-medium text-[var(--ink-muted)] mt-0.5">{bi('Paham', 'Read')}</span>
                </div>
              </div>
            </div>

            {activeEntry && (
              <div className="rounded-[18px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col gap-2.5 my-auto">
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-[13px] bg-[var(--accent-primary-soft)] border border-[var(--accent-primary-border)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                    <activeEntry.Icon size={19} aria-hidden="true" />
                  </span>
                  <p className="text-[12.5px] font-medium text-[var(--ink-primary)] m-0 leading-snug">
                    {bi(activeEntry.summaryId, activeEntry.summaryEn)}
                  </p>
                </div>
                <div className="rounded-[12px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-3 py-2 text-[11.5px] text-[var(--ink-secondary)] leading-relaxed">
                  <strong className="text-[var(--ink-primary)]">{bi('Inti prinsip: ', 'Core principle: ')}</strong>
                  {bi(activeEntry.principleId, activeEntry.principleEn)}
                </div>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (onOpenFloatingAi) onOpenFloatingAi()
                  else onNavigate('ai')
                }}
                className="btn btn-primary flex-1 rounded-full min-h-[40px] px-3.5 text-[12px] justify-between"
              >
                <span>{bi('Tanya AI', 'Ask AI')}</span>
                <kbd className="font-mono-num text-[10.5px] opacity-85">Ctrl+K</kbd>
              </button>
              <button
                type="button"
                onClick={() => onStartPageTour(activeEntry.route)}
                className="btn btn-secondary flex-1 rounded-full min-h-[40px] px-3.5 text-[12px] justify-between"
              >
                <span>{bi('Mulai Tur', 'Launch Tour')}</span>
                <HelpCircle size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Split-Pane Interactive Handbook */}
      <div data-tour="manual-grid" className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Sticky Left Navigation Rail (scroll strip on mobile, stacked list on desktop) */}
        <aside className="lg:col-span-4 lg:sticky lg:top-4 surface-card p-3 sm:p-4 flex flex-col gap-2">
          <div className="hidden lg:flex items-center justify-between px-2 pb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
              {bi('Daftar Bab', 'Chapters')} ({items.length})
            </span>
          </div>

          {items.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)] p-3 m-0 text-center">
              {bi('Bab tidak ketemu. Coba kata lain.', 'No matching chapters found.')}
            </p>
          ) : (
            <div
              ref={chapterRailRef}
              className="kasku-gliding-rail flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-x-visible pb-1 lg:pb-0"
            >
              <span
                ref={chapterPillRef}
                aria-hidden="true"
                className="hidden lg:block kasku-gliding-rail-pill"
                style={{ opacity: 0 }}
              />
              {items.map((item) => {
                const isAct = activeEntry.route === item.route
                const isRead = Boolean(understood[item.route])
                return (
                  <button
                    key={item.route}
                    type="button"
                    data-rail-active={isAct ? 'true' : 'false'}
                    onClick={() => selectChapter(item.route)}
                    className={`kasku-gliding-rail-item shrink-0 lg:w-full text-left px-3 py-2.5 rounded-[14px] border cursor-pointer transition-colors flex items-center gap-2.5 ${
                      isAct
                        ? 'max-lg:bg-[var(--nav-active-bg)] text-[var(--nav-active-text)] border-transparent max-lg:shadow-[var(--shadow-active)]'
                        : 'bg-[var(--bg-canvas)] lg:bg-transparent border-[var(--border-hairline)] lg:border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    <item.Icon
                      size={15}
                      aria-hidden="true"
                      className={`shrink-0 ${isAct ? 'text-[var(--nav-active-icon)]' : 'text-[var(--ink-muted)]'}`}
                    />
                    <span className="text-[12.5px] font-semibold whitespace-nowrap lg:truncate lg:flex-1">
                      {bi(item.titleId, item.titleEn)}
                    </span>
                    {isRead && (
                      <span
                        className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${
                          isAct
                            ? 'bg-[var(--nav-active-chip-bg)] text-[var(--nav-active-text)]'
                            : 'bg-[var(--pos-bg)] text-[var(--pos-text)]'
                        }`}
                        aria-label={bi('Sudah paham', 'Read')}
                      >
                        <Check size={10} strokeWidth={3} />
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          )}
        </aside>

        {/* Right Interactive Chapter Stage */}
        {activeEntry && (
          <section key={activeEntry.route} className={`${chapterSlideCls} lg:col-span-8 surface-card p-5 sm:p-6 flex flex-col gap-5`}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <span className="w-10 h-10 rounded-[12px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                  <activeEntry.Icon size={20} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                    {bi(activeEntry.groupLabelId, activeEntry.groupLabelEn)}
                  </span>
                  <h3 className="text-[20px] font-bold text-[var(--ink-primary)] tracking-[-0.02em] m-0">
                    {bi(activeEntry.titleId, activeEntry.titleEn)}
                  </h3>
                  <p className="text-[13px] text-[var(--ink-secondary)] mt-1 m-0 leading-relaxed">
                    {bi(activeEntry.summaryId, activeEntry.summaryEn)}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => toggleUnderstood(activeEntry.route)}
                aria-pressed={Boolean(understood[activeEntry.route])}
                className={`btn rounded-full min-h-[34px] text-xs px-3.5 shrink-0 ${
                  understood[activeEntry.route]
                    ? 'bg-[var(--pos-bg)] text-[var(--pos-text)] border-[var(--pos-border)]'
                    : 'btn-secondary'
                }`}
              >
                <Check size={14} aria-hidden="true" />
                <span>{understood[activeEntry.route] ? bi('Sudah Paham', 'Read') : bi('Tandai Paham', 'Mark Read')}</span>
              </button>
            </div>

            {/* Interactive Mini-Sandbox (covered for every chapter) */}
            <ManualMiniSandbox route={activeEntry.route} onTryAiPrompt={onTryAiPrompt} onNavigate={onNavigate} />

            {/* Core Financial Theory: Principle + Common Pitfall */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-[16px] bg-[var(--pos-bg)] border border-[var(--pos-border)] p-4 flex flex-col gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--pos-text)]">
                  {bi('Prinsip Keuangan', 'Key Principle')}
                </span>
                <p className="text-[12.5px] text-[var(--ink-primary)] m-0 leading-relaxed">
                  {bi(activeEntry.principleId, activeEntry.principleEn)}
                </p>
              </div>
              <div className="rounded-[16px] bg-[var(--warn-bg)] border border-[var(--warn-border)] p-4 flex flex-col gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--warn-text)]">
                  {bi('Kesalahan Umum', 'Common Pitfall')}
                </span>
                <p className="text-[12.5px] text-[var(--ink-primary)] m-0 leading-relaxed">
                  {bi(activeEntry.pitfallId, activeEntry.pitfallEn)}
                </p>
              </div>
            </div>

            {/* Alif Connected 2-Tier Horizontal 3-Step Workflow Stepper (unobstructed line on mobile & desktop) */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[12px] font-bold text-[var(--ink-primary)]">
                  {bi('Alur 3 Langkah', '3-Step Flow')}
                </div>
                <span className="text-[11px] font-mono-num font-semibold text-[var(--ink-muted)]">
                  0{activeStepIdx + 1} / 0{activeEntry.steps.length}
                </span>
              </div>
              <div className="relative grid grid-cols-3 gap-2 sm:gap-3">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-[16.66%] right-[16.66%] top-[15px] h-[2.5px] rounded-full bg-[var(--bar-track-bg)] z-0 overflow-hidden"
                >
                  <span
                    className="block h-full rounded-full bg-[var(--accent-primary)] transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    style={{ width: `${(activeStepIdx / Math.max(1, activeEntry.steps.length - 1)) * 100}%` }}
                  />
                </span>
                {activeEntry.steps.map((st, idx) => {
                  const act = activeStepIdx === idx
                  const passed = idx < activeStepIdx
                  return (
                    <button
                      key={st.titleId}
                      type="button"
                      aria-current={act ? 'step' : undefined}
                      onClick={() => setActiveStepIdx(idx)}
                      className="group flex flex-col items-center gap-2.5 bg-transparent border-0 p-0 cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] rounded-[14px]"
                    >
                      <span
                        className={`relative z-10 w-8 h-8 rounded-full text-[11.5px] font-mono-num font-bold inline-flex items-center justify-center shrink-0 border-2 transition-[transform,background-color,border-color,box-shadow] duration-200 ${
                          act
                            ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] border-[var(--accent-primary)] ring-4 ring-[var(--accent-primary)]/18 scale-105'
                            : passed
                            ? 'bg-[var(--step-done-bg)] text-[var(--pos-text)] border-[var(--pos-bar)]'
                            : 'bg-[var(--bg-surface)] text-[var(--ink-muted)] border-[var(--border-strong)] group-hover:border-[var(--accent-primary)]/60 group-hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        {passed ? <Check size={13} strokeWidth={3} aria-hidden="true" /> : `0${idx + 1}`}
                      </span>
                      <div
                        className={`w-full flex-1 rounded-[14px] px-2.5 py-2.5 sm:px-3 sm:py-3 border text-center sm:text-left transition-colors ${
                          act
                            ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary-border)] text-[var(--ink-primary)] shadow-[var(--glass-highlight)]'
                            : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--ink-secondary)] group-hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div className="text-[11.5px] sm:text-[12px] font-bold leading-snug">
                          {bi(st.titleId, st.titleEn)}
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
              <div key={activeStepIdx} className={`${stepSlideCls} rounded-[16px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3`}>
                <div className="text-[13px] text-[var(--ink-secondary)] leading-relaxed min-w-0">
                  <strong className="text-[var(--ink-primary)] block mb-1">
                    0{activeStepIdx + 1} · {bi(activeEntry.steps[activeStepIdx].titleId, activeEntry.steps[activeStepIdx].titleEn)}
                  </strong>
                  {bi(activeEntry.steps[activeStepIdx].bodyId, activeEntry.steps[activeStepIdx].bodyEn)}
                </div>
                <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                  <button
                    type="button"
                    disabled={activeStepIdx === 0}
                    onClick={() => setActiveStepIdx((i) => Math.max(0, i - 1))}
                    aria-label={bi('Langkah sebelumnya', 'Previous step')}
                    className="w-8 h-8 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] inline-flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    <ChevronLeft size={15} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={activeStepIdx >= activeEntry.steps.length - 1}
                    onClick={() => setActiveStepIdx((i) => Math.min(activeEntry.steps.length - 1, i + 1))}
                    aria-label={bi('Langkah berikutnya', 'Next step')}
                    className="w-8 h-8 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] inline-flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    <ChevronRight size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>

            {/* Expandable FAQ Accordion */}
            {activeEntry.faqs.length > 0 && (
              <div className="flex flex-col gap-2">
                <div className="text-[12px] font-bold text-[var(--ink-primary)]">
                  {bi('Tanya Jawab Cepat', 'Quick FAQ')}
                </div>
                {activeEntry.faqs.map((f, idx) => {
                  const isOpen = openFaq === idx
                  return (
                    <div key={f.qId} className="rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] overflow-hidden">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpenFaq(isOpen ? null : idx)}
                        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left bg-transparent border-0 cursor-pointer text-[13px] font-semibold text-[var(--ink-primary)]"
                      >
                        <span>{lang === 'en' ? f.qEn : f.qId}</span>
                        <ChevronDown
                          size={15}
                          aria-hidden="true"
                          className={`shrink-0 text-[var(--ink-muted)] transition-transform duration-180 ${isOpen ? 'rotate-180' : ''}`}
                        />
                      </button>
                      <div className="kasku-expand" data-open={isOpen}>
                        <div className="kasku-expand-inner">
                          <p className="px-4 pb-3.5 pt-0 m-0 text-xs text-[var(--ink-secondary)] leading-relaxed">
                            {lang === 'en' ? f.aEn : f.aId}
                          </p>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            {/* Direct Launch & Chapter Prev/Next Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-[var(--border-hairline)]">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate(activeEntry.route)}
                  className="btn btn-primary rounded-full px-5 text-xs"
                >
                  <span>{bi('Buka Halaman', 'Open Page')}</span>
                  <ArrowUpRight size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onStartPageTour(activeEntry.route)}
                  className="btn btn-secondary rounded-full px-4 text-xs"
                >
                  <HelpCircle size={14} aria-hidden="true" />
                  <span>{bi('Mulai Tur', 'Launch Tour')}</span>
                </button>
              </div>
              {items.length > 1 && (() => {
                const curIdx = items.findIndex((x) => x.route === activeEntry.route)
                const prevItem = curIdx > 0 ? items[curIdx - 1] : null
                const nextItem = curIdx >= 0 && curIdx < items.length - 1 ? items[curIdx + 1] : null
                return (
                  <div className="flex items-center gap-1.5">
                    {prevItem && (
                      <button
                        type="button"
                        onClick={() => selectChapter(prevItem.route)}
                        className="btn btn-ghost rounded-full min-h-[34px] px-3 text-xs"
                      >
                        ← {bi('Sebelumnya', 'Prev')}
                      </button>
                    )}
                    {nextItem && (
                      <button
                        type="button"
                        onClick={() => selectChapter(nextItem.route)}
                        className="btn btn-secondary rounded-full min-h-[34px] px-3 text-xs"
                      >
                        {bi('Bab Berikutnya', 'Next Chapter')} →
                      </button>
                    )}
                  </div>
                )
              })()}
            </div>
          </section>
        )}
      </div>

      {/* Bottom Rhythm + Keyboard Shortcuts Strip */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          {
            Icon: Timer,
            tag: bi('30 detik / hari', '30 sec / day'),
            title: bi('Catat lewat Tanya AI (Kanan Bawah)', 'Quick Log via Floating AI'),
            desc: bi(
              'Tekan Ctrl+K atau tombol Tanya AI di pojok kanan bawah untuk catat 1 baris tanpa form panjang.',
              'Press Ctrl+K or the bottom-right AI pill for 1-line logging without long forms.',
            ),
          },
          {
            Icon: CalendarCheck2,
            tag: bi('2 menit / minggu', '2 min / week'),
            title: bi('Check-in Saldo Anggaran', 'Envelope Check-in'),
            desc: bi(
              'Cek sisa saldo amplop tiap akhir pekan agar kebiasaan tetap tenang tanpa catat semua receh.',
              'Review remaining envelopes once a week without logging every tiny coin.',
            ),
          },
          {
            Icon: TrendingUp,
            tag: bi('1x / bulan', '1x / month'),
            title: bi('Cek Inflasi & Bocor Halus', 'Inflation & Leaks Check'),
            desc: bi(
              'Buka menu Laporan buat pangkas langganan naik harga, biaya admin, dan transaksi kecil berulang.',
              'Open Reports to trim price hikes, admin fees, and creeping micro-spends.',
            ),
          },
        ].map((r) => (
          <div key={r.tag} className="surface-card p-4 flex items-start gap-3">
            <span className="w-9 h-9 rounded-[10px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <r.Icon size={17} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <span className="text-[11px] font-bold text-[var(--accent-primary)]">{r.tag}</span>
              <div className="text-[13.5px] font-bold text-[var(--ink-primary)] mt-0.5">{r.title}</div>
              <p className="text-xs text-[var(--ink-secondary)] mt-0.5 m-0 leading-relaxed">{r.desc}</p>
            </div>
          </div>
        ))}
      </section>

      <section className="surface-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-xs font-bold text-[var(--ink-primary)]">
          <Keyboard size={15} className="text-[var(--accent-primary)]" aria-hidden="true" />
          <span>{bi('Pintasan Keyboard', 'Keyboard Shortcuts')}</span>
        </div>
        <div className="flex flex-wrap gap-3 text-xs text-[var(--ink-secondary)]">
          {[
            { k: 'Ctrl + K', v: bi('Tanya AI', 'Open AI') },
            { k: '/', v: bi('AI / Cari Manual', 'AI / Manual Search') },
            { k: '?', v: bi('Tur Halaman', 'Page Tour') },
            { k: '← / →', v: bi('Geser Tab / Bab / Tur', 'Switch Tab / Chapter / Tour') },
            { k: 'Esc', v: bi('Tutup Popup', 'Close Popup') },
          ].map((sc) => (
            <span key={sc.k} className="inline-flex items-center gap-1.5">
              <kbd className="px-2 py-0.5 rounded-[6px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] font-mono-num text-[11px] font-bold text-[var(--ink-primary)]">
                {sc.k}
              </kbd>
              <span>{sc.v}</span>
            </span>
          ))}
        </div>
      </section>
    </div>
  )
}
