import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  Wallet,
  Clock,
  Sparkles,
  ShieldCheck,
  Database,
  Lock,
  Cpu,
  FileSpreadsheet,
  ArrowRight,
  KeyRound,
  BookOpen,
  Menu,
  X,
  Pause,
  Play,
  PiggyBank,
  CreditCard,
} from 'lucide-react'
import { usePreferences } from '../lib/preferences'
import { KasKuLogo } from '../components/KasKuLogo'
import { TiltCard3D } from '../components/ui/TiltCard3D'
import vault3dImg from '../assets/3d/vault-3d.jpg'

interface Props {
  onGoLogin: () => void
  onGoRegister: (prefillEmail?: string) => void
  onGoAdmin?: () => void
}

type PreviewTab = 'buckets' | 'paylater' | 'ai'
const PREVIEW_TABS: PreviewTab[] = ['buckets', 'paylater', 'ai']

const ROTATING_PHRASES_ID = [
  'jaga keputusan',
  'bicara jelas',
  'tahan bocor halus',
]

const ROTATING_PHRASES_EN = [
  'drive decisions',
  'speak clearly',
  'stop silent leaks',
]

export function LandingPage({ onGoLogin, onGoRegister, onGoAdmin }: Props) {
  const { lang, setLang, isDark, bi } = usePreferences()
  const [heroEmail, setHeroEmail] = useState('')
  const [previewTab, setPreviewTab] = useState<PreviewTab>('buckets')
  const [previewDir, setPreviewDir] = useState<'next' | 'prev'>('next')
  const [previewCycle, setPreviewCycle] = useState(0)
  const [activeStep, setActiveStep] = useState(0)
  const [stepsPaused, setStepsPaused] = useState(false)
  const [headerHidden, setHeaderHidden] = useState(false)
  const lastScrollYRef = useRef(0)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [phraseIdx, setPhraseIdx] = useState(0)
  const [motionPaused, setMotionPaused] = useState(() => {
    try {
      return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    } catch {
      return false
    }
  })

  const phrases = lang === 'en' ? ROTATING_PHRASES_EN : ROTATING_PHRASES_ID

  // Auto-hide sticky header on scroll down; re-show on scroll up, top cursor, or focus
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY || 0
      const lastY = lastScrollYRef.current
      if (mobileMenuOpen || y <= 88) {
        setHeaderHidden(false)
      } else if (y > lastY + 6) {
        setHeaderHidden(true)
      } else if (y < lastY - 4) {
        setHeaderHidden(false)
      }
      lastScrollYRef.current = y
    }
    const onMouseMove = (e: MouseEvent) => {
      if (e.clientY <= 68) setHeaderHidden(false)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('mousemove', onMouseMove, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('mousemove', onMouseMove)
    }
  }, [mobileMenuOpen])

  const selectPreviewTab = useCallback(
    (next: PreviewTab) => {
      if (next === previewTab) return
      const curIdx = PREVIEW_TABS.indexOf(previewTab)
      const nextIdx = PREVIEW_TABS.indexOf(next)
      setPreviewDir(nextIdx >= curIdx || (curIdx === PREVIEW_TABS.length - 1 && nextIdx === 0) ? 'next' : 'prev')
      setPreviewTab(next)
      setPreviewCycle((c) => c + 1)
    },
    [previewTab],
  )

  // Autoplay Ringkasan -> PayLater -> Cek AI every 4.5s unless user pauses motion
  useEffect(() => {
    if (motionPaused) return
    const id = window.setInterval(() => {
      setPreviewTab((prev) => {
        const idx = PREVIEW_TABS.indexOf(prev)
        const next = PREVIEW_TABS[(idx + 1) % PREVIEW_TABS.length]
        setPreviewDir('next')
        setPreviewCycle((c) => c + 1)
        return next
      })
    }, 4500)
    return () => window.clearInterval(id)
  }, [motionPaused])

  // Auto-advance 3-step showcase every 5 seconds unless paused or hovered
  useEffect(() => {
    if (motionPaused || stepsPaused) return
    const id = window.setInterval(() => {
      setActiveStep((prev) => (prev + 1) % 3)
    }, 5000)
    return () => window.clearInterval(id)
  }, [motionPaused, stepsPaused])

  useEffect(() => {
    if (motionPaused) return
    const id = window.setInterval(() => {
      setPhraseIdx((i) => (i + 1) % phrases.length)
    }, 3200)
    return () => window.clearInterval(id)
  }, [motionPaused, phrases.length])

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
    setMobileMenuOpen(false)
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
        { k: bi('Pendidikan & Skill', 'Growth'), v: '15% · Rp 120rb' },
        { k: bi('Hedon', 'Fun'), v: '15% · Rp 120rb' },
        { k: bi('Tabungan (2 kantong)', 'Savings (2 jars)'), v: '15% · Rp 120rb' },
      ],
    },
    {
      num: '02',
      title: bi('Pantau Ringkasan Tenang', 'Scan a Calm Overview'),
      desc: bi(
        'Dashboard dibagi ke tab Ringkasan, 4 Pos & Dompet, Analitik, dan Fokus. Kamu tidak lagi kewalahan oleh tumpukan kartu.',
        'The dashboard is split into Overview, Buckets & Wallets, Analytics, and Focus so nothing feels cluttered.',
      ),
      previewTitle: bi('Tab Bagian Dashboard', 'Dashboard Sections'),
      rows: [
        { k: bi('Ringkasan', 'Overview'), v: bi('Saldo & Tren', 'Balance & Trend') },
        { k: bi('4 Pos & Dompet', 'Buckets & Wallets'), v: bi('Kartu 3D', '3D Cards') },
        { k: bi('Analitik & Simulasi', 'Analytics & Sim'), v: bi('Proyeksi', 'Forecast') },
        { k: bi('Fokus & Radar', 'Focus & Radar'), v: bi('Jatuh Tempo', 'Due Bills') },
      ],
    },
    {
      num: '03',
      title: bi('Tanya AI mengambang & jeda 48 jam', 'Ask floating AI & pause 48h'),
      desc: bi(
        'Klik tombol Tanya AI di pojok kanan bawah sebelum checkout. Kalau belum mendesak, parkir 48 jam biar nggak nyesel.',
        'Open the floating AI pill in the bottom right before checkout. Park non-urgent buys for 48 hours to skip regrets.',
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
    <div
      className="min-h-dvh flex flex-col overflow-x-clip text-[var(--ink-primary)]"
      style={{ background: isDark ? '#0A0D10' : '#FFFFFF' }}
    >
      {/* Clean Single-Row Auto-Hiding Header (with mobile hamburger drawer) */}
      <header
        onFocusCapture={() => setHeaderHidden(false)}
        className="sticky top-0 z-30 w-full border-b border-[var(--border-hairline)] transition-transform duration-260 ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{
          background: isDark ? '#0A0D10' : '#FFFFFF',
          transform: headerHidden && !mobileMenuOpen ? 'translate3d(0, -100%, 0)' : 'translate3d(0, 0, 0)',
        }}
      >
        <div className="max-w-[1220px] mx-auto px-5 sm:px-8 h-[76px] flex lg:grid lg:grid-cols-[1fr_auto_1fr] items-center justify-between gap-4">
          <a href="#top" onClick={(e) => scrollToSection(e, 'top')} className="lg:justify-self-start flex items-center gap-2.5 no-underline shrink-0">
            <KasKuLogo size={32} />
            <span className="font-bold text-[18px] tracking-[-0.03em] text-[var(--ink-primary)]">
              KasKu
            </span>
          </a>

          <nav aria-label={bi('Navigasi halaman utama', 'Landing navigation')} className="hidden lg:flex lg:justify-self-center items-center gap-8 text-[14px] font-medium text-[var(--ink-secondary)]">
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
                className="pointer-events-none absolute inset-y-[3px] left-[3px] w-[calc((100%-6px)/2)] rounded-full bg-[var(--seg-active-bg)] shadow-[0_2px_6px_rgba(14,15,18,0.16)] transition-transform duration-180 ease-[cubic-bezier(0.22,1,0.36,1)]"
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
              onClick={onGoLogin}
              className="hidden sm:inline-flex text-[13.5px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] bg-transparent border-0 px-3 py-2 cursor-pointer transition-colors"
            >
              {bi('Masuk', 'Sign In')}
            </button>

            <button
              type="button"
              onClick={() => onGoRegister(heroEmail.trim())}
              className="hidden sm:inline-flex btn btn-primary rounded-full px-5 text-[13px]"
            >
              {bi('Daftar', 'Sign Up')}
            </button>

            {/* Working mobile hamburger button */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? bi('Tutup menu', 'Close menu') : bi('Buka menu', 'Open menu')}
              className="lg:hidden icon-square-btn rounded-full w-10 h-10"
            >
              {mobileMenuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
            </button>
          </div>
        </div>

        {/* Mobile navigation drawer */}
        {mobileMenuOpen && (
          <div
            className="lg:hidden border-t border-[var(--border-hairline)] px-5 py-4 flex flex-col gap-3 kasku-drawer-enter"
            style={{ background: isDark ? '#0E1215' : '#FFFFFF' }}
          >
            <nav aria-label={bi('Menu mobile', 'Mobile navigation')} className="flex flex-col gap-1">
              <a href="#fitur" onClick={(e) => scrollToSection(e, 'fitur')} className="nav-link">{bi('Fitur', 'Features')}</a>
              <a href="#sistem" onClick={(e) => scrollToSection(e, 'sistem')} className="nav-link">{bi('Cara Kerja', 'How It Works')}</a>
              <a href="#keamanan" onClick={(e) => scrollToSection(e, 'keamanan')} className="nav-link">{bi('Keamanan', 'Security')}</a>
            </nav>
            <div className="flex items-center gap-2 pt-2 border-t border-[var(--border-hairline)]">
              <button
                type="button"
                onClick={(e) => setLang(lang === 'id' ? 'en' : 'id', e)}
                className="btn btn-secondary rounded-full px-3.5 text-xs font-bold"
              >
                {lang.toUpperCase()}
              </button>
              <button type="button" onClick={onGoLogin} className="btn btn-secondary rounded-full flex-1">
                {bi('Masuk', 'Sign In')}
              </button>
              <button type="button" onClick={() => onGoRegister(heroEmail.trim())} className="btn btn-primary rounded-full flex-1">
                {bi('Daftar', 'Sign Up')}
              </button>
            </div>
          </div>
        )}
      </header>

      <main id="top" className="flex-1">
        {/* =================================================================
            HERO SECTION — SpendHub (27537988) Asymmetric White Space & Cobalt Stage
           ================================================================= */}
        <section
          className="relative overflow-hidden pt-12 sm:pt-16 lg:pt-24 pb-16 sm:pb-24 px-5 sm:px-8"
          style={{
            background: isDark ? '#0A0D10' : '#FFFFFF',
          }}
        >
          <div aria-hidden="true" className="kasku-ambient-stage">
            <div
              className="kasku-ambient-orbit"
              style={{ animationPlayState: motionPaused ? 'paused' : 'running' }}
            />
          </div>
          <div className="relative z-10 max-w-[1220px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
            {/* Left Column: Generous breathing room, crisp kicker, kinetic display H1 */}
            <div className="lg:col-span-6 flex flex-col items-start gap-6">
              <div className="flex items-center gap-3">
                <span className="text-[13.5px] font-semibold tracking-[0.005em] text-[var(--accent-primary)]">
                  {bi('Kendali Keuangan Tanpa Ribet', 'Control Your Spending')}
                </span>
                <button
                  type="button"
                  onClick={() => setMotionPaused((v) => !v)}
                  aria-label={
                    motionPaused
                      ? bi('Putar animasi judul', 'Play headline animation')
                      : bi('Jeda animasi judul', 'Pause headline animation')
                  }
                  className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] border-0 cursor-pointer transition-colors"
                  title={motionPaused ? bi('Putar teks', 'Play text') : bi('Jeda teks', 'Pause text')}
                >
                  {motionPaused ? <Play size={10} aria-hidden="true" /> : <Pause size={10} aria-hidden="true" />}
                </button>
              </div>

              <h1 className="text-[40px] sm:text-[54px] lg:text-[60px] font-semibold leading-[1.06] tracking-[-0.035em] text-[var(--ink-primary)] m-0">
                <span className="block">{bi('Biar uangmu', 'Let your spend')}</span>
                <span className="block overflow-hidden min-h-[1.14em] text-[var(--accent-primary)]">
                  <span key={`${lang}-${phraseIdx}`} className="kasku-kinetic-enter">
                    {phrases[phraseIdx]}
                  </span>
                </span>
              </h1>

              <p className="text-[15.5px] sm:text-[16.5px] text-[var(--ink-secondary)] leading-[1.65] max-w-[460px] m-0">
                {bi(
                  'Bagi uang bulanan ke 4 pos, pantau guardrail PayLater 10%, dan tanya Gemini sebelum checkout. Ringan tanpa perlu catat tiap receh.',
                  'Split monthly money into 4 buckets, enforce a 10% PayLater cap, and ask Gemini before checkout. Calm control without logging every coin.',
                )}
              </p>

              {/* SpendHub Elevated Email Capture Bar */}
              <form
                onSubmit={handleHeroSubmit}
                noValidate
                className="w-full max-w-[460px] p-1.5 rounded-[14px] bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[0_10px_30px_rgba(14,15,18,0.06)] flex items-center gap-2 mt-1"
              >
                <label htmlFor="hero-email-input" className="sr-only">Email</label>
                <input
                  id="hero-email-input"
                  type="email"
                  value={heroEmail}
                  onChange={(e) => setHeroEmail(e.target.value)}
                  placeholder={bi('Masukkan email kamu', 'Enter your email')}
                  className="flex-1 min-w-0 bg-transparent border-0 pl-3.5 pr-2 py-2.5 text-[14px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
                />
                <button type="submit" className="btn btn-primary rounded-[10px] px-5 min-h-[42px] shrink-0">
                  <span>{bi('Daftar', 'Sign Up')}</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              </form>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12.5px] font-medium text-[var(--ink-muted)] pt-1">
                <button
                  type="button"
                  onClick={onGoLogin}
                  className="bg-transparent border-0 p-0 text-[13px] font-semibold text-[var(--ink-primary)] hover:text-[var(--accent-primary)] cursor-pointer transition-colors"
                >
                  {bi('Sudah punya akun? Masuk →', 'Already have an account? Sign in →')}
                </button>
                <span className="hidden sm:inline text-[var(--border-strong)]">|</span>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck size={14} className="text-[#2EC37C]" aria-hidden="true" />
                  {bi('Tanpa login bank', 'Zero bank credentials')}
                </span>
              </div>
            </div>

            {/* Right Column: SpendHub Cobalt-Periwinkle Stage + Autoplay Finstack Preview */}
            <div className="lg:col-span-6">
              <div
                className="relative overflow-hidden rounded-[28px] p-5 sm:p-7 flex flex-col gap-4 border border-black/5 transition-[box-shadow,transform] duration-400 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{
                  background: isDark
                    ? 'linear-gradient(145deg, #1A2752 0%, #101833 55%, #0D1224 100%)'
                    : 'linear-gradient(145deg, #98B6FF 0%, #6B90FF 52%, #476EF2 100%)',
                  boxShadow: isDark
                    ? '0 24px 60px rgba(0, 0, 0, 0.45)'
                    : '0 24px 56px rgba(71, 110, 242, 0.24)',
                }}
              >
                {/* Living ambient background aura that morphs smoothly per tab */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 overflow-hidden rounded-[28px]"
                >
                  <div
                    className="kasku-stage-float absolute -top-16 -right-14 w-[240px] h-[240px] rounded-full transition-[background,opacity] duration-500"
                    style={{
                      animationPlayState: motionPaused ? 'paused' : 'running',
                      background:
                        previewTab === 'buckets'
                          ? 'radial-gradient(circle, rgba(46,195,124,0.34) 0%, transparent 68%)'
                          : previewTab === 'paylater'
                          ? 'radial-gradient(circle, rgba(250,204,21,0.28) 0%, transparent 68%)'
                          : 'radial-gradient(circle, rgba(56,189,248,0.36) 0%, transparent 68%)',
                    }}
                  />
                  <div
                    className="kasku-stage-float absolute -bottom-20 -left-16 w-[250px] h-[250px] rounded-full transition-[background,opacity] duration-500"
                    style={{
                      animationPlayState: motionPaused ? 'paused' : 'running',
                      animationDelay: '-3.5s',
                      background:
                        previewTab === 'buckets'
                          ? 'radial-gradient(circle, rgba(99,102,241,0.3) 0%, transparent 68%)'
                          : previewTab === 'paylater'
                          ? 'radial-gradient(circle, rgba(46,195,124,0.32) 0%, transparent 68%)'
                          : 'radial-gradient(circle, rgba(168,85,247,0.32) 0%, transparent 68%)',
                    }}
                  />
                </div>

                {/* Interactive tab switcher with progress fill inside the active button (matches 3 langkah simpel) */}
                <div className="relative z-10 flex items-center justify-between gap-2.5 flex-wrap">
                  <div
                    className="inline-grid grid-cols-3 p-[3px] rounded-full bg-white/20 border border-white/25 relative"
                    role="tablist"
                    aria-label={bi('Pratinjau fitur KasKu', 'KasKu feature preview')}
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-[3px] left-[3px] w-[calc((100%-6px)/3)] rounded-full bg-[#0E0F12] shadow-[0_3px_10px_rgba(0,0,0,0.28)] transition-transform duration-260 ease-[cubic-bezier(0.22,1,0.36,1)]"
                      style={{ transform: `translate3d(${previewTabIdx * 100}%, 0, 0)` }}
                    />
                    {(
                      [
                        { id: 'buckets', label: bi('Ringkasan', 'Overview') },
                        { id: 'paylater', label: 'PayLater' },
                        { id: 'ai', label: bi('Cek AI', 'AI Check') },
                      ] as const
                    ).map((t) => {
                      const active = previewTab === t.id
                      return (
                        <button
                          key={t.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => selectPreviewTab(t.id)}
                          className={`relative z-10 overflow-hidden min-h-[32px] px-3.5 rounded-full text-[11.5px] font-semibold border-0 bg-transparent cursor-pointer transition-colors whitespace-nowrap ${
                            active ? 'text-white' : 'text-white/85 hover:text-white'
                          }`}
                        >
                          <span className="relative z-10">{t.label}</span>
                          {active && !motionPaused && (
                            <span
                              key={`${t.id}-${previewCycle}`}
                              aria-hidden="true"
                              className="kasku-preview-progress pointer-events-none absolute inset-x-2.5 bottom-[3px] h-[2px] rounded-full bg-[#30D086]"
                            />
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* 3D Tilted Finstack App Mockup with Steady Height (no jump/shrink on hover or switch) */}
                <div className="relative z-10">
                <TiltCard3D maxTilt={6} className="rounded-[20px]">
                  <div
                    className="rounded-[20px] min-h-[228px] flex flex-col justify-center overflow-hidden shadow-[0_24px_48px_rgba(14,15,18,0.22)] border border-black/10 [transform-style:preserve-3d]"
                    style={{
                      background: isDark
                        ? 'radial-gradient(ellipse 68% 45% at 12% 0%, rgba(46,195,124,0.16) 0%, #101517 48%, #0C1011 100%)'
                        : 'radial-gradient(ellipse 70% 50% at 12% 0%, #DFF6EA 0%, #EFF7F2 48%, #F7F8F9 100%)',
                    }}
                  >
                  <div
                    key={`${previewTab}-${previewCycle}`}
                    className={`p-4 sm:p-5 [transform-style:preserve-3d] ${
                      previewDir === 'prev' ? 'kasku-preview-enter-left' : 'kasku-preview-enter-right'
                    }`}
                  >
                    {previewTab === 'buckets' && (
                      <div className="flex flex-col gap-3.5 [transform-style:preserve-3d]">
                        <div className="kasku-3d-z1 flex items-center justify-between">
                          <div>
                            <div className="text-[10.5px] text-[var(--ink-muted)]">{bi('Senin, 21 Des 2026', 'Mon, 21 Dec 2026')}</div>
                            <div className="text-[16px] font-bold text-[var(--ink-primary)] tracking-[-0.02em]">
                              {bi('Selamat Datang di KasKu', 'Welcome to KasKu')}
                            </div>
                          </div>
                          <span className="text-[10.5px] font-semibold px-2.5 py-1 rounded-full bg-[#0E0F12] text-white shadow-[0_6px_12px_rgba(14,15,18,0.2)]">
                            {bi('Ringkasan', 'Overview')}
                          </span>
                        </div>

                        <div className="kasku-3d-z2 grid grid-cols-12 gap-2.5 [transform-style:preserve-3d]">
                          <div className="col-span-12 sm:col-span-6 rounded-[14px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3.5 flex flex-col gap-2">
                            <span className="text-[10.5px] text-[var(--ink-muted)]">{bi('Total Saldo', 'Total Balance')}</span>
                            <span className="text-[20px] font-bold font-mono-num text-[var(--ink-primary)]">Rp 4.250.000</span>
                            <span className="text-[10.5px] font-semibold text-[var(--pos-text)]">● +12.4% IDR</span>
                            <div className="flex gap-1.5 pt-1">
                              <span className="px-2.5 py-1 rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] text-[10px] font-semibold">+ {bi('Catat', 'Add')}</span>
                              <span className="px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] text-[var(--ink-secondary)] text-[10px] font-semibold">Transfer</span>
                            </div>
                          </div>
                          <div className="col-span-6 sm:col-span-3 card-finstack-mint !rounded-[14px] p-3 flex flex-col justify-between gap-2">
                            <span className="text-[10px] text-[var(--ink-secondary)]">{bi('Masuk', 'Income')}</span>
                            <svg viewBox="0 0 80 34" className="w-full h-[30px]" aria-hidden="true">
                              <path d="M2 28 C 20 28, 36 18, 50 12 C 62 7, 72 6, 78 6" fill="none" stroke="#22A055" strokeWidth="2.2" strokeLinecap="round" />
                              <circle cx="52" cy="11" r="3" fill="var(--bg-surface)" stroke="#22A055" strokeWidth="2" />
                            </svg>
                            <span className="text-[13.5px] font-bold font-mono-num text-[var(--ink-primary)]">Rp 1,5jt</span>
                          </div>
                          <div className="col-span-6 sm:col-span-3 card-finstack-rose !rounded-[14px] p-3 flex flex-col justify-between gap-2">
                            <span className="text-[10px] text-[var(--ink-secondary)]">{bi('Keluar', 'Spend')}</span>
                            <svg viewBox="0 0 80 34" className="w-full h-[30px]" aria-hidden="true">
                              <path d="M2 26 C 22 25, 38 14, 52 10 C 64 7, 72 9, 78 11" fill="none" stroke="#D94E5A" strokeWidth="2.2" strokeLinecap="round" />
                              <circle cx="52" cy="10" r="3" fill="var(--bg-surface)" stroke="#D94E5A" strokeWidth="2" />
                            </svg>
                            <span className="text-[13.5px] font-bold font-mono-num text-[var(--ink-primary)]">Rp 485rb</span>
                          </div>
                        </div>
                      </div>
                    )}

                    {previewTab === 'paylater' && (
                      <div className="flex flex-col gap-3.5">
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="text-[13px] font-bold text-[var(--ink-primary)]">{bi('Guardrail PayLater 10%', '10% PayLater Guardrail')}</div>
                            <div className="text-[11px] text-[var(--ink-muted)]">{bi('Basis pemasukan Rp 1.500.000/bulan', 'Income basis Rp 1,500,000/mo')}</div>
                          </div>
                          <span className="text-[10.5px] font-bold px-2.5 py-1 rounded-full bg-[var(--pos-bg)] text-[var(--pos-text)]">{bi('Aman 8.0%', 'Safe 8.0%')}</span>
                        </div>
                        <div className="relative h-3 rounded-full bg-[var(--bar-track-bg)]">
                          <div className="h-full rounded-full bg-[#2EC37C]" style={{ width: '27%' }} />
                          <div className="absolute -top-1 -bottom-1 w-[2px] bg-[var(--ink-primary)]" style={{ left: '33.3%' }} />
                        </div>
                        <div className="rounded-[12px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3 text-xs text-[var(--ink-secondary)] leading-relaxed">
                          {bi(
                            'Peringatan muncul otomatis kalau saldo dompet tidak cukup menutup cicilan bulan berjalan.',
                            'Warnings trigger automatically whenever wallet cash cannot cover this month installments.',
                          )}
                        </div>
                      </div>
                    )}

                    {previewTab === 'ai' && (
                      <div className="flex flex-col gap-3">
                        <div className="rounded-[12px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3 text-xs font-medium text-[var(--ink-primary)]">
                          &ldquo;{bi('aman gak beli router 350rb?', 'can I buy a 350k router?')}&rdquo;
                        </div>
                        <div className="rounded-[14px] bg-[#0E0F12] text-white p-3.5 flex flex-col gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FEF2DA] text-[#8F4A04]">{bi('Tahan Dulu', 'Hold Off')}</span>
                            <span className="text-[11px] font-mono-num text-white/70">Rp 350.000</span>
                          </div>
                          <p className="text-[11.5px] text-white/85 leading-relaxed m-0">
                            {bi(
                              'Harga ini melewati sisa pos Hedon bulan ini dan ambang tunggu 48 jam. Parkir dulu biar keputusan lebih tenang.',
                              'Exceeds your remaining Fun bucket and 48h threshold. Park it first for a calmer decision.',
                            )}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                  </div>
                </TiltCard3D>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Tech & Security Trust Strip */}
        <section className="py-8 px-5 sm:px-8 border-y border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
          <div className="max-w-[1160px] mx-auto flex flex-wrap items-center justify-center gap-x-9 gap-y-4 text-[13px] font-semibold text-[var(--ink-muted)]">
            {[
              { Icon: Database, label: 'Hono + Turso SQLite' },
              { Icon: Lock, label: 'Argon2id' },
              { Icon: ShieldCheck, label: bi('Undangan Privat', 'Invite-Only Hosting') },
              { Icon: Cpu, label: 'Gemini 3.5 Flash Lite' },
              { Icon: FileSpreadsheet, label: bi('Backup CSV & JSON', 'CSV & JSON Backup') },
            ].map(({ Icon, label }) => (
              <span key={label} className="inline-flex items-center gap-2">
                <Icon size={15} aria-hidden="true" />
                <span>{label}</span>
              </span>
            ))}
          </div>
        </section>

        {/* =================================================================
            DARK-EMERALD 3D SHOWCASE BAND (27630007 inspired)
           ================================================================= */}
        <section id="fitur" className="kasku-reveal py-16 sm:py-24 px-5 sm:px-8">
          <div className="max-w-[1220px] mx-auto stage-emerald-dark rounded-[28px] p-7 sm:p-12 lg:p-14 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center overflow-hidden">
            {/* Left Copy */}
            <div className="lg:col-span-6 flex flex-col items-start gap-6 relative z-10">
              <h2 className="text-[32px] sm:text-[42px] lg:text-[46px] font-bold leading-[1.08] tracking-[-0.03em] text-white m-0">
                {bi('Satu Aplikasi, Semua ', 'One App, Everything ')}
                <span className="font-normal text-[#B9F6D0]">
                  {bi('yang Kamu Butuh buat Atur Uang', 'You Need to Manage Money')}
                </span>
              </h2>
              <p className="text-[14.5px] sm:text-[15.5px] text-white/75 leading-[1.65] max-w-[460px] m-0">
                {bi(
                  'Dari pembagian 4 amplop, bensin per liter harga Bali, bunga tabungan harian otomatis, sampai jadwal cicilan PayLater yang berbeda tiap bulan.',
                  'From 4 budget envelopes, per-liter fuel refills, and automatic daily bank interest to variable monthly PayLater schedules.',
                )}
              </p>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => onGoRegister()}
                  className="btn rounded-full px-6 min-h-[42px] bg-[#86EFAC] hover:bg-[#6EE7A0] text-[#0B120F] border-0 font-bold"
                >
                  {bi('Daftar Sekarang', 'Create Account')}
                </button>
                <a
                  href="#sistem"
                  onClick={(e) => scrollToSection(e, 'sistem')}
                  className="btn rounded-full px-6 min-h-[42px] bg-transparent hover:bg-white/10 text-white border border-white/25 no-underline"
                >
                  {bi('Cara Kerja', 'How It Works')}
                </a>
              </div>
              <div className="grid grid-cols-3 gap-5 pt-4 border-t border-white/10 w-full max-w-[420px]">
                {[
                  { v: '4 Pos', k: bi('Amplop rapi', 'Clean buckets') },
                  { v: '48 Jam', k: bi('Jeda impuls', 'Pause rule') },
                  { v: '0 Bank', k: bi('Tanpa login bank', 'No bank login') },
                ].map((st) => (
                  <div key={st.v}>
                    <div className="text-[20px] sm:text-[22px] font-bold font-mono-num text-white leading-none">{st.v}</div>
                    <div className="text-[11.5px] text-white/60 mt-1.5">{st.k}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Right: Studio 3D Vault Centerpiece + Multi-Depth Floating Badges */}
            <div className="lg:col-span-6 relative min-h-[320px] sm:min-h-[380px] flex items-center justify-center">
              <div className="relative w-full max-w-[460px] flex flex-col gap-4">
                <TiltCard3D maxTilt={7} className="rounded-[24px]">
                  <div
                    className="relative rounded-[24px] p-3 border border-[#30D086]/25 shadow-[0_28px_64px_rgba(0,0,0,0.48)] [transform-style:preserve-3d]"
                    style={{ background: '#070E0B' }}
                  >
                    <div className="kasku-3d-z1 relative rounded-[18px] overflow-hidden aspect-[4/3] bg-[#060C09]">
                      <img
                        src={vault3dImg}
                        alt={bi('Render 3D Kartu KasKu Vault', '3D render of KasKu Vault card')}
                        className="w-full h-full object-cover object-center select-none pointer-events-none"
                      />
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 pointer-events-none"
                        style={{
                          background: 'radial-gradient(ellipse 80% 70% at 50% 50%, transparent 55%, rgba(7,14,11,0.58) 100%)',
                        }}
                      />
                    </div>

                    {/* Floating 3D foreground pill top-left */}
                    <div className="kasku-3d-z3 absolute -top-3.5 -left-2 sm:-left-5 rounded-[14px] px-3.5 py-2 bg-[#121B17] border border-[#30D086]/40 shadow-[0_14px_30px_rgba(0,0,0,0.48)] flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-[#2EC37C]/22 text-[#86EFAC] flex items-center justify-center shrink-0">
                        <PiggyBank size={13} aria-hidden="true" />
                      </span>
                      <div className="leading-tight">
                        <div className="text-[11px] font-bold text-white">{bi('2 Kantong', 'Dual Jars')}</div>
                        <div className="text-[10px] text-[#86EFAC] font-mono-num">60% / 40%</div>
                      </div>
                    </div>

                    {/* Floating 3D foreground pill bottom-right */}
                    <div className="kasku-3d-z3 absolute -bottom-3.5 -right-2 sm:-right-5 rounded-[14px] px-3.5 py-2 bg-[#121B17] border border-white/18 shadow-[0_14px_30px_rgba(0,0,0,0.5)] flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-white/10 text-[#86EFAC] flex items-center justify-center shrink-0">
                        <CreditCard size={13} aria-hidden="true" />
                      </span>
                      <div className="leading-tight">
                        <div className="text-[11px] font-bold text-white">PayLater &le; 10%</div>
                        <div className="text-[10px] text-white/65">{bi('Rem cicilan aktif', 'Guardrail on')}</div>
                      </div>
                    </div>
                  </div>
                </TiltCard3D>

                <div className="flex justify-center pt-2">
                  <div className="rounded-[16px] px-4 py-3 bg-[#121B17] text-white border border-[#2EC37C]/28 flex items-center justify-between gap-3 w-full sm:max-w-[340px] shadow-[0_12px_28px_rgba(0,0,0,0.34)]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-full bg-[#2EC37C]/20 text-[#86EFAC] flex items-center justify-center shrink-0">
                        <Sparkles size={15} aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-bold truncate">{bi('Asisten AI Mengambang', 'Floating AI Helper')}</div>
                        <div className="text-[10.5px] text-white/65 truncate">{bi('Tekan Ctrl+K atau pojok kanan bawah', 'Press Ctrl+K or bottom right')}</div>
                      </div>
                    </div>
                    <span className="text-[10.5px] font-bold font-mono-num px-2 py-0.5 rounded-full bg-[#2EC37C]/20 text-[#86EFAC] shrink-0">3.5</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive 3-Step Split (auto-advances every 5s) */}
        <section
          id="sistem"
          className="kasku-reveal relative overflow-hidden py-16 sm:py-20 px-5 sm:px-8 border-y border-[var(--border-hairline)]"
          style={{ background: 'var(--bg-canvas-gradient)' }}
          onMouseEnter={() => setStepsPaused(true)}
          onMouseLeave={() => setStepsPaused(false)}
        >
          <div className="relative z-10 max-w-[1140px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 flex flex-col gap-3">
              <h2 className="text-[28px] sm:text-[36px] font-semibold tracking-[-0.03em] leading-tight text-[var(--ink-primary)] mb-2">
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
                    className={`relative overflow-hidden w-full text-left p-4 sm:p-5 rounded-[18px] border cursor-pointer transition-colors duration-150 ${
                      active
                        ? 'bg-[var(--bg-surface)] border-[var(--accent-primary)] shadow-[var(--shadow-card)]'
                        : 'bg-transparent border-transparent hover:bg-[var(--bg-surface)]/65'
                    }`}
                  >
                    <div className="flex items-start gap-3.5">
                      <span
                        className={`text-xs font-bold font-mono-num px-2.5 py-1 rounded-[8px] shrink-0 mt-0.5 ${
                          active
                            ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]'
                            : 'bg-[var(--bg-subtle)] text-[var(--ink-muted)]'
                        }`}
                      >
                        {st.num}
                      </span>
                      <div>
                        <div className="text-[15px] font-semibold text-[var(--ink-primary)]">{st.title}</div>
                        <p className="text-[13.5px] text-[var(--ink-secondary)] mt-1 leading-relaxed m-0">{st.desc}</p>
                      </div>
                    </div>
                    {active && !motionPaused && !stepsPaused && (
                      <span
                        key={`${idx}-${activeStep}`}
                        aria-hidden="true"
                        className="kasku-step-progress pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[var(--accent-primary)]"
                      />
                    )}
                  </button>
                )
              })}
            </div>

            <div className="lg:col-span-6">
              <div key={activeStep} className="kasku-tab-enter surface-card p-6 sm:p-8 flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-[var(--ink-primary)]">{steps[activeStep].previewTitle}</span>
                  <BookOpen size={16} className="text-[var(--accent-primary)]" aria-hidden="true" />
                </div>
                <div className="divide-y divide-[var(--border-hairline)]">
                  {steps[activeStep].rows.map((r) => (
                    <div key={r.k} className="py-3.5 flex items-center justify-between gap-3 text-sm">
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
        <section
          id="keamanan"
          className="kasku-reveal relative overflow-hidden py-16 sm:py-22 px-5 sm:px-8"
          style={{
            background: isDark
              ? 'radial-gradient(ellipse 52% 48% at 20% 24%, rgba(46, 195, 124, 0.12) 0%, transparent 62%), radial-gradient(ellipse 46% 42% at 84% 78%, rgba(71, 110, 242, 0.1) 0%, transparent 60%), #0A0D10'
              : 'radial-gradient(ellipse 52% 48% at 18% 22%, rgba(46, 195, 124, 0.1) 0%, transparent 62%), radial-gradient(ellipse 46% 42% at 84% 80%, rgba(71, 110, 242, 0.075) 0%, transparent 60%), #FFFFFF',
          }}
        >
          <div className="relative z-10 max-w-[1140px] mx-auto flex flex-col items-center gap-10">
            <div className="text-center max-w-[600px] flex flex-col gap-2">
              <h2 className="text-[28px] sm:text-[34px] font-semibold tracking-[-0.03em] text-[var(--ink-primary)] m-0">
                {bi('Aman buat hosting pribadi & lingkaran kecil', 'Built for private self-hosting')}
              </h2>
              <p className="text-[14.5px] text-[var(--ink-secondary)] m-0">
                {bi(
                  'Tanpa OTP berbayar. Admin tunggal hanya mengelola akses akun, tanpa bisa mengintip kas user mana pun.',
                  'Skip paid OTP servers. A single admin manages accounts without ever peeking at anyone else balances.',
                )}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 w-full">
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
                  title: bi('Turso Cloud SQLite + Backup', 'Turso Cloud SQLite + Backups'),
                  desc: bi('Semua query berparameter, isolasi antar akun ketat, plus ekspor CSV & JSON kapan saja.', 'Parameterized queries, strict tenant isolation, and one-click CSV & JSON exports.'),
                },
              ].map((item) => (
                <div key={item.title} className="surface-card p-6 flex flex-col gap-2.5">
                  <div className="w-10 h-10 rounded-[12px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center">
                    <item.Icon size={18} aria-hidden="true" />
                  </div>
                  <div className="text-[15.5px] font-semibold text-[var(--ink-primary)] mt-1">{item.title}</div>
                  <p className="text-[13.5px] text-[var(--ink-secondary)] leading-relaxed m-0">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="kasku-reveal px-5 sm:px-8 pb-16 pt-2">
          <div
            className="max-w-[1140px] mx-auto rounded-[28px] p-10 sm:p-16 text-center flex flex-col items-center gap-5 border border-[var(--border-hairline)]"
            style={{
              background: isDark
                ? 'radial-gradient(ellipse 70% 60% at 50% 0%, rgba(46, 195, 124, 0.16) 0%, #111618 75%)'
                : 'radial-gradient(ellipse 70% 60% at 50% 0%, #DFF6EA 0%, #F2F7F4 70%)',
            }}
          >
            <KasKuLogo size={48} />
            <h2 className="text-[30px] sm:text-[42px] font-semibold tracking-[-0.03em] text-[var(--ink-primary)] leading-tight max-w-[540px] m-0">
              {bi('Uangmu, kendalimu.', 'Your money, your rules.')}
            </h2>
            <p className="text-[15px] text-[var(--ink-secondary)] max-w-[460px] m-0">
              {bi(
                'Mulai pakai dalam 1 menit tanpa login bank dan tanpa pelacakan iklan.',
                'Start in under a minute without bank credentials or ad tracking.',
              )}
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-1">
              <button type="button" onClick={() => onGoRegister()} className="btn btn-primary rounded-full px-7 min-h-[44px]">
                {bi('Daftar Akun', 'Create Account')}
              </button>
              <button type="button" onClick={onGoLogin} className="btn btn-secondary rounded-full px-7 min-h-[44px]">
                {bi('Masuk ke Akun', 'Sign In')}
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer
        className="pt-10 pb-0 px-5 sm:px-8 border-t border-[var(--border-hairline)] overflow-hidden"
        style={{
          background: isDark
            ? 'linear-gradient(180deg, #0A0D10 0%, #101614 100%)'
            : 'linear-gradient(180deg, #FFFFFF 0%, #EEF6F1 100%)',
        }}
      >
        <div className="max-w-[1140px] mx-auto flex flex-col items-center gap-6">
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
            <span>© 2026 KasKu · Hono + Turso SQLite · Argon2id</span>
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
              fill={isDark ? 'rgba(255,255,255,0.05)' : 'rgba(14,15,18,0.05)'}
              fontFamily="'Plus Jakarta Sans', sans-serif"
              fontWeight="800"
              fontSize="190"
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
