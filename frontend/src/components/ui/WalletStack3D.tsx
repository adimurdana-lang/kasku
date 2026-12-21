import { useCallback, useEffect, useRef, useState, type TouchEvent } from 'react'
import { ChevronRight, Layers, LayoutGrid, Percent, ShieldCheck } from 'lucide-react'
import type { Account } from '../../types'
import { formatMoney, localizeAccountName, localizeAccountType } from '../../lib/format'
import { usePreferences } from '../../lib/preferences'
import { KasKuLogo } from '../KasKuLogo'
import { TiltCard3D } from './TiltCard3D'

export function EmvChipSvg({ tone = 'gold' }: { tone?: 'gold' | 'silver' | 'emerald' }) {
  const gradId = `emv-${tone}`
  const stops =
    tone === 'gold'
      ? ['#F6E2A1', '#D9B15F', '#A37A2D']
      : tone === 'emerald'
      ? ['#B9F6D0', '#30D086', '#15804D']
      : ['#F1F5F9', '#CBD5E1', '#64748B']
  return (
    <svg width="36" height="26" viewBox="0 0 36 26" fill="none" aria-hidden="true" className="shrink-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.28)]">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="36" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={stops[0]} />
          <stop offset="52%" stopColor={stops[1]} />
          <stop offset="100%" stopColor={stops[2]} />
        </linearGradient>
      </defs>
      <rect x="0.75" y="0.75" width="34.5" height="24.5" rx="5" fill={`url(#${gradId})`} stroke="rgba(0,0,0,0.24)" strokeWidth="1" />
      <path d="M12 1v24M24 1v24M1 9h11M24 9h11M1 17h11M24 17h11" stroke="rgba(0,0,0,0.28)" strokeWidth="1" />
      <rect x="12" y="9" width="12" height="8" rx="1.5" stroke="rgba(0,0,0,0.32)" strokeWidth="1" fill="none" />
    </svg>
  )
}

export function ContactlessSvg({ dark = false }: { dark?: boolean }) {
  const stroke = dark ? 'rgba(14,15,18,0.55)' : 'rgba(255,255,255,0.62)'
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
      <path d="M8.5 8.5a5 5 0 0 1 0 7" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
      <path d="M12 6a8.5 8.5 0 0 1 0 12" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
      <path d="M15.5 3.5a12 12 0 0 1 0 17" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

interface VaultCard3DProps {
  liquidCashMinor: number
  activeAccountsCount: number
  paylaterPct: number
  dailyPendingCount: number
  currency: string
  onClick: () => void
}

export function VaultCard3D({
  liquidCashMinor,
  activeAccountsCount,
  paylaterPct,
  dailyPendingCount,
  currency,
  onClick,
}: VaultCard3DProps) {
  const { lang, bi } = usePreferences()
  return (
    <TiltCard3D maxTilt={7} className="rounded-[22px] pt-2.5" wrapClassName="pt-2">
      {/* Recessed physical emerald card layer peeking out behind obsidian card */}
      <span aria-hidden="true" className="kasku-vault-back" />

      <button
        type="button"
        onClick={onClick}
        className="w-full relative text-left card-obsidian rounded-[22px] p-5 sm:p-6 flex flex-col justify-between gap-5 cursor-pointer border border-white/12 [transform-style:preserve-3d]"
        style={{
          background:
            'radial-gradient(ellipse 68% 72% at 92% 100%, rgba(46, 195, 124, 0.28) 0%, transparent 66%), radial-gradient(ellipse 46% 42% at 10% 0%, rgba(255, 255, 255, 0.08) 0%, transparent 68%), linear-gradient(155deg, #171D20 0%, #0D0F12 100%)',
        }}
      >
        <div className="kasku-3d-z2 flex items-center justify-between gap-2 relative z-10">
          <div className="flex items-center gap-2.5">
            <KasKuLogo size={28} />
            <span className="text-[13px] font-bold text-white/95 tracking-[-0.01em]">
              KasKu Vault
            </span>
          </div>
          <span
            className={`text-[11px] font-semibold px-2.5 py-1 rounded-full shadow-[0_6px_14px_rgba(0,0,0,0.3)] ${
              paylaterPct > 10
                ? 'bg-[#D94E5A]/30 text-[#FDA4AF] border border-[#D94E5A]/45'
                : 'bg-[#2EC37C]/22 text-[#86EFAC] border border-[#2EC37C]/40'
            }`}
          >
            {paylaterPct > 10
              ? `PayLater ${paylaterPct.toFixed(0)}%`
              : bi('PayLater Aman', 'PayLater Safe')}
          </span>
        </div>

        <div className="kasku-3d-z1 flex items-center justify-between gap-3 relative z-10">
          <div className="flex items-center gap-2.5">
            <EmvChipSvg tone="gold" />
            <ContactlessSvg />
          </div>
          <span className="text-[11px] font-mono-num font-semibold tracking-[0.16em] text-white/45">
            •••• {String(activeAccountsCount).padStart(2, '0')} {currency}
          </span>
        </div>

        <div className="kasku-3d-z3 relative z-10 pl-3 sm:pl-4">
          <div className="text-[11.5px] text-white/65">
            {bi(`Kas cair di ${activeAccountsCount} dompet aktif`, `Liquid cash across ${activeAccountsCount} active wallet(s)`)}
          </div>
          <div className="text-[26px] sm:text-[28px] font-bold font-mono-num text-white tracking-[-0.03em] mt-1 money-val drop-shadow-[0_6px_16px_rgba(0,0,0,0.45)]">
            {formatMoney(liquidCashMinor, currency, lang)}
          </div>
        </div>

        <div className="kasku-3d-z1 flex items-center justify-between gap-3 pt-3 border-t border-white/10 text-[12px] relative z-10">
          <span className="inline-flex items-center gap-1.5 text-white/80">
            <ShieldCheck size={14} className="text-[#30D086]" aria-hidden="true" />
            <span>
              {dailyPendingCount > 0
                ? bi(`${dailyPendingCount} fokus hari ini`, `${dailyPendingCount} focus today`)
                : bi('Semua fokus beres', 'All focus done')}
            </span>
          </span>
          <span className="inline-flex items-center gap-1 text-[#30D086] font-semibold">
            {bi('Lihat dompet', 'View wallets')}
            <ChevronRight size={14} aria-hidden="true" />
          </span>
        </div>
      </button>
    </TiltCard3D>
  )
}

interface WalletDeck3DProps {
  accounts: Account[]
  onManage: () => void
}

export function getWalletCardStyle(idx: number) {
  const palette = [
    {
      bg: 'radial-gradient(ellipse 68% 68% at 96% 100%, rgba(46, 195, 124, 0.28) 0%, transparent 66%), linear-gradient(155deg, #171D20 0%, #0D0F12 100%)',
      dark: true,
      chip: 'gold' as const,
      border: 'border-white/14',
    },
    {
      bg: 'radial-gradient(ellipse 75% 70% at 88% 100%, rgba(46, 195, 124, 0.26) 0%, transparent 72%), linear-gradient(155deg, #153D2C 0%, #0C231A 100%)',
      dark: true,
      chip: 'emerald' as const,
      border: 'border-[#30D086]/32',
    },
    {
      bg: 'linear-gradient(155deg, #FFFFFF 34%, #E6F8EE 86%, #D7F3E4 100%)',
      dark: false,
      chip: 'silver' as const,
      border: 'border-[#22A055]/24',
    },
    {
      bg: 'linear-gradient(155deg, #FFFFFF 34%, #EEF2FF 86%, #DDE6FF 100%)',
      dark: false,
      chip: 'silver' as const,
      border: 'border-[#476EF2]/22',
    },
  ]
  return palette[idx % palette.length]
}

const getCardStyle = getWalletCardStyle

export function WalletDeck3D({ accounts, onManage }: WalletDeck3DProps) {
  const { lang, bi } = usePreferences()
  const [viewMode, setViewMode] = useState<'stack' | 'grid'>('stack')
  const [activeIdx, setActiveIdx] = useState(0)
  const [tossingIdx, setTossingIdx] = useState<number | null>(null)
  const [tossPhase, setTossPhase] = useState<'idle' | 'lift' | 'tuck'>('idle')
  const [dragY, setDragY] = useState(0)
  const touchStartYRef = useRef<number | null>(null)
  const timersRef = useRef<number[]>([])

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id)
    timersRef.current = []
  }, [])

  useEffect(() => clearTimers, [clearTimers])

  const safeIdx = accounts.length > 0 ? activeIdx % accounts.length : 0

  const cycleTo = useCallback(
    (targetIdx?: number) => {
      if (accounts.length < 2 || tossPhase !== 'idle') return
      const current = safeIdx
      const next =
        typeof targetIdx === 'number'
          ? (targetIdx + accounts.length) % accounts.length
          : (current + 1) % accounts.length
      if (next === current) return

      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      if (reduced) {
        setActiveIdx(next)
        return
      }

      clearTimers()
      setDragY(0)
      setTossingIdx(current)
      setTossPhase('lift')

      // Advance index quickly so the next card glides forward while the tossed card peaks above
      const t1 = window.setTimeout(() => {
        setActiveIdx(next)
        setTossPhase('tuck')
      }, 210)
      const t2 = window.setTimeout(() => {
        setTossingIdx(null)
        setTossPhase('idle')
      }, 480)
      timersRef.current.push(t1, t2)
    },
    [accounts.length, safeIdx, tossPhase, clearTimers],
  )

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (accounts.length < 2 || tossPhase !== 'idle') return
    touchStartYRef.current = e.touches[0]?.clientY ?? null
  }

  const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    if (touchStartYRef.current === null || tossPhase !== 'idle') return
    const dy = (e.touches[0]?.clientY ?? touchStartYRef.current) - touchStartYRef.current
    if (dy < 0) {
      setDragY(Math.max(-90, dy * 0.72))
    } else {
      setDragY(Math.min(18, dy * 0.2))
    }
  }

  const handleTouchEnd = () => {
    if (touchStartYRef.current === null) return
    touchStartYRef.current = null
    if (dragY <= -34) {
      cycleTo()
    } else {
      setDragY(0)
    }
  }

  return (
    <section data-tour="wallet-deck-3d" className="lg:col-span-7 surface-card p-5 sm:p-6 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h3 className="text-[16px] font-bold text-[var(--ink-primary)] m-0">
            {bi('Kartu Dompet Aktif', 'Active Wallet Deck')}
          </h3>
          <p className="text-xs text-[var(--ink-muted)] m-0 mt-0.5">
            {accounts.length >= 2 && viewMode === 'stack'
              ? bi('Geser ke atas atau ketuk kartu untuk ganti.', 'Swipe up or tap a card to switch.')
              : bi('Arahkan kursor untuk efek kedalaman multi-lapis.', 'Hover cards for multi-layer 3D depth.')}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {accounts.length >= 2 && (
            <div className="seg-group rounded-full p-[3px]" role="group" aria-label={bi('Tampilan dompet', 'Wallet deck view')}>
              <button
                type="button"
                aria-pressed={viewMode === 'stack'}
                onClick={() => setViewMode('stack')}
                className="seg-btn rounded-full inline-flex items-center gap-1 px-2.5"
              >
                <Layers size={12} aria-hidden="true" />
                <span>{bi('Tumpuk', 'Stack')}</span>
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'grid'}
                onClick={() => setViewMode('grid')}
                className="seg-btn rounded-full inline-flex items-center gap-1 px-2.5"
              >
                <LayoutGrid size={12} aria-hidden="true" />
                <span>Grid</span>
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={onManage}
            className="btn btn-secondary rounded-full min-h-[34px] text-xs px-3.5"
          >
            {bi('Kelola Dompet', 'Manage')}
          </button>
        </div>
      </div>

      {accounts.length === 0 ? (
        <p className="text-xs text-[var(--ink-muted)] m-0 py-6 text-center">
          {bi('Belum ada dompet aktif.', 'No active wallets yet.')}
        </p>
      ) : viewMode === 'stack' && accounts.length >= 2 ? (
        <div className="flex flex-col gap-4 pt-2">
          {/* Interactive 3D Swipe-Up Card Deck Stage */}
          <div
            className="relative mx-auto w-full max-w-[420px] h-[250px] sm:h-[262px] [perspective:1200px] pt-3"
            aria-label={bi('Tumpukan kartu dompet 3D', '3D stacked wallet cards')}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={handleTouchEnd}
          >
            {accounts.map((acc, i) => {
              const offset = (i - safeIdx + accounts.length) % accounts.length
              const isTossing = tossingIdx === i
              const isLifting = isTossing && tossPhase === 'lift'
              const isTucking = isTossing && tossPhase === 'tuck'
              const isFront = offset === 0 && !isLifting
              const hiddenDepth = offset > 3 && !isTossing
              const st = getCardStyle(i)
              const hasInterest = Number(acc.interest_rate_pa || 0) > 0

              let translateY = hiddenDepth ? 36 : offset * 14
              let translateZ = hiddenDepth ? -120 : -offset * 34
              let scale = hiddenDepth ? 0.84 : 1 - offset * 0.045
              let rotateX = isFront ? 0 : Math.min(8, offset * 2.5)
              let rotateZ = isFront ? 0 : (offset % 2 === 1 ? -1.8 : 1.8) * Math.min(2, offset * 0.7)
              let zIndex = accounts.length - offset
              let opacity = hiddenDepth ? 0 : isFront ? 1 : Math.max(0.55, 1 - offset * 0.16)
              let transition =
                dragY !== 0 && isFront
                  ? 'none'
                  : 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease'

              if (isFront && dragY !== 0) {
                translateY = dragY
                rotateX = Math.max(-8, dragY * -0.06)
                scale = 1 - Math.abs(dragY) * 0.0005
              }

              if (isLifting) {
                translateY = -88
                translateZ = 42
                scale = 0.96
                rotateX = 9
                rotateZ = -2.2
                zIndex = accounts.length + 5
                opacity = 0.96
                transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease'
              } else if (isTucking) {
                translateY = Math.min(3, accounts.length - 1) * 14 + 4
                translateZ = -Math.min(3, accounts.length - 1) * 34 - 8
                scale = Math.max(0.84, 1 - Math.min(3, accounts.length - 1) * 0.045)
                rotateX = 4
                rotateZ = 1.6
                zIndex = 1
                opacity = 0.78
                transition = 'transform 270ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease'
              }

              return (
                <div
                  key={acc.id}
                  style={{
                    transform: `translate3d(0, ${translateY}px, ${translateZ}px) scale(${scale}) rotateX(${rotateX}deg) rotateZ(${rotateZ}deg)`,
                    zIndex,
                    opacity,
                    transition,
                  }}
                  className="absolute inset-x-0 top-3"
                >
                  {isFront ? (
                    <TiltCard3D maxTilt={7} className="rounded-[22px]">
                      <button
                        type="button"
                        onClick={() => cycleTo()}
                        className={`w-full text-left rounded-[22px] p-5 sm:p-6 flex flex-col justify-between min-h-[192px] sm:min-h-[202px] cursor-pointer border shadow-[0_18px_36px_rgba(14,15,18,0.22)] [transform-style:preserve-3d] ${st.border} ${
                          st.dark ? 'text-white' : 'text-[#0E0F12]'
                        }`}
                        style={{ background: st.bg }}
                      >
                        <div className="kasku-3d-z2 flex items-center justify-between gap-2 relative z-10">
                          <div className="flex items-center gap-2.5">
                            <EmvChipSvg tone={st.chip} />
                            <ContactlessSvg dark={!st.dark} />
                          </div>
                          <span
                            className={`text-[11px] font-bold font-mono-num px-2.5 py-0.5 rounded-full ${
                              st.dark ? 'bg-white/12 text-white border border-white/15' : 'bg-white text-[#0E0F12] border border-black/10'
                            }`}
                          >
                            {acc.currency}
                          </span>
                        </div>

                        <div className="kasku-3d-z3 relative z-10 mt-auto">
                          <div className={`text-[12px] font-semibold ${st.dark ? 'text-white/75' : 'text-[#434952]'}`}>
                            {(() => {
                              const n = localizeAccountName(acc.name, lang)
                              const t = localizeAccountType(acc.type, lang)
                              return n.trim().toLowerCase() === t.trim().toLowerCase() ? n : `${n} · ${t}`
                            })()}
                          </div>
                          <div
                            className={`text-[24px] sm:text-[26px] font-bold font-mono-num mt-1 tracking-[-0.025em] money-val whitespace-nowrap ${
                              acc.balance_minor < 0
                                ? st.dark
                                  ? 'text-[#FDA4AF]'
                                  : 'text-[#B82E3B]'
                                : ''
                            }`}
                          >
                            {formatMoney(acc.balance_minor, acc.currency, lang)}
                          </div>
                        </div>

                        <div className={`kasku-3d-z1 flex items-center justify-between gap-2 pt-2.5 mt-3 border-t text-[11px] relative z-10 ${st.dark ? 'border-white/12 text-white/70' : 'border-black/10 text-[#4F5660]'}`}>
                          {hasInterest ? (
                            <span className={`inline-flex items-center gap-1 font-semibold ${st.dark ? 'text-[#86EFAC]' : 'text-[#15804D]'}`}>
                              <Percent size={11} aria-hidden="true" />
                              {Number(acc.interest_rate_pa).toFixed(1)}% p.a.
                            </span>
                          ) : (
                            <span>{bi('Ketuk kartu untuk ganti', 'Tap card to cycle')}</span>
                          )}
                          <span className="font-mono-num font-semibold">
                            {safeIdx + 1}/{accounts.length}
                          </span>
                        </div>
                      </button>
                    </TiltCard3D>
                  ) : (
                    <button
                      type="button"
                      onClick={() => cycleTo(i)}
                      aria-label={localizeAccountName(acc.name, lang)}
                      className={`w-full text-left rounded-[22px] p-5 min-h-[192px] sm:min-h-[202px] cursor-pointer border shadow-[0_10px_22px_rgba(14,15,18,0.16)] flex items-start justify-between ${st.border} ${
                        st.dark ? 'text-white' : 'text-[#0E0F12]'
                      }`}
                      style={{ background: st.bg }}
                    >
                      <span className="text-[12px] font-semibold opacity-90 truncate">
                        {localizeAccountName(acc.name, lang)}
                      </span>
                      <span className="text-[11px] font-mono-num font-bold opacity-80">
                        {acc.currency}
                      </span>
                    </button>
                  )}
                </div>
              )
            })}
          </div>

          {/* Selector Pills synced to stack */}
          <div className="flex flex-wrap items-center justify-center gap-2">
            {accounts.map((acc, i) => {
              const active = i === safeIdx
              return (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => cycleTo(i)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-semibold border cursor-pointer transition-colors ${
                    active
                      ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] border-transparent shadow-[0_2px_8px_rgba(14,15,18,0.18)]'
                      : 'bg-[var(--bg-canvas)] text-[var(--ink-secondary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-[#30D086]' : 'bg-[var(--ink-muted)]/50'}`} aria-hidden="true" />
                  <span className="truncate max-w-[140px]">{localizeAccountName(acc.name, lang)}</span>
                </button>
              )
            })}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {accounts.map((acc, i) => {
            const st = getCardStyle(i)
            const hasInterest = Number(acc.interest_rate_pa || 0) > 0
            return (
              <TiltCard3D key={acc.id} maxTilt={7} className="rounded-[20px]">
                <button
                  type="button"
                  onClick={onManage}
                  className={`w-full text-left rounded-[20px] p-5 flex flex-col justify-between gap-5 min-h-[158px] cursor-pointer border [transform-style:preserve-3d] ${st.border} ${
                    st.dark ? 'text-white' : 'text-[#0E0F12]'
                  }`}
                  style={{ background: st.bg }}
                >
                  <div className="kasku-3d-z2 flex items-center justify-between gap-2 relative z-10">
                    <div className="flex items-center gap-2">
                      <EmvChipSvg tone={st.chip} />
                      <span className={`text-[11px] font-semibold ${st.dark ? 'text-white/70' : 'text-[#4F5660]'}`}>
                        {localizeAccountType(acc.type, lang)}
                      </span>
                    </div>
                    <span
                      className={`text-[11px] font-bold font-mono-num px-2 py-0.5 rounded-full ${
                        st.dark ? 'bg-white/12 text-white' : 'bg-white text-[#0E0F12] border border-black/10'
                      }`}
                    >
                      {acc.currency}
                    </span>
                  </div>
                  <div className="kasku-3d-z3 relative z-10">
                    <div className={`text-[13px] font-semibold truncate ${st.dark ? 'text-white/88' : 'text-[#434952]'}`}>
                      {localizeAccountName(acc.name, lang)}
                    </div>
                    <div
                      className={`text-[18px] sm:text-[20px] font-bold font-mono-num mt-1 money-val whitespace-nowrap ${
                        acc.balance_minor < 0 ? (st.dark ? 'text-[#FDA4AF]' : 'text-[#B82E3B]') : ''
                      }`}
                    >
                      {formatMoney(acc.balance_minor, acc.currency, lang)}
                    </div>
                    {hasInterest && (
                      <div className={`inline-flex items-center gap-1 text-[11px] font-semibold mt-1.5 ${st.dark ? 'text-[#86EFAC]' : 'text-[#15804D]'}`}>
                        <Percent size={11} aria-hidden="true" />
                        <span>{Number(acc.interest_rate_pa).toFixed(1)}% p.a.</span>
                      </div>
                    )}
                  </div>
                </button>
              </TiltCard3D>
            )
          })}
        </div>
      )}
    </section>
  )
}
