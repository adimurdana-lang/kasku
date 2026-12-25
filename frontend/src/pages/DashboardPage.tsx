import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Plus,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Eye,
  EyeOff,
  Repeat,
  AlertTriangle,
  Calendar,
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
  ShieldCheck,
  Percent,
} from 'lucide-react'
import type {
  Account,
  BucketKey,
  CoolingItem,
  DebtSummary,
  PageRoute,
  RecurringRule,
  SummaryResponse,
  Transaction,
} from '../types'
import {
  formatCompact,
  formatDateShort,
  formatMoney,
  getBucketMeta,
  localizeAccountName,
  localizeAccountType,
  localizeCategoryName,
  todayIso,
} from '../lib/format'
import { usePreferences } from '../lib/preferences'
import { CashflowChart } from '../components/CashflowChart'
import { NetWorthGaugeCard } from '../components/NetWorthGaugeCard'
import { WeeklySummaryCard } from '../components/WeeklySummaryCard'
import { FutureSelfSimulator } from '../components/FutureSelfSimulator'
import { KasKuMascot } from '../components/KasKuMascot'
import { KasKuLogo } from '../components/KasKuLogo'
import { ContactlessSvg, EmvChipSvg, VaultCard3D, WalletDeck3D } from '../components/ui/WalletStack3D'
import { AnimatedMoney } from '../components/ui/AnimatedMoney'
import { GlidingTabs } from '../components/ui/GlidingTabs'
import { useSlideDirection } from '../lib/useSlideDirection'
import type { DashSection } from '../lib/routing'
import type { TxDraftInitial } from '../components/TransactionSheet'

interface Props {
  accounts: Account[]
  summary: SummaryResponse | null
  recentTx: Transaction[]
  month: string
  userName?: string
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
  dashSection?: DashSection
  onDashSectionChange?: (section: DashSection) => void
}

const BUCKET_ICONS: Record<BucketKey, typeof Wallet> = {
  needs: Wallet,
  education: BookOpen,
  hedon: Sparkles,
  savings: PiggyBank,
}

function buildFinstackCurve(
  dailyPoints: Array<{ date: string; income_minor: number; expense_minor: number }>,
  kind: 'income' | 'expense',
  month: string,
  todayStr: string,
  w = 180,
  h = 84,
): { line: string; area: string; nodeXPct: number; nodeYPct: number; hasData: boolean } {
  const padX = 6
  const topY = 14
  const baseY = h - 14
  const spanY = baseY - topY

  // Slice strictly to elapsed dates when viewing the active month so unrecorded future days stay excluded
  const currentMonthStr = todayStr.slice(0, 7)
  const relevant = dailyPoints
    .filter((pt) => (month === currentMonthStr ? pt.date <= todayStr : true))
    .map((pt) => Math.max(0, kind === 'income' ? pt.income_minor : pt.expense_minor))

  const cumulative: number[] = []
  let running = 0
  for (const v of relevant) {
    running += v
    cumulative.push(running)
  }

  // Honest flat baseline when total is zero (no fabricated dummy upward curve)
  if (running <= 0) {
    const line = `M ${padX} ${baseY} L ${w - padX} ${baseY}`
    const area = `${line} L ${w - padX} ${h} L ${padX} ${h} Z`
    return {
      line,
      area,
      nodeXPct: ((w - padX) / w) * 100,
      nodeYPct: (baseY / h) * 100,
      hasData: false,
    }
  }

  const sampled =
    cumulative.length <= 16
      ? cumulative
      : cumulative.filter(
          (_, idx) =>
            idx === 0 ||
            idx === cumulative.length - 1 ||
            idx % Math.ceil(cumulative.length / 14) === 0,
        )
  const safePts = sampled.length >= 2 ? sampled : [0, sampled[0]]
  const maxV = Math.max(1, ...safePts)
  const coords = safePts.map((v, i) => ({
    x: padX + (i / (safePts.length - 1)) * (w - padX * 2),
    y: baseY - (v / maxV) * spanY,
  }))

  let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[i]
    const p1 = coords[i + 1]
    const cx = ((p0.x + p1.x) / 2).toFixed(1)
    d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`
  }
  const last = coords[coords.length - 1]
  const area = `${d} L ${last.x.toFixed(1)} ${h} L ${coords[0].x.toFixed(1)} ${h} Z`
  return {
    line: d,
    area,
    nodeXPct: (last.x / w) * 100,
    nodeYPct: (last.y / h) * 100,
    hasData: true,
  }
}

function formatGreetingDate(lang: 'id' | 'en'): string {
  const d = new Date()
  const locale = lang === 'en' ? 'en-US' : 'id-ID'
  return d.toLocaleDateString(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

export function DashboardPage({
  accounts,
  summary,
  recentTx,
  month,
  userName = '',
  privacyMode,
  onTogglePrivacy,
  onOpenNewTx,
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
  onRecordDebtDeficit,
  dashSection: controlledDashSection,
  onDashSectionChange,
}: Props) {
  const { lang, bi } = usePreferences()
  const bucketMeta = getBucketMeta(lang)
  const [internalDashSection, setInternalDashSection] = useState<DashSection>('overview')
  const dashSection = controlledDashSection ?? internalDashSection
  const setDashSection = (next: DashSection) => {
    if (onDashSectionChange) onDashSectionChange(next)
    else setInternalDashSection(next)
  }
  const dashIdx = dashSection === 'overview' ? 0 : dashSection === 'buckets' ? 1 : dashSection === 'analytics' ? 2 : 3
  const dashSlideCls = useSlideDirection(dashIdx)
  const [showCalc, setShowCalc] = useState(false)
  const [mobCardIdx, setMobCardIdx] = useState(0)
  const mobCarouselRafRef = useRef<number | null>(null)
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

  const firstName = useMemo(() => {
    const clean = userName.trim()
    if (!clean) return bi('Teman', 'there')
    if (clean.toLowerCase().startsWith('akun demo')) return bi('Pengunjung Demo', 'Demo Guest')
    return clean.split(/\s+/)[0]
  }, [userName, bi])

  const greetingDate = useMemo(() => formatGreetingDate(lang), [lang])

  const cur = summary?.base_currency || 'IDR'
  const buckets = summary?.buckets || []
  const activeAccounts = useMemo(() => accounts.filter((a) => !a.is_archived), [accounts])
  const hasAnyBudget = buckets.some((b) => b.limit_minor > 0)
  const isNewUser = recentTx.length === 0 && !hasAnyBudget
  const coolingSaved = summary?.radar.cooling.saved_minor || 0
  const savingsBucketLimit = buckets.find((b) => b.bucket === 'savings')?.limit_minor || 200_000
  const negativeAccounts = useMemo(
    () => activeAccounts.filter((a) => a.balance_minor < 0),
    [activeAccounts],
  )
  const minNegativeAbs = useMemo(() => {
    const net = summary?.net_worth_minor || 0
    if (negativeAccounts.length > 0) {
      return Math.max(...negativeAccounts.map((a) => Math.abs(a.base_balance_minor || a.balance_minor)))
    }
    return net < 0 ? Math.abs(net) : 0
  }, [negativeAccounts, summary?.net_worth_minor])
  const showDeficitBanner = negativeAccounts.length > 0 || (summary?.net_worth_minor || 0) < 0

  const inc = summary?.income_minor || 0
  const exp = summary?.expense_minor || 0
  const incDelta = summary?.income_delta_pct || 0
  const expDelta = summary?.expense_delta_pct || 0
  const netDelta = summary?.net_delta_pct || 0
  const paylaterPct = debtSummary?.paylater_ratio_pct || 0

  const allDaily = summary?.daily_series || []
  const incCurve = useMemo(
    () => buildFinstackCurve(allDaily, 'income', month, today),
    [allDaily, month, today],
  )
  const expCurve = useMemo(
    () => buildFinstackCurve(allDaily, 'expense', month, today),
    [allDaily, month, today],
  )

  // Daily focus checklist ("Fokus Hari Ini")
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

    if (paylaterPct > 10 || showDeficitBanner) {
      items.push({
        id: 'debt-guard',
        title: paylaterPct > 10
          ? bi(`PayLater ${paylaterPct.toFixed(1)}% (di atas 10%)`, `PayLater ${paylaterPct.toFixed(1)}% (over 10%)`)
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
        : bi('Cek sisa pos anggaran tanpa ribet hitung receh.', 'Glance at your budget envelopes quickly.'),
      cta: 'Check-in',
      done: checkinStreak > 0 || manualDailyDone.includes('checkin-today'),
      Icon: CheckCircle2,
      tone: checkinStreak > 0 ? 'pos' : 'info',
      onClick: onOpenCheckin,
    })

    return items.slice(0, 4)
  }, [
    recurringRules,
    coolingItems,
    paylaterPct,
    showDeficitBanner,
    recentTx,
    checkinStreak,
    manualDailyDone,
    today,
    bi,
    onNavigate,
    onOpenNewTx,
    onOpenCheckin,
  ])

  const dailyDoneCount = dailyActions.filter((it) => it.done).length
  const dailyPendingCount = dailyActions.length - dailyDoneCount

  const radarAlertCount =
    (summary?.radar.burn_rate_alerts.length || 0) +
    (summary?.radar.small_frequent_leaks.length || 0) +
    (summary?.radar.recurring_burden.cuttable_items.length || 0)

  const focusBadgeCount = dailyPendingCount + radarAlertCount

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

  return (
    <div className="@container flex flex-col gap-5 sm:gap-6">
      {/* Greeting Row: strictly 2 lines left, Date pill right; sticky centered 4-tab pill follows full-page scroll */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5 @[960px]:min-h-[68px]">
        <div className="min-w-0 max-w-full @[960px]:max-w-[245px] @[1140px]:max-w-[320px]">
          <h2 className="m-0 flex flex-col gap-0.5 tracking-[-0.035em] text-[var(--ink-primary)] min-w-0">
            <span className="block text-[20px] sm:text-[22px] @[1140px]:text-[24px] font-semibold leading-[1.22] text-[var(--ink-secondary)] truncate max-w-full">
              {bi('Selamat Datang,', 'Welcome Back,')}
            </span>
            <span
              title={firstName}
              className="block text-[23px] sm:text-[24px] @[1140px]:text-[29px] font-extrabold leading-[1.26] pb-1 -mb-1 truncate max-w-full"
            >
              {firstName}
            </span>
          </h2>
        </div>

        <div className="kasku-glass-chrome inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[var(--glass-bg-strong)] border border-[var(--glass-border-outer)] shadow-[var(--shadow-card),var(--glass-highlight)] text-[12px] font-semibold text-[var(--ink-secondary)] max-w-full shrink-0">
          <Calendar size={14} className="text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">{greetingDate}</span>
        </div>
      </div>

      {/* Sticky Centered 4-Section Pill Switcher (direct sibling so position: sticky follows full page scroll) */}
      <div className="sticky top-[calc(max(1rem,env(safe-area-inset-top))+56px)] md:top-3 z-[15] flex items-center justify-center w-full pointer-events-none @[960px]:-mt-[82px] @[960px]:mb-[10px]">
        <GlidingTabs
          dataTour="dash-sections"
          variant="finstack"
          enableArrowShortcut
          ariaLabel={bi('Bagian dashboard', 'Dashboard sections')}
          value={dashSection}
          onChange={(id) => setDashSection(id)}
          className="pointer-events-auto"
          buttonClassName="!px-2.5 sm:!px-3 @[960px]:!px-2.5 @[1140px]:!px-3.5 !text-[12px] @[1140px]:!text-[12.5px]"
          items={[
            { id: 'overview', label: bi('Ringkasan', 'Overview'), shortLabel: bi('Ringkas', 'Home') },
            { id: 'buckets', label: bi('Pos & Dompet', 'Envelopes & Wallets'), shortLabel: bi('Pos', 'Envelopes') },
            { id: 'analytics', label: bi('Analitik & Simulasi', 'Analytics & Sim'), shortLabel: bi('Analitik', 'Charts') },
            {
              id: 'focus',
              label: bi('Fokus & Radar', 'Focus & Radar'),
              shortLabel: bi('Fokus', 'Focus'),
              badge:
                focusBadgeCount > 0 ? (
                  <span
                    className={`text-[10.5px] font-bold font-mono-num px-1.5 py-0.5 rounded-full leading-none ${
                      dashSection === 'focus'
                        ? 'bg-[var(--nav-active-chip-bg)] text-[var(--nav-active-text)]'
                        : 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)]'
                    }`}
                  >
                    {focusBadgeCount}
                  </span>
                ) : undefined,
            },
          ]}
        />
      </div>

      {/* High-Priority System Warnings (visible across all dashboard sections) */}
      {showDeficitBanner && (
        <section
          role="alert"
          className="kasku-popover-enter rounded-[18px] border border-[var(--neg-border)] bg-[var(--neg-bg)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3 min-w-0">
            <span className="w-9 h-9 rounded-full bg-[var(--neg-bar)] text-[var(--neg-bar-ink)] flex items-center justify-center shrink-0 mt-0.5">
              <AlertTriangle size={17} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 className="text-[14.5px] font-bold text-[var(--neg-text)] m-0">
                {bi('Saldo Minus Terdeteksi', 'Negative Balance Detected')}
              </h3>
              <p className="text-[12.5px] text-[var(--ink-secondary)] mt-0.5 leading-relaxed m-0">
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
            <button type="button" className="btn btn-secondary rounded-full min-h-[36px] text-xs px-3.5" onClick={() => onNavigate('accounts')}>
              {bi('Cocokkan Saldo', 'Reconcile Balance')}
            </button>
            <button
              type="button"
              className="btn btn-primary rounded-full min-h-[36px] text-xs px-3.5"
              onClick={() => (onRecordDebtDeficit ? onRecordDebtDeficit(minNegativeAbs) : onNavigate('debts'))}
            >
              {bi('Catat ke Utang', 'Log as Debt')}
            </button>
          </div>
        </section>
      )}

      {summary?.debt_coverage && summary.debt_coverage.severity !== 'ok' && (
        <section
          role="alert"
          className={`rounded-[18px] border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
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
                      `Saldo kurang ${formatMoney(summary.debt_coverage.shortfall_this_month_minor, cur, lang)} untuk bayar cicilan bulan ini`,
                      `Balance is short ${formatMoney(summary.debt_coverage.shortfall_this_month_minor, cur, lang)} for this month's installments`,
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
          <button type="button" onClick={() => onNavigate('debts')} className="btn btn-primary rounded-full shrink-0 self-start sm:self-center text-xs px-4">
            <CreditCard size={14} aria-hidden="true" />
            <span>{bi('Atur Cicilan', 'Manage Debts')}</span>
          </button>
        </section>
      )}

      {isNewUser && (
        <section className="surface-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-[var(--border-strong)]">
          <div className="flex flex-col gap-1">
            <h3 className="text-[16px] font-bold text-[var(--ink-primary)] m-0">
              {bi('Mulai dari 2 langkah cepat', 'Start in 2 quick steps')}
            </h3>
            <p className="text-[13px] text-[var(--ink-secondary)] leading-relaxed m-0">
              {bi(
                'Pos anggaran sudah siap pakai. Catat pemasukan atau pengeluaran pertamamu buat mulai lihat grafik.',
                'Your budget envelopes are ready. Log your first transaction to bring the charts alive.',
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

      {/* =================================================================
          SECTION 1: RINGKASAN / OVERVIEW (Calm Finstack 27507246 layout)
         ================================================================= */}
      {dashSection === 'overview' && (
        <div key="overview" className={`${dashSlideCls} flex flex-col gap-5`}>
          {/* Row 1: 6 + 3 + 3 asymmetric Finstack Hero Balance + Mint Income + Rose Spending */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
            {/* Total Balance Hero Card (6 cols) */}
            <section
              data-tour="kpi-balance"
              className="lg:col-span-6 surface-card p-5 sm:p-6 flex flex-col justify-between gap-5"
            >
              <div className="flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[13px] font-medium text-[var(--ink-muted)]">
                      {bi('Kekayaan Bersih', 'Net Worth')}
                    </span>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[11px] font-semibold text-[var(--ink-muted)] whitespace-nowrap">
                      {cur} · {month}
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-expanded={showCalc}
                    onClick={() => setShowCalc((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] cursor-pointer transition-colors shrink-0"
                  >
                    <span className="w-2 h-2 rounded-full bg-[#30D086] shrink-0" aria-hidden="true" />
                    <span className="text-[11.5px] font-medium text-[var(--ink-muted)]">
                      {bi('Jatah / Hari', 'Daily Limit')}
                    </span>
                    <span
                      className={`text-[12px] font-bold font-mono-num money-val ${
                        (summary?.safe_to_spend.daily_minor || 0) < 0 ? 'text-[var(--neg-text)]' : 'text-[var(--ink-primary)]'
                      }`}
                    >
                      <AnimatedMoney
                        value={summary?.safe_to_spend.daily_minor || 0}
                        format={(n) => formatMoney(n, cur, lang)}
                      />
                    </span>
                    {showCalc ? (
                      <ChevronUp size={13} className="text-[var(--ink-muted)]" aria-hidden="true" />
                    ) : (
                      <ChevronDown size={13} className="text-[var(--ink-muted)]" aria-hidden="true" />
                    )}
                  </button>
                </div>

                {!summary ? (
                  <div className="flex flex-col gap-2.5 py-1" aria-busy="true" aria-label={bi('Memuat saldo...', 'Loading balance...')}>
                    <div className="kasku-skeleton h-[34px] w-[220px] max-w-[80%] rounded-[10px]" />
                    <div className="kasku-skeleton h-[16px] w-[190px] max-w-[70%] rounded-[8px]" />
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-3">
                      <span
                        data-tour="mob-balance"
                        className={`text-[30px] sm:text-[36px] font-bold font-mono-num tracking-[-0.03em] leading-none money-val truncate ${
                          (summary.net_worth_minor || 0) < 0 ? 'text-[var(--neg-text)]' : 'text-[var(--ink-primary)]'
                        }`}
                      >
                        <AnimatedMoney
                          value={summary.net_worth_minor || 0}
                          format={(n) => formatMoney(n, cur, lang)}
                        />
                      </span>
                      <button
                        type="button"
                        onClick={onTogglePrivacy}
                        aria-label={privacyMode ? bi('Tampilkan nominal', 'Show amounts') : bi('Sembunyikan nominal', 'Hide amounts')}
                        className="w-8 h-8 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] text-[var(--ink-secondary)] flex items-center justify-center border-0 cursor-pointer transition-colors shrink-0"
                      >
                        {privacyMode ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                      </button>
                    </div>

                    {((summary.total_debt_minor || 0) > 0 || (summary.total_receivables_minor || 0) > 0) && (
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] font-mono-num text-[var(--ink-muted)] money-val">
                        <span>
                          {bi('Kas', 'Assets')}: <strong className="text-[var(--ink-secondary)] font-semibold">{formatCompact(summary.total_assets_minor ?? summary.net_worth_minor, cur, lang)}</strong>
                        </span>
                        {(summary.total_receivables_minor || 0) > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <button
                              type="button"
                              onClick={() => onNavigate('debts')}
                              className="bg-transparent border-0 p-0 cursor-pointer text-[11.5px] font-mono-num text-[var(--pos-text)] hover:underline"
                            >
                              + {bi('Piutang', 'Owed to you')} {formatCompact(summary.total_receivables_minor || 0, cur, lang)}
                            </button>
                          </>
                        )}
                        {(summary.total_debt_minor || 0) > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <button
                              type="button"
                              onClick={() => onNavigate('debts')}
                              className="bg-transparent border-0 p-0 cursor-pointer text-[11.5px] font-mono-num text-[var(--neg-text)] hover:underline"
                            >
                              - {bi('Utang', 'Debt')} {formatCompact(summary.total_debt_minor || 0, cur, lang)}
                            </button>
                          </>
                        )}
                      </div>
                    )}

                    {(() => {
                      const netWorthMinor = summary.net_worth_minor || 0
                      const netSavingsMinor = summary.net_savings_minor || 0
                      const cashflowWorse = netDelta < 0 || (netDelta === 0 && (netSavingsMinor < 0 || netWorthMinor < 0))
                      const cashflowFlat = !cashflowWorse && netDelta === 0 && netSavingsMinor === 0 && netWorthMinor >= 0
                      return (
                        <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink-primary)]">
                            <span
                              className={`w-4 h-4 rounded-full inline-flex items-center justify-center text-[10px] font-bold ${
                                cashflowWorse
                                  ? 'bg-[var(--neg-bar)] text-[var(--neg-bar-ink)]'
                                  : cashflowFlat
                                  ? 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)]'
                                  : 'bg-[#30D086] text-[#0E0F12]'
                              }`}
                              aria-hidden="true"
                            >
                              {cashflowWorse ? '↘' : cashflowFlat ? '→' : '↗'}
                            </span>
                            <span
                              className={`font-mono-num ${
                                cashflowWorse
                                  ? 'text-[var(--neg-text)]'
                                  : cashflowFlat
                                  ? 'text-[var(--ink-secondary)]'
                                  : 'text-[var(--pos-text)]'
                              }`}
                            >
                              {cashflowWorse
                                ? netDelta < 0
                                  ? `-${Math.abs(netDelta).toFixed(1)}%`
                                  : bi('Defisit', 'Deficit')
                                : cashflowFlat
                                ? '0.0%'
                                : `+${Math.abs(netDelta).toFixed(1)}%`}
                            </span>
                          </span>
                          <span className="text-[var(--ink-muted)]">
                            {cashflowWorse
                              ? bi('arus kas bersih memburuk dibanding bulan lalu', 'net cashflow worsened vs last month')
                              : cashflowFlat
                              ? bi('arus kas bersih stabil dibanding bulan lalu', 'net cashflow steady vs last month')
                              : bi('arus kas bersih membaik dibanding bulan lalu', 'net cashflow improved vs last month')}
                          </span>
                        </div>
                      )
                    })()}
                  </>
                )}
              </div>

              {/* Desktop Inline Action Strip */}
              <div className="hidden sm:flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenNewTx({ type: 'expense' })}
                  className="btn btn-primary rounded-full px-5 min-h-[40px]"
                >
                  <Plus size={15} aria-hidden="true" />
                  <span>{bi('Catat', 'Add Entry')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenNewTx({ type: 'transfer' })}
                  className="btn btn-secondary rounded-full px-4 min-h-[40px]"
                >
                  <ArrowLeftRight size={14} aria-hidden="true" />
                  <span>Transfer</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenCheckin}
                  className="btn btn-secondary rounded-full px-4 min-h-[40px]"
                >
                  <CheckCircle2
                    size={14}
                    className={checkinStreak > 0 ? 'text-[#2EC37C]' : 'text-[var(--ink-secondary)]'}
                    aria-hidden="true"
                  />
                  <span>
                    {checkinStreak > 0
                      ? bi(`Check-in (${checkinStreak}m)`, `Check-in (${checkinStreak}w)`)
                      : bi('Check-in 2 Mnt', '2-Min Check-in')}
                  </span>
                </button>
              </div>

              {/* Zentra & Modern Finance Frosted Mobile 4-Button Quick Action Grid */}
              <div className="grid grid-cols-4 gap-2.5 sm:hidden pt-1">
                {[
                  { key: 'add', label: bi('Catat', 'Add'), Icon: Plus, onClick: () => onOpenNewTx({ type: 'expense' }), primary: true },
                  { key: 'xfer', label: 'Transfer', Icon: ArrowLeftRight, onClick: () => onOpenNewTx({ type: 'transfer' }), primary: false },
                  { key: 'bill', label: bi('Tagihan', 'Bills'), Icon: Repeat, onClick: () => onNavigate('recurring'), primary: false },
                  { key: 'debt', label: bi('Utang', 'Debts'), Icon: CreditCard, onClick: () => onNavigate('debts'), primary: false },
                ].map((act) => (
                  <button
                    key={act.key}
                    type="button"
                    onClick={act.onClick}
                    className="kasku-card-spring flex flex-col items-center gap-1.5 bg-transparent border-0 p-1 cursor-pointer"
                  >
                    <span
                      className={`w-12 h-12 rounded-[18px] flex items-center justify-center transition-colors ${
                        act.primary
                          ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] shadow-[0_8px_20px_rgba(10,38,30,0.22)]'
                          : 'kasku-glass-chrome bg-[var(--glass-bg-strong)] text-[var(--ink-primary)] border border-[var(--glass-border-outer)] shadow-[var(--glass-highlight)]'
                      }`}
                    >
                      <act.Icon size={19} strokeWidth={2.15} aria-hidden="true" />
                    </span>
                    <span className="text-[11px] font-semibold text-[var(--ink-secondary)] leading-tight">
                      {act.label}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {/* Fynn-Inspired Swipeable Mobile Wallet Card Carousel */}
            {activeAccounts.length > 0 && (
              <div className="sm:hidden flex flex-col gap-2.5">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[12.5px] font-bold text-[var(--ink-primary)]">
                    {bi('Kartu & Dompet', 'Cards & Wallets')}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('accounts')}
                    className="inline-flex items-center gap-0.5 text-[11.5px] font-semibold text-[var(--accent-primary)] bg-transparent border-0 p-0 cursor-pointer"
                  >
                    <span>{bi('Kelola', 'Manage')}</span>
                    <ArrowUpRight size={13} aria-hidden="true" />
                  </button>
                </div>

                <div
                  role="region"
                  aria-label={bi('Daftar kartu dompet', 'Wallet cards carousel')}
                  className="kasku-mobile-carousel"
                  onScroll={(e) => {
                    const el = e.currentTarget
                    if (mobCarouselRafRef.current !== null) return
                    mobCarouselRafRef.current = window.requestAnimationFrame(() => {
                      mobCarouselRafRef.current = null
                      const cardW = el.firstElementChild ? (el.firstElementChild as HTMLElement).offsetWidth + 14 : 300
                      const nextIdx = Math.max(0, Math.min(activeAccounts.length - 1, Math.round(el.scrollLeft / cardW)))
                      setMobCardIdx(nextIdx)
                    })
                  }}
                >
                  {activeAccounts.map((acct, idx) => {
                    const isLimeFlagship = idx === 0
                    const isDarkForest = idx === 1
                    const isMintGlass = idx === 2
                    const cardBg = isLimeFlagship
                      ? 'linear-gradient(135deg, #E2FA84 0%, #C7EE4F 54%, #7CE8B5 100%)'
                      : isDarkForest
                      ? 'radial-gradient(ellipse 72% 68% at 92% 100%, rgba(199, 238, 79, 0.22) 0%, transparent 66%), linear-gradient(155deg, #13251C 0%, #09120D 100%)'
                      : isMintGlass
                      ? 'linear-gradient(145deg, rgba(224, 247, 236, 0.92) 0%, rgba(204, 236, 250, 0.92) 100%)'
                      : 'linear-gradient(145deg, #112B2D 0%, #0B191E 100%)'
                    const lightInk = isLimeFlagship || isMintGlass
                    return (
                      <button
                        key={acct.id}
                        type="button"
                        onClick={() => onNavigate('accounts')}
                        className="kasku-mobile-carousel-card kasku-card-spring kasku-card-sheen rounded-[22px] p-5 text-left flex flex-col justify-between min-h-[154px] border cursor-pointer shadow-[0_12px_28px_rgba(10,38,30,0.14)]"
                        style={{
                          background: cardBg,
                          borderColor: isLimeFlagship
                            ? 'rgba(10, 20, 15, 0.10)'
                            : isMintGlass
                            ? 'rgba(255, 255, 255, 0.80)'
                            : 'rgba(199, 238, 79, 0.22)',
                          color: lightInk ? '#0A140F' : '#F4F7F2',
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <EmvChipSvg tone={isLimeFlagship ? 'gold' : isMintGlass ? 'silver' : 'emerald'} />
                            <ContactlessSvg dark={lightInk} />
                          </div>
                          <span
                            className={`text-[10.5px] font-bold px-2.5 py-0.5 rounded-full shrink-0 ${
                              lightInk ? 'bg-[#0A140F]/10 text-[#0A140F]' : 'bg-white/14 text-[#C7EE4F]'
                            }`}
                          >
                            {acct.currency}
                          </span>
                        </div>

                        <div className="pt-3 flex items-end justify-between gap-2">
                          <div className="min-w-0">
                            <div className={`text-[11.5px] font-medium truncate ${lightInk ? 'text-[#0A140F]/72' : 'text-white/70'}`}>
                              {localizeAccountName(acct.name, lang)} · {localizeAccountType(acct.type, lang)}
                            </div>
                            <div className="text-[22px] font-bold font-mono-num tracking-[-0.03em] leading-tight mt-0.5 money-val truncate">
                              {formatMoney(acct.balance_minor, acct.currency, lang)}
                            </div>
                          </div>
                          <span className={`text-[11px] font-mono-num font-semibold shrink-0 ${lightInk ? 'text-[#0A140F]/65' : 'text-white/60'}`}>
                            {idx + 1}/{activeAccounts.length}
                          </span>
                        </div>
                      </button>
                    )
                  })}
                </div>

                {activeAccounts.length > 1 && (
                  <div className="flex items-center justify-center gap-1.5" aria-hidden="true">
                    {activeAccounts.map((a, idx) => (
                      <span
                        key={a.id}
                        className={`h-1.5 rounded-full transition-all duration-200 ${
                          mobCardIdx === idx
                            ? 'w-5 bg-[var(--accent-primary)]'
                            : 'w-1.5 bg-[var(--border-strong)]'
                        }`}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Mint & Rose Gradient KPI Sparkline Cards (side-by-side on mobile too!) */}
            <div className="lg:col-span-6 grid grid-cols-2 gap-3.5 sm:gap-5">
              {/* Soft Mint Income Card */}
              <button
                type="button"
                data-tour="kpi-income"
                onClick={() => onNavigate('transactions')}
                className="card-finstack-mint surface-card-interactive p-4 sm:p-6 text-left flex flex-col justify-between gap-3 cursor-pointer overflow-hidden relative min-h-[168px]"
              >
                <div className="flex items-start justify-between gap-2 relative z-10">
                  <span className="text-[12.5px] sm:text-[13px] font-medium text-[var(--ink-secondary)]">
                    {bi('Pemasukan', 'Monthly Income')}
                  </span>
                </div>

                {/* Real cumulative sparkline with crisp 10x10 circular HTML dot (never stretched oval) */}
                <div className="relative w-full h-[58px] sm:h-[68px] pointer-events-none">
                  <svg
                    viewBox="0 0 180 84"
                    className="w-full h-full block"
                    aria-hidden="true"
                    preserveAspectRatio="none"
                  >
                    <defs>
                      <linearGradient id="fs-inc-grad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#22A055" stopOpacity={incCurve.hasData ? '0.16' : '0.06'} />
                        <stop offset="100%" stopColor="#22A055" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <path d={incCurve.area} fill="url(#fs-inc-grad)" />
                    <path
                      d={incCurve.line}
                      fill="none"
                      stroke="#22A055"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>
                  <span
                    aria-hidden="true"
                    className="absolute w-[10px] h-[10px] rounded-full bg-[var(--bg-surface)] border-[2.2px] border-[#22A055] -translate-x-1/2 -translate-y-1/2 shadow-[0_1px_4px_rgba(34,160,85,0.28)]"
                    style={{ left: `${incCurve.nodeXPct}%`, top: `${incCurve.nodeYPct}%` }}
                  />
                </div>

                <div className="relative z-10 flex flex-col gap-1">
                  <div className="text-[18px] sm:text-[24px] font-bold font-mono-num tracking-[-0.025em] text-[var(--ink-primary)] leading-tight truncate money-val">
                    <AnimatedMoney
                      value={inc}
                      format={(n) => formatCompact(n, cur, lang)}
                    />
                  </div>
                  <div className="inline-flex items-center gap-1.5 text-[11px] sm:text-[12px]">
                    <span className="w-4 h-4 rounded-full bg-[#30D086] text-[#0E0F12] inline-flex items-center justify-center text-[9.5px] font-bold shrink-0" aria-hidden="true">
                      ↗
                    </span>
                    <span className="font-semibold font-mono-num text-[var(--pos-text)]">
                      {Math.abs(incDelta).toFixed(0)}%
                    </span>
                    <span className="hidden sm:inline text-[var(--ink-muted)] truncate">{bi('vs bln lalu', 'this month')}</span>
                  </div>
                </div>
              </button>

              {/* Soft Rose Spending Card */}
              <button
                type="button"
                data-tour="kpi-expense"
                onClick={() => onNavigate('transactions')}
                className="card-finstack-rose surface-card-interactive p-4 sm:p-6 text-left flex flex-col justify-between gap-3 cursor-pointer overflow-hidden relative min-h-[168px]"
              >
                <div className="flex items-start justify-between gap-2 relative z-10">
                  <span className="text-[12.5px] sm:text-[13px] font-medium text-[var(--ink-secondary)]">
                    {bi('Pengeluaran', 'Monthly Spending')}
                  </span>
                </div>

                {/* Real cumulative sparkline with crisp 10x10 circular HTML dot (never stretched oval) */}
                <div className="relative w-full h-[58px] sm:h-[68px] pointer-events-none">
                  <svg
                    viewBox="0 0 180 84"
                    className="w-full h-full block"
                    aria-hidden="true"
                    preserveAspectRatio="none"
                  >
                    <defs>
                      <linearGradient id="fs-exp-grad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#D94E5A" stopOpacity={expCurve.hasData ? '0.16' : '0.06'} />
                        <stop offset="100%" stopColor="#D94E5A" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <path d={expCurve.area} fill="url(#fs-exp-grad)" />
                    <path
                      d={expCurve.line}
                      fill="none"
                      stroke="#D94E5A"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>
                  <span
                    aria-hidden="true"
                    className="absolute w-[10px] h-[10px] rounded-full bg-[var(--bg-surface)] border-[2.2px] border-[#D94E5A] -translate-x-1/2 -translate-y-1/2 shadow-[0_1px_4px_rgba(217,78,90,0.28)]"
                    style={{ left: `${expCurve.nodeXPct}%`, top: `${expCurve.nodeYPct}%` }}
                  />
                </div>

                <div className="relative z-10 flex flex-col gap-1">
                  <div className="text-[18px] sm:text-[24px] font-bold font-mono-num tracking-[-0.025em] text-[var(--ink-primary)] leading-tight truncate money-val">
                    <AnimatedMoney
                      value={exp}
                      format={(n) => formatCompact(n, cur, lang)}
                    />
                  </div>
                  <div className="inline-flex items-center gap-1.5 text-[11px] sm:text-[12px]">
                    <span
                      className={`w-4 h-4 rounded-full inline-flex items-center justify-center text-[9.5px] font-bold shrink-0 ${
                        expDelta > 0 ? 'bg-[var(--neg-bar)] text-[var(--neg-bar-ink)]' : 'bg-[#30D086] text-[#0E0F12]'
                      }`}
                      aria-hidden="true"
                    >
                      {expDelta > 0 ? '↗' : '↘'}
                    </span>
                    <span className={`font-semibold font-mono-num ${expDelta > 0 ? 'text-[var(--neg-text)]' : 'text-[var(--pos-text)]'}`}>
                      {Math.abs(expDelta).toFixed(0)}%
                    </span>
                    <span className="hidden sm:inline text-[var(--ink-muted)] truncate">{bi('vs bln lalu', 'this month')}</span>
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* Expandable Safe-to-Spend Calc Breakdown (unfolds cleanly under Row 1 when Jatah / Hari is clicked) */}
          <div className={`kasku-expand ${showCalc ? '' : '-mt-5'}`} data-open={showCalc} aria-hidden={!showCalc}>
            <div className="kasku-expand-inner">
              {summary && (
                <div className="surface-card p-4 grid grid-cols-2 sm:grid-cols-6 gap-3 text-xs font-mono-num">
                  <div>
                    <div className="text-[var(--ink-muted)]">{bi('Rencana', 'Planned')}</div>
                    <div className="font-bold text-[var(--ink-primary)] mt-0.5 money-val inline-block">
                      <AnimatedMoney value={summary.safe_to_spend.planned_base_minor} format={(n) => formatCompact(n, cur, lang)} />
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--ink-muted)]">{bi('- Tabungan', '- Savings')}</div>
                    <div className="font-bold text-[var(--ink-primary)] mt-0.5 money-val inline-block">
                      <AnimatedMoney value={summary.safe_to_spend.savings_reserved_minor} format={(n) => formatCompact(n, cur, lang)} />
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--ink-muted)]">{bi('- Rutin', '- Recurring')}</div>
                    <div className="font-bold text-[var(--ink-primary)] mt-0.5 money-val inline-block">
                      <AnimatedMoney value={summary.safe_to_spend.unpaid_recurring_minor} format={(n) => formatCompact(n, cur, lang)} />
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--ink-muted)]">{bi('- Cicilan', '- Debts')}</div>
                    <div className="font-bold text-[var(--ink-primary)] mt-0.5 money-val inline-block">
                      <AnimatedMoney value={summary.safe_to_spend.unpaid_debt_minor || 0} format={(n) => formatCompact(n, cur, lang)} />
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--ink-muted)]">{bi('- Terpakai', '- Spent')}</div>
                    <div className="font-bold text-[var(--ink-primary)] mt-0.5 money-val inline-block">
                      <AnimatedMoney value={exp} format={(n) => formatCompact(n, cur, lang)} />
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--accent-primary)] font-semibold">÷ {summary.safe_to_spend.remaining_days} {bi('hr', 'd')}</div>
                    <div className={`font-bold mt-0.5 money-val inline-block ${summary.safe_to_spend.daily_minor < 0 ? 'text-[var(--neg-text)]' : 'text-[var(--accent-primary)]'}`}>
                      <AnimatedMoney value={summary.safe_to_spend.daily_minor} format={(n) => formatCompact(n, cur, lang)} />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Row 2: Calm 7 / 5 split (Cashflow Chart left, 3D Vault Card + 4 Pos + Recent Tx right) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left (7 cols): Financial Analytics */}
            <div className="lg:col-span-7 flex flex-col gap-5 min-w-0">
              <div data-tour="cashflow-chart" className="flex">
                <CashflowChart series={summary?.daily_series || []} month={month} currency={cur} />
              </div>

              {/* Compact Recent Activity card (max 4 clean rows) */}
              <section className="surface-card p-5 sm:p-6 flex flex-col gap-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[15.5px] font-bold text-[var(--ink-primary)] m-0">
                    {bi('Transaksi Terbaru', 'Recent Activity')}
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate('transactions')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] bg-transparent border-0 p-0 cursor-pointer"
                  >
                    <span>{bi('Lihat semua', 'View all')}</span>
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </button>
                </div>

                {recentTx.length === 0 ? (
                  <p className="text-xs text-[var(--ink-muted)] py-2 m-0">
                    {bi('Belum ada transaksi bulan ini.', 'No transactions yet this month.')}
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {recentTx.slice(0, 4).map((t) => {
                      const isInc = t.type === 'income'
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => onNavigate('transactions')}
                          className="kasku-card-spring w-full text-left flex items-center justify-between gap-3 px-3.5 py-3 rounded-[16px] bg-[var(--bg-subtle)]/75 border border-[var(--border-hairline)] hover:bg-[var(--bg-subtle-hover)] hover:border-[var(--border-strong)] cursor-pointer"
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
                                {formatDateShort(t.occurred_at, lang)} · {localizeAccountName(t.account_name, lang)}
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
                        </button>
                      )
                    })}
                  </div>
                )}
              </section>
            </div>

            {/* Right (5 cols): Minimalist 3D KasKu Vault Card + Compact 4 Pos */}
            <div className="lg:col-span-5 flex flex-col gap-5 min-w-0">
              {/* Multi-layer Stacked 3D KasKu Vault Card */}
              <div data-tour="vault-3d">
                <VaultCard3D
                  liquidCashMinor={liquidCashMinor || Math.max(0, summary?.net_worth_minor || 0)}
                  activeAccountsCount={activeAccounts.length}
                  paylaterPct={paylaterPct}
                  paylaterMonthlyMinor={debtSummary?.paylater_monthly_base_minor || 0}
                  dailyPendingCount={dailyPendingCount}
                  currency={cur}
                  onClick={() => setDashSection('buckets')}
                />
              </div>

              {/* Compact 4 Pos Bulan Ini */}
              <section data-tour="buckets-card" className="surface-card p-5 sm:p-6 flex flex-col gap-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="w-8 h-8 rounded-[10px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center">
                      <Target size={16} aria-hidden="true" />
                    </span>
                    <h3 className="text-[15.5px] font-bold text-[var(--ink-primary)] m-0">
                      {bi('Pos Anggaran', 'Monthly Envelopes')}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('budgets')}
                    className="btn btn-secondary rounded-full min-h-[32px] px-3 text-[12px]"
                  >
                    {bi('Atur', 'Edit')}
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
                        className="w-full flex flex-col gap-2.5 p-3 rounded-[15px] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] cursor-pointer text-left transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2.5 w-full min-w-0">
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <span className="w-7 h-7 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--ink-primary)] flex items-center justify-center shrink-0">
                              <Icon size={13} aria-hidden="true" />
                            </span>
                            <span className="text-[13px] font-semibold text-[var(--ink-primary)] leading-snug">
                              {meta.label}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[11.5px] font-mono-num font-semibold text-[var(--ink-primary)] whitespace-nowrap money-val">
                              <AnimatedMoney value={b.spent_minor} format={(n) => formatCompact(n, cur, lang)} />
                            </span>
                            <span
                              className={`text-[10.5px] font-mono-num font-bold px-1.5 py-0.5 rounded-full leading-none ${
                                isOver
                                  ? 'bg-[var(--neg-bg)] text-[var(--neg-text)]'
                                  : 'bg-[var(--pos-bg)] text-[var(--pos-text)]'
                              }`}
                            >
                              {pct}%
                            </span>
                            <ChevronRight size={14} className="text-[var(--ink-muted)] shrink-0" aria-hidden="true" />
                          </div>
                        </div>
                        <div className="w-full h-[6px] rounded-full bg-[var(--bar-track-bg)] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-[width,background-color] duration-250"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: isOver ? '#D94E5A' : '#2EC37C',
                            }}
                          />
                        </div>
                      </button>
                    )
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setDashSection('focus')}
                  className="self-end inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-primary)] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                >
                  <span>{bi('Buka Fokus & Radar →', 'Open Focus & Radar →')}</span>
                </button>
              </section>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================
          SECTION 2: 4 POS & DOMPET (3D Wallets + Full Buckets + Gauge)
         ================================================================= */}
      {dashSection === 'buckets' && (
        <div key="buckets" className={`${dashSlideCls} flex flex-col gap-5`}>
          {/* 4 Full Bucket Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
                  className="surface-card surface-card-interactive p-5 text-left flex flex-col gap-3 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="w-9 h-9 rounded-[12px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center">
                      <Icon size={17} aria-hidden="true" />
                    </span>
                    <span
                      className={`text-[11px] font-bold font-mono-num px-2.5 py-0.5 rounded-full ${
                        isOver
                          ? 'bg-[var(--neg-bg)] text-[var(--neg-text)]'
                          : 'bg-[var(--pos-bg)] text-[var(--pos-text)]'
                      }`}
                    >
                      {pct}%
                    </span>
                  </div>
                  <div>
                    <div className="text-[14px] font-bold text-[var(--ink-primary)]">{meta.label}</div>
                    <div className="text-[20px] font-bold font-mono-num text-[var(--ink-primary)] mt-1 money-val">
                      {formatCompact(b.spent_minor, cur, lang)}
                    </div>
                    <div className="text-[11.5px] text-[var(--ink-muted)] mt-0.5 font-mono-num money-val">
                      {bi('Batas', 'Limit')}: {b.limit_minor > 0 ? formatCompact(b.limit_minor, cur, lang) : '-'}
                    </div>
                  </div>
                  <div className="h-[7px] rounded-full bg-[var(--bar-track-bg)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-[width] duration-250"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: isOver ? '#D94E5A' : '#2EC37C',
                      }}
                    />
                  </div>
                </button>
              )
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Interactive 3D Wallet Card Fan / Deck */}
            <WalletDeck3D
              accounts={activeAccounts}
              onManage={() => onNavigate('accounts')}
            />

            {/* Right: Horseshoe Net Worth Gauge */}
            <div className="lg:col-span-5">
              <NetWorthGaugeCard
                accounts={accounts}
                availableMinor={summary?.safe_to_spend.remaining_minor || 0}
                spentMinor={exp}
                recurringMinor={summary?.safe_to_spend.unpaid_recurring_minor || 0}
                netWorthMinor={summary?.net_worth_minor || 0}
                receivablesMinor={summary?.total_receivables_minor || 0}
                debtMinor={summary?.total_debt_minor || 0}
                currency={cur}
                onNavigate={onNavigate}
              />
            </div>
          </div>
        </div>
      )}

      {/* =================================================================
          SECTION 3: ANALITIK & SIMULASI
         ================================================================= */}
      {dashSection === 'analytics' && (
        <div key="analytics" className={`${dashSlideCls} flex flex-col gap-5`}>
          <div className="flex">
            <CashflowChart series={summary?.daily_series || []} month={month} currency={cur} />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div data-tour="savings-sim" className="lg:col-span-8 min-w-0">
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
            <div className="lg:col-span-4 min-w-0">
              <WeeklySummaryCard
                series={summary?.daily_series || []}
                currency={cur}
                checkinStreak={checkinStreak}
                onOpenCheckin={onOpenCheckin}
              />
            </div>
          </div>
        </div>
      )}

      {/* =================================================================
          SECTION 4: FOKUS & RADAR
         ================================================================= */}
      {dashSection === 'focus' && (
        <div key="focus" className={`${dashSlideCls} flex flex-col gap-5`}>
          {/* Fokus Hari Ini Checklist */}
          <section data-tour="daily-focus" className="surface-card p-5 sm:p-6 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5 min-w-0">
                <KasKuMascot
                  mood={showDeficitBanner ? 'alert' : dailyDoneCount === dailyActions.length ? 'happy' : 'calm'}
                  size={32}
                />
                <h3 className="text-[16px] font-bold text-[var(--ink-primary)] m-0 truncate">
                  {bi('Fokus Hari Ini', 'Today Focus')}
                </h3>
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
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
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
                    className={`rounded-[16px] border p-3.5 flex flex-col justify-between gap-3 transition-colors ${
                      item.done
                        ? 'bg-[var(--bg-subtle)]/55 border-[var(--border-hairline)]'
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
                            ? 'bg-[var(--pos-bar)] border-[var(--pos-bar)] text-[var(--pos-bar-ink)]'
                            : `${toneRing} border-transparent`
                        }`}
                      >
                        {item.done ? <Check size={13} strokeWidth={3} aria-hidden="true" /> : <item.Icon size={12} aria-hidden="true" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className={`text-[13px] font-semibold leading-snug ${item.done ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink-primary)]'}`}>
                          {item.title}
                        </div>
                        <div className="text-[11.5px] text-[var(--ink-muted)] mt-0.5 truncate">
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
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Radar Pengeluaran */}
            <section className="lg:col-span-6 surface-card p-5 sm:p-6 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[15.5px] font-bold text-[var(--ink-primary)] m-0">
                  {bi('Radar Pengeluaran', 'Spending Radar')}
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('reports')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] bg-transparent border-0 p-0 cursor-pointer"
                >
                  <span>{bi('Laporan penuh', 'Full reports')}</span>
                  <ArrowUpRight size={14} aria-hidden="true" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => onNavigate('recurring')}
                className="w-full text-left p-3.5 rounded-[14px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] flex items-start gap-2.5 cursor-pointer transition-colors"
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
                        ? ` · ${summary?.radar.recurring_burden.cuttable_items.length} cuttable`
                        : ` · ${summary?.radar.recurring_burden.cuttable_items.length} bisa di-cut`)}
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
                    className="w-full text-left p-3.5 rounded-[14px] bg-[var(--warn-bg)] text-[var(--warn-text)] flex items-start gap-2.5 border-0 cursor-pointer hover:brightness-95 transition"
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
                  className="w-full text-left p-3.5 rounded-[14px] bg-[var(--neg-bg)] text-[var(--neg-text)] flex items-start gap-2.5 border-0 cursor-pointer hover:brightness-95 transition"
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
                className="w-full text-left p-3.5 rounded-[14px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] flex items-start gap-2.5 cursor-pointer transition-colors"
              >
                <Clock size={16} className="text-[var(--accent-primary)] mt-0.5 shrink-0" aria-hidden="true" />
                <div className="text-xs text-[var(--ink-secondary)] flex-1">
                  <strong>{summary?.radar.cooling.waiting_count || 0}</strong>{' '}
                  {bi('barang lagi ditahan 48 jam ·', 'items on 48h pause ·')}{' '}
                  <strong className="text-[var(--pos-text)] money-val font-mono-num">
                    {formatCompact(coolingSaved, cur, lang)}
                  </strong>{' '}
                  {bi('berhasil dihemat.', 'saved by skipping.')}
                </div>
                <ArrowUpRight size={14} className="text-[var(--ink-muted)] shrink-0 mt-0.5" aria-hidden="true" />
              </button>
            </section>

            {/* Right: Contextual Alerts & Recent Activity */}
            <div className="lg:col-span-6 flex flex-col gap-4">
              {contextualAlerts.map((al) => {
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
              })}

              <section className="surface-card p-5 sm:p-6 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-[15px] font-bold text-[var(--ink-primary)] m-0">
                    {bi('Aktivitas Terbaru', 'Recent Activity')}
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate('transactions')}
                    className="text-xs font-semibold text-[var(--accent-primary)] bg-transparent border-0 p-0 cursor-pointer"
                  >
                    {bi('Semua →', 'All →')}
                  </button>
                </div>
                {recentTx.length === 0 ? (
                  <p className="text-xs text-[var(--ink-muted)] m-0">
                    {bi('Belum ada transaksi bulan ini.', 'No transactions yet this month.')}
                  </p>
                ) : (
                  <ul className="list-none p-0 m-0 flex flex-col gap-2">
                    {recentTx.slice(0, 6).map((t) => {
                      const isInc = t.type === 'income'
                      return (
                        <li key={t.id} className="flex items-center justify-between gap-3 py-1.5 border-b border-[var(--border-hairline)] last:border-0">
                          <div className="min-w-0">
                            <div className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                              {t.note || (t.category_name ? localizeCategoryName(t.category_name, lang) : '') || (t.type === 'transfer' ? 'Transfer' : bi('Penyesuaian', 'Adjustment'))}
                            </div>
                            <div className="text-[11px] text-[var(--ink-muted)] truncate">
                              {formatDateShort(t.occurred_at, lang)} · {localizeAccountName(t.account_name, lang)}
                            </div>
                          </div>
                          <span className={`text-[13px] font-semibold font-mono-num shrink-0 money-val ${isInc ? 'text-[var(--pos-text)]' : 'text-[var(--ink-primary)]'}`}>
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
          </div>
        </div>
      )}
    </div>
  )
}
