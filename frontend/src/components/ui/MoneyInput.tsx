import { useLayoutEffect, useRef, type ChangeEvent, type FocusEvent } from 'react'
import { currencyDecimals } from '../../lib/format'

export interface MoneyInputProps {
  id?: string
  value: string
  onChange: (raw: string) => void
  currency?: string
  allowNegative?: boolean
  placeholder?: string
  className?: string
  disabled?: boolean
  required?: boolean
  autoFocus?: boolean
  ariaLabel?: string
  onBlur?: (e: FocusEvent<HTMLInputElement>) => void
}

function addDots(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

function addCommas(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

function formatDisplay(raw: string, dec: number, allowNegative: boolean): string {
  if (!raw) return ''
  const s = String(raw).trim()
  if (!s) return ''
  if (allowNegative && s === '-') return '-'

  const isNeg = allowNegative && s.startsWith('-')
  if (dec === 0) {
    const digits = s.replace(/[^\d]/g, '')
    if (!digits) return isNeg ? '-' : ''
    // Remove redundant leading zeros except a single "0"
    const normalized = digits.replace(/^0+(?=\d)/, '')
    return `${isNeg ? '-' : ''}${addDots(normalized)}`
  }

  // Decimal currency (USD/EUR/SGD etc.)
  const cleaned = s.replace(/,/g, '').replace(/[^\d.]/g, '')
  const dotIdx = cleaned.indexOf('.')
  if (dotIdx === -1) {
    const intPart = cleaned.replace(/^0+(?=\d)/, '')
    return intPart ? `${isNeg ? '-' : ''}${addCommas(intPart)}` : isNeg ? '-' : ''
  }
  const intRaw = cleaned.slice(0, dotIdx).replace(/^0+(?=\d)/, '') || '0'
  const fracRaw = cleaned
    .slice(dotIdx + 1)
    .replace(/\./g, '')
    .slice(0, dec)
  return `${isNeg ? '-' : ''}${addCommas(intRaw)}.${fracRaw}`
}

function parseRawFromInput(inputVal: string, dec: number, allowNegative: boolean): string {
  const trimmed = inputVal.trim()
  if (!trimmed) return ''
  const isNeg = allowNegative && trimmed.startsWith('-')
  if (dec === 0) {
    const digits = trimmed.replace(/[^\d]/g, '')
    if (!digits) return isNeg ? '-' : ''
    const normalized = digits.replace(/^0+(?=\d)/, '')
    return `${isNeg ? '-' : ''}${normalized}`
  }

  const noCommas = trimmed.replace(/,/g, '').replace(/[^\d.]/g, '')
  const dotIdx = noCommas.indexOf('.')
  if (dotIdx === -1) {
    const intPart = noCommas.replace(/^0+(?=\d)/, '')
    return intPart ? `${isNeg ? '-' : ''}${intPart}` : isNeg ? '-' : ''
  }
  const intRaw = noCommas.slice(0, dotIdx).replace(/^0+(?=\d)/, '') || '0'
  const fracRaw = noCommas
    .slice(dotIdx + 1)
    .replace(/\./g, '')
    .slice(0, dec)
  return `${isNeg ? '-' : ''}${intRaw}.${fracRaw}`
}

function countDigitsBefore(str: string, idx: number, includeDot: boolean): number {
  let count = 0
  const lim = Math.min(str.length, Math.max(0, idx))
  for (let i = 0; i < lim; i++) {
    const ch = str[i]
    if ((ch >= '0' && ch <= '9') || (includeDot && ch === '.')) {
      count++
    }
  }
  return count
}

function findPosAfterDigits(str: string, target: number, includeDot: boolean): number {
  if (target <= 0) return str.startsWith('-') ? 1 : 0
  let count = 0
  for (let i = 0; i < str.length; i++) {
    const ch = str[i]
    if ((ch >= '0' && ch <= '9') || (includeDot && ch === '.')) {
      count++
      if (count >= target) return i + 1
    }
  }
  return str.length
}

export function MoneyInput({
  id,
  value,
  onChange,
  currency = 'IDR',
  allowNegative = false,
  placeholder,
  className = 'input-field font-mono-num',
  disabled,
  required,
  autoFocus,
  ariaLabel,
  onBlur,
}: MoneyInputProps) {
  const dec = currencyDecimals(currency)
  const inputRef = useRef<HTMLInputElement>(null)
  const pendingCaretRef = useRef<number | null>(null)
  const displayValue = formatDisplay(value, dec, allowNegative)

  useLayoutEffect(() => {
    const el = inputRef.current
    const targetDigits = pendingCaretRef.current
    if (!el || targetDigits === null) return
    pendingCaretRef.current = null
    if (document.activeElement !== el) return
    const nextPos = findPosAfterDigits(displayValue, targetDigits, dec > 0)
    try {
      el.setSelectionRange(nextPos, nextPos)
    } catch {
      /* ignore */
    }
  }, [displayValue, dec])

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const el = e.target
    const typed = el.value
    const caret = el.selectionStart ?? typed.length
    pendingCaretRef.current = countDigitsBefore(typed, caret, dec > 0)
    const raw = parseRawFromInput(typed, dec, allowNegative)
    onChange(raw)
  }

  return (
    <input
      ref={inputRef}
      id={id}
      type="text"
      inputMode={dec === 0 ? 'numeric' : 'decimal'}
      autoComplete="off"
      value={displayValue}
      onChange={handleChange}
      onBlur={onBlur}
      placeholder={placeholder}
      className={className}
      disabled={disabled}
      required={required}
      autoFocus={autoFocus}
      aria-label={ariaLabel}
    />
  )
}
