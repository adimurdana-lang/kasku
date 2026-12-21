import { useMemo, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Repeat, CreditCard, Users } from 'lucide-react'
import type { DebtItem, ReceivableItem, RecurringRule } from '../types'
import { formatCompact, formatDateShort, todayIso } from '../lib/format'
import { usePreferences } from '../lib/preferences'

interface Props {
  recurringRules: RecurringRule[]
  debts: DebtItem[]
  receivables: ReceivableItem[]
  baseCurrency: string
}

interface DueEvent {
  id: string
  date: string
  day: number
  title: string
  subtitle: string
  amountMinor: number
  currency: string
  kind: 'recurring' | 'debt' | 'receivable'
  daysAway: number
}

function diffDays(targetIso: string, baseIso: string): number {
  const a = new Date(`${baseIso}T00:00:00`).getTime()
  const b = new Date(`${targetIso}T00:00:00`).getTime()
  if (Number.isNaN(a) || Number.isNaN(b)) return 999
  return Math.round((b - a) / 86_400_000)
}

export function DueCalendarPanel({
  recurringRules,
  debts,
  receivables,
  baseCurrency,
}: Props) {
  const { lang, bi } = usePreferences()
  const today = todayIso()
  const [cursor, setCursor] = useState(() => {
    const d = new Date()
    return { year: d.getFullYear(), month: d.getMonth() }
  })
  const [selectedDate, setSelectedDate] = useState<string | null>(null)

  const events = useMemo<DueEvent[]>(() => {
    const out: DueEvent[] = []
    recurringRules.forEach((r) => {
      if (!r.is_active || !r.next_due_date) return
      out.push({
        id: `rec-${r.id}`,
        date: r.next_due_date,
        day: Number(r.next_due_date.slice(8, 10)),
        title: r.name,
        subtitle: bi('Tagihan rutin', 'Recurring bill'),
        amountMinor: r.amount_minor,
        currency: r.currency,
        kind: 'recurring',
        daysAway: diffDays(r.next_due_date, today),
      })
    })
    debts.forEach((d) => {
      if (d.status !== 'active' || !d.due_date) return
      out.push({
        id: `debt-${d.id}`,
        date: d.due_date,
        day: Number(d.due_date.slice(8, 10)),
        title: `${d.name} (${d.lender})`,
        subtitle: d.kind === 'paylater' ? 'PayLater (SLIK)' : bi('Cicilan utang', 'Debt due'),
        amountMinor: d.monthly_installment_minor > 0 ? Math.min(d.remaining_minor, d.monthly_installment_minor) : d.remaining_minor,
        currency: d.currency,
        kind: 'debt',
        daysAway: diffDays(d.due_date, today),
      })
    })
    receivables.forEach((rv) => {
      if (rv.status === 'settled' || !rv.due_date) return
      out.push({
        id: `recv-${rv.id}`,
        date: rv.due_date,
        day: Number(rv.due_date.slice(8, 10)),
        title: `${rv.person_name} (${rv.title})`,
        subtitle: bi('Tagih piutang', 'Receivable due'),
        amountMinor: rv.remaining_minor,
        currency: rv.currency,
        kind: 'receivable',
        daysAway: diffDays(rv.due_date, today),
      })
    })
    return out.sort((a, b) => a.date.localeCompare(b.date))
  }, [recurringRules, debts, receivables, today, bi])

  const monthKey = `${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}`
  const monthLabel = new Date(cursor.year, cursor.month, 1).toLocaleDateString(
    lang === 'en' ? 'en-US' : 'id-ID',
    { month: 'long', year: 'numeric' },
  )

  const firstWeekday = (new Date(cursor.year, cursor.month, 1).getDay() + 6) % 7 // Monday=0
  const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate()
  const cells = Array.from({ length: firstWeekday + daysInMonth }, (_, idx) => {
    if (idx < firstWeekday) return null
    const day = idx - firstWeekday + 1
    const iso = `${monthKey}-${String(day).padStart(2, '0')}`
    return { day, iso, items: events.filter((e) => e.date === iso) }
  })

  const agenda = useMemo(() => {
    if (selectedDate) return events.filter((e) => e.date === selectedDate)
    return events.filter((e) => e.daysAway <= 14)
  }, [events, selectedDate])

  const shiftMonth = (delta: number) => {
    setSelectedDate(null)
    setCursor((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1)
      return { year: next.getFullYear(), month: next.getMonth() }
    })
  }

  const getBadge = (daysAway: number, kind: DueEvent['kind']) => {
    if (daysAway < 0) {
      return {
        label: bi(`Terlewat ${Math.abs(daysAway)}h`, `${Math.abs(daysAway)}d late`),
        cls: 'bg-[var(--neg-bg)] text-[var(--neg-text)]',
      }
    }
    if (daysAway === 0) {
      return {
        label: bi('Hari ini', 'Today'),
        cls: 'bg-[var(--neg-bg)] text-[var(--neg-text)]',
      }
    }
    if (daysAway <= 3) {
      return {
        label: kind === 'debt' ? `H-${daysAway} SLIK` : `H-${daysAway}`,
        cls: 'bg-[var(--warn-bg)] text-[var(--warn-text)]',
      }
    }
    if (daysAway <= 7) {
      return {
        label: `H-${daysAway}`,
        cls: 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]',
      }
    }
    return {
      label: `H-${daysAway}`,
      cls: 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)]',
    }
  }

  const dotColor = (kind: DueEvent['kind']) =>
    kind === 'debt' ? 'bg-[var(--neg-bar)]' : kind === 'recurring' ? 'bg-[var(--accent-cobalt)]' : 'bg-[var(--pos-bar)]'

  const weekdays = lang === 'en' ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Monthly Calendar Grid */}
      <section className="lg:col-span-7 surface-card p-5 sm:p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarDays size={18} className="text-[var(--accent-primary)]" aria-hidden="true" />
            <h2 className="text-[15.5px] font-bold text-[var(--ink-primary)] m-0 capitalize">
              {monthLabel}
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label={bi('Bulan sebelumnya', 'Previous month')}
              className="icon-square-btn w-8 h-8"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={() => {
                const d = new Date()
                setCursor({ year: d.getFullYear(), month: d.getMonth() })
                setSelectedDate(null)
              }}
              className="btn btn-secondary min-h-[32px] text-xs px-2.5"
            >
              {bi('Bulan Ini', 'Today')}
            </button>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label={bi('Bulan berikutnya', 'Next month')}
              className="icon-square-btn w-8 h-8"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-3 text-[11.5px] text-[var(--ink-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent-cobalt)]" aria-hidden="true" />
            {bi('Tagihan Rutin', 'Recurring')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--neg-bar)]" aria-hidden="true" />
            {bi('Utang / PayLater', 'Debts / PayLater')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--pos-bar)]" aria-hidden="true" />
            {bi('Piutang Masuk', 'Receivables')}
          </span>
        </div>

        {/* Grid */}
        <div className="grid grid-cols-7 gap-1.5 text-center">
          {weekdays.map((wd) => (
            <div key={wd} className="text-[11px] font-semibold text-[var(--ink-muted)] py-1">
              {wd}
            </div>
          ))}
          {cells.map((cell, idx) => {
            if (!cell) return <div key={`empty-${idx}`} />
            const isToday = cell.iso === today
            const isSel = cell.iso === selectedDate
            const hasEvents = cell.items.length > 0
            return (
              <button
                key={cell.iso}
                type="button"
                onClick={() => setSelectedDate((prev) => (prev === cell.iso ? null : cell.iso))}
                className={`min-h-[48px] sm:min-h-[56px] rounded-[10px] p-1.5 flex flex-col items-center justify-between border cursor-pointer transition-colors ${
                  isSel
                    ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)]'
                    : isToday
                    ? 'bg-[var(--bg-subtle)] border-[var(--ink-primary)]'
                    : hasEvents
                    ? 'bg-[var(--bg-canvas)] border-[var(--border-strong)] hover:border-[var(--accent-primary)]'
                    : 'bg-transparent border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]/50'
                }`}
              >
                <span className={`text-[12px] font-mono-num ${isToday ? 'font-bold text-[var(--ink-primary)]' : 'font-medium text-[var(--ink-secondary)]'}`}>
                  {cell.day}
                </span>
                {hasEvents && (
                  <div className="flex items-center justify-center gap-1 flex-wrap">
                    {cell.items.slice(0, 3).map((ev) => (
                      <span key={ev.id} className={`w-1.5 h-1.5 rounded-full ${dotColor(ev.kind)}`} aria-hidden="true" />
                    ))}
                  </div>
                )}
              </button>
            )
          })}
        </div>
      </section>

      {/* Right: 14-day Agenda or selected date detail */}
      <section className="lg:col-span-5 surface-card p-5 sm:p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[15.5px] font-bold text-[var(--ink-primary)] m-0">
              {selectedDate
                ? bi(`Agenda ${formatDateShort(selectedDate, lang)}`, `Events on ${formatDateShort(selectedDate, lang)}`)
                : bi('Agenda 14 Hari ke Depan', 'Next 14 Days')}
            </h2>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5 m-0">
              {bi('Lindungi skor SLIK dengan bayar tagihan sebelum H-3.', 'Protect your credit record by paying before H-3.')}
            </p>
          </div>
          {selectedDate && (
            <button
              type="button"
              onClick={() => setSelectedDate(null)}
              className="text-xs font-semibold text-[var(--accent-primary)] hover:underline bg-transparent border-0 p-0 cursor-pointer shrink-0"
            >
              {bi('Reset', 'Clear')}
            </button>
          )}
        </div>

        {agenda.length === 0 ? (
          <div className="rounded-[12px] border border-dashed border-[var(--border-strong)] p-7 text-center text-xs text-[var(--ink-muted)]">
            {selectedDate
              ? bi('Tidak ada jatuh tempo di tanggal ini.', 'Nothing due on this date.')
              : bi('Santai, tidak ada jatuh tempo dalam 14 hari ke depan.', 'All clear, nothing due in the next 14 days.')}
          </div>
        ) : (
          <ul className="list-none p-0 m-0 flex flex-col gap-2.5">
            {agenda.map((ev) => {
              const badge = getBadge(ev.daysAway, ev.kind)
              const Icon = ev.kind === 'debt' ? CreditCard : ev.kind === 'recurring' ? Repeat : Users
              const iconTone =
                ev.kind === 'debt'
                  ? 'bg-[var(--neg-bg)] text-[var(--neg-bar)]'
                  : ev.kind === 'recurring'
                  ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                  : 'bg-[var(--pos-bg)] text-[var(--pos-bar)]'
              return (
                <li
                  key={ev.id}
                  className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${iconTone}`}>
                      <Icon size={14} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                        {ev.title}
                      </div>
                      <div className="text-[11px] text-[var(--ink-muted)] flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span>{formatDateShort(ev.date, lang)}</span>
                        <span>·</span>
                        <span>{ev.subtitle}</span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 flex flex-col items-end gap-1">
                    <span className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full ${badge.cls}`}>
                      {badge.label}
                    </span>
                    <span className={`text-[12.5px] font-semibold font-mono-num money-val ${ev.kind === 'receivable' ? 'text-[var(--pos-text)]' : 'text-[var(--ink-primary)]'}`}>
                      {ev.kind === 'receivable' ? '+' : '-'}
                      {formatCompact(ev.amountMinor, ev.currency || baseCurrency, lang)}
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
