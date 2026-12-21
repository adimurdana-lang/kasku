import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { computeFixedPopoverLayout } from '../../lib/popoverPosition'
import { usePreferences } from '../../lib/preferences'

const SWATCHES: { hex: string; id: string; en: string }[] = [
  { hex: '#3A67C0', id: 'Biru', en: 'Blue' },
  { hex: '#137A50', id: 'Hijau', en: 'Green' },
  { hex: '#DF4346', id: 'Merah', en: 'Red' },
  { hex: '#D97706', id: 'Amber', en: 'Amber' },
  { hex: '#0F766E', id: 'Teal', en: 'Teal' },
  { hex: '#6D28D9', id: 'Ungu', en: 'Violet' },
  { hex: '#DB2777', id: 'Pink', en: 'Pink' },
  { hex: '#2563EB', id: 'Kobalt', en: 'Cobalt' },
  { hex: '#059669', id: 'Zamrud', en: 'Emerald' },
  { hex: '#EA580C', id: 'Oranye', en: 'Orange' },
  { hex: '#475569', id: 'Slate', en: 'Slate' },
  { hex: '#101921', id: 'Obsidian', en: 'Obsidian' },
]

function hslToHex(h: number, s: number, l: number): string {
  const sNorm = s / 100
  const lNorm = l / 100
  const c = (1 - Math.abs(2 * lNorm - 1)) * sNorm
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = lNorm - c / 2
  let r = 0
  let g = 0
  let b = 0
  if (h < 60) [r, g, b] = [c, x, 0]
  else if (h < 120) [r, g, b] = [x, c, 0]
  else if (h < 180) [r, g, b] = [0, c, x]
  else if (h < 240) [r, g, b] = [0, x, c]
  else if (h < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  const toHex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0')
      .toUpperCase()
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

function hexToHueLight(hex: string): { h: number; l: number } {
  const clean = hex.replace('#', '')
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return { h: 215, l: 48 }
  const r = parseInt(clean.slice(0, 2), 16) / 255
  const g = parseInt(clean.slice(2, 4), 16) / 255
  const b = parseInt(clean.slice(4, 6), 16) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  let h = 0
  if (max !== min) {
    const d = max - min
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60
    else if (max === g) h = ((b - r) / d + 2) * 60
    else h = ((r - g) / d + 4) * 60
  }
  return { h: Math.round(h), l: Math.min(75, Math.max(20, Math.round(l * 100))) }
}

interface Props {
  id?: string
  value: string
  onChange: (hex: string) => void
  ariaLabel: string
  compact?: boolean
  align?: 'left' | 'right'
}

export function ColorSwatchPicker({
  id,
  value,
  onChange,
  ariaLabel,
  compact = false,
  align = 'left',
}: Props) {
  const { lang, bi } = usePreferences()
  const wrapRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [openUp, setOpenUp] = useState(false)
  const [panelStyle, setPanelStyle] = useState<CSSProperties>({})
  const [hexDraft, setHexDraft] = useState(value.toUpperCase())
  const [{ h: hue, l: light }, setHsl] = useState(() => hexToHueLight(value))

  const normalized = (value || '#3A67C0').toUpperCase()
  const match = SWATCHES.find((s) => s.hex.toUpperCase() === normalized)
  const labelText = match ? (lang === 'en' ? match.en : match.id) : normalized

  useLayoutEffect(() => {
    if (!open) return
    setHexDraft(normalized)
    setHsl(hexToHueLight(normalized))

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
      const layout = computeFixedPopoverLayout(rect, 238, 260, align)
      setOpenUp(layout.openUp)
      setPanelStyle(layout.style)
    }
    updatePos()

    const onOutside = (e: MouseEvent) => {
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
    document.addEventListener('mousedown', onOutside)
    document.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('resize', updatePos)
      window.removeEventListener('scroll', updatePos, { capture: true })
      document.removeEventListener('mousedown', onOutside)
      document.removeEventListener('keydown', onKey)
      try {
        if (panel && typeof panel.hidePopover === 'function' && panel.matches(':popover-open')) {
          panel.hidePopover()
        }
      } catch {
        /* ignore */
      }
    }
  }, [open, normalized, align])

  const applyCustomHsl = (nextHue: number, nextLight: number) => {
    setHsl({ h: nextHue, l: nextLight })
    const hex = hslToHex(nextHue, 74, nextLight)
    setHexDraft(hex)
    onChange(hex)
  }

  const handleHexInput = (raw: string) => {
    const cleaned = raw.startsWith('#') ? raw : `#${raw}`
    const limited = cleaned.slice(0, 7).toUpperCase()
    setHexDraft(limited)
    if (/^#[0-9A-F]{6}$/.test(limited)) {
      setHsl(hexToHueLight(limited))
      onChange(limited)
    }
  }

  return (
    <div ref={wrapRef} className="relative inline-block w-full">
      {compact ? (
        <button
          ref={triggerRef}
          id={id}
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={ariaLabel}
          aria-haspopup="dialog"
          aria-expanded={open}
          title={bi('Ganti warna', 'Change color')}
          className="w-6 h-6 rounded-full border-2 border-[var(--bg-surface)] ring-1 ring-[var(--border-strong)] hover:ring-[var(--accent-primary)] hover:scale-110 transition-transform cursor-pointer shrink-0 block"
          style={{ backgroundColor: normalized }}
        />
      ) : (
        <button
          ref={triggerRef}
          id={id}
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={ariaLabel}
          aria-haspopup="dialog"
          aria-expanded={open}
          className={`input-field flex items-center justify-between gap-2 text-left cursor-pointer ${
            open ? 'border-[var(--accent-primary)] ring-3 ring-[var(--accent-primary)]/18' : ''
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <span
              className="w-4 h-4 rounded-full shrink-0 border border-black/10"
              style={{ backgroundColor: normalized }}
              aria-hidden="true"
            />
            <span className="text-[13px] font-medium text-[var(--ink-primary)] truncate">
              {labelText}
            </span>
          </span>
          <ChevronDown
            size={15}
            aria-hidden="true"
            className={`shrink-0 text-[var(--ink-muted)] transition-transform duration-150 ${
              open ? 'rotate-180 text-[var(--accent-primary)]' : ''
            }`}
          />
        </button>
      )}

      {open && (
        <div
          ref={panelRef}
          popover="manual"
          role="dialog"
          aria-label={ariaLabel}
          style={panelStyle}
          className={`kasku-top-popover fixed z-[999] overflow-y-auto p-3 rounded-[14px] bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--shadow-float)] flex flex-col gap-3 ${
            openUp ? 'kasku-popover-up' : 'kasku-popover-enter'
          }`}
        >
          <div className="grid grid-cols-6 gap-1.5">
            {SWATCHES.map((sw) => {
              const selected = normalized === sw.hex.toUpperCase()
              return (
                <button
                  key={sw.hex}
                  type="button"
                  title={lang === 'en' ? sw.en : sw.id}
                  aria-label={lang === 'en' ? sw.en : sw.id}
                  aria-pressed={selected}
                  onClick={() => {
                    onChange(sw.hex)
                    setHexDraft(sw.hex)
                    setHsl(hexToHueLight(sw.hex))
                    setOpen(false)
                    triggerRef.current?.focus()
                  }}
                  className={`w-7 h-7 rounded-full flex items-center justify-center border-2 cursor-pointer transition-transform ${
                    selected ? 'scale-110 border-[var(--ink-primary)]' : 'border-transparent hover:scale-105'
                  }`}
                  style={{ backgroundColor: sw.hex }}
                >
                  {selected && <Check size={12} strokeWidth={3} className="text-white" aria-hidden="true" />}
                </button>
              )
            })}
          </div>

          <div className="pt-2.5 border-t border-[var(--border-hairline)] flex flex-col gap-2">
            <div className="text-[11px] font-semibold text-[var(--ink-muted)]">
              {bi('Warna bebas', 'Custom color')}
            </div>
            <input
              type="range"
              min={0}
              max={360}
              value={hue}
              aria-label={bi('Spektrum warna', 'Color hue')}
              onChange={(e) => applyCustomHsl(Number(e.target.value), light)}
              className="kasku-hue-slider"
            />
            <div className="flex items-center gap-2">
              <span
                className="w-6 h-6 rounded-[6px] border border-[var(--border-strong)] shrink-0"
                style={{ backgroundColor: normalized }}
                aria-hidden="true"
              />
              <input
                type="range"
                min={20}
                max={75}
                value={light}
                aria-label={bi('Kecerahan warna', 'Color lightness')}
                onChange={(e) => applyCustomHsl(hue, Number(e.target.value))}
                className="kasku-slider flex-1"
              />
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                maxLength={7}
                value={hexDraft}
                onChange={(e) => handleHexInput(e.target.value)}
                aria-label={bi('Kode warna hex', 'Hex color code')}
                placeholder="#3A67C0"
                className="input-field min-h-[34px] py-1 px-2.5 text-xs font-mono-num uppercase flex-1"
              />
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  triggerRef.current?.focus()
                }}
                className="btn btn-primary min-h-[34px] px-3 text-xs rounded-[8px]"
              >
                {bi('Selesai', 'Done')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
