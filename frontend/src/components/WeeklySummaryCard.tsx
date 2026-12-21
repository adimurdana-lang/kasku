import { useMemo, useState } from 'react'
import { MoreHorizontal, CheckCircle2 } from 'lucide-react'
import { formatCompact, formatDateShort, todayIso as getLocalTodayIso } from '../lib/format'
import { usePreferences } from '../lib/preferences'

interface DailyPoint {
  day: number
  date: string
  income_minor: number
  expense_minor: number
}

interface Props {
  series: DailyPoint[]
  currency: string
  checkinStreak: number
  onOpenCheckin: () => void
}

const DAY_LABELS_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
const DAY_LABELS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function WeeklySummaryCard({
  series,
  currency,
  checkinStreak,
  onOpenCheckin,
}: Props) {
  const { lang, bi } = usePreferences()
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null)
  const dayLabels = lang === 'en' ? DAY_LABELS_EN : DAY_LABELS_ID

  const last7 = useMemo(() => {
    const todayIso = getLocalTodayIso()
    const endIdxByDate = series.findIndex((d) => d.date === todayIso)
    let endIdx = endIdxByDate >= 6 ? endIdxByDate : series.length - 1
    if (endIdx < 6) endIdx = Math.max(0, series.length - 1)
    const startIdx = Math.max(0, endIdx - 6)
    const slice = series.slice(startIdx, endIdx + 1)

    return slice.map((d) => {
      const dt = new Date(`${d.date}T00:00:00`)
      const label = Number.isNaN(dt.getTime()) ? String(d.day) : dayLabels[dt.getDay()]
      return { ...d, label }
    })
  }, [series, dayLabels])

  const maxVal = useMemo(
    () => Math.max(1, ...last7.map((d) => Math.max(d.expense_minor, d.income_minor))),
    [last7],
  )

  const active = selectedIdx !== null ? last7[selectedIdx] : null

  return (
    <div className="hero-midnight rounded-[12px] p-5 flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[15.5px] font-bold text-white m-0">
          {bi('Ringkasan Mingguan', 'Weekly Summary')}
        </h2>
        <button
          type="button"
          onClick={onOpenCheckin}
          aria-label={bi('Buka Check-in 2 Menit', 'Open 2-Minute Check-in')}
          title={bi('Buka Check-in 2 Menit', 'Open 2-Minute Check-in')}
          className="w-7 h-7 rounded-[6px] flex items-center justify-center bg-transparent border-0 text-[#8FA2C2] hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <MoreHorizontal size={17} aria-hidden="true" />
        </button>
      </div>

      {/* 7 vertical rounded pill tracks */}
      <div className="grid grid-cols-7 gap-2.5 items-end pt-1" onMouseLeave={() => setSelectedIdx(null)}>
        {last7.map((d, idx) => {
          const val = d.expense_minor > 0 ? d.expense_minor : d.income_minor
          const pct = val > 0 ? Math.max(18, Math.min(100, Math.round((val / maxVal) * 100))) : 10
          const isSelected = selectedIdx === idx
          return (
            <button
              key={d.date}
              type="button"
              onMouseEnter={() => setSelectedIdx(idx)}
              onFocus={() => setSelectedIdx(idx)}
              onClick={() => setSelectedIdx(idx)}
              title={`${formatDateShort(d.date, lang)} | ${bi('Keluar', 'Out')}: ${formatCompact(d.expense_minor, currency, lang)} | ${bi('Masuk', 'In')}: ${formatCompact(d.income_minor, currency, lang)}`}
              aria-label={`${d.label} ${formatDateShort(d.date, lang)}: ${bi('keluar', 'out')} ${formatCompact(d.expense_minor, currency, lang)}`}
              className="flex flex-col items-center gap-2 bg-transparent border-0 p-0 cursor-pointer group focus:outline-none"
            >
              <div
                className={`w-full max-w-[20px] h-[108px] rounded-[6px] bg-[var(--bg-navy-track)] flex items-end overflow-hidden transition-transform ${
                  isSelected ? 'scale-[1.06] ring-2 ring-[var(--accent-primary)]/70' : ''
                }`}
              >
                <div
                  className="w-full h-full rounded-[6px] origin-bottom transition-transform duration-200 ease-out"
                  style={{
                    transform: `scaleY(${pct / 100})`,
                    backgroundColor: val > 0 ? 'var(--accent-warm-bar)' : '#3F4452',
                  }}
                />
              </div>
              <span
                className={`text-[10.5px] font-medium ${
                  isSelected ? 'text-white' : 'text-[#A8B3C5]'
                }`}
              >
                {d.label}
              </span>
            </button>
          )
        })}
      </div>

      {/* Bottom status / Check-in 2 Menit trigger */}
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px]">
        {active ? (
          <span className="text-[#CBD5E1] font-mono-num truncate money-val">
            {formatDateShort(active.date, lang)}: {formatCompact(active.expense_minor, currency, lang)} {bi('keluar', 'spent')}
          </span>
        ) : checkinStreak > 0 ? (
          <span className="inline-flex items-center gap-1 text-[#34D399] font-semibold">
            <CheckCircle2 size={12} aria-hidden="true" />
            {bi(`Streak ${checkinStreak} minggu`, `${checkinStreak}-week streak`)}
          </span>
        ) : (
          <span className="text-[#9EB0C9]">{bi('7 hari terakhir', 'Last 7 days')}</span>
        )}
        <button
          type="button"
          onClick={onOpenCheckin}
          className="text-[#7CC4FF] hover:text-white font-semibold bg-transparent border-0 p-0 cursor-pointer whitespace-nowrap"
        >
          Check-in →
        </button>
      </div>
    </div>
  )
}
