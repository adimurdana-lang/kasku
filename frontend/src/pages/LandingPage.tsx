import { useEffect, useState, type FormEvent } from 'react'
import {
  Moon,
  Sun,
  Wallet,
  Clock,
  Sparkles,
  ShieldCheck,
  Database,
  Lock,
  Cpu,
  FileSpreadsheet,
  ArrowRight,
  Target,
  PiggyBank,
  KeyRound,
  BookOpen,
  CreditCard,
  Check,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react'
import { usePreferences } from '../lib/preferences'
import { KasKuLogo } from '../components/KasKuLogo'

interface Props {
  onGoLogin: () => void
  onGoRegister: (prefillEmail?: string) => void
  onGoAdmin?: () => void
}

type PreviewTab = 'buckets' | 'paylater' | 'ai'

export function LandingPage({ onGoLogin, onGoRegister, onGoAdmin }: Props) {
  const { lang, setLang, isDark, toggleTheme, bi } = usePreferences()
  const [heroEmail, setHeroEmail] = useState('')
  const [previewTab, setPreviewTab] = useState<PreviewTab>('buckets')
  const [activeStep, setActiveStep] = useState(0)

  useEffect(() => {
    const nodes = document.querySelectorAll<HTMLElement>('.kasku-reveal')
    if (nodes.length === 0) return
    if (typeof IntersectionObserver === 'undefined') {
      nodes.forEach((n) => n.classList.add('is-visible'))
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible')
            io.unobserve(entry.target)
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -30px 0px' },
    )
    nodes.forEach((n) => io.observe(n))
    return () => io.disconnect()
  }, [])

  const scrollToSection = (e: { preventDefault: () => void }, id: string) => {
    e.preventDefault()
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
    }
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const handleHeroSubmit = (e: FormEvent) => {
    e.preventDefault()
    onGoRegister(heroEmail.trim())
  }

  const previewTabIdx = previewTab === 'buckets' ? 0 : previewTab === 'paylater' ? 1 : 2

  const steps = [
    {
      num: '01',
      title: bi('Jawab 4 pertanyaan singkat', 'Answer 4 quick questions'),
      desc: bi(
        'Masukkan pemasukan bulanan dan tagihan rutin. KasKu langsung membagi porsi 4 pos tanpa perlu setting manual.',
        'Add monthly income and bills. KasKu splits your 4 buckets automatically with zero manual setup.',
      ),
      previewTitle: bi('Setup Awal Otomatis', 'Auto Initial Split'),
      rows: [
        { k: bi('Wajib', 'Essentials'), v: '55% · Rp 440rb' },
        { k: bi('Belajar & Skill', 'Growth'), v: '15% · Rp 120rb' },
        { k: bi('Hedon', 'Fun'), v: '15% · Rp 120rb' },
        { k: bi('Tabungan (2 kantong)', 'Savings (2 jars)'), v: '15% · Rp 120rb' },
      ],
    },
    {
      num: '02',
      title: bi('Pantau Fokus Hari Ini', 'Follow Today Focus'),
      desc: bi(
        'Begitu login, langsung lihat tagihan H-3, barang tunggu 48 jam yang siap diputuskan, dan rasio PayLater tanpa buka sidebar.',
        'Right after login, see bills due soon, unlocked 48h items, and PayLater health without opening the sidebar.',
      ),
      previewTitle: bi('Fokus Hari Ini (2/3)', 'Today Focus (2/3)'),
      rows: [
        { k: bi('Catat transaksi hari ini', 'Log today activity'), v: bi('Selesai', 'Done') },
        { k: bi('Check-in saldo 2 menit', '2-min check-in'), v: bi('Selesai', 'Done') },
        { k: bi('Cek tagihan H-3', 'Review bills due soon'), v: bi('Perlu cek', 'Due soon') },
      ],
    },
    {
      num: '03',
      title: bi('Cek belanja lewat AI & jeda 48 jam', 'Verify buys with AI & 48h pause'),
      desc: bi(
        'Tanya "aman gak beli router 350rb?" sebelum checkout. Kalau belum mendesak, parkir 48 jam biar nggak nyesel.',
        'Ask "can I buy a 350k router?" before checkout. Park non-urgent buys for 48 hours to skip regrets.',
      ),
      previewTitle: bi('Analisis Gemini AI', 'Gemini AI Verdict'),
      rows: [
        { k: bi('Dampak ke pos Hedon', 'Fun bucket impact'), v: bi('Lewat batas', 'Over limit') },
        { k: bi('Rasio PayLater bila dicicil', 'PayLater if financed'), v: '14.5% (>10%)' },
        { k: bi('Saran KasKu', 'KasKu advice'), v: bi('Parkir 48 Jam', 'Pause 48h') },
      ],
    },
  ]

  return (
    <div className="min-h-dvh bg-[var(--bg-surface)] text-[var(--ink-primary)] flex flex-col overflow-x-clip">
      {/* Crisp Opaque Header */}
      <header className="sticky top-0 z-30 w-full bg-[var(--header-bg)] border-b border-[var(--border-hairline)]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-8 h-[68px] flex lg:grid lg:grid-cols-[1fr_auto_1fr] items-center justify-between gap-4">
          <a href="#top" onClick={(e) => scrollToSection(e, 'top')} className="lg:justify-self-start flex items-center gap-2.5 no-underline shrink-0">
            <KasKuLogo size={32} />
            <span className="font-bold text-[18px] tracking-[-0.03em] text-[var(--ink-primary)]">
              KasKu
            </span>
          </a>

          <nav aria-label={bi('Navigasi halaman utama', 'Landing navigation')} className="hidden lg:flex lg:justify-self-center items-center gap-7 text-[13.5px] font-medium text-[var(--ink-secondary)]">
            <a href="#fitur" onClick={(e) => scrollToSection(e, 'fitur')} className="no-underline text-inherit hover:text-[var(--ink-primary)] transition-colors">
              {bi('Fitur', 'Features')}
            </a>
            <a href="#sistem" onClick={(e) => scrollToSection(e, 'sistem')} className="no-underline text-inherit hover:text-[var(--ink-primary)] transition-colors">
              {bi('Cara Kerja', 'How It Works')}
            </a>
            <a href="#keamanan" onClick={(e) => scrollToSection(e, 'keamanan')} className="no-underline text-inherit hover:text-[var(--ink-primary)] transition-colors">
              {bi('Keamanan', 'Security')}
            </a>
          </nav>

          <div className="lg:justify-self-end flex items-center gap-2 shrink-0">
            <div className="hidden sm:inline-grid seg-group relative rounded-full grid-cols-2 p-[3px] shrink-0" role="group" aria-label={bi('Pilih bahasa', 'Select language')}>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-[3px] left-[3px] w-[calc((100%-6px)/2)] rounded-full bg-[var(--seg-active-bg)] shadow-[0_2px_6px_rgba(17,18,22,0.16)] transition-transform duration-180 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{ transform: `translateX(${lang === 'id' ? 0 : 100}%)` }}
              />
              <button
                type="button"
                className={`seg-btn relative z-10 rounded-full px-2.5 !bg-transparent !shadow-none ${lang === 'id' ? '!text-[var(--seg-active-text)]' : ''}`}
                aria-pressed={lang === 'id'}
                onClick={(e) => setLang('id', e)}
              >
                ID
              </button>
              <button
                type="button"
                className={`seg-btn relative z-10 rounded-full px-2.5 !bg-transparent !shadow-none ${lang === 'en' ? '!text-[var(--seg-active-text)]' : ''}`}
                aria-pressed={lang === 'en'}
                onClick={(e) => setLang('en', e)}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={(e) => setLang(lang === 'id' ? 'en' : 'id', e)}
              aria-label={bi('Ganti bahasa', 'Switch language')}
              className="sm:hidden icon-square-btn rounded-full w-9 h-9 text-[11px] font-bold overflow-hidden"
            >
              <span key={lang} className="kasku-icon-swap">{lang.toUpperCase()}</span>
            </button>

            <button
              type="button"
              className="icon-square-btn rounded-full w-9 h-9 overflow-hidden"
              onClick={(e) => toggleTheme(e)}
              aria-label={isDark ? bi('Aktifkan mode terang', 'Switch to light mode') : bi('Aktifkan mode gelap', 'Switch to dark mode')}
            >
              <span key={isDark ? 'sun' : 'moon'} className="kasku-icon-swap">
                {isDark ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
              </span>
            </button>

            <button
              type="button"
              onClick={onGoLogin}
              className="hidden sm:inline-flex text-[13.5px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] bg-transparent border-0 px-3 py-2 cursor-pointer transition-colors"
            >
              {bi('Masuk', 'Sign In')}
            </button>

            <button
              type="button"
              onClick={() => onGoRegister(heroEmail.trim())}
              className="btn btn-primary rounded-full px-5 text-[13px]"
            >
              {bi('Daftar', 'Sign Up')}
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section */}
        <section
          className="relative pt-14 sm:pt-20 pb-14 px-4 sm:px-8"
          style={{
            background: isDark
              ? 'linear-gradient(180deg, #0E1726 0%, #0A1019 80%)'
              : 'linear-gradient(180deg, #E2EBFB 0%, #F1F5FD 55%, #FFFFFF 100%)',
          }}
        >
          <div className="max-w-[1060px] mx-auto flex flex-col items-center text-center gap-6">
            <h1 className="text-[36px] sm:text-[54px] lg:text-[62px] font-semibold leading-[1.05] tracking-[-0.035em] text-[var(--ink-primary)] max-w-[820px]">
              {bi(
                'Kendali uang tenang tanpa ribet catat receh',
                'Calm money control without tracking every coin',
              )}
            </h1>

            <p className="text-[15.5px] sm:text-[17px] text-[var(--ink-secondary)] leading-relaxed max-w-[580px]">
              {bi(
                'Pisahkan ke 4 pos, pantau guardrail PayLater 10%, dan tanya Gemini sebelum checkout. Data tetap di servermu sendiri.',
                'Split into 4 buckets, enforce a 10% PayLater guardrail, and ask Gemini before checkout. Your data stays on your server.',
              )}
            </p>

            <form
              onSubmit={handleHeroSubmit}
              noValidate
              className="w-full max-w-[450px] p-1.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--shadow-card)] flex items-center gap-2"
            >
              <label htmlFor="hero-email-input" className="sr-only">Email</label>
              <input
                id="hero-email-input"
                type="email"
                value={heroEmail}
                onChange={(e) => setHeroEmail(e.target.value)}
                placeholder={bi('nama@email.com', 'you@example.com')}
                className="flex-1 min-w-0 bg-transparent border-0 pl-4 pr-2 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
              />
              <button type="submit" className="btn btn-primary rounded-full px-5 shrink-0">
                <span>{bi('Daftar', 'Sign Up')}</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </form>

            <button
              type="button"
              onClick={onGoLogin}
              className="bg-transparent border-0 p-0 text-[13px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer transition-colors"
            >
              {bi('Sudah punya akun? Masuk di sini →', 'Already have an account? Sign in →')}
            </button>

            {/* Interactive 3-Tab Live UI Preview */}
            <div className="w-full mt-5 flex flex-col items-center gap-4">
              <div
                className="seg-group relative rounded-full grid grid-cols-3 p-[3px] w-full max-w-[520px]"
                role="tablist"
                aria-label={bi('Pratinjau fitur KasKu', 'KasKu feature preview')}
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-[3px] left-[3px] w-[calc((100%-6px)/3)] rounded-full bg-[var(--seg-active-bg)] shadow-[0_2px_6px_rgba(17,18,22,0.16)] transition-transform duration-180 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  style={{ transform: `translateX(${previewTabIdx * 100}%)` }}
                />
                {(
                  [
                    { id: 'buckets', label: bi('4 Pos & Fokus', '4 Buckets') },
                    { id: 'paylater', label: bi('PayLater 10%', '10% PayLater') },
                    { id: 'ai', label: bi('Cek Beli AI', 'AI Check') },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={previewTab === t.id}
                    onClick={() => setPreviewTab(t.id)}
                    className={`seg-btn relative z-10 rounded-full !bg-transparent !shadow-none whitespace-nowrap ${
                      previewTab === t.id ? '!text-[var(--seg-active-text)]' : ''
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="w-full rounded-[24px] p-2.5 sm:p-3.5 bg-[#101921] shadow-[0_20px_50px_rgba(16,25,33,0.18)] border border-white/10">
                <div key={previewTab} className="kasku-tab-enter rounded-[16px] bg-[var(--bg-canvas)] p-4 sm:p-6 text-left">
                  {previewTab === 'buckets' && (
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                      <div className="md:col-span-7 flex flex-col gap-3">
                        <div className="surface-card p-4 sm:p-5 flex flex-col gap-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-[var(--ink-primary)]">{bi('Fokus Hari Ini', 'Today Focus')}</span>
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--pos-bg)] text-[var(--pos-text)]">2/3 {bi('selesai', 'done')}</span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                            {[
                              { t: bi('Catat hari ini', 'Log today'), done: true },
                              { t: bi('Check-in 2 mnt', '2-min check-in'), done: true },
                              { t: bi('Tagihan H-3', 'Bill due H-3'), done: false },
                            ].map((row) => (
                              <div key={row.t} className="p-2.5 rounded-[10px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center gap-2">
                                <span className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${row.done ? 'bg-[var(--pos-bar)] text-white' : 'bg-[var(--warn-bg)] text-[var(--warn-bar)]'}`}>
                                  {row.done ? <Check size={10} strokeWidth={3} /> : <AlertTriangle size={10} />}
                                </span>
                                <span className="truncate font-medium text-[var(--ink-primary)]">{row.t}</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div className="surface-card p-4">
                            <div className="text-[11px] text-[var(--ink-muted)]">{bi('Total Saldo', 'Total Balance')}</div>
                            <div className="text-[20px] font-semibold font-mono-num text-[var(--ink-primary)] mt-1">Rp 4.250.000</div>
                            <div className="text-[11px] font-semibold text-[var(--pos-text)] mt-1">+12.4% IDR</div>
                          </div>
                          <div className="card-warm-spotlight rounded-[16px] p-4">
                            <div className="text-[11px] text-white/90">{bi('Jatah / Hari', 'Daily Limit')}</div>
                            <div className="text-[20px] font-semibold font-mono-num text-white mt-1">Rp 34.500</div>
                            <div className="text-[11px] text-white/80 mt-1">{bi('Sisa 14 hari', '14 days left')}</div>
                          </div>
                        </div>
                      </div>

                      <div className="md:col-span-5 card-obsidian rounded-[16px] p-5 flex flex-col justify-between gap-3">
                        <div className="flex items-center justify-between text-white text-sm font-semibold">
                          <span>{bi('4 Pos Bulan Ini', 'Monthly Buckets')}</span>
                          <Target size={16} className="text-[#6B9BF5]" />
                        </div>
                        {[
                          { name: bi('Wajib', 'Essentials'), pct: 68, col: '#6B9BF5' },
                          { name: bi('Belajar & Skill', 'Growth'), pct: 45, col: '#6B9BF5' },
                          { name: bi('Hedon', 'Fun'), pct: 32, col: '#229A56' },
                          { name: bi('Tabungan', 'Savings'), pct: 80, col: '#229A56' },
                        ].map((row) => (
                          <div key={row.name} className="flex items-center gap-3 text-xs text-white/90">
                            <span className="truncate flex-1">{row.name}</span>
                            <div className="w-[82px] h-[6px] rounded-full bg-white/15 overflow-hidden">
                              <div className="h-full rounded-full" style={{ width: `${row.pct}%`, backgroundColor: row.col }} />
                            </div>
                            <span className="font-mono-num w-8 text-right text-white/75">{row.pct}%</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {previewTab === 'paylater' && (
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                      <div className="md:col-span-7 surface-card p-5 flex flex-col gap-4">
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="text-sm font-bold text-[var(--ink-primary)]">{bi('Guardrail PayLater 10%', '10% PayLater Guardrail')}</div>
                            <div className="text-xs text-[var(--ink-muted)]">{bi('Basis pemasukan Rp 1.500.000/bulan', 'Income basis Rp 1,500,000/mo')}</div>
                          </div>
                          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[var(--pos-bg)] text-[var(--pos-text)]">{bi('Aman 8.0%', 'Safe 8.0%')}</span>
                        </div>
                        <div className="relative h-3 rounded-full bg-[var(--bar-track-bg)]">
                          <div className="h-full rounded-full bg-[var(--pos-bar)]" style={{ width: '27%' }} />
                          <div className="absolute -top-1 -bottom-1 w-[2px] bg-[var(--ink-primary)]" style={{ left: '33.3%' }} />
                        </div>
                        <div className="flex justify-between text-[11px] font-mono-num text-[var(--ink-muted)]">
                          <span>0%</span>
                          <span className="font-semibold text-[var(--ink-primary)]">{bi('Batas aman 10%', '10% safe cap')}</span>
                          <span>30%+</span>
                        </div>
                      </div>
                      <div className="md:col-span-5 surface-card p-5 flex flex-col justify-center gap-2">
                        <div className="text-xs text-[var(--ink-muted)]">{bi('Rekomendasi Pelunasan', 'Payoff Strategy')}</div>
                        <div className="text-base font-bold text-[var(--ink-primary)]">Avalanche · ~2 {bi('bln', 'mo')}</div>
                        <p className="text-xs text-[var(--ink-secondary)] leading-relaxed m-0">
                          {bi(
                            'Hentikan cicilan baru dulu, lalu alihkan hemat langganan Rp 55rb ke tagihan berbunga tertinggi.',
                            'Freeze new installments first, then redirect Rp 55k from cut bills toward highest interest.',
                          )}
                        </p>
                      </div>
                    </div>
                  )}

                  {previewTab === 'ai' && (
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                      <div className="md:col-span-5 surface-card p-5 flex flex-col gap-3">
                        <span className="inline-flex items-center gap-1.5 self-start text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                          <Sparkles size={12} /> Gemini 3.5 Flash Lite
                        </span>
                        <div className="rounded-[12px] bg-[var(--bg-subtle)] p-3 text-sm font-medium text-[var(--ink-primary)]">
                          &ldquo;{bi('aman gak beli router 350rb?', 'can I buy a 350k router?')}&rdquo;
                        </div>
                      </div>
                      <div className="md:col-span-7 card-obsidian rounded-[16px] p-5 flex flex-col gap-2.5">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[var(--warn-bg)] text-[var(--warn-text)]">{bi('Tahan Dulu', 'Hold Off')}</span>
                          <span className="font-mono-num text-xs text-white/75">Rp 350.000</span>
                        </div>
                        <p className="text-xs text-[#DCE4EE] leading-relaxed m-0">
                          {bi(
                            'Harga ini sudah melebihi sisa pos Hedon bulan ini dan batas tunggu 48 jam. Parkir dulu biar keputusan lebih tenang.',
                            'This exceeds your remaining Fun bucket and 48h threshold. Park it first so you decide calmly.',
                          )}
                        </p>
                        <div className="pt-1 flex gap-2">
                          <span className="px-3 py-1 rounded-full bg-white text-[#101921] text-[11px] font-semibold inline-flex items-center gap-1">
                            <Clock size={12} /> {bi('Parkir 48 Jam', 'Park 48h')}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Tech & Security Trust Strip */}
        <section className="py-9 px-4 sm:px-8 border-y border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <div className="max-w-[1060px] mx-auto flex flex-wrap items-center justify-center gap-x-9 gap-y-4 text-[13px] font-semibold text-[var(--ink-muted)]">
            {[
              { Icon: Database, label: 'Rust + SQLite' },
              { Icon: Lock, label: 'Argon2id' },
              { Icon: ShieldCheck, label: bi('Hosting Privat & Undangan', 'Invite-Only Hosting') },
              { Icon: Cpu, label: 'Gemini 3.5 Flash Lite' },
              { Icon: FileSpreadsheet, label: bi('Backup CSV & JSON', 'CSV & JSON Backup') },
            ].map(({ Icon, label }) => (
              <span key={label} className="inline-flex items-center gap-2">
                <Icon size={16} aria-hidden="true" />
                <span>{label}</span>
              </span>
            ))}
          </div>
        </section>

        {/* Asymmetric Bento Feature Grid */}
        <section id="fitur" className="kasku-reveal py-16 sm:py-24 px-4 sm:px-8 bg-[var(--bg-surface)]">
          <div className="max-w-[1080px] mx-auto flex flex-col gap-10">
            <div className="text-center max-w-[620px] mx-auto flex flex-col gap-3">
              <h2 className="text-[28px] sm:text-[38px] font-semibold tracking-[-0.03em] text-[var(--ink-primary)] leading-tight">
                {bi('Dirancang biar kamu betah pakai terus', 'Built so you actually keep using it')}
              </h2>
              <p className="text-[15px] text-[var(--ink-secondary)] leading-relaxed">
                {bi(
                  'Fokus ke angka yang ngaruh ke keputusan hari ini, bukan laporan masa lalu yang bikin capek.',
                  'Focused on decisions you make today instead of exhausting historical spreadsheets.',
                )}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
              {/* Wide Card 1 */}
              <article className="md:col-span-7 rounded-[20px] p-6 bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex flex-col justify-between gap-6">
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-2 text-[var(--accent-primary)] font-semibold text-xs">
                    <PiggyBank size={16} aria-hidden="true" />
                    <span>{bi('4 Pos & Dual Tabungan', '4 Buckets & Dual Jars')}</span>
                  </div>
                  <h3 className="text-[20px] font-semibold text-[var(--ink-primary)] m-0">
                    {bi('Pisahkan dana darurat dari target kunci', 'Keep emergency cash separate from goals')}
                  </h3>
                  <p className="text-[13.5px] text-[var(--ink-secondary)] leading-relaxed m-0">
                    {bi(
                      'Saat ada kebutuhan mendesak, kamu bisa pakai kantong Darurat Cair tanpa merusak target jangka menengah atau lari ke PayLater.',
                      'Cover surprises from your liquid emergency jar without breaking locked savings goals or taking PayLater.',
                    )}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="surface-card p-4">
                    <div className="text-[11px] text-[var(--ink-muted)]">{bi('Darurat Cair', 'Liquid Emergency')}</div>
                    <div className="text-[16px] font-semibold font-mono-num text-[var(--ink-primary)] mt-1">60% · Rp 720rb</div>
                  </div>
                  <div className="surface-card p-4">
                    <div className="text-[11px] text-[var(--ink-muted)]">{bi('Target Kunci', 'Locked Goal')}</div>
                    <div className="text-[16px] font-semibold font-mono-num text-[var(--ink-primary)] mt-1">40% · Rp 480rb</div>
                  </div>
                </div>
              </article>

              {/* Narrow Card 2 */}
              <article className="md:col-span-5 rounded-[20px] p-6 bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex flex-col justify-between gap-6">
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-2 text-[var(--warn-text)] font-semibold text-xs">
                    <CreditCard size={16} aria-hidden="true" />
                    <span>{bi('Guardrail PayLater 10%', '10% PayLater Guardrail')}</span>
                  </div>
                  <h3 className="text-[20px] font-semibold text-[var(--ink-primary)] m-0">
                    {bi('Cegah cicilan numpuk sejak awal', 'Stop stacked installments early')}
                  </h3>
                  <p className="text-[13.5px] text-[var(--ink-secondary)] leading-relaxed m-0">
                    {bi(
                      'Hitung rasio cicilan dari SPayLater, Kredivo, sampai kartu kredit terhadap pemasukanmu.',
                      'Tracks combined installments across PayLater apps against your real monthly income.',
                    )}
                  </p>
                </div>
                <div className="surface-card p-4 flex items-center justify-between">
                  <span className="text-xs text-[var(--ink-muted)]">{bi('Batas aman', 'Safe cap')}</span>
                  <span className="text-sm font-bold font-mono-num text-[var(--pos-text)]">&le; 10% / {bi('bln', 'mo')}</span>
                </div>
              </article>

              {/* Narrow Card 3 */}
              <article className="md:col-span-5 rounded-[20px] p-6 bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex flex-col justify-between gap-6">
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-2 text-[var(--pos-text)] font-semibold text-xs">
                    <CheckCircle2 size={16} aria-hidden="true" />
                    <span>{bi('Fokus Hari Ini + Jeda 48 Jam', 'Today Focus + 48h Pause')}</span>
                  </div>
                  <h3 className="text-[20px] font-semibold text-[var(--ink-primary)] m-0">
                    {bi('Tahu apa yang perlu dicek hari ini', 'Know what needs attention today')}
                  </h3>
                  <p className="text-[13.5px] text-[var(--ink-secondary)] leading-relaxed m-0">
                    {bi(
                      'Daftar aksi harian muncul langsung di beranda agar kamu nggak lupa jatuh tempo atau barang tunggu.',
                      'Daily action cards surface due bills and unlocked 48h decisions right on your home view.',
                    )}
                  </p>
                </div>
                <div className="surface-card p-4 flex items-center justify-between">
                  <span className="text-xs text-[var(--ink-muted)]">{bi('Hemat batal beli', 'Skipped impulse')}</span>
                  <span className="text-sm font-bold font-mono-num text-[var(--ink-primary)]">Rp 350.000</span>
                </div>
              </article>

              {/* Wide Card 4 */}
              <article className="md:col-span-7 rounded-[20px] p-6 card-obsidian flex flex-col justify-between gap-6">
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-2 text-[#6B9BF5] font-semibold text-xs">
                    <Sparkles size={16} aria-hidden="true" />
                    <span>{bi('Asisten AI Dua Mode & Scan Struk', 'Dual-Mode AI & Receipt Scan')}</span>
                  </div>
                  <h3 className="text-[20px] font-semibold text-white m-0">
                    {bi('Catat lewat kalimat biasa atau foto struk', 'Log with natural text or receipt photos')}
                  </h3>
                  <p className="text-[13.5px] text-[#B6C2CF] leading-relaxed m-0">
                    {bi(
                      'Bar bawah buat input cepat 1 detik, plus ruang Chat AI penuh bertenaga Gemini 3.5 Flash Lite untuk review anggaran dan bagi bonus.',
                      'Quick bar for instant entries, plus a full Gemini 3.5 Flash Lite workspace for budget reviews and bonus splits.',
                    )}
                  </p>
                </div>
                <div className="rounded-[12px] bg-white/[0.07] border border-white/10 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-white/90">
                  <span className="font-mono-num">&ldquo;{bi('kopi 28rb cash', 'coffee 28k cash')}&rdquo;</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-white text-[#101921] font-semibold">{bi('Siap Simpan', 'Ready to Save')}</span>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Interactive 3-Step Split */}
        <section id="sistem" className="kasku-reveal py-16 px-4 sm:px-8 bg-[var(--bg-canvas)] border-y border-[var(--border-hairline)]">
          <div className="max-w-[1060px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-6 flex flex-col gap-3">
              <h2 className="text-[28px] sm:text-[34px] font-semibold tracking-[-0.03em] leading-tight text-[var(--ink-primary)] mb-2">
                {bi('3 langkah simpel, langsung jalan', '3 simple steps, ready to run')}
              </h2>
              {steps.map((st, idx) => {
                const active = activeStep === idx
                return (
                  <button
                    key={st.num}
                    type="button"
                    onClick={() => setActiveStep(idx)}
                    aria-pressed={active}
                    className={`w-full text-left p-4 rounded-[16px] border cursor-pointer transition-colors duration-150 ${
                      active
                        ? 'bg-[var(--bg-surface)] border-[var(--accent-primary)] shadow-[var(--shadow-card)]'
                        : 'bg-transparent border-transparent hover:bg-[var(--bg-surface)]/60'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={`text-xs font-bold font-mono-num px-2 py-0.5 rounded-[7px] shrink-0 mt-0.5 ${
                          active
                            ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]'
                            : 'bg-[var(--bg-subtle)] text-[var(--ink-muted)]'
                        }`}
                      >
                        {st.num}
                      </span>
                      <div>
                        <div className="text-[15px] font-semibold text-[var(--ink-primary)]">{st.title}</div>
                        <p className="text-[13px] text-[var(--ink-secondary)] mt-1 leading-relaxed m-0">{st.desc}</p>
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>

            <div className="lg:col-span-6">
              <div key={activeStep} className="kasku-tab-enter surface-card p-6 sm:p-7 flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-[var(--ink-primary)]">{steps[activeStep].previewTitle}</span>
                  <BookOpen size={16} className="text-[var(--accent-primary)]" aria-hidden="true" />
                </div>
                <div className="divide-y divide-[var(--border-hairline)]">
                  {steps[activeStep].rows.map((r) => (
                    <div key={r.k} className="py-3 flex items-center justify-between gap-3 text-sm">
                      <span className="text-[var(--ink-secondary)]">{r.k}</span>
                      <span className="font-mono-num font-semibold text-[var(--ink-primary)]">{r.v}</span>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => onGoRegister()}
                  className="btn btn-primary rounded-full mt-2 self-start px-5"
                >
                  <Wallet size={15} aria-hidden="true" />
                  <span>{bi('Buat Akun Sekarang', 'Create Account')}</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Private Hosting Security Band */}
        <section id="keamanan" className="kasku-reveal py-16 sm:py-20 px-4 sm:px-8 bg-[var(--bg-surface)]">
          <div className="max-w-[1060px] mx-auto flex flex-col items-center gap-10">
            <div className="text-center max-w-[600px] flex flex-col gap-2">
              <h2 className="text-[26px] sm:text-[34px] font-semibold tracking-[-0.03em] text-[var(--ink-primary)]">
                {bi('Aman buat hosting pribadi & lingkaran kecil', 'Built for private self-hosting')}
              </h2>
              <p className="text-[14px] text-[var(--ink-secondary)]">
                {bi(
                  'Tanpa OTP berbayar. Admin tunggal hanya mengelola akses akun, tanpa bisa mengintip kas user mana pun.',
                  'Skip paid OTP servers. A single admin manages accounts without ever peeking at anyone else balances.',
                )}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 w-full">
              {[
                {
                  Icon: ShieldCheck,
                  title: bi('Portal Admin Tanpa Intip Kas', 'Zero-Peek Admin Portal'),
                  desc: bi('Endpoint admin terpisah total dari tabel saldo, transaksi, anggaran, dan utang user.', 'Admin routes never query balances, transactions, budgets, or debts.'),
                },
                {
                  Icon: KeyRound,
                  title: bi('Kode Undangan & Sandi Kuat', 'Invite Codes & Strong Auth'),
                  desc: bi('Password Argon2id minimal 10 karakter kombinasi 3 jenis, rate-limit, dan cookie HttpOnly.', 'Argon2id hashing, 10+ char mixed passwords, rate limiting, and HttpOnly cookies.'),
                },
                {
                  Icon: Lock,
                  title: bi('SQLite Lokal + Backup', 'Local SQLite + Backups'),
                  desc: bi('Semua query berparameter, isolasi antar akun ketat, plus ekspor CSV & JSON kapan saja.', 'Parameterized queries, strict tenant isolation, and one-click CSV & JSON exports.'),
                },
              ].map((item) => (
                <div key={item.title} className="surface-card p-6 flex flex-col gap-2.5">
                  <div className="w-9 h-9 rounded-[10px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center">
                    <item.Icon size={18} aria-hidden="true" />
                  </div>
                  <div className="text-[15px] font-semibold text-[var(--ink-primary)] mt-1">{item.title}</div>
                  <p className="text-[13px] text-[var(--ink-secondary)] leading-relaxed m-0">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="kasku-reveal px-4 sm:px-8 pb-16 pt-2 bg-[var(--bg-surface)]">
          <div
            className="max-w-[1060px] mx-auto rounded-[24px] p-10 sm:p-14 text-center flex flex-col items-center gap-5 border border-[var(--border-hairline)]"
            style={{
              background: isDark
                ? 'linear-gradient(135deg, #131926 0%, #191E2D 100%)'
                : 'linear-gradient(135deg, #E8F0FD 0%, #F3F6FD 100%)',
            }}
          >
            <span className="w-12 h-12 rounded-[14px] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] flex items-center justify-center font-bold text-xl">
              K
            </span>
            <h2 className="text-[28px] sm:text-[40px] font-semibold tracking-[-0.03em] text-[var(--ink-primary)] leading-tight max-w-[540px]">
              {bi('Uangmu, kendalimu.', 'Your money, your rules.')}
            </h2>
            <p className="text-[14.5px] text-[var(--ink-secondary)] max-w-[460px]">
              {bi(
                'Mulai pakai dalam 1 menit tanpa login bank dan tanpa pelacakan iklan.',
                'Start in under a minute without bank credentials or ad tracking.',
              )}
            </p>
            <div className="flex flex-wrap justify-center gap-2.5 pt-1">
              <button type="button" onClick={() => onGoRegister()} className="btn btn-primary rounded-full px-6 min-h-[44px]">
                {bi('Daftar Akun', 'Create Account')}
              </button>
              <button type="button" onClick={onGoLogin} className="btn btn-secondary rounded-full px-6 min-h-[44px]">
                {bi('Masuk ke Akun', 'Sign In')}
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer
        className="pt-10 pb-0 px-4 sm:px-8 border-t border-[var(--border-hairline)] overflow-hidden"
        style={{
          background: isDark
            ? 'linear-gradient(180deg, #0D1017 0%, #111726 100%)'
            : 'linear-gradient(180deg, #FFFFFF 0%, #EDF1FA 100%)',
        }}
      >
        <div className="max-w-[1060px] mx-auto flex flex-col items-center gap-6">
          <div className="flex flex-wrap justify-center gap-x-7 gap-y-2 text-[13px] font-medium text-[var(--ink-secondary)]">
            <a href="#fitur" onClick={(e) => scrollToSection(e, 'fitur')} className="no-underline text-inherit hover:text-[var(--ink-primary)]">{bi('Fitur', 'Features')}</a>
            <a href="#sistem" onClick={(e) => scrollToSection(e, 'sistem')} className="no-underline text-inherit hover:text-[var(--ink-primary)]">{bi('Cara Kerja', 'How It Works')}</a>
            <a href="#keamanan" onClick={(e) => scrollToSection(e, 'keamanan')} className="no-underline text-inherit hover:text-[var(--ink-primary)]">{bi('Keamanan', 'Security')}</a>
            <button type="button" onClick={onGoLogin} className="bg-transparent border-0 p-0 text-inherit font-medium cursor-pointer hover:text-[var(--ink-primary)]">
              {bi('Masuk', 'Sign In')}
            </button>
            <button type="button" onClick={() => onGoRegister()} className="bg-transparent border-0 p-0 text-inherit font-medium cursor-pointer hover:text-[var(--ink-primary)]">
              {bi('Daftar', 'Sign Up')}
            </button>
            {onGoAdmin && (
              <button type="button" onClick={onGoAdmin} className="bg-transparent border-0 p-0 text-[var(--ink-muted)] font-medium cursor-pointer hover:text-[var(--ink-primary)]">
                Admin
              </button>
            )}
          </div>
          <div className="flex items-center gap-2 text-[12px] text-[var(--ink-muted)]">
            <KasKuLogo size={20} />
            <span>© 2026 KasKu · Rust + SQLite · Argon2id</span>
          </div>
          <svg
            role="presentation"
            aria-hidden="true"
            viewBox="0 0 1000 185"
            className="w-full max-w-[960px] h-auto select-none pointer-events-none -mb-2"
          >
            <text
              x="500"
              y="158"
              textAnchor="middle"
              fill={isDark ? 'rgba(255,255,255,0.06)' : 'rgba(16,25,33,0.06)'}
              fontFamily="Onest, sans-serif"
              fontSize="190"
              fontWeight="700"
              letterSpacing="-8"
            >
              KasKu
            </text>
          </svg>
        </div>
      </footer>
    </div>
  )
}
