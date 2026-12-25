import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { X, MessageSquare, PencilLine } from 'lucide-react'
import { ApiError, api } from './lib/api'
import { currentMonth, getBucketMeta } from './lib/format'
import { getRouteTitles, usePreferences } from './lib/preferences'
import { useToast } from './lib/toast'
import { buildAppUrl, buildUnauthUrl, parseAppUrl, type DashSection, type UnauthRoute } from './lib/routing'
import { isTypingTarget } from './lib/shortcuts'
import type {
  Account,
  BucketKey,
  BudgetItem,
  Category,
  CoolingItem,
  DebtItem,
  DebtSummary,
  ExchangeRate,
  InsightsResponse,
  PageRoute,
  ReceivableItem,
  ReceivableSummary,
  RecurringRule,
  SummaryResponse,
  Transaction,
  User,
} from './types'
import { AppShell, type ShellAlertItem } from './components/AppShell'
import type { TxDraftInitial } from './components/TransactionSheet'
import { KasKuLoadingScreen } from './components/KasKuLoadingScreen'
import { PasswordStrengthMeter } from './components/ui/PasswordStrengthMeter'

function lazyNamed<T extends Record<string, any>, K extends keyof T>(
  loader: () => Promise<T>,
  key: K,
) {
  return lazy(() => loader().then((m) => ({ default: m[key] })))
}

const TransactionSheet = lazyNamed(() => import('./components/TransactionSheet'), 'TransactionSheet')
const AiPromptBar = lazyNamed(() => import('./components/AiPromptBar'), 'AiPromptBar')
const FloatingAiWidget = lazyNamed(() => import('./components/FloatingAiWidget'), 'FloatingAiWidget')
const WeeklyCheckinDialog = lazyNamed(() => import('./components/WeeklyCheckinDialog'), 'WeeklyCheckinDialog')
const OnboardingWizard = lazyNamed(() => import('./components/OnboardingWizard'), 'OnboardingWizard')
const GuidedTour = lazyNamed(() => import('./components/GuidedTour'), 'GuidedTour')

const LandingPage = lazyNamed(() => import('./pages/LandingPage'), 'LandingPage')
const LoginPage = lazyNamed(() => import('./pages/LoginPage'), 'LoginPage')
const RegisterPage = lazyNamed(() => import('./pages/RegisterPage'), 'RegisterPage')
const AdminLoginPage = lazyNamed(() => import('./pages/AdminLoginPage'), 'AdminLoginPage')
const DashboardPage = lazyNamed(() => import('./pages/DashboardPage'), 'DashboardPage')
const TransactionsPage = lazyNamed(() => import('./pages/TransactionsPage'), 'TransactionsPage')
const AccountsPage = lazyNamed(() => import('./pages/AccountsPage'), 'AccountsPage')
const BudgetsPage = lazyNamed(() => import('./pages/BudgetsPage'), 'BudgetsPage')
const RecurringPage = lazyNamed(() => import('./pages/RecurringPage'), 'RecurringPage')
const DebtsPage = lazyNamed(() => import('./pages/DebtsPage'), 'DebtsPage')
const CoolingPage = lazyNamed(() => import('./pages/CoolingPage'), 'CoolingPage')
const CategoriesPage = lazyNamed(() => import('./pages/CategoriesPage'), 'CategoriesPage')
const ReportsPage = lazyNamed(() => import('./pages/ReportsPage'), 'ReportsPage')
const AiAssistantPage = lazyNamed(() => import('./pages/AiAssistantPage'), 'AiAssistantPage')
const LearnPage = lazyNamed(() => import('./pages/LearnPage'), 'LearnPage')
const ManualPage = lazyNamed(() => import('./pages/ManualPage'), 'ManualPage')
const AdminPage = lazyNamed(() => import('./pages/AdminPage'), 'AdminPage')
const SettingsPage = lazyNamed(() => import('./pages/SettingsPage'), 'SettingsPage')

interface BootstrapResponse {
  accounts: { accounts: Account[] }
  categories: { categories: Category[] }
  transactions: { transactions: Transaction[]; total_count: number }
  summary: SummaryResponse
  budgets: { buckets: BudgetItem[]; category_caps: BudgetItem[] }
  recurring: { rules: RecurringRule[]; total_essential_monthly_minor: number; total_cuttable_monthly_minor: number }
  cooling: { items: CoolingItem[]; total_saved_minor: number }
  debts: { debts: DebtItem[]; summary: DebtSummary }
  receivables: { receivables: ReceivableItem[]; summary: ReceivableSummary }
}

function PageChunkFallback() {
  return (
    <div className="space-y-4 py-2" aria-busy="true" aria-label="Memuat halaman">
      <div className="surface-card p-6 space-y-3 animate-pulse">
        <div className="h-6 w-48 rounded-lg bg-[var(--border-hairline)]" />
        <div className="h-4 w-72 max-w-full rounded-md bg-[var(--border-hairline)] opacity-70" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="surface-card p-5 h-32 animate-pulse" />
        <div className="surface-card p-5 h-32 animate-pulse" />
        <div className="surface-card p-5 h-32 hidden lg:block animate-pulse" />
      </div>
    </div>
  )
}

type PublicView = UnauthRoute

function readPublicViewFromPath(): PublicView {
  const parsed = parseAppUrl(window.location.pathname)
  return parsed.unauth || 'landing'
}

export function App() {
  const { lang, bi } = usePreferences()
  const toast = useToast()
  const routeTitles = useMemo(() => getRouteTitles(lang), [lang])
  const initialParsed = useMemo(() => parseAppUrl(window.location.pathname), [])
  const [user, setUser] = useState<User | null>(null)
  const [geminiEnabled, setGeminiEnabled] = useState(false)
  const [geminiSource, setGeminiSource] = useState<'user' | 'env' | 'shared' | 'none'>('none')
  const [geminiKeyHint, setGeminiKeyHint] = useState<string | null>(null)
  const [authChecked, setAuthChecked] = useState(false)
  const [publicView, setPublicView] = useState<PublicView>(readPublicViewFromPath)
  const [prefillEmail, setPrefillEmail] = useState('')
  const [prefillInvite, setPrefillInvite] = useState('')
  const [replayOnboarding, setReplayOnboarding] = useState(false)
  const [aiInitialPrompt, setAiInitialPrompt] = useState('')
  const [route, setRoute] = useState<PageRoute>(() => initialParsed.route || 'overview')
  const [dashSection, setDashSection] = useState<DashSection>(() => initialParsed.dashSection || 'overview')
  const [bucketFilter, setBucketFilter] = useState<BucketKey | ''>('')
  const [navSearchQuery, setNavSearchQuery] = useState('')
  const [month, setMonth] = useState(currentMonth())
  const autoMonthRef = useRef(currentMonth())
  const manualMonthRef = useRef(false)

  const handleMonthChange = useCallback((nextM: string) => {
    manualMonthRef.current = nextM !== currentMonth()
    setMonth(nextM)
  }, [])

  // Automatic month rollover (updates from Desember -> Januari seamlessly when month changes)
  useEffect(() => {
    const checkRollover = () => {
      const latest = currentMonth()
      if (latest !== autoMonthRef.current) {
        autoMonthRef.current = latest
        if (!manualMonthRef.current) {
          setMonth(latest)
        }
      }
    }
    const id = window.setInterval(checkRollover, 60_000)
    const onFocus = () => checkRollover()
    const onVis = () => {
      if (document.visibilityState === 'visible') checkRollover()
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.clearInterval(id)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [])
  const [privacyMode, setPrivacyMode] = useState(() => {
    try {
      return localStorage.getItem('kasku_privacy') === '1'
    } catch {
      return false
    }
  })
  const [checkinStreak, setCheckinStreak] = useState(0)
  const [loadError, setLoadError] = useState('')
  const [loadingData, setLoadingData] = useState(false)
  const [sessionAiUsed, setSessionAiUsed] = useState(0)
  const [sessionAiLimit, setSessionAiLimit] = useState(50)

  const [accounts, setAccounts] = useState<Account[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [txTotal, setTxTotal] = useState(0)
  const [summary, setSummary] = useState<SummaryResponse | null>(null)
  const [bucketBudgets, setBucketBudgets] = useState<BudgetItem[]>([])
  const [categoryCaps, setCategoryCaps] = useState<BudgetItem[]>([])
  const [recurringRules, setRecurringRules] = useState<RecurringRule[]>([])
  const [recEssential, setRecEssential] = useState(0)
  const [recCuttable, setRecCuttable] = useState(0)
  const [coolingItems, setCoolingItems] = useState<CoolingItem[]>([])
  const [coolingSaved, setCoolingSaved] = useState(0)
  const [rates, setRates] = useState<ExchangeRate[]>([])
  const ratesLoadedRef = useRef(false)
  const [debts, setDebts] = useState<DebtItem[]>([])
  const [debtSummary, setDebtSummary] = useState<DebtSummary | null>(null)
  const [receivables, setReceivables] = useState<ReceivableItem[]>([])
  const [receivableSummary, setReceivableSummary] = useState<ReceivableSummary | null>(null)
  const [avgNeeds3mMinor, setAvgNeeds3mMinor] = useState(0)
  const insightsMonthRef = useRef<string | null>(null)
  const [prefillDebtMinor, setPrefillDebtMinor] = useState<number | null>(null)
  const [tourOpen, setTourOpen] = useState(false)
  const [tourInitialSelector, setTourInitialSelector] = useState<string | null>(null)
  const lastTourSelectorRef = useRef<string | null>(null)

  // Forced password-change gate state (after admin reset)
  const [curPwReset, setCurPwReset] = useState('')
  const [newPwReset, setNewPwReset] = useState('')
  const [pwResetBusy, setPwResetBusy] = useState(false)
  const [pwResetErr, setPwResetErr] = useState('')

  const [txSheetOpen, setTxSheetOpen] = useState(false)
  const [txDraft, setTxDraft] = useState<TxDraftInitial | null>(null)
  const [editingTx, setEditingTx] = useState<Transaction | null>(null)
  const [checkinOpen, setCheckinOpen] = useState(false)
  const [floatingAiOpen, setFloatingAiOpen] = useState(false)
  const [mobileCaptureOpen, setMobileCaptureOpen] = useState(false)
  const mobileCaptureRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const syncFromTrack = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return
      const tourNode = target.closest<HTMLElement>('[data-tour]')
      if (!tourNode) return
      const key = tourNode.getAttribute('data-tour')
      if (!key || key === 'tour-trigger' || key === 'mob-menu-btn' || key === 'mob-plus-btn') return
      lastTourSelectorRef.current = key
    }
    const onPointerDown = (e: PointerEvent) => syncFromTrack(e.target)
    const onFocusIn = (e: FocusEvent) => syncFromTrack(e.target)
    document.addEventListener('pointerdown', onPointerDown, { passive: true })
    document.addEventListener('focusin', onFocusIn, { passive: true })
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('focusin', onFocusIn)
    }
  }, [])

  useEffect(() => {
    const onPop = () => {
      const parsed = parseAppUrl(window.location.pathname)
      if (!user) {
        setPublicView(parsed.unauth || 'landing')
        return
      }
      if (parsed.route) {
        const safeRoute = parsed.route === 'admin' && !user.is_admin ? 'overview' : parsed.route
        setRoute(safeRoute)
        if (safeRoute === 'overview') setDashSection(parsed.dashSection)
      } else {
        setRoute('overview')
        setDashSection('overview')
      }
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [user])

  // Keep clean URL synced on first authenticated render
  useEffect(() => {
    if (!user) return
    const parsed = parseAppUrl(window.location.pathname)
    if (parsed.unauth === 'landing' || parsed.unauth === 'login' || parsed.unauth === 'register' || !parsed.matched) {
      const url = buildAppUrl(route, dashSection)
      if (window.location.pathname !== url || window.location.hash) {
        window.history.replaceState(null, '', url)
      }
      return
    }
    if (route === 'admin' && !user.is_admin) {
      setRoute('overview')
      setDashSection('overview')
      window.history.replaceState(null, '', buildAppUrl('overview', 'overview'))
    }
  }, [user, route, dashSection])

  const goPublic = useCallback((view: PublicView, email?: string, invite?: string) => {
    if (email !== undefined) setPrefillEmail(email)
    if (invite !== undefined) setPrefillInvite(invite)
    setPublicView(view)
    const targetPath = buildUnauthUrl(view)
    if (window.location.pathname !== targetPath || window.location.hash) {
      window.history.pushState(null, '', targetPath)
    }
    window.scrollTo({ top: 0 })
  }, [])

  useEffect(() => {
    document.title = user
      ? `KasKu | ${routeTitles[route]}`
      : publicView === 'admin-login'
      ? 'KasKu | Admin Portal'
      : publicView === 'login'
      ? lang === 'en' ? 'KasKu | Sign In' : 'KasKu | Masuk'
      : publicView === 'register'
      ? lang === 'en' ? 'KasKu | Create Account' : 'KasKu | Daftar'
      : lang === 'en'
      ? 'KasKu | Spend Smarter, Not Harder'
      : 'KasKu | Atur Uang Tanpa Ribet'
  }, [route, user, routeTitles, lang, publicView])

  useEffect(() => {
    const dlg = mobileCaptureRef.current
    if (!dlg) return
    if (mobileCaptureOpen) {
      if (!dlg.open) dlg.showModal()
    } else if (dlg.open) {
      dlg.close()
    }
  }, [mobileCaptureOpen])

  const togglePrivacy = () => {
    setPrivacyMode((prev) => {
      const next = !prev
      try {
        localStorage.setItem('kasku_privacy', next ? '1' : '0')
      } catch {
        /* ignore */
      }
      return next
    })
  }

  const checkAuth = useCallback(async () => {
    try {
      const res = await api<{
        user: User
        gemini_enabled?: boolean
        gemini_source?: 'user' | 'env' | 'shared' | 'none'
        gemini_key_hint?: string | null
      }>('/api/auth/me')
      setUser(res.user)
      setSessionAiUsed(res.user.ai_prompts_used ?? res.user.demo_ai_used ?? 0)
      setSessionAiLimit(res.user.ai_prompts_limit ?? res.user.demo_ai_limit ?? (res.user.is_demo ? 3 : 50))
      setGeminiEnabled(Boolean(res.gemini_enabled))
      setGeminiSource(res.gemini_source || 'none')
      setGeminiKeyHint(res.gemini_key_hint || null)
    } catch {
      setUser(null)
    } finally {
      setAuthChecked(true)
    }
  }, [])

  const handleAiQuotaUpdate = useCallback((used: number, limit?: number) => {
    setSessionAiUsed(used)
    if (typeof limit === 'number' && limit > 0) {
      setSessionAiLimit(limit)
    }
  }, [])

  useEffect(() => {
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
    }
    checkAuth()
  }, [checkAuth])

  useEffect(() => {
    if (!user) {
      setCheckinStreak(0)
      return
    }
    try {
      setCheckinStreak(Number(localStorage.getItem(`kasku_checkin_streak_${user.id}`) || '0'))
    } catch {
      setCheckinStreak(0)
    }
  }, [user?.id])

  const loadAll = useCallback(async () => {
    if (!user || user.must_change_password) return
    setLoadError('')
    setLoadingData(true)
    try {
      const boot = await api<BootstrapResponse>(`/api/bootstrap?month=${month}`)
      setAccounts(boot.accounts.accounts)
      setCategories(boot.categories.categories)
      setTransactions(boot.transactions.transactions)
      setTxTotal(boot.transactions.total_count)
      setSummary(boot.summary)
      setBucketBudgets(boot.budgets.buckets)
      setCategoryCaps(boot.budgets.category_caps)
      setRecurringRules(boot.recurring.rules)
      setRecEssential(boot.recurring.total_essential_monthly_minor)
      setRecCuttable(boot.recurring.total_cuttable_monthly_minor)
      setCoolingItems(boot.cooling.items)
      setCoolingSaved(boot.cooling.total_saved_minor)
      setDebts(boot.debts.debts)
      setDebtSummary(boot.debts.summary)
      setReceivables(boot.receivables.receivables)
      setReceivableSummary(boot.receivables.summary)
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 401) {
        clearSensitiveState()
        return
      }
      setLoadError(err?.message || bi('Gagal memuat data terbaru. Coba muat ulang.', 'Failed to load latest data. Please retry.'))
    } finally {
      setLoadingData(false)
    }
  }, [user, month, bi])

  const loadRates = useCallback(async (force = false) => {
    if (!user || user.must_change_password) return
    if (!force && ratesLoadedRef.current) return
    try {
      const rateRes = await api<{ rates: ExchangeRate[] }>('/api/rates')
      setRates(rateRes.rates)
      ratesLoadedRef.current = true
    } catch {
      /* non-fatal on secondary fetch */
    }
  }, [user])

  const loadBudgetsInsights = useCallback(async (targetMonth: string, force = false) => {
    if (!user || user.must_change_password) return
    if (!force && insightsMonthRef.current === targetMonth) return
    try {
      const insRes = await api<InsightsResponse>(`/api/summary/insights?month=${targetMonth}`)
      setAvgNeeds3mMinor(insRes.inflation.avg_needs_3m_minor || 0)
      insightsMonthRef.current = targetMonth
    } catch {
      /* non-fatal on secondary fetch */
    }
  }, [user])

  useEffect(() => {
    if (user && !user.must_change_password) {
      loadAll()
    }
  }, [user, month, loadAll])

  useEffect(() => {
    if (user && !user.must_change_password && route === 'accounts') {
      loadRates()
    }
  }, [user, route, loadRates])

  useEffect(() => {
    if (user && !user.must_change_password && route === 'budgets') {
      loadBudgetsInsights(month)
    }
  }, [user, route, month, loadBudgetsInsights])

  // Auto-open 5-step Guided Tour once per user on first Overview load
  useEffect(() => {
    if (!user || user.onboarding_completed === false || replayOnboarding || user.must_change_password) return
    if (route !== 'overview') return
    try {
      const key = `kasku_tour_seen_${user.id}`
      if (!localStorage.getItem(key)) {
        const t = window.setTimeout(() => setTourOpen(true), 450)
        return () => window.clearTimeout(t)
      }
    } catch {
      /* ignore */
    }
  }, [user?.id, user?.onboarding_completed, user?.must_change_password, replayOnboarding, route])

  const markTourSeen = useCallback(() => {
    setTourOpen(false)
    if (!user) return
    try {
      localStorage.setItem(`kasku_tour_seen_${user.id}`, '1')
    } catch {
      /* ignore */
    }
  }, [user])

  const startTour = useCallback(() => {
    setTourInitialSelector(lastTourSelectorRef.current)
    setTourOpen(true)
  }, [])

  // Global keyboard shortcuts: ? (Guided Tour), Ctrl+K on /ai (focus prompt), Esc (blur search inputs)
  useEffect(() => {
    if (!user || user.must_change_password || user.onboarding_completed === false || replayOnboarding) return
    const onGlobalKey = (e: KeyboardEvent) => {
      const targetEl = e.target instanceof HTMLElement ? e.target : null
      if (e.key === 'Escape' && (targetEl?.id === 'manual-search' || targetEl?.id === 'top-nav-search')) {
        targetEl.blur()
        return
      }
      if (route === 'ai' && (e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        const aiInput = document.querySelector<HTMLElement>(
          '#ai-prompt-input, #main-content textarea, #main-content input[type="text"]',
        )
        aiInput?.focus()
        return
      }
      const isQuestionMark =
        (e.key === '?' || (e.shiftKey && e.code === 'Slash')) &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      if (isQuestionMark && !isTypingTarget(e.target)) {
        if (document.querySelector('dialog[open]')) return
        e.preventDefault()
        if (floatingAiOpen) setFloatingAiOpen(false)
        if (tourOpen) markTourSeen()
        else startTour()
      }
    }
    window.addEventListener('keydown', onGlobalKey)
    return () => window.removeEventListener('keydown', onGlobalKey)
  }, [user, replayOnboarding, route, floatingAiOpen, tourOpen, markTourSeen, startTour])

  const startPageTour = useCallback((target: PageRoute) => {
    const nextUrl = buildAppUrl(target, target === 'overview' ? dashSection : 'overview')
    if (window.location.pathname !== nextUrl || window.location.hash) {
      window.history.pushState(null, '', nextUrl)
    }
    setTourInitialSelector(null)
    setRoute(target)
    window.setTimeout(() => setTourOpen(true), 220)
  }, [dashSection])

  const clearSensitiveState = useCallback(() => {
    setUser(null)
    setAccounts([])
    setCategories([])
    setTransactions([])
    setTxTotal(0)
    setSummary(null)
    setBucketBudgets([])
    setCategoryCaps([])
    setRecurringRules([])
    setRecEssential(0)
    setRecCuttable(0)
    setCoolingItems([])
    setCoolingSaved(0)
    setRates([])
    ratesLoadedRef.current = false
    setDebts([])
    setDebtSummary(null)
    setReceivables([])
    setReceivableSummary(null)
    setAvgNeeds3mMinor(0)
    insightsMonthRef.current = null
    setPrefillDebtMinor(null)
    setTourOpen(false)
    setCheckinStreak(0)
    setLoadError('')
    setRoute('overview')
    setDashSection('overview')
    setBucketFilter('')
    setNavSearchQuery('')
    setReplayOnboarding(false)
    setAiInitialPrompt('')
    setSessionAiUsed(0)
    setSessionAiLimit(50)
  }, [])

  const handleLogout = async () => {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {})
    clearSensitiveState()
    goPublic('landing')
  }

  const handleReloginSession = async () => {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {})
    clearSensitiveState()
    goPublic('login')
  }

  const navigate = useCallback(
    (r: PageRoute, opts?: { bucket?: BucketKey | ''; search?: string }) => {
      // Defense-in-depth: never navigate non-admin or demo sessions to /admin
      const targetRoute: PageRoute =
        r === 'admin' && (!user?.is_admin || user?.is_demo) ? 'overview' : r
      const hasNewFilter = opts?.bucket !== undefined || opts?.search !== undefined

      if (targetRoute === route && !hasNewFilter) {
        if (targetRoute === 'overview' && dashSection !== 'overview') {
          setDashSection('overview')
          const url = buildAppUrl('overview', 'overview')
          if (window.location.pathname !== url || window.location.hash) {
            window.history.pushState(null, '', url)
          }
          return
        }
        document.getElementById('main-content')?.scrollTo({ top: 0, behavior: 'smooth' })
        window.scrollTo({ top: 0, behavior: 'smooth' })
        toast.info(
          bi(
            `Kamu sudah di ${routeTitles[targetRoute]}`,
            `You're already on ${routeTitles[targetRoute]}`,
          ),
        )
        return
      }

      const nextUrl = buildAppUrl(targetRoute, targetRoute === 'overview' ? dashSection : 'overview')
      if (window.location.pathname !== nextUrl || window.location.hash) {
        window.history.pushState(null, '', nextUrl)
      }
      if (opts?.bucket !== undefined) {
        setBucketFilter(opts.bucket)
      } else if (targetRoute !== 'transactions') {
        setBucketFilter('')
      }
      if (opts?.search !== undefined) {
        setNavSearchQuery(opts.search)
      } else if (targetRoute !== 'transactions') {
        setNavSearchQuery('')
      }
      setRoute(targetRoute)
    },
    [dashSection, route, routeTitles, toast, bi, user?.is_admin, user?.is_demo],
  )

  const handleDashSectionChange = useCallback((next: DashSection) => {
    setDashSection(next)
    const nextUrl = buildAppUrl('overview', next)
    if (window.location.pathname !== nextUrl || window.location.hash) {
      window.history.pushState(null, '', nextUrl)
    }
  }, [])

  const inspectDuplicate = useCallback((target: PageRoute, searchHint?: string) => {
    if (target === 'transactions') {
      setBucketFilter('')
      setNavSearchQuery(searchHint || '')
    }
    const nextUrl = buildAppUrl(target, target === 'overview' ? dashSection : 'overview')
    if (window.location.pathname !== nextUrl || window.location.hash) {
      window.history.pushState(null, '', nextUrl)
    }
    setRoute(target)
  }, [dashSection])

  const openNewTx = (draft?: TxDraftInitial) => {
    setEditingTx(null)
    setTxDraft(draft || null)
    setTxSheetOpen(true)
  }

  const openEditTx = (tx: Transaction) => {
    setTxDraft(null)
    setEditingTx(tx)
    setTxSheetOpen(true)
  }

  const alerts = useMemo<ShellAlertItem[]>(() => {
    const list: ShellAlertItem[] = []
    const bucketMeta = getBucketMeta(lang)
    for (const al of summary?.radar.burn_rate_alerts || []) {
      const bLabel = bucketMeta[al.bucket as BucketKey]?.short || al.label
      list.push({
        id: `burn-${al.bucket}`,
        title: bi(`${bLabel} melaju cepat`, `${bLabel} moving fast`),
        detail:
          lang === 'en'
            ? `Used ${Math.round(al.percent_spent)}% while only ${Math.round(al.month_elapsed_pct)}% through the month.`
            : al.message,
        tone: 'warn',
        target: 'budgets',
      })
    }
    const waiting = coolingItems.filter((c) => c.status === 'waiting')
    if (waiting.length > 0) {
      list.push({
        id: 'cooling-wait',
        title: bi(`${waiting.length} barang di daftar tunggu`, `${waiting.length} on 48h pause`),
        detail: bi('Cek lagi sebelum waktunya habis.', 'Decide before the timer ends.'),
        tone: 'info',
        target: 'cooling',
      })
    }
    const cuttable = summary?.radar.recurring_burden.cuttable_items || []
    if (cuttable.length > 0) {
      list.push({
        id: 'rec-cut',
        title: bi(`${cuttable.length} langganan bisa di-cut`, `${cuttable.length} cuttable bills`),
        detail: bi('Cek tagihan rutin yang jarang dipakai.', 'Review bills you barely use.'),
        tone: 'neg',
        target: 'recurring',
      })
    }
    return list
  }, [summary, coolingItems, lang, bi])

  const previewLoading =
    import.meta.env.DEV &&
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('preview_loading') === '1'

  if (!authChecked || previewLoading) {
    return <KasKuLoadingScreen />
  }

  if (!user) {
    const handleAuthed = (u: User) => {
      const targetUrl = buildAppUrl('overview', 'overview')
      window.history.replaceState(null, '', targetUrl)
      setUser(u)
      setSessionAiUsed(u.ai_prompts_used ?? u.demo_ai_used ?? 0)
      setSessionAiLimit(u.ai_prompts_limit ?? u.demo_ai_limit ?? (u.is_demo ? 3 : 50))
      setRoute('overview')
      setDashSection('overview')
      setPublicView('landing')
      checkAuth()
    }
    if (publicView === 'admin-login') {
      return (
        <Suspense fallback={<KasKuLoadingScreen />}>
          <AdminLoginPage
            onAdminAuth={(u) => {
              window.history.replaceState(null, '', buildAppUrl('admin'))
              setUser(u)
              setRoute('admin')
              setPublicView('landing')
              checkAuth()
            }}
            onBackLanding={() => goPublic('landing')}
          />
        </Suspense>
      )
    }
    if (publicView === 'login') {
      return (
        <Suspense fallback={<KasKuLoadingScreen />}>
          <LoginPage
            onAuth={handleAuthed}
            onGoLanding={() => goPublic('landing')}
            onGoRegister={() => goPublic('register')}
          />
        </Suspense>
      )
    }
    if (publicView === 'register') {
      return (
        <Suspense fallback={<KasKuLoadingScreen />}>
          <RegisterPage
            initialEmail={prefillEmail}
            initialInviteCode={prefillInvite}
            onAuth={handleAuthed}
            onGoLanding={() => goPublic('landing')}
            onGoLogin={() => goPublic('login')}
          />
        </Suspense>
      )
    }
    return (
      <Suspense fallback={<KasKuLoadingScreen />}>
        <LandingPage
          onAuth={handleAuthed}
          onGoLogin={() => goPublic('login')}
          onGoRegister={(email, invite) => goPublic('register', email, invite)}
          onGoAdmin={() => goPublic('admin-login')}
        />
      </Suspense>
    )
  }

  if (user.must_change_password) {
    const submitResetPw = async (e: React.FormEvent) => {
      e.preventDefault()
      setPwResetErr('')
      if (!curPwReset || !newPwReset) {
        setPwResetErr(bi('Isi password sementara dan password baru.', 'Enter your temporary and new passwords.'))
        return
      }
      setPwResetBusy(true)
      try {
        await api('/api/auth/change-password', {
          method: 'POST',
          body: JSON.stringify({ current_password: curPwReset, new_password: newPwReset }),
        })
        setCurPwReset('')
        setNewPwReset('')
        await checkAuth()
      } catch (err: any) {
        setPwResetErr(err?.message || bi('Gagal mengganti password.', 'Failed to change password.'))
      } finally {
        setPwResetBusy(false)
      }
    }
    return (
      <div className="min-h-dvh flex items-center justify-center p-4" style={{ background: 'var(--bg-canvas-gradient)' }}>
        <form onSubmit={submitResetPw} noValidate className="surface-card p-7 w-full max-w-[420px] flex flex-col gap-4">
          <div>
            <h1 className="text-[20px] font-bold text-[var(--ink-primary)] m-0">
              {bi('Wajib Ganti Password', 'Password Change Required')}
            </h1>
            <p className="text-xs text-[var(--ink-secondary)] mt-1 leading-relaxed">
              {bi(
                'Password akunmu baru di-reset admin. Buat password baru yang kuat sebelum masuk ke dashboard.',
                'Your password was reset by the admin. Set a strong new password to continue.',
              )}
            </p>
          </div>
          <div>
            <label htmlFor="force-cur-pw" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
              {bi('Password sementara', 'Temporary password')}
            </label>
            <input
              id="force-cur-pw"
              type="password"
              value={curPwReset}
              onChange={(e) => setCurPwReset(e.target.value)}
              className="input-field"
            />
          </div>
          <div>
            <label htmlFor="force-new-pw" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
              {bi('Password baru', 'New password')}
            </label>
            <input
              id="force-new-pw"
              type="password"
              value={newPwReset}
              onChange={(e) => setNewPwReset(e.target.value)}
              className="input-field"
            />
            <div className="mt-2">
              <PasswordStrengthMeter password={newPwReset} />
            </div>
          </div>
          {pwResetErr && (
            <div role="alert" className="text-xs font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] px-3.5 py-2.5 rounded-[10px]">
              {pwResetErr}
            </div>
          )}
          <div className="flex gap-2.5 pt-1">
            <button type="button" onClick={handleLogout} className="btn btn-secondary flex-1">
              {bi('Keluar', 'Sign out')}
            </button>
            <button type="submit" disabled={pwResetBusy} className="btn btn-primary flex-1">
              {pwResetBusy ? bi('Menyimpan...', 'Saving...') : bi('Simpan & Masuk', 'Save & Continue')}
            </button>
          </div>
        </form>
      </div>
    )
  }

  if (user.onboarding_completed === false || replayOnboarding) {
    return (
      <Suspense fallback={<KasKuLoadingScreen />}>
        <OnboardingWizard
          user={user}
          isReplay={replayOnboarding}
          onCancelReplay={() => setReplayOnboarding(false)}
          onDone={(updatedUser) => {
            setUser(updatedUser)
            setReplayOnboarding(false)
            setRoute('overview')
            loadAll()
          }}
        />
      </Suspense>
    )
  }

  const overBudgetCount = bucketBudgets.filter((b) => b.status === 'warn' || b.status === 'over').length
  const coolingWaitingCount = coolingItems.filter((c) => c.status === 'waiting').length
  const activeDebtsCount =
    debts.filter((d) => d.status === 'active').length +
    receivables.filter((r) => r.status !== 'settled').length
  const liquidCashMinor = accounts
    .filter((a) => !a.is_archived && a.base_balance_minor > 0)
    .reduce((acc, a) => acc + a.base_balance_minor, 0)
  const savingsWalletTotalMinor = accounts
    .filter((a) => !a.is_archived && a.type === 'savings')
    .reduce((acc, a) => acc + a.base_balance_minor, 0)
  const monthlyIncomeBasis = user.monthly_income_minor || summary?.income_minor || 0
  const plannedExpenseMinor =
    (summary?.safe_to_spend.unpaid_recurring_minor || 0) +
    bucketBudgets
      .filter((b) => b.bucket !== 'savings')
      .reduce((acc, b) => acc + b.limit_minor, 0)

  return (
    <>
      <AppShell
        user={user}
        route={route}
        pageTitle={routeTitles[route]}
        month={month}
        onMonthChange={handleMonthChange}
        onNavigate={navigate}
        onOpenNewTx={() => openNewTx()}
        onOpenQuickCapture={() => setMobileCaptureOpen(true)}
        onSearchSubmit={(q) => {
          navigate('transactions', { bucket: '', search: q })
        }}
        onLogout={handleLogout}
        privacyMode={privacyMode}
        onTogglePrivacy={togglePrivacy}
        txCount={txTotal}
        overBudgetCount={overBudgetCount}
        coolingWaitingCount={coolingWaitingCount}
        debtsCount={activeDebtsCount}
        alerts={alerts}
        loadingData={loadingData}
        onStartTour={startTour}
        floatingAiSlot={
          route === 'ai' ? undefined : (
            <Suspense fallback={null}>
              <FloatingAiWidget
                accounts={accounts}
                categories={categories}
                transactions={transactions}
                summary={summary}
                baseCurrency={user.base_currency}
                geminiEnabled={geminiEnabled}
                isDemo={Boolean(user.is_demo)}
                aiQuotaUsed={sessionAiUsed}
                aiQuotaLimit={sessionAiLimit}
                onAiQuotaUpdate={handleAiQuotaUpdate}
                onReloginSession={handleReloginSession}
                open={floatingAiOpen}
                onOpenChange={setFloatingAiOpen}
                allowSlashShortcut={route !== 'manual'}
                onRefreshAll={loadAll}
                onEditDraft={(d) => openNewTx(d)}
                onOpenFullChat={(prefill) => {
                  if (prefill) setAiInitialPrompt(prefill)
                  navigate('ai')
                }}
                onNavigate={(r, b) => {
                  navigate(r, b ? { bucket: b } : r !== 'transactions' ? { bucket: '' } : undefined)
                }}
              />
            </Suspense>
          )
        }
      >
        {loadError && (
          <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-[10px] bg-[var(--neg-bg)] text-[var(--neg-text)] text-sm font-medium">
            <span>{loadError}</span>
            <button type="button" className="btn btn-secondary min-h-[34px] text-xs" onClick={loadAll}>
              {bi('Muat ulang', 'Retry')}
            </button>
          </div>
        )}
        <Suspense fallback={<PageChunkFallback />}>
        {route === 'overview' && (
          <DashboardPage
            accounts={accounts}
            summary={summary}
            recentTx={transactions}
            month={month}
            userName={user.name}
            privacyMode={privacyMode}
            onTogglePrivacy={togglePrivacy}
            onMonthChange={handleMonthChange}
            onOpenNewTx={(d) => openNewTx(d)}
            onOpenQuickCapture={() => setMobileCaptureOpen(true)}
            onOpenCheckin={() => setCheckinOpen(true)}
            onNavigate={navigate}
            onFilterBucket={(b) => {
              navigate('transactions', { bucket: b, search: '' })
            }}
            checkinStreak={checkinStreak}
            recurringRules={recurringRules}
            coolingItems={coolingItems}
            debtSummary={debtSummary}
            userId={user.id}
            monthlyIncomeMinor={monthlyIncomeBasis}
            plannedExpenseMinor={plannedExpenseMinor}
            liquidCashMinor={liquidCashMinor}
            onStartTour={startTour}
            dashSection={dashSection}
            onDashSectionChange={handleDashSectionChange}
            onRecordDebtDeficit={(amt) => {
              setPrefillDebtMinor(amt)
              navigate('debts')
            }}
          />
        )}
        {route === 'transactions' && (
          <TransactionsPage
            month={month}
            transactions={transactions}
            accounts={accounts}
            categories={categories}
            initialBucketFilter={bucketFilter}
            initialSearchQuery={navSearchQuery}
            onClearBucketFilter={() => setBucketFilter('')}
            onOpenNewTx={() => openNewTx()}
            onEditTx={openEditTx}
            onRefresh={loadAll}
          />
        )}
        {route === 'accounts' && (
          <AccountsPage
            accounts={accounts}
            rates={rates}
            baseCurrency={user.base_currency}
            onRefresh={async () => {
              await Promise.all([loadAll(), loadRates(true)])
            }}
          />
        )}
        {route === 'budgets' && (
          <BudgetsPage
            user={user}
            month={month}
            onMonthChange={handleMonthChange}
            buckets={bucketBudgets}
            categoryCaps={categoryCaps}
            categories={categories}
            baseCurrency={user.base_currency}
            avgNeeds3mMinor={avgNeeds3mMinor}
            monthlyIncomeMinor={monthlyIncomeBasis}
            savingsWalletTotalMinor={savingsWalletTotalMinor}
            onRefresh={async () => {
              await Promise.all([loadAll(), loadBudgetsInsights(month, true)])
            }}
            onUserUpdated={(u) => setUser(u)}
            onNavigate={navigate}
            onLogWindfall={(amtMinor) =>
              openNewTx({
                type: 'income',
                amount_minor: amtMinor,
                note: bi('Bonus / Pemasukan Ekstra', 'Bonus / Windfall'),
              })
            }
          />
        )}
        {route === 'recurring' && (
          <RecurringPage
            rules={recurringRules}
            totalEssential={recEssential}
            totalCuttable={recCuttable}
            accounts={accounts}
            categories={categories}
            baseCurrency={user.base_currency}
            onRefresh={loadAll}
          />
        )}
        {route === 'debts' && (
          <DebtsPage
            debts={debts}
            summary={debtSummary}
            receivables={receivables}
            receivableSummary={receivableSummary}
            recurringRules={recurringRules}
            accounts={accounts}
            categories={categories}
            baseCurrency={user.base_currency}
            liquidCashMinor={liquidCashMinor}
            monthlyIncomeMinor={monthlyIncomeBasis}
            safeDailyMinor={summary?.safe_to_spend.daily_minor || 0}
            remainingDays={summary?.safe_to_spend.remaining_days || 30}
            prefillAmountMinor={prefillDebtMinor}
            onClearPrefill={() => setPrefillDebtMinor(null)}
            onNavigate={navigate}
            onRefresh={loadAll}
          />
        )}
        {route === 'admin' && (
          <AdminPage
            user={user}
            onGeminiUpdated={checkAuth}
          />
        )}
        {route === 'cooling' && (
          <CoolingPage
            items={coolingItems}
            totalSaved={coolingSaved}
            thresholdMinor={user.cooling_threshold_minor}
            accounts={accounts}
            categories={categories}
            baseCurrency={user.base_currency}
            monthlyIncomeMinor={monthlyIncomeBasis}
            onRefresh={loadAll}
          />
        )}
        {route === 'categories' && (
          <CategoriesPage categories={categories} onRefresh={loadAll} />
        )}
        {route === 'reports' && (
          <ReportsPage
            month={month}
            baseCurrency={user.base_currency}
            onNavigate={navigate}
          />
        )}
        {route === 'ai' && (
          <AiAssistantPage
            accounts={accounts}
            categories={categories}
            transactions={transactions}
            summary={summary}
            baseCurrency={user.base_currency}
            geminiEnabled={geminiEnabled}
            isDemo={Boolean(user.is_demo)}
            aiQuotaUsed={sessionAiUsed}
            aiQuotaLimit={sessionAiLimit}
            onAiQuotaUpdate={handleAiQuotaUpdate}
            onReloginSession={handleReloginSession}
            initialPrompt={aiInitialPrompt}
            onClearInitialPrompt={() => setAiInitialPrompt('')}
            onRefreshAll={loadAll}
            onEditDraft={(d) => openNewTx(d)}
            onNavigate={(r, b) => {
              navigate(r, b ? { bucket: b } : r !== 'transactions' ? { bucket: '' } : undefined)
            }}
          />
        )}
        {route === 'learn' && (
          <LearnPage
            user={user}
            accounts={accounts}
            categories={categories}
            summary={summary}
            coolingItems={coolingItems}
            checkinStreak={checkinStreak}
            baseCurrency={user.base_currency}
            onRefresh={loadAll}
            onUserUpdated={(u) => setUser(u)}
            onNavigate={navigate}
            onOpenCheckin={() => setCheckinOpen(true)}
          />
        )}
        {route === 'manual' && (
          <ManualPage
            isAdmin={Boolean(user.is_admin)}
            onNavigate={navigate}
            onStartPageTour={startPageTour}
            onOpenFloatingAi={() => setFloatingAiOpen(true)}
            onTryAiPrompt={(prompt) => {
              setAiInitialPrompt(prompt)
              navigate('ai')
            }}
          />
        )}
        {route === 'settings' && (
          <SettingsPage
            user={user}
            geminiEnabled={geminiEnabled}
            geminiSource={geminiSource}
            geminiKeyHint={geminiKeyHint}
            privacyMode={privacyMode}
            onTogglePrivacy={togglePrivacy}
            onUserUpdated={(u) => {
              setUser(u)
              loadAll()
            }}
            onGeminiUpdated={checkAuth}
            onReplayOnboarding={() => setReplayOnboarding(true)}
            onStartTour={startTour}
            onLogout={handleLogout}
            onNavigate={navigate}
          />
        )}
        </Suspense>
      </AppShell>

      {/* Mobile Tabbed Quick Capture Dialog */}
      <dialog
        ref={mobileCaptureRef}
        className="modal-dialog"
        aria-labelledby="mobile-capture-title"
        onCancel={(e) => {
          e.preventDefault()
          setMobileCaptureOpen(false)
        }}
        onClick={(e) => {
          if (e.target === mobileCaptureRef.current) setMobileCaptureOpen(false)
        }}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-hairline)]">
          <h2 id="mobile-capture-title" className="text-base font-bold m-0">
            {bi('Catat Cepat', 'Quick Add')}
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={() => setMobileCaptureOpen(false)}
            aria-label={bi('Tutup', 'Close')}
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--accent-primary)]">
              <MessageSquare size={14} aria-hidden="true" />
              <span>{bi('AI Cepat & Scan Struk', 'Quick AI & Receipt Scan')}</span>
            </div>
            {mobileCaptureOpen && (
              <Suspense fallback={null}>
                <AiPromptBar
                  accounts={accounts}
                  categories={categories}
                  baseCurrency={user.base_currency}
                  geminiEnabled={geminiEnabled}
                  isDemo={Boolean(user.is_demo)}
                  aiQuotaUsed={sessionAiUsed}
                  aiQuotaLimit={sessionAiLimit}
                  onAiQuotaUpdate={handleAiQuotaUpdate}
                  onReloginSession={handleReloginSession}
                  onRefreshAll={loadAll}
                  onEditDraft={(d) => {
                    setMobileCaptureOpen(false)
                    openNewTx(d)
                  }}
                  onOpenFullChat={(prefill) => {
                    setMobileCaptureOpen(false)
                    if (prefill) setAiInitialPrompt(prefill)
                    navigate('ai')
                  }}
                  onNavigate={(r, b) => {
                    setMobileCaptureOpen(false)
                    navigate(r, b ? { bucket: b } : r !== 'transactions' ? { bucket: '' } : undefined)
                  }}
                  variant="inline"
                  onDone={() => setMobileCaptureOpen(false)}
                />
              </Suspense>
            )}
          </div>

          <div className="pt-4 border-t border-[var(--border-hairline)]">
            <button
              type="button"
              className="btn btn-obsidian w-full"
              onClick={() => {
                setMobileCaptureOpen(false)
                openNewTx()
              }}
            >
              <PencilLine size={16} /> {bi('Buka Form Manual Lengkap', 'Open Full Manual Form')}
            </button>
          </div>
        </div>
      </dialog>

      {txSheetOpen && (
        <Suspense fallback={null}>
          <TransactionSheet
            open={txSheetOpen}
            onClose={() => {
              setTxSheetOpen(false)
              setEditingTx(null)
            }}
            onSaved={loadAll}
            accounts={accounts}
            categories={categories}
            transactions={transactions}
            debts={debts}
            initial={txDraft}
            editingTx={editingTx}
            coolingThresholdMinor={user.cooling_threshold_minor}
            summary={summary}
            debtSummary={debtSummary}
            onInspectDuplicate={inspectDuplicate}
          />
        </Suspense>
      )}

      {checkinOpen && (
        <Suspense fallback={null}>
          <WeeklyCheckinDialog
            open={checkinOpen}
            userId={user.id}
            onClose={() => setCheckinOpen(false)}
            accounts={accounts}
            recurringRules={recurringRules}
            coolingItems={coolingItems}
            summary={summary}
            baseCurrency={user.base_currency}
            onRefreshAll={loadAll}
            onCompleted={(streak) => setCheckinStreak(streak)}
          />
        </Suspense>
      )}

      {tourOpen && (
        <Suspense fallback={null}>
          <GuidedTour
            open={tourOpen}
            route={route}
            initialSelector={tourInitialSelector}
            onClose={markTourSeen}
            onComplete={markTourSeen}
          />
        </Suspense>
      )}
    </>
  )
}

export default App
