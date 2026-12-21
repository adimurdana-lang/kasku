import { useEffect, useMemo, useState } from 'react'
import { usePreferences } from '../../lib/preferences'

export interface LiveClockProps {
  className?: string
}

export function LiveClock({ className = '' }: LiveClockProps) {
  const { lang, resolvedTz } = usePreferences()
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(new Date())
    }, 1000)
    return () => window.clearInterval(id)
  }, [])

  const { fullTime, compactTime, fullDateTitle } = useMemo(() => {
    const fullFmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: resolvedTz.iana,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    })
    const shortFmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: resolvedTz.iana,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
    const dateFmt = new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'id-ID', {
      timeZone: resolvedTz.iana,
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
    return {
      fullTime: fullFmt.format(now),
      compactTime: shortFmt.format(now),
      fullDateTitle: `${dateFmt.format(now)} (${resolvedTz.code})`,
    }
  }, [now, resolvedTz.iana, resolvedTz.code, lang])

  return (
    <div
      data-tour="live-clock"
      title={fullDateTitle}
      className={`inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 sm:px-3 py-1.5 text-[11px] sm:text-[11.5px] font-semibold text-[var(--ink-primary)] tabular-nums font-mono-num shrink-0 ${className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-mint-dot)] shrink-0" aria-hidden="true" />
      <span className="hidden min-[420px]:inline leading-none">{fullTime}</span>
      <span className="min-[420px]:hidden leading-none">{compactTime}</span>
      <span className="hidden min-[400px]:inline text-[9.5px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-muted)] leading-none">
        {resolvedTz.code}
      </span>
    </div>
  )
}
