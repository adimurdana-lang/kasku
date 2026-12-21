interface RangeSliderProps {
  id: string
  label: string
  valueText: string
  min: number
  max: number
  step?: number
  value: number
  onChange: (value: number) => void
  subLeft?: string
  subRight?: string
}

export function RangeSlider({
  id,
  label,
  valueText,
  min,
  max,
  step = 1,
  value,
  onChange,
  subLeft,
  subRight,
}: RangeSliderProps) {
  const span = Math.max(1, max - min)
  const pct = Math.min(100, Math.max(0, ((value - min) / span) * 100))

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 text-xs">
        <label htmlFor={id} className="font-semibold text-[var(--ink-secondary)]">
          {label}
        </label>
        <span className="font-mono-num font-bold text-[var(--ink-primary)] money-val">
          {valueText}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="kasku-slider"
        style={{
          background: `linear-gradient(to right, var(--accent-primary) ${pct}%, var(--bg-seg-track) ${pct}%)`,
        }}
      />
      {(subLeft || subRight) && (
        <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)] font-mono-num">
          <span>{subLeft || ''}</span>
          <span>{subRight || ''}</span>
        </div>
      )}
    </div>
  )
}
