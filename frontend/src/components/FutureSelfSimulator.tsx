import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { TrendingUp, TrendingDown, ShieldCheck, Repeat, ShieldAlert } from 'lucide-react'
import type { RecurringRule } from '../types'
import { formatCompact, formatMoney } from '../lib/format'
import { usePreferences, type Lang } from '../lib/preferences'
import { RangeSlider } from './ui/RangeSlider'
import { ToggleSwitch } from './ui/ToggleSwitch'

interface Props {
  currency: string
  coolingSavedMinor: number
  defaultMonthlyMinor?: number
  recurringRules?: RecurringRule[]
  monthlyIncomeMinor?: number
  plannedExpenseMinor?: number
  liquidCashMinor?: number
}

interface SimPoint {
  key: string
  month: number
  day: number
  label: string
  triggerLabel: string
  delta: number
  total: number
  principal: number
  gain: number
  isEvent?: 'payday' | 'bill' | 'end'
}

function buildSawtoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return ''
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
}

function parseRuleDay(nextDueDate: string | null | undefined, idx: number): number {
  if (nextDueDate && /^\d{4}-\d{2}-\d{2}/.test(nextDueDate)) {
    const day = Number(nextDueDate.slice(8, 10))
    if (Number.isFinite(day) && day >= 1 && day <= 28) return day
  }
  return Math.min(27, Math.max(5, 6 + (idx * 7) % 21))
}

function buildSmoothPath(points: { x: number; y: number }[], padT: number, baselineY: number): string {
  if (points.length === 0) return ''
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`
  const yMax = Math.max(padT + 4, baselineY)
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[Math.min(points.length - 1, i + 2)]
    const cp1x = p1.x + (p2.x - p0.x) / 6
    const cp1y = Math.max(padT, Math.min(yMax, p1.y + (p2.y - p0.y) / 6))
    const cp2x = p2.x - (p3.x - p1.x) / 6
    const cp2y = Math.max(padT, Math.min(yMax, p2.y - (p3.y - p1.y) / 6))
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`
  }
  return d
}

function formatAxisLabel(valMinor: number, currency: string, lang: Lang): string {
  const isZeroDec = currency === 'IDR' || currency === 'JPY' || currency === 'KRW'
  const sign = valMinor < 0 ? '-' : ''
  const major = Math.abs(isZeroDec ? valMinor : valMinor / 100)
  if (major === 0) return '0'
  if (major >= 1_000_000) return `${sign}${(major / 1_000_000).toFixed(major % 1_000_000 === 0 ? 0 : 1)}${lang === 'en' ? 'M' : 'jt'}`
  if (major >= 1_000) return `${sign}${Math.round(major / 1_000)}k`
  return `${sign}${Math.round(major)}`
}

function useSmoothedNumber(target: number): number {
  const [display, setDisplay] = useState(target)
  const curRef = useRef(target)

  useEffect(() => {
    const startVal = curRef.current
    const diff = target - startVal
    if (Math.abs(diff) < 1) {
      curRef.current = target
      setDisplay(target)
      return
    }
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      curRef.current = target
      setDisplay(target)
      return
    }
    let raf = 0
    const duration = 260
    const startTime = performance.now()
    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      const val = startVal + diff * eased
      curRef.current = val
      setDisplay(Math.round(val))
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target])

  return display
}

const AnimatedMoneyDisplay = memo(function AnimatedMoneyDisplay({
  value,
  currency,
  lang,
  className,
}: {
  value: number
  currency: string
  lang: Lang
  className: string
}) {
  const smoothed = useSmoothedNumber(value)
  return <div className={className}>{formatMoney(smoothed, currency, lang)}</div>
})

function getMilestoneText(total: number, currency: string, lang: Lang): string {
  if (lang === 'en') {
    if (currency !== 'IDR') {
      if (total >= 500_00) return 'Covers several months of emergency runway.'
      if (total >= 100_00) return 'Covers courses, certifications, or a key gear upgrade.'
      return 'A solid start toward saving upfront every month.'
    }
    if (total >= 10_000_000) return 'Covers a full year of rent and daily commuting.'
    if (total >= 5_000_000) return 'Covers a solid work laptop or setup upgrade debt-free.'
    if (total >= 2_400_000) return 'Covers 3 to 5 months of food, fuel, and bills.'
    if (total >= 1_000_000) return 'Covers major bike maintenance plus a course or certification.'
    return 'Builds a starter 1-month emergency cushion.'
  }
  if (currency !== 'IDR') {
    if (total >= 500_00) return 'Nutup dana darurat buat beberapa bulan ke depan.'
    if (total >= 100_00) return 'Cukup buat ambil kursus, sertifikasi, atau upgrade alat.'
    return 'Awal yang oke buat rutin nyisihin di awal bulan.'
  }
  if (total >= 10_000_000) return 'Setara dana darurat 1 tahun buat biaya kost dan transport.'
  if (total >= 5_000_000) return 'Cukup buat beli laptop kerja atau upgrade setup tanpa cicilan.'
  if (total >= 2_400_000) return 'Nutup 3 sampai 5 bulan biaya makan, bensin, dan kuota.'
  if (total >= 1_000_000) return 'Cukup buat servis besar motor atau ambil kursus dan sertifikasi.'
  return 'Bantalan darurat awal 1 bulan biar tenang saat lagi kepepet.'
}

export function FutureSelfSimulator({
  currency,
  coolingSavedMinor,
  defaultMonthlyMinor,
  recurringRules = [],
  monthlyIncomeMinor = 0,
  plannedExpenseMinor = 0,
  liquidCashMinor = 0,
}: Props) {
  const { lang, bi } = usePreferences()
  const isIdr = currency === 'IDR'
  const minMonthly = isIdr ? 50_000 : 10_00
  const maxMonthly = isIdr ? 1_000_000 : 500_00
  const stepMonthly = isIdr ? 25_000 : 10_00

  const activeRules = useMemo(
    () => recurringRules.filter((r) => r.is_active),
    [recurringRules],
  )
  const hasBudgetContext = activeRules.length > 0 || monthlyIncomeMinor > 0

  const [simMode, setSimMode] = useState<'quick' | 'budget'>(hasBudgetContext ? 'budget' : 'quick')
  const userToggledModeRef = useRef(false)
  const [disabledRuleIds, setDisabledRuleIds] = useState<string[]>([])

  useEffect(() => {
    if (hasBudgetContext && !userToggledModeRef.current) {
      setSimMode('budget')
    }
  }, [hasBudgetContext])

  const initialMonthly = useMemo(() => {
    if (!defaultMonthlyMinor || defaultMonthlyMinor <= 0) return isIdr ? 200_000 : 50_00
    return Math.min(maxMonthly, Math.max(minMonthly, Math.round(defaultMonthlyMinor / stepMonthly) * stepMonthly))
  }, [defaultMonthlyMinor, isIdr, minMonthly, maxMonthly, stepMonthly])

  const initialIncome = useMemo(() => {
    const base = monthlyIncomeMinor > 0 ? monthlyIncomeMinor : isIdr ? 800_000 : 200_00
    return Math.max(isIdr ? 200_000 : 50_00, Math.round(base / stepMonthly) * stepMonthly)
  }, [monthlyIncomeMinor, isIdr, stepMonthly])

  const totalActiveRecurringDefault = useMemo(
    () => activeRules.reduce((sum, r) => sum + r.monthly_base_equivalent_minor, 0),
    [activeRules],
  )

  const initialBudget = useMemo(() => {
    const raw = plannedExpenseMinor > 0
      ? Math.max(0, plannedExpenseMinor - totalActiveRecurringDefault)
      : Math.max(0, Math.round((initialIncome * 0.45) / stepMonthly) * stepMonthly)
    return Math.round(raw / stepMonthly) * stepMonthly
  }, [plannedExpenseMinor, totalActiveRecurringDefault, initialIncome, stepMonthly])

  const [monthly, setMonthly] = useState(initialMonthly)
  const [incomeSlider, setIncomeSlider] = useState(initialIncome)
  const [budgetSlider, setBudgetSlider] = useState(initialBudget)
  const [months, setMonths] = useState(12)
  const [includeCooling, setIncludeCooling] = useState(false)
  const [yieldMode, setYieldMode] = useState<'flat' | 'yield'>('flat')
  const [stressTest, setStressTest] = useState(false)
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const [pinnedIdx, setPinnedIdx] = useState<number | null>(null)

  useEffect(() => {
    if (monthlyIncomeMinor > 0 && simMode === 'budget') {
      setIncomeSlider(Math.round(monthlyIncomeMinor / stepMonthly) * stepMonthly)
    }
  }, [monthlyIncomeMinor, stepMonthly])

  const includedRules = useMemo(
    () => activeRules.filter((r) => !disabledRuleIds.includes(r.id)),
    [activeRules, disabledRuleIds],
  )
  const includedRecurringTotal = useMemo(
    () => includedRules.reduce((sum, r) => sum + r.monthly_base_equivalent_minor, 0),
    [includedRules],
  )

  const toggleRuleChip = (id: string) => {
    setDisabledRuleIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    )
  }

  const effectiveIncome = stressTest ? Math.round(incomeSlider * 0.8) : incomeSlider
  const effectiveMonthly =
    simMode === 'budget'
      ? effectiveIncome - budgetSlider - includedRecurringTotal
      : stressTest
      ? Math.round(monthly * 0.8)
      : monthly
  const isDeficit = effectiveMonthly < 0
  const maxIncomeSlider = Math.max(isIdr ? 5_000_000 : 2_000_00, initialIncome * 2)
  const maxBudgetSlider = Math.max(isIdr ? 4_000_000 : 1_500_00, initialIncome)

  const bonus = includeCooling ? coolingSavedMinor : 0
  const monthlyRate = yieldMode === 'yield' ? 0.04 / 12 : 0

  // Room for Error (Psychology of Money): days liquid cash survives without new income
  const monthlyBurn =
    simMode === 'budget'
      ? Math.max(0, budgetSlider + includedRecurringTotal)
      : Math.max(0, plannedExpenseMinor + totalActiveRecurringDefault)
  const cashPool = Math.max(0, liquidCashMinor) + bonus
  const runwayDays = monthlyBurn > 0 && cashPool > 0 ? Math.round((cashPool / monthlyBurn) * 30) : 0
  const runwayTone =
    runwayDays >= 45
      ? 'bg-[var(--pos-bg)] text-[var(--pos-text)] border-[var(--pos-border)]'
      : runwayDays >= 14
      ? 'bg-[var(--warn-bg)] text-[var(--warn-text)] border-[var(--warn-border)]'
      : 'bg-[var(--neg-bg)] text-[var(--neg-text)] border-[var(--neg-border)]'

  const series = useMemo<SimPoint[]>(() => {
    const arr: SimPoint[] = []
    if (simMode === 'quick') {
      let bal = bonus
      for (let i = 0; i <= months; i++) {
        let delta = 0
        if (i > 0) {
          const interest = bal > 0 ? bal * monthlyRate : 0
          bal = bal + interest + effectiveMonthly
          delta = Math.round(interest + effectiveMonthly)
        }
        const principal = bonus + effectiveMonthly * i
        arr.push({
          key: `q-${i}`,
          month: i,
          day: 1,
          label: i === 0 ? bi('Awal', 'Start') : bi(`Bulan ${i}`, `Month ${i}`),
          triggerLabel: i === 0 ? bi('Saldo awal', 'Starting balance') : bi('Setoran rutin bulanan', 'Monthly saving deposit'),
          delta,
          total: Math.round(bal),
          principal: Math.round(principal),
          gain: Math.max(0, Math.round(bal - principal)),
        })
      }
      return arr
    }

    // Realistic intra-month sawtooth wave for Budget Mode:
    // Day 1 payday jump UP -> daily budget drain -> sharp dips on each active recurring bill's day_of_month -> month-end close
    const billBuckets = new Map<number, { names: string[]; total: number }>()
    includedRules.forEach((rule, idx) => {
      const dom = parseRuleDay(rule.next_due_date, idx)
      const existing = billBuckets.get(dom) || { names: [], total: 0 }
      existing.names.push(rule.name)
      existing.total += rule.monthly_base_equivalent_minor
      billBuckets.set(dom, existing)
    })
    const sortedBillDays = Array.from(billBuckets.keys()).sort((a, b) => a - b)
    const compactSawtooth = months > 12

    let bal = bonus
    let principal = bonus
    arr.push({
      key: 'b-0',
      month: 0,
      day: 0,
      label: bi('Awal mulai', 'Start'),
      triggerLabel: bonus > 0 ? bi('Bonus batal beli 48 jam', '48h skipped savings bonus') : bi('Titik nol', 'Starting point'),
      delta: 0,
      total: Math.round(bal),
      principal: Math.round(principal),
      gain: 0,
    })

    for (let m = 1; m <= months; m++) {
      // Day 1: Payday jump UP
      bal += effectiveIncome
      principal += effectiveIncome
      arr.push({
        key: `b-${m}-1`,
        month: m,
        day: 1,
        label: bi(`Bln ${m} • Tgl 1`, `Mo ${m} • Day 1`),
        triggerLabel: stressTest ? bi('Pemasukan (-20% stres)', 'Income (-20% stress)') : bi('Pemasukan masuk', 'Income received'),
        delta: Math.round(effectiveIncome),
        total: Math.round(bal),
        principal: Math.round(principal),
        gain: Math.max(0, Math.round(bal - principal)),
        isEvent: 'payday',
      })

      if (compactSawtooth) {
        // Keep long horizons readable: 1 mid-month bill dip + 1 month-end trough per month
        const halfSpend = budgetSlider * 0.5
        bal -= halfSpend + includedRecurringTotal
        principal -= halfSpend + includedRecurringTotal
        arr.push({
          key: `b-${m}-15`,
          month: m,
          day: 15,
          label: bi(`Bln ${m} • Tgl 15`, `Mo ${m} • Day 15`),
          triggerLabel: includedRules.length > 0
            ? bi(`Tagihan rutin (${includedRules.length})`, `Recurring bills (${includedRules.length})`)
            : bi('Pengeluaran harian', 'Daily budget spend'),
          delta: -Math.round(halfSpend + includedRecurringTotal),
          total: Math.round(bal),
          principal: Math.round(principal),
          gain: Math.max(0, Math.round(bal - principal)),
          isEvent: includedRecurringTotal > 0 ? 'bill' : 'end',
        })

        const restSpend = budgetSlider * 0.5
        const interest = bal > 0 ? bal * monthlyRate : 0
        bal = bal - restSpend + interest
        principal -= restSpend
        arr.push({
          key: `b-${m}-30`,
          month: m,
          day: 30,
          label: bi(`Bln ${m} • Tgl 30`, `Mo ${m} • Day 30`),
          triggerLabel: bi('Akhir bulan (sisa kas)', 'Month end (closing)'),
          delta: -Math.round(restSpend - interest),
          total: Math.round(bal),
          principal: Math.round(principal),
          gain: Math.max(0, Math.round(bal - principal)),
          isEvent: 'end',
        })
      } else {
        let prevDay = 1
        for (const billDay of sortedBillDays) {
          const spanDays = Math.max(0, billDay - prevDay)
          const drift = budgetSlider * (spanDays / 30)
          bal -= drift
          principal -= drift
          const bill = billBuckets.get(billDay)!
          // Subtle pre-bill point so the drop looks crisp
          if (spanDays >= 2) {
            arr.push({
              key: `b-${m}-${billDay}-pre`,
              month: m,
              day: billDay,
              label: bi(`Bln ${m} • Tgl ${billDay}`, `Mo ${m} • Day ${billDay}`),
              triggerLabel: bi('Pengeluaran harian', 'Daily spend pace'),
              delta: -Math.round(drift),
              total: Math.round(bal),
              principal: Math.round(principal),
              gain: Math.max(0, Math.round(bal - principal)),
            })
          }
          bal -= bill.total
          principal -= bill.total
          arr.push({
            key: `b-${m}-${billDay}`,
            month: m,
            day: billDay,
            label: bi(`Bln ${m} • Tgl ${billDay}`, `Mo ${m} • Day ${billDay}`),
            triggerLabel: bill.names.slice(0, 2).join(', ') + (bill.names.length > 2 ? ` +${bill.names.length - 2}` : ''),
            delta: -Math.round(bill.total),
            total: Math.round(bal),
            principal: Math.round(principal),
            gain: Math.max(0, Math.round(bal - principal)),
            isEvent: 'bill',
          })
          prevDay = billDay
        }
        const remDays = Math.max(0, 30 - prevDay)
        const remDrift = budgetSlider * (remDays / 30)
        const interest = bal > 0 ? bal * monthlyRate : 0
        bal = bal - remDrift + interest
        principal -= remDrift
        arr.push({
          key: `b-${m}-30`,
          month: m,
          day: 30,
          label: bi(`Bln ${m} • Tgl 30`, `Mo ${m} • Day 30`),
          triggerLabel: bi('Akhir bulan (sebelum gajian)', 'Month end (pre-payday)'),
          delta: -Math.round(remDrift - interest),
          total: Math.round(bal),
          principal: Math.round(principal),
          gain: Math.max(0, Math.round(bal - principal)),
          isEvent: 'end',
        })
      }
    }
    return arr
  }, [simMode, bonus, effectiveMonthly, effectiveIncome, budgetSlider, includedRules, includedRecurringTotal, months, monthlyRate, stressTest, bi])

  const finalTotal = series[series.length - 1]?.total || 0
  const finalGain = series[series.length - 1]?.gain || 0
  const strokeColor = isDeficit || finalTotal < 0 ? 'var(--chart-magenta)' : 'var(--chart-azure)'

  const W = 620
  const H = 200
  const padL = 52
  const padR = 16
  const padT = 20
  const padB = 26
  const plotW = W - padL - padR
  const plotH = H - padT - padB

  const { yMin, yMax } = useMemo(() => {
    const vals = series.map((s) => s.total)
    const minRaw = Math.min(0, ...vals)
    const maxRaw = Math.max(0, ...vals)
    const span = Math.max(1, maxRaw - minRaw)
    const isZeroDec = currency === 'IDR' || currency === 'JPY' || currency === 'KRW'
    const step = isZeroDec
      ? span >= 5_000_000 ? 2_000_000 : span >= 2_000_000 ? 1_000_000 : span >= 500_000 ? 250_000 : 100_000
      : span >= 2000_00 ? 500_00 : 100_00
    const computedMax = maxRaw === 0 && minRaw < 0 ? 0 : Math.ceil((Math.max(step, maxRaw) * 1.12) / step) * step
    const computedMin = minRaw < 0 ? Math.floor((minRaw * 1.12) / step) * step : 0
    return { yMin: computedMin, yMax: Math.max(computedMin + step, computedMax) }
  }, [series, currency])

  const yRange = Math.max(1, yMax - yMin)
  const toY = (val: number) => padT + plotH - ((val - yMin) / yRange) * plotH
  const baselineY = toY(0)

  const stepX = series.length > 1 ? plotW / (series.length - 1) : plotW

  const mainPts = useMemo(
    () =>
      series.map((s, i) => ({
        x: padL + i * stepX,
        y: toY(s.total),
      })),
    [series, stepX, yMin, yMax, plotH],
  )

  const principalPts = useMemo(
    () =>
      series.map((s, i) => ({
        x: padL + i * stepX,
        y: toY(s.principal),
      })),
    [series, stepX, yMin, yMax, plotH],
  )

  const linePath = simMode === 'budget' ? buildSawtoothPath(mainPts) : buildSmoothPath(mainPts, padT, padT + plotH)
  const principalPath = yieldMode === 'yield' && !isDeficit
    ? (simMode === 'budget' ? buildSawtoothPath(principalPts) : buildSmoothPath(principalPts, padT, padT + plotH))
    : ''
  const areaPath = mainPts.length > 1
    ? `${linePath} L ${mainPts[mainPts.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${mainPts[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`
    : ''

  const yTicks = [1, 0.75, 0.5, 0.25, 0]
  const xTickIndices = useMemo(() => {
    const last = series.length - 1
    if (last <= 6) return series.map((_, i) => i)
    const count = 4
    const idxs = new Set<number>([0, last])
    for (let k = 1; k < count; k++) {
      idxs.add(Math.round((last * k) / count))
    }
    return Array.from(idxs).sort((a, b) => a - b)
  }, [series])

  const shownIdx = hoverIdx !== null ? hoverIdx : pinnedIdx
  const activeIdx = shownIdx !== null && shownIdx < series.length ? shownIdx : series.length - 1
  const activePoint = series[activeIdx]
  const activeDot = mainPts[activeIdx]
  const tooltipLeftPct = activeDot ? Math.min(76, Math.max(24, (activeDot.x / W) * 100)) : 50
  const tooltipTopPx = activeDot ? Math.max(4, Math.min(82, (activeDot.y / H) * 200 - 94)) : 12

  return (
    <section className="surface-card p-6 flex flex-col gap-5">
      {/* Header matching CashflowChart */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            {isDeficit ? (
              <TrendingDown size={17} className="text-[var(--chart-magenta)] shrink-0" aria-hidden="true" />
            ) : (
              <TrendingUp size={17} className="text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
            )}
            <h2 className="text-[16px] font-bold text-[var(--ink-primary)]">
              {bi('Simulasi Tabungan', 'Savings Simulator')}
            </h2>
          </div>
          <p className="text-xs text-[var(--ink-muted)] mt-0.5">
            {simMode === 'budget'
              ? bi('Pola gergaji mengikuti tanggal masuk uang, jajan harian, dan jatuh tempo tagihan rutin.', 'Sawtooth curve tracks payday jumps, daily spend pace, and exact bill due dates.')
              : bi('Arahkan kursor atau klik kurva buat lihat rincian tiap bulan.', 'Hover or click the curve to inspect each month.')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="seg-group relative rounded-full grid grid-cols-2 p-[3px]" role="group" aria-label={bi('Mode simulasi', 'Simulation mode')}>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-[3px] left-[3px] w-[calc((100%-6px)/2)] rounded-full bg-[var(--seg-active-bg)] shadow-[0_2px_6px_rgba(17,18,22,0.16)] transition-transform duration-180 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ transform: `translateX(${simMode === 'quick' ? 0 : 100}%)` }}
            />
            <button
              type="button"
              className={`seg-btn relative z-10 rounded-full !bg-transparent !shadow-none whitespace-nowrap ${
                simMode === 'quick' ? '!text-[var(--seg-active-text)]' : ''
              }`}
              aria-pressed={simMode === 'quick'}
              onClick={() => {
                userToggledModeRef.current = true
                setSimMode('quick')
              }}
            >
              {bi('Cepat', 'Quick')}
            </button>
            <button
              type="button"
              className={`seg-btn relative z-10 rounded-full !bg-transparent !shadow-none whitespace-nowrap ${
                simMode === 'budget' ? '!text-[var(--seg-active-text)]' : ''
              }`}
              aria-pressed={simMode === 'budget'}
              onClick={() => {
                userToggledModeRef.current = true
                setSimMode('budget')
              }}
            >
              {bi('Anggaran', 'Budget')}
            </button>
          </div>
          <div className="seg-group relative rounded-full grid grid-cols-2 p-[3px]" role="group" aria-label={bi('Mode imbal hasil simulasi', 'Simulator return mode')}>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-[3px] left-[3px] w-[calc((100%-6px)/2)] rounded-full bg-[var(--seg-active-bg)] shadow-[0_2px_6px_rgba(17,18,22,0.16)] transition-transform duration-180 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ transform: `translateX(${yieldMode === 'flat' ? 0 : 100}%)` }}
            />
            <button
              type="button"
              className={`seg-btn relative z-10 rounded-full !bg-transparent !shadow-none whitespace-nowrap ${
                yieldMode === 'flat' ? '!text-[var(--seg-active-text)]' : ''
              }`}
              aria-pressed={yieldMode === 'flat'}
              onClick={() => setYieldMode('flat')}
            >
              {bi('Polos 0%', 'Flat 0%')}
            </button>
            <button
              type="button"
              className={`seg-btn relative z-10 rounded-full !bg-transparent !shadow-none whitespace-nowrap ${
                yieldMode === 'yield' ? '!text-[var(--seg-active-text)]' : ''
              }`}
              aria-pressed={yieldMode === 'yield'}
              onClick={() => setYieldMode('yield')}
            >
              {bi('4%/thn', '4%/yr')}
            </button>
          </div>
        </div>
      </div>

      {/* Total Readout Banner */}
      <div className="flex flex-wrap items-end justify-between gap-3 px-1">
        <div>
          <div className="text-xs font-medium text-[var(--ink-muted)]">
            {isDeficit
              ? bi(`Proyeksi defisit dalam ${months} bulan`, `Projected deficit in ${months} months`)
              : bi(`Estimasi terkumpul dalam ${months} bulan`, `Projected total in ${months} months`)}
          </div>
          <AnimatedMoneyDisplay
            value={finalTotal}
            currency={currency}
            lang={lang}
            className={`text-[28px] font-semibold font-mono-num tracking-[-0.025em] leading-tight mt-0.5 money-val ${
              isDeficit || finalTotal < 0 ? 'text-[var(--neg-text)]' : 'text-[var(--accent-primary)]'
            }`}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`text-xs font-semibold font-mono-num px-3 py-1 rounded-full money-val ${
              isDeficit
                ? 'bg-[var(--neg-bg)] text-[var(--neg-text)]'
                : 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
            }`}
          >
            {effectiveMonthly >= 0 ? '+' : ''}
            {formatCompact(effectiveMonthly, currency, lang)}/{bi('bln', 'mo')}
          </span>
          {yieldMode === 'yield' && !isDeficit && finalGain > 0 && (
            <span className="text-xs font-semibold font-mono-num px-3 py-1 rounded-full bg-[var(--pos-bg)] text-[var(--pos-text)] money-val">
              +{formatCompact(finalGain, currency, lang)} {bi('imbal', 'return')}
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-semibold font-mono-num px-3 py-1 rounded-full border ${runwayTone}`}
            title={bi('Estimasi berapa hari uang likuidmu bertahan tanpa pemasukan baru.', 'Estimated days your liquid cash lasts with zero new income.')}
          >
            <ShieldAlert size={13} aria-hidden="true" />
            <span>
              {bi('Hari Bertahan:', 'Runway:')} {runwayDays > 365 ? '365+' : runwayDays} {bi('hr', 'd')}
            </span>
          </span>
        </div>
      </div>

      {/* Stress Test Toggle ("Room for Error") */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-[var(--bg-subtle)]/70 border border-[var(--border-hairline)] px-3.5 py-2.5">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[var(--ink-primary)]">
            {bi('Uji Stres Pemasukan -20%', 'Income Stress Test -20%')}
          </div>
          <div className="text-[11px] text-[var(--ink-muted)]">
            {bi('Lihat apakah arus kasmu masih aman kalau pemasukan turun mendadak.', 'Check whether your cashflow holds up if income suddenly drops 20%.')}
          </div>
        </div>
        <ToggleSwitch
          id="sim-stress-test"
          checked={stressTest}
          onChange={setStressTest}
          size="sm"
          label={stressTest ? bi('Aktif', 'On') : bi('Mati', 'Off')}
        />
      </div>

      {/* Smooth Spline Chart (matching CashflowChart Trend mode) */}
      <div className="relative select-none" onMouseLeave={() => setHoverIdx(null)}>
        {activePoint && activeDot && shownIdx !== null && (
          <div
            className="kasku-popover-enter pointer-events-none absolute z-10 min-w-[205px] max-w-[260px] rounded-[12px] bg-[#0E0F12] text-white px-3.5 py-2.5 border border-white/10 shadow-[0_12px_28px_rgba(14,15,18,0.34)] transition-[left,top] duration-180 ease-out"
            style={{
              left: `${tooltipLeftPct}%`,
              top: `${tooltipTopPx}px`,
              transform: 'translateX(-50%)',
            }}
          >
            <div className="flex items-center justify-between gap-2 text-[11px] text-[#B6C2CF]">
              <span>{activePoint.label}</span>
              {pinnedIdx !== null && hoverIdx === null && (
                <span className="text-[10px] text-[#30D086]">{bi('Terkunci', 'Pinned')}</span>
              )}
            </div>
            <div className={`text-[15px] font-semibold font-mono-num mt-0.5 money-val ${activePoint.total < 0 ? 'text-[#FDA4AF]' : 'text-white'}`}>
              {formatMoney(activePoint.total, currency, lang)}
            </div>
            <div className="mt-1 pt-1 border-t border-white/10 text-[10.5px] flex items-center justify-between gap-3">
              <span className="text-[#CBD5E1] truncate">{activePoint.triggerLabel}</span>
              {activePoint.delta !== 0 && (
                <span className={`font-mono-num font-semibold shrink-0 ${activePoint.delta > 0 ? 'text-[#86EFAC]' : 'text-[#FDA4AF]'}`}>
                  {activePoint.delta > 0 ? '+' : ''}
                  {formatCompact(activePoint.delta, currency, lang)}
                </span>
              )}
            </div>
            {yieldMode === 'yield' && !isDeficit && activePoint.gain > 0 && (
              <div className="text-[10.5px] text-[#86EFAC] mt-1 font-mono-num">
                +{formatCompact(activePoint.gain, currency, lang)} {bi('imbal', 'yield')}
              </div>
            )}
          </div>
        )}

        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-[200px] overflow-visible"
          role="img"
          aria-label={bi('Grafik proyeksi tabungan', 'Projected savings growth chart')}
        >
          <defs>
            <linearGradient id={isDeficit ? 'sim-red-area' : 'sim-cobalt-area'} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.24" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {yTicks.map((t) => {
            const val = yMin + yRange * t
            const y = padT + plotH * (1 - t)
            return (
              <g key={t}>
                <line
                  x1={padL}
                  x2={W - padR}
                  y1={y}
                  y2={y}
                  stroke="var(--border-hairline)"
                  strokeWidth="1"
                  strokeDasharray="3 4"
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="var(--ink-muted)"
                  fontSize="10.5"
                  fontFamily="'Plus Jakarta Sans', sans-serif"
                >
                  {formatAxisLabel(Math.round(val), currency, lang)}
                </text>
              </g>
            )
          })}

          {yMin < 0 && yMax > 0 && (
            <line
              x1={padL}
              x2={W - padR}
              y1={baselineY}
              y2={baselineY}
              stroke="var(--border-strong)"
              strokeWidth="1.2"
            />
          )}

          {xTickIndices.map((i) => (
            <text
              key={series[i].key}
              x={padL + i * stepX}
              y={H - 5}
              textAnchor="middle"
              fill="var(--ink-muted)"
              fontSize="10.5"
              fontFamily="'Plus Jakarta Sans', sans-serif"
            >
              {series[i].month === 0 ? 'M0' : bi(`B${series[i].month}`, `M${series[i].month}`)}
            </text>
          ))}

          {areaPath && (
            <path
              key={`area-${simMode}-${isDeficit ? 'neg' : 'pos'}`}
              d={areaPath}
              fill={`url(#${isDeficit ? 'sim-red-area' : 'sim-cobalt-area'})`}
              className="kasku-fade-area"
            />
          )}

          {principalPath && (
            <path
              d={principalPath}
              fill="none"
              stroke="var(--ink-muted)"
              strokeWidth="1.6"
              strokeDasharray="4 4"
              strokeOpacity="0.6"
            />
          )}

          {linePath && (
            <path
              key={`line-${simMode}-${isDeficit ? 'neg' : 'pos'}`}
              d={linePath}
              fill="none"
              stroke={strokeColor}
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              pathLength={100}
              className="kasku-stroke-draw"
            />
          )}

          {activeDot && (
            <>
              {shownIdx !== null && (
                <line
                  x1={activeDot.x}
                  x2={activeDot.x}
                  y1={padT}
                  y2={padT + plotH}
                  stroke={strokeColor}
                  strokeWidth="1"
                  strokeDasharray="3 3"
                  strokeOpacity="0.55"
                />
              )}
              <circle
                cx={activeDot.x}
                cy={activeDot.y}
                r="8"
                fill={strokeColor}
                fillOpacity="0.16"
                style={{ transition: 'cx 180ms ease-out, cy 180ms ease-out' }}
              />
              <circle
                cx={activeDot.x}
                cy={activeDot.y}
                r="4.5"
                fill="var(--bg-surface)"
                stroke={strokeColor}
                strokeWidth="2.5"
                style={{ transition: 'cx 180ms ease-out, cy 180ms ease-out' }}
              />
            </>
          )}

          {series.map((s, i) => {
            const colW = Math.max(8, stepX)
            const cx = padL + i * stepX
            return (
              <rect
                key={s.key}
                x={Math.max(padL, cx - colW / 2)}
                y={padT}
                width={colW}
                height={plotH}
                fill="transparent"
                className="cursor-pointer focus:outline-none"
                tabIndex={0}
                aria-label={`${s.label}: ${formatMoney(s.total, currency, lang)}`}
                onMouseEnter={() => setHoverIdx(i)}
                onFocus={() => setHoverIdx(i)}
                onBlur={() => setHoverIdx(null)}
                onClick={() => setPinnedIdx((prev) => (prev === i ? null : i))}
              />
            )
          })}
        </svg>
      </div>

      {/* Milestone Caption */}
      <div
        className={`rounded-[12px] border px-4 py-3 text-xs leading-relaxed ${
          isDeficit
            ? 'bg-[var(--neg-bg)] border-[var(--neg-border)] text-[var(--neg-text)]'
            : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--ink-secondary)]'
        }`}
      >
        {isDeficit
          ? bi(
              `Pengeluaran & tagihan rutin melebihi pemasukan sekitar ${formatCompact(Math.abs(effectiveMonthly), currency, lang)}/bulan. Coba matikan chip tagihan rutin di bawah buat lihat dampaknya.`,
              `Budget & recurring bills exceed income by ${formatCompact(Math.abs(effectiveMonthly), currency, lang)}/month. Toggle recurring chips below to test cuts.`,
            )
          : getMilestoneText(finalTotal, currency, lang)}
      </div>

      {/* Custom Sliders */}
      {simMode === 'budget' ? (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <RangeSlider
              id="sim-income"
              label={bi('Pemasukan / bulan', 'Income / month')}
              valueText={formatCompact(incomeSlider, currency, lang)}
              min={isIdr ? 200_000 : 50_00}
              max={maxIncomeSlider}
              step={stepMonthly}
              value={incomeSlider}
              onChange={setIncomeSlider}
            />
            <RangeSlider
              id="sim-budget-exp"
              label={bi('Anggaran harian / bln', 'Daily budget / mo')}
              valueText={formatCompact(budgetSlider, currency, lang)}
              min={0}
              max={maxBudgetSlider}
              step={stepMonthly}
              value={budgetSlider}
              onChange={setBudgetSlider}
            />
            <RangeSlider
              id="sim-months-budget"
              label={bi('Lama proyeksi', 'Time span')}
              valueText={bi(`${months} bulan`, `${months} months`)}
              min={3}
              max={36}
              step={1}
              value={months}
              onChange={setMonths}
            />
          </div>

          {activeRules.length > 0 && (
            <div className="pt-2 border-t border-[var(--border-hairline)] flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink-secondary)]">
                  <Repeat size={13} aria-hidden="true" />
                  <span>{bi('Tagihan rutin aktif (klik buat simulasi stop)', 'Active recurring bills (click to simulate cutting)')}</span>
                </span>
                <span className="font-mono-num font-semibold text-[var(--neg-text)]">
                  -{formatCompact(includedRecurringTotal, currency, lang)}/{bi('bln', 'mo')}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {activeRules.map((rule) => {
                  const isOn = !disabledRuleIds.includes(rule.id)
                  return (
                    <button
                      key={rule.id}
                      type="button"
                      aria-pressed={isOn}
                      onClick={() => toggleRuleChip(rule.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11.5px] font-semibold border cursor-pointer transition-[background-color,border-color,color,transform] duration-150 active:scale-95 ${
                        isOn
                          ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] border-[var(--border-strong)] hover:border-[var(--neg-bar)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--ink-muted)] border-dashed border-[var(--border-hairline)] line-through opacity-75'
                      }`}
                    >
                      <span>{rule.name}</span>
                      <span className={`font-mono-num ${isOn ? 'text-[var(--neg-text)]' : 'text-[var(--ink-muted)]'}`}>
                        -{formatCompact(rule.monthly_base_equivalent_minor, currency, lang)}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <RangeSlider
            id="sim-monthly"
            label={bi('Sisihkan per bulan', 'Save per month')}
            valueText={formatCompact(monthly, currency, lang)}
            min={minMonthly}
            max={maxMonthly}
            step={stepMonthly}
            value={monthly}
            onChange={setMonthly}
          />
          <RangeSlider
            id="sim-months"
            label={bi('Lama nabung', 'Time span')}
            valueText={bi(`${months} bulan`, `${months} months`)}
            min={3}
            max={36}
            step={1}
            value={months}
            onChange={setMonths}
          />
        </div>
      )}

      {coolingSavedMinor > 0 && (
        <div className="pt-2 border-t border-[var(--border-hairline)]">
          <ToggleSwitch
            id="sim-cooling-bonus"
            checked={includeCooling}
            onChange={setIncludeCooling}
            size="sm"
            label={bi('Hitung uang batal beli 48 jam (opsional)', 'Include 48h skipped savings (optional)')}
            description={`${bi('Hanya aktifkan jika benar-benar disisihkan ke tabungan:', 'Enable only if actually transferred to savings:')} +${formatCompact(coolingSavedMinor, currency, lang)}`}
          />
          {includeCooling && (
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--pos-text)] mt-1.5">
              <ShieldCheck size={13} aria-hidden="true" />
              <span>{bi('Sudah dihitung ke kurva di atas.', 'Included in the curve above.')}</span>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
