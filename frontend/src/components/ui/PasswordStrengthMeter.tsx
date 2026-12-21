import { Check, Circle } from 'lucide-react'
import { usePreferences } from '../../lib/preferences'

export function evaluatePassword(pw: string) {
  const hasLen = pw.length >= 10
  const hasLower = /[a-z]/.test(pw)
  const hasUpper = /[A-Z]/.test(pw)
  const hasDigit = /\d/.test(pw)
  const hasSymbol = /[^A-Za-z0-9\s]/.test(pw)
  const classes = (hasLower ? 1 : 0) + (hasUpper ? 1 : 0) + (hasDigit ? 1 : 0) + (hasSymbol ? 1 : 0)
  const isStrongEnough = hasLen && classes >= 3
  let score = 0
  if (pw.length >= 6) score = 1
  if (hasLen && classes >= 2) score = 2
  if (hasLen && classes >= 3) score = 3
  if (pw.length >= 12 && classes === 4) score = 4
  return { hasLen, hasLower, hasUpper, hasDigitOrSymbol: hasDigit || hasSymbol, hasDigit, hasSymbol, classes, score, isStrongEnough }
}

export function PasswordStrengthMeter({ password }: { password: string }) {
  const { bi } = usePreferences()
  const info = evaluatePassword(password)
  const barColors = ['', 'var(--neg-bar)', 'var(--warn-bar)', 'var(--accent-primary)', 'var(--pos-bar)']
  const labels = [
    bi('Belum diisi', 'Empty'),
    bi('Lemah', 'Weak'),
    bi('Cukup', 'Fair'),
    bi('Kuat', 'Strong'),
    bi('Sangat Kuat', 'Very Strong'),
  ]

  const rules = [
    { ok: info.hasLen, text: bi('Min 10 karakter', '10+ chars') },
    { ok: info.hasUpper, text: bi('Huruf besar (A-Z)', 'Uppercase (A-Z)') },
    { ok: info.hasLower, text: bi('Huruf kecil (a-z)', 'Lowercase (a-z)') },
    { ok: info.hasDigit || info.hasSymbol, text: bi('Angka atau simbol', 'Number or symbol') },
  ]

  return (
    <div className="flex flex-col gap-2 pt-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex-1 grid grid-cols-4 gap-1.5" aria-hidden="true">
          {[1, 2, 3, 4].map((step) => (
            <div
              key={step}
              className="h-1.5 rounded-full bg-[var(--bar-track-bg)] overflow-hidden"
            >
              <div
                className="h-full rounded-full transition-[width,background-color] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{
                  width: info.score >= step ? '100%' : '0%',
                  backgroundColor: barColors[info.score] || 'transparent',
                }}
              />
            </div>
          ))}
        </div>
        <span
          className="text-[11px] font-semibold shrink-0 min-w-[72px] text-right"
          style={{ color: info.score > 0 ? barColors[info.score] : 'var(--ink-muted)' }}
        >
          {labels[info.score]}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-1">
        {rules.map((r) => (
          <div
            key={r.text}
            className={`inline-flex items-center gap-1.5 text-[11px] transition-colors ${
              r.ok ? 'text-[var(--pos-text)] font-medium' : 'text-[var(--ink-muted)]'
            }`}
          >
            {r.ok ? <Check size={12} aria-hidden="true" /> : <Circle size={10} aria-hidden="true" />}
            <span>{r.text}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
