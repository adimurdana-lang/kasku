import { useRef, type PointerEvent, type ReactNode } from 'react'

interface TiltCard3DProps {
  children: ReactNode
  className?: string
  wrapClassName?: string
  maxTilt?: number
  glare?: boolean
  rim?: boolean
  depthShadow?: boolean
  baseTransform?: string
}

export function TiltCard3D({
  children,
  className = '',
  wrapClassName = '',
  maxTilt = 6,
  glare = true,
  rim = true,
  depthShadow = true,
  baseTransform = '',
}: TiltCard3DProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const surfaceRef = useRef<HTMLDivElement>(null)
  const rafRef = useRef(0)

  const canTilt = () => {
    if (typeof window === 'undefined' || !window.matchMedia) return false
    const nav = navigator as Navigator & { deviceMemory?: number }
    const lowCpu = typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 4
    const lowMem = typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4
    if (lowCpu || lowMem) return false
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    return fine && !reduced
  }

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!canTilt()) return
    const el = surfaceRef.current
    const wrap = wrapRef.current
    if (!el || !wrap) return
    const rect = wrap.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return

    const px = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
    const py = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height))
    const nx = px * 2 - 1
    const ny = py * 2 - 1
    const rx = (0.5 - py) * maxTilt * 2
    const ry = (px - 0.5) * maxTilt * 2

    if (rafRef.current) window.cancelAnimationFrame(rafRef.current)
    rafRef.current = window.requestAnimationFrame(() => {
      el.dataset.tilting = 'true'
      wrap.style.setProperty('--px', nx.toFixed(3))
      wrap.style.setProperty('--py', ny.toFixed(3))
      el.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`)
      el.style.setProperty('--my', `${(py * 100).toFixed(1)}%`)
      el.style.setProperty('--rx', `${rx.toFixed(2)}deg`)
      el.style.setProperty('--ry', `${ry.toFixed(2)}deg`)
      const extra = baseTransform ? `${baseTransform} ` : ''
      el.style.transform = `${extra}rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`
    })
  }

  const handlePointerLeave = () => {
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current)
      rafRef.current = 0
    }
    const el = surfaceRef.current
    const wrap = wrapRef.current
    if (!el || !wrap) return
    delete el.dataset.tilting
    wrap.style.setProperty('--px', '0')
    wrap.style.setProperty('--py', '0')
    el.style.transform = baseTransform || ''
  }

  return (
    <div
      ref={wrapRef}
      className={`kasku-3d-wrap ${wrapClassName}`}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      {depthShadow && <span aria-hidden="true" className={`kasku-3d-shadow ${className.includes('rounded-') ? '' : 'rounded-[22px]'}`} />}
      <div
        ref={surfaceRef}
        className={`kasku-3d-surface ${className}`}
        style={baseTransform ? { transform: baseTransform } : undefined}
      >
        {(glare || rim) && (
          <div aria-hidden="true" className="kasku-3d-bg-clip">
            {glare && <span className="kasku-3d-glare" />}
            {rim && <span className="kasku-3d-rim" />}
          </div>
        )}
        {children}
      </div>
    </div>
  )
}
