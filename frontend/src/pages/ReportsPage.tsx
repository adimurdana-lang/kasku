import { useCallback, useEffect, useState } from 'react'
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  Droplets,
  Repeat,
  AlertTriangle,
  ArrowUpRight,
  Sparkles,
  CalendarClock,
} from 'lucide-react'
import type { InsightsResponse, PageRoute } from '../types'
import { api } from '../lib/api'
import {
  formatCompact,
  formatDateFull,
  formatMoney,
  localizeCategoryName,
  todayIso,
} from '../lib/format'
import { usePreferences } from '../lib/preferences'
import { KasKuMascot } from '../components/KasKuMascot'

interface Props {
  month: string
  baseCurrency: string
  onNavigate: (r: PageRoute) => void
}

type ReportTab = 'annual' | 'inflation' | 'leaks' | 'subs'

function daysUntil(isoDate: string): number {
  const today = todayIso()
  const a = new Date(`${today}T00:00:00`).getTime()
  const b = new Date(`${isoDate}T00:00:00`).getTime()
  if (Number.isNaN(a) || Number.isNaN(b)) return 999
  return Math.round((b - a) / 86_400_000)
}

const MONTH_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const MONTH_SHORT_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function ReportsPage({ month, baseCurrency, onNavigate }: Props) {
  const { lang, bi } = usePreferences()
  const initialYear = Number(month.slice(0, 4)) || new Date().getFullYear()
  const [year, setYear] = useState(initialYear)
  const [tab, setTab] = useState<ReportTab>('annual')
  const [data, setData] = useState<InsightsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [hoverMonth, setHoverMonth] = useState<number | null>(null)
  const [chartMode, setChartMode] = useState<'bars' | 'curve'>('bars')

  const load = useCallback(async () => {
    setLoading(true)
    setErr('')
    try {
      const res = await api<InsightsResponse>(`/api/summary/insights?year=${year}&month=${month}`)
      setData(res)
    } catch (e: any) {
      setErr(e?.message || bi('Gagal memuat laporan & insight.', 'Failed to load insights report.'))
    } finally {
      setLoading(false)
    }
  }, [year, month, bi])

  useEffect(() => {
    load()
  }, [load])

  const tabs: { id: ReportTab; label: string }[] = [
    { id: 'annual', label: bi('Tahunan & Kuartal', 'Annual & Quarterly') },
    { id: 'inflation', label: bi('Inflasi Pribadi', 'Personal Inflation') },
    { id: 'leaks', label: bi('Bocor Halus', 'Micro-Leaks') },
    { id: 'subs', label: bi('Langganan & Kuartal', 'Subscriptions') },
  ]
  const tabIdx = Math.max(0, tabs.findIndex((t) => t.id === tab))
  const cur = data?.base_currency || baseCurrency
  const monthLabels = lang === 'en' ? MONTH_SHORT_EN : MONTH_SHORT_ID

  const hasAlert =
    (data?.inflation.overall_pct || 0) > 10 ||
    (data?.subscriptions.price_hikes.length || 0) > 0 ||
    (data?.micro_leaks.meal_equivalent_days || 0) >= 5

  const mascotMood = loading
    ? 'thinking'
    : hasAlert
    ? 'alert'
    : (data?.annual.net_savings_minor || 0) > 0
    ? 'happy'
    : 'calm'

  const maxMonthlyVal = Math.max(
    1,
    ...(data?.annual.months.map((m) => Math.max(m.income_minor, m.expense_minor)) || [1]),
  )
  const activeMonthRow =
    hoverMonth !== null && data?.annual.months[hoverMonth] ? data.annual.months[hoverMonth] : null

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      {/* Header banner with reactive mascot & year switcher */}
      <section data-tour="reports-header" className="surface-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <KasKuMascot mood={mascotMood} size={46} />
          <div className="min-w-0">
            <h2 className="text-[17px] font-bold text-[var(--ink-primary)] m-0">
              {bi('Laporan Tahunan & Deteksi Biaya', 'Annual Report & Cost Radar')}
            </h2>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5 m-0 leading-relaxed">
              {loading
                ? bi('Koko lagi merangkum catatan satu tahunmu...', 'Koko is summarizing your year...')
                : hasAlert
                ? bi('Ada kenaikan harga atau bocor halus yang perlu kamu cek bulan ini.', 'Spotted price hikes or micro-leaks worth checking this month.')
                : bi('Pantau tren tahunan, kuartal, inflasi pribadi, dan bocor halus QRIS.', 'Track annual, quarterly, personal inflation, and small-spend trends.')}
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-2 shrink-0 self-start sm:self-center">
          <button
            type="button"
            onClick={() => setYear((y) => y - 1)}
            aria-label={bi('Tahun sebelumnya', 'Previous year')}
            className="icon-square-btn w-9 h-9"
          >
            <ChevronLeft size={16} />
          </button>
          <span className="px-3.5 py-1.5 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-sm font-bold font-mono-num text-[var(--ink-primary)] min-w-[74px] text-center">
            {year}
          </span>
          <button
            type="button"
            onClick={() => setYear((y) => y + 1)}
            aria-label={bi('Tahun berikutnya', 'Next year')}
            className="icon-square-btn w-9 h-9"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </section>

      {/* Responsive 4-tab bar: 2x2 grid on mobile, sliding pill on sm+ */}
      <div data-tour="reports-tabs">
        <div
          role="tablist"
          aria-label={bi('Kategori laporan', 'Report categories')}
          className="seg-group relative rounded-[16px] sm:rounded-full grid grid-cols-2 gap-1 sm:gap-0 sm:inline-grid sm:grid-cols-4 w-full sm:w-auto p-[4px] sm:p-[3px]"
        >
          <span
            aria-hidden="true"
            className="hidden sm:block pointer-events-none absolute inset-y-[3px] left-[3px] w-[calc((100%-6px)/4)] rounded-full bg-[var(--seg-active-bg)] shadow-[0_2px_6px_rgba(17,18,22,0.16)] transition-transform duration-180 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{ transform: `translateX(${tabIdx * 100}%)` }}
          />
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              aria-pressed={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`seg-btn relative z-10 rounded-[12px] sm:rounded-full sm:!bg-transparent sm:!shadow-none px-2.5 sm:px-4 text-[12px] sm:text-[0.76rem] truncate ${
                tab === item.id
                  ? 'bg-[var(--seg-active-bg)] !text-[var(--seg-active-text)] shadow-[0_2px_6px_rgba(17,18,22,0.16)]'
                  : '!bg-transparent !shadow-none'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {err && (
        <div role="alert" className="text-xs font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] px-4 py-3 rounded-[10px]">
          {err}
        </div>
      )}

      {loading && !data ? (
        <div className="surface-card p-8 text-center text-sm text-[var(--ink-muted)]">
          {bi('Memuat laporan...', 'Loading report...')}
        </div>
      ) : data ? (
        <>
          {/* TAB 1: ANNUAL & QUARTERLY */}
          {tab === 'annual' && (
            <div key="annual" className="kasku-tab-enter flex flex-col gap-5">
              {/* 4 Annual KPIs */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="card-finstack-mint p-5">
                  <div className="text-xs text-[var(--ink-secondary)] font-medium">{bi(`Pemasukan ${year}`, `Income ${year}`)}</div>
                  <div
                    title={formatMoney(data.annual.income_minor, cur, lang)}
                    className="text-[18px] xl:text-[20px] font-bold font-mono-num text-[var(--pos-text)] mt-1 whitespace-nowrap money-val"
                  >
                    {formatMoney(data.annual.income_minor, cur, lang)}
                  </div>
                </div>
                <div className="card-finstack-rose p-5">
                  <div className="text-xs text-[var(--ink-secondary)] font-medium">{bi(`Pengeluaran ${year}`, `Expenses ${year}`)}</div>
                  <div
                    title={formatMoney(data.annual.expense_minor, cur, lang)}
                    className="text-[18px] xl:text-[20px] font-bold font-mono-num text-[var(--ink-primary)] mt-1 whitespace-nowrap money-val"
                  >
                    {formatMoney(data.annual.expense_minor, cur, lang)}
                  </div>
                </div>
                <div className="surface-card p-5">
                  <div className="text-xs text-[var(--ink-muted)]">{bi('Selisih Bersih', 'Net Savings')}</div>
                  <div
                    title={formatMoney(data.annual.net_savings_minor, cur, lang)}
                    className={`text-[18px] xl:text-[20px] font-semibold font-mono-num mt-1 whitespace-nowrap money-val ${data.annual.net_savings_minor < 0 ? 'text-[var(--neg-text)]' : 'text-[var(--accent-primary)]'}`}
                  >
                    {formatMoney(data.annual.net_savings_minor, cur, lang)}
                  </div>
                </div>
                <div className="surface-card p-5">
                  <div className="text-xs text-[var(--ink-muted)]">{bi('Rasio Tabungan', 'Savings Rate')}</div>
                  <div className={`text-[18px] xl:text-[20px] font-semibold font-mono-num mt-1 ${data.annual.savings_rate_pct >= 20 ? 'text-[var(--pos-text)]' : data.annual.savings_rate_pct < 0 ? 'text-[var(--neg-text)]' : 'text-[var(--ink-primary)]'}`}>
                    {data.annual.savings_rate_pct.toFixed(1)}%
                  </div>
                </div>
              </div>

              {/* Harmonized 12-Month Cashflow Chart (Batang | Kurva) */}
              <section className="surface-card p-5 sm:p-6 flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2">
                      <BarChart3 size={17} className="text-[var(--accent-primary)]" aria-hidden="true" />
                      <h3 className="text-[15.5px] font-bold text-[var(--ink-primary)] m-0">
                        {bi(`Arus Kas Bulanan ${year}`, `Monthly Cashflow ${year}`)}
                      </h3>
                    </div>
                    <div className="flex items-center gap-3 text-[11.5px] font-medium text-[var(--ink-muted)]">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-[var(--chart-azure)]" aria-hidden="true" />
                        {bi('Pemasukan', 'Income')}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-[var(--chart-magenta)]" aria-hidden="true" />
                        {bi('Pengeluaran', 'Expenses')}
                      </span>
                    </div>
                  </div>

                  <div className="seg-group relative rounded-full grid grid-cols-2 p-[3px]" role="group" aria-label={bi('Mode grafik tahunan', 'Annual chart mode')}>
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-[3px] left-[3px] w-[calc((100%-6px)/2)] rounded-full bg-[var(--seg-active-bg)] shadow-[0_2px_6px_rgba(14,15,18,0.16)] transition-transform duration-180 ease-[cubic-bezier(0.22,1,0.36,1)]"
                      style={{ transform: `translateX(${chartMode === 'bars' ? 0 : 100}%)` }}
                    />
                    <button
                      type="button"
                      aria-pressed={chartMode === 'bars'}
                      onClick={() => setChartMode('bars')}
                      className={`seg-btn relative z-10 rounded-full !bg-transparent !shadow-none px-3 ${chartMode === 'bars' ? '!text-[var(--seg-active-text)]' : ''}`}
                    >
                      {bi('Batang', 'Bars')}
                    </button>
                    <button
                      type="button"
                      aria-pressed={chartMode === 'curve'}
                      onClick={() => setChartMode('curve')}
                      className={`seg-btn relative z-10 rounded-full !bg-transparent !shadow-none px-3 ${chartMode === 'curve' ? '!text-[var(--seg-active-text)]' : ''}`}
                    >
                      {bi('Kurva', 'Curve')}
                    </button>
                  </div>
                </div>

                {(() => {
                  const W = 680
                  const H = 224
                  const padL = 48
                  const padR = 14
                  const padT = 18
                  const padB = 28
                  const plotW = W - padL - padR
                  const plotH = H - padT - padB
                  const baselineY = padT + plotH
                  const months = data.annual.months
                  const isZeroDec = cur === 'IDR' || cur === 'JPY' || cur === 'KRW'
                  const step = isZeroDec
                    ? maxMonthlyVal >= 2_000_000 ? 500_000 : maxMonthlyVal >= 500_000 ? 200_000 : maxMonthlyVal >= 100_000 ? 50_000 : 10_000
                    : maxMonthlyVal >= 200_00 ? 50_00 : 20_00
                  const yMax = Math.max(step, Math.ceil((maxMonthlyVal * 1.12) / step) * step)
                  const fmtTick = (v: number) => {
                    const maj = isZeroDec ? v : v / 100
                    if (maj === 0) return '0'
                    if (maj >= 1_000_000) return `${(maj / 1_000_000).toFixed(maj % 1_000_000 === 0 ? 0 : 1)}${lang === 'en' ? 'M' : 'jt'}`
                    if (maj >= 1_000) return `${Math.round(maj / 1_000)}k`
                    return String(Math.round(maj))
                  }
                  const yTicks = [1, 0.75, 0.5, 0.25, 0]
                  const colW = months.length > 0 ? plotW / months.length : plotW
                  const incPts = months.map((m, i) => ({
                    x: padL + i * colW + colW / 2,
                    y: padT + plotH - (m.income_minor / yMax) * plotH,
                  }))
                  const expPts = months.map((m, i) => ({
                    x: padL + i * colW + colW / 2,
                    y: padT + plotH - (m.expense_minor / yMax) * plotH,
                  }))
                  const smoothLine = (pts: { x: number; y: number }[]) => {
                    if (pts.length === 0) return ''
                    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`
                    for (let i = 0; i < pts.length - 1; i++) {
                      const p0 = pts[Math.max(0, i - 1)]
                      const p1 = pts[i]
                      const p2 = pts[i + 1]
                      const p3 = pts[Math.min(pts.length - 1, i + 2)]
                      const cp1x = p1.x + (p2.x - p0.x) / 6
                      const cp1y = Math.max(padT, Math.min(baselineY, p1.y + (p2.y - p0.y) / 6))
                      const cp2x = p2.x - (p3.x - p1.x) / 6
                      const cp2y = Math.max(padT, Math.min(baselineY, p2.y - (p3.y - p1.y) / 6))
                      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`
                    }
                    return d
                  }
                  const incLine = smoothLine(incPts)
                  const expLine = smoothLine(expPts)
                  const incArea = incPts.length > 1
                    ? `${incLine} L ${incPts[incPts.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${incPts[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`
                    : ''
                  const expArea = expPts.length > 1
                    ? `${expLine} L ${expPts[expPts.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${expPts[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`
                    : ''
                  const tipLeftPct = activeMonthRow ? Math.min(80, Math.max(20, ((padL + (activeMonthRow.month_num - 0.5) * colW) / W) * 100)) : 50

                  return (
                    <div className="relative select-none" onMouseLeave={() => setHoverMonth(null)}>
                      {activeMonthRow && (
                        <div
                          className="kasku-popover-enter pointer-events-none absolute z-10 min-w-[168px] rounded-[12px] bg-[#0E0F12] text-white px-3.5 py-2.5 border border-white/10 shadow-[0_12px_28px_rgba(14,15,18,0.34)] transition-[left] duration-150 ease-out"
                          style={{ left: `${tipLeftPct}%`, top: '0px', transform: 'translateX(-50%)' }}
                        >
                          <div className="text-[11px] font-semibold text-white/65">{monthLabels[activeMonthRow.month_num - 1]} {year}</div>
                          <div className="mt-1 space-y-0.5 text-[12px] font-mono-num">
                            <div className="flex justify-between gap-3">
                              <span className="text-[#86EFAC]">{bi('Masuk', 'In')}</span>
                              <span className="font-bold">+{formatCompact(activeMonthRow.income_minor, cur, lang)}</span>
                            </div>
                            <div className="flex justify-between gap-3">
                              <span className="text-[#FDA4AF]">{bi('Keluar', 'Out')}</span>
                              <span className="font-bold">-{formatCompact(activeMonthRow.expense_minor, cur, lang)}</span>
                            </div>
                            <div className="flex justify-between gap-3 pt-1 border-t border-white/12">
                              <span className="text-white/65">{bi('Bersih', 'Net')}</span>
                              <span className="font-bold text-white">
                                {formatCompact(activeMonthRow.income_minor - activeMonthRow.expense_minor, cur, lang)}
                              </span>
                            </div>
                          </div>
                        </div>
                      )}

                      <svg
                        viewBox={`0 0 ${W} ${H}`}
                        className="w-full h-[224px] overflow-visible"
                        role="img"
                        aria-label={bi(`Arus kas bulanan ${year}`, `Monthly cashflow ${year}`)}
                      >
                        <defs>
                          <linearGradient id="rp-inc-area" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="var(--chart-azure)" stopOpacity="0.22" />
                            <stop offset="100%" stopColor="var(--chart-azure)" stopOpacity="0.01" />
                          </linearGradient>
                          <linearGradient id="rp-exp-area" x1="0" y1="0" x2="0" y2="1">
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
                                {fmtTick(Math.round(yMax * t))}
                              </text>
                            </g>
                          )
                        })}

                        {chartMode === 'bars' ? (
                          months.map((m, idx) => {
                            const cx = padL + idx * colW + colW / 2
                            const incH = m.income_minor > 0 ? Math.max(4, (m.income_minor / yMax) * plotH) : 2
                            const expH = m.expense_minor > 0 ? Math.max(4, (m.expense_minor / yMax) * plotH) : 2
                            const barW = Math.max(6, Math.min(14, colW * 0.28))
                            const active = hoverMonth === idx
                            return (
                              <g key={m.month}>
                                {active && (
                                  <rect
                                    x={padL + idx * colW + 2}
                                    y={padT}
                                    width={colW - 4}
                                    height={plotH}
                                    rx="8"
                                    fill="var(--bg-subtle)"
                                    opacity="0.7"
                                  />
                                )}
                                <rect
                                  x={cx - barW - 1.5}
                                  y={baselineY - incH}
                                  width={barW}
                                  height={incH}
                                  rx="4"
                                  fill="var(--chart-azure)"
                                  opacity={m.income_minor > 0 ? (hoverMonth === null || active ? 1 : 0.45) : 0.18}
                                />
                                <rect
                                  x={cx + 1.5}
                                  y={baselineY - expH}
                                  width={barW}
                                  height={expH}
                                  rx="4"
                                  fill="var(--chart-magenta)"
                                  opacity={m.expense_minor > 0 ? (hoverMonth === null || active ? 1 : 0.45) : 0.18}
                                />
                              </g>
                            )
                          })
                        ) : (
                          <>
                            {incArea && <path d={incArea} fill="url(#rp-inc-area)" className="kasku-fade-area" />}
                            {expArea && <path d={expArea} fill="url(#rp-exp-area)" className="kasku-fade-area" />}
                            {incLine && (
                              <path
                                d={incLine}
                                fill="none"
                                stroke="var(--chart-azure)"
                                strokeWidth="2.4"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                pathLength={100}
                                className="kasku-stroke-draw"
                              />
                            )}
                            {expLine && (
                              <path
                                d={expLine}
                                fill="none"
                                stroke="var(--chart-magenta)"
                                strokeWidth="2.4"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                pathLength={100}
                                className="kasku-stroke-draw"
                              />
                            )}
                            {hoverMonth !== null && incPts[hoverMonth] && expPts[hoverMonth] && (
                              <>
                                <circle cx={incPts[hoverMonth].x} cy={incPts[hoverMonth].y} r="4.5" fill="var(--bg-surface)" stroke="var(--chart-azure)" strokeWidth="2.4" />
                                <circle cx={expPts[hoverMonth].x} cy={expPts[hoverMonth].y} r="4.5" fill="var(--bg-surface)" stroke="var(--chart-magenta)" strokeWidth="2.4" />
                              </>
                            )}
                          </>
                        )}

                        {months.map((m, idx) => (
                          <g key={`hit-${m.month}`}>
                            <text
                              x={padL + idx * colW + colW / 2}
                              y={H - 6}
                              textAnchor="middle"
                              fill={hoverMonth === idx ? 'var(--ink-primary)' : 'var(--ink-muted)'}
                              fontWeight={hoverMonth === idx ? '700' : '500'}
                              fontSize="10.5"
                              fontFamily="'Plus Jakarta Sans', sans-serif"
                            >
                              {monthLabels[idx]}
                            </text>
                            <rect
                              x={padL + idx * colW}
                              y={padT}
                              width={colW}
                              height={plotH + padB}
                              fill="transparent"
                              tabIndex={0}
                              className="cursor-pointer focus:outline-none"
                              aria-label={`${monthLabels[idx]}: +${formatCompact(m.income_minor, cur, lang)} / -${formatCompact(m.expense_minor, cur, lang)}`}
                              onMouseEnter={() => setHoverMonth(idx)}
                              onFocus={() => setHoverMonth(idx)}
                              onBlur={() => setHoverMonth(null)}
                            />
                          </g>
                        ))}
                      </svg>
                    </div>
                  )
                })()}
              </section>

              {/* Quarterly Breakdown Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {data.annual.quarters.map((q) => (
                  <div key={q.quarter} className="surface-card p-4 flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                        {q.quarter} {year}
                      </span>
                      <span className={`text-[11px] font-mono-num font-semibold ${q.net_minor < 0 ? 'text-[var(--neg-text)]' : 'text-[var(--pos-text)]'}`}>
                        {q.savings_rate_pct.toFixed(1)}%
                      </span>
                    </div>
                    <div className="text-xs text-[var(--ink-muted)] flex justify-between font-mono-num mt-1">
                      <span>{bi('Masuk', 'In')}</span>
                      <span className="text-[var(--ink-primary)] font-medium">{formatCompact(q.income_minor, cur, lang)}</span>
                    </div>
                    <div className="text-xs text-[var(--ink-muted)] flex justify-between font-mono-num">
                      <span>{bi('Keluar', 'Out')}</span>
                      <span className="text-[var(--ink-primary)] font-medium">{formatCompact(q.expense_minor, cur, lang)}</span>
                    </div>
                    <div className="pt-1.5 border-t border-[var(--border-hairline)] flex justify-between text-xs font-mono-num font-bold">
                      <span>{bi('Bersih', 'Net')}</span>
                      <span className={q.net_minor < 0 ? 'text-[var(--neg-text)]' : 'text-[var(--pos-text)]'}>
                        {formatCompact(q.net_minor, cur, lang)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Top Categories + Annual Worth-It Summary */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <section className="lg:col-span-7 surface-card p-5 sm:p-6 flex flex-col gap-3.5">
                  <h3 className="text-[15.5px] font-bold text-[var(--ink-primary)] m-0">
                    {bi('Kategori Pengeluaran Terbesar', 'Top Expense Categories')}
                  </h3>
                  {data.annual.top_categories.length === 0 ? (
                    <p className="text-xs text-[var(--ink-muted)] m-0">{bi('Belum ada pengeluaran di tahun ini.', 'No expenses logged this year.')}</p>
                  ) : (
                    <div className="flex flex-col gap-3">
                      {data.annual.top_categories.map((cat) => {
                        const pct = data.annual.expense_minor > 0
                          ? Math.min(100, Math.round((cat.total_minor / data.annual.expense_minor) * 100))
                          : 0
                        return (
                          <div key={cat.category_id} className="flex flex-col gap-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="inline-flex items-center gap-2 font-semibold text-[var(--ink-primary)]">
                                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: cat.color }} aria-hidden="true" />
                                {localizeCategoryName(cat.name, lang)}
                                <span className="text-[var(--ink-muted)] font-normal">({cat.count}x)</span>
                              </span>
                              <span className="font-mono-num font-semibold text-[var(--ink-primary)] money-val">
                                {formatMoney(cat.total_minor, cur, lang)} ({pct}%)
                              </span>
                            </div>
                            <div className="bar-track">
                              <div className="bar-fill" style={{ width: `${pct}%`, backgroundColor: cat.color }} />
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </section>

                <section className="lg:col-span-5 surface-card p-5 sm:p-6 flex flex-col gap-3.5">
                  <div className="flex items-center gap-2">
                    <Sparkles size={16} className="text-[var(--accent-primary)]" aria-hidden="true" />
                    <h3 className="text-[15.5px] font-bold text-[var(--ink-primary)] m-0">
                      {bi('Refleksi Anti-Nyesel', 'Worth-It Reflection')}
                    </h3>
                  </div>
                  <div className="space-y-2.5 text-xs">
                    <div className="rounded-[12px] bg-[var(--pos-bg)] border border-[var(--pos-border)] p-3.5 flex items-center justify-between">
                      <div>
                        <div className="font-bold text-[var(--pos-text)]">{bi('Worth It', 'Worth It')}</div>
                        <div className="text-[var(--ink-secondary)] mt-0.5">{data.annual.worth_summary.worth_count}x {bi('transaksi', 'entries')}</div>
                      </div>
                      <span className="font-mono-num font-bold text-[var(--ink-primary)] text-sm money-val">
                        {formatCompact(data.annual.worth_summary.worth_minor, cur, lang)}
                      </span>
                    </div>
                    <div className="rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-3.5 flex items-center justify-between">
                      <div>
                        <div className="font-bold text-[var(--ink-secondary)]">{bi('Biasa', 'Neutral')}</div>
                        <div className="text-[var(--ink-muted)] mt-0.5">{data.annual.worth_summary.neutral_count}x {bi('transaksi', 'entries')}</div>
                      </div>
                      <span className="font-mono-num font-bold text-[var(--ink-primary)] text-sm money-val">
                        {formatCompact(data.annual.worth_summary.neutral_minor, cur, lang)}
                      </span>
                    </div>
                    <div className="rounded-[12px] bg-[var(--neg-bg)] border border-[var(--neg-border)] p-3.5 flex items-center justify-between">
                      <div>
                        <div className="font-bold text-[var(--neg-text)]">{bi('Nyesel', 'Regret')}</div>
                        <div className="text-[var(--ink-secondary)] mt-0.5">{data.annual.worth_summary.regret_count}x {bi('transaksi', 'entries')}</div>
                      </div>
                      <span className="font-mono-num font-bold text-[var(--neg-text)] text-sm money-val">
                        {formatCompact(data.annual.worth_summary.regret_minor, cur, lang)}
                      </span>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* TAB 2: PERSONAL INFLATION */}
          {tab === 'inflation' && (
            <div key="inflation" className="kasku-tab-enter flex flex-col gap-5">
              <section className="surface-card p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <span className={`w-10 h-10 rounded-[12px] flex items-center justify-center shrink-0 ${data.inflation.overall_pct > 5 ? 'bg-[var(--neg-bg)] text-[var(--neg-bar)]' : 'bg-[var(--pos-bg)] text-[var(--pos-bar)]'}`}>
                    <TrendingUp size={19} aria-hidden="true" />
                  </span>
                  <div>
                    <div className="text-xs font-semibold text-[var(--ink-muted)]">
                      {bi(`Inflasi Pribadi (${data.month} vs rata-rata ${data.inflation.baseline_months_count || 1} bln lalu)`, `Personal Inflation (${data.month} vs prior ${data.inflation.baseline_months_count || 1} mo avg)`)}
                    </div>
                    <div className={`text-[28px] font-semibold font-mono-num mt-0.5 ${data.inflation.overall_pct > 5 ? 'text-[var(--neg-text)]' : data.inflation.overall_pct > 0 ? 'text-[var(--warn-text)]' : 'text-[var(--pos-text)]'}`}>
                      {data.inflation.overall_pct >= 0 ? '+' : ''}
                      {data.inflation.overall_pct.toFixed(1)}%
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('budgets')}
                  className="btn btn-secondary rounded-full text-xs"
                >
                  <span>{bi('Sesuaikan Pos Wajib', 'Adjust Budget Limits')}</span>
                  <ArrowUpRight size={14} />
                </button>
              </section>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.inflation.categories.length === 0 ? (
                  <div className="surface-card p-6 text-xs text-[var(--ink-muted)] md:col-span-2">
                    {bi('Belum cukup histori bulan ini untuk menghitung perbandingan inflasi pribadi.', 'Not enough monthly history yet to measure personal inflation.')}
                  </div>
                ) : (
                  data.inflation.categories.map((c) => {
                    const rising = c.change_pct > 5
                    return (
                      <article key={c.category_id} className="surface-card p-5 flex flex-col gap-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="inline-flex items-center gap-2 font-bold text-sm text-[var(--ink-primary)]">
                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: c.color }} aria-hidden="true" />
                            {localizeCategoryName(c.name, lang)}
                          </div>
                          <span className={`text-xs font-mono-num font-bold px-2.5 py-0.5 rounded-full ${
                            c.baseline_3m_minor === 0
                              ? 'bg-[var(--bg-subtle)] text-[var(--ink-muted)]'
                              : rising
                              ? 'bg-[var(--neg-bg)] text-[var(--neg-text)]'
                              : c.change_pct > 0
                              ? 'bg-[var(--warn-bg)] text-[var(--warn-text)]'
                              : 'bg-[var(--pos-bg)] text-[var(--pos-text)]'
                          }`}>
                            {c.baseline_3m_minor === 0 ? bi('Baru', 'New') : `${c.change_pct >= 0 ? '+' : ''}${c.change_pct.toFixed(1)}%`}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-3 text-xs font-mono-num">
                          <div>
                            <div className="text-[var(--ink-muted)]">{bi('Bulan ini', 'This month')}</div>
                            <div className="font-bold text-[var(--ink-primary)] mt-0.5 money-val">{formatMoney(c.current_minor, cur, lang)}</div>
                          </div>
                          <div>
                            <div className="text-[var(--ink-muted)]">{bi('Rata-rata 3 bln', '3-mo avg')}</div>
                            <div className="font-semibold text-[var(--ink-secondary)] mt-0.5 money-val">{formatMoney(c.baseline_3m_minor, cur, lang)}</div>
                          </div>
                        </div>
                        {c.tx_avg_baseline_minor > 0 && (
                          <div className="text-[11px] text-[var(--ink-muted)] pt-2 border-t border-[var(--border-hairline)] font-mono-num">
                            {bi('Rata-rata per transaksi:', 'Avg per transaction:')} {formatCompact(c.tx_avg_baseline_minor, cur, lang)} → <strong className="text-[var(--ink-primary)]">{formatCompact(c.tx_avg_current_minor, cur, lang)}</strong>
                          </div>
                        )}
                      </article>
                    )
                  })
                )}
              </div>
            </div>
          )}

          {/* TAB 3: MICRO-LEAKS */}
          {tab === 'leaks' && (
            <div key="leaks" className="kasku-tab-enter flex flex-col gap-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="surface-card p-5">
                  <div className="text-xs text-[var(--ink-muted)] flex items-center gap-1.5">
                    <Droplets size={14} className="text-[var(--accent-primary)]" />
                    {bi(`Transaksi Kecil (<= ${formatCompact(data.micro_leaks.threshold_minor, cur, lang)})`, `Micro-spends (<= ${formatCompact(data.micro_leaks.threshold_minor, cur, lang)})`)}
                  </div>
                  <div className="text-[24px] font-semibold font-mono-num text-[var(--neg-text)] mt-1 money-val">
                    {formatMoney(data.micro_leaks.total_minor, cur, lang)}
                  </div>
                  <div className="text-[11.5px] text-[var(--ink-muted)] mt-1">
                    {data.micro_leaks.count}x {bi('transaksi bulan ini', 'transactions this month')}
                  </div>
                </div>
                <div className="surface-card p-5">
                  <div className="text-xs text-[var(--ink-muted)]">{bi('Setara Makan Harian', 'Meal-Day Equivalent')}</div>
                  <div className="text-[24px] font-semibold font-mono-num text-[var(--ink-primary)] mt-1">
                    {data.micro_leaks.meal_equivalent_days} {bi('hari', 'days')}
                  </div>
                  <div className="text-[11.5px] text-[var(--ink-muted)] mt-1">
                    {bi('Asumsi makan hemat Rp 20rb/hari.', 'Assuming lean meal cost per day.')}
                  </div>
                </div>
                <div className="surface-card p-5">
                  <div className="text-xs text-[var(--ink-muted)]">{bi('Ongkir, Admin & QRIS Terdeteksi', 'Fees / Delivery / QRIS Detected')}</div>
                  <div className="text-[24px] font-semibold font-mono-num text-[var(--warn-text)] mt-1 money-val">
                    {formatMoney(data.micro_leaks.fee_total_minor, cur, lang)}
                  </div>
                  <div className="text-[11.5px] text-[var(--ink-muted)] mt-1">
                    {data.micro_leaks.fee_count}x {bi('catatan berlabel biaya', 'fee-tagged entries')}
                  </div>
                </div>
              </div>

              <section className="surface-card p-5 sm:p-6 flex flex-col gap-3.5">
                <h3 className="text-[15.5px] font-bold text-[var(--ink-primary)] m-0">
                  {bi('Pos Paling Sering Bocor Halus', 'Top Micro-Leak Categories')}
                </h3>
                {data.micro_leaks.top_categories.length === 0 ? (
                  <p className="text-xs text-[var(--ink-muted)] m-0">
                    {bi('Mantap! Tidak ada akumulasi transaksi kecil bulan ini.', 'Nice! No micro-spend leaks spotted this month.')}
                  </p>
                ) : (
                  <div className="flex flex-col gap-3">
                    {data.micro_leaks.top_categories.map((mc) => {
                      const pct = data.micro_leaks.total_minor > 0
                        ? Math.min(100, Math.round((mc.total_minor / data.micro_leaks.total_minor) * 100))
                        : 0
                      return (
                        <div key={mc.category_name} className="flex flex-col gap-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="inline-flex items-center gap-2 font-semibold text-[var(--ink-primary)]">
                              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: mc.color }} aria-hidden="true" />
                              {localizeCategoryName(mc.category_name, lang)} ({mc.count}x)
                            </span>
                            <span className="font-mono-num font-semibold text-[var(--ink-primary)] money-val">
                              {formatMoney(mc.total_minor, cur, lang)}
                            </span>
                          </div>
                          <div className="bar-track">
                            <div className="bar-fill" style={{ width: `${pct}%`, backgroundColor: mc.color }} />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 4: SUBSCRIPTIONS, QUARTERLY & TRIALS */}
          {tab === 'subs' && (
            <div key="subs" className="kasku-tab-enter flex flex-col gap-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="surface-card p-5">
                  <div className="text-xs text-[var(--ink-muted)]">{bi('Beban Bulanan', 'Monthly Load')}</div>
                  <div className="text-[22px] font-semibold font-mono-num text-[var(--ink-primary)] mt-1 money-val">
                    {formatMoney(data.subscriptions.monthly_recurring_minor, cur, lang)}
                  </div>
                </div>
                <div className="surface-card p-5">
                  <div className="text-xs text-[var(--ink-muted)]">{bi('Beban Kuartal (3 Bulan)', 'Quarterly Load (3 Mo)')}</div>
                  <div className="text-[22px] font-semibold font-mono-num text-[var(--accent-primary)] mt-1 money-val">
                    {formatMoney(data.subscriptions.quarterly_recurring_minor, cur, lang)}
                  </div>
                </div>
                <div className="surface-card p-5">
                  <div className="text-xs text-[var(--ink-muted)]">{bi('Beban Tahunan (12 Bulan)', 'Annual Load (12 Mo)')}</div>
                  <div className="text-[22px] font-semibold font-mono-num text-[var(--neg-text)] mt-1 money-val">
                    {formatMoney(data.subscriptions.annual_recurring_minor, cur, lang)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
                <section className="surface-card p-5 sm:p-6 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <AlertTriangle size={16} className="text-[var(--neg-bar)]" aria-hidden="true" />
                      <h3 className="text-[15px] font-bold text-[var(--ink-primary)] m-0">
                        {bi('Deteksi Kenaikan Harga', 'Price Hike Alerts')}
                      </h3>
                    </div>
                    <button type="button" onClick={() => onNavigate('recurring')} className="text-xs font-semibold text-[var(--accent-primary)] hover:underline bg-transparent border-0 p-0 cursor-pointer">
                      {bi('Kelola', 'Manage')}
                    </button>
                  </div>
                  {data.subscriptions.price_hikes.length === 0 ? (
                    <p className="text-xs text-[var(--ink-muted)] m-0">
                      {bi('Belum ada langganan yang terdeteksi naik harga.', 'No subscription price hikes detected yet.')}
                    </p>
                  ) : (
                    <ul className="list-none p-0 m-0 space-y-2.5">
                      {data.subscriptions.price_hikes.map((h) => (
                        <li key={h.id} className="rounded-[12px] bg-[var(--neg-bg)]/60 border border-[var(--neg-border)] p-3.5 flex items-center justify-between gap-3 text-xs">
                          <div>
                            <div className="font-bold text-[var(--ink-primary)]">{h.name}</div>
                            <div className="text-[var(--ink-secondary)] font-mono-num mt-0.5">
                              {formatCompact(h.previous_amount_minor, h.currency, lang)} → <strong>{formatCompact(h.current_amount_minor, h.currency, lang)}</strong>
                            </div>
                          </div>
                          <span className="px-2.5 py-0.5 rounded-full bg-[var(--neg-bar)] text-[var(--neg-bar-ink)] font-bold font-mono-num">
                            +{h.change_pct.toFixed(1)}%
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="surface-card p-5 sm:p-6 flex flex-col gap-3">
                  <div className="flex items-center gap-2">
                    <CalendarClock size={16} className="text-[var(--accent-primary)]" aria-hidden="true" />
                    <h3 className="text-[15px] font-bold text-[var(--ink-primary)] m-0">
                      {bi('Pengingat Free Trial', 'Free Trial Reminders')}
                    </h3>
                  </div>
                  {data.subscriptions.trials.length === 0 ? (
                    <p className="text-xs text-[var(--ink-muted)] m-0">
                      {bi('Tidak ada free trial aktif. Isi tanggal akhir trial di Tagihan Rutin biar nggak kecolongan auto-debit.', 'No active trials. Add trial end dates in Recurring Bills to avoid surprise charges.')}
                    </p>
                  ) : (
                    <ul className="list-none p-0 m-0 space-y-2.5">
                      {data.subscriptions.trials.map((tr) => {
                        const dLeft = daysUntil(tr.trial_ends_at)
                        return (
                          <li key={tr.id} className="rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-3.5 flex items-center justify-between gap-3 text-xs">
                            <div>
                              <div className="font-bold text-[var(--ink-primary)]">{tr.name}</div>
                              <div className="text-[var(--ink-muted)] mt-0.5">
                                {bi('Habis:', 'Ends:')} {formatDateFull(tr.trial_ends_at, lang)} · {formatCompact(tr.amount_minor, tr.currency, lang)}
                              </div>
                            </div>
                            <span className={`px-2.5 py-0.5 rounded-full font-bold font-mono-num ${
                              dLeft <= 3 ? 'bg-[var(--neg-bg)] text-[var(--neg-text)]' : 'bg-[var(--warn-bg)] text-[var(--warn-text)]'
                            }`}>
                              {dLeft < 0 ? bi('Lewat', 'Expired') : dLeft === 0 ? bi('Hari ini', 'Today') : `H-${dLeft}`}
                            </span>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                  <div className="pt-2 border-t border-[var(--border-hairline)] flex items-center gap-2 text-[11px] text-[var(--ink-muted)]">
                    <Repeat size={13} aria-hidden="true" />
                    <span>{bi('Ubah nominal di Tagihan Rutin untuk otomatis mencatat riwayat kenaikan harga.', 'Update amounts in Recurring Bills to automatically track price hikes.')}</span>
                  </div>
                </section>
              </div>
            </div>
          )}
        </>
      ) : null}
    </div>
  )
}
