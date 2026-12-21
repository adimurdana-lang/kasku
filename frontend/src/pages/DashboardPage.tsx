import { useMemo, useState } from 'react'
import {
  Plus,
  ArrowUp,
  ArrowDown,
  ArrowLeftRight,
  ArrowUpRight,
  ArrowDownLeft,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Eye,
  EyeOff,
  Repeat,
  AlertTriangle,
  TrendingDown,
  Clock,
  Receipt,
  Sparkles,
  CheckCircle2,
  Wallet,
  Target,
  BookOpen,
  PiggyBank,
  Check,
  CreditCard,
} from 'lucide-react'
import type { Account, BucketKey, CoolingItem, DebtSummary, PageRoute, RecurringRule, SummaryResponse, Transaction } from '../types'
import {
  formatCompact,
  formatDateShort,
  formatMoney,
  getBucketMeta,
  localizeAccountName,
  localizeCategoryName,
  todayIso,
} from '../lib/format'
import { usePreferences } from '../lib/preferences'
import { CashflowChart } from '../components/CashflowChart'
import { NetWorthGaugeCard } from '../components/NetWorthGaugeCard'
import { WeeklySummaryCard } from '../components/WeeklySummaryCard'
import { FutureSelfSimulator } from '../components/FutureSelfSimulator'
import { KasKuMascot } from '../components/KasKuMascot'
import type { TxDraftInitial } from '../components/TransactionSheet'

interface Props {
  accounts: Account[]
  summary: SummaryResponse | null
  recentTx: Transaction[]
  month: string
  privacyMode: boolean
  onTogglePrivacy: () => void
  onMonthChange: (m: string) => void
  onOpenNewTx: (draft?: TxDraftInitial) => void
  onOpenQuickCapture: () => void
  onOpenCheckin: () => void
  onNavigate: (r: PageRoute) => void
  onFilterBucket: (b: BucketKey) => void
  checkinStreak: number
  recurringRules?: RecurringRule[]
  coolingItems?: CoolingItem[]
  debtSummary?: DebtSummary | null
  userId?: string
  monthlyIncomeMinor?: number
  plannedExpenseMinor?: number
  liquidCashMinor?: number
  onStartTour?: () => void
  onRecordDebtDeficit?: (amountMinor: number) => void
}

const BUCKET_ICONS: Record<BucketKey, typeof Wallet> = {
  needs: Wallet,
  education: BookOpen,
  hedon: Sparkles,
  savings: PiggyBank,
}

function buildSparkline(values: number[], w = 140, h = 38): { line: string; area: string } {
  if (values.length < 2) {
    return { line: `M 0 ${h - 6} L ${w} ${h - 6}`, area: `M 0 ${h - 6} L ${w} ${h - 6} L ${w} ${h} L 0 ${h} Z` }
  }
  const maxV = Math.max(1, ...values)
  const pts = values.map((v, i) => ({
    x: (i / (values.length - 1)) * w,
    y: h - 4 - (v / maxV) * (h - 10),
  }))
  const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
  const area = `${line} L ${w} ${h} L 0 ${h} Z`
  return { line, area }
}

export function DashboardPage({
  accounts,
  summary,
  recentTx,
  month,
  privacyMode,
  onTogglePrivacy,
  onOpenNewTx,
  onOpenQuickCapture,
  onOpenCheckin,
  onNavigate,
  onFilterBucket,
  checkinStreak,
  recurringRules = [],
  coolingItems = [],
  debtSummary = null,
  userId = 'anon',
  monthlyIncomeMinor = 0,
  plannedExpenseMinor = 0,
  liquidCashMinor = 0,
  onStartTour,
  onRecordDebtDeficit,
}: Props) {
  const { lang, bi } = usePreferences()
  const bucketMeta = getBucketMeta(lang)
  const [showCalc, setShowCalc] = useState(false)
  const [lowerTab, setLowerTab] = useState<'activity' | 'radar'>('activity')
  const [alertIdx, setAlertIdx] = useState(0)
  const [focusOpen, setFocusOpen] = useState(true)
  const today = todayIso()
  const dailyStorageKey = `kasku_daily_done_${userId}_${today}`
  const [manualDailyDone, setManualDailyDone] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(`kasku_daily_done_${userId}_${todayIso()}`)
      return raw ? JSON.parse(raw) : []
    } catch {
      return []
    }
  })

  const toggleDailyCheck = (id: string) => {
    setManualDailyDone((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      try {
        localStorage.setItem(dailyStorageKey, JSON.stringify(next))
      } catch {
        /* ignore */
      }
      return next
    })
  }

  const cur = summary?.base_currency || 'IDR'
  const buckets = summary?.buckets || []
  const hasAnyBudget = buckets.some((b) => b.limit_minor > 0)
  const isNewUser = recentTx.length === 0 && !hasAnyBudget
  const coolingSaved = summary?.radar.cooling.saved_minor || 0
  const savingsBucketLimit = buckets.find((b) => b.bucket === 'savings')?.limit_minor || 200_000
  const negativeAccounts = useMemo(
    () => accounts.filter((a) => !a.is_archived && a.balance_minor < 0),
    [accounts],
  )
  const minNegativeAbs = useMemo(() => {
    const net = summary?.net_worth_minor || 0
    if (negativeAccounts.length > 0) {
      return Math.max(...negativeAccounts.map((a) => Math.abs(a.base_balance_minor || a.balance_minor)))
    }
    return net < 0 ? Math.abs(net) : 0
  }, [negativeAccounts, summary?.net_worth_minor])
  const showDeficitBanner = negativeAccounts.length > 0 || (summary?.net_worth_minor || 0) < 0

  // Dynamic daily action checklist ("Fokus Hari Ini") so user knows what to do without opening sidebar
  const dailyActions = useMemo(() => {
    const items: {
      id: string
      title: string
      detail: string
      cta: string
      done: boolean
      Icon: typeof Wallet
      tone: 'warn' | 'neg' | 'info' | 'pos'
      onClick: () => void
    }[] = []

    const dueSoon = recurringRules.filter((r) => {
      if (!r.is_active) return false
      const a = new Date(`${today}T00:00:00`).getTime()
      const b = new Date(`${r.next_due_date}T00:00:00`).getTime()
      if (Number.isNaN(a) || Number.isNaN(b)) return false
      return Math.round((b - a) / 86_400_000) <= 3
    })
    if (dueSoon.length > 0) {
      items.push({
        id: 'due-bills',
        title: bi(`${dueSoon.length} tagihan jatuh tempo dekat`, `${dueSoon.length} bill(s) due soon`),
        detail: dueSoon.map((r) => r.name).slice(0, 2).join(', '),
        cta: bi('Buka Tagihan', 'Open Bills'),
        done: manualDailyDone.includes('due-bills'),
        Icon: Repeat,
        tone: 'warn',
        onClick: () => onNavigate('recurring'),
      })
    }

    const readyCooling = coolingItems.filter((c) => c.status === 'waiting' && c.is_unlocked)
    if (readyCooling.length > 0) {
      items.push({
        id: 'cooling-ready',
        title: bi(`${readyCooling.length} barang tunggu 48 jam siap diputuskan`, `${readyCooling.length} 48h item(s) ready`),
        detail: readyCooling.map((c) => c.name).slice(0, 2).join(', '),
        cta: bi('Putuskan', 'Decide'),
        done: manualDailyDone.includes('cooling-ready'),
        Icon: Clock,
        tone: 'info',
        onClick: () => onNavigate('cooling'),
      })
    }

    if ((debtSummary?.paylater_ratio_pct || 0) > 10 || showDeficitBanner) {
      items.push({
        id: 'debt-guard',
        title: (debtSummary?.paylater_ratio_pct || 0) > 10
          ? bi(`PayLater ${(debtSummary?.paylater_ratio_pct || 0).toFixed(1)}% (di atas 10%)`, `PayLater ${(debtSummary?.paylater_ratio_pct || 0).toFixed(1)}% (over 10%)`)
          : bi('Cek saldo minus di dompetmu', 'Review negative wallet balance'),
        detail: bi('Cek strategi lunas atau cocokkan saldo.', 'Review payoff plan or reconcile balance.'),
        cta: bi('Cek Utang', 'Check Debts'),
        done: manualDailyDone.includes('debt-guard'),
        Icon: CreditCard,
        tone: 'neg',
        onClick: () => onNavigate('debts'),
      })
    }

    const hasTxToday = recentTx.some((t) => t.occurred_at === today)
    items.push({
      id: 'log-today',
      title: bi('Catat transaksi hari ini', 'Log today activity'),
      detail: hasTxToday
        ? bi('Sudah ada catatan masuk hari ini.', 'Already logged today.')
        : bi('Catat pengeluaran atau pemasukan besarmu.', 'Capture key spending or income.'),
      cta: bi('Catat', 'Add'),
      done: hasTxToday || manualDailyDone.includes('log-today'),
      Icon: Plus,
      tone: hasTxToday ? 'pos' : 'info',
      onClick: () => onOpenNewTx(),
    })

    items.push({
      id: 'checkin-today',
      title: bi('Check-in saldo 2 menit', '2-min balance check-in'),
      detail: checkinStreak > 0
        ? bi(`Streak aktif ${checkinStreak} minggu.`, `${checkinStreak}-week streak active.`)
        : bi('Cek sisa 4 pos tanpa ribet hitung receh.', 'Glance at your 4 buckets quickly.'),
      cta: 'Check-in',
      done: checkinStreak > 0 || manualDailyDone.includes('checkin-today'),
      Icon: CheckCircle2,
      tone: checkinStreak > 0 ? 'pos' : 'info',
      onClick: onOpenCheckin,
    })

    return items.slice(0, 4)
  }, [recurringRules, coolingItems, debtSummary, showDeficitBanner, recentTx, checkinStreak, manualDailyDone, today, bi, onNavigate, onOpenNewTx, onOpenCheckin])
  const dailyDoneCount = dailyActions.filter((it) => it.done).length

  const inc = summary?.income_minor || 0
  const exp = summary?.expense_minor || 0
  const net = summary?.net_savings_minor || 0
  const ratioTotal = Math.max(1, inc + exp + Math.max(0, net))
  const incPct = Math.round((inc / ratioTotal) * 100)
  const expPct = Math.round((exp / ratioTotal) * 100)
  const savPct = Math.max(0, 100 - incPct - expPct)

  const incDelta = summary?.income_delta_pct || 0
  const expDelta = summary?.expense_delta_pct || 0
  const netDelta = summary?.net_delta_pct || 0

  // Contextual Alerts (used by Lightweigh right column AND Beacon mobile 1/N stack)
  const contextualAlerts = useMemo(() => {
    const items: { id: string; title: string; detail: string; route: PageRoute; cta: string; tone: 'warn' | 'neg' | 'info' }[] = []
    if ((summary?.radar.burn_rate_alerts.length || 0) > 0) {
      const first = summary!.radar.burn_rate_alerts[0]
      items.push({
        id: 'burn',
        title: bi(`Pos ${bucketMeta[first.bucket as BucketKey]?.short || first.label} kepakai cepat`, `${bucketMeta[first.bucket as BucketKey]?.short || first.label} spending fast`),
        detail: bi(`Sudah ${Math.round(first.percent_spent)}% dari target bulan ini.`, `${Math.round(first.percent_spent)}% of monthly limit used.`),
        route: 'budgets',
        cta: bi('Lihat', 'Open'),
        tone: 'warn',
      })
    }
    if ((summary?.radar.cooling.waiting_count || 0) > 0) {
      items.push({
        id: 'cooling',
        title: bi(`${summary!.radar.cooling.waiting_count} barang lagi ditahan 48 jam`, `${summary!.radar.cooling.waiting_count} item(s) on 48h pause`),
        detail: bi('Cek lagi sebelum checkout.', 'Review before you buy.'),
        route: 'cooling',
        cta: bi('Cek', 'View'),
        tone: 'info',
      })
    }
    if ((summary?.radar.recurring_burden.cuttable_items.length || 0) > 0) {
      items.push({
        id: 'cut',
        title: bi(`${summary!.radar.recurring_burden.cuttable_items.length} langganan bisa di-cut`, `${summary!.radar.recurring_burden.cuttable_items.length} cuttable subscription(s)`),
        detail: bi('Cek tagihan yang jarang dipakai.', 'Check bills you rarely use.'),
        route: 'recurring',
        cta: bi('Cek', 'Check'),
        tone: 'neg',
      })
    }
    return items
  }, [summary, bucketMeta, bi])

  const currentMobileAlert = contextualAlerts.length > 0 ? contextualAlerts[alertIdx % contextualAlerts.length] : null

  // Mini area sparklines for Beacon mobile cards
  const recentDaily = (summary?.daily_series || []).slice(-14)
  const incSpark = useMemo(() => buildSparkline(recentDaily.map((d) => d.income_minor)), [recentDaily])
  const expSpark = useMemo(() => buildSparkline(recentDaily.map((d) => d.expense_minor)), [recentDaily])

  // Mobile Expenses Donut
  const topCats = (summary?.top_categories || []).slice(0, 5)
  const topCatsSum = Math.max(1, topCats.reduce((acc, c) => acc + c.total_minor, 0))
  const donutSegments = useMemo(() => {
    const r = 44
    const circ = 2 * Math.PI * r
    let offset = 0
    return topCats.map((c) => {
      const frac = c.total_minor / topCatsSum
      const dash = Math.max(2, frac * circ - 3)
      const seg = { ...c, r, circ, dash, offset }
      offset += frac * circ
      return seg
    })
  }, [topCats, topCatsSum])

  const radarAlertCount =
    (summary?.radar.burn_rate_alerts.length || 0) +
    (summary?.radar.small_frequent_leaks.length || 0) +
    (summary?.radar.recurring_burden.cuttable_items.length || 0)

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      {/* Deficit / Minus Balance Warning Banner (always top) */}
      {showDeficitBanner && (
        <section
          role="alert"
          className="order-0 kasku-popover-enter rounded-[16px] border border-[var(--neg-border)] bg-[var(--neg-bg)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3 min-w-0">
            <span className="w-9 h-9 rounded-full bg-[var(--neg-bar)] text-white flex items-center justify-center shrink-0 mt-0.5">
              <AlertTriangle size={17} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="text-[14.5px] font-bold text-[var(--neg-text)] m-0">
                {bi('Saldo Minus Terdeteksi', 'Negative Balance Detected')}
              </h2>
              <p className="text-[12.5px] text-[var(--ink-secondary)] mt-0.5 leading-relaxed">
                {negativeAccounts.length > 0
                  ? bi(
                      `Dompet ${negativeAccounts.map((a) => `${localizeAccountName(a.name, lang)} (${formatCompact(a.balance_minor, a.currency, lang)})`).join(', ')} lagi minus. Ini salah catat saldo awal atau memang pakai PayLater / utang?`,
                      `Wallet ${negativeAccounts.map((a) => `${localizeAccountName(a.name, lang)} (${formatCompact(a.balance_minor, a.currency, lang)})`).join(', ')} is negative. Wrong starting balance, or did you use PayLater / debt?`,
                    )
                  : bi(
                      `Total saldo bersihmu minus ${formatCompact(summary?.net_worth_minor || 0, cur, lang)}. Cek ulang saldo dompet atau pindahkan ke daftar Utang / PayLater.`,
                      `Your net balance is ${formatCompact(summary?.net_worth_minor || 0, cur, lang)}. Reconcile wallets or track it under Debts / PayLater.`,
                    )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              className="btn btn-secondary rounded-full min-h-[36px] text-xs px-3.5"
              onClick={() => onNavigate('accounts')}
            >
              {bi('Cocokkan Saldo', 'Reconcile Balance')}
            </button>
            <button
              type="button"
              className="btn btn-primary rounded-full min-h-[36px] text-xs px-3.5"
              onClick={() => {
                if (onRecordDebtDeficit) {
                  onRecordDebtDeficit(minNegativeAbs)
                } else {
                  onNavigate('debts')
                }
              }}
            >
              {bi('Catat ke Utang / PayLater', 'Log as Debt / PayLater')}
            </button>
          </div>
        </section>
      )}

      {/* First-run onboarding banner */}
      {isNewUser && (
        <section className="order-0 surface-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-[var(--border-strong)]">
          <div className="flex flex-col gap-1">
            <h2 className="text-[16px] font-bold text-[var(--ink-primary)]">
              {bi('Mulai dari 2 langkah cepat', 'Start in 2 quick steps')}
            </h2>
            <p className="text-[13px] text-[var(--ink-secondary)] leading-relaxed">
              {bi(
                'Batas 4 pos sudah siap pakai. Catat pemasukan atau pengeluaran pertamamu buat mulai lihat grafik.',
                'Your 4 buckets are ready. Log your first transaction to bring the charts alive.',
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button type="button" className="btn btn-secondary rounded-full" onClick={() => onNavigate('budgets')}>
              {bi('Atur Anggaran', 'Set Budgets')}
            </button>
            <button type="button" className="btn btn-primary rounded-full" onClick={() => onOpenNewTx()}>
              <Plus size={15} /> {bi('Catat Pertama', 'Add First Entry')}
            </button>
          </div>
        </section>
      )}

      {/* Debt Coverage Warning Banner (high visibility when cash < due/total debt) */}
      {summary?.debt_coverage && summary.debt_coverage.severity !== 'ok' && (
        <section
          role="alert"
          className={`order-1 rounded-[16px] border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
            summary.debt_coverage.severity === 'critical'
              ? 'bg-[var(--neg-bg)] border-[var(--neg-border)] text-[var(--neg-text)]'
              : 'bg-[var(--warn-bg)] border-[var(--warn-border)] text-[var(--warn-text)]'
          }`}
        >
          <div className="flex items-start gap-3 min-w-0">
            <AlertTriangle size={20} className="shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-[14.5px] font-bold">
                {summary.debt_coverage.severity === 'critical'
                  ? bi(
                      `Saldo saat ini kurang ${formatMoney(summary.debt_coverage.shortfall_this_month_minor, cur, lang)} untuk bayar cicilan bulan ini`,
                      `Current balance is short ${formatMoney(summary.debt_coverage.shortfall_this_month_minor, cur, lang)} for this month's installments`,
                    )
                  : bi(
                      `Total sisa utang melebihi saldo sebesar ${formatMoney(summary.debt_coverage.shortfall_total_minor, cur, lang)}`,
                      `Total remaining debt exceeds cash by ${formatMoney(summary.debt_coverage.shortfall_total_minor, cur, lang)}`,
                    )}
              </div>
              <div className="text-xs opacity-90 mt-1 leading-relaxed">
                {bi(
                  `Saldo tersedia: ${formatMoney(summary.debt_coverage.liquid_cash_minor, cur, lang)} · Cicilan bulan ini: ${formatMoney(summary.debt_coverage.due_this_month_minor, cur, lang)}${
                    summary.debt_coverage.nearest_due_name && summary.debt_coverage.nearest_due_date
                      ? ` · Terdekat: ${summary.debt_coverage.nearest_due_name} (${formatDateShort(summary.debt_coverage.nearest_due_date, lang)})`
                      : ''
                  }${
                    summary.debt_coverage.daily_needed_minor > 0
                      ? ` · Perlu sisihkan ~${formatMoney(summary.debt_coverage.daily_needed_minor, cur, lang)}/hari`
                      : ''
                  }`,
                  `Available cash: ${formatMoney(summary.debt_coverage.liquid_cash_minor, cur, lang)} · Due this month: ${formatMoney(summary.debt_coverage.due_this_month_minor, cur, lang)}${
                    summary.debt_coverage.nearest_due_name && summary.debt_coverage.nearest_due_date
                      ? ` · Next: ${summary.debt_coverage.nearest_due_name} (${formatDateShort(summary.debt_coverage.nearest_due_date, lang)})`
                      : ''
                  }`,
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('debts')}
            className="btn btn-primary rounded-full shrink-0 self-start sm:self-center text-xs px-4"
          >
            <CreditCard size={14} aria-hidden="true" />
            <span>{bi('Atur Cicilan', 'Manage Debts')}</span>
          </button>
        </section>
      )}

      {/* ROW 1 PRIORITY: Total Saldo / KPI Cards FIRST (desktop + mobile via order-1) */}
      <section data-tour="mob-balance" className="order-1 md:hidden pt-2 pb-1 flex flex-col items-center text-center gap-2">
        <div className="text-[12.5px] font-medium text-[var(--ink-muted)]">
          {bi('Saldo Total', 'Total Balance')}
        </div>
        <div className="flex items-center justify-center gap-2.5">
          <span className="text-[34px] font-semibold font-mono-num tracking-[-0.03em] text-[var(--ink-primary)] leading-none money-val">
            {formatMoney(summary?.net_worth_minor || 0, cur, lang)}
          </span>
          <button
            type="button"
            onClick={onTogglePrivacy}
            aria-label={privacyMode ? bi('Tampilkan nominal', 'Show amounts') : bi('Sembunyikan nominal', 'Hide amounts')}
            className="w-8 h-8 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--ink-secondary)] flex items-center justify-center cursor-pointer shrink-0"
          >
            {privacyMode ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
          </button>
        </div>
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12px]">
          <span className="text-[var(--ink-muted)]">{bi('Jatah / hari:', 'Daily limit:')}</span>
          <span className="font-mono-num font-semibold text-[var(--accent-primary)] money-val">
            {formatMoney(summary?.safe_to_spend.daily_minor || 0, cur, lang)}
          </span>
        </div>
      </section>

      <div data-tour="kpi-balance" className="order-1 hidden md:flex flex-col gap-3">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {/* KPI 1: Total Saldo */}
          <section className="surface-card p-5 flex flex-col justify-between gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-medium text-[var(--ink-muted)]">
                {bi('Total Saldo', 'Total Balance')}
              </span>
              <button
                type="button"
                onClick={onTogglePrivacy}
                aria-label={privacyMode ? bi('Tampilkan nominal', 'Show amounts') : bi('Sembunyikan nominal', 'Hide amounts')}
                className="w-7 h-7 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] text-[var(--ink-secondary)] flex items-center justify-center border-0 cursor-pointer transition-colors"
              >
                {privacyMode ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
              </button>
            </div>
            <div className={`text-[24px] font-semibold font-mono-num tracking-[-0.025em] leading-tight truncate money-val ${(summary?.net_worth_minor || 0) < 0 ? 'text-[var(--neg-text)]' : 'text-[var(--ink-primary)]'}`}>
              {formatMoney(summary?.net_worth_minor || 0, cur, lang)}
            </div>
            <div className="flex items-center gap-1.5 text-[12px]">
              <span className={`font-semibold font-mono-num ${netDelta >= 0 ? 'text-[var(--pos-text)]' : 'text-[var(--neg-text)]'}`}>
                {netDelta >= 0 ? '↗ ' : '↘ '}
                {Math.abs(netDelta).toFixed(1)}%
              </span>
              <span className="text-[var(--ink-muted)]">{cur}</span>
            </div>
          </section>

          {/* KPI 2: Pemasukan */}
          <button
            type="button"
            onClick={() => onNavigate('transactions')}
            className="surface-card surface-card-interactive p-5 text-left flex flex-col justify-between gap-2.5 cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-medium text-[var(--ink-muted)]">{bi('Pemasukan', 'Income')}</span>
              <span className="w-7 h-7 rounded-full bg-[var(--pos-bg)] text-[var(--pos-bar)] flex items-center justify-center">
                <ArrowUp size={14} aria-hidden="true" />
              </span>
            </div>
            <div className="text-[24px] font-semibold font-mono-num tracking-[-0.025em] text-[var(--ink-primary)] leading-tight truncate money-val">
              {formatMoney(inc, cur, lang)}
            </div>
            <div className="text-[12px] flex items-center gap-1.5">
              <span className="font-semibold font-mono-num text-[var(--pos-text)]">
                ↗ {Math.abs(incDelta).toFixed(1)}%
              </span>
              <span className="text-[var(--ink-muted)]">{bi('vs bln lalu', 'vs last mo')}</span>
            </div>
          </button>

          {/* KPI 3: Pengeluaran */}
          <button
            type="button"
            onClick={() => onNavigate('transactions')}
            className="surface-card surface-card-interactive p-5 text-left flex flex-col justify-between gap-2.5 cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-medium text-[var(--ink-muted)]">{bi('Pengeluaran', 'Expenses')}</span>
              <span className="w-7 h-7 rounded-full bg-[var(--neg-bg)] text-[var(--neg-bar)] flex items-center justify-center">
                <ArrowDown size={14} aria-hidden="true" />
              </span>
            </div>
            <div className="text-[24px] font-semibold font-mono-num tracking-[-0.025em] text-[var(--ink-primary)] leading-tight truncate money-val">
              {formatMoney(exp, cur, lang)}
            </div>
            <div className="text-[12px] flex items-center gap-1.5">
              <span className={`font-semibold font-mono-num ${expDelta > 0 ? 'text-[var(--neg-text)]' : 'text-[var(--pos-text)]'}`}>
                {expDelta >= 0 ? '↗ ' : '↘ '}
                {Math.abs(expDelta).toFixed(1)}%
              </span>
              <span className="text-[var(--ink-muted)]">{bi('vs bln lalu', 'vs last mo')}</span>
            </div>
          </button>

          {/* KPI 4: Jatah / Hari */}
          <button
            type="button"
            aria-expanded={showCalc}
            title={bi('Sisa anggaran dibagi sisa hari bulan ini', 'Remaining budget divided by remaining days this month')}
            onClick={() => setShowCalc((v) => !v)}
            className="surface-card surface-card-interactive p-5 text-left flex flex-col justify-between gap-2.5 cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-medium text-[var(--ink-muted)]">{bi('Jatah / Hari', 'Daily Limit')}</span>
              <span className="inline-flex items-center gap-0.5 text-[11.5px] font-semibold text-[var(--accent-primary)]">
                {bi('Rincian', 'Calc')}
                {showCalc ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </span>
            </div>
            <div className={`text-[24px] font-semibold font-mono-num tracking-[-0.025em] leading-tight truncate money-val ${(summary?.safe_to_spend.daily_minor || 0) < 0 ? 'text-[var(--neg-text)]' : 'text-[var(--ink-primary)]'}`}>
              {formatMoney(summary?.safe_to_spend.daily_minor || 0, cur, lang)}
            </div>
            <div className="h-[6px] w-full rounded-full overflow-hidden flex gap-0.5 bg-[var(--bar-track-bg)]">
              <div className="h-full bg-[#3A67C0]" style={{ width: `${incPct}%` }} />
              <div className="h-full bg-[#DF4346]" style={{ width: `${expPct}%` }} />
              <div className="h-full bg-[#229A56]" style={{ width: `${savPct}%` }} />
            </div>
          </button>
        </div>

        {/* Expandable Safe-to-Spend Calc Breakdown */}
        <div className="kasku-expand" data-open={showCalc} aria-hidden={!showCalc}>
          <div className="kasku-expand-inner">
            {summary && (
              <div className="surface-card p-4 grid grid-cols-2 sm:grid-cols-6 gap-3 text-xs font-mono-num money-val">
                <div>
                  <div className="text-[var(--ink-muted)]">{bi('Rencana', 'Planned')}</div>
                  <div className="font-bold text-[var(--ink-primary)] mt-0.5">{formatCompact(summary.safe_to_spend.planned_base_minor, cur, lang)}</div>
                </div>
                <div>
                  <div className="text-[var(--ink-muted)]">{bi('- Tabungan', '- Savings')}</div>
                  <div className="font-bold text-[var(--ink-primary)] mt-0.5">{formatCompact(summary.safe_to_spend.savings_reserved_minor, cur, lang)}</div>
                </div>
                <div>
                  <div className="text-[var(--ink-muted)]">{bi('- Rutin', '- Recurring')}</div>
                  <div className="font-bold text-[var(--ink-primary)] mt-0.5">{formatCompact(summary.safe_to_spend.unpaid_recurring_minor, cur, lang)}</div>
                </div>
                <div>
                  <div className="text-[var(--ink-muted)]">{bi('- Cicilan', '- Debts')}</div>
                  <div className="font-bold text-[var(--ink-primary)] mt-0.5">{formatCompact(summary.safe_to_spend.unpaid_debt_minor || 0, cur, lang)}</div>
                </div>
                <div>
                  <div className="text-[var(--ink-muted)]">{bi('- Terpakai', '- Spent')}</div>
                  <div className="font-bold text-[var(--ink-primary)] mt-0.5">{formatCompact(exp, cur, lang)}</div>
                </div>
                <div>
                  <div className="text-[var(--accent-primary)] font-semibold">÷ {summary.safe_to_spend.remaining_days} {bi('hr', 'd')}</div>
                  <div className={`font-bold mt-0.5 ${summary.safe_to_spend.daily_minor < 0 ? 'text-[var(--neg-text)]' : 'text-[var(--accent-primary)]'}`}>
                    {formatCompact(summary.safe_to_spend.daily_minor, cur, lang)}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Daily Focus Action Card ("Fokus Hari Ini") positioned BELOW Total Saldo on desktop & mobile */}
      {!isNewUser && dailyActions.length > 0 && (
        <section data-tour="daily-focus" className="order-2 surface-card p-4 sm:p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <KasKuMascot
                mood={showDeficitBanner ? 'alert' : dailyDoneCount === dailyActions.length ? 'happy' : 'calm'}
                size={30}
              />
              <h2 className="text-[14.5px] font-bold text-[var(--ink-primary)] m-0 truncate">
                {bi('Fokus Hari Ini', 'Today Focus')}
              </h2>
              <span
                className={`text-[11px] font-semibold font-mono-num px-2.5 py-0.5 rounded-full shrink-0 ${
                  dailyDoneCount === dailyActions.length
                    ? 'bg-[var(--pos-bg)] text-[var(--pos-text)]'
                    : 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                }`}
              >
                {dailyDoneCount}/{dailyActions.length} {bi('selesai', 'done')}
              </span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {onStartTour && (
                <button
                  type="button"
                  onClick={onStartTour}
                  className="hidden sm:inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-primary)] hover:underline bg-transparent border-0 p-1 cursor-pointer"
                >
                  <Sparkles size={12} aria-hidden="true" />
                  <span>{bi('Tur Singkat', 'Quick Tour')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setFocusOpen((v) => !v)}
                aria-expanded={focusOpen}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] bg-transparent border-0 p-1 cursor-pointer shrink-0"
              >
                <span>{focusOpen ? bi('Sembunyikan', 'Hide') : bi('Tampilkan', 'Show')}</span>
                {focusOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
            </div>
          </div>

          <div className="kasku-expand" data-open={focusOpen} aria-hidden={!focusOpen}>
            <div className="kasku-expand-inner">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5 pt-1">
                {dailyActions.map((item) => {
                  const toneRing =
                    item.tone === 'neg'
                      ? 'bg-[var(--neg-bg)] text-[var(--neg-bar)]'
                      : item.tone === 'warn'
                      ? 'bg-[var(--warn-bg)] text-[var(--warn-bar)]'
                      : item.tone === 'pos'
                      ? 'bg-[var(--pos-bg)] text-[var(--pos-bar)]'
                      : 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                  return (
                    <div
                      key={item.id}
                      className={`rounded-[12px] border p-3 flex flex-col justify-between gap-2.5 transition-colors ${
                        item.done
                          ? 'bg-[var(--bg-subtle)]/50 border-[var(--border-hairline)]'
                          : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => toggleDailyCheck(item.id)}
                          aria-pressed={item.done}
                          aria-label={bi(`Tandai selesai: ${item.title}`, `Toggle done: ${item.title}`)}
                          className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 border cursor-pointer transition-colors ${
                            item.done
                              ? 'bg-[var(--pos-bar)] border-[var(--pos-bar)] text-white'
                              : `${toneRing} border-transparent`
                          }`}
                        >
                          {item.done ? <Check size={13} strokeWidth={3} aria-hidden="true" /> : <item.Icon size={12} aria-hidden="true" />}
                        </button>
                        <div className="min-w-0 flex-1">
                          <div className={`text-[12.5px] font-semibold leading-snug ${item.done ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink-primary)]'}`}>
                            {item.title}
                          </div>
                          <div className="text-[11px] text-[var(--ink-muted)] mt-0.5 truncate">
                            {item.detail}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={item.onClick}
                        className="self-end inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--accent-primary)] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                      >
                        <span>{item.cta}</span>
                        <ArrowUpRight size={12} aria-hidden="true" />
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* =================================================================
          MOBILE FINTECH VIEW (md:hidden) - remaining modules below Fokus Hari Ini
         ================================================================= */}
      <div className="order-3 md:hidden flex flex-col gap-4">

        {/* 4 Equal Rounded-Square Quick Action Tiles (Beacon Invest) */}
        <section data-tour="mob-quick-actions" className="grid grid-cols-4 gap-2.5" aria-label={bi('Aksi cepat', 'Quick actions')}>
          <button
            type="button"
            onClick={() => onOpenNewTx({ type: 'expense' })}
            className="surface-card surface-card-interactive min-h-[76px] rounded-[16px] p-2.5 flex flex-col items-center justify-center gap-1.5 cursor-pointer"
          >
            <ArrowUpRight size={20} className="text-[var(--ink-primary)]" aria-hidden="true" />
            <span className="text-[11.5px] font-semibold text-[var(--ink-secondary)]">{bi('Keluar', 'Out')}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenNewTx({ type: 'income' })}
            className="surface-card surface-card-interactive min-h-[76px] rounded-[16px] p-2.5 flex flex-col items-center justify-center gap-1.5 cursor-pointer"
          >
            <ArrowDownLeft size={20} className="text-[var(--accent-primary)]" aria-hidden="true" />
            <span className="text-[11.5px] font-semibold text-[var(--ink-secondary)]">{bi('Masuk', 'In')}</span>
          </button>
          <button
            type="button"
            onClick={onOpenQuickCapture}
            className="surface-card surface-card-interactive min-h-[76px] rounded-[16px] p-2.5 flex flex-col items-center justify-center gap-1.5 cursor-pointer"
          >
            <Sparkles size={20} className="text-[var(--accent-primary)]" aria-hidden="true" />
            <span className="text-[11.5px] font-semibold text-[var(--ink-secondary)]">{bi('Tanya AI', 'Ask AI')}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenNewTx()}
            className="min-h-[76px] rounded-[16px] p-2.5 bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] border-0 flex flex-col items-center justify-center gap-1.5 cursor-pointer active:scale-[0.97] transition-transform shadow-[var(--shadow-active)]"
          >
            <Plus size={22} aria-hidden="true" />
            <span className="text-[11.5px] font-semibold">{bi('Catat', 'Add')}</span>
          </button>
        </section>

        {/* 2-Col Featured KPI Sparkline Cards (Beacon Blue #3A67C0 & Red #DF4346) */}
        <section data-tour="mob-sparklines" className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onNavigate('transactions')}
            className="surface-card surface-card-interactive rounded-[18px] p-4 text-left flex flex-col gap-2 cursor-pointer overflow-hidden"
          >
            <div className="text-[12px] font-medium text-[var(--ink-muted)]">{bi('Pemasukan', 'Income')}</div>
            <div className="text-[18px] font-semibold font-mono-num text-[var(--ink-primary)] truncate money-val">
              {formatCompact(inc, cur, lang)}
            </div>
            <svg viewBox="0 0 140 38" className="w-full h-[36px] mt-0.5" aria-hidden="true" preserveAspectRatio="none">
              <defs>
                <linearGradient id="mob-inc-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#3A67C0" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#3A67C0" stopOpacity="0.01" />
                </linearGradient>
              </defs>
              <path d={incSpark.area} fill="url(#mob-inc-fill)" />
              <path d={incSpark.line} fill="none" stroke="#3A67C0" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('transactions')}
            className="surface-card surface-card-interactive rounded-[18px] p-4 text-left flex flex-col gap-2 cursor-pointer overflow-hidden"
          >
            <div className="text-[12px] font-medium text-[var(--ink-muted)]">{bi('Pengeluaran', 'Expenses')}</div>
            <div className="text-[18px] font-semibold font-mono-num text-[var(--ink-primary)] truncate money-val">
              {formatCompact(exp, cur, lang)}
            </div>
            <svg viewBox="0 0 140 38" className="w-full h-[36px] mt-0.5" aria-hidden="true" preserveAspectRatio="none">
              <defs>
                <linearGradient id="mob-exp-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#DF4346" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#DF4346" stopOpacity="0.01" />
                </linearGradient>
              </defs>
              <path d={expSpark.area} fill="url(#mob-exp-fill)" />
              <path d={expSpark.line} fill="none" stroke="#DF4346" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </section>

        {/* Cyclable Alert Card (1/N) */}
        {currentMobileAlert && (
          <section className="surface-card rounded-[18px] p-4 flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1 flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold font-mono-num px-2 py-0.5 rounded-full bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                  {(alertIdx % contextualAlerts.length) + 1}/{contextualAlerts.length}
                </span>
                <span className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                  {currentMobileAlert.title}
                </span>
              </div>
              <p className="text-[12px] text-[var(--ink-muted)] truncate">{currentMobileAlert.detail}</p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate(currentMobileAlert.route)}
                className="btn btn-primary rounded-full min-h-[36px] px-3 text-xs"
              >
                {currentMobileAlert.cta}
              </button>
              {contextualAlerts.length > 1 && (
                <button
                  type="button"
                  onClick={() => setAlertIdx((i) => i + 1)}
                  aria-label={bi('Pengingat berikutnya', 'Next alert')}
                  className="w-9 h-9 rounded-full bg-[var(--bg-subtle)] text-[var(--ink-secondary)] flex items-center justify-center border-0 cursor-pointer"
                >
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              )}
            </div>
          </section>
        )}

        {/* Mobile Expenses Donut + Category Pills */}
        {topCats.length > 0 && (
          <section className="surface-card rounded-[20px] p-5 flex items-center gap-4">
            <div className="relative w-[108px] h-[108px] shrink-0">
              <svg viewBox="0 0 108 108" className="w-full h-full -rotate-90">
                <circle cx="54" cy="54" r="44" fill="none" stroke="var(--bar-track-bg)" strokeWidth="11" />
                {donutSegments.map((seg) => (
                  <circle
                    key={seg.category_id}
                    cx="54"
                    cy="54"
                    r={seg.r}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="11"
                    strokeLinecap="round"
                    strokeDasharray={`${seg.dash} ${seg.circ}`}
                    strokeDashoffset={-seg.offset}
                  />
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                <span className="text-[12.5px] font-bold font-mono-num text-[var(--ink-primary)] money-val">
                  {formatCompact(exp, cur, lang)}
                </span>
              </div>
            </div>
            <div className="flex-1 min-w-0 flex flex-col gap-1.5">
              {topCats.map((cat) => (
                <span
                  key={cat.category_id}
                  className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] text-[11.5px] font-medium text-[var(--ink-primary)] max-w-full"
                >
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: cat.color }} aria-hidden="true" />
                  <span className="truncate">{localizeCategoryName(cat.name, lang)}</span>
                </span>
              ))}
            </div>
          </section>
        )}

        {/* Mobile Recent Activity */}
        <section data-tour="mob-recent" className="surface-card rounded-[20px] p-5 flex flex-col gap-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-[15.5px] font-bold text-[var(--ink-primary)]">
              {bi('Transaksi Terbaru', 'Recent Activity')}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="text-xs font-semibold text-[var(--accent-primary)] bg-transparent border-0 p-0 cursor-pointer"
            >
              {bi('Semua →', 'All →')}
            </button>
          </div>
          {recentTx.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)] py-2">
              {bi('Belum ada transaksi bulan ini.', 'No transactions yet this month.')}
            </p>
          ) : (
            <ul className="list-none p-0 flex flex-col gap-3">
              {recentTx.slice(0, 5).map((t) => {
                const isInc = t.type === 'income'
                return (
                  <li key={t.id} className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                          isInc
                            ? 'bg-[var(--pos-bg)] text-[var(--pos-bar)]'
                            : 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)]'
                        }`}
                      >
                        <Receipt size={16} aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-semibold text-[var(--ink-primary)] truncate">
                          {t.note || (t.category_name ? localizeCategoryName(t.category_name, lang) : '') || (t.type === 'transfer' ? 'Transfer' : bi('Penyesuaian', 'Adjustment'))}
                        </div>
                        <div className="text-[11.5px] text-[var(--ink-muted)] truncate">
                          {formatDateShort(t.occurred_at, lang)} • {localizeAccountName(t.account_name, lang)}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`text-[13px] font-semibold font-mono-num shrink-0 money-val ${
                        isInc ? 'text-[var(--pos-text)]' : 'text-[var(--ink-primary)]'
                      }`}
                    >
                      {isInc ? '+' : t.type === 'expense' ? '-' : ''}
                      {formatCompact(Math.abs(t.amount_minor), t.currency, lang)}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>

      {/* =================================================================
          DESKTOP & TABLET VIEW (hidden md:flex) - Lightweigh (27253299)
         ================================================================= */}
      <div className="order-3 hidden md:flex flex-col gap-5">
        {/* Lightweigh Centered 3-Pill Quick Action Bar */}
        <div className="flex flex-wrap items-center justify-center gap-2.5 py-0.5">
          <button
            type="button"
            onClick={() => onOpenNewTx({ type: 'expense' })}
            className="btn btn-primary rounded-full px-5 shadow-[var(--shadow-active)]"
          >
            <Plus size={15} aria-hidden="true" />
            <span>{bi('Catat Transaksi', 'Add Transaction')}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenNewTx({ type: 'transfer' })}
            className="btn btn-secondary rounded-full px-5"
          >
            <ArrowLeftRight size={14} aria-hidden="true" />
            <span>Transfer</span>
          </button>
          <button
            type="button"
            onClick={onOpenCheckin}
            className="btn btn-secondary rounded-full px-5"
          >
            <CheckCircle2 size={14} className={checkinStreak > 0 ? 'text-[var(--pos-bar)]' : 'text-[var(--accent-primary)]'} aria-hidden="true" />
            <span>
              {checkinStreak > 0
                ? bi(`Check-in (${checkinStreak}m)`, `Check-in (${checkinStreak}w)`)
                : bi('Check-in 2 Mnt', '2-Min Check-in')}
            </span>
          </button>
        </div>

        {/* ROW 2: Lightweigh Asymmetric 7 / 5 Columns */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT (~60%): Cashflow Chart + Activity/Radar + Savings Simulator */}
          <div className="lg:col-span-7 flex flex-col gap-5 min-w-0">
            <div data-tour="cashflow-chart" className="flex">
              <CashflowChart series={summary?.daily_series || []} month={month} currency={cur} />
            </div>

            {/* Combined Recent Activity / Spending Radar card */}
            <section className="surface-card p-6 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="seg-group relative rounded-full grid grid-cols-2 p-[3px]" role="tablist" aria-label={bi('Aktivitas dan radar', 'Activity and radar')}>
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-[3px] left-[3px] w-[calc((100%-6px)/2)] rounded-full bg-[var(--seg-active-bg)] shadow-[0_2px_6px_rgba(17,18,22,0.16)] transition-transform duration-180 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    style={{ transform: `translateX(${lowerTab === 'activity' ? 0 : 100}%)` }}
                  />
                  <button
                    type="button"
                    role="tab"
                    aria-selected={lowerTab === 'activity'}
                    aria-pressed={lowerTab === 'activity'}
                    onClick={() => setLowerTab('activity')}
                    className={`seg-btn relative z-10 rounded-full !bg-transparent !shadow-none whitespace-nowrap ${
                      lowerTab === 'activity' ? '!text-[var(--seg-active-text)]' : ''
                    }`}
                  >
                    {bi('Aktivitas Terbaru', 'Recent Activity')}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={lowerTab === 'radar'}
                    aria-pressed={lowerTab === 'radar'}
                    onClick={() => setLowerTab('radar')}
                    className={`seg-btn relative z-10 rounded-full !bg-transparent !shadow-none whitespace-nowrap ${
                      lowerTab === 'radar' ? '!text-[var(--seg-active-text)]' : ''
                    }`}
                  >
                    {bi('Radar Pengeluaran', 'Spending Radar')}
                    {radarAlertCount > 0 ? ` (${radarAlertCount})` : ''}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate(lowerTab === 'activity' ? 'transactions' : 'recurring')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] bg-transparent border-0 p-0 cursor-pointer"
                >
                  <span>{lowerTab === 'activity' ? bi('Lihat semua', 'View all') : bi('Cek rutin', 'Review bills')}</span>
                  <ArrowUpRight size={14} aria-hidden="true" />
                </button>
              </div>

              <div key={lowerTab} className="kasku-tab-enter">
              {lowerTab === 'activity' ? (
                recentTx.length === 0 ? (
                  <p className="text-xs text-[var(--ink-muted)] py-4">
                    {bi('Belum ada transaksi bulan ini.', 'No transactions yet this month.')}
                  </p>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {recentTx.slice(0, 6).map((t, idx) => {
                      const isInc = t.type === 'income'
                      return (
                        <div
                          key={t.id}
                          className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[12px] transition-colors ${
                            idx % 2 === 1 ? 'bg-[var(--bg-subtle)]/55' : 'bg-transparent'
                          } hover:bg-[var(--bg-subtle)]`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                                isInc
                                  ? 'bg-[var(--pos-bg)] text-[var(--pos-bar)]'
                                  : 'bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--ink-secondary)]'
                              }`}
                            >
                              <Receipt size={15} aria-hidden="true" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-[13.5px] font-semibold text-[var(--ink-primary)] truncate">
                                {t.note || (t.category_name ? localizeCategoryName(t.category_name, lang) : '') || (t.type === 'transfer' ? 'Transfer' : bi('Penyesuaian', 'Adjustment'))}
                              </div>
                              <div className="text-[11.5px] text-[var(--ink-muted)] truncate">
                                {formatDateShort(t.occurred_at, lang)} • {localizeAccountName(t.account_name, lang)}
                              </div>
                            </div>
                          </div>
                          <span
                            className={`text-[13.5px] font-semibold font-mono-num shrink-0 money-val ${
                              isInc ? 'text-[var(--pos-text)]' : 'text-[var(--ink-primary)]'
                            }`}
                          >
                            {isInc ? '+' : t.type === 'expense' ? '-' : ''}
                            {formatMoney(Math.abs(t.amount_minor), t.currency, lang)}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                )
              ) : (
                <div className="flex flex-col gap-2.5 text-sm">
                  <button
                    type="button"
                    onClick={() => onNavigate('recurring')}
                    className="w-full text-left p-3.5 rounded-[12px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] flex items-start gap-2.5 cursor-pointer transition-colors"
                  >
                    <Repeat size={16} className="text-[var(--accent-primary)] mt-0.5 shrink-0" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-[var(--ink-primary)] text-[13px]">
                        {bi('Tagihan rutin:', 'Recurring bills:')}{' '}
                        <span className="money-val font-mono-num">
                          {formatCompact(summary?.radar.recurring_burden.total_monthly_minor || 0, cur, lang)}
                        </span>
                      </div>
                      <div className="text-xs text-[var(--ink-muted)] mt-0.5">
                        {summary?.radar.recurring_burden.percent_of_plan || 0}% {bi('dari rencana bulan ini', 'of monthly plan')}
                        {(summary?.radar.recurring_burden.cuttable_items.length || 0) > 0 &&
                          (lang === 'en'
                            ? ` • ${summary?.radar.recurring_burden.cuttable_items.length} cuttable`
                            : ` • ${summary?.radar.recurring_burden.cuttable_items.length} bisa di-cut`)}
                      </div>
                    </div>
                    <ArrowUpRight size={14} className="text-[var(--ink-muted)] shrink-0 mt-0.5" aria-hidden="true" />
                  </button>

                  {(summary?.radar.burn_rate_alerts || []).map((al) => {
                    const bLabel = bucketMeta[al.bucket as BucketKey]?.short || al.label
                    return (
                      <button
                        key={al.bucket}
                        type="button"
                        onClick={() => onNavigate('budgets')}
                        className="w-full text-left p-3.5 rounded-[12px] bg-[var(--warn-bg)] text-[var(--warn-text)] flex items-start gap-2.5 border-0 cursor-pointer hover:brightness-95 transition"
                      >
                        <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                        <span className="text-xs font-medium flex-1">
                          {lang === 'en'
                            ? `${bLabel} bucket pace is ahead of schedule (${Math.round(al.percent_spent)}% used vs ${Math.round(al.month_elapsed_pct)}% of month).`
                            : al.message}
                        </span>
                        <ArrowUpRight size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
                      </button>
                    )
                  })}

                  {(summary?.radar.small_frequent_leaks || []).map((lk) => (
                    <button
                      key={lk.category_name}
                      type="button"
                      onClick={() => onNavigate('transactions')}
                      className="w-full text-left p-3.5 rounded-[12px] bg-[var(--neg-bg)] text-[var(--neg-text)] flex items-start gap-2.5 border-0 cursor-pointer hover:brightness-95 transition"
                    >
                      <TrendingDown size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                      <span className="text-xs font-medium flex-1">
                        {lang === 'en' ? (
                          <>
                            Small drips: <strong>{localizeCategoryName(lk.category_name, lang)}</strong> ({lk.count} small spends, total{' '}
                            <span className="money-val font-mono-num">{formatCompact(lk.total_minor, cur, lang)}</span>).
                          </>
                        ) : (
                          <>
                            Jajan berulang: <strong>{lk.category_name}</strong> ({lk.count}x transaksi kecil, total{' '}
                            <span className="money-val font-mono-num">{formatCompact(lk.total_minor, cur, lang)}</span>).
                          </>
                        )}
                      </span>
                      <ArrowUpRight size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={() => onNavigate('cooling')}
                    className="w-full text-left p-3.5 rounded-[12px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] flex items-start gap-2.5 cursor-pointer transition-colors"
                  >
                    <Clock size={16} className="text-[var(--accent-primary)] mt-0.5 shrink-0" aria-hidden="true" />
                    <div className="text-xs text-[var(--ink-secondary)] flex-1">
                      <strong>{summary?.radar.cooling.waiting_count || 0}</strong>{' '}
                      {bi('barang lagi ditahan 48 jam •', 'items on 48h pause •')}{' '}
                      <strong className="text-[var(--pos-text)] money-val font-mono-num">
                        {formatCompact(coolingSaved, cur, lang)}
                      </strong>{' '}
                      {bi('berhasil dihemat.', 'saved by skipping.')}
                    </div>
                    <ArrowUpRight size={14} className="text-[var(--ink-muted)] shrink-0 mt-0.5" aria-hidden="true" />
                  </button>
                </div>
              )}
              </div>
            </section>

            <FutureSelfSimulator
              currency={cur}
              coolingSavedMinor={coolingSaved}
              defaultMonthlyMinor={savingsBucketLimit}
              recurringRules={recurringRules}
              monthlyIncomeMinor={monthlyIncomeMinor}
              plannedExpenseMinor={plannedExpenseMinor}
              liquidCashMinor={liquidCashMinor}
            />
          </div>

          {/* RIGHT (~40%): 4 Pos Obsidian + Lightweigh Stacked Alerts + Gauge + Weekly */}
          <div className="lg:col-span-5 flex flex-col gap-5 min-w-0">
            {/* Dark #101921 4 Pos Bulan Ini */}
            <section data-tour="buckets-card" className="card-obsidian rounded-[18px] p-5 flex flex-col gap-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-[10px] hero-glass flex items-center justify-center text-white">
                    <Target size={16} aria-hidden="true" />
                  </span>
                  <h2 className="text-[15.5px] font-bold text-white">
                    {bi('4 Pos Bulan Ini', 'Monthly Buckets')}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('budgets')}
                  className="h-8 px-3.5 rounded-full bg-white text-[#101921] hover:bg-white/90 text-[12px] font-semibold border-0 cursor-pointer transition-colors"
                >
                  + {bi('Atur', 'Edit')}
                </button>
              </div>

              <div className="flex flex-col gap-2.5">
                {buckets.map((b) => {
                  const meta = bucketMeta[b.bucket]
                  const Icon = BUCKET_ICONS[b.bucket]
                  const pct = Math.min(100, Math.max(0, Math.round(b.percent)))
                  const isOver = b.status === 'over'
                  return (
                    <button
                      key={b.bucket}
                      type="button"
                      onClick={() => onFilterBucket(b.bucket)}
                      className="w-full flex items-center gap-2.5 p-2.5 rounded-[12px] bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.06] cursor-pointer text-left transition-colors"
                    >
                      <span className="w-7 h-7 rounded-full bg-white/10 text-white flex items-center justify-center shrink-0">
                        <Icon size={14} aria-hidden="true" />
                      </span>
                      <span className="text-[13px] font-medium text-white truncate flex-1">
                        {meta.label}
                      </span>
                      <div className="hidden sm:block w-[68px] h-[5px] rounded-full bg-white/15 overflow-hidden shrink-0">
                        <div
                          className="h-full rounded-full transition-[width,background-color] duration-250"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: isOver ? '#DF4346' : '#6B9BF5',
                          }}
                        />
                      </div>
                      <span className="text-[11.5px] font-mono-num text-[#D5DAE3] whitespace-nowrap shrink-0 money-val">
                        {formatCompact(b.spent_minor, cur, lang)} / {b.limit_minor > 0 ? formatCompact(b.limit_minor, cur, lang) : '-'}
                      </span>
                      <ChevronRight size={14} className="text-[#8E9EB5] shrink-0" aria-hidden="true" />
                    </button>
                  )
                })}
              </div>
            </section>

            {/* Lightweigh Stacked Contextual Alerts */}
            <div className="flex flex-col gap-2.5">
              {contextualAlerts.length === 0 ? (
                <div className="surface-card p-4 flex items-center gap-3">
                  <span className="w-9 h-9 rounded-full bg-[var(--pos-bg)] text-[var(--pos-bar)] flex items-center justify-center shrink-0">
                    <CheckCircle2 size={17} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                      {bi('Semua pos aman terkendali', 'All buckets on track')}
                    </div>
                    <div className="text-[12px] text-[var(--ink-muted)]">
                      {bi('Belum ada peringatan penting bulan ini.', 'No urgent alerts right now.')}
                    </div>
                  </div>
                </div>
              ) : (
                contextualAlerts.map((al) => {
                  const Icon = al.tone === 'neg' ? Repeat : al.tone === 'warn' ? AlertTriangle : Clock
                  const toneCls =
                    al.tone === 'neg'
                      ? 'bg-[var(--neg-bg)] text-[var(--neg-bar)]'
                      : al.tone === 'warn'
                      ? 'bg-[var(--warn-bg)] text-[var(--warn-bar)]'
                      : 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                  return (
                    <button
                      key={al.id}
                      type="button"
                      onClick={() => onNavigate(al.route)}
                      className="surface-card surface-card-interactive p-4 text-left flex items-center gap-3 cursor-pointer"
                    >
                      <span className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${toneCls}`}>
                        <Icon size={17} aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13.5px] font-semibold text-[var(--ink-primary)] truncate">
                          {al.title}
                        </div>
                        <div className="text-[12px] text-[var(--ink-muted)] truncate">
                          {al.detail}
                        </div>
                      </div>
                      <ArrowUpRight size={15} className="text-[var(--ink-muted)] shrink-0" aria-hidden="true" />
                    </button>
                  )
                })
              )}
            </div>

            <NetWorthGaugeCard
              accounts={accounts}
              availableMinor={summary?.safe_to_spend.remaining_minor || 0}
              spentMinor={exp}
              recurringMinor={summary?.safe_to_spend.unpaid_recurring_minor || 0}
              netWorthMinor={summary?.net_worth_minor || 0}
              currency={cur}
              onNavigate={onNavigate}
            />

            <WeeklySummaryCard
              series={summary?.daily_series || []}
              currency={cur}
              checkinStreak={checkinStreak}
              onOpenCheckin={onOpenCheckin}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
