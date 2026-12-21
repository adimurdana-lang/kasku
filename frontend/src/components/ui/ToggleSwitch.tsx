interface ToggleSwitchProps {
  id?: string
  checked: boolean
  onChange: (next: boolean) => void
  label?: string
  description?: string
  disabled?: boolean
  size?: 'sm' | 'md'
}

export function ToggleSwitch({
  id,
  checked,
  onChange,
  label,
  description,
  disabled = false,
  size = 'md',
}: ToggleSwitchProps) {
  const trackCls = size === 'sm' ? 'w-9 h-5' : 'w-11 h-6'
  const thumbCls = size === 'sm' ? 'w-4 h-4' : 'w-[18px] h-[18px]'
  const shiftCls = size === 'sm'
    ? checked ? 'translate-x-[18px]' : 'translate-x-[2px]'
    : checked ? 'translate-x-[23px]' : 'translate-x-[3px]'

  const toggleBtn = (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={!label ? 'Toggle' : undefined}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex items-center shrink-0 rounded-full border-0 p-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${trackCls} ${
        checked ? 'bg-[var(--accent-primary)]' : 'bg-[var(--border-strong)]'
      }`}
    >
      <span
        aria-hidden="true"
        className={`block rounded-full bg-white shadow-[0_1px_4px_rgba(16,25,33,0.22)] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${thumbCls} ${shiftCls}`}
      />
    </button>
  )

  if (!label && !description) return toggleBtn

  return (
    <div className={`flex ${description ? 'items-start' : 'items-center'} justify-between gap-3`}>
      <div
        className={`min-w-0 flex-1 ${disabled ? 'opacity-60' : 'cursor-pointer'}`}
        onClick={() => !disabled && onChange(!checked)}
      >
        {label && (
          <div className="text-[13px] font-semibold text-[var(--ink-primary)] leading-snug">
            {label}
          </div>
        )}
        {description && (
          <div className="text-xs text-[var(--ink-muted)] mt-0.5 leading-relaxed">
            {description}
          </div>
        )}
      </div>
      <div className={`${description ? 'pt-0.5' : ''} shrink-0 flex items-center`}>{toggleBtn}</div>
    </div>
  )
}
