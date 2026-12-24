import { KasKuLogo } from './KasKuLogo'
import { usePreferences } from '../lib/preferences'

function buildSingleGearPath(teeth: number, outerR: number, rootR: number): string {
  const step = (Math.PI * 2) / teeth
  const pts: string[] = []
  for (let i = 0; i < teeth; i++) {
    const a0 = i * step
    const a1 = a0 + step * 0.2
    const a2 = a0 + step * 0.34
    const a3 = a0 + step * 0.66
    const a4 = a0 + step * 0.8
    const p0x = Math.cos(a0) * rootR
    const p0y = Math.sin(a0) * rootR
    const p1x = Math.cos(a1) * rootR
    const p1y = Math.sin(a1) * rootR
    const p2x = Math.cos(a2) * outerR
    const p2y = Math.sin(a2) * outerR
    const p3x = Math.cos(a3) * outerR
    const p3y = Math.sin(a3) * outerR
    const p4x = Math.cos(a4) * rootR
    const p4y = Math.sin(a4) * rootR
    pts.push(
      `${i === 0 ? 'M' : 'L'} ${p0x.toFixed(2)} ${p0y.toFixed(2)}`,
      `L ${p1x.toFixed(2)} ${p1y.toFixed(2)}`,
      `L ${p2x.toFixed(2)} ${p2y.toFixed(2)}`,
      `L ${p3x.toFixed(2)} ${p3y.toFixed(2)}`,
      `L ${p4x.toFixed(2)} ${p4y.toFixed(2)}`,
    )
  }
  pts.push('Z')
  return pts.join(' ')
}

const GEAR_PATH = buildSingleGearPath(8, 35.5, 30.2)

export function KasKuLoadingScreen() {
  const { bi } = usePreferences()

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="min-h-dvh w-full flex items-center justify-center px-6 text-[var(--ink-primary)] overflow-x-hidden"
      style={{ background: 'var(--bg-canvas-gradient)' }}
    >
      <div className="kasku-page-enter kasku-glass-chrome rounded-[28px] bg-[var(--glass-bg-strong)] border border-[var(--glass-border)] shadow-[var(--shadow-float),var(--glass-highlight)] px-10 py-8 flex flex-col items-center gap-4 text-center">
        {/* Single calm rotating precision gear framing the stationary KasKu emblem */}
        <div className="relative w-[78px] h-[78px] flex items-center justify-center">
          <svg
            width="78"
            height="78"
            viewBox="0 0 78 78"
            fill="none"
            aria-hidden="true"
            className="absolute inset-0"
          >
            <g transform="translate(39 39)">
              <g className="kasku-gear-cw">
                <path
                  d={GEAR_PATH}
                  fill="var(--accent-primary)"
                  fillOpacity="0.12"
                  stroke="var(--accent-primary)"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
                <circle
                  r="25"
                  fill="none"
                  stroke="var(--accent-primary)"
                  strokeOpacity="0.28"
                  strokeWidth="1"
                  strokeDasharray="3 4"
                />
              </g>
            </g>
          </svg>
          <div className="relative z-10 w-11 h-11 rounded-[13px] bg-[var(--bg-surface)] border border-[var(--glass-border-outer)] shadow-[var(--shadow-card)] flex items-center justify-center">
            <KasKuLogo size={30} />
          </div>
        </div>

        <div className="flex flex-col items-center gap-1">
          <span className="text-[18px] font-bold tracking-[-0.03em] text-[var(--ink-primary)]">
            KasKu
          </span>
          <span className="text-[13px] text-[var(--ink-secondary)]">
            {bi('Memuat KasKu...', 'Loading KasKu...')}
          </span>
        </div>

        <div className="h-1.5 w-36 rounded-full bg-[var(--bg-subtle)] overflow-hidden relative">
          <div
            className="kasku-boot-sweep h-full w-16 rounded-full"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, var(--accent-primary) 50%, transparent 100%)',
            }}
          />
        </div>
      </div>
    </div>
  )
}
