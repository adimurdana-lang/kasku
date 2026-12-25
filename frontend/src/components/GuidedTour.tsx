import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Sparkles, X } from 'lucide-react'
import type { PageRoute } from '../types'
import { getRouteTitles, usePreferences } from '../lib/preferences'
import { KasKuMascot } from './KasKuMascot'

interface TourStep {
  selector: string
  titleId: string
  titleEn: string
  bodyId: string
  bodyEn: string
}

const TOUR_BY_ROUTE: Record<PageRoute, TourStep[]> = {
  overview: [
    {
      selector: '[data-tour="dash-sections"]',
      titleId: 'Bagian Dashboard Terpisah',
      titleEn: 'Sectioned Dashboard Tabs',
      bodyId:
        'Tampilan utama dibuat ringkas. Pindah tab di atas untuk buka Pos & Dompet (kartu 3D), Analitik & Simulasi, atau Fokus & Radar.',
      bodyEn:
        'The home screen stays calm and uncluttered. Switch tabs above for Buckets & Wallets (3D cards), Analytics & Sim, or Focus & Radar.',
    },
    {
      selector: '[data-tour="live-clock"]',
      titleId: 'Jam Keuangan Real-Time',
      titleEn: 'Live Finance Clock',
      bodyId:
        'Satu jam real-time selalu tampil di header atas. Ubah zona waktu (WIB/WITA/WIT) dan wilayah harga BBM di Pengaturan.',
      bodyEn:
        'One live clock stays anchored in the top header. Switch time zone (WIB/WITA/WIT) and fuel region inside Settings.',
    },
    {
      selector: '[data-tour="kpi-balance"]',
      titleId: 'Total Saldo & Aksi Cepat',
      titleEn: 'Total Balance & Quick Actions',
      bodyId:
        'Lihat saldo utama, sembunyikan nominal lewat ikon mata, atau langsung klik Catat, Transfer, dan Check-in 2 Menit.',
      bodyEn:
        'Check your main balance, hide amounts with the eye toggle, or jump straight to Add Entry, Transfer, or 2-Min Check-in.',
    },
    {
      selector: '[data-tour="kpi-income"]',
      titleId: 'Kartu Pemasukan & Kurva Riil',
      titleEn: 'Income Card & Real Curve',
      bodyId:
        'Grafik mini mengikuti catatan pemasukan aktual sampai hari ini. Saat belum ada pemasukan, garisnya tetap datar jujur tanpa angka dummy.',
      bodyEn:
        'The sparkline tracks real logged income up to today. With zero income, the baseline stays honestly flat.',
    },
    {
      selector: '[data-tour="kpi-expense"]',
      titleId: 'Kartu Pengeluaran & Kurva Riil',
      titleEn: 'Spending Card & Real Curve',
      bodyId:
        'Pantau laju pengeluaran harian secara kumulatif. Titik bulat menunjukkan posisi hari ini untuk deteksi kebocoran lebih awal.',
      bodyEn:
        'Tracks cumulative daily spending up to today. The circular marker highlights your current point for early pacing checks.',
    },
    {
      selector: '[data-tour="vault-3d"]',
      titleId: 'Kartu 3D KasKu Vault',
      titleEn: '3D KasKu Vault Card',
      bodyId:
        'Menampilkan kas cair di seluruh dompet aktif, status aman PayLater, dan ringkasan fokus harian. Klik untuk kelola dompet.',
      bodyEn:
        'Shows liquid cash across active wallets, PayLater safety status, and daily focus count. Click to open wallets.',
    },
    {
      selector: '[data-tour="cashflow-chart"]',
      titleId: 'Analitik Arus Kas (Kumulatif)',
      titleEn: 'Cashflow Analytics (Cumulative)',
      bodyId:
        'Default-nya langsung Kumulatif biar kelihatan tren saldo naik-turun sepanjang bulan. Geser ke Kurva atau Kapsul kalau mau detail harian.',
      bodyEn:
        'Starts on Cumulative so you clearly see your net balance curve. Switch to Curve or Capsule anytime for daily detail.',
    },
    {
      selector: '[data-tour="buckets-card"]',
      titleId: 'Pos Anggaran',
      titleEn: '4 Budget Envelopes',
      bodyId:
        'Uangmu dipecah ke Kebutuhan, Pendidikan, Hedon, dan Tabungan. Klik salah satu pos untuk langsung memfilter transaksi.',
      bodyEn:
        'Money is split into Needs, Education, Fun, and Savings. Click any bucket to filter matching transactions.',
    },
    {
      selector: '[data-tour="wallet-deck-3d"]',
      titleId: 'Tumpukan Kartu Dompet 3D',
      titleEn: '3D Wallet Card Deck',
      bodyId:
        'Geser ke atas di layar sentuh atau ketuk kartu untuk melempar kartu terdepan ke belakang tumpukan dengan mulus.',
      bodyEn:
        'Swipe up on touch screens or tap a card to smoothly lift it and tuck it behind the deck.',
    },
    {
      selector: '[data-tour="savings-sim"]',
      titleId: 'Simulasi Tabungan & Tagihan',
      titleEn: 'Savings & Bill Simulation',
      bodyId:
        'Uji proyeksi tabungan dengan memperhitungkan pemasukan dan jadwal tagihan rutin agar naik-turun saldo terlihat realistis.',
      bodyEn:
        'Simulate savings projections factoring in income and recurring bill dates for realistic cashflow swings.',
    },
    {
      selector: '[data-tour="daily-focus"]',
      titleId: 'Fokus Harian',
      titleEn: 'Daily Focus Checklist',
      bodyId:
        'Daftar tindakan kecil hari ini supaya keuangan tetap terkendali tanpa harus memantau grafik terlalu lama.',
      bodyEn:
        'Small daily checkpoints so your finances stay on track without spending hours on charts.',
    },
    {
      selector: '[data-tour="ai-dock"]',
      titleId: 'Asisten AI (2 Mode)',
      titleEn: 'AI Assistant (2 Modes)',
      bodyId:
        'Selalu siap di kanan bawah (Ctrl+K / /). Pilih Mode Sat-Set untuk catat cepat 1 baris, atau Chat Lengkap di sidebar untuk obrolan panjang.',
      bodyEn:
        'Always ready at bottom right (Ctrl+K / /). Use Quick Mode for 1-line logs, or Full Chat in the sidebar for deep questions.',
    },
    {
      selector: '[data-tour="tour-trigger"]',
      titleId: 'Bantuan Kontekstual (?)',
      titleEn: 'Contextual Help (?)',
      bodyId:
        'Klik atau fokus pada kartu mana saja lalu tekan tombol tanda tanya ini. Tur otomatis langsung menyorot bagian yang sedang kamu lihat.',
      bodyEn:
        'Click or focus any card, then tap this question mark. The tour jumps straight to explaining the section you focused.',
    },
  ],
  transactions: [
    {
      selector: '[data-tour="tx-controls"]',
      titleId: 'Filter & Import CSV',
      titleEn: 'Filters & CSV Import',
      bodyId:
        'Cari transaksi, filter rentang tanggal atau dompet, dan impor mutasi bank pakai preset BCA, Mandiri, BRImo, atau Jago tanpa login bank.',
      bodyEn:
        'Search entries, narrow by date or wallet, and import bank statements via built-in presets with zero bank login.',
    },
    {
      selector: '[data-tour="tx-table"]',
      titleId: 'Evaluasi Worth It',
      titleEn: 'Worth-It Check',
      bodyId:
        'Klik label Worth, Biasa, atau Nyesel langsung di baris transaksi buat melacak pengeluaran mana yang beneran bikin puas.',
      bodyEn:
        'Click Worth, Neutral, or Regret directly on any row to see which purchases actually paid off.',
    },
  ],
  accounts: [
    {
      selector: '[data-tour="accounts-grid"]',
      titleId: 'Daftar Dompet & Rekonsiliasi',
      titleEn: 'Wallets & Reconcile',
      bodyId:
        'Pantau saldo tunai, bank, e-wallet, dan tabungan. Pakai tombol Cocokkan Saldo kalau sempat lupa nyatat beberapa hari.',
      bodyEn:
        'View cash, banks, e-wallets, and savings. Use Reconcile Balance if you skipped logging for a few days.',
    },
    {
      selector: '[data-tour="accounts-fx"]',
      titleId: 'Kurs Multi Mata Uang',
      titleEn: 'Multi-Currency FX',
      bodyId:
        'Dompet USD/SGD/lainnya otomatis dikonversi ke mata uang utama. Kamu juga bisa simpan kurs pribadi di sini.',
      bodyEn:
        'Foreign wallets auto-convert to your base currency. You can override rates privately anytime.',
    },
  ],
  categories: [
    {
      selector: '[data-tour="cat-form"]',
      titleId: 'Tambah Kategori & Warna',
      titleEn: 'Add Category & Color',
      bodyId:
        'Hubungkan kategori pengeluaran ke salah satu pos amplop dan pilih warna bebas dari dropdown palet.',
      bodyEn:
        'Assign each expense category to a budget envelope and pick any color from the dropdown swatch.',
    },
    {
      selector: '[data-tour="cat-list"]',
      titleId: 'Daftar Aktif',
      titleEn: 'Active Categories',
      bodyId:
        'Kelompok kategori pengeluaran dan pemasukan terpisah rapi supaya laporan bulanan tetap bersih.',
      bodyEn:
        'Expense and income categories stay neatly separated so your monthly breakdowns stay accurate.',
    },
  ],
  reports: [
    {
      selector: '[data-tour="reports-header"]',
      titleId: 'Pilih Tahun & Radar Koko',
      titleEn: 'Year Switcher & Koko Radar',
      bodyId:
        'Ganti tahun laporan dengan panah kanan-kiri. Ekspresi Koko otomatis berubah saat ada inflasi tinggi atau bocor halus.',
      bodyEn:
        'Flip between years with the arrows. Koko changes mood whenever inflation or micro-leaks spike.',
    },
    {
      selector: '[data-tour="reports-tabs"]',
      titleId: '4 Tab Insight Utama',
      titleEn: '4 Insight Tabs',
      bodyId:
        'Buka Tahunan & Kuartal buat tren besar, Inflasi Pribadi buat kenaikan biaya, Bocor Halus buat transaksi receh, dan Langganan buat naik harga.',
      bodyEn:
        'Switch between Annual & Quarterly, Personal Inflation, Micro-Leaks, and Subscriptions for price hikes.',
    },
  ],
  budgets: [
    {
      selector: '[data-tour="budgets-buckets"]',
      titleId: 'Batas Anggaran Bulanan',
      titleEn: '4 Monthly Envelopes',
      bodyId:
        'Atur nominal batas untuk Kebutuhan, Pendidikan, Hedon, dan Tabungan. Semua input otomatis format titik ribuan.',
      bodyEn:
        'Set limits for Needs, Education, Fun, and Savings. Every money field auto-formats thousand separators.',
    },
    {
      selector: '[data-tour="budgets-savings"]',
      titleId: 'Tabungan 2 Kantong & Dana Darurat',
      titleEn: 'Dual Savings & Emergency Ladder',
      bodyId:
        'Pisahkan dana darurat cair dan target kunci supaya tabungan utama tidak tergerus buat jajan atau upgrade alat.',
      bodyEn:
        'Separate liquid emergency reserves from locked goals so targets stay protected.',
    },
  ],
  recurring: [
    {
      selector: '[data-tour="recurring-summary"]',
      titleId: 'Beban Bulanan, Kuartal & Tahun',
      titleEn: 'Monthly, Quarterly & Annual Load',
      bodyId:
        'Lihat total beban rutin dalam tiga skala waktu supaya langganan kecil nggak terasa sepele saat diakumulasi.',
      bodyEn:
        'See recurring commitments across month, quarter, and year so small bills never sneak up on you.',
    },
    {
      selector: '[data-tour="recurring-list"]',
      titleId: 'Status Wajib, Naik Harga & Trial',
      titleEn: 'Essential, Price Hikes & Trials',
      bodyId:
        'Tandai tagihan Wajib atau Bisa Di-cut. Badge otomatis muncul kalau nominal naik atau free trial mau habis.',
      bodyEn:
        'Toggle Essential vs Cuttable. Badges flag automatic price hikes and upcoming free-trial deadlines.',
    },
  ],
  debts: [
    {
      selector: '[data-tour="debts-tabs"]',
      titleId: '4 Mode Utang & Piutang',
      titleEn: '4 Debt & Split Tabs',
      bodyId:
        'Ganti tab buat kelola utang, catat split bill teman, simulasi sebelum gesek PayLater, atau cek kalender jatuh tempo.',
      bodyEn:
        'Switch between Debts, Friend Splits, Pre-PayLater Simulator, and the unified Due Calendar.',
    },
    {
      selector: '[data-tour="debts-cap"]',
      titleId: 'Batas Nyaman PayLater 10%',
      titleEn: '10% PayLater Comfort Cap',
      bodyId:
        'Monitor rasio cicilan bulanan terhadap pemasukan. Kalau mendekati atau lewat 10%, pertimbangkan tunda cicilan baru.',
      bodyEn:
        'Tracks monthly installments against income. Stay under 10% to keep cashflow breathable.',
    },
  ],
  cooling: [
    {
      selector: '[data-tour="cooling-hero"]',
      titleId: 'Total Uang Terselamatkan',
      titleEn: 'Money Saved by Pausing',
      bodyId:
        'Setiap barang yang akhirnya batal dibeli setelah 48 jam langsung dihitung sebagai penghematan nyata.',
      bodyEn:
        'Every item you decide to skip after 48 hours counts right here as real money saved.',
    },
    {
      selector: '[data-tour="cooling-form"]',
      titleId: 'Parkir Barang & Cost-per-Use',
      titleEn: 'Park Item & Cost-per-Use',
      bodyId:
        'Masukkan nominal dan perkiraan jumlah pemakaian (10x / 50x / 365x) buat lihat biaya asli tiap kali dipakai.',
      bodyEn:
        'Enter price and expected uses (10x / 50x / 365x) to see the true cost per use before buying.',
    },
  ],
  ai: [
    {
      selector: '[data-tour="ai-workspace-header"]',
      titleId: 'Status Mesin AI',
      titleEn: 'AI Engine Status',
      bodyId:
        'Cek apakah Asisten AI lagi aktif (key pribadi atau key server admin) atau masih pakai Mode Lokal.',
      bodyEn:
        'Shows whether AI Assistant is active (personal or shared admin key) or running locally.',
    },
    {
      selector: '[data-tour="ai-workspace-input"]',
      titleId: 'Obrolan Mendalam & Struk',
      titleEn: 'Deep Chat & Receipt OCR',
      bodyId:
        'Tulis pertanyaan panjang soal anggaran, cicilan, atau bonus proyek. Lampirkan foto struk biar otomatis jadi draf.',
      bodyEn:
        'Ask multi-line questions about budgets, installments, or bonuses. Attach a receipt to draft an entry.',
    },
  ],
  learn: [
    {
      selector: '[data-tour="learn-tabs"]',
      titleId: 'Pilih Mode Praktik',
      titleEn: 'Pick a Practice Mode',
      bodyId:
        'Latih insting keuangan lewat Latihan Kasus berhadiah grafik dampak, Bagi Pemasukan otomatis, Uji Belanja, atau Ceklis Kebiasaan.',
      bodyEn:
        'Train decisions via interactive Scenario Drills with consequence charts, Payday Splitter, Decision Sandbox, or Habits.',
    },
    {
      selector: '[data-tour="learn-content"]',
      titleId: 'Simulasi Dampak Langsung',
      titleEn: 'Live Consequence Lab',
      bodyId:
        'Setiap pilihan atau geseran slider langsung memunculkan angka Rupiah dan kurva perbandingan yang bisa ditindaklanjuti.',
      bodyEn:
        'Every choice or slider updates live currency charts so you see exact real-world consequences right away.',
    },
  ],
  manual: [
    {
      selector: '[data-tour="manual-header"]',
      titleId: 'Cari & Pantau Progress Baca',
      titleEn: 'Search & Reading Progress',
      bodyId:
        'Tekan / untuk cari topik apa pun (bensin Bali, bunga harian, PayLater, atau AI). Tiap bab bisa ditandai paham.',
      bodyEn:
        'Press / to search any feature (fuel refills, daily interest, PayLater, or AI). Mark chapters understood as you go.',
    },
    {
      selector: '[data-tour="manual-grid"]',
      titleId: 'Panduan Split-Pane & Mini-Sandbox',
      titleEn: 'Split-Pane Guide & Mini-Sandbox',
      bodyId:
        'Pilih bab di kiri buat baca alur 3 langkah, coba mini-simulasi langsung di dalam panduan, lalu klik Buka Menu atau Tur Langsung.',
      bodyEn:
        'Pick any chapter on the left for a 3-step flow, an interactive mini-sandbox, plus Open Page and Quick Tour actions.',
    },
  ],
  admin: [
    {
      selector: '[data-tour="admin-header"]',
      titleId: 'Portal Admin Privat',
      titleEn: 'Private Admin Portal',
      bodyId:
        'Data keuangan user tetap terkunci penuh. Tombol Muat Ulang Data mengambil status akun, sesi, dan log terbaru.',
      bodyEn:
        'User financial records stay locked away. Reload Data fetches the latest accounts, sessions, and logs.',
    },
    {
      selector: '[data-tour="admin-gemini"]',
      titleId: 'Berbagi Gemini API Key',
      titleEn: 'Share Admin Gemini Key',
      bodyId:
        'Saat sakelar ini Aktif, semua user undangan yang belum pasang key pribadi otomatis bisa memakai Gemini dari sisi server.',
      bodyEn:
        'When enabled, invited users without their own key automatically use your server-side Gemini key.',
    },
    {
      selector: '[data-tour="admin-users"]',
      titleId: 'Kontrol Akun User',
      titleEn: 'Account Controls',
      bodyId:
        'Bantu reset password sementara, bekukan akun, keluarkan semua sesi aktif, atau hapus akun permanen.',
      bodyEn:
        'Issue temporary password resets, suspend accounts, revoke sessions, or delete users permanently.',
    },
    {
      selector: '[data-tour="admin-invites"]',
      titleId: 'Alur Undangan Privat',
      titleEn: 'Private Invite Flow',
      bodyId:
        'Aktifkan mode Undangan Saja, buat kode baru, lalu klik Salin Link biar kode otomatis terisi di halaman daftar.',
      bodyEn:
        'Switch to Invite Only, generate a code, and click Copy Link so the signup form prefills it automatically.',
    },
  ],
  settings: [
    {
      selector: '[data-tour="settings-brand"]',
      titleId: 'Info Sistem KasKu',
      titleEn: 'KasKu System Card',
      bodyId:
        'Cek versi aktif KasKu, pintasan ke Manual Book, dan tombol Tur Singkat khusus halaman Pengaturan.',
      bodyEn:
        'Shows the active KasKu version, a shortcut to Manual Book, and the Quick Tour button for Settings.',
    },
    {
      selector: '[data-tour="settings-tabs"]',
      titleId: '4 Kategori Pengaturan',
      titleEn: '4 Settings Tabs',
      bodyId:
        'Semua setelan dibagi rapi ke Profil & Preferensi, Keamanan & Privat, Data & Mesin AI, dan Roadmap Versi.',
      bodyEn:
        'Settings are organized into Profile, Security & Private, Data & AI, and Roadmap.',
    },
    {
      selector: '[data-tour="settings-display"]',
      titleId: 'Preferensi Tampilan Seragam',
      titleEn: 'Uniform Display Preferences',
      bodyId:
        'Atur Bahasa (ID/EN), Mode Gelap, dan Mode Privasi Nominal di satu panel dengan ikon yang seragam.',
      bodyEn:
        'Control Language (ID/EN), Dark Mode, and Privacy Blur together in one clean panel.',
    },
  ],
}

const TOUR_MOBILE_OVERVIEW: TourStep[] = [
  {
    selector: '[data-tour="dash-sections"]',
    titleId: 'Tab Ringkasan & Bagian',
    titleEn: 'Overview Section Tabs',
    bodyId:
      'Geser tab di atas untuk pindah antara Ringkasan, Pos & Dompet, Analitik & Simulasi, dan Fokus & Radar.',
    bodyEn:
      'Swipe the top pill bar to move between Overview, Buckets & Wallets, Analytics & Sim, and Focus & Radar.',
  },
  {
    selector: '[data-tour="mob-balance"]',
    titleId: 'Saldo Total',
    titleEn: 'Total Balance',
    bodyId:
      'Langsung lihat saldo asli di atas layar HP. Tap ikon mata di sebelahnya untuk menyamarkan angka di tempat umum.',
    bodyEn:
      'Check your real balance right at the top. Tap the eye icon beside it to blur amounts in public.',
  },
  {
    selector: '[data-tour="mob-plus-btn"]',
    titleId: 'Tombol + di Dock Bawah',
    titleEn: 'Center + Quick Button',
    bodyId:
      'Tombol ini selalu ada di tengah bawah layar buat catat pakai AI, scan foto struk, atau buka form manual.',
    bodyEn:
      'Always anchored in the bottom dock to log with AI, scan a receipt photo, or open the manual form.',
  },
  {
    selector: '[data-tour="mob-menu-btn"]',
    titleId: 'Menu Lengkap (Garis Tiga)',
    titleEn: 'Full Menu Drawer',
    bodyId:
      'Tap ikon garis tiga di kiri atas buat buka Laporan, Anggaran, Utang & Piutang, Lab Praktik, Manual Book, & Pengaturan.',
    bodyEn:
      'Tap the top-left menu button to open Reports, Budgets, Debts & Splits, Practice Lab, Manual Book, and Settings.',
  },
]

const TOUR_MOBILE_OVERRIDES: Partial<Record<PageRoute, TourStep[]>> = {
  overview: TOUR_MOBILE_OVERVIEW,
  reports: [
    {
      selector: '[data-tour="reports-header"]',
      titleId: 'Pilih Tahun & Radar Koko',
      titleEn: 'Year Switcher & Koko Radar',
      bodyId:
        'Tap panah kanan-kiri buat ganti tahun laporan. Ekspresi Koko otomatis berubah kalau ada kenaikan biaya atau bocor halus.',
      bodyEn:
        'Tap the arrows to switch report years. Koko changes mood whenever inflation or micro-leaks spike.',
    },
    {
      selector: '[data-tour="reports-tabs"]',
      titleId: '4 Tab Laporan (Grid 2x2)',
      titleEn: '4 Report Tabs (2x2 Grid)',
      bodyId:
        'Tap salah satu kotak tab buat pindah antara Tahunan & Kuartal, Inflasi Pribadi, Bocor Halus, dan Langganan.',
      bodyEn:
        'Tap any tab card to switch between Annual & Quarterly, Personal Inflation, Micro-Leaks, and Subscriptions.',
    },
  ],
  ai: [
    {
      selector: '[data-tour="ai-workspace-header"]',
      titleId: 'Status Mesin AI',
      titleEn: 'AI Engine Status',
      bodyId:
        'Pastikan Asisten AI aktif (key pribadi atau key server admin). Kalau belum aktif, kas tetap jalan di Mode Lokal.',
      bodyEn:
        'Shows whether AI Assistant is active (personal or shared admin key) or using Local Mode.',
    },
    {
      selector: '[data-tour="ai-workspace-input"]',
      titleId: 'Tanya AI & Scan Struk',
      titleEn: 'Ask AI & Scan Receipt',
      bodyId:
        'Ketik pertanyaan keuangan dari HP atau tap ikon kamera buat scan foto struk langsung jadi draf transaksi.',
      bodyEn:
        'Type money questions on mobile or tap the camera icon to draft transactions from receipt photos.',
    },
  ],
  manual: [
    {
      selector: '[data-tour="manual-header"]',
      titleId: 'Cari Menu di HP',
      titleEn: 'Search Mobile Guide',
      bodyId:
        'Ketik kata kunci kayak bensin, bunga, CSV, atau PayLater buat langsung nemu bab panduan v2.1.',
      bodyEn:
        'Type a keyword like fuel, interest, CSV, or PayLater to jump straight to its v2.1 guide chapter.',
    },
    {
      selector: '[data-tour="manual-grid"]',
      titleId: 'Bab Interaktif & Mini-Simulasi',
      titleEn: 'Interactive Chapter & Sandbox',
      bodyId:
        'Geser daftar bab di atas, coba simulasi mini di layar, lalu tap Buka Menu atau Tur Singkat.',
      bodyEn:
        'Swipe the chapter strip above, test the live mini-sandbox, then tap Open Page or Quick Tour.',
    },
  ],
}

interface RectBox {
  top: number
  left: number
  width: number
  height: number
}

interface GuidedTourProps {
  open: boolean
  route: PageRoute
  initialSelector?: string | null
  onClose: () => void
  onComplete: () => void
}

export function GuidedTour({ open, route, initialSelector = null, onClose, onComplete }: GuidedTourProps) {
  const { lang, bi } = usePreferences()
  const routeTitles = getRouteTitles(lang)
  const [stepIdx, setStepIdx] = useState(0)
  const [rect, setRect] = useState<RectBox | null>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const [cardH, setCardH] = useState(216)
  const [vp, setVp] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }))

  const isMobile = vp.w < 768
  const rawSteps =
    isMobile && TOUR_MOBILE_OVERRIDES[route]
      ? TOUR_MOBILE_OVERRIDES[route]!
      : TOUR_BY_ROUTE[route] || TOUR_BY_ROUTE.overview

  const visibleSteps =
    open && typeof document !== 'undefined'
      ? rawSteps.filter((s) => {
          const el = document.querySelector<HTMLElement>(s.selector)
          if (!el) return false
          const r = el.getBoundingClientRect()
          return r.width > 0 && r.height > 0
        })
      : rawSteps
  const steps = visibleSteps.length > 0 ? visibleSteps : rawSteps

  const safeIdx = stepIdx < steps.length ? stepIdx : 0
  const step = steps[safeIdx] ?? steps[0]

  useEffect(() => {
    if (stepIdx >= steps.length) setStepIdx(0)
  }, [stepIdx, steps.length])

  const measure = useCallback(() => {
    const w = window.innerWidth
    const h = window.innerHeight
    setVp({ w, h })
    const el = document.querySelector<HTMLElement>(step.selector)
    if (!el) {
      setRect(null)
      return
    }
    const r = el.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) {
      setRect(null)
      return
    }
    const pad = w < 768 ? 6 : 8
    const top = Math.max(4, r.top - pad)
    const left = Math.max(4, r.left - pad)
    setRect({
      top,
      left,
      width: Math.min(w - left - 4, r.width + pad * 2),
      height: Math.min(h - top - 4, r.height + pad * 2),
    })
  }, [step.selector])

  useEffect(() => {
    if (!open) return
    if (initialSelector) {
      const targetAttr = `[data-tour="${initialSelector}"]`
      const matchIdx = steps.findIndex(
        (s) => s.selector === targetAttr || s.selector === initialSelector,
      )
      if (matchIdx >= 0) {
        setStepIdx(matchIdx)
        return
      }
    }
    setStepIdx(0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, route, initialSelector])

  useLayoutEffect(() => {
    if (!open) return
    const el = document.querySelector<HTMLElement>(step.selector)
    const isFixedTarget =
      step.selector.includes('mob-plus-btn') ||
      step.selector.includes('mob-menu-btn') ||
      (el ? window.getComputedStyle(el).position === 'fixed' : false)
    if (el && !isFixedTarget) {
      const r = el.getBoundingClientRect()
      const h = window.innerHeight
      if (r.top < 80 || r.bottom > h - 96) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
    }
    measure()
    const measuredH = cardRef.current?.offsetHeight
    if (measuredH && measuredH > 80) setCardH(measuredH)
    const t1 = window.setTimeout(() => {
      measure()
      const h1 = cardRef.current?.offsetHeight
      if (h1 && h1 > 80) setCardH(h1)
    }, 100)
    const t2 = window.setTimeout(() => {
      measure()
      const h2 = cardRef.current?.offsetHeight
      if (h2 && h2 > 80) setCardH(h2)
    }, 260)
    const t3 = window.setTimeout(() => {
      measure()
      const h3 = cardRef.current?.offsetHeight
      if (h3 && h3 > 80) setCardH(h3)
    }, 480)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
      window.clearTimeout(t3)
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [open, step.selector, measure])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        if (safeIdx < steps.length - 1) setStepIdx((i) => i + 1)
        else onComplete()
      }
      if (e.key === 'ArrowLeft' && safeIdx > 0) {
        e.preventDefault()
        setStepIdx((i) => i - 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, safeIdx, steps.length, onClose, onComplete])

  if (!open) return null

  const isLast = safeIdx === steps.length - 1
  const gap = 14
  const margin = 14
  const cardW = Math.min(344, vp.w - margin * 2)
  const estH = Math.max(160, Math.min(cardH, vp.h - 140))

  type Side = 'bottom' | 'top' | 'right' | 'left' | 'center'
  let side: Side = 'center'
  let cardTop = Math.round(vp.h / 2 - estH / 2)
  let cardLeft = Math.round(vp.w / 2 - cardW / 2)
  let arrowStyle: Record<string, string> | null = null

  if (rect) {
    const targetCx = rect.left + rect.width / 2
    const targetCy = rect.top + rect.height / 2
    const spaceBelow = vp.h - (rect.top + rect.height) - (isMobile ? 84 : margin)
    const spaceAbove = rect.top - (isMobile ? 72 : margin)
    const spaceRight = vp.w - (rect.left + rect.width) - margin
    const spaceLeft = rect.left - margin

    const clampX = (x: number) => Math.max(margin, Math.min(vp.w - cardW - margin, x))
    const clampY = (y: number, minY = margin, maxBottom = margin) =>
      Math.max(minY, Math.min(vp.h - estH - maxBottom, y))

    if (isMobile) {
      cardLeft = Math.round((vp.w - cardW) / 2)
      if (spaceBelow >= estH + gap) {
        side = 'bottom'
        cardTop = Math.round(rect.top + rect.height + gap)
      } else if (spaceAbove >= estH + gap) {
        side = 'top'
        cardTop = Math.round(rect.top - estH - gap)
      } else {
        side = targetCy > vp.h * 0.5 ? 'top' : 'bottom'
        cardTop = side === 'top' ? 74 : Math.max(74, vp.h - estH - 86)
      }
    } else {
      if (spaceBelow >= estH + gap) {
        side = 'bottom'
        cardTop = Math.round(rect.top + rect.height + gap)
        cardLeft = Math.round(clampX(targetCx - cardW / 2))
      } else if (spaceAbove >= estH + gap) {
        side = 'top'
        cardTop = Math.round(rect.top - estH - gap)
        cardLeft = Math.round(clampX(targetCx - cardW / 2))
      } else if (spaceRight >= cardW + gap) {
        side = 'right'
        cardLeft = Math.round(rect.left + rect.width + gap)
        cardTop = Math.round(clampY(targetCy - estH / 2))
      } else if (spaceLeft >= cardW + gap) {
        side = 'left'
        cardLeft = Math.round(rect.left - cardW - gap)
        cardTop = Math.round(clampY(targetCy - estH / 2))
      } else {
        const bestVert = spaceBelow >= spaceAbove ? 'bottom' : 'top'
        side = bestVert
        cardLeft = Math.round(clampX(targetCx - cardW / 2))
        cardTop =
          bestVert === 'bottom'
            ? Math.round(clampY(rect.top + rect.height + gap))
            : Math.round(clampY(rect.top - estH - gap))
      }
    }

    // Crisp 10x10 rotated pointer arrow pointing straight at target center
    const arrowClampX = Math.max(18, Math.min(cardW - 28, Math.round(targetCx - cardLeft - 5)))
    const arrowClampY = Math.max(18, Math.min(estH - 28, Math.round(targetCy - cardTop - 5)))
    if (side === 'bottom' && cardTop >= rect.top + rect.height - 2) {
      arrowStyle = {
        top: '-6px',
        left: `${arrowClampX}px`,
        borderTop: '1px solid var(--border-strong)',
        borderLeft: '1px solid var(--border-strong)',
      }
    } else if (side === 'top' && cardTop + estH <= rect.top + 2) {
      arrowStyle = {
        bottom: '-6px',
        left: `${arrowClampX}px`,
        borderBottom: '1px solid var(--border-strong)',
        borderRight: '1px solid var(--border-strong)',
      }
    } else if (side === 'right') {
      arrowStyle = {
        left: '-6px',
        top: `${arrowClampY}px`,
        borderBottom: '1px solid var(--border-strong)',
        borderLeft: '1px solid var(--border-strong)',
      }
    } else if (side === 'left') {
      arrowStyle = {
        right: '-6px',
        top: `${arrowClampY}px`,
        borderTop: '1px solid var(--border-strong)',
        borderRight: '1px solid var(--border-strong)',
      }
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-kasku-tour="open"
      aria-label={bi(`Tur singkat ${routeTitles[route]}`, `${routeTitles[route]} quick tour`)}
      className="fixed inset-0 z-[90]"
    >
      {/* Dim overlay using 4 lightweight fixed scrim panels */}
      {rect ? (
        <>
          <div
            className="fixed left-0 right-0 top-0 bg-[#101921]/52 backdrop-blur-[6px]"
            style={{ height: `${rect.top}px` }}
            onClick={onClose}
            aria-hidden="true"
          />
          <div
            className="fixed left-0 right-0 bottom-0 bg-[#101921]/52 backdrop-blur-[6px]"
            style={{ top: `${rect.top + rect.height}px` }}
            onClick={onClose}
            aria-hidden="true"
          />
          <div
            className="fixed left-0 bg-[#101921]/52 backdrop-blur-[6px]"
            style={{ top: `${rect.top}px`, width: `${rect.left}px`, height: `${rect.height}px` }}
            onClick={onClose}
            aria-hidden="true"
          />
          <div
            className="fixed right-0 bg-[#101921]/52 backdrop-blur-[6px]"
            style={{ top: `${rect.top}px`, left: `${rect.left + rect.width}px`, height: `${rect.height}px` }}
            onClick={onClose}
            aria-hidden="true"
          />
          <div
            aria-hidden="true"
            className="fixed top-0 left-0 rounded-[16px] pointer-events-none border-2 border-[var(--accent-primary)] transition-[transform,width,height] duration-200 ease-out"
            style={{
              transform: `translate3d(${rect.left}px, ${rect.top}px, 0)`,
              width: `${rect.width}px`,
              height: `${rect.height}px`,
            }}
          />
        </>
      ) : (
        <div
          className="fixed inset-0 bg-[#101921]/52 backdrop-blur-[6px]"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      {/* Floating Tour Card: outer wrapper uses explicit top/left (no transform clash with .kasku-popover-enter) */}
      <div
        ref={cardRef}
        className="fixed transition-[top,left] duration-200 ease-out"
        style={{
          top: `${cardTop}px`,
          left: `${cardLeft}px`,
          width: `${cardW}px`,
          zIndex: 92,
        }}
      >
        <div
          key={step.selector}
          className="kasku-popover-enter kasku-glass-overlay relative rounded-[22px] p-4 border-[var(--border-strong)]"
        >
          {arrowStyle && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute w-[10px] h-[10px] rotate-45 bg-[var(--bg-surface)]"
              style={arrowStyle}
            />
          )}
        <div className="flex items-start justify-between gap-2">
          <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[var(--accent-primary)] min-w-0">
            <KasKuMascot mood="happy" size={26} />
            <span className="inline-flex items-center gap-1 truncate">
              <Sparkles size={12} aria-hidden="true" className="shrink-0" />
              <span className="truncate">
                {routeTitles[route]} • {safeIdx + 1}/{steps.length}
              </span>
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={bi('Tutup tur', 'Close tour')}
            className="w-6 h-6 rounded-[6px] inline-flex items-center justify-center bg-transparent border-0 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>

        <h3 className="text-[15.5px] font-bold text-[var(--ink-primary)] m-0 mt-2 leading-snug">
          {bi(step.titleId, step.titleEn)}
        </h3>
        <p className="text-[12.5px] text-[var(--ink-secondary)] m-0 mt-1.5 leading-relaxed">
          {bi(step.bodyId, step.bodyEn)}
        </p>

        {/* Progress dots */}
        <div className="flex items-center gap-1.5 mt-3.5 mb-3">
          {steps.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setStepIdx(idx)}
              aria-label={bi(`Langkah ${idx + 1}`, `Step ${idx + 1}`)}
              className={`h-1.5 rounded-full border-0 p-0 cursor-pointer transition-[width,background-color] duration-160 ${
                idx === safeIdx
                  ? 'w-5 bg-[var(--accent-primary)]'
                  : 'w-1.5 bg-[var(--border-strong)] hover:bg-[var(--ink-muted)]'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink-primary)] bg-transparent border-0 cursor-pointer px-1 py-1"
          >
            {bi('Lewati', 'Skip')}
          </button>
          <div className="flex items-center gap-1.5">
            {safeIdx > 0 && (
              <button
                type="button"
                className="btn btn-secondary min-h-[32px] px-2.5 text-xs"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              >
                <ChevronLeft size={14} aria-hidden="true" />
                {bi('Sebelumnya', 'Back')}
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary min-h-[32px] px-3 text-xs"
              onClick={() => {
                if (isLast) onComplete()
                else setStepIdx((i) => i + 1)
              }}
            >
              {isLast ? bi('Selesai', 'Got It') : bi('Lanjut', 'Next')}
              {!isLast && <ChevronRight size={14} aria-hidden="true" />}
            </button>
          </div>
        </div>
        </div>
      </div>
    </div>
  )
}
