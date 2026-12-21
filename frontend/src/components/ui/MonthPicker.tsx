import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { currentMonth, formatMonthLabel } from '../../lib/format'
import { computeFixedPopoverLayout } from '../../lib/popoverPosition'
import { usePreferences } from '../../lib/preferences'

interface MonthPickerProps {
  id?: string
  value: string
  onChange: (ym: string) => void
  variant?: 'pill' | 'field'
  align?: 'left' | 'right'
  compactMobile?: boolean
  ariaLabel?: string
  className?: string
}

const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function formatCompactMonth(ym: string, lang: 'id' | 'en'): string {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(y, (m || 1) - 1, 1)
  return d.toLocaleDateString(lang === 'en' ? 'en-US' : 'id-ID', { month: 'short', year: '2-digit' })
}

export function MonthPicker({
  id,
  value,
  onChange,
  variant = 'pill',
  align = 'right',
  compactMobile = false,
  ariaLabel,
  className = '',
}: MonthPickerProps) {
  const { lang, bi } = usePreferences()
  const wrapRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [openUp, setOpenUp] = useState(false)
  const [panelStyle, setPanelStyle] = useState<CSSProperties>({})

  const [curYear, curMonthNum] = (value || currentMonth()).split('-').map(Number)
  const [viewYear, setViewYear] = useState(curYear || new Date().getFullYear())

  useLayoutEffect(() => {
    if (!open) return
    const [y] = (value || currentMonth()).split('-').map(Number)
    if (y) setViewYear(y)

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
      const layout = computeFixedPopoverLayout(rect, 260, 295, align)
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

  const monthNames = lang === 'en' ? MONTHS_EN : MONTHS_ID
  const thisMonth = currentMonth()

  const pick = (mIdx: number) => {
    const ym = `${viewYear}-${String(mIdx + 1).padStart(2, '0')}`
    onChange(ym)
    setOpen(false)
    triggerRef.current?.focus()
  }

  return (
    <div ref={wrapRef} className={`relative ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-label={ariaLabel || bi('Pilih bulan laporan', 'Select report month')}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
        className={
          variant === 'pill'
            ? `flex items-center h-[38px] rounded-full px-2.5 sm:px-3 gap-1 sm:gap-1.5 border cursor-pointer transition-colors ${
                open
                  ? 'bg-[var(--bg-surface)] border-[var(--accent-primary)] ring-3 ring-[var(--accent-primary)]/18'
                  : 'bg-[var(--bg-surface)] border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]'
              }`
            : `input-field rounded-full flex items-center justify-between gap-2 cursor-pointer min-w-[168px] ${
                open ? 'border-[var(--accent-primary)] ring-3 ring-[var(--accent-primary)]/18' : ''
              }`
        }
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <Calendar size={14} className="text-[var(--ink-secondary)] shrink-0" aria-hidden="true" />
          <span
            className={`text-[12.5px] font-semibold text-[var(--ink-primary)] whitespace-nowrap capitalize ${
              compactMobile ? 'hidden sm:inline' : ''
            }`}
          >
            {formatMonthLabel(value, lang)}
          </span>
          {compactMobile && (
            <span className="sm:hidden text-[12px] font-semibold text-[var(--ink-primary)] whitespace-nowrap capitalize">
              {formatCompactMonth(value, lang)}
            </span>
          )}
        </span>
        <ChevronDown
          size={14}
          aria-hidden="true"
          className={`text-[var(--ink-secondary)] shrink-0 transition-transform duration-180 ${
            open ? 'rotate-180 text-[var(--accent-primary)]' : ''
          }`}
        />
      </button>

      {open && (
        <div
          ref={panelRef}
          popover="manual"
          role="dialog"
          aria-label={ariaLabel || bi('Pilih bulan dan tahun', 'Pick month and year')}
          style={panelStyle}
          className={`kasku-top-popover fixed z-[999] overflow-y-auto p-3.5 rounded-[16px] bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--shadow-float)] ${
            openUp ? 'kasku-popover-up' : 'kasku-popover-enter'
          }`}
        >
          <div className="flex items-center justify-between mb-3">
            <button
              type="button"
              onClick={() => setViewYear((y) => y - 1)}
              aria-label={bi('Tahun sebelumnya', 'Previous year')}
              className="w-10 h-10 sm:w-8 sm:h-8 rounded-full flex items-center justify-center bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border-0 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer transition-colors"
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <span className="text-[14px] font-bold font-mono-num text-[var(--ink-primary)]">
              {viewYear}
            </span>
            <button
              type="button"
              onClick={() => setViewYear((y) => y + 1)}
              aria-label={bi('Tahun berikutnya', 'Next year')}
              className="w-10 h-10 sm:w-8 sm:h-8 rounded-full flex items-center justify-center bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border-0 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer transition-colors"
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {monthNames.map((mName, idx) => {
              const ym = `${viewYear}-${String(idx + 1).padStart(2, '0')}`
              const isSelected = viewYear === curYear && idx + 1 === curMonthNum
              const isCurrent = ym === thisMonth
              return (
                <button
                  key={mName}
                  type="button"
                  onClick={() => pick(idx)}
                  aria-pressed={isSelected}
                  className={`h-9 rounded-[10px] text-[12.5px] font-semibold border cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] border-[var(--btn-primary-bg)]'
                      : isCurrent
                      ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] border-[var(--accent-primary-border)]'
                      : 'bg-transparent text-[var(--ink-primary)] border-transparent hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  {mName}
                </button>
              )
            })}
          </div>

          <div className="mt-3 pt-2.5 border-t border-[var(--border-hairline)] flex justify-center">
            <button
              type="button"
              onClick={() => {
                onChange(thisMonth)
                setOpen(false)
                triggerRef.current?.focus()
              }}
              className="w-full h-8 rounded-full text-[12px] font-semibold bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] text-[var(--ink-primary)] border-0 cursor-pointer transition-colors"
            >
              {bi('Kembali ke Bulan Ini', 'Jump to This Month')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
