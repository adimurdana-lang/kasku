import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { computeFixedPopoverLayout } from '../../lib/popoverPosition'
import { usePreferences } from '../../lib/preferences'

const DESIGNER_SWATCHES: { hex: string; id: string; en: string }[] = [
  // Row 1: Vivid brand accents
  { hex: '#15804D', id: 'Hijau Kas', en: 'Forest Mint' },
  { hex: '#30D086', id: 'Mint Cerah', en: 'Bright Mint' },
  { hex: '#0F766E', id: 'Teal Dalam', en: 'Deep Teal' },
  { hex: '#0284C7', id: 'Biru Langit', en: 'Sky Blue' },
  { hex: '#2563EB', id: 'Kobalt', en: 'Cobalt' },
  { hex: '#4F46E5', id: 'Indigo', en: 'Indigo' },
  { hex: '#7C3AED', id: 'Violet', en: 'Violet' },
  { hex: '#DB2777', id: 'Magenta', en: 'Magenta' },
  // Row 2: Warm expressive tones
  { hex: '#E11D48', id: 'Rose', en: 'Rose' },
  { hex: '#DF4346', id: 'Merah', en: 'Crimson' },
  { hex: '#EA580C', id: 'Oranye', en: 'Tangerine' },
  { hex: '#D97706', id: 'Amber', en: 'Amber' },
  { hex: '#EAB308', id: 'Emas', en: 'Gold' },
  { hex: '#65A30D', id: 'Lime', en: 'Lime' },
  { hex: '#059669', id: 'Zamrud', en: 'Emerald' },
  { hex: '#0891B2', id: 'Cyan', en: 'Cyan' },
  // Row 3: Editorial & neutral slate
  { hex: '#3B82F6', id: 'Azure', en: 'Azure' },
  { hex: '#6366F1', id: 'Iris', en: 'Iris' },
  { hex: '#A855F7', id: 'Amethyst', en: 'Amethyst' },
  { hex: '#EC4899', id: 'Sakura', en: 'Sakura' },
  { hex: '#78716C', id: 'Batu Hangat', en: 'Warm Stone' },
  { hex: '#64748B', id: 'Abu Slate', en: 'Slate' },
  { hex: '#334155', id: 'Arang Biru', en: 'Charcoal' },
  { hex: '#0E0F12', id: 'Obsidian', en: 'Obsidian' },
]

interface Rgb {
  r: number
  g: number
  b: number
}

interface Hsv {
  h: number
  s: number
  v: number
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

function hexToRgb(hex: string): Rgb {
  const clean = hex.replace('#', '')
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return { r: 58, g: 103, b: 192 }
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  }
}

function rgbToHex({ r, g, b }: Rgb): string {
  const toHex = (v: number) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0').toUpperCase()
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

function hexToHsv(hex: string): Hsv {
  const { r: r255, g: g255, b: b255 } = hexToRgb(hex)
  const r = r255 / 255
  const g = g255 / 255
  const b = b255 / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  let h = 0
  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60
    else if (max === g) h = ((b - r) / d + 2) * 60
    else h = ((r - g) / d + 4) * 60
  }
  const s = max === 0 ? 0 : (d / max) * 100
  const v = max * 100
  return { h: Math.round(h) % 360, s: Math.round(s), v: Math.round(v) }
}

function hsvToHex({ h, s, v }: Hsv): string {
  const hNorm = ((h % 360) + 360) % 360
  const sNorm = clamp(s, 0, 100) / 100
  const vNorm = clamp(v, 0, 100) / 100
  const c = vNorm * sNorm
  const x = c * (1 - Math.abs(((hNorm / 60) % 2) - 1))
  const m = vNorm - c
  let r = 0
  let g = 0
  let b = 0
  if (hNorm < 60) [r, g, b] = [c, x, 0]
  else if (hNorm < 120) [r, g, b] = [x, c, 0]
  else if (hNorm < 180) [r, g, b] = [0, c, x]
  else if (hNorm < 240) [r, g, b] = [0, x, c]
  else if (hNorm < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  return rgbToHex({ r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 })
}

function isLightHex(hex: string): boolean {
  const { r, g, b } = hexToRgb(hex)
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return luminance > 0.55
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
  const svRef = useRef<HTMLDivElement>(null)
  const hueRef = useRef<HTMLDivElement>(null)
  const draggingSv = useRef(false)
  const draggingHue = useRef(false)

  const normalized = /^#[0-9a-fA-F]{6}$/.test(value || '') ? value.toUpperCase() : '#15804D'
  const match = DESIGNER_SWATCHES.find((s) => s.hex.toUpperCase() === normalized)
  const labelText = match ? (lang === 'en' ? match.en : match.id) : normalized

  const [open, setOpen] = useState(false)
  const [openUp, setOpenUp] = useState(false)
  const [panelStyle, setPanelStyle] = useState<CSSProperties>({})
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(normalized))
  const [draftHex, setDraftHex] = useState(normalized)
  const [hexInput, setHexInput] = useState(normalized)

  const draftHexRef = useRef(draftHex)
  draftHexRef.current = draftHex
  const normalizedRef = useRef(normalized)
  normalizedRef.current = normalized
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  const commitDraft = useCallback((hexToCommit: string) => {
    const clean = hexToCommit.toUpperCase()
    if (/^#[0-9A-F]{6}$/.test(clean) && clean !== normalizedRef.current) {
      onChangeRef.current(clean)
    }
  }, [])

  useLayoutEffect(() => {
    if (!open) return
    setHsv(hexToHsv(normalizedRef.current))
    setDraftHex(normalizedRef.current)
    setHexInput(normalizedRef.current)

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
      const layout = computeFixedPopoverLayout(rect, 272, 368, align)
      setOpenUp(layout.openUp)
      setPanelStyle(layout.style)
    }
    updatePos()

    const onOutside = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        commitDraft(draftHexRef.current)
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
  }, [open, align, commitDraft])

  const applyHsv = (next: Hsv) => {
    setHsv(next)
    const hex = hsvToHex(next)
    setDraftHex(hex)
    setHexInput(hex)
  }

  const updateSvFromClient = (clientX: number, clientY: number) => {
    const rect = svRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0 || rect.height === 0) return
    const s = Math.round(clamp(((clientX - rect.left) / rect.width) * 100, 0, 100))
    const v = Math.round(clamp((1 - (clientY - rect.top) / rect.height) * 100, 0, 100))
    applyHsv({ h: hsv.h, s, v })
  }

  const updateHueFromClient = (clientX: number) => {
    const rect = hueRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return
    const h = Math.round(clamp(((clientX - rect.left) / rect.width) * 360, 0, 359))
    applyHsv({ h, s: hsv.s, v: hsv.v })
  }

  const handleSvPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    draggingSv.current = true
    e.currentTarget.setPointerCapture(e.pointerId)
    updateSvFromClient(e.clientX, e.clientY)
  }

  const handleSvPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingSv.current) return
    updateSvFromClient(e.clientX, e.clientY)
  }

  const handleSvPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    draggingSv.current = false
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
  }

  const handleSvKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 10 : 2
    if (e.key === 'ArrowLeft') {
      e.preventDefault()
      applyHsv({ ...hsv, s: clamp(hsv.s - step, 0, 100) })
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      applyHsv({ ...hsv, s: clamp(hsv.s + step, 0, 100) })
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      applyHsv({ ...hsv, v: clamp(hsv.v - step, 0, 100) })
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      applyHsv({ ...hsv, v: clamp(hsv.v + step, 0, 100) })
    }
  }

  const handleHuePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    draggingHue.current = true
    e.currentTarget.setPointerCapture(e.pointerId)
    updateHueFromClient(e.clientX)
  }

  const handleHuePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingHue.current) return
    updateHueFromClient(e.clientX)
  }

  const handleHuePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    draggingHue.current = false
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
  }

  const handleHueKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 15 : 3
    if (e.key === 'ArrowLeft') {
      e.preventDefault()
      applyHsv({ ...hsv, h: (hsv.h - step + 360) % 360 })
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      applyHsv({ ...hsv, h: (hsv.h + step) % 360 })
    }
  }

  const handleHexInput = (raw: string) => {
    const stripped = raw.replace(/[^0-9a-fA-F#]/g, '')
    const cleaned = stripped.startsWith('#') ? stripped : `#${stripped.replace(/#/g, '')}`
    const limited = cleaned.slice(0, 7).toUpperCase()
    setHexInput(limited)
    if (/^#[0-9A-F]{6}$/.test(limited)) {
      setDraftHex(limited)
      setHsv(hexToHsv(limited))
    }
  }

  const draftRgb = hexToRgb(draftHex)

  return (
    <div
      ref={wrapRef}
      className={compact ? 'relative inline-flex items-center justify-center shrink-0' : 'relative flex items-center w-full'}
    >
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
          className="w-6 h-6 rounded-full border-2 border-[var(--bg-surface)] ring-1 ring-[var(--border-strong)] hover:ring-[var(--accent-primary)] hover:scale-110 transition-transform cursor-pointer shrink-0 flex items-center justify-center p-0"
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
          <span className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-4 h-4 rounded-full shrink-0 border border-black/15"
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
          className={`kasku-top-popover fixed z-[999] overflow-y-auto p-3 rounded-[16px] bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--shadow-float)] flex flex-col gap-3 w-[272px] ${
            openUp ? 'kasku-popover-up' : 'kasku-popover-enter'
          }`}
        >
          {/* 2D Saturation x Value Color Field */}
          <div
            ref={svRef}
            role="slider"
            tabIndex={0}
            aria-label={bi('Saturasi dan kecerahan warna', 'Color saturation and brightness')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={hsv.s}
            aria-valuetext={`S ${hsv.s}%, V ${hsv.v}%`}
            onPointerDown={handleSvPointerDown}
            onPointerMove={handleSvPointerMove}
            onPointerUp={handleSvPointerUp}
            onPointerCancel={handleSvPointerUp}
            onKeyDown={handleSvKeyDown}
            className="h-[132px] w-full rounded-[10px] relative select-none touch-none cursor-crosshair border border-black/10 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
            style={{
              backgroundImage: `linear-gradient(to top, #000000, rgba(0,0,0,0)), linear-gradient(to right, #FFFFFF, hsl(${hsv.h}, 100%, 50%))`,
            }}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute w-4 h-4 -ml-2 -mt-2 rounded-full ring-2 ring-white shadow-[0_0_0_1px_rgba(0,0,0,0.45),0_2px_6px_rgba(0,0,0,0.35)]"
              style={{
                left: `${hsv.s}%`,
                top: `${100 - hsv.v}%`,
                backgroundColor: draftHex,
              }}
            />
          </div>

          {/* Full-Spectrum Hue Slider */}
          <div
            ref={hueRef}
            role="slider"
            tabIndex={0}
            aria-label={bi('Spektrum warna', 'Color hue')}
            aria-valuemin={0}
            aria-valuemax={359}
            aria-valuenow={hsv.h}
            onPointerDown={handleHuePointerDown}
            onPointerMove={handleHuePointerMove}
            onPointerUp={handleHuePointerUp}
            onPointerCancel={handleHuePointerUp}
            onKeyDown={handleHueKeyDown}
            className="h-3.5 w-full rounded-full relative select-none touch-none cursor-pointer border border-black/10 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
            style={{
              background:
                'linear-gradient(to right, #FF0000 0%, #FFFF00 17%, #00FF00 33%, #00FFFF 50%, #0000FF 67%, #FF00FF 83%, #FF0000 100%)',
            }}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 w-4 h-4 -ml-2 -translate-y-1/2 rounded-full ring-2 ring-white shadow-[0_0_0_1px_rgba(0,0,0,0.4),0_2px_4px_rgba(0,0,0,0.3)]"
              style={{
                left: `${(hsv.h / 359) * 100}%`,
                backgroundColor: `hsl(${hsv.h}, 100%, 50%)`,
              }}
            />
          </div>

          {/* Curated 24 Designer Swatches */}
          <div className="flex flex-col gap-1.5">
            <div className="text-[11px] font-semibold text-[var(--ink-muted)]">
              {bi('Palet kurasi', 'Curated palette')}
            </div>
            <div className="grid grid-cols-8 gap-1.5">
              {DESIGNER_SWATCHES.map((sw) => {
                const selected = draftHex.toUpperCase() === sw.hex.toUpperCase()
                const light = isLightHex(sw.hex)
                return (
                  <button
                    key={sw.hex}
                    type="button"
                    title={lang === 'en' ? sw.en : sw.id}
                    aria-label={lang === 'en' ? sw.en : sw.id}
                    aria-pressed={selected}
                    onClick={() => {
                      const upper = sw.hex.toUpperCase()
                      setDraftHex(upper)
                      setHexInput(upper)
                      setHsv(hexToHsv(upper))
                      onChange(upper)
                      setOpen(false)
                      triggerRef.current?.focus()
                    }}
                    className={`w-6 h-6 rounded-full flex items-center justify-center border cursor-pointer transition-transform p-0 ${
                      selected
                        ? 'scale-110 border-[var(--ink-primary)] ring-2 ring-[var(--accent-primary)]/35'
                        : 'border-black/15 hover:scale-110'
                    }`}
                    style={{ backgroundColor: sw.hex }}
                  >
                    {selected && (
                      <Check
                        size={11}
                        strokeWidth={3}
                        className={light ? 'text-[#0E0F12]' : 'text-white'}
                        aria-hidden="true"
                      />
                    )}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Live Preview + Hex Input + RGB Readout + Apply */}
          <div className="pt-2.5 border-t border-[var(--border-hairline)] flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <span
                className="w-8 h-8 rounded-[8px] border border-black/15 shrink-0 shadow-inner"
                style={{ backgroundColor: draftHex }}
                aria-hidden="true"
              />
              <div className="flex-1 min-w-0">
                <input
                  type="text"
                  maxLength={7}
                  value={hexInput}
                  onChange={(e) => handleHexInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      commitDraft(draftHex)
                      setOpen(false)
                      triggerRef.current?.focus()
                    }
                  }}
                  aria-label={bi('Kode warna hex', 'Hex color code')}
                  placeholder="#15804D"
                  className="input-field min-h-[32px] h-8 py-1 px-2 text-xs font-mono-num uppercase w-full"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  commitDraft(draftHex)
                  setOpen(false)
                  triggerRef.current?.focus()
                }}
                className="btn btn-primary min-h-[32px] h-8 px-3 text-xs rounded-[8px] shrink-0"
              >
                {bi('Terapkan', 'Apply')}
              </button>
            </div>
            <div className="text-[11px] font-mono-num text-[var(--ink-muted)] flex items-center justify-between">
              <span>
                RGB({draftRgb.r}, {draftRgb.g}, {draftRgb.b})
              </span>
              <span>
                HSV({hsv.h}°, {hsv.s}%, {hsv.v}%)
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
