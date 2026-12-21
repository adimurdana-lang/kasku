import { useEffect, useMemo, useState } from 'react'
import { KasKuLogo } from './KasKuLogo'
import { usePreferences } from '../lib/preferences'

function buildGearPath(
  teeth: number,
  outerR: number,
  rootR: number,
  phaseOffset = 0,
): string {
  const step = (Math.PI * 2) / teeth
  const pts: string[] = []
  for (let i = 0; i < teeth; i++) {
    const a0 = phaseOffset + i * step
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
    if (i === 0) pts.push(`M ${p0x.toFixed(2)} ${p0y.toFixed(2)}`)
    else pts.push(`L ${p0x.toFixed(2)} ${p0y.toFixed(2)}`)
    pts.push(
      `L ${p1x.toFixed(2)} ${p1y.toFixed(2)}`,
      `L ${p2x.toFixed(2)} ${p2y.toFixed(2)}`,
      `L ${p3x.toFixed(2)} ${p3y.toFixed(2)}`,
      `L ${p4x.toFixed(2)} ${p4y.toFixed(2)}`,
    )
  }
  pts.push('Z')
  return pts.join(' ')
}

const BOOT_BARS = [
  { h: '48%', color: 'var(--accent-mint-vivid)', delay: '0ms' },
  { h: '76%', color: 'var(--accent-cobalt)', delay: '140ms' },
  { h: '60%', color: 'var(--accent-mint-vivid)', delay: '280ms' },
  { h: '94%', color: 'var(--accent-primary)', delay: '420ms' },
  { h: '68%', color: 'var(--accent-cobalt)', delay: '560ms' },
  { h: '84%', color: 'var(--accent-mint-vivid)', delay: '700ms' },
]

export function KasKuLoadingScreen() {
  const { bi } = usePreferences()
  const [stepIdx, setStepIdx] = useState(0)

  const statusLines = useMemo(
    () => [
      bi('Menyiapkan ruang kas...', 'Preparing your workspace...'),
      bi('Menyinkronkan dompet & 4 pos...', 'Syncing wallets & 4 buckets...'),
      bi('Menghitung arus kas bulan ini...', 'Calculating monthly cashflow...'),
    ],
    [bi],
  )

  useEffect(() => {
    const id = window.setInterval(() => {
      setStepIdx((prev) => (prev + 1) % statusLines.length)
    }, 1600)
    return () => window.clearInterval(id)
  }, [statusLines.length])

  const gearData = useMemo(() => {
    const mod = 2.5
    const t1 = 10
    const t2 = 8
    const r1 = (mod * t1) / 2
    const r2 = (mod * t2) / 2
    const dist = r1 + r2
    const angle = -0.32
    const cx1 = 30
    const cy1 = 32
    const cx2 = cx1 + dist * Math.cos(angle)
    const cy2 = cy1 + dist * Math.sin(angle)
    return {
      cx1,
      cy1,
      cx2,
      cy2,
      p1: buildGearPath(t1, r1 + 0.85 * mod, r1 - 1.05 * mod, angle),
      p2: buildGearPath(
        t2,
        r2 + 0.85 * mod,
        r2 - 1.05 * mod,
        angle + Math.PI + Math.PI / t2,
      ),
    }
  }, [])

  const buckets = [
    { label: bi('Wajib', 'Needs'), color: 'var(--accent-mint-vivid)', width: '74%', delay: '0ms' },
    { label: bi('Tabung', 'Save'), color: 'var(--accent-cobalt)', width: '62%', delay: '180ms' },
    { label: bi('Belajar', 'Learn'), color: 'var(--pos-bar)', width: '48%', delay: '360ms' },
    { label: bi('Hedon', 'Wants'), color: 'var(--warn-bar)', width: '56%', delay: '540ms' },
  ]

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="min-h-dvh w-full flex items-center justify-center px-4 py-8 text-[var(--ink-primary)] overflow-x-hidden"
      style={{ background: 'var(--bg-canvas-gradient)' }}
    >
      <div className="kasku-page-enter max-w-[540px] w-full flex flex-col items-center gap-6">
        {/* Brand + Interlocking Dual Spinning Gears Header */}
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex items-center justify-center gap-3">
            <div className="relative flex items-center justify-center w-12 h-12 rounded-[14px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-[var(--shadow-card)]">
              <KasKuLogo size={34} />
            </div>

            <svg
              width="78"
              height="54"
              viewBox="0 0 78 54"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <g transform={`translate(${gearData.cx1} ${gearData.cy1})`}>
                <g className="kasku-gear-cw">
                  <path
                    d={gearData.p1}
                    fill="var(--accent-primary)"
                    fillOpacity="0.18"
                    stroke="var(--accent-primary)"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                  />
                  <circle
                    r="5.2"
                    fill="var(--bg-surface)"
                    stroke="var(--accent-primary)"
                    strokeWidth="1.8"
                  />
                  <circle r="2" fill="var(--accent-primary)" />
                </g>
              </g>
              <g transform={`translate(${gearData.cx2} ${gearData.cy2})`}>
                <g className="kasku-gear-ccw">
                  <path
                    d={gearData.p2}
                    fill="var(--accent-cobalt)"
                    fillOpacity="0.18"
                    stroke="var(--accent-cobalt)"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                  />
                  <circle
                    r="4.1"
                    fill="var(--bg-surface)"
                    stroke="var(--accent-cobalt)"
                    strokeWidth="1.7"
                  />
                  <circle r="1.6" fill="var(--accent-cobalt)" />
                </g>
              </g>
            </svg>
          </div>

          <div className="flex flex-col items-center gap-1">
            <span className="text-[20px] font-bold tracking-[-0.03em] text-[var(--ink-primary)]">
              KasKu
            </span>
            <p className="text-[13px] font-medium text-[var(--ink-secondary)] min-h-[20px] m-0">
              {statusLines[stepIdx]}
            </p>
          </div>

          <div className="h-1.5 w-48 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] overflow-hidden relative">
            <div
              className="kasku-boot-sweep h-full w-20 rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, var(--accent-mint-vivid) 45%, var(--accent-primary) 75%, transparent 100%)',
              }}
            />
          </div>
        </div>

        {/* Animated Mini KasKu Web Overview Preview */}
        <div
          aria-hidden="true"
          className="surface-card w-full rounded-[20px] p-3.5 sm:p-4 overflow-hidden flex flex-col gap-3"
        >
          {/* Mini Chrome Top Bar */}
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-hairline)]">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex items-center gap-1 shrink-0">
                <span className="w-2 h-2 rounded-full bg-[var(--neg-bar)]/75" />
                <span className="w-2 h-2 rounded-full bg-[var(--warn-bar)]/80" />
                <span className="w-2 h-2 rounded-full bg-[var(--pos-bar)]/80" />
              </div>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[10.5px] font-semibold text-[var(--ink-primary)]">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-mint-dot)]" />
                Overview
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="h-4 w-12 rounded-full bg-[var(--bg-subtle)] relative overflow-hidden">
                <span className="kasku-boot-sweep absolute inset-0 w-8 bg-gradient-to-r from-transparent via-[var(--ink-primary)]/10 to-transparent" />
              </span>
              <span className="h-4 w-8 rounded-full bg-[var(--nav-active-bg)]/85" />
            </div>
          </div>

          {/* Mini App Body */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            {/* Mini Sidebar (Desktop/Tablet) */}
            <div className="hidden sm:flex sm:col-span-3 flex-col gap-2 pr-2.5 border-r border-[var(--border-hairline)]">
              <div className="h-6 rounded-full bg-[var(--nav-active-bg)] text-[var(--nav-active-text)] px-2.5 flex items-center text-[10px] font-semibold">
                Overview
              </div>
              {[
                bi('Keuangan', 'Finance'),
                bi('Rencana', 'Planning'),
                bi('Alat', 'Tools'),
              ].map((label, i) => (
                <div
                  key={label}
                  className="h-6 rounded-full px-2 flex items-center gap-1.5 text-[10px] font-medium text-[var(--ink-muted)] bg-[var(--bg-subtle)]/55 relative overflow-hidden"
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{
                      background:
                        i === 0
                          ? 'var(--accent-mint-vivid)'
                          : i === 1
                          ? 'var(--accent-cobalt)'
                          : 'var(--ink-muted)',
                    }}
                  />
                  <span className="truncate">{label}</span>
                  <span
                    className="kasku-boot-sweep absolute inset-0 w-10 bg-gradient-to-r from-transparent via-[var(--ink-primary)]/8 to-transparent"
                    style={{ animationDelay: `${i * 220}ms` }}
                  />
                </div>
              ))}
            </div>

            {/* Mini Overview Content */}
            <div className="sm:col-span-9 flex flex-col gap-2.5">
              {/* Row 1: Hero Total Saldo + Income/Expense Sparklines */}
              <div className="grid grid-cols-12 gap-2.5">
                <div className="col-span-7 bg-[var(--bg-shell)] border border-[var(--border-hairline)] rounded-[14px] p-3 flex flex-col justify-between gap-2.5">
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[10px] font-medium text-[var(--ink-muted)]">
                      {bi('Total Saldo', 'Total Balance')}
                    </span>
                    <div className="h-5 w-4/5 rounded-[6px] bg-[var(--bg-subtle-hover)] relative overflow-hidden">
                      <span className="kasku-boot-sweep absolute inset-0 w-14 bg-gradient-to-r from-transparent via-[var(--accent-mint-vivid)]/28 to-transparent" />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[var(--accent-mint-dot)] shrink-0" />
                      <span className="h-2 w-2/3 rounded-full bg-[var(--bg-subtle-hover)]" />
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="px-2 py-0.5 rounded-full text-[9.5px] font-semibold bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]">
                      + {bi('Catat', 'Add')}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[9.5px] font-medium bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
                      Transfer
                    </span>
                    <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-[9.5px] font-medium bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
                      Check-in
                    </span>
                  </div>
                </div>

                <div className="col-span-5 flex flex-col gap-2">
                  {/* Mini Income Sparkline */}
                  <div className="flex-1 bg-[var(--bg-shell)] border border-[var(--border-hairline)] rounded-[12px] p-2.5 flex flex-col justify-between gap-1">
                    <span className="text-[9.5px] font-medium text-[var(--ink-muted)]">
                      {bi('Masuk', 'Income')}
                    </span>
                    <svg viewBox="0 0 80 22" className="w-full h-5 overflow-visible">
                      <path
                        d="M 2 18 L 22 15 L 38 16 L 56 8 L 78 4"
                        fill="none"
                        stroke="#2EC37C"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="kasku-boot-curve"
                      />
                    </svg>
                  </div>

                  {/* Mini Expense Sparkline */}
                  <div className="flex-1 bg-[var(--bg-shell)] border border-[var(--border-hairline)] rounded-[12px] p-2.5 flex flex-col justify-between gap-1">
                    <span className="text-[9.5px] font-medium text-[var(--ink-muted)]">
                      {bi('Keluar', 'Spend')}
                    </span>
                    <svg viewBox="0 0 80 22" className="w-full h-5 overflow-visible">
                      <path
                        d="M 2 6 L 20 11 L 40 9 L 58 15 L 78 13"
                        fill="none"
                        stroke="#E55A66"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="kasku-boot-curve"
                        style={{ animationDelay: '320ms' }}
                      />
                    </svg>
                  </div>
                </div>
              </div>

              {/* Row 2: Mini Arus Kas Bars + 4 Pos Progress */}
              <div className="grid grid-cols-12 gap-2.5">
                <div className="col-span-6 bg-[var(--bg-shell)] border border-[var(--border-hairline)] rounded-[14px] p-3 flex flex-col justify-between gap-2">
                  <span className="text-[10px] font-semibold text-[var(--ink-secondary)]">
                    {bi('Arus Kas', 'Cashflow')}
                  </span>
                  <div className="h-14 flex items-end justify-between gap-1.5 px-0.5">
                    {BOOT_BARS.map((bar, idx) => (
                      <span
                        key={idx}
                        className="kasku-boot-bar flex-1 rounded-t-[5px] rounded-b-[2px]"
                        style={{
                          height: bar.h,
                          backgroundColor: bar.color,
                          animationDelay: bar.delay,
                        }}
                      />
                    ))}
                  </div>
                </div>

                <div className="col-span-6 bg-[var(--bg-shell)] border border-[var(--border-hairline)] rounded-[14px] p-3 flex flex-col justify-between gap-1.5">
                  <span className="text-[10px] font-semibold text-[var(--ink-secondary)]">
                    {bi('4 Pos', '4 Buckets')}
                  </span>
                  <div className="flex flex-col gap-1.5">
                    {buckets.map((b) => (
                      <div key={b.label} className="flex items-center gap-2">
                        <span className="text-[9.5px] font-medium text-[var(--ink-muted)] w-10 shrink-0 truncate">
                          {b.label}
                        </span>
                        <span className="flex-1 h-1.5 rounded-full bg-[var(--bar-track-bg)] overflow-hidden">
                          <span
                            className="kasku-boot-fill block h-full rounded-full"
                            style={{
                              width: b.width,
                              backgroundColor: b.color,
                              animationDelay: b.delay,
                            }}
                          />
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
