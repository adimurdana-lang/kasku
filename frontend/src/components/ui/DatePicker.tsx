import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { formatDateFull, todayIso, yesterdayIso } from '../../lib/format'
import { computeFixedPopoverLayout } from '../../lib/popoverPosition'
import { usePreferences } from '../../lib/preferences'

interface DatePickerProps {
  id?: string
  value: string
  onChange: (isoDate: string) => void
  placeholder?: string
  ariaLabel?: string
  allowClear?: boolean
  compact?: boolean
  align?: 'left' | 'right'
  className?: string
}

const WEEKDAYS_ID = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']
const WEEKDAYS_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function parseIso(iso: string): { year: number; month: number; day: number } | null {
  const parts = iso.split('-').map(Number)
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null
  return { year: parts[0], month: parts[1] - 1, day: parts[2] }
}

function toIso(year: number, monthIdx: number, day: number): string {
  return `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function DatePicker({
  id,
  value,
  onChange,
  placeholder,
  ariaLabel,
  allowClear = false,
  compact = false,
  align = 'left',
  className = '',
}: DatePickerProps) {
  const { lang, bi } = usePreferences()
  const wrapRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [openUp, setOpenUp] = useState(false)
  const [panelStyle, setPanelStyle] = useState<CSSProperties>({})

  const initialParsed = parseIso(value) || parseIso(todayIso())!
  const [viewYear, setViewYear] = useState(initialParsed.year)
  const [viewMonth, setViewMonth] = useState(initialParsed.month)

  useLayoutEffect(() => {
    if (!open) return
    const p = parseIso(value) || parseIso(todayIso())!
    setViewYear(p.year)
    setViewMonth(p.month)
    const panel = panelRef.current
    try {
      if (panel && typeof panel.showPopover === 'function' && !panel.matches(':popover-open')) {
        panel.showPopover()
      }
    } catch {
      /* fallback for older browsers */
    }
    const updatePos = () => {
      const rect = triggerRef.current?.getBoundingClientRect()
      if (!rect) return
      const layout = computeFixedPopoverLayout(rect, 290, 370, align)
      setOpenUp(layout.openUp)
      setPanelStyle(layout.style)
    }
    updatePos()

    const onOutside = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    window.addEventListener('resize', updatePos)
    window.addEventListener('scroll', updatePos, { passive: true, capture: true })
    document.addEventListener('pointerdown', onOutside)
    document.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('resize', updatePos)
      window.removeEventListener('scroll', updatePos, { capture: true })
      document.removeEventListener('pointerdown', onOutside)
      document.removeEventListener('keydown', onKey)
      try {
        if (panel && typeof panel.hidePopover === 'function' && panel.matches(':popover-open')) {
          panel.hidePopover()
        }
      } catch {
        /* ignore */
      }
    }
  }, [open, value, align])

  const today = todayIso()
  const weekdays = lang === 'en' ? WEEKDAYS_EN : WEEKDAYS_ID
  const monthLabel = useMemo(() => {
    const d = new Date(viewYear, viewMonth, 1)
    return d.toLocaleDateString(lang === 'en' ? 'en-US' : 'id-ID', { month: 'long', year: 'numeric' })
  }, [viewYear, viewMonth, lang])

  const cells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1)
    const startOffset = (firstDay.getDay() + 6) % 7 // Monday = 0
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
    const daysInPrev = new Date(viewYear, viewMonth, 0).getDate()

    const list: { iso: string; day: number; inMonth: boolean }[] = []
    for (let i = startOffset - 1; i >= 0; i--) {
      const d = daysInPrev - i
      const m = viewMonth === 0 ? 11 : viewMonth - 1
      const y = viewMonth === 0 ? viewYear - 1 : viewYear
      list.push({ iso: toIso(y, m, d), day: d, inMonth: false })
    }
    for (let d = 1; d <= daysInMonth; d++) {
      list.push({ iso: toIso(viewYear, viewMonth, d), day: d, inMonth: true })
    }
    const remaining = 42 - list.length
    for (let d = 1; d <= remaining; d++) {
      const m = viewMonth === 11 ? 0 : viewMonth + 1
      const y = viewMonth === 11 ? viewYear + 1 : viewYear
      list.push({ iso: toIso(y, m, d), day: d, inMonth: false })
    }
    return list
  }, [viewYear, viewMonth])

  const goPrev = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1)
      setViewMonth(11)
    } else {
      setViewMonth((m) => m - 1)
    }
  }

  const goNext = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1)
      setViewMonth(0)
    } else {
      setViewMonth((m) => m + 1)
    }
  }

  const pick = (iso: string) => {
    onChange(iso)
    setOpen(false)
    triggerRef.current?.focus()
  }

  return (
    <div ref={wrapRef} className={`relative ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-label={ariaLabel || bi('Pilih tanggal', 'Select date')}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
        className={`input-field flex items-center justify-between gap-2 text-left cursor-pointer ${
          compact ? 'min-h-[36px] py-1.5 px-3 text-xs' : ''
        } ${open ? 'border-[var(--accent-primary)] ring-3 ring-[var(--accent-primary)]/18' : ''}`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <Calendar
            size={compact ? 14 : 15}
            className="text-[var(--accent-primary)] shrink-0"
            aria-hidden="true"
          />
          <span
            className={`truncate font-mono-num ${
              value ? 'text-[var(--ink-primary)] font-medium' : 'text-[var(--ink-muted)]'
            }`}
          >
            {value ? formatDateFull(value, lang) : placeholder || bi('Pilih tanggal...', 'Pick a date...')}
          </span>
        </span>
        <ChevronDown
          size={compact ? 14 : 15}
          aria-hidden="true"
          className={`shrink-0 text-[var(--ink-muted)] transition-transform duration-180 ${
            open ? 'rotate-180 text-[var(--accent-primary)]' : ''
          }`}
        />
      </button>

      {open && (
        <div
          ref={panelRef}
          popover="manual"
          role="dialog"
          aria-label={ariaLabel || bi('Kalender pemilihan tanggal', 'Date picker calendar')}
          style={panelStyle}
          className={`kasku-top-popover fixed z-[999] overflow-y-auto p-3.5 rounded-[16px] bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--shadow-float)] ${
            openUp ? 'kasku-popover-up' : 'kasku-popover-enter'
          }`}
        >
          {/* Header */}
          <div className="flex items-center justify-between mb-3">
            <button
              type="button"
              onClick={goPrev}
              aria-label={bi('Bulan sebelumnya', 'Previous month')}
              className="w-10 h-10 sm:w-8 sm:h-8 rounded-[8px] flex items-center justify-center bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border-0 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer transition-colors"
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <span className="text-[13px] font-bold text-[var(--ink-primary)] capitalize">
              {monthLabel}
            </span>
            <button
              type="button"
              onClick={goNext}
              aria-label={bi('Bulan berikutnya', 'Next month')}
              className="w-10 h-10 sm:w-8 sm:h-8 rounded-[8px] flex items-center justify-center bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border-0 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer transition-colors"
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>

          {/* Weekday headings */}
          <div className="grid grid-cols-7 gap-1 mb-1">
            {weekdays.map((wd) => (
              <div
                key={wd}
                className="text-center text-[11px] font-semibold text-[var(--ink-muted)] py-1"
              >
                {wd}
              </div>
            ))}
          </div>

          {/* Days grid */}
          <div className="grid grid-cols-7 gap-1">
            {cells.map((c) => {
              const isSelected = c.iso === value
              const isToday = c.iso === today
              return (
                <button
                  key={c.iso}
                  type="button"
                  onClick={() => pick(c.iso)}
                  aria-label={formatDateFull(c.iso, lang)}
                  aria-pressed={isSelected}
                  className={`h-10 sm:h-8 rounded-[8px] text-[12.5px] font-mono-num border cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] border-[var(--accent-primary)] font-bold'
                      : isToday
                      ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] border-[var(--accent-primary-border)] font-bold'
                      : c.inMonth
                      ? 'bg-transparent text-[var(--ink-primary)] border-transparent hover:bg-[var(--bg-subtle)]'
                      : 'bg-transparent text-[var(--ink-muted)]/60 border-transparent hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  {c.day}
                </button>
              )
            })}
          </div>

          {/* Footer shortcuts */}
          <div className="mt-3 pt-2.5 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => pick(today)}
                className="text-[11.5px] font-semibold px-2.5 py-1 rounded-[7px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] border-0 cursor-pointer hover:brightness-95"
              >
                {bi('Hari ini', 'Today')}
              </button>
              <button
                type="button"
                onClick={() => pick(yesterdayIso())}
                className="text-[11.5px] font-semibold px-2.5 py-1 rounded-[7px] bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border-0 cursor-pointer hover:bg-[var(--bg-subtle-hover)]"
              >
                {bi('Kemarin', 'Yesterday')}
              </button>
            </div>
            {allowClear && value && (
              <button
                type="button"
                onClick={() => {
                  onChange('')
                  setOpen(false)
                }}
                className="text-[11.5px] font-semibold text-[var(--ink-muted)] hover:text-[var(--neg-text)] bg-transparent border-0 cursor-pointer"
              >
                {bi('Hapus', 'Clear')}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
