import { useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { computeFixedPopoverLayout } from '../../lib/popoverPosition'

export interface SelectOption {
  value: string
  label: string
  meta?: string
  dotColor?: string
}

interface CustomSelectProps {
  id?: string
  value: string
  onChange: (value: string) => void
  options: SelectOption[]
  placeholder?: string
  ariaLabel?: string
  className?: string
  compact?: boolean
  disabled?: boolean
  align?: 'left' | 'right'
}

export function CustomSelect({
  id,
  value,
  onChange,
  options,
  placeholder = 'Select...',
  ariaLabel,
  className = '',
  compact = false,
  disabled = false,
  align = 'left',
}: CustomSelectProps) {
  const listboxId = useId()
  const wrapRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLUListElement>(null)
  const [open, setOpen] = useState(false)
  const [openUp, setOpenUp] = useState(false)
  const [panelStyle, setPanelStyle] = useState<CSSProperties>({})
  const [activeIndex, setActiveIndex] = useState(0)

  const selectedIndex = useMemo(
    () => options.findIndex((o) => o.value === value),
    [options, value],
  )
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null

  useLayoutEffect(() => {
    if (!open) return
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
      const width = Math.max(rect.width, 180)
      const layout = computeFixedPopoverLayout(rect, width, 260, align)
      setOpenUp(layout.openUp)
      setPanelStyle(layout.style)
    }
    updatePos()
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0)

    const onOutside = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    window.addEventListener('resize', updatePos)
    window.addEventListener('scroll', updatePos, { passive: true, capture: true })
    document.addEventListener('pointerdown', onOutside)
    return () => {
      window.removeEventListener('resize', updatePos)
      window.removeEventListener('scroll', updatePos, { capture: true })
      document.removeEventListener('pointerdown', onOutside)
      try {
        if (panel && typeof panel.hidePopover === 'function' && panel.matches(':popover-open')) {
          panel.hidePopover()
        }
      } catch {
        /* ignore */
      }
    }
  }, [open, selectedIndex, align])

  const commit = (idx: number) => {
    const opt = options[idx]
    if (!opt) return
    onChange(opt.value)
    setOpen(false)
    triggerRef.current?.focus()
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!open) {
        setOpen(true)
      } else {
        setActiveIndex((i) => (i + 1) % Math.max(1, options.length))
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) {
        setOpen(true)
      } else {
        setActiveIndex((i) => (i - 1 + options.length) % Math.max(1, options.length))
      }
    } else if (e.key === 'Home' && open) {
      e.preventDefault()
      setActiveIndex(0)
    } else if (e.key === 'End' && open) {
      e.preventDefault()
      setActiveIndex(Math.max(0, options.length - 1))
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (open) {
        e.preventDefault()
        commit(activeIndex)
      }
    } else if (e.key === 'Escape' && open) {
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
    } else if (e.key === 'Tab' && open) {
      setOpen(false)
    }
  }

  return (
    <div ref={wrapRef} className={`relative ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => !disabled && setOpen((v) => !v)}
        onKeyDown={handleKeyDown}
        className={`input-field flex items-center justify-between gap-2 text-left cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          compact ? 'min-h-[36px] py-1.5 px-3 text-xs' : ''
        } ${open ? 'border-[var(--accent-primary)] ring-3 ring-[var(--accent-primary)]/18' : ''}`}
      >
        <span className="flex items-center gap-2 min-w-0 flex-1">
          {selected?.dotColor && (
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: selected.dotColor }}
              aria-hidden="true"
            />
          )}
          <span
            className={`truncate ${
              selected ? 'text-[var(--ink-primary)] font-medium' : 'text-[var(--ink-muted)]'
            }`}
          >
            {selected ? selected.label : placeholder}
          </span>
        </span>
        <ChevronDown
          size={compact ? 14 : 16}
          aria-hidden="true"
          className={`shrink-0 text-[var(--ink-muted)] transition-transform duration-180 ${
            open ? 'rotate-180 text-[var(--accent-primary)]' : ''
          }`}
        />
      </button>

      {open && (
        <ul
          ref={panelRef}
          popover="manual"
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          style={panelStyle}
          className={`kasku-top-popover fixed z-[999] max-h-[240px] overflow-y-auto list-none p-1.5 m-0 rounded-[14px] bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--shadow-float)] ${
            openUp ? 'kasku-popover-up' : 'kasku-popover-enter'
          }`}
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value
            const isActive = idx === activeIndex
            return (
              <li
                key={opt.value || '__empty__'}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseDown={(e) => {
                  e.preventDefault()
                  commit(idx)
                }}
                className={`flex items-center justify-between gap-2.5 px-3 py-2 rounded-[8px] text-[13px] cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] font-semibold'
                    : isActive
                    ? 'bg-[var(--bg-subtle)] text-[var(--ink-primary)] font-medium'
                    : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  {opt.dotColor && (
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: opt.dotColor }}
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate">{opt.label}</span>
                  {opt.meta && (
                    <span className="text-[11px] font-normal text-[var(--ink-muted)] shrink-0">
                      {opt.meta}
                    </span>
                  )}
                </span>
                {isSelected && <Check size={14} className="shrink-0" aria-hidden="true" />}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
