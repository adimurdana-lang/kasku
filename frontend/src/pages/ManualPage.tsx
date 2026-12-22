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
import { TiltCard3D } from '../components/ui/TiltCard3D'
import manual3dImg from '../assets/3d/manual-3d.jpg'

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
    summaryId: 'Latih keputusan lewat 6 kasus interaktif, pembagi gaji Custom %, 4 alat uji belanja, & skor kebiasaan.',
    summaryEn: 'Practice with 6 interactive cases, custom income splitting, 4 spend calculators, and habit score.',
    keywords: ['lab', 'praktik', 'kasus', 'simulator', 'bagi pemasukan', 'skor', 'kebiasaan'],
    Icon: BookOpen,
    steps: [
      { titleId: 'Mainkan 6 Latihan Kasus', titleEn: 'Complete 6 Case Drills', bodyId: 'Pilih opsi terbaik lalu baca grafik dampak Rupiah agar bias belanja makin gampang dikenali.', bodyEn: 'Pick an option and inspect the Rupiah impact chart for instant feedback.' },
      { titleId: 'Bagi Pemasukan sekali klik', titleEn: 'Auto-split income', bodyId: 'Pilih Bulanan, Bonus 50/30/20, atau Custom % untuk mencatat & memperbarui batas anggaran sekaligus.', bodyEn: 'Use Monthly, Bonus, or Custom % modes to log income and update buckets together.' },
      { titleId: 'Pantau 4 Pilar Skor', titleEn: 'Track 4 mastery pillars', bodyId: 'Gabungkan skor kasus, kebiasaan harian, streak check-in, dan penghematan 48 jam.', bodyEn: 'Combines drills, habits, check-in streaks, and 48h cooling saves.' },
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
    summaryEn: 'Switch ID/EN, dark mode, privacy blur, Argon2id password, CSV/JSON backups, and Gemini key.',
    keywords: ['pengaturan', 'bahasa', 'dark mode', 'gelap', 'privasi', 'backup', 'export', 'gemini'],
    Icon: Settings,
    steps: [
      { titleId: 'Sesuaikan tampilan seragam', titleEn: 'Adjust display options', bodyId: 'Sakelar Bahasa, Mode Gelap, dan Mode Privasi Nominal ada di satu panel rapi.', bodyEn: 'Language, Dark Mode, and Privacy Blur live together in one panel.' },
      { titleId: 'Amankan akun & sesi', titleEn: 'Manage account security', bodyId: 'Ganti password kuat, cek perangkat login aktif, dan unduh backup data berkala.', bodyEn: 'Update strong passwords, review active sessions, and export backups anytime.' },
      { titleId: 'Ulangi wizard atau tur', titleEn: 'Replay setup or tours', bodyId: 'Kamu bisa mengulang setup 4 langkah awal atau tur halaman mana pun kapan saja.', bodyEn: 'Replay the 4-step setup wizard or any page walkthrough whenever needed.' },
    ],
    faqs: [
      { qId: 'Bagaimana cara kembali ke mode terang?', qEn: 'How to toggle light/dark mode?', aId: 'Klik ikon bulan/matahari di kanan atas header atau melalui panel Preferensi Tampilan di Pengaturan.', aEn: 'Click the moon/sun icon in the top header or inside Settings Display Preferences.' },
    ],
  },
]

function ManualMiniSandbox({
  route,
  onTryAiPrompt,
}: {
  route: PageRoute
  onTryAiPrompt?: (prompt: string) => void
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
        <div className="flex flex-wrap gap-1.5">
          {labels.map((it, idx) => (
            <button
              key={it.t}
              type="button"
              onClick={() => setMiniDashTab(idx)}
              className={`px-3 py-1.5 rounded-full text-[11.5px] font-semibold border-0 cursor-pointer transition-colors ${
                miniDashTab === idx
                  ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]'
                  : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {it.t}
            </button>
          ))}
        </div>
        <div className="rounded-[12px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-3.5 py-2.5 text-xs font-medium text-[var(--ink-primary)]">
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
          <div className="inline-flex gap-1.5">
            {(['pertalite', 'pertamax'] as const).map((ft) => (
              <button
                key={ft}
                type="button"
                onClick={() => setFuelType(ft)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer capitalize ${
                  fuelType === ft
                    ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] border-transparent'
                    : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-hairline)]'
                }`}
              >
                {ft}
              </button>
            ))}
          </div>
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
            <div className="font-mono-num font-bold text-[var(--pos-text)] text-sm mt-0.5">{formatMoney(dailyYield, 'IDR', lang)}</div>
          </div>
          <div className="rounded-[12px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3">
            <div className="text-[var(--ink-muted)]">{bi('Estimasi 30 hari', '30-day est.')}</div>
            <div className="font-mono-num font-bold text-[var(--ink-primary)] text-sm mt-0.5">{formatMoney(monthlyYield, 'IDR', lang)}</div>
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
            {pct.toFixed(1)}% {pct > 10 ? bi('(Lewat 10%)', '(Over 10%)') : bi('(Aman)', '(Safe)')}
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
          <div className="inline-flex gap-1.5">
            {[10, 50, 365].map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => setCoolingUses(u)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-mono-num font-bold border cursor-pointer ${
                  coolingUses === u
                    ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] border-transparent'
                    : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-hairline)]'
                }`}
              >
                {u}x
              </button>
            ))}
          </div>
        </div>
        <div className="text-lg font-bold font-mono-num text-[var(--ink-primary)]">
          {formatMoney(cpu, 'IDR', lang)} <span className="text-xs font-medium text-[var(--ink-muted)]">/ {bi('pakai', 'use')}</span>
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

  return null
}

export function ManualPage({ isAdmin, onNavigate, onStartPageTour, onTryAiPrompt, onOpenFloatingAi }: Props) {
  const { lang, bi } = usePreferences()
  const searchRef = useRef<HTMLInputElement>(null)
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

  // Keyboard shortcut `/` to focus search cleanly
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      if (e.key === '/' && !typing) {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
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

  const selectChapter = (r: PageRoute) => {
    setSelectedRoute(r)
    setActiveStepIdx(0)
    setOpenFaq(0)
  }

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
    <div className="flex flex-col gap-5 sm:gap-6">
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
                  v2.1
                </span>
              </div>
              <span className="text-[11.5px] font-mono-num font-semibold text-[var(--ink-secondary)]">
                {readCount}/{visibleAll.length} {bi('paham', 'read')}
              </span>
            </div>

            <p className="text-[13px] text-[var(--ink-secondary)] m-0 leading-relaxed">
              {bi(
                'Panduan ringkas & interaktif semua fitur v2.1. Pilih bab di kiri untuk mencoba mini-simulasi atau mulai tur halaman langsung.',
                'An interactive field guide for every v2.1 screen. Pick any chapter to test its mini-sandbox or launch its live tour.',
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
                onChange={(e) => setQuery(e.target.value)}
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
          </div>

          <div className="flex flex-col gap-3">
            {/* Group Chips */}
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={bi('Filter kelompok menu', 'Filter menu group')}>
              {groups.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGroup(g.id)}
                  aria-pressed={group === g.id}
                  className={`btn rounded-full min-h-[32px] px-3 text-[11.5px] ${
                    group === g.id ? 'btn-primary' : 'btn-secondary'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>

            {/* Reading Progress */}
            <div className="h-[6px] rounded-full bg-[var(--bar-track-bg)] overflow-hidden">
              <div className="h-full rounded-full bg-[#2EC37C] transition-[width] duration-300" style={{ width: `${readPct}%` }} />
            </div>
          </div>
        </div>

        {/* Right: Studio 3D Handbook & Shortcut Stage */}
        <div className="lg:col-span-5 flex">
          <TiltCard3D maxTilt={6} wrapClassName="w-full flex" className="w-full rounded-[24px]">
            <div
              className="w-full h-full stage-emerald-dark rounded-[24px] p-4 sm:p-5 flex flex-col justify-between gap-3 [transform-style:preserve-3d]"
              style={{ background: '#0B100E' }}
            >
              <div className="kasku-3d-z1 flex items-center justify-between gap-2 relative z-10">
                <span className="text-[11px] font-bold uppercase tracking-wider text-white/65">
                  {bi('Buku Panduan 3D', '3D Handbook')}
                </span>
                <span className="text-[11px] font-mono-num font-bold px-2.5 py-0.5 rounded-full bg-[#2EC37C]/20 text-[#86EFAC] border border-[#2EC37C]/35">
                  {visibleAll.length} {bi('Bab', 'Chapters')}
                </span>
              </div>

              <div className="kasku-3d-z2 relative rounded-[18px] overflow-hidden aspect-[16/10] lg:h-[192px] lg:aspect-auto bg-[#0B100E]">
                <img
                  src={manual3dImg}
                  alt={bi('Render 3D buku panduan berlapis kaca', '3D render of layered glass handbook')}
                  className="w-full h-full object-cover object-center select-none pointer-events-none"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background: 'radial-gradient(ellipse 75% 75% at 50% 50%, transparent 52%, rgba(11,16,14,0.62) 100%)',
                  }}
                />
              </div>

              <div className="kasku-3d-z3 flex items-center gap-2 relative z-10">
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenFloatingAi) onOpenFloatingAi()
                    else onNavigate('ai')
                  }}
                  className="flex-1 rounded-[12px] bg-[#141C19] hover:bg-[#1C2823] border border-white/10 hover:border-[#86EFAC]/45 px-3 py-2 flex items-center justify-between text-[11px] cursor-pointer transition-colors"
                >
                  <span className="text-white/75">{bi('Buka AI', 'Open AI')}</span>
                  <kbd className="font-mono-num font-bold text-[#86EFAC]">Ctrl+K</kbd>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    searchRef.current?.focus()
                    searchRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                  }}
                  className="flex-1 rounded-[12px] bg-[#141C19] hover:bg-[#1C2823] border border-white/10 hover:border-white/30 px-3 py-2 flex items-center justify-between text-[11px] cursor-pointer transition-colors"
                >
                  <span className="text-white/75">{bi('Cari Bab', 'Search')}</span>
                  <kbd className="font-mono-num font-bold text-white">/</kbd>
                </button>
              </div>
            </div>
          </TiltCard3D>
        </div>
      </section>

      {/* Split-Pane Interactive Handbook */}
      <div data-tour="manual-grid" className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Navigation Rail (scroll strip on mobile, stacked list on desktop) */}
        <aside className="lg:col-span-4 surface-card p-3 sm:p-4 flex flex-col gap-2">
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
            <div className="flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-x-visible pb-1 lg:pb-0">
              {items.map((item) => {
                const isAct = activeEntry.route === item.route
                const isRead = Boolean(understood[item.route])
                return (
                  <button
                    key={item.route}
                    type="button"
                    onClick={() => selectChapter(item.route)}
                    className={`shrink-0 lg:w-full text-left px-3 py-2.5 rounded-[14px] border cursor-pointer transition-colors flex items-center gap-2.5 ${
                      isAct
                        ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-text)] border-transparent shadow-[var(--shadow-active)]'
                        : 'bg-[var(--bg-canvas)] lg:bg-transparent border-[var(--border-hairline)] lg:border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    <item.Icon
                      size={15}
                      aria-hidden="true"
                      className={`shrink-0 ${isAct ? 'text-[#30D086]' : 'text-[var(--ink-muted)]'}`}
                    />
                    <span className="text-[12.5px] font-semibold whitespace-nowrap lg:truncate lg:flex-1">
                      {bi(item.titleId, item.titleEn)}
                    </span>
                    {isRead && (
                      <span
                        className="w-4 h-4 rounded-full bg-[#2EC37C] text-[#0E0F12] flex items-center justify-center shrink-0"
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
          <section key={activeEntry.route} className="kasku-tab-enter lg:col-span-8 surface-card p-5 sm:p-6 flex flex-col gap-5">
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

            {/* Interactive Mini-Sandbox (when defined for chapter) */}
            <ManualMiniSandbox route={activeEntry.route} onTryAiPrompt={onTryAiPrompt} />

            {/* Interactive 3-Step Workflow Stepper */}
            <div className="flex flex-col gap-3">
              <div className="text-[12px] font-bold text-[var(--ink-primary)]">
                {bi('Alur 3 Langkah', '3-Step Flow')}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {activeEntry.steps.map((st, idx) => {
                  const act = activeStepIdx === idx
                  return (
                    <button
                      key={st.titleId}
                      type="button"
                      onClick={() => setActiveStepIdx(idx)}
                      className={`p-3 rounded-[14px] border text-left cursor-pointer transition-colors ${
                        act
                          ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary-border)] text-[var(--ink-primary)]'
                          : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <span className={`text-[11px] font-mono-num font-bold ${act ? 'text-[var(--accent-primary)]' : 'text-[var(--ink-muted)]'}`}>
                        0{idx + 1}
                      </span>
                      <div className="text-[12px] font-bold leading-snug mt-0.5">
                        {bi(st.titleId, st.titleEn)}
                      </div>
                    </button>
                  )
                })}
              </div>
              <div className="rounded-[14px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 text-[13px] text-[var(--ink-secondary)] leading-relaxed">
                <strong className="text-[var(--ink-primary)] block mb-1">
                  0{activeStepIdx + 1} · {bi(activeEntry.steps[activeStepIdx].titleId, activeEntry.steps[activeStepIdx].titleEn)}
                </strong>
                {bi(activeEntry.steps[activeStepIdx].bodyId, activeEntry.steps[activeStepIdx].bodyEn)}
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

            {/* Direct Launch Actions */}
            <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-[var(--border-hairline)]">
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
                <span>{bi('Mulai Tur Langsung', 'Launch Quick Tour')}</span>
              </button>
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
            { k: 'Ctrl + K / /', v: bi('Tanya AI', 'Open AI') },
            { k: 'Esc', v: bi('Tutup Popup', 'Close Dialog') },
            { k: '← / →', v: bi('Geser Tab / Tur', 'Switch Tabs / Tour') },
            { k: '?', v: bi('Tur Halaman', 'Page Tour') },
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
