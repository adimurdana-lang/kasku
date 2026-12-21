import { ArrowUpRight, ArrowDownRight, AlertTriangle, CheckCircle2, OctagonAlert } from 'lucide-react'
import { usePreferences } from '../lib/preferences'

export function DeltaBadge({ value, invert = false }: { value: number; invert?: boolean }) {
  const isPositive = value > 0
  const isGood = invert ? value <= 0 : value >= 0
  const cls = isGood
    ? 'bg-[var(--pos-bg)] text-[var(--pos-text)]'
    : 'bg-[var(--neg-bg)] text-[var(--neg-text)]'
  return (
    <span className={`inline-flex items-center gap-0.5 text-[12px] font-semibold font-mono-num px-2 py-0.5 rounded-[8px] ${cls}`}>
      {isPositive ? <ArrowUpRight size={13} aria-hidden="true" /> : <ArrowDownRight size={13} aria-hidden="true" />}
      {Math.abs(value).toFixed(1)}%
    </span>
  )
}

export function StatusChip({ status }: { status: 'safe' | 'warn' | 'over' | 'caution' | 'stop' }) {
  const { bi } = usePreferences()
  if (status === 'over' || status === 'stop') {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-[7px] bg-[var(--neg-bg)] text-[var(--neg-text)]">
        <OctagonAlert size={12} aria-hidden="true" />
        {status === 'stop' ? bi('Tahan dulu', 'Hold off') : bi('Lewat batas', 'Over limit')}
      </span>
    )
  }
  if (status === 'warn' || status === 'caution') {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-[7px] bg-[var(--warn-bg)] text-[var(--warn-text)]">
        <AlertTriangle size={12} aria-hidden="true" />
        {bi('Hati-hati', 'Caution')}
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-[7px] bg-[var(--pos-bg)] text-[var(--pos-text)]">
      <CheckCircle2 size={12} aria-hidden="true" />
      {bi('Terkendali', 'On track')}
    </span>
  )
}
