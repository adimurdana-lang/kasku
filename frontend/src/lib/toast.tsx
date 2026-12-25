import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CheckCircle2, Info, AlertTriangle, XCircle, X } from 'lucide-react'

type ToastTone = 'success' | 'info' | 'warn' | 'error'

interface ToastItem {
  id: number
  tone: ToastTone
  message: string
  durationMs: number
  exiting?: boolean
}

interface ToastContextValue {
  success: (message: string) => void
  info: (message: string) => void
  warn: (message: string) => void
  error: (message: string) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const seqRef = useRef(1)
  const timersRef = useRef<Map<number, number>>(new Map())
  const containerRef = useRef<HTMLDivElement>(null)

  const clearTimer = useCallback((id: number) => {
    const t = timersRef.current.get(id)
    if (t !== undefined) {
      window.clearTimeout(t)
      timersRef.current.delete(id)
    }
  }, [])

  const dismiss = useCallback(
    (id: number) => {
      clearTimer(id)
      setItems((prev) => {
        const target = prev.find((t) => t.id === id)
        if (!target || target.exiting) return prev
        return prev.map((t) => (t.id === id ? { ...t, exiting: true } : t))
      })
      const removeTimer = window.setTimeout(() => {
        timersRef.current.delete(id)
        setItems((prev) => prev.filter((t) => t.id !== id))
      }, 220)
      timersRef.current.set(id, removeTimer)
    },
    [clearTimer],
  )

  const scheduleAutoDismiss = useCallback(
    (id: number, ms: number) => {
      clearTimer(id)
      const t = window.setTimeout(() => {
        dismiss(id)
      }, ms)
      timersRef.current.set(id, t)
    },
    [clearTimer, dismiss],
  )

  const push = useCallback(
    (tone: ToastTone, message: string) => {
      const duration = tone === 'info' ? 2600 : 3600
      const isMobile = typeof window !== 'undefined' && window.innerWidth < 768
      const maxActive = isMobile ? 2 : 3
      let toDismissOldest: number[] = []
      let newId: number | null = null
      let reusedId: number | null = null

      setItems((prev) => {
        const existing = prev.find((t) => !t.exiting && t.message === message)
        if (existing) {
          reusedId = existing.id
          return prev
        }
        const id = seqRef.current++
        newId = id
        const next = [...prev, { id, tone, message, durationMs: duration }]
        const active = next.filter((t) => !t.exiting)
        if (active.length > maxActive) {
          toDismissOldest = active.slice(0, active.length - maxActive).map((t) => t.id)
        }
        return next
      })

      if (reusedId !== null) {
        scheduleAutoDismiss(reusedId, duration)
      } else if (newId !== null) {
        scheduleAutoDismiss(newId, duration)
      }
      if (toDismissOldest.length > 0) {
        window.requestAnimationFrame(() => {
          for (const oldId of toDismissOldest) dismiss(oldId)
        })
      }
    },
    [dismiss, scheduleAutoDismiss],
  )

  useLayoutEffect(() => {
    if (typeof window === 'undefined' || window.innerWidth >= 768) return
    const el = containerRef.current
    if (!el) return
    const active = items.filter((t) => !t.exiting)
    if (active.length <= 1) return
    const maxPx = Math.round(window.innerHeight * 0.18)
    if (el.getBoundingClientRect().height > maxPx) {
      dismiss(active[0].id)
    }
  }, [items, dismiss])

  const value = useMemo<ToastContextValue>(
    () => ({
      success: (m) => push('success', m),
      info: (m) => push('info', m),
      warn: (m) => push('warn', m),
      error: (m) => push('error', m),
    }),
    [push],
  )

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        ref={containerRef}
        aria-live="polite"
        aria-atomic="false"
        className="fixed z-50 pointer-events-none bottom-[92px] md:bottom-[76px] md:top-auto inset-x-4 md:inset-x-auto md:right-6 flex flex-col gap-2 md:w-[344px]"
      >
        {items.map((item) => {
          const Icon =
            item.tone === 'success'
              ? CheckCircle2
              : item.tone === 'error'
              ? XCircle
              : item.tone === 'warn'
              ? AlertTriangle
              : Info
          const badgeCls =
            item.tone === 'success'
              ? 'bg-[var(--pos-bg)] text-[var(--pos-bar)]'
              : item.tone === 'error'
              ? 'bg-[var(--neg-bg)] text-[var(--neg-bar)]'
              : item.tone === 'warn'
              ? 'bg-[var(--warn-bg)] text-[var(--warn-bar)]'
              : 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
          const progressColor =
            item.tone === 'success'
              ? 'var(--pos-bar)'
              : item.tone === 'error'
              ? 'var(--neg-bar)'
              : item.tone === 'warn'
              ? 'var(--warn-bar)'
              : 'var(--accent-primary)'
          const borderColor =
            item.tone === 'success'
              ? 'border-[var(--pos-border)]'
              : item.tone === 'error'
              ? 'border-[var(--neg-border)]'
              : item.tone === 'warn'
              ? 'border-[var(--warn-border)]'
              : 'border-[var(--accent-primary-border)]'
          return (
            <div
              key={item.id}
              role={item.tone === 'error' ? 'alert' : 'status'}
              onMouseEnter={() => clearTimer(item.id)}
              onMouseLeave={() => {
                if (!item.exiting) scheduleAutoDismiss(item.id, 1800)
              }}
              className={`${
                item.exiting ? 'kasku-toast-exit' : 'kasku-toast-enter'
              } group relative overflow-hidden kasku-glass-overlay pointer-events-auto flex items-start gap-2.5 px-3.5 pt-3 pb-3.5 rounded-[16px] ${borderColor} text-[13px] font-medium text-[var(--ink-primary)]`}
            >
              <span
                className={`w-7 h-7 rounded-full inline-flex items-center justify-center shrink-0 mt-0.5 ${badgeCls}`}
                aria-hidden="true"
              >
                <Icon size={15} />
              </span>
              <span className="flex-1 leading-snug pt-0.5">{item.message}</span>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Tutup notifikasi"
                className="w-6 h-6 -mr-0.5 mt-0.5 rounded-full flex items-center justify-center bg-transparent border-0 text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] cursor-pointer shrink-0 transition-colors"
              >
                <X size={14} aria-hidden="true" />
              </button>
              <span
                aria-hidden="true"
                className="kasku-toast-progress group-hover:[animation-play-state:paused] pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] opacity-75"
                style={{
                  backgroundColor: progressColor,
                  animationDuration: `${item.durationMs}ms`,
                }}
              />
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}
