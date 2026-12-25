import { useEffect, useRef, useState } from 'react'

interface AnimatedMoneyProps {
  value: number
  format: (n: number) => string
  duration?: number
  decimals?: number
  className?: string
}

export function AnimatedMoney({
  value,
  format,
  duration = 320,
  decimals = 0,
  className = '',
}: AnimatedMoneyProps) {
  const [display, setDisplay] = useState(value)
  const prevRef = useRef(value)

  useEffect(() => {
    const startVal = prevRef.current
    const endVal = value
    if (startVal === endVal) {
      setDisplay(endVal)
      return
    }
    const skipMotion = (() => {
      try {
        return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
      } catch {
        return false
      }
    })()
    if (skipMotion || duration <= 0) {
      prevRef.current = endVal
      setDisplay(endVal)
      return
    }
    const factor = Math.pow(10, Math.max(0, decimals))
    const startTime = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration)
      const eased = t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)
      const raw = startVal + (endVal - startVal) * eased
      const next = t >= 1 ? endVal : Math.round(raw * factor) / factor
      setDisplay(next)
      if (t < 1) {
        raf = requestAnimationFrame(tick)
      } else {
        prevRef.current = endVal
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, duration, decimals])

  return <span className={className ? `tabular-nums ${className}` : 'tabular-nums'}>{format(display)}</span>
}

interface AnimatedNumberProps {
  value: number
  decimals?: number
  prefix?: string
  suffix?: string
  duration?: number
  className?: string
}

export function AnimatedNumber({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  duration = 320,
  className = '',
}: AnimatedNumberProps) {
  return (
    <AnimatedMoney
      value={value}
      decimals={decimals}
      duration={duration}
      className={className}
      format={(n) => `${prefix}${decimals > 0 ? n.toFixed(decimals) : Math.round(n).toString()}${suffix}`}
    />
  )
}
