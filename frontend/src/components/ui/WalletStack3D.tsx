import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type TouchEvent } from 'react'
import { ChevronRight, Layers, LayoutGrid, Percent, ShieldCheck } from 'lucide-react'
import type { Account } from '../../types'
import { formatMoney, localizeAccountName, localizeAccountType } from '../../lib/format'
import { usePreferences } from '../../lib/preferences'
import { KasKuLogo } from '../KasKuLogo'
import { TiltCard3D } from './TiltCard3D'
import { AnimatedMoney } from './AnimatedMoney'

export function EmvChipSvg({ tone = 'gold' }: { tone?: 'gold' | 'silver' | 'emerald' }) {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const gradId = `emv-${tone}-${reactId}`
  const stops =
    tone === 'gold'
      ? ['#F8E6A8', '#DFB75E', '#A87C28']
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
  paylaterMonthlyMinor?: number
  dailyPendingCount: number
  currency: string
  onClick: () => void
}

export function VaultCard3D({
  liquidCashMinor,
  activeAccountsCount,
  paylaterPct,
  paylaterMonthlyMinor = 0,
  dailyPendingCount,
  currency,
  onClick,
}: VaultCard3DProps) {
  const { lang, bi } = usePreferences()
  const paylaterBadgeLabel =
    paylaterPct > 10
      ? bi(`Cicilan ${paylaterPct.toFixed(0)}% (>10% batas)`, `Bills ${paylaterPct.toFixed(0)}% (>10% cap)`)
      : paylaterMonthlyMinor > 0
      ? bi('Cicilan Aman (≤10%)', 'PayLater Safe (≤10%)')
      : bi('Bebas PayLater', 'Zero PayLater')
  const paylaterTooltip =
    paylaterMonthlyMinor > 0
      ? bi(
          `Cicilan PayLater ${formatMoney(paylaterMonthlyMinor, currency, lang)}/bln (${paylaterPct.toFixed(1)}% dari batas aman 10% pemasukan)`,
          `PayLater bills ${formatMoney(paylaterMonthlyMinor, currency, lang)}/mo (${paylaterPct.toFixed(1)}% of income vs 10% cap)`,
        )
      : bi('Tidak ada cicilan PayLater aktif bulan ini.', 'No active PayLater installments this month.')
  return (
    <div
      onClick={onClick}
      className="cursor-pointer"
    >
    <TiltCard3D maxTilt={7} className="rounded-[22px] pt-2.5" wrapClassName="pt-2">
      {/* Recessed physical emerald card layer peeking out behind obsidian card */}
      <span aria-hidden="true" className="kasku-vault-back" />

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          onClick()
        }}
        aria-label={bi('Buka Pos & Dompet dari KasKu Vault', 'Open Envelopes & Wallets from KasKu Vault')}
        className="w-full relative z-10 text-left card-obsidian kasku-card-sheen rounded-[22px] p-5 sm:p-6 flex flex-col justify-between gap-5 cursor-pointer border border-[#C7EE4F]/22"
        style={{
          background:
            'radial-gradient(ellipse 68% 72% at 92% 100%, rgba(199, 238, 79, 0.24) 0%, transparent 66%), radial-gradient(ellipse 52% 48% at 14% 0%, rgba(79, 209, 155, 0.22) 0%, transparent 68%), linear-gradient(155deg, #12241C 0%, #09120D 100%)',
        }}
      >
        <div className="kasku-3d-z2 pointer-events-none flex items-center justify-between gap-2 relative z-10">
          <div className="flex items-center gap-2.5">
            <KasKuLogo size={28} />
            <span className="text-[13px] font-bold text-white/95 tracking-[-0.01em]">
              KasKu Vault
            </span>
          </div>
          <span
            title={paylaterTooltip}
            className={`text-[11px] font-semibold px-2.5 py-1 rounded-full shadow-[0_6px_14px_rgba(0,0,0,0.3)] ${
              paylaterPct > 10
                ? 'bg-[#D94E5A]/30 text-[#FDA4AF] border border-[#D94E5A]/45'
                : 'bg-[#30D086]/22 text-[#86EFAC] border border-[#30D086]/40'
            }`}
          >
            {paylaterBadgeLabel}
          </span>
        </div>

        <div className="kasku-3d-z1 pointer-events-none flex items-center justify-between gap-3 relative z-10">
          <div className="flex items-center gap-2.5">
            <EmvChipSvg tone="gold" />
            <ContactlessSvg />
          </div>
          <span className="text-[11px] font-mono-num font-semibold tracking-[0.16em] text-white/65">
            •••• {String(activeAccountsCount).padStart(2, '0')} {currency}
          </span>
        </div>

        <div className="kasku-3d-z3 pointer-events-none relative z-10 pl-3 sm:pl-4">
          <div className="text-[11.5px] text-white/65">
            {bi(`Kas cair di ${activeAccountsCount} dompet aktif`, `Liquid cash across ${activeAccountsCount} active wallet(s)`)}
          </div>
          <div className="text-[26px] sm:text-[28px] font-bold font-mono-num text-white tracking-[-0.03em] mt-1 money-val drop-shadow-[0_6px_16px_rgba(0,0,0,0.45)]">
            <AnimatedMoney value={liquidCashMinor} format={(n) => formatMoney(n, currency, lang)} />
          </div>
        </div>

        <div className="kasku-3d-z1 pointer-events-none flex items-center justify-between gap-3 pt-3 border-t border-white/10 text-[12px] relative z-10">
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
    </div>
  )
}

interface WalletDeck3DProps {
  accounts: Account[]
  onManage: () => void
}

export function getWalletCardStyle(idx: number) {
  const palette = [
    {
      bg: 'linear-gradient(135deg, #E2FA84 0%, #C7EE4F 54%, #7CE8B5 100%)',
      dark: false,
      chip: 'gold' as const,
      border: 'border-[#0A140F]/12',
    },
    {
      bg: 'radial-gradient(ellipse 75% 70% at 88% 100%, rgba(199, 238, 79, 0.22) 0%, transparent 72%), linear-gradient(155deg, #13251C 0%, #09120D 100%)',
      dark: true,
      chip: 'emerald' as const,
      border: 'border-[#C7EE4F]/28',
    },
    {
      bg: 'linear-gradient(145deg, #E6F9EF 0%, #D2EEFA 100%)',
      dark: false,
      chip: 'silver' as const,
      border: 'border-[#22A055]/24',
    },
    {
      bg: 'linear-gradient(155deg, #112B2D 0%, #0B191E 100%)',
      dark: true,
      chip: 'silver' as const,
      border: 'border-[#4FD19B]/26',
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
  const touchStartXRef = useRef<number | null>(null)
  const swipeHorizTriggeredRef = useRef(false)
  const timersRef = useRef<number[]>([])
  const stageWrapRef = useRef<HTMLDivElement | null>(null)
  const outerCardRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const measureCardRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const flipSnapshotRef = useRef<{
    rects: Map<string, DOMRect>
    stageHeight: number
    fromMode: 'stack' | 'grid'
  } | null>(null)
  const heightTimerRef = useRef<number | null>(null)
  const isFirstRenderRef = useRef(true)

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id)
    timersRef.current = []
    if (heightTimerRef.current !== null) {
      window.clearTimeout(heightTimerRef.current)
      heightTimerRef.current = null
    }
  }, [])

  useEffect(() => clearTimers, [clearTimers])

  const setOuterRef = useCallback(
    (id: string) => (node: HTMLDivElement | null) => {
      if (node) outerCardRefs.current.set(id, node)
      else outerCardRefs.current.delete(id)
    },
    [],
  )

  const setMeasureRef = useCallback(
    (id: string) => (node: HTMLDivElement | null) => {
      if (node) measureCardRefs.current.set(id, node)
      else measureCardRefs.current.delete(id)
    },
    [],
  )

  const setBothRef = useCallback(
    (id: string) => (node: HTMLDivElement | null) => {
      if (node) {
        outerCardRefs.current.set(id, node)
        measureCardRefs.current.set(id, node)
      } else {
        outerCardRefs.current.delete(id)
        measureCardRefs.current.delete(id)
      }
    },
    [],
  )

  const switchViewMode = useCallback(
    (nextMode: 'stack' | 'grid') => {
      if (nextMode === viewMode) return
      clearTimers()
      setTossingIdx(null)
      setTossPhase('idle')
      setDragY(0)

      // Cancel any in-flight WAAPI animations so rapid toggling never fights itself
      for (const el of outerCardRefs.current.values()) {
        for (const anim of el.getAnimations()) anim.cancel()
      }

      const rects = new Map<string, DOMRect>()
      for (const [id, el] of measureCardRefs.current.entries()) {
        rects.set(id, el.getBoundingClientRect())
      }
      const stageHeight = stageWrapRef.current?.getBoundingClientRect().height ?? 0
      flipSnapshotRef.current = { rects, stageHeight, fromMode: viewMode }
      setViewMode(nextMode)
    },
    [viewMode, clearTimers],
  )

  useLayoutEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false
      return
    }
    const snap = flipSnapshotRef.current
    flipSnapshotRef.current = null
    if (!snap) return

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const lowPerf =
      typeof document !== 'undefined' &&
      document.documentElement.getAttribute('data-perf') === 'low'
    if (reduced || lowPerf) return

    // Smooth container height transition between stack and grid
    const wrap = stageWrapRef.current
    if (wrap && snap.stageHeight > 0) {
      const nextHeight = wrap.getBoundingClientRect().height
      if (Math.abs(snap.stageHeight - nextHeight) > 2) {
        if (heightTimerRef.current !== null) window.clearTimeout(heightTimerRef.current)
        wrap.style.transition = 'none'
        wrap.style.height = `${snap.stageHeight}px`
        void wrap.offsetHeight
        wrap.style.transition = 'height 320ms cubic-bezier(0.22, 1, 0.36, 1)'
        wrap.style.height = `${nextHeight}px`
        heightTimerRef.current = window.setTimeout(() => {
          wrap.style.height = ''
          wrap.style.transition = ''
          heightTimerRef.current = null
        }, 340)
      }
    }

    // GPU-composited FLIP card morph via Web Animations API
    accounts.forEach((acc, i) => {
      const firstRect = snap.rects.get(acc.id)
      const outerEl = outerCardRefs.current.get(acc.id)
      const measureEl = measureCardRefs.current.get(acc.id)
      if (!outerEl || !measureEl) return

      outerEl.style.transformOrigin = 'center center'
      const lastRect = measureEl.getBoundingClientRect()
      if (firstRect && firstRect.width > 10 && lastRect.width > 10) {
        const dx = firstRect.left + firstRect.width / 2 - (lastRect.left + lastRect.width / 2)
        const dy = firstRect.top + firstRect.height / 2 - (lastRect.top + lastRect.height / 2)
        const sx = Math.max(0.65, Math.min(1.45, firstRect.width / lastRect.width))
        const sy = Math.max(0.65, Math.min(1.45, firstRect.height / lastRect.height))
        const delay = Math.min(i, 4) * 26
        outerEl.animate(
          [
            {
              transform: `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`,
              opacity: 0.88,
            },
            {
              transform: 'translate3d(0, 0, 0) scale(1, 1)',
              opacity: 1,
            },
          ],
          {
            duration: 340,
            delay,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'backwards',
          },
        )
      } else {
        outerEl.animate(
          [
            {
              transform: 'translate3d(0, 12px, 0) scale(0.95)',
              opacity: 0,
            },
            {
              transform: 'translate3d(0, 0, 0) scale(1, 1)',
              opacity: 1,
            },
          ],
          {
            duration: 280,
            delay: Math.min(i, 4) * 30,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'backwards',
          },
        )
      }
    })
  }, [viewMode, accounts])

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
    touchStartXRef.current = e.touches[0]?.clientX ?? null
    touchStartYRef.current = e.touches[0]?.clientY ?? null
    swipeHorizTriggeredRef.current = false
  }

  const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    if (touchStartYRef.current === null || touchStartXRef.current === null || tossPhase !== 'idle') return
    const dx = (e.touches[0]?.clientX ?? touchStartXRef.current) - touchStartXRef.current
    const dy = (e.touches[0]?.clientY ?? touchStartYRef.current) - touchStartYRef.current
    // Horizontal swipe cycles deck without hijacking vertical page scroll
    if (Math.abs(dx) > 38 && Math.abs(dx) > Math.abs(dy) * 1.15 && !swipeHorizTriggeredRef.current) {
      swipeHorizTriggeredRef.current = true
      touchStartXRef.current = null
      touchStartYRef.current = null
      setDragY(0)
      cycleTo(dx < 0 ? safeIdx + 1 : safeIdx - 1)
    }
  }

  const handleTouchEnd = () => {
    touchStartXRef.current = null
    touchStartYRef.current = null
    swipeHorizTriggeredRef.current = false
    setDragY(0)
  }

  return (
    <section data-tour="wallet-deck-3d" className="lg:col-span-7 surface-card p-5 sm:p-6 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h3 className="text-[16px] font-bold text-[var(--ink-primary)] m-0">
            {bi('Kartu Dompet Aktif', 'Active Wallet Deck')}
          </h3>
          <p key={viewMode} className="text-xs text-[var(--ink-muted)] m-0 mt-0.5 kasku-deck-swap-lite">
            {accounts.length >= 2 && viewMode === 'stack'
              ? bi('Geser ke atas atau ketuk kartu untuk ganti.', 'Swipe up or tap a card to switch.')
              : bi('Arahkan kursor untuk efek kedalaman multi-lapis.', 'Hover cards for multi-layer 3D depth.')}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {accounts.length >= 2 && (
            <div className="kasku-seg-slider" role="group" aria-label={bi('Tampilan dompet', 'Wallet deck view')}>
              <span
                aria-hidden="true"
                className="kasku-seg-thumb"
                data-pos={viewMode === 'grid' ? '1' : '0'}
              />
              <button
                type="button"
                aria-pressed={viewMode === 'stack'}
                onClick={() => switchViewMode('stack')}
                className="kasku-seg-opt"
              >
                <Layers size={12} aria-hidden="true" />
                <span>{bi('Tumpuk', 'Stack')}</span>
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'grid'}
                onClick={() => switchViewMode('grid')}
                className="kasku-seg-opt"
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

      <div ref={stageWrapRef}>
      {accounts.length === 0 ? (
        <p className="text-xs text-[var(--ink-muted)] m-0 py-6 text-center">
          {bi('Belum ada dompet aktif.', 'No active wallets yet.')}
        </p>
      ) : viewMode === 'stack' && accounts.length >= 2 ? (
        <div key="stack" className="flex flex-col gap-4 pt-2">
          {/* Interactive 3D Card Deck Stage (vertical page scroll preserved via touch-action: pan-y) */}
          <div
            className="relative mx-auto w-full max-w-[420px] h-[250px] sm:h-[262px] [perspective:1200px] pt-3"
            style={{ touchAction: 'pan-y' }}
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
                  ref={setOuterRef(acc.id)}
                  style={{ zIndex }}
                  className="absolute inset-x-0 top-3"
                >
                  <div
                    ref={setMeasureRef(acc.id)}
                    style={{
                      transform: `translate3d(0, ${translateY}px, ${translateZ}px) scale(${scale}) rotateX(${rotateX}deg) rotateZ(${rotateZ}deg)`,
                      opacity,
                      transition,
                    }}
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
                </div>
              )
            })}
          </div>

          {/* Selector Pills synced to stack */}
          <div className="flex flex-wrap items-center justify-center gap-2 kasku-deck-pills-in">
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
        <div key="grid" className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {accounts.map((acc, i) => {
            const st = getCardStyle(i)
            const hasInterest = Number(acc.interest_rate_pa || 0) > 0
            return (
              <div key={acc.id} ref={setBothRef(acc.id)}>
              <TiltCard3D maxTilt={7} className="rounded-[20px]">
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
              </div>
            )
          })}
        </div>
      )}
      </div>
    </section>
  )
}
