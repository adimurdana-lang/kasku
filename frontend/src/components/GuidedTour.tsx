import { useCallback, useEffect, useLayoutEffect, useState } from 'react'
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
      selector: '[data-tour="kpi-balance"]',
      titleId: 'Total Saldo & Jatah Harian',
      titleEn: 'Total Balance & Daily Limit',
      bodyId:
        'Kartu ini paling atas biar kamu langsung cek posisi uang asli dan jatah pengeluaran per hari sebelum buka fitur lain.',
      bodyEn:
        'These cards sit right at the top so you immediately see your real balance and daily spending allowance.',
    },
    {
      selector: '[data-tour="daily-focus"]',
      titleId: 'Fokus Hari Ini',
      titleEn: 'Today Focus',
      bodyId:
        'Ringkasan aksi cepat hari ini: tagihan jatuh tempo, item Tunggu 48 Jam yang siap dicek, dan batas amplop terdekat.',
      bodyEn:
        'Your quick daily checklist: upcoming due bills, 48h pause items ready to review, and tightest envelope limits.',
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
      titleId: '4 Pos Amplop',
      titleEn: '4 Budget Envelopes',
      bodyId:
        'Uangmu dipecah ke Kebutuhan, Pendidikan, Hedon, dan Tabungan. Selama sisa pos terkendali, kamu nggak perlu pusing catat receh satu-satu.',
      bodyEn:
        'Money is split into Needs, Education, Fun, and Savings. As long as each envelope stays green, small daily spends stay stress-free.',
    },
    {
      selector: '[data-tour="ai-dock"]',
      titleId: 'Catat Cepat & Tanya AI',
      titleEn: 'Quick Log & AI Check',
      bodyId:
        'Ketik santai kayak "kopi 25rb cash" buat langsung catat, atau tanya "aman gak beli router 350rb?" sebelum checkout.',
      bodyEn:
        'Type naturally like "coffee 3 usd" to draft an entry, or ask "safe to buy a router?" before you check out.',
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
      titleId: 'Batas 4 Pos Bulanan',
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
        'Cek apakah Gemini 3.5 Flash Lite lagi aktif (key pribadi atau key server admin) atau masih pakai Mode Lokal.',
      bodyEn:
        'Shows whether Gemini 3.5 Flash Lite is active (personal or shared admin key) or running locally.',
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
      titleId: 'Pilih Alat Praktik',
      titleEn: 'Pick a Practice Tool',
      bodyId:
        'Langsung coba Bagi Pemasukan, Simulator Keputusan, atau Checklist & Skor kebiasaan tanpa baca teori panjang.',
      bodyEn:
        'Jump straight into the Payday Splitter, Decision Lab, or Habit Checklist with zero wall of text.',
    },
    {
      selector: '[data-tour="learn-content"]',
      titleId: 'Simulasi Interaktif',
      titleEn: 'Interactive Simulator',
      bodyId:
        'Ubah angka pemasukan atau pengeluaran kecil buat langsung lihat dampaknya dalam hitungan detik.',
      bodyEn:
        'Adjust income or small recurring amounts to see the real monthly impact immediately.',
    },
  ],
  manual: [
    {
      selector: '[data-tour="manual-header"]',
      titleId: 'Cari Cepat Semua Menu',
      titleEn: 'Search Every Feature',
      bodyId:
        'Ketik nama halaman atau topik (misalnya inflasi, CSV, atau PayLater) buat langsung nemu penjelasan singkatnya.',
      bodyEn:
        'Search any page or topic (like inflation, CSV, or PayLater) to jump straight to its summary.',
    },
    {
      selector: '[data-tour="manual-grid"]',
      titleId: 'Buka Menu atau Tur Langsung',
      titleEn: 'Open Page or Start Its Tour',
      bodyId:
        'Tiap kartu punya tombol Buka Menu dan Tur Singkat yang otomatis pindah ke halaman terkait dan memandumu.',
      bodyEn:
        'Every card includes Open Page and Quick Tour buttons that jump right there and highlight key controls.',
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
    selector: '[data-tour="mob-balance"]',
    titleId: 'Saldo Total & Jatah Harian',
    titleEn: 'Total Balance & Daily Limit',
    bodyId:
      'Langsung lihat saldo asli dan jatah pengeluaran per hari di atas layar HP. Tap ikon mata kapan saja buat samarkan angka.',
    bodyEn:
      'Check your real balance and daily spending allowance right at the top. Tap the eye icon to hide numbers in public.',
  },
  {
    selector: '[data-tour="daily-focus"]',
    titleId: 'Fokus Hari Ini',
    titleEn: 'Today Focus',
    bodyId:
      'Ceklis harian biar kamu tahu apa yang perlu dicek hari ini plus akses cepat ke Check-in saldo 2 menit.',
    bodyEn:
      'Your daily checklist showing what needs attention today plus one-tap access to the 2-minute balance check-in.',
  },
  {
    selector: '[data-tour="mob-quick-actions"]',
    titleId: '4 Aksi Cepat Jempol',
    titleEn: '4 Thumb Quick Actions',
    bodyId:
      'Tap Keluar, Masuk, Tanya AI, atau Catat langsung dari area yang paling gampang dijangkau jempol.',
    bodyEn:
      'Tap Out, In, Ask AI, or Add right in the thumb zone without digging through menus.',
  },
  {
    selector: '[data-tour="mob-sparklines"]',
    titleId: 'Tren Masuk & Keluar',
    titleEn: 'Income & Expense Trends',
    bodyId:
      'Ringkasan grafik pemasukan dan pengeluaran bulan ini. Tap salah satu kartu buat buka riwayat transaksi.',
    bodyEn:
      'Quick sparkline cards for this month. Tap either card to inspect full transaction history.',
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
        'Pastikan Gemini 3.5 Flash Lite aktif (key pribadi atau key server admin). Kalau belum aktif, kas tetap jalan di Mode Lokal.',
      bodyEn:
        'Shows whether Gemini 3.5 Flash Lite is active (personal or shared admin key) or using Local Mode.',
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
        'Ketik kata kunci kayak inflasi, CSV, atau PayLater biar cepat nemu panduan halaman yang kamu butuhkan.',
      bodyEn:
        'Type a keyword like inflation, CSV, or PayLater to jump straight to the guide you need.',
    },
    {
      selector: '[data-tour="manual-grid"]',
      titleId: 'Buka Menu atau Tur HP',
      titleEn: 'Open Page or Mobile Tour',
      bodyId:
        'Tap Buka Menu buat langsung pindah, atau tap Tur Singkat buat dipandu sesuai tampilan layar HP.',
      bodyEn:
        'Tap Open Page to jump there, or Quick Tour to launch the mobile-friendly walkthrough.',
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
  onClose: () => void
  onComplete: () => void
}

export function GuidedTour({ open, route, onClose, onComplete }: GuidedTourProps) {
  const { lang, bi } = usePreferences()
  const routeTitles = getRouteTitles(lang)
  const [stepIdx, setStepIdx] = useState(0)
  const [rect, setRect] = useState<RectBox | null>(null)
  const [vp, setVp] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }))

  const isMobile = vp.w < 768
  const steps =
    isMobile && TOUR_MOBILE_OVERRIDES[route]
      ? TOUR_MOBILE_OVERRIDES[route]!
      : TOUR_BY_ROUTE[route] || TOUR_BY_ROUTE.overview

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
    if (open) setStepIdx(0)
  }, [open, route])

  useLayoutEffect(() => {
    if (!open) return
    const el = document.querySelector<HTMLElement>(step.selector)
    const isFixedTarget =
      step.selector.includes('mob-plus-btn') ||
      step.selector.includes('mob-menu-btn') ||
      (el ? window.getComputedStyle(el).position === 'fixed' : false)
    if (el && !isFixedTarget) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
    measure()
    const t1 = window.setTimeout(measure, 180)
    const t2 = window.setTimeout(measure, 360)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [open, step.selector, measure])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') {
        if (safeIdx < steps.length - 1) setStepIdx((i) => i + 1)
        else onComplete()
      }
      if (e.key === 'ArrowLeft' && safeIdx > 0) {
        setStepIdx((i) => i - 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, safeIdx, steps.length, onClose, onComplete])

  if (!open) return null

  const isLast = safeIdx === steps.length - 1

  // Safe-zone positioning: on mobile, never cover the 68px header or 64px bottom dock
  const targetInBottomHalf = Boolean(rect && rect.top + rect.height / 2 > vp.h * 0.5)
  const mobileCardStyle = targetInBottomHalf
    ? { top: '76px', bottom: 'auto', left: '16px', right: '16px' }
    : { top: 'auto', bottom: '82px', left: '16px', right: '16px' }

  const cardW = Math.min(344, vp.w - 32)
  const estCardH = 216
  let cardTop = Math.round(vp.h / 2 - estCardH / 2)
  let cardLeft = Math.round(vp.w / 2 - cardW / 2)
  if (!isMobile && rect) {
    const spaceBelow = vp.h - (rect.top + rect.height)
    const spaceAbove = rect.top
    if (spaceBelow >= estCardH + 20) {
      cardTop = rect.top + rect.height + 14
    } else if (spaceAbove >= estCardH + 20) {
      cardTop = rect.top - estCardH - 14
    } else {
      cardTop = Math.max(16, Math.min(vp.h - estCardH - 16, vp.h - estCardH - 24))
    }
    cardLeft = Math.max(16, Math.min(vp.w - cardW - 16, rect.left + rect.width / 2 - cardW / 2))
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={bi(`Tur singkat ${routeTitles[route]}`, `${routeTitles[route]} quick tour`)}
      className="fixed inset-0 z-[90]"
    >
      {/* Dim overlay using 4 lightweight fixed scrim panels */}
      {rect ? (
        <>
          <div
            className="fixed left-0 right-0 top-0 bg-[#101921]/52"
            style={{ height: `${rect.top}px` }}
            onClick={onClose}
            aria-hidden="true"
          />
          <div
            className="fixed left-0 right-0 bottom-0 bg-[#101921]/52"
            style={{ top: `${rect.top + rect.height}px` }}
            onClick={onClose}
            aria-hidden="true"
          />
          <div
            className="fixed left-0 bg-[#101921]/52"
            style={{ top: `${rect.top}px`, width: `${rect.left}px`, height: `${rect.height}px` }}
            onClick={onClose}
            aria-hidden="true"
          />
          <div
            className="fixed right-0 bg-[#101921]/52"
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
          className="fixed inset-0 bg-[#101921]/52"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      {/* Floating Tour Card */}
      <div
        className={`kasku-popover-enter fixed surface-card p-4 border-[var(--border-strong)] shadow-[var(--shadow-float)] transition-[transform,opacity] duration-180 ease-out ${
          isMobile ? '' : 'top-0 left-0'
        }`}
        style={
          isMobile
            ? { ...mobileCardStyle, zIndex: 92 }
            : {
                transform: `translate3d(${cardLeft}px, ${cardTop}px, 0)`,
                width: `${cardW}px`,
                zIndex: 92,
              }
        }
      >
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
  )
}
