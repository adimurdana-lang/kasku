import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, ArrowUpRight, Wallet } from 'lucide-react'
import type { Account, PageRoute } from '../types'
import { formatCompact, formatMoney, localizeAccountName, localizeAccountType } from '../lib/format'
import { usePreferences } from '../lib/preferences'

interface Props {
  accounts: Account[]
  availableMinor: number
  spentMinor: number
  recurringMinor: number
  netWorthMinor: number
  receivablesMinor?: number
  debtMinor?: number
  currency: string
  onNavigate: (r: PageRoute) => void
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  }
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  if (endAngle - startAngle <= 0.5) return ''
  const start = polarToCartesian(cx, cy, r, endAngle)
  const end = polarToCartesian(cx, cy, r, startAngle)
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1'
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`
}

export function NetWorthGaugeCard({
  accounts,
  availableMinor,
  spentMinor,
  recurringMinor,
  netWorthMinor,
  receivablesMinor = 0,
  debtMinor = 0,
  currency,
  onNavigate,
}: Props) {
  const { lang, bi } = usePreferences()
  const [expanded, setExpanded] = useState(true)
  const activeAccounts = useMemo(() => accounts.filter((a) => !a.is_archived), [accounts])

  const posAvail = Math.max(0, availableMinor)
  const posSpent = Math.max(0, spentMinor)
  const posRec = Math.max(0, recurringMinor)
  const total = Math.max(1, posAvail + posSpent + posRec)

  // 240-degree open horseshoe arc (-120° to +120°) with rounded gaps (Shot 4)
  const startBase = -120
  const totalSweep = 240
  const gap = 8
  const rawSegments = [
    { key: 'avail', label: bi('Tersedia', 'Available'), value: posAvail, color: 'var(--chart-azure)' },
    { key: 'spent', label: bi('Terpakai', 'Spent'), value: posSpent, color: 'var(--chart-obsidian)' },
    { key: 'rec', label: bi('Rutin', 'Recurring'), value: posRec, color: 'var(--chart-magenta)' },
  ].filter((s) => s.value > 0)

  const segments = useMemo(() => {
    if (rawSegments.length === 0) return []
    const usableSweep = Math.max(30, totalSweep - gap * Math.max(0, rawSegments.length - 1))
    let cursor = startBase
    return rawSegments.map((seg) => {
      const span = (seg.value / total) * usableSweep
      const a0 = cursor
      const a1 = cursor + span
      cursor = a1 + gap
      return { ...seg, path: describeArc(100, 96, 76, a0, a1) }
    })
  }, [posAvail, posSpent, posRec, total])

  return (
    <section className="surface-card p-6 flex flex-col gap-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[16px] font-bold text-[var(--ink-primary)]">
          {bi('Sisa Bulan Ini & Dompet', 'Available & Wallets')}
        </h2>
        <button
          type="button"
          onClick={() => onNavigate('accounts')}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] bg-transparent border-0 p-0 cursor-pointer"
        >
          <span>{bi('Kelola', 'Manage')}</span>
          <ArrowUpRight size={14} aria-hidden="true" />
        </button>
      </div>

      {/* Shot 4 Open Horseshoe 3-Segment Gauge */}
      <div className="flex flex-col items-center gap-3">
        <div className="relative w-[200px] h-[156px]">
          <svg
            viewBox="0 0 200 160"
            className="w-full h-full overflow-visible"
            role="img"
            aria-label={bi(
              `Distribusi dana: tersedia ${formatCompact(posAvail, currency, lang)}, terpakai ${formatCompact(posSpent, currency, lang)}, rutin ${formatCompact(posRec, currency, lang)}`,
              `Fund allocation: available ${formatCompact(posAvail, currency, lang)}, spent ${formatCompact(posSpent, currency, lang)}, recurring ${formatCompact(posRec, currency, lang)}`,
            )}
          >
            <path
              d={describeArc(100, 96, 76, startBase, startBase + totalSweep)}
              fill="none"
              stroke="var(--bar-track-bg)"
              strokeWidth="12"
              strokeLinecap="round"
            />
            {segments.map((seg) => (
              <path
                key={seg.key}
                d={seg.path}
                fill="none"
                stroke={seg.color}
                strokeWidth="12"
                strokeLinecap="round"
              />
            ))}
          </svg>
          <div className="absolute inset-x-0 top-[56px] flex flex-col items-center text-center pointer-events-none">
            <span className={`text-[24px] font-semibold font-mono-num leading-tight money-val ${availableMinor < 0 ? 'text-[var(--neg-text)]' : 'text-[var(--ink-primary)]'}`}>
              {formatCompact(availableMinor, currency, lang)}
            </span>
            <span className="text-[11.5px] font-medium text-[var(--ink-muted)] mt-1">
              {availableMinor < 0 ? bi('Defisit bulan ini', 'Deficit this month') : bi('Tersedia bulan ini', 'Available this month')}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-4 text-[12px] text-[var(--ink-secondary)]">
          {[
            { label: bi('Tersedia', 'Available'), color: 'var(--chart-azure)' },
            { label: bi('Terpakai', 'Spent'), color: 'var(--chart-obsidian)' },
            { label: bi('Rutin', 'Recurring'), color: 'var(--chart-magenta)' },
          ].map((item) => (
            <span key={item.label} className="inline-flex items-center gap-1.5 font-medium">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: item.color }}
                aria-hidden="true"
              />
              {item.label}
            </span>
          ))}
        </div>
      </div>

      {/* Shot 4 Collapsible Net Worth Wallet Accordion */}
      <div className="pt-4 border-t border-[var(--border-hairline)]">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="w-full flex items-center justify-between gap-3 py-1 bg-transparent border-0 cursor-pointer text-left"
        >
          <span className="inline-flex items-center gap-2 text-[13.5px] font-semibold text-[var(--ink-primary)]">
            {expanded ? (
              <ChevronDown size={15} className="text-[var(--ink-muted)]" aria-hidden="true" />
            ) : (
              <ChevronRight size={15} className="text-[var(--ink-muted)]" aria-hidden="true" />
            )}
            <Wallet size={15} className="text-[var(--ink-secondary)]" aria-hidden="true" />
            <span>{bi('Kekayaan Bersih', 'Net Worth')}</span>
          </span>
          <span className={`text-[14px] font-semibold font-mono-num money-val ${netWorthMinor < 0 ? 'text-[var(--neg-text)]' : 'text-[var(--ink-primary)]'}`}>
            {formatMoney(netWorthMinor, currency, lang)}
          </span>
        </button>

        <div className="tree-collapse" data-open={expanded}>
          <div className="tree-collapse-inner">
            <ul className="list-none p-0 mt-2.5 flex flex-col gap-1.5 pl-6">
              {activeAccounts.length === 0 ? (
                <li className="text-xs text-[var(--ink-muted)] py-1">
                  {bi('Belum ada dompet aktif.', 'No active wallets yet.')}
                </li>
              ) : (
                activeAccounts.map((a) => (
                  <li
                    key={a.id}
                    className="flex items-center justify-between gap-2 py-1.5 text-[13px]"
                  >
                    <span className="min-w-0 flex items-center gap-2">
                      <span className="text-[var(--ink-primary)] font-medium truncate">
                        {localizeAccountName(a.name, lang)}
                      </span>
                      <span className="text-[11px] text-[var(--ink-muted)] shrink-0">
                        {localizeAccountType(a.type, lang)}
                      </span>
                    </span>
                    <span className={`font-mono-num font-medium whitespace-nowrap money-val ${a.balance_minor < 0 ? 'text-[var(--neg-text)] font-semibold' : 'text-[var(--ink-secondary)]'}`}>
                      {formatMoney(a.balance_minor, a.currency, lang)}
                    </span>
                  </li>
                ))
              )}
              {receivablesMinor > 0 && (
                <li className="flex items-center justify-between gap-2 py-1.5 text-[13px] border-t border-[var(--border-hairline)] mt-1 pt-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('debts')}
                    className="bg-transparent border-0 p-0 cursor-pointer text-[var(--pos-text)] font-medium hover:underline text-left"
                  >
                    + {bi('Piutang Teman', 'Receivables')}
                  </button>
                  <span className="font-mono-num font-semibold whitespace-nowrap text-[var(--pos-text)] money-val">
                    +{formatMoney(receivablesMinor, currency, lang)}
                  </span>
                </li>
              )}
              {debtMinor > 0 && (
                <li className={`flex items-center justify-between gap-2 py-1.5 text-[13px] ${receivablesMinor > 0 ? '' : 'border-t border-[var(--border-hairline)] mt-1 pt-2'}`}>
                  <button
                    type="button"
                    onClick={() => onNavigate('debts')}
                    className="bg-transparent border-0 p-0 cursor-pointer text-[var(--neg-text)] font-medium hover:underline text-left"
                  >
                    - {bi('Utang & PayLater', 'Debts & PayLater')}
                  </button>
                  <span className="font-mono-num font-semibold whitespace-nowrap text-[var(--neg-text)] money-val">
                    -{formatMoney(debtMinor, currency, lang)}
                  </span>
                </li>
              )}
            </ul>
          </div>
        </div>
      </div>
    </section>
  )
}
