import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  LayoutDashboard,
  LayoutGrid,
  ArrowLeftRight,
  Wallet,
  Tags,
  Target,
  Repeat,
  Clock,
  ChevronRight,
  Plus,
  LogOut,
  Lock,
  X,
  Eye,
  EyeOff,
  Settings,
  Search,
  Bell,
  BookOpen,
  BookMarked,
  CreditCard,
  ShieldCheck,
  ArrowUp,
  HelpCircle,
  BarChart3,
  Languages,
  Sparkles,
} from 'lucide-react'
import type { PageRoute, User } from '../types'
import { usePreferences } from '../lib/preferences'
import { MonthPicker } from './ui/MonthPicker'
import { KasKuLogo } from './KasKuLogo'
import { LiveClock } from './ui/LiveClock'
import { GlidingTabs } from './ui/GlidingTabs'

function HamburgerIcon({ open, mode }: { open: boolean; mode: 'desktop' | 'mobile' }) {
  const barCls =
    'block h-[1.8px] rounded-full bg-current origin-center transition-[transform,opacity,width] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]'
  if (mode === 'mobile') {
    return (
      <span aria-hidden="true" className="relative flex flex-col justify-center items-center w-[18px] h-[14px] gap-[3.5px]">
        <span className={`${barCls} w-[18px] ${open ? 'translate-y-[5.3px] rotate-45' : ''}`} />
        <span className={`${barCls} w-[18px] ${open ? 'opacity-0 scale-x-0' : ''}`} />
        <span className={`${barCls} w-[18px] ${open ? '-translate-y-[5.3px] -rotate-45' : ''}`} />
      </span>
    )
  }
  return (
    <span aria-hidden="true" className="relative flex flex-col justify-center items-start w-[18px] h-[14px] gap-[3.5px]">
      <span className={`${barCls} ${open ? 'w-[11px] translate-x-0' : 'w-[18px]'}`} />
      <span className={`${barCls} w-[18px] ${open ? 'translate-x-0' : 'translate-x-[0.5px]'}`} />
      <span className={`${barCls} ${open ? 'w-[14px] translate-x-0' : 'w-[18px]'}`} />
    </span>
  )
}

export interface ShellAlertItem {
  id: string
  title: string
  detail: string
  tone: 'warn' | 'info' | 'neg'
  target: PageRoute
}

interface AppShellProps {
  user: User
  route: PageRoute
  pageTitle: string
  month: string
  onMonthChange: (m: string) => void
  onNavigate: (r: PageRoute) => void
  onOpenNewTx: () => void
  onOpenQuickCapture: () => void
  onSearchSubmit: (q: string) => void
  onLogout: () => void
  privacyMode: boolean
  onTogglePrivacy: () => void
  txCount?: number
  overBudgetCount?: number
  coolingWaitingCount?: number
  debtsCount?: number
  alerts?: ShellAlertItem[]
  loadingData?: boolean
  onStartTour?: () => void
  floatingAiSlot?: ReactNode
  children: ReactNode
}

const FIN_ROUTES: PageRoute[] = ['transactions', 'accounts', 'categories', 'reports']
const PLAN_ROUTES: PageRoute[] = ['budgets', 'recurring', 'debts', 'cooling']

export function AppShell({
  user,
  route,
  pageTitle,
  month,
  onMonthChange,
  onNavigate,
  onOpenNewTx,
  onOpenQuickCapture,
  onSearchSubmit,
  onLogout,
  privacyMode,
  onTogglePrivacy,
  txCount = 0,
  overBudgetCount = 0,
  coolingWaitingCount = 0,
  debtsCount = 0,
  alerts = [],
  loadingData = false,
  onStartTour,
  floatingAiSlot,
  children,
}: AppShellProps) {
  const { lang, toggleLang, bi } = usePreferences()
  const [finOpen, setFinOpen] = useState(true)
  const [planOpen, setPlanOpen] = useState(true)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [mobileHubTab, setMobileHubTab] = useState<null | 'finance' | 'plan' | 'tools' | 'all'>(null)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [bellOpen, setBellOpen] = useState(false)
  const [searchText, setSearchText] = useState('')
  const mainRef = useRef<HTMLElement>(null)
  const bellRef = useRef<HTMLDivElement>(null)
  const bellPanelRef = useRef<HTMLDivElement>(null)
  const [bellAnchor, setBellAnchor] = useState<{ top: number; right: number; isMobile: boolean }>({
    top: 72,
    right: 16,
    isMobile: false,
  })
  const mobileMenuBtnRef = useRef<HTMLButtonElement>(null)
  const navRef = useRef<HTMLElement>(null)
  const navItemRefs = useRef<Partial<Record<PageRoute, HTMLButtonElement | null>>>({})
  const topBarRef = useRef<HTMLDivElement>(null)
  const railWrapRef = useRef<HTMLDivElement>(null)
  const railTrackRef = useRef<HTMLDivElement>(null)
  const railFillRef = useRef<HTMLDivElement>(null)
  const pctTextRef = useRef<HTMLSpanElement>(null)
  const pillRef = useRef<HTMLSpanElement>(null)
  const prevGroupRef = useRef({ finOpen, planOpen })
  const draggingRailRef = useRef(false)
  const finCollapseRef = useRef<HTMLDivElement>(null)
  const planCollapseRef = useRef<HTMLDivElement>(null)
  const inFin = FIN_ROUTES.includes(route)
  const inPlan = PLAN_ROUTES.includes(route)
  const activeHiddenInGroup = (inFin && !finOpen) || (inPlan && !planOpen)
  const [showScrollTop, setShowScrollTop] = useState(false)
  const [nearBottom, setNearBottom] = useState(false)

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 })
    if (window.scrollY > 0) window.scrollTo({ top: 0 })
    if (topBarRef.current) {
      topBarRef.current.style.transform = 'scaleX(0)'
      topBarRef.current.style.opacity = '0'
    }
    if (railFillRef.current) railFillRef.current.style.transform = 'scaleY(0)'
    if (pctTextRef.current) {
      pctTextRef.current.textContent = '0%'
      pctTextRef.current.style.color = 'var(--ink-muted)'
    }
    setShowScrollTop(false)
    setNearBottom(false)
  }, [route])

  useLayoutEffect(() => {
    let rafId = 0
    let stopTimer = 0
    const groupChanged =
      prevGroupRef.current.finOpen !== finOpen ||
      prevGroupRef.current.planOpen !== planOpen
    prevGroupRef.current = { finOpen, planOpen }

    const placePill = (_liveRect = false) => {
      const pillEl = pillRef.current
      const navEl = navRef.current
      const btnEl = navItemRefs.current[route]
      if (!pillEl) return
      if (!navEl || !btnEl || !sidebarOpen || activeHiddenInGroup) {
        pillEl.style.opacity = '0'
        return
      }
      const navRect = navEl.getBoundingClientRect()
      const btnRect = btnEl.getBoundingClientRect()
      const left = btnRect.left - navRect.left + navEl.scrollLeft
      const top = btnRect.top - navRect.top + navEl.scrollTop
      const width = btnRect.width
      const height = btnRect.height
      if (height === 0 || width === 0) {
        pillEl.style.opacity = '0'
        return
      }
      pillEl.style.transform = `translate3d(${left}px, ${top}px, 0)`
      pillEl.style.width = `${width}px`
      pillEl.style.height = `${height}px`
      pillEl.style.opacity = '1'
    }

    const stopSync = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId)
        rafId = 0
      }
      if (stopTimer) {
        window.clearTimeout(stopTimer)
        stopTimer = 0
      }
      pillRef.current?.removeAttribute('data-syncing')
    }

    if (groupChanged && !activeHiddenInGroup) {
      pillRef.current?.setAttribute('data-syncing', 'true')
      const tick = () => {
        placePill(true)
        rafId = window.requestAnimationFrame(tick)
      }
      tick()
      stopTimer = window.setTimeout(() => {
        stopSync()
        placePill(false)
      }, 210)
    } else {
      pillRef.current?.removeAttribute('data-syncing')
      placePill(false)
    }

    const onTransitionEnd = (e: TransitionEvent) => {
      if (e.propertyName === 'grid-template-rows') {
        stopSync()
        placePill(false)
      }
    }
    const onResize = () => placePill(false)
    const finEl = finCollapseRef.current
    const planEl = planCollapseRef.current
    finEl?.addEventListener('transitionend', onTransitionEnd)
    planEl?.addEventListener('transitionend', onTransitionEnd)
    window.addEventListener('resize', onResize)
    return () => {
      stopSync()
      finEl?.removeEventListener('transitionend', onTransitionEnd)
      planEl?.removeEventListener('transitionend', onTransitionEnd)
      window.removeEventListener('resize', onResize)
    }
  }, [route, finOpen, planOpen, sidebarOpen, activeHiddenInGroup, user.is_admin])

  useEffect(() => {
    const mainEl = mainRef.current
    let raf = 0
    const syncScroll = () => {
      raf = 0
      const useWindow = window.innerWidth < 768
      const top = useWindow ? window.scrollY : (mainEl?.scrollTop || 0)
      const max = useWindow
        ? Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
        : Math.max(0, (mainEl?.scrollHeight || 0) - (mainEl?.clientHeight || 0))
      const scrollable = max > 12
      const ratio = scrollable ? Math.min(1, Math.max(0, top / max)) : 0
      const pct = Math.round(ratio * 100)

      if (topBarRef.current) {
        topBarRef.current.style.transform = `scaleX(${ratio})`
        topBarRef.current.style.opacity = ratio > 0.01 ? '1' : '0'
      }
      if (railFillRef.current) {
        railFillRef.current.style.transform = `scaleY(${ratio})`
      }
      if (railWrapRef.current) {
        const showRail = scrollable && (ratio > 0.02 || draggingRailRef.current)
        railWrapRef.current.style.opacity = showRail ? '1' : '0'
        railWrapRef.current.style.pointerEvents = showRail ? 'auto' : 'none'
      }
      if (pctTextRef.current) {
        pctTextRef.current.textContent = `${pct}%`
        pctTextRef.current.style.color = pct >= 98 ? 'var(--pos-text)' : 'var(--ink-muted)'
      }

      const nextTop = top > 180
      setShowScrollTop((prev) => (prev === nextTop ? prev : nextTop))
      const nextNear = max > 140 && top >= max - 48
      setNearBottom((prev) => (prev === nextNear ? prev : nextNear))
    }

    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(syncScroll)
    }

    mainEl?.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    const settleId = window.setTimeout(syncScroll, 180)
    syncScroll()
    return () => {
      mainEl?.removeEventListener('scroll', onScroll)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      window.clearTimeout(settleId)
      if (raf) window.cancelAnimationFrame(raf)
    }
  }, [route])

  const scrollToRailClientY = (clientY: number) => {
    const track = railTrackRef.current
    const mainEl = mainRef.current
    if (!track || !mainEl) return
    const rect = track.getBoundingClientRect()
    if (rect.height <= 0) return
    const ratio = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height))
    const max = Math.max(0, mainEl.scrollHeight - mainEl.clientHeight)
    mainEl.scrollTop = ratio * max
  }

  const scrollToTop = () => {
    mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const bindNavRef = (id: PageRoute) => (el: HTMLButtonElement | null) => {
    navItemRefs.current[id] = el
  }

  useEffect(() => {
    if (!drawerOpen) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false)
        mobileMenuBtnRef.current?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      document.removeEventListener('keydown', onKey)
    }
  }, [drawerOpen])

  useLayoutEffect(() => {
    if (!bellOpen) return
    const updateAnchor = () => {
      const rect = bellRef.current?.getBoundingClientRect()
      if (!rect) return
      setBellAnchor({
        top: Math.round(rect.bottom + 8),
        right: Math.max(16, Math.round(window.innerWidth - rect.right)),
        isMobile: window.innerWidth < 640,
      })
    }
    updateAnchor()
    window.addEventListener('resize', updateAnchor)
    window.addEventListener('scroll', updateAnchor, true)
    return () => {
      window.removeEventListener('resize', updateAnchor)
      window.removeEventListener('scroll', updateAnchor, true)
    }
  }, [bellOpen])

  useEffect(() => {
    if (!bellOpen) return
    const onClick = (e: PointerEvent) => {
      const target = e.target as Node
      if (bellRef.current?.contains(target)) return
      if (bellPanelRef.current?.contains(target)) return
      setBellOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setBellOpen(false)
        bellRef.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('pointerdown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [bellOpen])

  useEffect(() => {
    if (!mobileHubTab) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileHubTab(null)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      document.removeEventListener('keydown', onKey)
    }
  }, [mobileHubTab])

  const navigate = (r: PageRoute) => {
    onNavigate(r)
    setDrawerOpen(false)
    setMobileHubTab(null)
    setBellOpen(false)
  }

  const canSeeAdmin = Boolean(user.is_admin && !user.is_demo)
  const financeItems = [
    { id: 'transactions' as PageRoute, label: bi('Transaksi', 'Transactions'), short: bi('Transaksi', 'Tx'), hint: bi('Riwayat & catat', 'Ledger & add'), Icon: ArrowLeftRight, badge: txCount > 0 ? txCount : undefined, tone: 'neutral' as const },
    { id: 'accounts' as PageRoute, label: bi('Dompet & Kurs', 'Wallets & FX'), short: bi('Dompet', 'Wallets'), hint: bi('Saldo & bunga', 'Balances & FX'), Icon: Wallet, badge: undefined, tone: 'neutral' as const },
    { id: 'categories' as PageRoute, label: bi('Kategori', 'Categories'), short: bi('Kategori', 'Tags'), hint: bi('Pos & warna', 'Groups & tags'), Icon: Tags, badge: undefined, tone: 'neutral' as const },
    { id: 'reports' as PageRoute, label: bi('Laporan', 'Reports'), short: bi('Laporan', 'Reports'), hint: bi('Grafik & ekspor', 'Charts & CSV'), Icon: BarChart3, badge: undefined, tone: 'neutral' as const },
  ]
  const planItems = [
    { id: 'budgets' as PageRoute, label: bi('Anggaran', 'Budgets'), short: bi('Anggaran', 'Budgets'), hint: bi('Batas & tabungan', 'Caps & savings'), Icon: Target, badge: overBudgetCount > 0 ? overBudgetCount : undefined, tone: 'warn' as const },
    { id: 'recurring' as PageRoute, label: bi('Tagihan Rutin', 'Recurring'), short: bi('Rutin', 'Bills'), hint: bi('Langganan aktif', 'Monthly bills'), Icon: Repeat, badge: undefined, tone: 'neutral' as const },
    { id: 'debts' as PageRoute, label: bi('Utang & Piutang', 'Debts & Splits'), short: bi('Utang', 'Debts'), hint: bi('PayLater & split', 'PayLater & IOUs'), Icon: CreditCard, badge: debtsCount > 0 ? debtsCount : undefined, tone: 'neg' as const },
    { id: 'cooling' as PageRoute, label: bi('Tunggu 48 Jam', '48h Pause'), short: bi('Tunggu', '48h'), hint: bi('Tahan impulsif', 'Impulse guard'), Icon: Clock, badge: coolingWaitingCount > 0 ? coolingWaitingCount : undefined, tone: 'info' as const },
  ]
  const toolItems = [
    { id: 'ai' as PageRoute, label: bi('Asisten AI', 'AI Assistant'), short: bi('Asisten AI', 'AI Chat'), hint: bi('Chat & cek aman', 'Chat & check'), Icon: Sparkles, badge: undefined, tone: 'neutral' as const },
    { id: 'learn' as PageRoute, label: bi('Lab Praktik', 'Practice Lab'), short: bi('Praktik', 'Lab'), hint: bi('Studi kasus uang', 'Case drills'), Icon: BookOpen, badge: undefined, tone: 'neutral' as const },
    { id: 'manual' as PageRoute, label: bi('Manual Book', 'Manual Book'), short: bi('Manual', 'Manual'), hint: bi('Panduan lengkap', 'App guide'), Icon: BookMarked, badge: undefined, tone: 'neutral' as const },
    { id: 'settings' as PageRoute, label: bi('Pengaturan', 'Settings'), short: bi('Setelan', 'Settings'), hint: bi('Akun & tema', 'Profile & theme'), Icon: Settings, badge: undefined, tone: 'neutral' as const },
    ...(canSeeAdmin
      ? [{ id: 'admin' as PageRoute, label: bi('Portal Admin', 'Admin Portal'), short: 'Admin', hint: bi('Akses & undangan', 'Users & invites'), Icon: ShieldCheck, badge: undefined, tone: 'neutral' as const }]
      : []),
  ]
  const inTools = toolItems.some((it) => it.id === route)
  const totalFeatureCount = 1 + financeItems.length + planItems.length + toolItems.length
  const planAlertTotal = overBudgetCount + coolingWaitingCount + debtsCount

  const handleSearch = (e: FormEvent) => {
    e.preventDefault()
    onSearchSubmit(searchText.trim())
  }

  return (
    <div
      className={`min-h-dvh md:h-dvh md:overflow-hidden flex flex-col md:flex-row ${
        privacyMode ? 'privacy-on' : ''
      }`}
      style={{ background: 'var(--bg-canvas-gradient)' }}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 btn btn-primary"
      >
        {bi('Langsung ke konten utama', 'Skip to main content')}
      </a>

      {/* Core 2.0 Left Sidebar on theme-aware shell surface (smooth desktop collapse, drawer < lg) */}
      <aside
        aria-label={bi('Sidebar navigasi', 'Navigation sidebar')}
        aria-hidden={!sidebarOpen}
        {...(!sidebarOpen ? ({ inert: '' } as Record<string, string>) : {})}
        className={`sidebar-shell kasku-glass-chrome hidden lg:flex lg:flex-col lg:shrink-0 lg:h-full bg-[var(--bg-shell)] overflow-hidden ${
          sidebarOpen
            ? 'lg:w-[248px] opacity-100 border-r border-[var(--glass-border-outer)]'
            : 'lg:w-0 opacity-0 border-r border-transparent pointer-events-none'
        }`}
      >
        <div
          className={`sidebar-inner w-[248px] h-full flex flex-col px-3.5 py-4 ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-3'
          }`}
        >
          {/* Brand lockup (aligned vertically with top header) */}
          <div className="flex items-center justify-between gap-2 px-1.5 min-h-[34px] mb-4 shrink-0">
            <button
              type="button"
              onClick={() => navigate('overview')}
              className="flex items-center gap-2.5 min-w-0 bg-transparent border-0 p-0 cursor-pointer text-left group"
            >
              <KasKuLogo size={32} className="transition-transform duration-150 group-hover:scale-105" />
              <div className="font-bold text-[19px] leading-none tracking-[-0.03em] text-[var(--ink-primary)]">
                KasKu
              </div>
            </button>
          </div>

          {/* Core 2.0 Collapsible Navigation Tree with zero-rerender gliding active pill */}
          <nav ref={navRef} aria-label={bi('Navigasi utama', 'Main navigation')} className="sidebar-pill-nav relative flex-1 overflow-y-auto space-y-1.5 pr-1">
            <span
              ref={pillRef}
              aria-hidden="true"
              className="sidebar-active-pill"
              style={{ opacity: 0 }}
            />
            <div>
              <div className="sidebar-section-label">{bi('Utama', 'Main')}</div>
              <button
                ref={bindNavRef('overview')}
                type="button"
                className="nav-link relative z-10"
                aria-current={route === 'overview' ? 'page' : undefined}
                onClick={() => navigate('overview')}
              >
                <span className="flex items-center gap-2.5">
                  <LayoutDashboard size={17} strokeWidth={1.85} aria-hidden="true" />
                  <span>Overview</span>
                </span>
              </button>
            </div>

            {/* Group: Keuangan / Finance */}
            <div className="pt-2">
              <div className="sidebar-section-label">{bi('Keuangan', 'Finance')}</div>
              <button
                type="button"
                className={`nav-link relative z-10 font-semibold ${
                  inFin && !finOpen
                    ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                    : 'text-[var(--ink-primary)]'
                }`}
                aria-expanded={finOpen}
                aria-controls="nav-group-finance"
                onClick={() => setFinOpen((v) => !v)}
              >
                <span className="flex items-center gap-2.5">
                  <Wallet size={17} strokeWidth={1.85} aria-hidden="true" />
                  <span>{bi('Keuangan', 'Finance')}</span>
                  {inFin && !finOpen && (
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)] shrink-0"
                    />
                  )}
                </span>
                <ChevronRight
                  size={15}
                  aria-hidden="true"
                  className={`transition-transform duration-180 ease-out ${
                    finOpen
                      ? 'rotate-90 text-[var(--ink-primary)]'
                      : inFin
                      ? 'text-[var(--accent-primary)]'
                      : 'text-[var(--ink-muted)]'
                  }`}
                />
              </button>
              <div id="nav-group-finance" ref={finCollapseRef} className="tree-collapse relative z-10" data-open={finOpen}>
                <div className="tree-collapse-inner">
                  <ul className="tree-list mt-1 mb-0.5 space-y-1 list-none py-0 pr-0 pl-4">
                    <li className="tree-item">
                      <button
                        ref={bindNavRef('transactions')}
                        type="button"
                        className="nav-link relative z-10"
                        aria-current={route === 'transactions' ? 'page' : undefined}
                        onClick={() => navigate('transactions')}
                      >
                        <span>{bi('Transaksi', 'Transactions')}</span>
                        {txCount > 0 && (
                          <span
                            className={`text-[11px] font-semibold font-mono-num min-w-[24px] text-center px-1.5 py-0.5 rounded-[6px] leading-none ${
                              route === 'transactions'
                                ? 'bg-[var(--nav-active-chip-bg)] text-[var(--nav-active-text)] border border-transparent'
                                : 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border border-[var(--border-hairline)]'
                            }`}
                          >
                            {txCount}
                          </span>
                        )}
                      </button>
                    </li>
                    <li className="tree-item">
                      <button
                        ref={bindNavRef('accounts')}
                        type="button"
                        className="nav-link relative z-10"
                        aria-current={route === 'accounts' ? 'page' : undefined}
                        onClick={() => navigate('accounts')}
                      >
                        <span>{bi('Dompet & Kurs', 'Wallets & FX')}</span>
                      </button>
                    </li>
                    <li className="tree-item">
                      <button
                        ref={bindNavRef('categories')}
                        type="button"
                        className="nav-link relative z-10"
                        aria-current={route === 'categories' ? 'page' : undefined}
                        onClick={() => navigate('categories')}
                      >
                        <span>{bi('Kategori', 'Categories')}</span>
                      </button>
                    </li>
                    <li className="tree-item">
                      <button
                        ref={bindNavRef('reports')}
                        type="button"
                        className="nav-link relative z-10"
                        aria-current={route === 'reports' ? 'page' : undefined}
                        onClick={() => navigate('reports')}
                      >
                        <span>{bi('Laporan', 'Reports')}</span>
                      </button>
                    </li>
                  </ul>
                </div>
              </div>
            </div>

            {/* Group: Perencanaan / Planning */}
            <div className="pt-2">
              <div className="sidebar-section-label">{bi('Perencanaan', 'Planning')}</div>
              <button
                type="button"
                className={`nav-link relative z-10 font-semibold ${
                  inPlan && !planOpen
                    ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                    : 'text-[var(--ink-primary)]'
                }`}
                aria-expanded={planOpen}
                aria-controls="nav-group-plan"
                onClick={() => setPlanOpen((v) => !v)}
              >
                <span className="flex items-center gap-2.5">
                  <Target size={17} strokeWidth={1.85} aria-hidden="true" />
                  <span>{bi('Perencanaan', 'Planning')}</span>
                  {inPlan && !planOpen && (
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)] shrink-0"
                    />
                  )}
                </span>
                <ChevronRight
                  size={15}
                  aria-hidden="true"
                  className={`transition-transform duration-180 ease-out ${
                    planOpen
                      ? 'rotate-90 text-[var(--ink-primary)]'
                      : inPlan
                      ? 'text-[var(--accent-primary)]'
                      : 'text-[var(--ink-muted)]'
                  }`}
                />
              </button>
              <div id="nav-group-plan" ref={planCollapseRef} className="tree-collapse relative z-10" data-open={planOpen}>
                <div className="tree-collapse-inner">
                  <ul className="tree-list mt-1 mb-0.5 space-y-1 list-none py-0 pr-0 pl-4">
                    <li className="tree-item">
                      <button
                        ref={bindNavRef('budgets')}
                        type="button"
                        className="nav-link relative z-10"
                        aria-current={route === 'budgets' ? 'page' : undefined}
                        onClick={() => navigate('budgets')}
                      >
                        <span>{bi('Anggaran', 'Budgets')}</span>
                        {overBudgetCount > 0 && (
                          <span
                            className={`text-[11px] font-semibold font-mono-num min-w-[22px] text-center px-1.5 py-0.5 rounded-[6px] bg-[var(--neg-bar)] text-[var(--neg-bar-ink)] leading-none ${
                              route === 'budgets' ? 'ring-1 ring-white/30' : ''
                            }`}
                          >
                            {overBudgetCount}
                          </span>
                        )}
                      </button>
                    </li>
                    <li className="tree-item">
                      <button
                        ref={bindNavRef('recurring')}
                        type="button"
                        className="nav-link relative z-10"
                        aria-current={route === 'recurring' ? 'page' : undefined}
                        onClick={() => navigate('recurring')}
                      >
                        <span>{bi('Tagihan Rutin', 'Recurring')}</span>
                      </button>
                    </li>
                    <li className="tree-item">
                      <button
                        ref={bindNavRef('debts')}
                        type="button"
                        className="nav-link relative z-10"
                        aria-current={route === 'debts' ? 'page' : undefined}
                        onClick={() => navigate('debts')}
                      >
                        <span className="flex items-center gap-2">
                          <span>{bi('Utang & Piutang', 'Debts & Splits')}</span>
                        </span>
                        {debtsCount > 0 && (
                          <span
                            className={`text-[11px] font-semibold font-mono-num min-w-[22px] text-center px-1.5 py-0.5 rounded-[6px] bg-[var(--warn-bar)] text-[var(--warn-bar-ink)] leading-none ${
                              route === 'debts' ? 'ring-1 ring-black/15' : ''
                            }`}
                          >
                            {debtsCount}
                          </span>
                        )}
                      </button>
                    </li>
                    <li className="tree-item">
                      <button
                        ref={bindNavRef('cooling')}
                        type="button"
                        className="nav-link relative z-10"
                        aria-current={route === 'cooling' ? 'page' : undefined}
                        onClick={() => navigate('cooling')}
                      >
                        <span>{bi('Tunggu 48 Jam', '48h Pause')}</span>
                        {coolingWaitingCount > 0 && (
                          <span
                            className={`text-[11px] font-semibold font-mono-num min-w-[22px] text-center px-1.5 py-0.5 rounded-[6px] leading-none ${
                              route === 'cooling'
                                ? 'bg-[var(--nav-active-chip-bg)] text-[var(--nav-active-text)]'
                                : 'bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]'
                            }`}
                          >
                            {coolingWaitingCount}
                          </span>
                        )}
                      </button>
                    </li>
                  </ul>
                </div>
              </div>
            </div>

            {/* Asisten AI, Lab Praktik & Manual Book */}
            <div className="pt-2 space-y-1.5">
              <div className="sidebar-section-label">{bi('Alat', 'Tools')}</div>
              <button
                ref={bindNavRef('ai')}
                type="button"
                className="nav-link relative z-10"
                aria-current={route === 'ai' ? 'page' : undefined}
                onClick={() => navigate('ai')}
              >
                <span className="flex items-center gap-2.5">
                  <Sparkles size={17} strokeWidth={1.85} aria-hidden="true" />
                  <span>{bi('Asisten AI', 'AI Assistant')}</span>
                </span>
              </button>
              <button
                ref={bindNavRef('learn')}
                type="button"
                className="nav-link relative z-10"
                aria-current={route === 'learn' ? 'page' : undefined}
                onClick={() => navigate('learn')}
              >
                <span className="flex items-center gap-2.5">
                  <BookOpen size={17} strokeWidth={1.85} aria-hidden="true" />
                  <span>{bi('Lab Praktik', 'Practice Lab')}</span>
                </span>
              </button>
              <button
                ref={bindNavRef('manual')}
                type="button"
                className="nav-link relative z-10"
                aria-current={route === 'manual' ? 'page' : undefined}
                onClick={() => navigate('manual')}
              >
                <span className="flex items-center gap-2.5">
                  <BookMarked size={17} strokeWidth={1.85} aria-hidden="true" />
                  <span>{bi('Manual Book', 'Manual Book')}</span>
                </span>
              </button>
            </div>

            {/* Dedicated top-level Portal Admin (admin-only) */}
            {user.is_admin && (
              <div className="pt-2 mt-2 border-t border-[var(--border-hairline)] space-y-1">
                <button
                  ref={bindNavRef('admin')}
                  type="button"
                  className="nav-link relative z-10"
                  aria-current={route === 'admin' ? 'page' : undefined}
                  onClick={() => navigate('admin')}
                >
                  <span className="flex items-center gap-2.5">
                    <ShieldCheck size={17} strokeWidth={1.85} aria-hidden="true" />
                    <span>{bi('Portal Admin', 'Admin Portal')}</span>
                  </span>
                </button>
              </div>
            )}
          </nav>

          {/* Clickable Account & Settings Profile Card (replaces footer copyright & separate Pengaturan button) */}
          <div className="pt-3 mt-2 border-t border-[var(--border-hairline)] shrink-0">
            <button
              type="button"
              onClick={() => navigate('settings')}
              aria-current={route === 'settings' ? 'page' : undefined}
              title={bi('Buka Akun & Pengaturan', 'Open Account & Settings')}
              className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2.5 rounded-[14px] border text-left cursor-pointer transition-colors ${
                route === 'settings'
                  ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-text)] border-[var(--nav-active-border)] shadow-[var(--shadow-active)]'
                  : 'bg-[var(--bg-canvas)] text-[var(--ink-primary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)] hover:bg-[var(--nav-hover-bg)]'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  aria-hidden="true"
                  className={`w-8 h-8 rounded-[10px] flex items-center justify-center text-[12px] font-bold shrink-0 ${
                    route === 'settings'
                      ? 'bg-[var(--nav-active-chip-bg)] text-[var(--nav-active-icon)]'
                      : 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                  }`}
                >
                  {(user.name || user.email || 'K').trim().charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <div className="text-[12.5px] font-bold truncate leading-tight">
                    {user.name}
                  </div>
                  <div
                    className={`text-[10.5px] truncate mt-0.5 leading-tight ${
                      route === 'settings' ? 'text-[var(--nav-active-muted)]' : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    {bi('Akun & Pengaturan', 'Account & Settings')}
                  </div>
                </div>
              </div>
              <Settings
                size={15}
                className={`shrink-0 ${route === 'settings' ? 'text-[var(--nav-active-icon)]' : 'text-[var(--ink-muted)]'}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Panel — transparent over continuous unified mesh canvas */}
      <div
        className="flex-1 min-w-0 md:h-full flex flex-col md:overflow-hidden relative"
        style={{ background: 'transparent', contain: 'style' }}
      >
        <div aria-hidden="true" className="kasku-ambient-stage">
          <div className="kasku-ambient-orbit opacity-90" />
        </div>
        {/* Frosted glass Top Navbar with generous mobile outer breathing room */}
        <header className="kasku-glass-chrome sticky top-0 z-20 shrink-0 bg-[var(--header-bg)] border-b border-[var(--glass-border-outer)] px-4 sm:px-7 pb-3.5 pt-[max(1rem,env(safe-area-inset-top))] flex items-center justify-between gap-1.5 sm:gap-3 relative shadow-[var(--glass-highlight)]">
          <div
            role={loadingData ? 'progressbar' : undefined}
            aria-hidden={!loadingData}
            aria-label={loadingData ? bi('Memuat data terbaru...', 'Loading latest data...') : undefined}
            className={`kasku-shimmer-bar !h-[2.5px] !rounded-none pointer-events-none absolute inset-x-0 top-0 z-30 transition-opacity duration-200 ${
              loadingData ? 'opacity-100' : 'opacity-0'
            }`}
          />
          {/* Left: Hamburger + Single page h1 (sm+) or compact brand mark (< sm) */}
          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
            {/* Desktop sidebar collapse hamburger (lg+) */}
            <button
              type="button"
              className="hidden lg:inline-flex icon-square-btn"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-expanded={sidebarOpen}
              aria-label={sidebarOpen ? bi('Sembunyikan sidebar', 'Hide sidebar') : bi('Tampilkan sidebar', 'Show sidebar')}
              title={sidebarOpen ? bi('Sembunyikan sidebar', 'Hide sidebar') : bi('Tampilkan sidebar', 'Show sidebar')}
            >
              <HamburgerIcon open={sidebarOpen} mode="desktop" />
            </button>

            {/* Tablet portrait drawer hamburger (md..lg; mobile < md uses the unified bottom hub) */}
            <button
              ref={mobileMenuBtnRef}
              type="button"
              className="hidden md:inline-flex lg:hidden icon-square-btn"
              onClick={() => setDrawerOpen((v) => !v)}
              aria-expanded={drawerOpen}
              aria-label={drawerOpen ? bi('Tutup menu navigasi', 'Close navigation menu') : bi('Buka menu navigasi', 'Open navigation menu')}
            >
              <HamburgerIcon open={drawerOpen} mode="mobile" />
            </button>

            {/* Compact mobile brand mark (< sm); wordmark hidden on narrow phones (< 410px) so Des 26 never overlaps */}
            <button
              type="button"
              onClick={() => navigate('overview')}
              className="sm:hidden flex items-center gap-2 bg-transparent border-0 p-0 cursor-pointer shrink-0"
              aria-label="KasKu Home"
            >
              <KasKuLogo size={32} />
              <span className="hidden min-[520px]:inline font-bold text-[16px] leading-none tracking-[-0.03em] text-[var(--ink-primary)]">
                KasKu
              </span>
            </button>

            {/* Single Live Clock cleanly visible in top header on both mobile & desktop */}
            <div className="flex items-center gap-2.5 min-w-0">
              <h1 className="hidden sm:block text-[18px] sm:text-[20px] font-bold leading-tight text-[var(--ink-primary)] m-0 whitespace-nowrap shrink-0">
                {pageTitle}
              </h1>
              <LiveClock />
            </div>
          </div>

          {/* Right: Search, Period Pill, Lang, Theme, Bell (dot), Privacy Square, + Catat, Avatar */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Search Input */}
            <form onSubmit={handleSearch} noValidate className="hidden xl:flex items-center relative w-[200px] focus-within:w-[244px] transition-[width] duration-200 ease-out">
              <label htmlFor="top-nav-search" className="sr-only">
                {bi('Cari transaksi', 'Search transactions')}
              </label>
              <input
                id="top-nav-search"
                type="search"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder={bi('Cari transaksi', 'Search transactions')}
                className="w-full h-[38px] rounded-[8px] bg-[var(--bg-surface)] border border-[var(--border-strong)] pl-3 pr-9 text-[13px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] transition-colors focus:outline-none focus:border-[var(--accent-primary)] focus:ring-2 focus:ring-[var(--accent-primary)]/15"
              />
              <button
                type="submit"
                aria-label={bi('Jalankan pencarian', 'Run search')}
                className="absolute right-1.5 w-7 h-7 flex items-center justify-center bg-transparent border-0 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer transition-colors"
              >
                <Search size={15} aria-hidden="true" />
              </button>
            </form>

            {/* Custom Branded Month Selector Pill (also compact on mobile) */}
            <div>
              <MonthPicker
                id="top-nav-month"
                value={month}
                onChange={onMonthChange}
                variant="pill"
                align="right"
                compactMobile
                ariaLabel={bi('Pilih bulan laporan', 'Select report month')}
              />
            </div>

            {/* Language Toggle Button (ID / EN) */}
            <button
              type="button"
              onClick={(e) => toggleLang(e)}
              className="hidden sm:inline-flex icon-square-btn w-auto px-2.5 text-[12px] font-bold tracking-wide overflow-hidden"
              title={bi('Ganti bahasa ke English', 'Switch language to Bahasa Indonesia')}
              aria-label={bi('Ganti bahasa ke English', 'Switch language to Bahasa Indonesia')}
            >
              <span key={lang} className="kasku-icon-swap">
                {lang.toUpperCase()}
              </span>
            </button>

            {/* Notification Bell Square Button with unread dot */}
            <div className="relative" ref={bellRef}>
              <button
                type="button"
                className="icon-square-btn"
                onClick={() => setBellOpen((v) => !v)}
                aria-expanded={bellOpen}
                aria-label={bi('Notifikasi & pengingat', 'Notifications & alerts')}
                title={bi('Notifikasi & pengingat', 'Notifications & alerts')}
              >
                <Bell size={17} strokeWidth={1.8} aria-hidden="true" />
                {alerts.length > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute top-[7px] right-[8px] w-2 h-2 rounded-full bg-[var(--neg-bar)] ring-2 ring-[var(--bg-surface)]"
                  />
                )}
              </button>
            </div>

            {/* Privacy Eye Square Button */}
            <button
              type="button"
              className="hidden sm:inline-flex icon-square-btn"
              onClick={onTogglePrivacy}
              aria-pressed={privacyMode}
              title={privacyMode ? bi('Tampilkan nominal', 'Show amounts') : bi('Sembunyikan nominal', 'Hide amounts')}
              aria-label={privacyMode ? bi('Tampilkan nominal', 'Show amounts') : bi('Sembunyikan nominal', 'Hide amounts')}
            >
              {privacyMode ? <EyeOff size={17} strokeWidth={1.8} aria-hidden="true" /> : <Eye size={17} strokeWidth={1.8} aria-hidden="true" />}
            </button>

            {/* Primary + Catat button (desktop) */}
            <button
              type="button"
              className="hidden sm:inline-flex btn btn-primary"
              onClick={onOpenNewTx}
            >
              <Plus size={16} aria-hidden="true" />
              <span>{bi('Catat', 'Add')}</span>
            </button>

            {/* Circular Avatar (visible on both mobile and desktop for direct Settings access) */}
            <button
              type="button"
              onClick={() => navigate('settings')}
              title={bi('Pengaturan profil', 'Profile settings')}
              aria-label={bi('Pengaturan profil', 'Profile settings')}
              className="flex w-[36px] h-[36px] sm:w-[38px] sm:h-[38px] rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-bold text-[13px] items-center justify-center border border-[var(--border-hairline)] hover:opacity-90 cursor-pointer shrink-0 transition-opacity"
            >
              {user.name.slice(0, 1).toUpperCase()}
            </button>
          </div>
          {/* Slim top scroll progress bar (GPU scaleX, zero React rerenders) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-transparent overflow-hidden"
          >
            <div
              ref={topBarRef}
              className="h-full w-full bg-[var(--accent-primary)] origin-left transition-opacity duration-150"
              style={{ transform: 'scaleX(0)', opacity: 0 }}
            />
          </div>
        </header>

        {/* Mobile & Tablet Portrait Left Slide-In Menu Drawer (< lg) */}
        {drawerOpen && (
          <div
            data-kasku-overlay-open="true"
            className="kasku-backdrop-enter kasku-overlay-backdrop lg:hidden fixed inset-0 z-40 flex"
            onClick={() => {
              setDrawerOpen(false)
              mobileMenuBtnRef.current?.focus()
            }}
          >
            <nav
              role="dialog"
              aria-modal="true"
              aria-label={bi('Menu mobile', 'Mobile menu')}
              className="kasku-side-drawer-enter kasku-glass-overlay w-[min(312px,86vw)] h-dvh border-r border-[var(--border-hairline)] flex flex-col overflow-hidden overscroll-contain"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="pt-[max(1rem,env(safe-area-inset-top))] px-4 pb-3 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => navigate('overview')}
                  className="flex items-center gap-2.5 min-w-0 bg-transparent border-0 p-0 cursor-pointer text-left"
                >
                  <KasKuLogo size={30} />
                  <span className="font-bold text-[18px] leading-none tracking-[-0.03em] text-[var(--ink-primary)]">
                    KasKu
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false)
                    mobileMenuBtnRef.current?.focus()
                  }}
                  aria-label={bi('Tutup menu', 'Close menu')}
                  className="w-11 h-11 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] text-[var(--ink-secondary)] border-0 inline-flex items-center justify-center cursor-pointer transition-colors shrink-0"
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-3.5 space-y-1">
              <form onSubmit={(e) => { handleSearch(e); setDrawerOpen(false) }} noValidate className="mb-3 relative">
                <label htmlFor="mobile-nav-search" className="sr-only">{bi('Cari transaksi', 'Search transactions')}</label>
                <input
                  id="mobile-nav-search"
                  type="search"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder={bi('Cari transaksi', 'Search transactions')}
                  className="input-field pr-9"
                />
                <Search size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] pointer-events-none" aria-hidden="true" />
              </form>

              {/* Mobile Quick Toggles: Language, Privacy, Tour (theme lives in Settings) */}
              <div className={`grid ${onStartTour ? 'grid-cols-3' : 'grid-cols-2'} gap-2 pb-3 mb-2 border-b border-[var(--border-hairline)]`}>
                <button
                  type="button"
                  className="btn btn-secondary text-xs px-2"
                  aria-label={bi('Ganti bahasa ke English', 'Switch language to Bahasa Indonesia')}
                  onClick={(e) => toggleLang(e)}
                >
                  <Languages size={14} aria-hidden="true" />
                  <span key={lang} className="kasku-icon-swap font-bold">
                    {lang.toUpperCase()}
                  </span>
                </button>
                <button type="button" className="btn btn-secondary text-xs px-2" onClick={onTogglePrivacy}>
                  {privacyMode ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
                  <span>{privacyMode ? bi('Tampil', 'Show') : bi('Privasi', 'Hide')}</span>
                </button>
                {onStartTour && (
                  <button
                    type="button"
                    className="btn btn-secondary text-xs px-2"
                    onClick={() => {
                      setDrawerOpen(false)
                      onStartTour()
                    }}
                  >
                    <HelpCircle size={14} aria-hidden="true" />
                    <span>{bi('Tur', 'Tour')}</span>
                  </button>
                )}
              </div>

              {[
                { id: 'overview' as PageRoute, label: 'Overview', Icon: LayoutDashboard },
                { id: 'transactions' as PageRoute, label: bi('Transaksi', 'Transactions'), Icon: ArrowLeftRight },
                { id: 'accounts' as PageRoute, label: bi('Dompet & Kurs', 'Wallets & FX'), Icon: Wallet },
                { id: 'categories' as PageRoute, label: bi('Kategori', 'Categories'), Icon: Tags },
                { id: 'reports' as PageRoute, label: bi('Laporan', 'Reports'), Icon: BarChart3 },
                { id: 'budgets' as PageRoute, label: bi('Anggaran', 'Budgets'), Icon: Target },
                { id: 'recurring' as PageRoute, label: bi('Tagihan Rutin', 'Recurring'), Icon: Repeat },
                { id: 'debts' as PageRoute, label: bi('Utang & Piutang', 'Debts & Splits'), Icon: CreditCard },
                { id: 'cooling' as PageRoute, label: bi('Tunggu 48 Jam', '48h Pause'), Icon: Clock },
                { id: 'ai' as PageRoute, label: bi('Asisten AI', 'AI Assistant'), Icon: Sparkles },
                { id: 'learn' as PageRoute, label: bi('Lab Praktik', 'Practice Lab'), Icon: BookOpen },
                { id: 'manual' as PageRoute, label: bi('Manual Book', 'Manual Book'), Icon: BookMarked },
                ...(user.is_admin
                  ? [{ id: 'admin' as PageRoute, label: bi('Portal Admin', 'Admin Portal'), Icon: ShieldCheck }]
                  : []),
                { id: 'settings' as PageRoute, label: bi('Pengaturan', 'Settings'), Icon: Settings },
              ].map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  className="nav-link"
                  aria-current={route === id ? 'page' : undefined}
                  onClick={() => navigate(id)}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon size={18} aria-hidden="true" />
                    <span>{label}</span>
                  </span>
                </button>
              ))}
              </div>
              <div className="shrink-0 pt-3 px-4 pb-[max(0.85rem,env(safe-area-inset-bottom))] border-t border-[var(--border-hairline)] flex items-center justify-between gap-2 bg-[var(--bg-shell)]">
                <span className="text-xs text-[var(--ink-secondary)] truncate">{user.email}</span>
                <button type="button" className="btn btn-secondary shrink-0" onClick={onLogout}>
                  <LogOut size={15} /> {bi('Keluar', 'Sign out')}
                </button>
              </div>
            </nav>
          </div>
        )}

        {/* Scrollable Main Area — airy non-full-bleed mobile gutters (20px sides & top) */}
        <main id="main-content" ref={mainRef} tabIndex={-1} className="flex-1 md:overflow-y-auto pb-44 md:pb-24 focus:outline-none relative z-10">
          <div
            key={route}
            className="kasku-page-enter max-w-[1360px] mx-auto px-5 sm:px-7 pt-5 pb-6 sm:py-6"
          >
            {/* Full-width page title on mobile (< sm) so header toolbar stays airy */}
            {route !== 'overview' && (
              <div className="sm:hidden mb-4">
                <h1 className="text-[22px] font-bold leading-tight text-[var(--ink-primary)] m-0 truncate">
                  {pageTitle}
                </h1>
              </div>
            )}
            {children}
          </div>

          {/* Interactive KasKu custom right-edge scroll rail (replaces native browser scrollbar) */}
          <div
            ref={railWrapRef}
            title={bi('Geser untuk scroll halaman', 'Drag to scroll page')}
            className="hidden md:flex fixed right-1.5 top-1/2 -translate-y-1/2 flex-col items-center gap-2 z-20 select-none transition-opacity duration-180"
            style={{ opacity: 0, pointerEvents: 'none' }}
          >
            <span
              ref={pctTextRef}
              className="text-[10px] font-mono-num font-bold px-1.5 py-0.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xs text-[var(--ink-muted)] transition-colors duration-150 pointer-events-none"
            >
              0%
            </span>
            <div
              ref={railTrackRef}
              role="presentation"
              onPointerDown={(e) => {
                draggingRailRef.current = true
                e.currentTarget.setPointerCapture(e.pointerId)
                scrollToRailClientY(e.clientY)
                if (railWrapRef.current) railWrapRef.current.style.opacity = '1'
              }}
              onPointerMove={(e) => {
                if (!draggingRailRef.current) return
                scrollToRailClientY(e.clientY)
              }}
              onPointerUp={(e) => {
                if (draggingRailRef.current) {
                  draggingRailRef.current = false
                  e.currentTarget.releasePointerCapture(e.pointerId)
                }
              }}
              onPointerCancel={() => {
                draggingRailRef.current = false
              }}
              className="w-[16px] h-[124px] flex justify-center items-stretch cursor-ns-resize py-0"
            >
              <div className="w-[7px] h-full rounded-full bg-[var(--border-strong)]/70 p-[1px] overflow-hidden hover:bg-[var(--border-strong)] transition-colors">
                <div
                  ref={railFillRef}
                  className="w-full h-full rounded-full bg-[var(--accent-primary)] origin-top"
                  style={{ transform: 'scaleY(0)' }}
                />
              </div>
            </div>
          </div>
        </main>

        {/* Unified Responsive Bottom-Right Floating Utility Cluster: Scroll-to-Top (↑) + Guided Tour (?) + Floating AI */}
        <div className="fixed right-5 bottom-[calc(94px+env(safe-area-inset-bottom,0px))] md:right-5 md:bottom-5 z-30 flex items-center gap-2">
          {showScrollTop && (
            <button
              type="button"
              onClick={scrollToTop}
              aria-label={bi('Kembali ke atas', 'Scroll to top')}
              title={bi('Ke atas', 'Back to top')}
              className={`kasku-popover-up kasku-glass-chrome inline-flex h-10 rounded-full bg-[var(--glass-bg-strong)] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] items-center justify-center gap-1 border border-[var(--glass-border-outer)] shadow-[var(--shadow-float)] cursor-pointer hover:scale-105 active:scale-95 transition-[transform,opacity] duration-150 ${
                nearBottom ? 'px-3 md:px-0 md:w-10 kasku-bottom-bounce' : 'w-10'
              }`}
            >
              {nearBottom && (
                <span className="md:hidden text-[11px] font-semibold whitespace-nowrap">
                  {bi('Ke atas', 'Top')}
                </span>
              )}
              <ArrowUp size={16} aria-hidden="true" />
            </button>
          )}
          {onStartTour && (
            <button
              type="button"
              data-tour="tour-trigger"
              onClick={onStartTour}
              aria-label={bi('Mulai tur panduan', 'Start quick tour')}
              title={bi('Tur panduan', 'Quick tour')}
              className="kasku-glass-chrome inline-flex w-10 h-10 rounded-full bg-[var(--glass-bg-strong)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] items-center justify-center border border-[var(--glass-border-outer)] shadow-[var(--shadow-float)] cursor-pointer hover:scale-105 active:scale-95 transition-transform"
            >
              <HelpCircle size={17} strokeWidth={1.9} aria-hidden="true" />
            </button>
          )}
          {floatingAiSlot}
        </div>
      </div>

      {/* Compact 13-Feature Mobile Frosted Bottom Hub Sheet */}
      {mobileHubTab && (
        <div
          data-kasku-overlay-open="true"
          className="kasku-backdrop-enter kasku-overlay-backdrop md:hidden fixed inset-0 z-30"
          onClick={() => setMobileHubTab(null)}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label={bi('Pusat fitur KasKu', 'KasKu feature hub')}
            onClick={(e) => e.stopPropagation()}
            className="kasku-popover-up kasku-glass-overlay fixed bottom-[calc(88px+env(safe-area-inset-bottom))] inset-x-5 z-40 max-w-[420px] mx-auto max-h-[72dvh] flex flex-col overflow-hidden rounded-[26px] border-[var(--glass-border)]"
          >
            {/* Sheet Header: Quick Category Switcher + Close */}
            <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 pt-3 pb-2.5 border-b border-[var(--border-hairline)]">
              <div className="min-w-0 flex-1 overflow-x-auto">
                <GlidingTabs
                  variant="compact"
                  ariaLabel={bi('Kategori menu', 'Menu categories')}
                  value={mobileHubTab}
                  onChange={(id) => setMobileHubTab(id)}
                  items={[
                    { id: 'finance', label: bi('Keuangan', 'Finance') },
                    { id: 'plan', label: bi('Rencana', 'Plan') },
                    { id: 'tools', label: bi('Alat', 'Tools') },
                    { id: 'all', label: bi(`Semua ${totalFeatureCount}`, `All ${totalFeatureCount}`) },
                  ]}
                />
              </div>
              <button
                type="button"
                onClick={() => setMobileHubTab(null)}
                aria-label={bi('Tutup menu', 'Close menu')}
                className="w-8 h-8 rounded-full bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] border-0 inline-flex items-center justify-center cursor-pointer shrink-0"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>

            {/* Sheet Body */}
            <div className="flex-1 overflow-y-auto overscroll-contain p-3.5">
              {mobileHubTab !== 'all' ? (
                <div className="grid grid-cols-2 gap-2.5">
                  {(mobileHubTab === 'finance' ? financeItems : mobileHubTab === 'plan' ? planItems : toolItems).map((item) => {
                    const active = route === item.id
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigate(item.id)}
                        aria-current={active ? 'page' : undefined}
                        className={`kasku-card-spring rounded-[18px] p-3.5 text-left flex flex-col gap-2.5 border cursor-pointer transition-colors ${
                          active
                            ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)]/45 text-[var(--ink-primary)]'
                            : 'bg-[var(--bg-subtle)]/75 border-[var(--border-hairline)] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle-hover)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`w-9 h-9 rounded-[12px] inline-flex items-center justify-center shrink-0 ${
                              active
                                ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]'
                                : 'bg-[var(--bg-surface)] text-[var(--accent-primary)] border border-[var(--border-hairline)]'
                            }`}
                          >
                            <item.Icon size={17} aria-hidden="true" />
                          </span>
                          {item.badge !== undefined && (
                            <span
                              className={`text-[10.5px] font-bold font-mono-num px-1.5 py-0.5 rounded-full leading-none ${
                                item.tone === 'neg'
                                  ? 'bg-[var(--neg-bg)] text-[var(--neg-text)]'
                                  : item.tone === 'warn'
                                  ? 'bg-[var(--warn-bg)] text-[var(--warn-text)]'
                                  : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border border-[var(--border-hairline)]'
                              }`}
                            >
                              {item.badge}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13px] font-bold leading-tight truncate">{item.label}</div>
                          <div className="text-[11px] text-[var(--ink-muted)] mt-0.5 truncate">{item.hint}</div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <div className="flex flex-col gap-3.5">
                  {/* Compact inline transaction search */}
                  <form
                    onSubmit={(e) => {
                      handleSearch(e)
                      setMobileHubTab(null)
                    }}
                    noValidate
                    className="relative"
                  >
                    <label htmlFor="hub-search" className="sr-only">{bi('Cari transaksi', 'Search transactions')}</label>
                    <input
                      id="hub-search"
                      type="search"
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                      placeholder={bi('Cari transaksi...', 'Search transactions...')}
                      className="input-field !min-h-[38px] !py-1.5 !text-[12.5px] pr-9 rounded-full"
                    />
                    <Search size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] pointer-events-none" aria-hidden="true" />
                  </form>

                  {/* Quick Overview pill so literally all 13 features are visible in one place */}
                  <button
                    type="button"
                    onClick={() => navigate('overview')}
                    aria-current={route === 'overview' ? 'page' : undefined}
                    className={`w-full rounded-[14px] px-3 py-2 flex items-center justify-between gap-2 border cursor-pointer transition-colors ${
                      route === 'overview'
                        ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)]/45 text-[var(--accent-primary)]'
                        : 'bg-[var(--bg-subtle)]/75 border-[var(--border-hairline)] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle-hover)]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 text-[12.5px] font-bold">
                      <LayoutDashboard size={16} aria-hidden="true" />
                      <span>Overview / {bi('Beranda', 'Home')}</span>
                    </span>
                    <ChevronRight size={14} className="opacity-65" aria-hidden="true" />
                  </button>

                  {[
                    { key: 'fin', title: bi('Keuangan', 'Finance'), items: financeItems },
                    { key: 'plan', title: bi('Perencanaan', 'Planning'), items: planItems },
                    { key: 'tools', title: bi('Alat & Akun', 'Tools & Account'), items: toolItems },
                  ].map((group) => (
                    <div key={group.key} className="flex flex-col gap-1.5">
                      <div className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-[var(--ink-muted)] px-1">
                        {group.title}
                      </div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {group.items.map((item) => {
                          const active = route === item.id
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => navigate(item.id)}
                              aria-current={active ? 'page' : undefined}
                              className={`kasku-card-spring relative rounded-[14px] px-1 py-2 min-h-[68px] flex flex-col items-center justify-center gap-1.5 border cursor-pointer transition-colors ${
                                active
                                  ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)]/45 text-[var(--accent-primary)]'
                                  : 'bg-[var(--bg-subtle)]/65 border-[var(--border-hairline)] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle-hover)]'
                              }`}
                            >
                              {item.badge !== undefined && (
                                <span
                                  aria-hidden="true"
                                  className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ${
                                    item.tone === 'neg'
                                      ? 'bg-[var(--neg-bar)]'
                                      : item.tone === 'warn'
                                      ? 'bg-[var(--warn-bar)]'
                                      : 'bg-[var(--accent-primary)]'
                                  }`}
                                />
                              )}
                              <item.Icon size={17} strokeWidth={active ? 2.2 : 1.9} aria-hidden="true" />
                              <span className="text-[10.5px] font-semibold leading-tight text-center truncate w-full px-0.5">
                                {item.short}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Security & Utility Footer Strip */}
            <div className="shrink-0 px-3.5 py-2.5 border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)]/50 flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-[var(--ink-muted)] min-w-0 truncate">
                <Lock size={12} className="text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {user.is_demo
                    ? bi('Sesi Demo', 'Demo Session')
                    : bi('Sesi Terlindungi', 'Protected Session')}
                </span>
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={onTogglePrivacy}
                  aria-pressed={privacyMode}
                  aria-label={privacyMode ? bi('Tampilkan nominal', 'Show amounts') : bi('Mode privasi', 'Privacy mode')}
                  title={privacyMode ? bi('Tampilkan nominal', 'Show amounts') : bi('Mode privasi', 'Privacy mode')}
                  className={`h-8 px-2 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    privacyMode
                      ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] border-[var(--accent-primary)]/40'
                      : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-hairline)]'
                  }`}
                >
                  {privacyMode ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
                  <span>{privacyMode ? bi('Buka', 'Show') : bi('Blur', 'Hide')}</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => toggleLang(e)}
                  aria-label={bi('Ganti bahasa', 'Switch language')}
                  className="h-8 px-2 rounded-full bg-[var(--bg-surface)] text-[var(--ink-secondary)] border border-[var(--border-hairline)] text-[11px] font-bold cursor-pointer"
                >
                  {lang.toUpperCase()}
                </button>
                {onStartTour && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileHubTab(null)
                      onStartTour()
                    }}
                    aria-label={bi('Mulai tur panduan', 'Start quick tour')}
                    className="w-8 h-8 rounded-full bg-[var(--bg-surface)] text-[var(--ink-secondary)] border border-[var(--border-hairline)] inline-flex items-center justify-center cursor-pointer"
                  >
                    <HelpCircle size={14} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMobileHubTab(null)
                    onLogout()
                  }}
                  aria-label={bi('Keluar akun', 'Sign out')}
                  className="w-8 h-8 rounded-full bg-[var(--neg-bg)] text-[var(--neg-text)] border border-[var(--neg-border)] inline-flex items-center justify-center cursor-pointer"
                >
                  <LogOut size={13} aria-hidden="true" />
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Airy Non-Full-Bleed Frosted Pill Mobile Bottom Dock — 5-Pillar Smart Hub (all 13 features) */}
      <nav
        aria-label={bi('Navigasi bawah', 'Bottom navigation')}
        className="kasku-glass-chrome md:hidden fixed bottom-[max(1rem,env(safe-area-inset-bottom))] inset-x-5 z-40 max-w-[420px] mx-auto rounded-[28px] bg-[var(--dock-bg)] border border-[var(--glass-border)] shadow-[var(--shadow-float),var(--glass-highlight)] px-2 py-1.5 grid grid-cols-5 items-center gap-0.5"
      >
        {/* Slot 1: Home */}
        <button
          type="button"
          onClick={() => navigate('overview')}
          aria-current={route === 'overview' && !mobileHubTab ? 'page' : undefined}
          className={`flex flex-col items-center justify-center min-h-[46px] rounded-[20px] text-[10.5px] font-semibold gap-0.5 cursor-pointer border-0 active:scale-[0.94] transition-all duration-150 ${
            route === 'overview' && !mobileHubTab
              ? 'text-[var(--accent-primary)] bg-[var(--accent-primary-soft)]'
              : 'text-[var(--ink-muted)] bg-transparent'
          }`}
        >
          <LayoutDashboard size={18} strokeWidth={route === 'overview' && !mobileHubTab ? 2.2 : 1.9} aria-hidden="true" />
          <span className="leading-none">Home</span>
        </button>

        {/* Slot 2: Keuangan (4 features) */}
        <button
          type="button"
          aria-expanded={mobileHubTab === 'finance'}
          onClick={() => setMobileHubTab((t) => (t === 'finance' ? null : 'finance'))}
          className={`flex flex-col items-center justify-center min-h-[46px] rounded-[20px] text-[10.5px] font-semibold gap-0.5 cursor-pointer border-0 active:scale-[0.94] transition-all duration-150 ${
            mobileHubTab === 'finance' || (inFin && !mobileHubTab)
              ? 'text-[var(--accent-primary)] bg-[var(--accent-primary-soft)]'
              : 'text-[var(--ink-muted)] bg-transparent'
          }`}
        >
          <Wallet size={18} strokeWidth={mobileHubTab === 'finance' || inFin ? 2.2 : 1.9} aria-hidden="true" />
          <span className="leading-none">{bi('Keuangan', 'Finance')}</span>
        </button>

        {/* Slot 3: Center Quick Capture (+) */}
        <div className="flex items-center justify-center">
          <button
            type="button"
            data-tour="mob-plus-btn"
            onClick={() => {
              setMobileHubTab(null)
              onOpenQuickCapture()
            }}
            aria-label={bi('Catat cepat atau tanya AI', 'Quick add or ask AI')}
            className="kasku-card-spring -mt-4 w-[52px] h-[52px] rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] flex items-center justify-center shadow-[0_12px_26px_rgba(10,38,30,0.28)] border-[3px] border-[var(--bg-canvas)] cursor-pointer active:scale-95"
          >
            <Plus size={23} strokeWidth={2.5} />
          </button>
        </div>

        {/* Slot 4: Rencana (4 features) */}
        <button
          type="button"
          aria-expanded={mobileHubTab === 'plan'}
          onClick={() => setMobileHubTab((t) => (t === 'plan' ? null : 'plan'))}
          className={`relative flex flex-col items-center justify-center min-h-[46px] rounded-[20px] text-[10.5px] font-semibold gap-0.5 cursor-pointer border-0 active:scale-[0.94] transition-all duration-150 ${
            mobileHubTab === 'plan' || (inPlan && !mobileHubTab)
              ? 'text-[var(--accent-primary)] bg-[var(--accent-primary-soft)]'
              : 'text-[var(--ink-muted)] bg-transparent'
          }`}
        >
          {planAlertTotal > 0 && (
            <span
              aria-hidden="true"
              className="absolute top-2 right-3 w-1.5 h-1.5 rounded-full bg-[var(--warn-bar)]"
            />
          )}
          <Target size={18} strokeWidth={mobileHubTab === 'plan' || inPlan ? 2.2 : 1.9} aria-hidden="true" />
          <span className="leading-none">{bi('Rencana', 'Plan')}</span>
        </button>

        {/* Slot 5: Menu Hub (Semua 13 fitur) */}
        <button
          type="button"
          data-tour="mob-menu-btn"
          aria-expanded={mobileHubTab === 'all' || mobileHubTab === 'tools'}
          onClick={() => setMobileHubTab((t) => (t === 'all' || t === 'tools' ? null : 'all'))}
          className={`flex flex-col items-center justify-center min-h-[46px] rounded-[20px] text-[10.5px] font-semibold gap-0.5 cursor-pointer border-0 active:scale-[0.94] transition-all duration-150 ${
            mobileHubTab === 'all' || mobileHubTab === 'tools' || (inTools && !mobileHubTab)
              ? 'text-[var(--accent-primary)] bg-[var(--accent-primary-soft)]'
              : 'text-[var(--ink-muted)] bg-transparent'
          }`}
        >
          <LayoutGrid size={18} strokeWidth={mobileHubTab === 'all' || mobileHubTab === 'tools' || inTools ? 2.2 : 1.9} aria-hidden="true" />
          <span className="leading-none">Menu</span>
        </button>
      </nav>
      {bellOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              className="kasku-backdrop-enter kasku-overlay-backdrop fixed inset-0 z-50"
              onClick={() => setBellOpen(false)}
              aria-hidden="true"
            />
            <div
              ref={bellPanelRef}
              role="dialog"
              aria-modal="true"
              data-kasku-overlay-open="true"
              aria-label={bi('Daftar notifikasi', 'Notifications list')}
              onClick={(e) => e.stopPropagation()}
              className="kasku-popover-enter kasku-glass-overlay fixed z-50 rounded-[22px] p-3.5 border-[var(--border-strong)]"
              style={
                bellAnchor.isMobile
                  ? { top: bellAnchor.top, left: 16, right: 16, maxWidth: 360, marginInline: 'auto', transformOrigin: 'top right' }
                  : { top: bellAnchor.top, right: bellAnchor.right, width: 336, transformOrigin: 'top right' }
              }
            >
              <div className="flex items-center justify-between px-1 pb-2 mb-2 border-b border-[var(--border-hairline)]">
                <span className="text-[13px] font-bold text-[var(--ink-primary)]">
                  {bi('Pengingat', 'Alerts')} ({alerts.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setBellOpen(false)
                    bellRef.current?.querySelector('button')?.focus()
                  }}
                  className="text-xs min-h-[36px] px-2 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] bg-transparent border-0 cursor-pointer"
                >
                  {bi('Tutup', 'Close')}
                </button>
              </div>
              {alerts.length === 0 ? (
                <p className="text-xs text-[var(--ink-muted)] px-1 py-3 m-0">
                  {bi('Aman, belum ada pengingat baru.', 'All clear, no new alerts.')}
                </p>
              ) : (
                <ul className="list-none p-0 m-0 space-y-1.5 max-h-[260px] overflow-y-auto">
                  {alerts.map((al) => (
                    <li key={al.id}>
                      <button
                        type="button"
                        onClick={() => navigate(al.target)}
                        className="w-full text-left p-2.5 rounded-[12px] bg-[var(--bg-subtle)]/90 hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-hairline)] cursor-pointer transition-colors"
                      >
                        <div
                          className={`text-xs font-bold ${
                            al.tone === 'neg'
                              ? 'text-[var(--neg-text)]'
                              : al.tone === 'warn'
                              ? 'text-[var(--warn-text)]'
                              : 'text-[var(--accent-primary)]'
                          }`}
                        >
                          {al.title}
                        </div>
                        <div className="text-[11px] text-[var(--ink-secondary)] mt-0.5 leading-snug">
                          {al.detail}
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>,
          document.body,
        )}
    </div>
  )
}
