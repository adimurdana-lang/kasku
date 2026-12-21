import { useEffect, useMemo, useState } from 'react'
import { Clock } from 'lucide-react'
import { usePreferences } from '../../lib/preferences'

export interface LiveClockProps {
  variant?: 'header' | 'hero'
  className?: string
}

function resolveTzShort(date: Date, lang: 'id' | 'en'): string {
  try {
    const tzOffsetMin = -date.getTimezoneOffset()
    if (lang === 'id') {
      if (tzOffsetMin === 420) return 'WIB'
      if (tzOffsetMin === 480) return 'WITA'
      if (tzOffsetMin === 540) return 'WIT'
    }
    const parts = new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'id-ID', {
      timeZoneName: 'short',
    }).formatToParts(date)
    return parts.find((p) => p.type === 'timeZoneName')?.value || ''
  } catch {
    return ''
  }
}

export function LiveClock({ variant = 'header', className = '' }: LiveClockProps) {
  const { lang } = usePreferences()
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(new Date())
    }, 1000)
    return () => window.clearInterval(id)
  }, [])

  const pad = (n: number) => String(n).padStart(2, '0')
  const timeText = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
  const tzLabel = useMemo(() => resolveTzShort(now, lang), [now.getTimezoneOffset(), lang])
  const fullDateTitle = useMemo(
    () =>
      new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(now),
    [now.toDateString(), lang],
  )

  if (variant === 'hero') {
    return (
      <div
        data-tour="live-clock"
        title={fullDateTitle}
        className={`inline-flex items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 shadow-[var(--shadow-card)] shrink-0 ${className}`}
      >
        <span className="h-2 w-2 rounded-full bg-[var(--accent-mint-dot)] shrink-0" aria-hidden="true" />
        <Clock className="h-3.5 w-3.5 text-[var(--ink-muted)] shrink-0" aria-hidden="true" />
        <span className="text-[12.5px] font-bold tracking-tight tabular-nums text-[var(--ink-primary)] font-mono-num">
          {timeText}
        </span>
        {tzLabel && (
          <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)]">
            {tzLabel}
          </span>
        )}
      </div>
    )
  }

  return (
    <div
      data-tour="live-clock"
      title={fullDateTitle}
      className={`inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 sm:px-3 py-1.5 text-[11.5px] font-semibold text-[var(--ink-primary)] tabular-nums font-mono-num shrink-0 ${className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-mint-dot)] shrink-0" aria-hidden="true" />
      <span className="leading-none">{timeText}</span>
      {tzLabel && (
        <span className="hidden xl:inline text-[9.5px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)] leading-none">
          {tzLabel}
        </span>
      )}
    </div>
  )
}
