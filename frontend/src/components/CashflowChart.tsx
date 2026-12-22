import { useMemo, useState } from 'react'
import { ArrowUpRight, ArrowDownRight } from 'lucide-react'
import { formatCompact, formatDateShort, formatMoney, formatMonthLabel } from '../lib/format'
import { usePreferences, type Lang } from '../lib/preferences'

interface DailyPoint {
  day: number
  date: string
  income_minor: number
  expense_minor: number
}

interface Props {
  series: DailyPoint[]
  month: string
  currency: string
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
  const major = isZeroDec ? valMinor : valMinor / 100
  if (major === 0) return '0'
  if (major >= 1_000_000) return `${(major / 1_000_000).toFixed(major % 1_000_000 === 0 ? 0 : 1)}${lang === 'en' ? 'M' : 'jt'}`
  if (major >= 1_000) return `${Math.round(major / 1_000)}k`
  return String(Math.round(major))
}

export function CashflowChart({ series, month, currency }: Props) {
  const { lang, bi } = usePreferences()
  const [mode, setMode] = useState<'cumulative' | 'daily' | 'capsules'>('cumulative')
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const [pinnedIdx, setPinnedIdx] = useState<number | null>(null)
  const [seriesFocus, setSeriesFocus] = useState<'both' | 'income' | 'expense'>('both')

  const displaySeries = useMemo(() => {
    if (mode !== 'cumulative') return series
    let runInc = 0
    let runExp = 0
    return series.map((d) => {
      runInc += d.income_minor
      runExp += d.expense_minor
      return { ...d, income_minor: runInc, expense_minor: runExp }
    })
  }, [series, mode])

  // Aggregate daily series into ~9 clean bins for Bright AI hollow diverging capsules
  const capsuleBins = useMemo(() => {
    if (series.length === 0) return []
    const binCount = Math.min(9, Math.max(1, Math.ceil(series.length / 3.5)))
    const chunkSize = Math.ceil(series.length / binCount)
    const bins: {
      key: string
      label: string
      dateLabel: string
      income_minor: number
      expense_minor: number
    }[] = []
    for (let i = 0; i < series.length; i += chunkSize) {
      const slice = series.slice(i, i + chunkSize)
      const inc = slice.reduce((acc, x) => acc + x.income_minor, 0)
      const exp = slice.reduce((acc, x) => acc + x.expense_minor, 0)
      const first = slice[0].day
      const last = slice[slice.length - 1].day
      bins.push({
        key: slice[0].date,
        label: first === last ? `${first}` : `${first}–${last}`,
        dateLabel:
          first === last
            ? formatDateShort(slice[0].date, lang)
            : `${formatDateShort(slice[0].date, lang)} – ${formatDateShort(slice[slice.length - 1].date, lang)}`,
        income_minor: inc,
        expense_minor: exp,
      })
    }
    return bins
  }, [series, lang])

  const hasActivity = useMemo(
    () => series.some((d) => d.income_minor > 0 || d.expense_minor > 0),
    [series],
  )

  const capsulePeakIdx = useMemo(() => {
    let best = 0
    let bestVal = -1
    capsuleBins.forEach((b, i) => {
      const v = Math.max(b.income_minor, b.expense_minor)
      if (v > bestVal) {
        bestVal = v
        best = i
      }
    })
    return best
  }, [capsuleBins])

  const splinePeakIdx = useMemo(() => {
    let bestIdx = -1
    let bestVal = 0
    displaySeries.forEach((d, i) => {
      const m = Math.max(d.expense_minor, d.income_minor)
      if (m > bestVal) {
        bestVal = m
        bestIdx = i
      }
    })
    return bestIdx >= 0 ? bestIdx : null
  }, [displaySeries])

  const capsuleMax = useMemo(
    () => Math.max(1, ...capsuleBins.map((b) => Math.max(b.income_minor, b.expense_minor))),
    [capsuleBins],
  )

  const splineMax = useMemo(() => {
    const raw = Math.max(
      1,
      ...displaySeries.map((d) => Math.max(d.income_minor, d.expense_minor)),
    )
    const isZeroDec = currency === 'IDR' || currency === 'JPY' || currency === 'KRW'
    const step = isZeroDec
      ? raw >= 2_000_000 ? 500_000 : raw >= 500_000 ? 200_000 : raw >= 100_000 ? 50_000 : 10_000
      : raw >= 200_00 ? 50_00 : 20_00
    return Math.ceil((raw * 1.15) / step) * step
  }, [displaySeries, currency])

  const effectiveIdx = hoverIdx !== null ? hoverIdx : pinnedIdx
  const activeCapsuleIdx = effectiveIdx !== null && effectiveIdx < capsuleBins.length ? effectiveIdx : capsulePeakIdx
  const activeCapsule = capsuleBins[activeCapsuleIdx]

  const W = 620
  const H = 224
  const padL = 44
  const padR = 14
  const padT = 22
  const padB = 28
  const plotW = W - padL - padR
  const plotH = H - padT - padB
  const baselineY = padT + plotH
  const stepX = displaySeries.length > 1 ? plotW / (displaySeries.length - 1) : plotW

  const incomePts = displaySeries.map((d, i) => ({
    x: padL + i * stepX,
    y: padT + plotH - (d.income_minor / splineMax) * plotH,
  }))
  const expensePts = displaySeries.map((d, i) => ({
    x: padL + i * stepX,
    y: padT + plotH - (d.expense_minor / splineMax) * plotH,
  }))
  const incomeLine = buildSmoothPath(incomePts, padT, baselineY)
  const expenseLine = buildSmoothPath(expensePts, padT, baselineY)
  const incomeArea = incomePts.length > 1
    ? `${incomeLine} L ${incomePts[incomePts.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${incomePts[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`
    : ''
  const expenseArea = expensePts.length > 1
    ? `${expenseLine} L ${expensePts[expensePts.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${expensePts[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`
    : ''
  const modeIdx = mode === 'cumulative' ? 0 : mode === 'daily' ? 1 : 2
  const modeExplanation =
    mode === 'cumulative'
      ? bi(
          'Akumulasi total uang masuk vs keluar dari tanggal 1 sampai akhir bulan agar tren surplus atau defisit langsung terlihat.',
          'Running total of money in vs out from day 1 through month end so surplus or deficit trends stand out immediately.',
        )
      : mode === 'daily'
      ? bi(
          'Pergerakan harian pemasukan dan pengeluaran untuk melihat tanggal mana yang paling ramai transaksi.',
          'Daily income and expense movement so you can spot which exact days had peak spending.',
        )
      : bi(
          'Ringkasan per beberapa hari dalam bentuk kapsul naik-turun biar gampang bandingkan rentang waktu.',
          'Multi-day grouped summary capsules pointing up and down to compare cashflow across chunks of the month.',
        )

  const activeSplineIdx = effectiveIdx !== null && effectiveIdx < displaySeries.length ? effectiveIdx : splinePeakIdx
  const activePoint = activeSplineIdx !== null ? displaySeries[activeSplineIdx] : null
  const activeIncome = activePoint?.income_minor ?? 0
  const activeExpense = activePoint?.expense_minor ?? 0
  const activeNet = activeIncome - activeExpense
  const activeFocusExpense = seriesFocus === 'expense'
  const activeDotX = activeSplineIdx !== null ? expensePts[activeSplineIdx].x : W / 2
  const activeDotY =
    activeSplineIdx !== null
      ? activeFocusExpense
        ? expensePts[activeSplineIdx].y
        : Math.min(incomePts[activeSplineIdx].y, expensePts[activeSplineIdx].y)
      : padT + plotH / 2
  const tooltipLeftPct = Math.min(76, Math.max(24, (activeDotX / W) * 100))
  const tooltipTopPx = Math.max(2, Math.min(88, (activeDotY / H) * 224 - 92))
  const showInc = seriesFocus === 'both' || seriesFocus === 'income'
  const showExp = seriesFocus === 'both' || seriesFocus === 'expense'

  const yTicks = [1, 0.75, 0.5, 0.25, 0]
  const xTickIndices = useMemo(() => {
    if (displaySeries.length === 0) return []
    const last = displaySeries.length - 1
    return Array.from(new Set([0, 4, 9, 14, 19, 24, last].filter((i) => i >= 0 && i <= last)))
  }, [displaySeries.length])

  return (
    <div className="surface-card p-6 flex flex-col gap-5 flex-1">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <h2 className="text-[16px] font-bold text-[var(--ink-primary)]">
            {bi('Analitik Arus Kas', 'Financial Analytics')}
          </h2>
          <div className="flex items-center gap-1.5 text-[11.5px] font-medium" role="group" aria-label={bi('Fokus seri grafik', 'Filter chart series')}>
            <button
              type="button"
              aria-pressed={seriesFocus === 'income'}
              onClick={() => setSeriesFocus((prev) => (prev === 'income' ? 'both' : 'income'))}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border cursor-pointer transition-colors ${
                seriesFocus === 'income'
                  ? 'bg-[var(--pos-bg)] border-[var(--chart-azure)] text-[var(--pos-text)] font-semibold'
                  : seriesFocus === 'expense'
                  ? 'bg-transparent border-transparent text-[var(--ink-muted)] opacity-55 hover:opacity-100'
                  : 'bg-transparent border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <span className="w-2.5 h-2.5 rounded-full bg-[var(--chart-azure)]" aria-hidden="true" />
              {bi('Pemasukan', 'Income')}
            </button>
            <button
              type="button"
              aria-pressed={seriesFocus === 'expense'}
              onClick={() => setSeriesFocus((prev) => (prev === 'expense' ? 'both' : 'expense'))}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border cursor-pointer transition-colors ${
                seriesFocus === 'expense'
                  ? 'bg-[var(--neg-bg)] border-[var(--chart-magenta)] text-[var(--neg-text)] font-semibold'
                  : seriesFocus === 'income'
                  ? 'bg-transparent border-transparent text-[var(--ink-muted)] opacity-55 hover:opacity-100'
                  : 'bg-transparent border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <span className="w-2.5 h-2.5 rounded-full bg-[var(--chart-magenta)]" aria-hidden="true" />
              {bi('Pengeluaran', 'Expenses')}
            </button>
          </div>
        </div>

        <div className="seg-group relative rounded-full grid grid-cols-3 p-[3px]" role="group" aria-label={bi('Mode grafik arus kas', 'Cashflow chart mode')}>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-[3px] left-[3px] w-[calc((100%-6px)/3)] rounded-full bg-[var(--seg-active-bg)] shadow-[0_2px_6px_rgba(17,18,22,0.16)] transition-transform duration-180 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{ transform: `translateX(${modeIdx * 100}%)` }}
          />
          {(
            [
              { id: 'cumulative', label: bi('Kumulatif', 'Cumulative') },
              { id: 'daily', label: bi('Kurva', 'Curve') },
              { id: 'capsules', label: bi('Kapsul', 'Capsule') },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              className={`seg-btn relative z-10 rounded-full !bg-transparent !shadow-none whitespace-nowrap ${
                mode === item.id ? '!text-[var(--seg-active-text)]' : ''
              }`}
              aria-pressed={mode === item.id}
              onClick={() => {
                setHoverIdx(null)
                setPinnedIdx(null)
                setMode(item.id)
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <p className="text-[12px] text-[var(--ink-muted)] m-0 -mt-2.5 leading-relaxed">
        {modeExplanation}
      </p>

      {!hasActivity ? (
        <div className="h-[224px] rounded-[14px] bg-[var(--bg-subtle)]/70 border border-dashed border-[var(--border-strong)] flex items-center justify-center text-sm text-[var(--ink-muted)] px-5 text-center leading-relaxed">
          {bi(
            `Belum ada aktivitas arus kas di ${formatMonthLabel(month, lang)}. Catat transaksi pertamamu untuk melihat analitik.`,
            `No cashflow activity in ${formatMonthLabel(month, lang)} yet. Record your first transaction to see analytics.`,
          )}
        </div>
      ) : mode === 'capsules' ? (
        /* Shot 2 Bright AI Diverging Hollow Capsules (ultra-light airy aesthetic) */
        <div key="capsules" className="flex flex-col gap-3 select-none" onMouseLeave={() => setHoverIdx(null)}>
          {/* Floating summary strip synced to hovered capsule */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs px-1">
            <span className="font-semibold text-[var(--ink-secondary)]">
              {activeCapsule?.dateLabel}
            </span>
            <div className="flex flex-wrap items-center gap-3 font-mono-num money-val">
              <span className="inline-flex items-center gap-1 font-semibold text-[var(--chart-azure)]">
                <ArrowUpRight size={13} aria-hidden="true" />
                {formatMoney(activeCapsule?.income_minor || 0, currency, lang)}
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-[var(--chart-magenta)]">
                <ArrowDownRight size={13} aria-hidden="true" />
                {formatMoney(activeCapsule?.expense_minor || 0, currency, lang)}
              </span>
            </div>
          </div>

          <div
            className="grid gap-2 sm:gap-3 items-stretch h-[200px] pt-2"
            style={{ gridTemplateColumns: `repeat(${capsuleBins.length}, minmax(0, 1fr))` }}
          >
            {capsuleBins.map((bin, idx) => {
              const isAct = idx === activeCapsuleIdx
              const incPct = bin.income_minor > 0 ? Math.max(16, Math.round((bin.income_minor / capsuleMax) * 100)) : 8
              const expPct = bin.expense_minor > 0 ? Math.max(16, Math.round((bin.expense_minor / capsuleMax) * 100)) : 8
              return (
                <button
                  key={bin.key}
                  type="button"
                  onMouseEnter={() => setHoverIdx(idx)}
                  onFocus={() => setHoverIdx(idx)}
                  onClick={() => setPinnedIdx((prev) => (prev === idx ? null : idx))}
                  aria-label={`${bin.dateLabel}: ${bi('masuk', 'in')} ${formatCompact(bin.income_minor, currency, lang)}, ${bi('keluar', 'out')} ${formatCompact(bin.expense_minor, currency, lang)}`}
                  className={`flex flex-col items-center gap-1.5 bg-transparent border-0 p-1 rounded-[12px] cursor-pointer transition-colors ${
                    isAct ? 'bg-[var(--bg-subtle)]/75' : 'hover:bg-[var(--bg-subtle)]/40'
                  }`}
                >
                  {/* Upper income capsule */}
                  <div className="flex-1 w-full flex items-end justify-center">
                    <div
                      className="kasku-bar-rise w-full max-w-[34px] rounded-[8px] transition-[height,background-color,border-color] duration-180 border overflow-hidden flex flex-col justify-start"
                      style={{
                        height: `${incPct}%`,
                        animationDelay: `${Math.min(80, idx * 10)}ms`,
                        backgroundColor: isAct && bin.income_minor > 0 ? 'var(--chart-azure)' : 'transparent',
                        borderColor: isAct && bin.income_minor > 0 ? 'var(--chart-azure)' : 'var(--border-strong)',
                      }}
                    >
                      {bin.income_minor > 0 && (
                        <span className="block w-full h-[3px] shrink-0" style={{ backgroundColor: 'var(--chart-azure)' }} />
                      )}
                    </div>
                  </div>
                  {/* Zero baseline separator */}
                  <div className="w-full h-px bg-[var(--border-hairline)]" aria-hidden="true" />
                  {/* Lower expense capsule */}
                  <div className="flex-1 w-full flex items-start justify-center">
                    <div
                      className="kasku-bar-drop w-full max-w-[34px] rounded-[8px] transition-[height,background-color,border-color] duration-180 border overflow-hidden flex flex-col justify-end"
                      style={{
                        height: `${expPct}%`,
                        animationDelay: `${Math.min(80, idx * 10)}ms`,
                        backgroundColor: isAct && bin.expense_minor > 0 ? 'var(--chart-magenta)' : 'transparent',
                        borderColor: isAct && bin.expense_minor > 0 ? 'var(--chart-magenta)' : 'var(--border-strong)',
                      }}
                    >
                      {bin.expense_minor > 0 && (
                        <span className="block w-full h-[3px] shrink-0" style={{ backgroundColor: 'var(--chart-magenta)' }} />
                      )}
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-mono-num pt-0.5 whitespace-nowrap ${
                      isAct ? 'font-bold text-[var(--ink-primary)]' : 'font-medium text-[var(--ink-muted)]'
                    }`}
                  >
                    {bin.label}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      ) : (
        <div key={mode} className="relative select-none" onMouseLeave={() => setHoverIdx(null)}>
          {activePoint && activeSplineIdx !== null && (
            <div
              className="pointer-events-none absolute z-10 min-w-[196px] rounded-[12px] bg-[#0E0F12] text-white px-3.5 py-2.5 border border-white/12 shadow-[0_12px_28px_rgba(14,15,18,0.34)] transition-[left,top] duration-160 ease-out flex flex-col gap-1.5"
              style={{
                left: `${tooltipLeftPct}%`,
                top: `${tooltipTopPx}px`,
                transform: 'translateX(-50%)',
              }}
            >
              <div className="flex items-center justify-between gap-2 text-[11px] text-[#B6BCC8]">
                <span>{formatDateShort(activePoint.date, lang)}</span>
                {pinnedIdx === activeSplineIdx && (
                  <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-full bg-white/12 text-white">
                    {bi('Terkunci', 'Pinned')}
                  </span>
                )}
              </div>
              <div className={`flex items-center justify-between gap-3 text-[12px] ${showInc ? 'opacity-100' : 'opacity-40'}`}>
                <span className="inline-flex items-center gap-1.5 text-[#B6BCC8]">
                  <span className="w-2 h-2 rounded-full bg-[var(--chart-azure)]" aria-hidden="true" />
                  {bi('Masuk', 'In')}
                </span>
                <span className="font-mono-num font-semibold text-white money-val">
                  {formatMoney(activeIncome, currency, lang)}
                </span>
              </div>
              <div className={`flex items-center justify-between gap-3 text-[12px] ${showExp ? 'opacity-100' : 'opacity-40'}`}>
                <span className="inline-flex items-center gap-1.5 text-[#B6BCC8]">
                  <span className="w-2 h-2 rounded-full bg-[var(--chart-magenta)]" aria-hidden="true" />
                  {bi('Keluar', 'Out')}
                </span>
                <span className="font-mono-num font-semibold text-white money-val">
                  {formatMoney(activeExpense, currency, lang)}
                </span>
              </div>
              <div className="pt-1 border-t border-white/10 flex items-center justify-between gap-3 text-[11px]">
                <span className="text-[#94A3B8]">{bi('Selisih', 'Net')}</span>
                <span className={`font-mono-num font-bold money-val ${activeNet < 0 ? 'text-[#FDA4AF]' : 'text-[#6EE7B7]'}`}>
                  {activeNet > 0 ? '+' : ''}
                  {formatMoney(activeNet, currency, lang)}
                </span>
              </div>
            </div>
          )}

          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-[224px] overflow-visible"
            role="img"
            aria-label={bi(`Grafik arus kas ${formatMonthLabel(month, lang)}`, `Cashflow chart for ${formatMonthLabel(month, lang)}`)}
          >
            <defs>
              <linearGradient id={`cf-inc-area-${mode}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--chart-azure)" stopOpacity="0.22" />
                <stop offset="100%" stopColor="var(--chart-azure)" stopOpacity="0.01" />
              </linearGradient>
              <linearGradient id={`cf-exp-area-${mode}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--chart-magenta)" stopOpacity="0.2" />
                <stop offset="100%" stopColor="var(--chart-magenta)" stopOpacity="0.01" />
              </linearGradient>
            </defs>
            {yTicks.map((t) => {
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
                    {formatAxisLabel(Math.round(splineMax * t), currency, lang)}
                  </text>
                </g>
              )
            })}

            {xTickIndices.map((i) => (
              <text
                key={displaySeries[i].date}
                x={padL + i * stepX}
                y={H - 6}
                textAnchor="middle"
                fill="var(--ink-muted)"
                fontSize="10.5"
                fontFamily="'Plus Jakarta Sans', sans-serif"
              >
                {displaySeries[i].day}
              </text>
            ))}

            {incomeArea && (
              <path
                d={incomeArea}
                fill={`url(#cf-inc-area-${mode})`}
                className="kasku-fade-area transition-opacity duration-180"
                style={{ opacity: showInc ? 1 : 0.14 }}
              />
            )}
            {expenseArea && (
              <path
                d={expenseArea}
                fill={`url(#cf-exp-area-${mode})`}
                className="kasku-fade-area transition-opacity duration-180"
                style={{ opacity: showExp ? 1 : 0.14 }}
              />
            )}

            {incomeLine && (
              <path
                d={incomeLine}
                fill="none"
                stroke="var(--chart-azure)"
                strokeWidth={seriesFocus === 'income' ? '2.8' : '2.2'}
                strokeLinecap="round"
                strokeLinejoin="round"
                pathLength={100}
                className="kasku-stroke-draw transition-opacity duration-180"
                style={{ opacity: showInc ? 1 : 0.22 }}
              />
            )}
            {expenseLine && (
              <path
                d={expenseLine}
                fill="none"
                stroke="var(--chart-magenta)"
                strokeWidth={seriesFocus === 'expense' ? '2.8' : '2.2'}
                strokeLinecap="round"
                strokeLinejoin="round"
                pathLength={100}
                className="kasku-stroke-draw transition-opacity duration-180"
                style={{ opacity: showExp ? 1 : 0.22 }}
              />
            )}

            {activeSplineIdx !== null && (
              <g className="pointer-events-none">
                <line
                  x1={expensePts[activeSplineIdx].x}
                  x2={expensePts[activeSplineIdx].x}
                  y1={padT}
                  y2={baselineY}
                  stroke="var(--border-strong)"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                {showInc && (
                  <circle
                    cx={incomePts[activeSplineIdx].x}
                    cy={incomePts[activeSplineIdx].y}
                    r={seriesFocus === 'income' ? '5.5' : '4.2'}
                    fill="var(--bg-surface)"
                    stroke="var(--chart-azure)"
                    strokeWidth="2.4"
                    style={{ transition: 'cx 160ms ease-out, cy 160ms ease-out' }}
                  />
                )}
                {showExp && (
                  <circle
                    cx={expensePts[activeSplineIdx].x}
                    cy={expensePts[activeSplineIdx].y}
                    r={seriesFocus === 'expense' ? '5.5' : '4.5'}
                    fill="var(--bg-surface)"
                    stroke="var(--chart-magenta)"
                    strokeWidth="2.5"
                    style={{ transition: 'cx 160ms ease-out, cy 160ms ease-out' }}
                  />
                )}
              </g>
            )}

            {displaySeries.map((d, i) => {
              const colW = Math.max(12, stepX)
              const cx = padL + i * stepX
              return (
                <rect
                  key={d.date}
                  x={Math.max(padL, cx - colW / 2)}
                  y={padT}
                  width={colW}
                  height={plotH}
                  fill="transparent"
                  className="cursor-pointer focus:outline-none"
                  tabIndex={0}
                  role="button"
                  aria-label={`${formatDateShort(d.date, lang)}: ${bi('masuk', 'in')} ${formatMoney(d.income_minor, currency, lang)}, ${bi('keluar', 'out')} ${formatMoney(d.expense_minor, currency, lang)}`}
                  onMouseEnter={() => setHoverIdx(i)}
                  onMouseMove={() => {
                    if (hoverIdx !== i) setHoverIdx(i)
                  }}
                  onClick={() => setPinnedIdx((prev) => (prev === i ? null : i))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setPinnedIdx((prev) => (prev === i ? null : i))
                    }
                  }}
                  onFocus={() => setHoverIdx(i)}
                  onBlur={() => setHoverIdx(null)}
                />
              )
            })}
          </svg>
        </div>
      )}
    </div>
  )
}
