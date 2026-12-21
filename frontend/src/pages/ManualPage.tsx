import { useMemo, useState } from 'react'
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
} from 'lucide-react'
import type { PageRoute } from '../types'
import { usePreferences } from '../lib/preferences'
import { KasKuLogo } from '../components/KasKuLogo'
import { KasKuMascot } from '../components/KasKuMascot'

interface Props {
  isAdmin: boolean
  onNavigate: (r: PageRoute) => void
  onStartPageTour: (r: PageRoute) => void
}

type ManualGroup = 'all' | 'main' | 'finance' | 'plan' | 'tools' | 'system'

interface ManualEntry {
  route: PageRoute
  group: Exclude<ManualGroup, 'all'>
  groupLabelId: string
  groupLabelEn: string
  titleId: string
  titleEn: string
  summaryId: string
  summaryEn: string
  pointsId: string[]
  pointsEn: string[]
  Icon: typeof LayoutDashboard
  adminOnly?: boolean
}

const MANUAL_ENTRIES: ManualEntry[] = [
  {
    route: 'overview',
    group: 'main',
    groupLabelId: 'Utama',
    groupLabelEn: 'Main',
    titleId: 'Overview / Ringkasan',
    titleEn: 'Overview',
    summaryId: 'Papan pantau utama biar kamu tahu kondisi uang asli dalam 5 detik.',
    summaryEn: 'Your main snapshot to check real balance and daily pace in 5 seconds.',
    pointsId: [
      'Total Saldo & Jatah / Hari ditaruh paling atas.',
      'Fokus Hari Ini berisi ceklis cepat harian & Check-in 2 menit.',
      'Analitik Arus Kas default Kumulatif plus ringkasan 4 Pos Amplop.',
    ],
    pointsEn: [
      'Total Balance and Daily Limit sit right at the top.',
      'Today Focus tracks your daily checklist and 2-minute Check-in.',
      'Cumulative cashflow chart paired with your 4 Budget Envelopes.',
    ],
    Icon: LayoutDashboard,
  },
  {
    route: 'transactions',
    group: 'finance',
    groupLabelId: 'Keuangan',
    groupLabelEn: 'Finance',
    titleId: 'Transaksi',
    titleEn: 'Transactions',
    summaryId: 'Semua riwayat uang masuk, keluar, transfer, dan import mutasi bank CSV.',
    summaryEn: 'Full ledger of income, expenses, transfers, and bank CSV imports.',
    pointsId: [
      'Filter cepat berdasarkan rentang tanggal, tipe, dompet, atau kata kunci.',
      'Label Worth / Biasa / Nyesel bisa diklik langsung buat evaluasi.',
      'Preset impor CSV BCA, Mandiri, BRImo, & Jago tanpa login bank.',
    ],
    pointsEn: [
      'Quick filters by date range, type, wallet, or keyword.',
      'One-click Worth / Neutral / Regret tags to review spending.',
      'CSV import presets for major local banks with zero bank login.',
    ],
    Icon: ArrowLeftRight,
  },
  {
    route: 'accounts',
    group: 'finance',
    groupLabelId: 'Keuangan',
    groupLabelEn: 'Finance',
    titleId: 'Dompet & Kurs',
    titleEn: 'Wallets & FX',
    summaryId: 'Kelola rekening bank, tunai, e-wallet, tabungan, dan saldo multi mata uang.',
    summaryEn: 'Manage cash, bank accounts, e-wallets, savings, and multi-currency rates.',
    pointsId: [
      'Cocokkan Saldo kalau sempat lupa nyatat beberapa hari.',
      'Kurs otomatis dikonversi ke mata uang utamamu (IDR/USD/lainnya).',
      'Kurs pribadi bisa diatur manual tanpa ganggu user lain.',
    ],
    pointsEn: [
      'Use Reconcile Balance whenever you skip logging for a few days.',
      'Multi-currency balances convert cleanly to your base currency.',
      'Custom FX overrides stay private to your account.',
    ],
    Icon: Wallet,
  },
  {
    route: 'categories',
    group: 'finance',
    groupLabelId: 'Keuangan',
    groupLabelEn: 'Finance',
    titleId: 'Kategori',
    titleEn: 'Categories',
    summaryId: 'Petakan jenis pengeluaran ke 4 pos amplop dengan warna pilihan sendiri.',
    summaryEn: 'Map expense categories into your 4 envelopes with custom colors.',
    pointsId: [
      'Tiap kategori pengeluaran otomatis terhubung ke satu pos anggaran.',
      'Pilih warna bebas pakai dropdown palet & hue slider.',
      'Arsip kategori lama supaya riwayat laporan tetap rapi.',
    ],
    pointsEn: [
      'Every expense category rolls straight into one budget envelope.',
      'Pick any custom color via the palette dropdown and hue slider.',
      'Archive unused categories without breaking past reports.',
    ],
    Icon: Tags,
  },
  {
    route: 'reports',
    group: 'finance',
    groupLabelId: 'Keuangan',
    groupLabelEn: 'Finance',
    titleId: 'Laporan & Insight',
    titleEn: 'Reports & Insights',
    summaryId: 'Rangkuman tahunan, kuartal, deteksi inflasi pribadi, dan bocor halus.',
    summaryEn: 'Annual and quarterly rollups, personal inflation, and micro-leak radar.',
    pointsId: [
      'Tahunan & Kuartal: lihat tren 12 bulan plus rekap Q1 sampai Q4.',
      'Inflasi Pribadi: bandingin pengeluaran sekarang vs rata-rata 3 bulan.',
      'Bocor Halus & Langganan: deteksi biaya admin, transaksi receh, & naik harga.',
    ],
    pointsEn: [
      'Annual & Quarterly view with 12-month bars and Q1 to Q4 cards.',
      'Personal Inflation compares this month to your 3-month baseline.',
      'Micro-Leaks & Subscriptions catch small fees and price hikes.',
    ],
    Icon: BarChart3,
  },
  {
    route: 'budgets',
    group: 'plan',
    groupLabelId: 'Perencanaan',
    groupLabelEn: 'Planning',
    titleId: 'Anggaran 4 Pos',
    titleEn: '4-Bucket Budgets',
    summaryId: 'Bagi uang ke Kebutuhan, Pendidikan, Hedon, dan Tabungan 2 Kantong.',
    summaryEn: 'Split money across Needs, Education, Fun, and dual Savings jars.',
    pointsId: [
      'Tangga Dana Darurat Dinamis (1, 3, sampai 6 bulan kebutuhan).',
      'Tabungan dipecah jadi Darurat Cair dan Target Kunci.',
      'Bagi Bonus / Windfall otomatis sebelum keburu kepakai.',
    ],
    pointsEn: [
      'Dynamic Emergency Fund Ladder (1, 3, and 6 months of needs).',
      'Dual jars separate liquid Emergency cash from locked goals.',
      'One-click Windfall splitter locks extra income early.',
    ],
    Icon: Target,
  },
  {
    route: 'recurring',
    group: 'plan',
    groupLabelId: 'Perencanaan',
    groupLabelEn: 'Planning',
    titleId: 'Tagihan Rutin',
    titleEn: 'Recurring Bills',
    summaryId: 'Pantau langganan tetap, beban kuartal/tahun, kenaikan harga, & free trial.',
    summaryEn: 'Track fixed bills, quarterly/annual loads, price hikes, and free trials.',
    pointsId: [
      'Tandai Wajib atau Bisa Di-cut biar tahu mana yang aman dipangkas.',
      'Badge Naik +X% otomatis muncul saat nominal langganan dinaikkan.',
      'Pengingat Trial H-X sebelum free trial berubah jadi tagihan.',
    ],
    pointsEn: [
      'Mark bills Essential or Cuttable to spot easy savings.',
      'Price-hike badge flags subscriptions that went up automatically.',
      'Trial countdown alerts before free trials start charging.',
    ],
    Icon: Repeat,
  },
  {
    route: 'debts',
    group: 'plan',
    groupLabelId: 'Perencanaan',
    groupLabelEn: 'Planning',
    titleId: 'Utang & Piutang',
    titleEn: 'Debts & Splits',
    summaryId: 'Cek batas PayLater 10%, catat split bill teman, dan kalender jatuh tempo.',
    summaryEn: 'Guard the 10% PayLater cap, track friend splits, and view due dates.',
    pointsId: [
      'Simulasi Sebelum Gesek PayLater bandingin cicilan vs bayar cash.',
      'Piutang / Split Bill otomatis hitung patungan tiap orang.',
      'Kalender Jatuh Tempo gabungkan tagihan rutin, utang, & piutang.',
    ],
    pointsEn: [
      'Pre-PayLater Simulator compares installments against cash.',
      'Split Bill calculator tracks who still owes you.',
      'Due Calendar merges bills, debts, and friend IOUs in one view.',
    ],
    Icon: CreditCard,
  },
  {
    route: 'cooling',
    group: 'plan',
    groupLabelId: 'Perencanaan',
    groupLabelEn: 'Planning',
    titleId: 'Tunggu 48 Jam',
    titleEn: '48h Pause',
    summaryId: 'Parkir barang non-esensial 48 jam dan hitung Cost-per-Use sebelum checkout.',
    summaryEn: 'Park non-essential wants for 48 hours and check Cost-per-Use first.',
    pointsId: [
      'Otomatis disarankan saat nominal lewat ambang yang kamu atur.',
      'Hitung energi kerja & biaya per pemakaian (10x / 50x / 365x).',
      'Total uang yang berhasil diselamatkan langsung tercatat.',
    ],
    pointsEn: [
      'Triggered automatically past your personal pause threshold.',
      'Shows Life Energy hours and Cost-per-Use (10x / 50x / 365x).',
      'Tracks total money saved from skipped impulse buys.',
    ],
    Icon: Clock,
  },
  {
    route: 'ai',
    group: 'tools',
    groupLabelId: 'Alat',
    groupLabelEn: 'Tools',
    titleId: 'Asisten AI',
    titleEn: 'AI Assistant',
    summaryId: 'Ruang ngobrol penuh dengan Gemini 3.5 Flash Lite untuk analisis mendalam.',
    summaryEn: 'Full Gemini 3.5 Flash Lite workspace for deep financial Q&A.',
    pointsId: [
      'Bar bawah dipakai buat input 1 baris ("kopi 25rb cash").',
      'Ruang chat penuh cocok buat diskusi budget, bonus, & cicilan.',
      'Bisa scan foto struk langsung jadi draf transaksi.',
    ],
    pointsEn: [
      'Use the bottom dock for 1-line entries like "coffee 3 usd".',
      'Use full chat for deeper budget, bonus, and debt checks.',
      'Upload receipt photos to draft transactions automatically.',
    ],
    Icon: Sparkles,
  },
  {
    route: 'learn',
    group: 'tools',
    groupLabelId: 'Alat',
    groupLabelEn: 'Tools',
    titleId: 'Lab Praktik',
    titleEn: 'Practice Lab',
    summaryId: 'Simulasi langsung tanpa teori panjang biar kebiasaan hemat makin jalan.',
    summaryEn: 'Hands-on calculators and habit tools instead of theory walls.',
    pointsId: [
      'Bagi Pemasukan otomatis ke 4 pos begitu gajian atau bonus masuk.',
      'Simulator Keputusan untuk uji kebocoran harian & rasio add-on.',
      'Checklist & Skor pantau konsistensi aturan keuanganmu.',
    ],
    pointsEn: [
      'Auto-split paydays and windfalls across 4 envelopes.',
      'Decision Lab tests recurring micro-leaks and add-on ratios.',
      'Checklist & Score tracks your consistency week over week.',
    ],
    Icon: BookOpen,
  },
  {
    route: 'admin',
    group: 'system',
    groupLabelId: 'Sistem',
    groupLabelEn: 'System',
    titleId: 'Portal Admin',
    titleEn: 'Admin Portal',
    summaryId: 'Kelola user, link undangan privat, reset sandi, & berbagi Gemini API key.',
    summaryEn: 'Manage accounts, invite links, temp passwords, and shared Gemini key.',
    pointsId: [
      'Saldo, transaksi, anggaran, & utang user terkunci penuh (privasi ketat).',
      'Buat kode undangan & salin link daftar langsung (/register?invite=...).',
      'Aktifkan Berbagi Gemini API Key Admin untuk semua user terdaftar.',
    ],
    pointsEn: [
      'Strict privacy shield hides all user financial records.',
      'Create invite codes and share prefilled signup links.',
      'Toggle shared server-side Gemini API key for invited users.',
    ],
    Icon: ShieldCheck,
    adminOnly: true,
  },
  {
    route: 'settings',
    group: 'system',
    groupLabelId: 'Sistem',
    groupLabelEn: 'System',
    titleId: 'Pengaturan',
    titleEn: 'Settings',
    summaryId: 'Profil, tampilan (bahasa, gelap, privasi), keamanan, backup, & Gemini key.',
    summaryEn: 'Profile, display preferences, security, backups, and Gemini setup.',
    pointsId: [
      'Ulangi setup personalisasi 4 langkah atau tur panduan kapan saja.',
      'Kelola password kuat, sesi login aktif, & unduh backup JSON/CSV.',
      'Pasang API key Gemini pribadi dari Google AI Studio.',
    ],
    pointsEn: [
      'Re-run the 4-step setup wizard or page tours anytime.',
      'Manage strong passwords, active sessions, and JSON/CSV backups.',
      'Connect your personal Gemini key from Google AI Studio.',
    ],
    Icon: Settings,
  },
]

export function ManualPage({ isAdmin, onNavigate, onStartPageTour }: Props) {
  const { bi } = usePreferences()
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<ManualGroup>('all')

  const groups: { id: ManualGroup; label: string }[] = [
    { id: 'all', label: bi('Semua', 'All') },
    { id: 'main', label: bi('Utama', 'Main') },
    { id: 'finance', label: bi('Keuangan', 'Finance') },
    { id: 'plan', label: bi('Perencanaan', 'Planning') },
    { id: 'tools', label: bi('Alat', 'Tools') },
    { id: 'system', label: bi('Sistem', 'System') },
  ]

  const items = useMemo(() => {
    const q = query.trim().toLowerCase()
    return MANUAL_ENTRIES.filter((entry) => {
      if (entry.adminOnly && !isAdmin) return false
      if (group !== 'all' && entry.group !== group) return false
      if (!q) return true
      const hay = [
        entry.titleId,
        entry.titleEn,
        entry.summaryId,
        entry.summaryEn,
        entry.groupLabelId,
        entry.groupLabelEn,
        ...entry.pointsId,
        ...entry.pointsEn,
      ]
        .join(' ')
        .toLowerCase()
      return hay.includes(q)
    })
  }, [isAdmin, group, query])

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      {/* Header Banner */}
      <section data-tour="manual-header" className="surface-card p-5 sm:p-6 flex flex-col gap-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="flex items-center -space-x-2 shrink-0">
              <KasKuLogo size={42} />
              <KasKuMascot mood="happy" size={38} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[18px] font-bold text-[var(--ink-primary)] m-0">
                  {bi('Manual Book KasKu', 'KasKu Manual Book')}
                </h2>
                <span className="text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                  v1.5
                </span>
              </div>
              <p className="text-xs sm:text-[13px] text-[var(--ink-secondary)] mt-0.5 m-0 leading-relaxed">
                {bi(
                  'Penjelasan singkat semua menu di KasKu. Klik Tur Singkat di kartu mana pun buat dipandu langsung di halamannya.',
                  'A quick field guide to every KasKu screen. Tap Quick Tour on any card to launch its live walkthrough.',
                )}
              </p>
            </div>
          </div>

          <div className="relative w-full sm:w-[250px] shrink-0">
            <label htmlFor="manual-search" className="sr-only">
              {bi('Cari menu atau fungsi', 'Search menu or feature')}
            </label>
            <input
              id="manual-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={bi('Cari menu atau fungsi...', 'Search menu or feature...')}
              className="input-field min-h-[38px] pr-9 text-xs"
            />
            <Search
              size={15}
              aria-hidden="true"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] pointer-events-none"
            />
          </div>
        </div>

        {/* Group Filter Chips */}
        <div className="flex flex-wrap gap-2" role="group" aria-label={bi('Filter kelompok menu', 'Filter menu group')}>
          {groups.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setGroup(g.id)}
              aria-pressed={group === g.id}
              className={`btn rounded-full min-h-[34px] px-3.5 text-xs ${
                group === g.id ? 'btn-primary' : 'btn-secondary'
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>
      </section>

      {/* Low-effort rhythm strip */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          {
            Icon: Timer,
            tag: bi('30 detik / hari', '30 sec / day'),
            title: bi('Catat Santai lewat AI Bar', 'Quick Log via AI Bar'),
            desc: bi(
              'Ketik "kopi 25rb cash" di bar bawah tanpa buka form panjang.',
              'Type "coffee 3 usd" in the bottom dock instead of filling long forms.',
            ),
          },
          {
            Icon: CalendarCheck2,
            tag: bi('2 menit / minggu', '2 min / week'),
            title: bi('Check-in Saldo 4 Pos', '4-Envelope Check-in'),
            desc: bi(
              'Cek sisa saldo amplop tiap akhir pekan biar nggak kebablasan.',
              'Review your remaining envelopes once a week to stay on pace.',
            ),
          },
          {
            Icon: TrendingUp,
            tag: bi('1x / bulan', '1x / month'),
            title: bi('Cek Inflasi & Bocor Halus', 'Inflation & Leaks Review'),
            desc: bi(
              'Buka menu Laporan buat pangkas biaya kecil & langganan yang naik.',
              'Open Reports to trim hidden fees and creeping subscription hikes.',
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

      {/* Feature Guide Grid */}
      <div data-tour="manual-grid" className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {items.length === 0 ? (
          <div className="md:col-span-2 surface-card p-8 text-center text-sm text-[var(--ink-muted)]">
            {bi('Menu yang kamu cari belum ketemu. Coba kata kunci lain.', 'No matching guides found. Try a different keyword.')}
          </div>
        ) : (
          items.map((item) => (
            <article key={item.route} className="surface-card p-5 flex flex-col justify-between gap-4">
              <div className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-[10px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                      <item.Icon size={18} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[15px] font-bold text-[var(--ink-primary)] m-0 truncate">
                        {bi(item.titleId, item.titleEn)}
                      </h3>
                      <span className="text-[11px] font-semibold text-[var(--ink-muted)]">
                        {bi(item.groupLabelId, item.groupLabelEn)}
                      </span>
                    </div>
                  </div>
                </div>

                <p className="text-[13px] text-[var(--ink-secondary)] m-0 leading-relaxed">
                  {bi(item.summaryId, item.summaryEn)}
                </p>

                <ul className="list-disc pl-4 m-0 space-y-1 text-xs text-[var(--ink-secondary)] leading-relaxed">
                  {(bi('id', 'en') === 'en' ? item.pointsEn : item.pointsId).map((pt) => (
                    <li key={pt}>{pt}</li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[var(--border-hairline)]">
                <button
                  type="button"
                  onClick={() => onNavigate(item.route)}
                  className="btn btn-primary rounded-full min-h-[34px] px-3.5 text-xs"
                >
                  <span>{bi('Buka Menu', 'Open Page')}</span>
                  <ArrowUpRight size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onStartPageTour(item.route)}
                  className="btn btn-secondary rounded-full min-h-[34px] px-3.5 text-xs"
                >
                  <HelpCircle size={13} aria-hidden="true" />
                  <span>{bi('Tur Singkat', 'Quick Tour')}</span>
                </button>
              </div>
            </article>
          ))
        )}
      </div>
    </div>
  )
}
