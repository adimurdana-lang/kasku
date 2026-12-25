import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { hasOpenBlockingOverlay, isTypingTarget } from '../../lib/shortcuts'

export interface GlidingTabItem<T extends string> {
  id: T
  label: ReactNode
  shortLabel?: ReactNode
  icon?: ReactNode
  badge?: ReactNode
}

export interface GlidingTabsProps<T extends string> {
  items: GlidingTabItem<T>[]
  value: T
  onChange: (id: T, event?: ReactMouseEvent<HTMLButtonElement>) => void
  ariaLabel: string
  variant?: 'finstack' | 'seg' | 'compact'
  className?: string
  buttonClassName?: string
  roleMode?: 'tablist' | 'group'
  dataTour?: string
  fullWidthMobile?: boolean
  enableArrowShortcut?: boolean
}

export function GlidingTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  variant = 'finstack',
  className = '',
  buttonClassName = '',
  roleMode = 'tablist',
  dataTour,
  fullWidthMobile = false,
  enableArrowShortcut = false,
}: GlidingTabsProps<T>) {
  const stripRef = useRef<HTMLDivElement>(null)
  const pillRef = useRef<HTMLSpanElement>(null)
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const rafRef = useRef(0)
  const timerRef = useRef<number | null>(null)
  const hasMountedRef = useRef(false)
  const lastSizeRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 })
  const itemIdsKey = items.map((i) => i.id).join('|')

  const syncPill = useCallback(
    (instant = false) => {
      const strip = stripRef.current
      const pill = pillRef.current
      const activeBtn = btnRefs.current[value]
      if (!strip || !pill || !activeBtn) return
      const sRect = strip.getBoundingClientRect()
      const bRect = activeBtn.getBoundingClientRect()
      const width = bRect.width
      const left = bRect.left - sRect.left + strip.scrollLeft
      if (width <= 0) {
        pill.style.opacity = '0'
        return
      }
      if (instant) {
        pill.dataset.syncing = 'true'
        pill.style.transition = 'none'
      }
      pill.style.transform = `translate3d(${left.toFixed(2)}px, 0, 0)`
      pill.style.width = `${width.toFixed(2)}px`
      pill.style.opacity = '1'
      if (instant) {
        void pill.offsetWidth
        if (rafRef.current) window.cancelAnimationFrame(rafRef.current)
        rafRef.current = window.requestAnimationFrame(() => {
          rafRef.current = window.requestAnimationFrame(() => {
            if (pillRef.current) {
              pillRef.current.style.transition = ''
              delete pillRef.current.dataset.syncing
            }
          })
        })
      }
    },
    [value],
  )

  const syncPillRef = useRef(syncPill)
  syncPillRef.current = syncPill

  useLayoutEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true
      syncPill(true)
    } else {
      syncPill(false)
    }
  }, [syncPill, itemIdsKey])

  useEffect(() => {
    const strip = stripRef.current
    if (!strip) return
    const initRect = strip.getBoundingClientRect()
    lastSizeRef.current = { w: initRect.width, h: initRect.height }

    const snap = () => {
      syncPillRef.current(true)
      window.requestAnimationFrame(() => syncPillRef.current(true))
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(() => syncPillRef.current(true), 90)
    }
    const onResizeObserver = () => {
      const rect = strip.getBoundingClientRect()
      if (
        Math.abs(rect.width - lastSizeRef.current.w) > 0.5 ||
        Math.abs(rect.height - lastSizeRef.current.h) > 0.5
      ) {
        lastSizeRef.current = { w: rect.width, h: rect.height }
        snap()
      }
    }
    window.addEventListener('resize', snap)
    const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 639px)') : null
    mq?.addEventListener?.('change', snap)
    let ro: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(onResizeObserver)
      ro.observe(strip)
    }
    let cancelled = false
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) syncPillRef.current(true)
      })
    }
    return () => {
      cancelled = true
      window.removeEventListener('resize', snap)
      mq?.removeEventListener?.('change', snap)
      if (ro) ro.disconnect()
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current)
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    }
  }, [itemIdsKey])

  useEffect(() => {
    if (!enableArrowShortcut || items.length <= 1) return
    const onGlobalKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
      if (isTypingTarget(e.target) || hasOpenBlockingOverlay()) return
      const targetEl = e.target instanceof HTMLElement ? e.target : null
      if (stripRef.current?.contains(targetEl)) return
      if (
        targetEl?.matches('input[type="range"]') ||
        targetEl?.closest('[role="slider"], [role="listbox"], [role="menu"]')
      ) {
        return
      }
      const idx = items.findIndex((i) => i.id === value)
      if (idx < 0) return
      e.preventDefault()
      const next =
        e.key === 'ArrowRight'
          ? items[(idx + 1) % items.length]
          : items[(idx - 1 + items.length) % items.length]
      onChange(next.id)
    }
    window.addEventListener('keydown', onGlobalKey)
    return () => window.removeEventListener('keydown', onGlobalKey)
  }, [enableArrowShortcut, items, value, onChange])

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (items.length <= 1) return
    const idx = items.findIndex((i) => i.id === value)
    if (idx < 0) return
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      const next = items[(idx + 1) % items.length]
      onChange(next.id)
      btnRefs.current[next.id]?.focus()
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      const prev = items[(idx - 1 + items.length) % items.length]
      onChange(prev.id)
      btnRefs.current[prev.id]?.focus()
    }
  }

  const isFinstack = variant === 'finstack'
  const isCompact = variant === 'compact'

  const stripClasses = isFinstack
    ? `finstack-tab-strip finstack-tab-strip-gliding ${fullWidthMobile ? 'max-sm:!w-full' : ''} ${className}`
    : `seg-group finstack-tab-strip-gliding !inline-flex !items-center !rounded-full !relative !overflow-x-auto !max-w-full ${
        fullWidthMobile ? 'max-sm:!w-full' : ''
      } ${isCompact ? '!p-[3px] !gap-0.5' : '!p-[3px] !gap-0.5'} ${className}`

  const pillClasses = isFinstack
    ? 'finstack-tab-glide-pill'
    : 'finstack-tab-glide-pill !top-[3px] !bottom-[3px] !bg-[var(--seg-active-bg)] !shadow-[0_2px_6px_rgba(17,18,22,0.16)]'

  return (
    <div
      ref={stripRef}
      data-tour={dataTour}
      role={roleMode}
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      className={stripClasses}
    >
      <span ref={pillRef} aria-hidden="true" className={pillClasses} style={{ opacity: 0 }} />
      {items.map((item) => {
        const selected = value === item.id
        const btnCls = isFinstack
          ? `finstack-tab-pill ${
              fullWidthMobile ? 'max-sm:!flex-auto max-sm:!justify-center max-sm:!min-w-0 max-sm:!px-2 max-sm:!gap-1 max-sm:!text-[11.5px]' : ''
            } ${buttonClassName}`
          : `seg-btn relative z-[1] !bg-transparent !shadow-none !rounded-full inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 ${
              fullWidthMobile ? 'max-sm:!flex-auto max-sm:!min-w-0 max-sm:!px-2' : ''
            } ${isCompact ? '!min-h-[30px] !px-2.5 !text-[11.5px]' : '!px-3'} ${
              selected ? '!text-[var(--seg-active-text)]' : ''
            } ${buttonClassName}`

        return (
          <button
            key={item.id}
            ref={(el) => {
              btnRefs.current[item.id] = el
            }}
            type="button"
            role={roleMode === 'tablist' ? 'tab' : undefined}
            aria-selected={roleMode === 'tablist' ? selected : undefined}
            aria-pressed={roleMode === 'group' ? selected : undefined}
            tabIndex={roleMode === 'tablist' ? (selected ? 0 : -1) : undefined}
            onClick={(e) => onChange(item.id, e)}
            className={btnCls}
          >
            {item.icon && (
              <span className="tab-icon shrink-0 inline-flex items-center justify-center">
                {item.icon}
              </span>
            )}
            {item.shortLabel ? (
              <>
                <span className="sm:hidden">{item.shortLabel}</span>
                <span className="hidden sm:inline">{item.label}</span>
              </>
            ) : (
              <span>{item.label}</span>
            )}
            {item.badge}
          </button>
        )
      })}
    </div>
  )
}

export function useVerticalGlidingPill(
  containerRef: RefObject<HTMLElement | null>,
  pillRef: RefObject<HTMLElement | null>,
  activeKey: string,
  itemSelector = '[data-rail-active="true"]',
) {
  const sync = useCallback(() => {
    const container = containerRef.current
    const pill = pillRef.current
    if (!container || !pill) return
    const activeEl = container.querySelector(itemSelector) as HTMLElement | null
    if (!activeEl) {
      pill.style.opacity = '0'
      return
    }
    const cRect = container.getBoundingClientRect()
    const aRect = activeEl.getBoundingClientRect()
    if (aRect.height <= 0 || cRect.width <= 0) {
      pill.style.opacity = '0'
      return
    }
    const top = activeEl.offsetTop
    const height = activeEl.offsetHeight
    pill.style.transform = `translate3d(0, ${top}px, 0)`
    pill.style.height = `${height}px`
    pill.style.opacity = '1'
  }, [containerRef, pillRef, itemSelector])

  useLayoutEffect(() => {
    sync()
  }, [sync, activeKey])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const onResize = () => sync()
    window.addEventListener('resize', onResize)
    let ro: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(onResize)
      ro.observe(container)
    }
    return () => {
      window.removeEventListener('resize', onResize)
      if (ro) ro.disconnect()
    }
  }, [containerRef, sync])
}
