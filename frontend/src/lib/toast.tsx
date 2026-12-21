import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { CheckCircle2, Info, AlertTriangle, XCircle, X } from 'lucide-react'

type ToastTone = 'success' | 'info' | 'warn' | 'error'

interface ToastItem {
  id: number
  tone: ToastTone
  message: string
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

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const push = useCallback(
    (tone: ToastTone, message: string) => {
      const id = seqRef.current++
      setItems((prev) => [...prev.slice(-2), { id, tone, message }])
      window.setTimeout(() => {
        setItems((prev) => prev.filter((t) => t.id !== id))
      }, 3800)
    },
    [],
  )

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
        aria-live="polite"
        aria-atomic="false"
        className="fixed z-50 pointer-events-none bottom-[84px] md:bottom-[76px] md:top-auto inset-x-4 md:inset-x-auto md:right-6 flex flex-col gap-2 md:w-[340px]"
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
          const iconColor =
            item.tone === 'success'
              ? 'text-[var(--pos-bar)]'
              : item.tone === 'error'
              ? 'text-[var(--neg-bar)]'
              : item.tone === 'warn'
              ? 'text-[var(--warn-bar)]'
              : 'text-[var(--accent-primary)]'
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
              className={`kasku-toast-enter pointer-events-auto flex items-start gap-2.5 px-4 py-3 rounded-[14px] bg-[var(--bg-surface)] border ${borderColor} shadow-[var(--shadow-float)] text-[13px] font-medium text-[var(--ink-primary)]`}
            >
              <Icon size={17} className={`${iconColor} shrink-0 mt-0.5`} aria-hidden="true" />
              <span className="flex-1 leading-snug">{item.message}</span>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Tutup notifikasi"
                className="w-6 h-6 -mr-1 -mt-0.5 rounded-full flex items-center justify-center bg-transparent border-0 text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] cursor-pointer shrink-0"
              >
                <X size={14} aria-hidden="true" />
              </button>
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
