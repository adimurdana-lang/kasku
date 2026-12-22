import { useEffect, useRef, useState } from 'react'

interface AnimatedMoneyProps {
  value: number
  format: (n: number) => string
}

export function AnimatedMoney({ value, format }: AnimatedMoneyProps) {
  const [display, setDisplay] = useState(value)
  const prevRef = useRef(value)

  useEffect(() => {
    const startVal = prevRef.current
    const endVal = value
    if (startVal === endVal) {
      setDisplay(endVal)
      return
    }
    const reduced = (() => {
      try {
        return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
      } catch {
        return false
      }
    })()
    if (reduced) {
      prevRef.current = endVal
      setDisplay(endVal)
      return
    }
    const duration = 280
    const startTime = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      const next = Math.round(startVal + (endVal - startVal) * eased)
      setDisplay(next)
      if (t < 1) {
        raf = requestAnimationFrame(tick)
      } else {
        prevRef.current = endVal
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value])

  return <>{format(display)}</>
}
