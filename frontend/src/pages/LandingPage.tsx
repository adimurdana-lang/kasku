import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowUpRight,
  BarChart3,
  Check,
  Clock,
  Layers,
  Loader2,
  Lock,
  Menu,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  Ticket,
  Wallet,
  X,
} from 'lucide-react'
import { api } from '../lib/api'
import { usePreferences } from '../lib/preferences'
import { KasKuLogo } from '../components/KasKuLogo'
import { CashflowChart } from '../components/CashflowChart'
import { AnimatedMoney } from '../components/ui/AnimatedMoney'
import { HeroVault3D } from '../components/landing/HeroVault3D'
import type { AuthPolicy, User } from '../types'

interface Props {
  onAuth?: (user: User) => void
  onGoLogin: () => void
  onGoRegister: (prefillEmail?: string, prefillInvite?: string) => void
  onGoAdmin?: () => void
}

const ROTATING_PHRASES_ID = ['kendali penuh.', 'tanpa boros.', 'bebas panik.']
const ROTATING_PHRASES_EN = ['clearer choices.', 'less impulse.', 'zero guesswork.']

const INCOME_PRESETS = [
  { value: 1_500_000, label: '1,5jt', enLabel: '1.5M' },
  { value: 3_000_000, label: '3jt', enLabel: '3M' },
  { value: 4_500_000, label: '4,5jt', enLabel: '4.5M' },
  { value: 6_000_000, label: '6jt', enLabel: '6M' },
]

const CHECK_PRESETS = [
  { value: 80_000, label: 'Rp 80rb', enLabel: 'Rp 80k', nameId: 'Kopi & makan luar', nameEn: 'Coffee & dinner' },
  { value: 250_000, label: 'Rp 250rb', enLabel: 'Rp 250k', nameId: 'Mouse wireless', nameEn: 'Wireless mouse' },
  { value: 450_000, label: 'Rp 450rb', enLabel: 'Rp 450k', nameId: 'Keyboard mechanical', nameEn: 'Mechanical keyboard' },
]

const INITIAL_BILLS = [
  { id: 'kos', nameId: 'Kos & Listrik', nameEn: 'Rent & Power', amount: 'Rp 950rb', amountValue: 950_000, active: true },
  { id: 'wifi', nameId: 'WiFi & Kuota', nameEn: 'Internet & Data', amount: 'Rp 165rb', amountValue: 165_000, active: true },
  { id: 'ai', nameId: 'Cloud & Alat Kerja', nameEn: 'Cloud & Work Tools', amount: 'Rp 149rb', amountValue: 149_000, active: true },
  { id: 'music', nameId: 'Streaming Trial', nameEn: 'Streaming Trial', amount: 'Rp 55rb', amountValue: 55_000, active: false },
]

const PREVIEW_WALLETS = [
  {
    id: 'bank',
    nameId: 'Bank Utama',
    nameEn: 'Main Bank',
    kindId: 'Bank · 3,5% p.a.',
    kindEn: 'Bank · 3.5% p.a.',
    balance: 'Rp 4.250.000',
    bg: 'linear-gradient(145deg, #0D232A 0%, #091317 100%)',
    border: 'rgba(48, 208, 134, 0.36)',
  },
  {
    id: 'savings',
    nameId: 'Tabungan Darurat',
    nameEn: 'Emergency Fund',
    kindId: 'Tabungan · 4,0% p.a.',
    kindEn: 'Savings · 4.0% p.a.',
    balance: 'Rp 2.800.000',
    bg: 'linear-gradient(145deg, #0E4E56 0%, #092E33 100%)',
    border: 'rgba(139, 232, 211, 0.35)',
  },
  {
    id: 'ewallet',
    nameId: 'E-Wallet Jajan',
    nameEn: 'Spend E-Wallet',
    kindId: 'Dompet Digital',
    kindEn: 'Digital Wallet',
    balance: 'Rp 650.000',
    bg: 'linear-gradient(145deg, #163044 0%, #0C1A26 100%)',
    border: 'rgba(96, 165, 250, 0.32)',
  },
  {
    id: 'cash',
    nameId: 'Tunai',
    nameEn: 'Cash',
    kindId: 'Kas Harian',
    kindEn: 'Daily Cash',
    balance: 'Rp 420.000',
    bg: 'linear-gradient(145deg, #173B2E 0%, #0C1F18 100%)',
    border: 'rgba(48, 208, 134, 0.32)',
  },
]

// Realistic sample monthly series matching the exact CashflowChart data shape
const SAMPLE_DAILY_SERIES = [
  { day: 1, date: '2026-12-01', income_minor: 3_500_000, expense_minor: 0 },
  { day: 2, date: '2026-12-02', income_minor: 0, expense_minor: 950_000 },
  { day: 4, date: '2026-12-04', income_minor: 0, expense_minor: 45_000 },
  { day: 6, date: '2026-12-06', income_minor: 0, expense_minor: 68_000 },
  { day: 8, date: '2026-12-08', income_minor: 0, expense_minor: 165_000 },
  { day: 10, date: '2026-12-10', income_minor: 0, expense_minor: 54_000 },
  { day: 12, date: '2026-12-12', income_minor: 0, expense_minor: 149_000 },
  { day: 14, date: '2026-12-14', income_minor: 650_000, expense_minor: 82_000 },
  { day: 16, date: '2026-12-16', income_minor: 0, expense_minor: 125_000 },
  { day: 18, date: '2026-12-18', income_minor: 0, expense_minor: 62_000 },
  { day: 20, date: '2026-12-20', income_minor: 0, expense_minor: 75_000 },
  { day: 22, date: '2026-12-22', income_minor: 18_000, expense_minor: 48_000 },
]

function formatIdr(n: number): string {
  return `Rp ${Math.round(n).toLocaleString('id-ID')}`
}

function formatCompact(n: number, lang: 'id' | 'en'): string {
  if (n >= 1_000_000) {
    const val = (n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 2).replace(/\.?0+$/, '')
    return lang === 'en' ? `Rp ${val}M` : `Rp ${val.replace('.', ',')}jt`
  }
  return `Rp ${Math.round(n / 1_000)}${lang === 'en' ? 'k' : 'rb'}`
}

export function LandingPage({ onAuth, onGoLogin, onGoRegister, onGoAdmin }: Props) {
  const { lang, setLang, isDark, bi } = usePreferences()
  const [policy, setPolicy] = useState<AuthPolicy | null>(null)
  const [heroEmail, setHeroEmail] = useState('')
  const [inviteInput, setInviteInput] = useState('')
  const [ctaError, setCtaError] = useState('')
  const [ctaErrorSeq, setCtaErrorSeq] = useState(0)
  const [ctaInvalidField, setCtaInvalidField] = useState<'email' | 'invite' | null>(null)
  const [orbitPaused, setOrbitPaused] = useState(false)
  const [demoBusy, setDemoBusy] = useState(false)
  const [demoError, setDemoError] = useState('')
  const [income, setIncome] = useState(3_000_000)
  const [checkIdx, setCheckIdx] = useState(2)
  const [bills, setBills] = useState(INITIAL_BILLS)
  const [activeWalletIdx, setActiveWalletIdx] = useState(0)
  const [phraseIdx, setPhraseIdx] = useState(0)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [headerSolid, setHeaderSolid] = useState(false)
  const [headerHidden, setHeaderHidden] = useState(false)
  const lastScrollRef = useRef(0)
  const headerHoveredRef = useRef(false)
  const programmaticScrollUntilRef = useRef(0)

  const phrases = lang === 'en' ? ROTATING_PHRASES_EN : ROTATING_PHRASES_ID

  // Rotate second line of hero headline smoothly (respects reduced motion)
  useEffect(() => {
    const reduced = (() => {
      try {
        return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
      } catch {
        return false
      }
    })()
    if (reduced) return
    const id = window.setInterval(() => {
      setPhraseIdx((i) => (i + 1) % phrases.length)
    }, 3400)
    return () => window.clearInterval(id)
  }, [phrases.length])

  // Live registration policy check (open / invite_only / closed)
  useEffect(() => {
    let active = true
    api<AuthPolicy>('/api/auth/policy')
      .then((res) => {
        if (active) setPolicy(res)
      })
      .catch(() => {
        if (active) setPolicy({ registration_mode: 'open', password_min_length: 10, require_classes: 3 })
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY || 0
      const last = lastScrollRef.current
      setHeaderSolid(y > 48)
      if (
        mobileMenuOpen ||
        y <= 140 ||
        headerHoveredRef.current ||
        Date.now() < programmaticScrollUntilRef.current
      ) {
        setHeaderHidden(false)
      } else if (y > last + 6) {
        setHeaderHidden(true)
      } else if (y < last - 5) {
        setHeaderHidden(false)
      }
      lastScrollRef.current = y
    }
    const onMouseMove = (e: MouseEvent) => {
      if (e.clientY <= 48 && Date.now() >= programmaticScrollUntilRef.current) {
        setHeaderHidden(false)
      }
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('mousemove', onMouseMove, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('mousemove', onMouseMove)
    }
  }, [mobileMenuOpen])

  useEffect(() => {
    const nodes = document.querySelectorAll<HTMLElement>('.kasku-lp-reveal')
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
      { threshold: 0.1, rootMargin: '0px 0px -30px 0px' },
    )
    nodes.forEach((n) => io.observe(n))
    return () => io.disconnect()
  }, [])

  const scrollToSection = useCallback((e: React.MouseEvent, id: string) => {
    e.preventDefault()
    setMobileMenuOpen(false)
    programmaticScrollUntilRef.current = Date.now() + 800
    setHeaderHidden(false)
    if (id === 'top') {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    const el = document.getElementById(id)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])

  const isClosed = policy?.registration_mode === 'closed'
  const needsInvite = policy?.registration_mode === 'invite_only'

  const handleSignup = (e: FormEvent) => {
    e.preventDefault()
    setCtaError('')
    setCtaInvalidField(null)
    if (isClosed) {
      setCtaErrorSeq((n) => n + 1)
      setCtaError(
        bi(
          'Maaf, web ini saat ini tidak menerima pendaftaran atau undangan baru.',
          'Sorry, this server is not accepting new sign-ups or invitations right now.',
        ),
      )
      return
    }
    const emailVal = heroEmail.trim()
    if (emailVal.length > 0 && (!emailVal.includes('@') || !emailVal.includes('.'))) {
      setCtaInvalidField('email')
      setCtaErrorSeq((n) => n + 1)
      setCtaError(
        bi(
          'Format email belum valid (contoh: nama@gmail.com).',
          'Please enter a valid email address.',
        ),
      )
      document.getElementById('cta-email')?.focus()
      return
    }
    if (needsInvite && !inviteInput.trim()) {
      setCtaInvalidField('invite')
      setCtaErrorSeq((n) => n + 1)
      setCtaError(
        bi(
          'Masukkan kode undangan dulu untuk melanjutkan pendaftaran.',
          'Please enter your invite code before continuing.',
        ),
      )
      document.getElementById('cta-invite')?.focus()
      return
    }
    onGoRegister(emailVal, inviteInput.trim().toUpperCase())
  }

  const handlePrimaryRegisterClick = () => {
    if (isClosed) {
      const el = document.getElementById('daftar')
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }
    onGoRegister(heroEmail.trim(), inviteInput.trim().toUpperCase())
  }

  const toggleBill = (id: string) => {
    setBills((prev) => prev.map((b) => (b.id === id ? { ...b, active: !b.active } : b)))
  }

  const cycleWallet = () => {
    setActiveWalletIdx((prev) => (prev + 1) % PREVIEW_WALLETS.length)
  }

  const handleTryDemo = async () => {
    if (demoBusy) return
    setDemoError('')
    setDemoBusy(true)
    try {
      const res = await api<{ user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: 'demo@kasku.local', password: 'kasku123' }),
      })
      if (onAuth) {
        onAuth(res.user)
      } else {
        onGoLogin()
      }
    } catch (err: any) {
      setDemoError(
        err?.message ||
          bi('Gagal menyiapkan akun demo. Coba lagi sebentar.', 'Failed to launch demo sandbox. Please try again.'),
      )
    } finally {
      setDemoBusy(false)
    }
  }

  const incomeIdx = Math.max(0, INCOME_PRESETS.findIndex((p) => p.value === income))

  const alloc = {
    needs: Math.round(income * 0.5),
    education: Math.round(income * 0.15),
    hedon: Math.round(income * 0.15),
    savings: Math.round(income * 0.2),
  }

  const checkItem = CHECK_PRESETS[checkIdx]
  const funRemaining = 320_000
  const coolingCap = 150_000
  const afterBuy = funRemaining - checkItem.value
  const usedPct = Math.min(100, Math.round((checkItem.value / funRemaining) * 100))
  const verdict: 'safe' | 'pause' | 'over' =
    checkItem.value > funRemaining ? 'over' : checkItem.value >= coolingCap ? 'pause' : 'safe'
  const activeBillsCount = bills.filter((b) => b.active).length
  const activeBillsTotal = bills.reduce((sum, b) => sum + (b.active ? b.amountValue : 0), 0)

  const navLinks = [
    { id: 'pos', label: bi('Cara Kerja', 'How It Works') },
    { id: 'layanan', label: bi('Fitur', 'Features') },
    { id: 'keamanan', label: bi('Keamanan', 'Security') },
  ]

  return (
    <div id="top" className="min-h-dvh flex flex-col overflow-x-clip bg-[var(--bg-canvas)]">
      {/* =================================================================
          NAVBAR — Clean Centered Frosted Pill + Auto-hide on scroll
         ================================================================= */}
      <header
        onMouseEnter={() => {
          headerHoveredRef.current = true
          setHeaderHidden(false)
        }}
        onMouseLeave={() => {
          headerHoveredRef.current = false
        }}
        onFocusCapture={() => setHeaderHidden(false)}
        className={`fixed inset-x-0 top-0 z-40 transition-[transform,opacity,background-color,border-color] duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          headerHidden && !mobileMenuOpen
            ? 'opacity-0 -translate-y-3 pointer-events-none'
            : 'opacity-100 translate-y-0'
        } ${
          headerSolid
            ? 'bg-[#070D10]/92 backdrop-blur-md border-b border-white/10'
            : 'bg-transparent border-b border-transparent'
        }`}
      >
        <div className="max-w-[1220px] mx-auto px-5 sm:px-8 h-[74px] flex items-center justify-between gap-4">
          <a
            href="#top"
            onClick={(e) => scrollToSection(e, 'top')}
            className="flex items-center gap-2.5 no-underline text-white shrink-0"
          >
            <KasKuLogo size={30} />
            <span className="font-bold text-[17.5px] tracking-[-0.03em]">KasKu</span>
          </a>

          <nav
            aria-label={bi('Navigasi utama', 'Primary navigation')}
            className="hidden lg:flex items-center gap-1 px-2 py-1.5 rounded-full bg-white/[0.06] border border-white/12 backdrop-blur-md"
          >
            {navLinks.map((l) => (
              <a
                key={l.id}
                href={`#${l.id}`}
                onClick={(e) => scrollToSection(e, l.id)}
                className="px-4 py-1.5 rounded-full text-[13px] font-medium text-white/80 hover:text-white hover:bg-white/10 no-underline transition-colors"
              >
                {l.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={(e) => setLang(lang === 'id' ? 'en' : 'id', e)}
              aria-label={bi('Ganti bahasa', 'Switch language')}
              className="hidden sm:inline-flex items-center justify-center min-h-[36px] px-3 rounded-full bg-white/[0.07] hover:bg-white/14 border border-white/12 text-white text-xs font-bold cursor-pointer transition-colors"
            >
              {lang.toUpperCase()}
            </button>
            <button
              type="button"
              onClick={onGoLogin}
              className="hidden sm:inline-flex items-center justify-center min-h-[36px] px-4 rounded-full bg-white/[0.07] hover:bg-white/14 border border-white/14 text-[13px] font-semibold text-white/90 hover:text-white cursor-pointer transition-colors"
            >
              {bi('Masuk', 'Sign In')}
            </button>
            {!isClosed && (
              <button
                type="button"
                onClick={handlePrimaryRegisterClick}
                className="hidden sm:inline-flex items-center justify-center min-h-[38px] px-5 rounded-full bg-[#30D086] hover:bg-[#3CE094] text-[#061310] border-0 text-[13px] font-bold cursor-pointer transition-colors"
              >
                {bi('Buat Akun', 'Create Account')}
              </button>
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? bi('Tutup menu', 'Close menu') : bi('Buka menu', 'Open menu')}
              className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-full bg-white/10 border border-white/15 text-white cursor-pointer"
            >
              {mobileMenuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="kasku-drawer-enter lg:hidden bg-[#0A1317]/95 backdrop-blur-md border-t border-white/12 px-5 py-4 flex flex-col gap-3">
            <nav aria-label={bi('Menu mobile', 'Mobile menu')} className="flex flex-col gap-1">
              {navLinks.map((l) => (
                <a
                  key={l.id}
                  href={`#${l.id}`}
                  onClick={(e) => scrollToSection(e, l.id)}
                  className="px-3 py-2.5 rounded-[10px] text-sm font-medium text-white/85 hover:bg-white/10 no-underline"
                >
                  {l.label}
                </a>
              ))}
            </nav>
            <div className="flex items-center gap-2 pt-2 border-t border-white/12">
              <button
                type="button"
                onClick={(e) => setLang(lang === 'id' ? 'en' : 'id', e)}
                className="min-h-[42px] px-3.5 rounded-full bg-white/10 border border-white/15 text-white text-xs font-bold cursor-pointer"
              >
                {lang.toUpperCase()}
              </button>
              <button
                type="button"
                onClick={onGoLogin}
                className="flex-1 min-h-[42px] rounded-full bg-white/10 border border-white/15 text-white text-[13px] font-semibold cursor-pointer"
              >
                {bi('Masuk', 'Sign In')}
              </button>
              {!isClosed && (
                <button
                  type="button"
                  onClick={handlePrimaryRegisterClick}
                  className="flex-1 min-h-[42px] rounded-full bg-[#30D086] text-[#061310] border-0 text-[13px] font-bold cursor-pointer"
                >
                  {bi('Buat Akun', 'Create Account')}
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* =================================================================
          SECTION 1: Full-Viewport Hero (NO grid lines, NO breathing pulse)
         ================================================================= */}
      <section className="relative min-h-[100dvh] w-full flex flex-col justify-between overflow-hidden bg-[#070D10] text-white pt-[90px]">
        {/* Calm static diagonal blue-teal to emerald studio radiance */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 46% 52% at 74% 48%, rgba(14, 116, 144, 0.3) 0%, rgba(20, 184, 166, 0.14) 42%, transparent 74%), radial-gradient(ellipse 36% 34% at 68% 72%, rgba(48, 208, 134, 0.18) 0%, transparent 66%), radial-gradient(ellipse 40% 36% at 14% 18%, rgba(15, 61, 76, 0.32) 0%, transparent 64%)',
          }}
        />

        {/* Hero 2-Column Stage */}
        <div className="relative z-10 max-w-[1220px] w-full mx-auto px-5 sm:px-8 flex-1 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-8 items-center py-6 lg:py-10">
          {/* Left Copy Column (widened so H1 stays on exactly 2 crisp lines) */}
          <div className="lg:col-span-6 flex flex-col items-start gap-6">
            {(needsInvite || isClosed) && (
              <div className="inline-flex items-center gap-2 rounded-full bg-white/[0.07] border border-white/15 px-3.5 py-1.5 text-[11.5px] font-medium text-[#D6EAE8]">
                {isClosed ? (
                  <Lock size={12} className="text-[#FDA4AF] shrink-0" aria-hidden="true" />
                ) : (
                  <Ticket size={12} className="text-[#FCD34D] shrink-0" aria-hidden="true" />
                )}
                <span>
                  {isClosed
                    ? bi('Server Privat · Pendaftaran sedang ditutup', 'Private Server · Registration closed')
                    : bi('Server Privat · Daftar pakai kode undangan', 'Private Server · Invite-only access')}
                </span>
              </div>
            )}
            <h1 className="text-[38px] sm:text-[48px] lg:text-[54px] font-semibold leading-[1.06] tracking-[-0.035em] text-white m-0">
              <span className="block">{bi('Keuangan tenang,', 'Effortless cash,')}</span>
              <span className="block overflow-hidden min-h-[1.12em] text-[#8BE8D3]">
                <span key={`${lang}-${phraseIdx}`} className="kasku-kinetic-enter">
                  {phrases[phraseIdx]}
                </span>
              </span>
            </h1>

            <p className="text-[15.5px] sm:text-[16.5px] text-[#B4C6CB] leading-[1.65] max-w-[460px] m-0">
              {bi(
                'Rencanakan porsi pemasukan ke pos anggaran begitu masuk, jaga cicilan PayLater tetap aman, dan cek kelayakan belanja lewat Asisten AI sebelum checkout.',
                'Plan income splits into budget envelopes as soon as it lands, keep PayLater safe, and check purchases with the AI Assistant before checkout.',
              )}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={isClosed ? onGoLogin : handlePrimaryRegisterClick}
                className="group inline-flex items-center justify-center gap-2 min-h-[46px] px-6 rounded-full bg-[#30D086] hover:bg-[#3CE094] text-[#061310] border-0 text-[14px] font-bold cursor-pointer shadow-[0_8px_24px_rgba(48,208,134,0.28)] transition-colors"
              >
                <span>{isClosed ? bi('Masuk ke Akun', 'Sign In') : bi('Buat Akun', 'Create Account')}</span>
                <ArrowUpRight
                  size={17}
                  strokeWidth={2.2}
                  aria-hidden="true"
                  className="transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                />
              </button>

              {onAuth && (
                <button
                  type="button"
                  onClick={handleTryDemo}
                  disabled={demoBusy}
                  className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-full bg-white/[0.1] hover:bg-white/16 border border-[#8BE8D3]/35 text-white text-[13.5px] font-semibold cursor-pointer transition-colors disabled:opacity-70"
                >
                  {demoBusy ? (
                    <>
                      <Loader2 size={15} className="animate-spin text-[#8BE8D3]" aria-hidden="true" />
                      <span>{bi('Menyiapkan demo...', 'Starting demo...')}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={14} className="text-[#8BE8D3]" aria-hidden="true" />
                      <span>{bi('Coba Demo', 'Try Demo')}</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={(e) => scrollToSection(e, 'layanan')}
                className="inline-flex items-center justify-center min-h-[46px] px-4 rounded-full bg-transparent hover:bg-white/[0.06] border border-white/14 text-white/85 text-[13.5px] font-medium cursor-pointer transition-colors"
              >
                {bi('Lihat Fitur', 'Explore Features')}
              </button>
            </div>
            {demoError && (
              <div role="alert" className="text-[12px] font-medium text-[#FECDD3] bg-[#F06D78]/15 border border-[#F06D78]/30 rounded-[10px] px-3 py-2 max-w-[460px]">
                {demoError}
              </div>
            )}
          </div>

          {/* Right Iconic 3D Fanned 4-Card Vault + 3-Tier Obsidian Pedestal */}
          <div className="lg:col-span-6">
            <HeroVault3D lang={lang} bi={bi} />
          </div>
        </div>

        {/* Seamless End-user Benefit Strip (uniform plain labels, crisp light text, opaque multi-stop dissolve) */}
        <div
          className="relative z-10 w-full"
          style={{
            background: isDark
              ? 'linear-gradient(180deg, rgba(7,13,16,0) 0%, #070D10 42%, #07110D 100%)'
              : 'linear-gradient(180deg, rgba(7,13,16,0) 0%, #070D10 42%)',
          }}
        >
          <div className="max-w-[1220px] mx-auto px-5 sm:px-8 py-5 flex flex-wrap items-center justify-center sm:justify-between gap-x-8 gap-y-2 text-[12.5px] font-medium text-[#DCF0EC]">
            <span>{bi('Simulasi Pos Anggaran', 'Budget Envelope Split')}</span>
            <span>{bi('Rem Cicilan PayLater', 'PayLater Guardrail')}</span>
            <span>{bi('Jeda Belanja Impulsif', 'Impulse Pause Timer')}</span>
            <span>{bi('Asisten AI Keuangan', 'AI Finance Assistant')}</span>
            <span>{bi('Tanpa Login Bank', 'No Bank Login Needed')}</span>
          </div>
          {!isDark && (
            <div
              aria-hidden="true"
              className="w-full h-24 sm:h-28 pointer-events-none"
              style={{
                background:
                  'linear-gradient(180deg, #070D10 0%, #0C1D20 18%, #18393D 38%, #38696C 58%, #75A8A7 76%, #B4D8D5 90%, #E0F0EE 100%)',
              }}
            />
          )}
        </div>
      </section>

      <main className="flex-1 kasku-lp-main">
        {/* =================================================================
            SECTION 2: Balanced Real-World Workflow (3 clean equal columns)
           ================================================================= */}
        <section id="pos" className="kasku-lp-band kasku-lp-band-a kasku-lp-reveal py-20 sm:py-24 px-5 sm:px-8">
          <div className="max-w-[1180px] mx-auto flex flex-col gap-12">
            <div className="max-w-[620px] flex flex-col gap-3">
              <h2 className="text-[32px] sm:text-[42px] font-semibold tracking-[-0.035em] leading-[1.08] text-[var(--ink-primary)] m-0">
                {bi('Cara kerja yang beneran kepakai tiap hari', 'A routine you actually keep')}
              </h2>
              <p className="text-[15.5px] text-[var(--ink-secondary)] leading-[1.6] m-0">
                {bi(
                  'Tidak perlu mencatat setiap permen atau parkir. Cukup tiga momen keputusan yang paling menentukan sisa saldo.',
                  'Skip logging every coin. Focus on the three moments that decide whether money stays intact.',
                )}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {[
                {
                  num: '01',
                  title: bi('Saat uang masuk', 'When cash lands'),
                  desc: bi(
                    'Langsung pisah ke amplop wajib, belajar, jajan, dan tabungan. Uang kos dan tagihan tidak tercampur uang nongkrong.',
                    'Split right away into needs, growth, fun, and savings envelopes so bill money never mixes with snacks.',
                  ),
                  tag: bi('Sekali sebulan', 'Once a month'),
                  accent: '#0E7490',
                },
                {
                  num: '02',
                  title: bi('Sebelum gesek atau checkout', 'Before you check out'),
                  desc: bi(
                    'Cek sisa jatah harian dan rasio PayLater maksimal 10%. Barang non-wajib di atas batas otomatis diparkir 48 jam.',
                    'Check your daily cap and keep PayLater under 10%. Wants above your threshold pause for 48 hours first.',
                  ),
                  tag: bi('Cegah impulsif', 'Stop impulse buys'),
                  accent: '#15804D',
                },
                {
                  num: '03',
                  title: bi('Evaluasi 2 menit tiap minggu', '2-minute weekly check'),
                  desc: bi(
                    'Lihat kebocoran kecil QRIS dan langganan yang diam-diam naik harga. Tutup bulan dengan saldo tetap sehat.',
                    'Catch silent small leaks and surprise subscription hikes early, closing each month in the green.',
                  ),
                  tag: bi('Tanpa ribet', 'Low effort'),
                  accent: '#3B82F6',
                },
              ].map((step) => (
                <article
                  key={step.num}
                  className="kasku-lp-card relative overflow-hidden rounded-[22px] p-7 flex flex-col justify-between gap-8 transition-transform duration-200 hover:-translate-y-1"
                >
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-[3px]"
                    style={{ background: step.accent }}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="inline-flex items-center gap-1.5 text-[12px] font-mono-num font-bold px-2.5 py-1 rounded-full border"
                      style={{
                        color: step.accent,
                        borderColor: `color-mix(in srgb, ${step.accent} 28%, transparent)`,
                        background: `color-mix(in srgb, ${step.accent} 10%, transparent)`,
                      }}
                    >
                      <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: step.accent }} aria-hidden="true" />
                      {step.num}
                    </span>
                    <span className="text-[11.5px] font-semibold text-[var(--ink-muted)]">
                      {step.tag}
                    </span>
                  </div>
                  <div className="flex flex-col gap-2">
                    <h3 className="text-[20px] font-bold tracking-[-0.02em] text-[var(--ink-primary)] m-0">
                      {step.title}
                    </h3>
                    <p className="text-[14px] text-[var(--ink-secondary)] leading-[1.62] m-0">
                      {step.desc}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* =================================================================
            SECTION 3: Split & Cashflow (Full-Width Stacked, ZERO empty voids)
           ================================================================= */}
        <section id="layanan" className="kasku-lp-band kasku-lp-band-b kasku-lp-reveal py-20 sm:py-24 px-5 sm:px-8">
          <div className="max-w-[1180px] mx-auto flex flex-col gap-8">
            <div className="max-w-[660px] flex flex-col gap-2.5">
              <h2 className="text-[32px] sm:text-[40px] font-semibold tracking-[-0.035em] leading-[1.08] text-[var(--ink-primary)] m-0">
                {bi('Atur alokasi dan pantau arus kas secara utuh', 'Split income and track cashflow clearly')}
              </h2>
              <p className="text-[15px] text-[var(--ink-secondary)] leading-[1.6] m-0">
                {bi(
                  'Lihat langsung proporsi amplop bulanan dan grafik asli aplikasi yang interaktif tanpa ruang kosong.',
                  'Preview monthly envelope proportions alongside the live interactive app chart with zero dead space.',
                )}
              </p>
            </div>

            {/* Card A: Full-width Pembagian Uang Bulanan */}
            <div className="kasku-lp-card-tinted rounded-[24px] p-6 sm:p-8 flex flex-col gap-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0">
                  <span className="kasku-lp-subtile w-11 h-11 rounded-full flex items-center justify-center text-[#0E7490] shrink-0">
                    <Layers size={19} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-[18px] sm:text-[20px] font-bold tracking-[-0.02em] text-[var(--ink-primary)] m-0">
                      {bi('Pembagian Uang Bulanan', 'Monthly Budget Split')}
                    </h3>
                    <p className="text-[13.5px] text-[var(--ink-secondary)] m-0 mt-0.5">
                      {bi('Pilih nominal pemasukan bulanan untuk melihat estimasi porsi tiap pos anggaran.', 'Pick monthly income to preview estimated allocations per budget envelope.')}
                    </p>
                  </div>
                </div>
                <div
                  role="group"
                  aria-label={bi('Pilih contoh pemasukan', 'Choose sample income')}
                  className="seg-group relative rounded-full grid grid-cols-4 p-[3px] min-w-[236px]"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-[3px] left-[3px] w-[calc((100%-6px)/4)] rounded-full bg-[var(--seg-active-bg)] shadow-[0_2px_6px_rgba(17,18,22,0.16)] transition-transform duration-220 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    style={{ transform: `translate3d(${incomeIdx * 100}%, 0, 0)` }}
                  />
                  {INCOME_PRESETS.map((p) => (
                    <button
                      key={p.value}
                      type="button"
                      aria-pressed={income === p.value}
                      onClick={() => setIncome(p.value)}
                      className={`seg-btn relative z-10 rounded-full !bg-transparent !shadow-none px-2 font-mono-num whitespace-nowrap ${
                        income === p.value ? '!text-[var(--seg-active-text)]' : ''
                      }`}
                    >
                      {lang === 'en' ? p.enLabel : p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Segmented Proportion Bar */}
              <div className="flex flex-col gap-2">
                <div
                  role="img"
                  aria-label={bi('Proporsi alokasi 50% wajib, 15% belajar, 15% hedon, 20% tabung', 'Allocation split 50% needs, 15% growth, 15% fun, 20% savings')}
                  className="h-2.5 w-full rounded-full overflow-hidden flex gap-1"
                >
                  <span className="h-full rounded-l-full" style={{ width: '50%', background: '#0E7490' }} />
                  <span className="h-full" style={{ width: '15%', background: '#3B82F6' }} />
                  <span className="h-full" style={{ width: '15%', background: '#E8960C' }} />
                  <span className="h-full rounded-r-full" style={{ width: '20%', background: '#30D086' }} />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {[
                  {
                    label: bi('Wajib', 'Needs'),
                    pct: '50%',
                    val: alloc.needs,
                    dot: '#0E7490',
                    desc: bi('Kos, makan harian, bensin', 'Rent, meals, commute'),
                  },
                  {
                    label: bi('Belajar', 'Growth'),
                    pct: '15%',
                    val: alloc.education,
                    dot: '#3B82F6',
                    desc: bi('Buku, kursus, alat kerja', 'Books, courses, work tools'),
                  },
                  {
                    label: bi('Hedon', 'Fun'),
                    pct: '15%',
                    val: alloc.hedon,
                    dot: '#E8960C',
                    desc: bi('Kopi, nongkrong, hobi', 'Coffee, hangouts, hobbies'),
                  },
                  {
                    label: bi('Tabung', 'Savings'),
                    pct: '20%',
                    val: alloc.savings,
                    dot: '#30D086',
                    desc: bi('Dana darurat & target', 'Emergency fund & goals'),
                  },
                ].map((tile) => (
                  <div
                    key={tile.label}
                    className="kasku-lp-subtile rounded-[16px] p-4 sm:p-5 flex flex-col gap-2 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2 text-[12px] font-semibold">
                      <span className="inline-flex items-center gap-1.5 text-[var(--ink-secondary)]">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: tile.dot }} aria-hidden="true" />
                        {tile.label}
                      </span>
                      <span className="font-mono-num text-[var(--ink-muted)]">{tile.pct}</span>
                    </div>
                    <div className="text-[20px] sm:text-[22px] font-bold font-mono-num tracking-[-0.02em] text-[var(--ink-primary)]">
                      <AnimatedMoney value={tile.val} format={formatIdr} />
                    </div>
                    <div className="text-[12px] text-[var(--ink-muted)]">
                      {tile.desc}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Card B: Full-width REAL CashflowChart */}
            <div className="kasku-lp-card-tinted rounded-[24px] p-5 sm:p-7 flex flex-col gap-4 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2.5">
                  <span className="kasku-lp-subtile w-9 h-9 rounded-full flex items-center justify-center text-[#15804D] shrink-0">
                    <BarChart3 size={17} aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="text-[17px] font-bold tracking-[-0.02em] text-[var(--ink-primary)] m-0">
                      {bi('Analitik Arus Kas Interaktif', 'Interactive Cashflow Analytics')}
                    </h3>
                    <p className="text-[12.5px] text-[var(--ink-secondary)] m-0">
                      {bi('Klik label Pemasukan/Pengeluaran atau arahkan ke tanggal tertentu untuk melihat selisihnya langsung.', 'Toggle Income/Expenses or click any date to pin exact daily inflows, outflows, and net.')}
                    </p>
                  </div>
                </div>
              </div>

              <div className="min-w-0">
                <CashflowChart series={SAMPLE_DAILY_SERIES} month="2026-12" currency="IDR" />
              </div>
            </div>
          </div>
        </section>

        {/* =================================================================
            SECTION 4: AI Check & Multi-Dompet (Balanced 6/6, Matched Height)
           ================================================================= */}
        <section id="kontrol" className="kasku-lp-band kasku-lp-band-c kasku-lp-reveal py-20 sm:py-24 px-5 sm:px-8">
          <div className="max-w-[1180px] mx-auto flex flex-col gap-8">
            <div className="max-w-[660px] flex flex-col gap-2.5">
              <h2 className="text-[32px] sm:text-[40px] font-semibold tracking-[-0.035em] leading-[1.08] text-[var(--ink-primary)] m-0">
                {bi('Cek sebelum beli, jaga dompet dan tagihan', 'Check before buying, stay ahead of bills')}
              </h2>
              <p className="text-[15px] text-[var(--ink-secondary)] leading-[1.6] m-0">
                {bi(
                  'Uji kelayakan barang bareng Asisten AI sekaligus atur dompet aktif dan tagihan rutin dari satu tampilan seimbang.',
                  'Stress-test purchases with the AI Assistant right next to interactive wallet cards and recurring bill controls.',
                )}
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Left (6 cols): Cek Beli Dibantu Asisten AI */}
              <div className="lg:col-span-6 kasku-lp-card rounded-[24px] p-6 sm:p-7 flex flex-col gap-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-10 h-10 rounded-full flex items-center justify-center border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[#0E7490] shrink-0">
                      <Sparkles size={18} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[17px] font-bold tracking-[-0.02em] text-[var(--ink-primary)] m-0 truncate">
                        {bi('Cek Beli Dibantu Asisten AI', 'AI-Assisted Pre-Spend Check')}
                      </h3>
                      <p className="text-[12.5px] text-[var(--ink-muted)] m-0 truncate">
                        {bi('Uji sebelum tekan checkout', 'Test before hitting checkout')}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--ink-secondary)] shrink-0">
                    {bi('Asisten AI', 'AI Assistant')}
                  </span>
                </div>

                <div
                  role="group"
                  aria-label={bi('Pilih harga simulasi', 'Select sample price')}
                  className="seg-group relative rounded-full grid grid-cols-3 p-[3px] w-full"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-[3px] left-[3px] w-[calc((100%-6px)/3)] rounded-full bg-[var(--seg-active-bg)] shadow-[0_2px_6px_rgba(17,18,22,0.16)] transition-transform duration-220 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    style={{ transform: `translate3d(${checkIdx * 100}%, 0, 0)` }}
                  />
                  {CHECK_PRESETS.map((p, idx) => (
                    <button
                      key={p.value}
                      type="button"
                      aria-pressed={checkIdx === idx}
                      onClick={() => setCheckIdx(idx)}
                      className={`seg-btn relative z-10 rounded-full !bg-transparent !shadow-none font-mono-num whitespace-nowrap ${
                        checkIdx === idx ? '!text-[var(--seg-active-text)]' : ''
                      }`}
                    >
                      {lang === 'en' ? p.enLabel : p.label}
                    </button>
                  ))}
                </div>

                <div key={checkIdx} className="kasku-tab-enter flex flex-col gap-3 flex-1">
                  {/* Compact user prompt bubble */}
                  <div className="self-end max-w-[92%] rounded-[14px] rounded-br-[4px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-3.5 py-2 text-[12.5px] font-medium text-[var(--ink-primary)]">
                    {bi(
                      `Aman gak beli ${checkItem.nameId} ${checkItem.label}?`,
                      `Safe to buy ${checkItem.nameEn} for ${checkItem.enLabel}?`,
                    )}
                  </div>

                  {/* High-contrast verdict console */}
                  <div className="rounded-[18px] bg-[#0B161B] border border-white/10 p-4 sm:p-5 text-white flex flex-col gap-3.5 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[14px] font-semibold truncate">
                        {lang === 'en' ? checkItem.nameEn : checkItem.nameId}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full shrink-0 ${
                          verdict === 'safe'
                            ? 'bg-[#30D086]/20 text-[#6EE7B7]'
                            : verdict === 'pause'
                            ? 'bg-[#F59E0B]/20 text-[#FCD34D]'
                            : 'bg-[#F06D78]/20 text-[#FDA4AF]'
                        }`}
                      >
                        {verdict === 'safe' ? <Check size={11} aria-hidden="true" /> : <Clock size={11} aria-hidden="true" />}
                        {verdict === 'safe'
                          ? bi('Aman', 'Safe')
                          : verdict === 'pause'
                          ? bi('Tahan 48j', 'Pause 48h')
                          : bi('Lewat Pos', 'Over Cap')}
                      </span>
                    </div>

                    <p className="text-[12.5px] text-white/78 leading-relaxed m-0">
                      {verdict === 'safe'
                        ? bi(
                            `Sisa pos Hedon masih ${formatCompact(afterBuy, lang)} dari patokan Rp 320rb. Transaksi aman dilanjutkan sekarang.`,
                            `Fun bucket keeps ${formatCompact(afterBuy, lang)} out of Rp 320k. Safe to proceed right now.`,
                          )
                        : verdict === 'pause'
                        ? bi(
                            'Masih muat di anggaran, namun melewati ambang tunggu Rp 150rb. Sebaiknya parkir 48 jam dulu sebelum bayar.',
                            'Fits budget, yet crosses the Rp 150k cooling threshold. Park for 48 hours before paying.',
                          )
                        : bi(
                            `Kurang ${formatCompact(Math.abs(afterBuy), lang)} dari sisa pos Hedon bulan ini. Tunda ke bulan depan atau alihkan prioritas.`,
                            `Short ${formatCompact(Math.abs(afterBuy), lang)} of your remaining Fun cap. Defer to next month or rebalance.`,
                          )}
                    </p>

                    {/* Live Hedon Headroom Progress Bar */}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-[11px] text-white/65">
                        <span>{bi(`Pakai ${usedPct}% dari sisa pos Hedon (Rp 320rb)`, `Uses ${usedPct}% of remaining Fun cap (Rp 320k)`)}</span>
                        <span className="font-mono-num text-white/85">{lang === 'en' ? checkItem.enLabel : checkItem.label}</span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-[width,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                          style={{
                            width: `${usedPct}%`,
                            background: verdict === 'safe' ? '#30D086' : verdict === 'pause' ? '#F59E0B' : '#F06D78',
                          }}
                        />
                      </div>
                    </div>

                    {/* 3 Compact Metric Mini-Cards */}
                    <div className="grid grid-cols-3 gap-2 pt-0.5 mt-auto">
                      <div className="rounded-[12px] bg-white/[0.06] border border-white/10 px-3 py-2">
                        <div className="text-[10px] text-white/55">{bi('Sisa Hedon', 'Fun Left')}</div>
                        <div
                          className={`text-[12.5px] font-bold font-mono-num mt-0.5 ${
                            afterBuy < 0 ? 'text-[#FDA4AF]' : 'text-white'
                          }`}
                        >
                          {afterBuy >= 0 ? formatCompact(afterBuy, lang) : `-${formatCompact(Math.abs(afterBuy), lang)}`}
                        </div>
                      </div>
                      <div className="rounded-[12px] bg-white/[0.06] border border-white/10 px-3 py-2">
                        <div className="text-[10px] text-white/55">{bi('Batas Tunggu', 'Pause Cap')}</div>
                        <div className="text-[12.5px] font-bold font-mono-num text-white mt-0.5">
                          {lang === 'en' ? 'Rp 150k' : 'Rp 150rb'}
                        </div>
                      </div>
                      <div className="rounded-[12px] bg-white/[0.06] border border-white/10 px-3 py-2">
                        <div className="text-[10px] text-white/55">{bi('Aksi', 'Action')}</div>
                        <div
                          className={`text-[12.5px] font-bold mt-0.5 ${
                            verdict === 'safe'
                              ? 'text-[#6EE7B7]'
                              : verdict === 'pause'
                              ? 'text-[#FCD34D]'
                              : 'text-[#FDA4AF]'
                          }`}
                        >
                          {verdict === 'safe'
                            ? bi('Lanjut', 'Proceed')
                            : verdict === 'pause'
                            ? bi('Tahan 48j', 'Hold 48h')
                            : bi('Tunda', 'Defer')}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <p className="text-[12.5px] text-[var(--ink-secondary)] m-0 mt-auto">
                  {bi('Uji harga barang terhadap sisa pos dan ambang tunggu sebelum menekan tombol beli.', 'Test purchase prices against real bucket headroom before checking out.')}
                </p>
              </div>

              {/* Right (6 cols): Multi-Dompet & Tagihan Rutin */}
              <div className="lg:col-span-6 kasku-lp-card rounded-[24px] p-6 sm:p-7 flex flex-col gap-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-10 h-10 rounded-full flex items-center justify-center border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[#0E7490] shrink-0">
                      <Wallet size={18} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[17px] font-bold tracking-[-0.02em] text-[var(--ink-primary)] m-0 truncate">
                        {bi('Multi-Dompet & Tagihan Rutin', 'Wallets & Recurring Control')}
                      </h3>
                      <p className="text-[12.5px] text-[var(--ink-muted)] m-0 truncate">
                        {bi('Flip kartu & atur langganan aktif', 'Flip cards & toggle active bills')}
                      </p>
                    </div>
                  </div>
                  <div
                    role="group"
                    aria-label={bi('Pilih kartu dompet', 'Select wallet card')}
                    className="seg-group relative rounded-full grid grid-cols-4 p-[3px] min-w-[172px]"
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-[3px] left-[3px] w-[calc((100%-6px)/4)] rounded-full bg-[var(--seg-active-bg)] shadow-[0_2px_6px_rgba(17,18,22,0.16)] transition-transform duration-220 ease-[cubic-bezier(0.22,1,0.36,1)]"
                      style={{ transform: `translate3d(${activeWalletIdx * 100}%, 0, 0)` }}
                    />
                    {PREVIEW_WALLETS.map((w, i) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => setActiveWalletIdx(i)}
                        aria-pressed={activeWalletIdx === i}
                        className={`seg-btn relative z-10 rounded-full !bg-transparent !shadow-none px-2 font-mono-num whitespace-nowrap ${
                          activeWalletIdx === i ? '!text-[var(--seg-active-text)]' : ''
                        }`}
                      >
                        {i + 1}/{PREVIEW_WALLETS.length}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center flex-1">
                  {/* Smooth Interactive Hover-Selectable 4-Card 3D Fan Deck */}
                  <div className="relative h-[222px] flex items-end justify-center pb-2 select-none">
                    {PREVIEW_WALLETS.map((wallet, idx) => {
                      const offset = (idx - activeWalletIdx + PREVIEW_WALLETS.length) % PREVIEW_WALLETS.length
                      const isFront = offset === 0
                      const translateX = offset === 0 ? 0 : offset === 1 ? 14 : offset === 2 ? -14 : 6
                      const translateY = offset * -19
                      const scale = 1 - offset * 0.045
                      const rotate = offset === 0 ? 0 : offset === 1 ? 3 : offset === 2 ? -3 : 1.5
                      const opacity = 1 - offset * 0.09
                      return (
                        <button
                          key={wallet.id}
                          type="button"
                          onClick={() => (isFront ? cycleWallet() : setActiveWalletIdx(idx))}
                          aria-pressed={isFront}
                          aria-label={bi(`Pilih kartu dompet (${idx + 1}/${PREVIEW_WALLETS.length}): ${wallet.nameId}`, `Select wallet card (${idx + 1}/${PREVIEW_WALLETS.length}): ${wallet.nameEn}`)}
                          className="kasku-lp-deck-card absolute w-[92%] max-w-[260px] h-[136px] rounded-[18px] p-4 text-left text-white cursor-pointer flex flex-col justify-between shadow-[0_16px_32px_rgba(7,13,16,0.28)] transition-[transform,opacity,box-shadow,border-color] duration-260 ease-[cubic-bezier(0.22,1,0.36,1)]"
                          style={{
                            background: wallet.bg,
                            border: isFront ? '1.5px solid #30D086' : `1px solid ${wallet.border}`,
                            zIndex: PREVIEW_WALLETS.length - offset,
                            opacity,
                            transform: `translate3d(${translateX}px, ${translateY}px, 0) scale(${scale}) rotate(${rotate}deg)`,
                            pointerEvents: 'auto',
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[12px] font-semibold text-white/95 truncate">
                              {lang === 'en' ? wallet.nameEn : wallet.nameId}
                            </span>
                            <span className="text-[10px] font-mono-num text-[#8BE8D3] shrink-0">
                              {lang === 'en' ? wallet.kindEn : wallet.kindId}
                            </span>
                          </div>
                          <div>
                            <div className="text-[21px] font-bold font-mono-num tracking-[-0.02em] text-white">
                              {wallet.balance}
                            </div>
                            <div className="text-[10.5px] text-white/60 mt-0.5">
                              {isFront ? bi('Ketuk kartu untuk ganti', 'Tap card to cycle') : bi('Ketuk untuk pilih', 'Tap to select')} · {idx + 1}/{PREVIEW_WALLETS.length}
                            </div>
                          </div>
                        </button>
                      )
                    })}
                  </div>

                  {/* Interactive Recurring Toggles */}
                  <div className="flex flex-col gap-2">
                    {bills.map((bill) => (
                      <button
                        key={bill.id}
                        type="button"
                        onClick={() => toggleBill(bill.id)}
                        aria-pressed={bill.active}
                        className="w-full rounded-[12px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors hover:border-[var(--border-strong)]"
                      >
                        <div className="text-left min-w-0">
                          <div className={`text-[12.5px] font-semibold truncate ${bill.active ? 'text-[var(--ink-primary)]' : 'text-[var(--ink-muted)] line-through'}`}>
                            {lang === 'en' ? bill.nameEn : bill.nameId}
                          </div>
                          <div className="text-[11px] font-mono-num text-[var(--ink-muted)]">{bill.amount}</div>
                        </div>
                        <span
                          aria-hidden="true"
                          className={`relative w-9 h-5 rounded-full transition-colors shrink-0 ${
                            bill.active ? 'bg-[#0D5C63]' : 'bg-[var(--bar-track-bg)]'
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                              bill.active ? 'translate-x-4 left-0.5' : 'translate-x-0 left-0.5'
                            }`}
                          />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Live Recurring Summary Bar */}
                <div className="rounded-[14px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
                  <span className="font-medium text-[var(--ink-secondary)]">
                    {bi(`${activeBillsCount}/${bills.length} tagihan aktif bulan ini`, `${activeBillsCount}/${bills.length} active bills this month`)}
                  </span>
                  <span className="font-bold font-mono-num text-[var(--ink-primary)]">
                    {formatIdr(activeBillsTotal)}{bi('/bln', '/mo')}
                  </span>
                </div>

                <p className="text-[12.5px] text-[var(--ink-secondary)] m-0 mt-auto">
                  {bi('Ketuk kartu untuk flip antar dompet dan klik sakelar tagihan untuk simulasi aktif atau jeda.', 'Tap the card to cycle wallets and toggle bills between active and paused.')}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* =================================================================
            SECTION 5: Advanced Privacy Architecture (User + Developer Spec)
           ================================================================= */}
        <section id="keamanan" className="kasku-lp-band kasku-lp-band-d kasku-lp-reveal py-20 sm:py-24 px-5 sm:px-8">
          <div className="max-w-[1180px] mx-auto flex flex-col gap-14">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
              <div className="lg:col-span-6">
                <h2 className="text-[32px] sm:text-[42px] font-semibold tracking-[-0.035em] leading-[1.08] text-[var(--ink-primary)] m-0">
                  {bi('Keamanan berlapis, transparan bagi semua.', 'Layered security, clear for everyone.')}
                </h2>
              </div>
              <div className="lg:col-span-6">
                <p className="text-[15px] text-[var(--ink-secondary)] leading-[1.65] m-0 max-w-[500px] lg:ml-auto">
                  {bi(
                    'Mudah dipahami dan dirancang agar data keuangan pribadimu tetap terlindungi sejak awal.',
                    'Built to be clear and trustworthy so your personal financial data stays protected from day one.',
                  )}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {[
                {
                  num: '01',
                  title: bi('Tanpa Login Bank', 'Zero Bank Logins'),
                  userDesc: bi(
                    'Aplikasi tidak pernah meminta PIN, OTP, atau akses rekening. Catatan transaksi masuk lewat input manual, impor CSV, atau scan struk.',
                    'Never asks for banking PINs, OTPs, or sync tokens. Entries come from manual input, CSV imports, or receipt scans.',
                  ),
                  techSpec: bi('Tanpa PIN / OTP Bank · Foto struk tidak disimpan permanen', 'No bank PIN/OTP · Receipt photos are never stored permanently'),
                },
                {
                  num: '02',
                  title: bi('Isolasi Akun & Admin Tanpa Intip', 'Tenant Isolation & Zero-Peek Admin'),
                  userDesc: bi(
                    'Admin server hanya dapat mengelola pendaftaran, reset sandi, dan kode undangan. Saldo dan mutasi pribadimu tidak pernah terbuka di portal admin.',
                    'Server admin only manages access, password resets, and invite codes. Personal balances never touch admin portals.',
                  ),
                  techSpec: bi('Saldo & catatan tetap privat · Tidak bisa diintip admin', 'Balances & ledger stay private · Never visible to admins'),
                },
                {
                  num: '03',
                  title: bi('Sandi Terkunci & Bebas Ekspor', 'Protected Passwords & Full Export'),
                  userDesc: bi(
                    'Kata sandi terkunci satu arah sehingga tidak bisa dibaca ulang, dan seluruh data tetap milikmu dengan ekspor CSV maupun JSON kapan saja.',
                    'Passwords use one-way protection so they cannot be read back, and your records stay yours with full CSV and JSON export anytime.',
                  ),
                  techSpec: bi('Sandi Terkunci Satu Arah · Sesi Privat · Ekspor CSV & JSON', 'One-Way Password Protection · Private Sessions · CSV & JSON Export'),
                },
              ].map((item) => (
                <article
                  key={item.num}
                  className="kasku-lp-card rounded-[22px] p-6 flex flex-col justify-between gap-5"
                >
                  <div className="flex flex-col gap-3">
                    <span className="inline-flex self-start items-center gap-1.5 text-[11.5px] font-mono-num font-bold text-[#0E7490]">
                      <Lock size={12} aria-hidden="true" />
                      {item.num}
                    </span>
                    <h3 className="text-[17.5px] font-bold text-[var(--ink-primary)] m-0">{item.title}</h3>
                    <p className="text-[13.5px] text-[var(--ink-secondary)] leading-relaxed m-0">{item.userDesc}</p>
                  </div>
                  <div className="rounded-[12px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-3 py-2.5 text-[11px] font-mono-num font-medium text-[var(--ink-muted)] leading-relaxed">
                    {item.techSpec}
                  </div>
                </article>
              ))}
            </div>

            {/* Policy-Aware Registration Closing Banner */}
            <div
              id="daftar"
              className="relative overflow-hidden rounded-[28px] p-8 sm:p-12 lg:p-14 text-white grid grid-cols-1 lg:grid-cols-12 gap-10 items-center"
              style={{ background: 'linear-gradient(145deg, #0E5E66 0%, #09323A 62%, #071F24 100%)' }}
            >
              <svg aria-hidden="true" viewBox="0 0 420 260" className="pointer-events-none hidden lg:block absolute right-4 top-1/2 -translate-y-1/2 w-[380px] opacity-28">
                <ellipse cx="210" cy="130" rx="185" ry="96" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1" transform="rotate(-14 210 130)" />
              </svg>

              <div className="relative z-10 lg:col-span-7 flex flex-col gap-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full ${
                      isClosed
                        ? 'bg-[#F06D78]/25 text-[#FECDD3]'
                        : needsInvite
                        ? 'bg-[#F59E0B]/25 text-[#FDE68A]'
                        : 'bg-[#30D086]/25 text-[#A7F3D0]'
                    }`}
                  >
                    {isClosed ? <Lock size={11} aria-hidden="true" /> : needsInvite ? <Ticket size={11} aria-hidden="true" /> : <Check size={11} aria-hidden="true" />}
                    {isClosed
                      ? bi('Pendaftaran Ditutup', 'Registration Closed')
                      : needsInvite
                      ? bi('Khusus Kode Undangan', 'Invite Code Required')
                      : bi('Pendaftaran Terbuka', 'Registration Open')}
                  </span>
                </div>

                <h2 className="text-[30px] sm:text-[40px] font-semibold tracking-[-0.03em] leading-[1.08] m-0">
                  {isClosed
                    ? bi('Maaf, web ini belum menerima pendaftaran baru.', 'Sorry, new registrations are closed right now.')
                    : bi('Siap bikin kasmu lebih tenang?', 'Ready for calmer money?')}
                </h2>

                <p className="text-[15px] text-white/78 leading-relaxed m-0 max-w-[500px]">
                  {isClosed
                    ? bi(
                        'Maaf, web ini tidak menerima undangan pendaftaran lagi untuk sementara. Jika sudah punya akun atau ingin melihat fitur, silakan masuk lewat tombol di bawah.',
                        'Sorry, this site is not accepting new invitations at the moment. Existing members can sign in below.',
                      )
                    : needsInvite
                    ? bi(
                        'Masukkan email dan kode undangan dari pemilik server untuk melanjutkan ke halaman daftar.',
                        'Enter your email and invite code from the server owner to continue registration.',
                      )
                    : bi(
                        'Daftar dalam satu menit tanpa login bank, atau langsung masuk untuk mencoba aplikasi.',
                        'Create an account in a minute without bank logins, or sign in to explore right away.',
                      )}
                </p>

                {isClosed ? (
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={onGoLogin}
                      className="inline-flex items-center justify-center min-h-[46px] px-6 rounded-full bg-white text-[#070D10] border-0 text-[13.5px] font-bold cursor-pointer hover:bg-white/90 transition-colors"
                    >
                      {bi('Masuk ke Akun', 'Sign In')}
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSignup} noValidate className="flex flex-col gap-3 max-w-[540px] pt-1">
                    <div className={`grid grid-cols-1 ${needsInvite ? 'sm:grid-cols-2' : ''} gap-2.5`}>
                      <div>
                        <label htmlFor="cta-email" className="sr-only">Email</label>
                        <input
                          id="cta-email"
                          type="email"
                          value={heroEmail}
                          aria-invalid={ctaInvalidField === 'email'}
                          aria-describedby={ctaInvalidField === 'email' && ctaError ? 'cta-form-error' : undefined}
                          onChange={(e) => {
                            setHeroEmail(e.target.value)
                            if (ctaInvalidField === 'email') {
                              setCtaInvalidField(null)
                              setCtaError('')
                            }
                          }}
                          placeholder={bi('Masukkan email kamu', 'Enter your email')}
                          className={`w-full min-h-[46px] px-4 rounded-full bg-white/10 border text-white text-[13.5px] placeholder:text-white/55 focus:outline-none focus:border-[#30D086] ${
                            ctaInvalidField === 'email' ? '!border-[#F87171]' : 'border-white/22'
                          }`}
                        />
                      </div>
                      {needsInvite && (
                        <div>
                          <label htmlFor="cta-invite" className="sr-only">{bi('Kode Undangan', 'Invite Code')}</label>
                          <input
                            id="cta-invite"
                            type="text"
                            value={inviteInput}
                            aria-invalid={ctaInvalidField === 'invite'}
                            aria-describedby={ctaInvalidField === 'invite' && ctaError ? 'cta-form-error' : undefined}
                            onChange={(e) => {
                              setInviteInput(e.target.value.toUpperCase())
                              if (ctaInvalidField === 'invite') setCtaInvalidField(null)
                              setCtaError('')
                            }}
                            placeholder={bi('Kode undangan (KASKU-...)', 'Invite code (KASKU-...)')}
                            className={`w-full min-h-[46px] px-4 rounded-full bg-white/10 border text-white text-[13.5px] font-mono-num uppercase placeholder:text-white/55 placeholder:normal-case focus:outline-none focus:border-[#30D086] ${
                              ctaInvalidField === 'invite' ? '!border-[#F87171]' : 'border-white/22'
                            }`}
                          />
                        </div>
                      )}
                    </div>

                    {ctaError && (
                      <div
                        id="cta-form-error"
                        key={`${ctaErrorSeq}-${ctaError}`}
                        role="alert"
                        className="kasku-field-error text-xs font-medium text-[#FECDD3] bg-[#7F1D1D]/45 border border-[#F87171]/35 px-3.5 py-2 rounded-[12px]"
                      >
                        {ctaError}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="submit"
                        className="inline-flex items-center justify-center min-h-[46px] px-7 rounded-full bg-[#30D086] hover:bg-[#3CE094] text-[#061310] border-0 text-[13.5px] font-bold cursor-pointer transition-colors shrink-0"
                      >
                        {bi('Lanjut Daftar', 'Continue to Sign Up')}
                      </button>

                      <button
                        type="button"
                        onClick={onGoLogin}
                        className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-white/80 hover:text-white bg-transparent border-0 p-0 cursor-pointer"
                      >
                        <ShieldCheck size={14} className="text-[#6EE7B7]" aria-hidden="true" />
                        <span>{bi('Sudah punya akun? Masuk', 'Already registered? Sign in')}</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* Right Orbital Cards (smooth circular orbit keeping cards upright) */}
              <div
                data-paused={orbitPaused ? 'true' : 'false'}
                className="kasku-lp-orbit-stage relative z-10 lg:col-span-5 hidden lg:flex flex-col gap-9 items-end py-6 pr-5"
              >
                <div className="kasku-lp-orbit-card-a">
                  <div className="rounded-[18px] bg-white text-[#0B161A] px-5 py-4 w-[258px] shadow-[0_18px_36px_rgba(0,0,0,0.3)] -rotate-2">
                    <div className="text-[11px] font-semibold text-[#4B646B]">{bi('Total Saldo', 'Total Balance')}</div>
                    <div className="text-[22px] font-bold font-mono-num tracking-[-0.03em] mt-1">Rp 4.250.000</div>
                    <div className="text-[11px] font-bold text-[#15804D] mt-1">+14,2% vs {bi('bln lalu', 'last mo')}</div>
                  </div>
                </div>
                <div className="kasku-lp-orbit-card-b mr-6">
                  <div className="rounded-[18px] bg-[#0B1A1F] border border-[#30D086]/40 text-white px-5 py-4 w-[262px] shadow-[0_18px_36px_rgba(0,0,0,0.35)] rotate-2">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#8BE8D3]">
                      <span className="font-semibold">{bi('Cicilan PayLater', 'PayLater Bills')}</span>
                      <span className="font-bold text-[#6EE7B7] px-2 py-0.5 rounded-full bg-[#30D086]/18">
                        {bi('Aman', 'Safe')}
                      </span>
                    </div>
                    <div className="text-[20px] font-bold font-mono-num mt-1">
                      {bi('Rp 145.000/bln', 'Rp 145,000/mo')}
                    </div>
                    <div className="text-[11px] text-white/70 mt-1 leading-snug">
                      {bi('Baru 4,8% dari batas aman 10% pemasukan', 'Only 4.8% of the 10% income safety cap')}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOrbitPaused((v) => !v)}
                  aria-label={orbitPaused ? bi('Putar animasi kartu', 'Play card animation') : bi('Jeda animasi kartu', 'Pause card animation')}
                  className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-white/10 hover:bg-white/18 border border-white/20 text-white/80 hover:text-white cursor-pointer transition-colors -mt-3"
                >
                  {orbitPaused ? <Play size={13} aria-hidden="true" /> : <Pause size={13} aria-hidden="true" />}
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Symmetric Minimal Footer */}
      <footer className="kasku-lp-footer px-5 sm:px-8 py-9">
        <div className="max-w-[1180px] mx-auto grid grid-cols-1 md:grid-cols-3 gap-5 items-center text-[12.5px] font-medium text-[var(--ink-secondary)]">
          <div className="flex flex-wrap justify-center md:justify-start gap-x-6 gap-y-2">
            {navLinks.map((l) => (
              <a
                key={l.id}
                href={`#${l.id}`}
                onClick={(e) => scrollToSection(e, l.id)}
                className="no-underline text-inherit hover:text-[var(--ink-primary)]"
              >
                {l.label}
              </a>
            ))}
          </div>

          <div className="flex items-center justify-center gap-2 text-[var(--ink-primary)]">
            <KasKuLogo size={22} />
            <span className="font-bold tracking-[-0.02em]">KasKu</span>
          </div>

          <div className="flex flex-wrap justify-center md:justify-end gap-x-5 gap-y-2">
            <button type="button" onClick={onGoLogin} className="bg-transparent border-0 p-0 text-inherit font-medium cursor-pointer hover:text-[var(--ink-primary)]">
              {bi('Masuk', 'Sign In')}
            </button>
            {!isClosed && (
              <button type="button" onClick={handlePrimaryRegisterClick} className="bg-transparent border-0 p-0 text-inherit font-medium cursor-pointer hover:text-[var(--ink-primary)]">
                {bi('Daftar', 'Sign Up')}
              </button>
            )}
            {onGoAdmin && (
              <button type="button" onClick={onGoAdmin} className="bg-transparent border-0 p-0 text-[var(--ink-muted)] font-medium cursor-pointer hover:text-[var(--ink-primary)]">
                Admin
              </button>
            )}
          </div>
        </div>
        <div className="max-w-[1180px] mx-auto mt-6 text-center text-[11.5px] text-[var(--ink-muted)]">
          © 2026 KasKu
        </div>
      </footer>
    </div>
  )
}
