import { useEffect, useId, useRef, useState } from 'react'

interface Props {
  lang: 'id' | 'en'
  bi: (id: string, en: string) => string
}

interface FanCardSpec {
  idx: number
  kind: 'card' | 'envelope'
  labelId: string
  labelEn: string
  pct: string
  val: string
  descId: string
  descEn: string
  dot: string
  glowRgb: string
  surfaceBg: string
  borderColor: string
  activeBorder: string
  slotX: number
  slotY: number
  slotDeg: number
  baseZ: number
  chipSide?: 'left' | 'right'
}

const FAN_CARDS: FanCardSpec[] = [
  {
    idx: 0,
    kind: 'card',
    labelId: 'Wajib',
    labelEn: 'Needs',
    pct: '50%',
    val: 'Rp 2.250.000',
    descId: 'Kos, makan, bensin',
    descEn: 'Rent, food, fuel',
    dot: '#38BDF8',
    glowRgb: '56, 189, 248',
    surfaceBg:
      'linear-gradient(155deg, rgba(84, 186, 224, 0.50) 0%, rgba(18, 92, 128, 0.44) 48%, rgba(8, 36, 56, 0.58) 100%)',
    borderColor: 'rgba(135, 225, 245, 0.52)',
    activeBorder: 'rgba(176, 238, 255, 0.90)',
    slotX: -124,
    slotY: 18,
    slotDeg: -22,
    baseZ: 1,
  },
  {
    idx: 1,
    kind: 'envelope',
    labelId: 'Belajar',
    labelEn: 'Growth',
    pct: '15%',
    val: 'Rp 675.000',
    descId: 'Buku, kursus, alat',
    descEn: 'Books, courses, tools',
    dot: '#93C5FD',
    glowRgb: '147, 197, 253',
    surfaceBg:
      'linear-gradient(160deg, rgba(58, 78, 102, 0.56) 0%, rgba(28, 42, 58, 0.58) 54%, rgba(13, 22, 32, 0.72) 100%)',
    borderColor: 'rgba(190, 215, 235, 0.38)',
    activeBorder: 'rgba(218, 234, 248, 0.85)',
    slotX: -40,
    slotY: -8,
    slotDeg: -7,
    baseZ: 2,
  },
  {
    idx: 2,
    kind: 'card',
    labelId: 'Tabung',
    labelEn: 'Savings',
    pct: '20%',
    val: 'Rp 900.000',
    descId: 'Dana darurat & target',
    descEn: 'Emergency & goals',
    dot: '#34D399',
    glowRgb: '52, 211, 153',
    surfaceBg:
      'linear-gradient(150deg, rgba(72, 206, 166, 0.52) 0%, rgba(18, 114, 92, 0.46) 50%, rgba(8, 44, 38, 0.62) 100%)',
    borderColor: 'rgba(155, 248, 214, 0.58)',
    activeBorder: 'rgba(196, 255, 232, 0.92)',
    slotX: 44,
    slotY: -6,
    slotDeg: 8,
    baseZ: 3,
  },
  {
    idx: 3,
    kind: 'envelope',
    labelId: 'Hedon',
    labelEn: 'Fun',
    pct: '15%',
    val: 'Rp 675.000',
    descId: 'Kopi, nongkrong',
    descEn: 'Coffee, treats',
    dot: '#5EEAD4',
    glowRgb: '94, 234, 212',
    surfaceBg:
      'linear-gradient(155deg, rgba(64, 134, 148, 0.48) 0%, rgba(22, 62, 74, 0.54) 55%, rgba(10, 28, 36, 0.68) 100%)',
    borderColor: 'rgba(135, 222, 232, 0.42)',
    activeBorder: 'rgba(178, 244, 246, 0.86)',
    slotX: 126,
    slotY: 22,
    slotDeg: 23,
    baseZ: 4,
  },
]

function SilverChipSvg({ uid }: { uid: string }) {
  const gradId = `${uid}-chip`
  return (
    <svg viewBox="0 0 36 28" className="w-[29px] h-[22px] shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)]" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F1F5F9" />
          <stop offset="48%" stopColor="#CBD5E1" />
          <stop offset="100%" stopColor="#64748B" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="34" height="26" rx="5" fill={`url(#${gradId})`} stroke="rgba(255,255,255,0.65)" strokeWidth="1" />
      <line x1="12" y1="1" x2="12" y2="27" stroke="rgba(15,23,42,0.45)" strokeWidth="1" />
      <line x1="24" y1="1" x2="24" y2="27" stroke="rgba(15,23,42,0.45)" strokeWidth="1" />
      <line x1="1" y1="10" x2="12" y2="10" stroke="rgba(15,23,42,0.45)" strokeWidth="1" />
      <line x1="1" y1="18" x2="12" y2="18" stroke="rgba(15,23,42,0.45)" strokeWidth="1" />
      <line x1="24" y1="10" x2="35" y2="10" stroke="rgba(15,23,42,0.45)" strokeWidth="1" />
      <line x1="24" y1="18" x2="35" y2="18" stroke="rgba(15,23,42,0.45)" strokeWidth="1" />
    </svg>
  )
}

function EnvelopeFlapSvg({ uid, rimColor }: { uid: string; rimColor: string }) {
  const sheenId = `${uid}-flap`
  return (
    <svg
      viewBox="0 0 128 190"
      className="pointer-events-none absolute inset-0 w-full h-full"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={sheenId} x1="0" y1="0" x2="1" y2="0.8">
          <stop offset="0%" stopColor="rgba(255,255,255,0.22)" />
          <stop offset="55%" stopColor="rgba(255,255,255,0.06)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0)" />
        </linearGradient>
      </defs>
      {/* Side translucent envelope fold wing mimicking reference glass envelope silhouette */}
      <path
        d="M 128 0 L 58 76 Q 48 88 58 100 L 128 190 Z"
        fill={`url(#${sheenId})`}
        stroke={rimColor}
        strokeWidth="1.2"
        strokeLinejoin="round"
        opacity="0.9"
      />
      <line x1="0" y1="0" x2="54" y2="88" stroke="rgba(255,255,255,0.16)" strokeWidth="1" />
      <line x1="0" y1="190" x2="54" y2="102" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
    </svg>
  )
}

function CardMetallicDetails({ uid }: { uid: string }) {
  return (
    <div className="pointer-events-none relative z-10 flex flex-col justify-between h-full p-3.5">
      <div className="flex items-start justify-end">
        <SilverChipSvg uid={uid} />
      </div>

      {/* Vertical brushed-silver segmented data bars matching iconic reference card layout */}
      <div className="absolute left-3.5 top-3.5 bottom-4 flex items-start gap-2.5">
        <div className="flex flex-col gap-2.5 mt-1">
          <span className="block w-[4px] h-[34px] rounded-full bg-[linear-gradient(180deg,#F8FAFC_0%,#94A3B8_100%)] shadow-[0_1px_4px_rgba(0,0,0,0.35)] opacity-90" />
          <span className="block w-[4px] h-[20px] rounded-full bg-[linear-gradient(180deg,#E2E8F0_0%,#64748B_100%)] opacity-75" />
          <span className="block w-[4px] h-[14px] rounded-full bg-[linear-gradient(180deg,#E2E8F0_0%,#64748B_100%)] opacity-70" />
          <span className="block w-[4px] h-[16px] rounded-full bg-[linear-gradient(180deg,#CBD5E1_0%,#475569_100%)] opacity-65" />
          <span className="block w-[4px] h-[12px] rounded-full bg-[linear-gradient(180deg,#CBD5E1_0%,#475569_100%)] opacity-60" />
        </div>
        <div className="flex flex-col gap-2 mt-1">
          <span className="block w-[3.5px] h-[44px] rounded-full bg-[linear-gradient(180deg,#F1F5F9_0%,#94A3B8_100%)] shadow-[0_1px_3px_rgba(0,0,0,0.3)] opacity-85" />
        </div>
      </div>

      {/* Subtle diagonal glass refraction line */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-6 top-[32%] h-[46px] -rotate-[26deg] bg-[linear-gradient(180deg,transparent_0%,rgba(255,255,255,0.16)_50%,transparent_100%)]"
      />
    </div>
  )
}

export function HeroVault3D({ lang, bi }: Props) {
  const uidBase = useId().replace(/:/g, '')
  const [liftedIdx, setLiftedIdx] = useState<number | null>(null)
  const liftedRef = useRef<number | null>(null)
  const pendingRef = useRef<number | null>(null)
  const timerRef = useRef<number | null>(null)
  const lastHoverLiftRef = useRef<{ idx: number; at: number } | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const tiltRef = useRef<HTMLDivElement>(null)
  const rafRef = useRef(0)

  const scheduleCard = (nextIdx: number | null, fromHover = false) => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    pendingRef.current = nextIdx
    if (nextIdx === liftedRef.current) return
    if (nextIdx === null) {
      liftedRef.current = null
      setLiftedIdx(null)
      return
    }
    if (liftedRef.current === null) {
      liftedRef.current = nextIdx
      if (fromHover) lastHoverLiftRef.current = { idx: nextIdx, at: Date.now() }
      setLiftedIdx(nextIdx)
      return
    }
    // Sequential choreography: lower current card first, wait 175ms, then lift next card
    liftedRef.current = null
    setLiftedIdx(null)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      if (pendingRef.current === nextIdx) {
        liftedRef.current = nextIdx
        if (fromHover) lastHoverLiftRef.current = { idx: nextIdx, at: Date.now() }
        setLiftedIdx(nextIdx)
      }
    }, 175)
  }

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current)
    }
  }, [])

  const activeSpec = liftedIdx !== null ? FAN_CARDS[liftedIdx] : null
  const puddleRgb = activeSpec ? activeSpec.glowRgb : '48, 208, 134'

  return (
    <div
      ref={stageRef}
      onPointerMove={(e) => {
        const stage = stageRef.current
        const tilt = tiltRef.current
        if (!stage || !tilt) return
        const rect = stage.getBoundingClientRect()
        if (rect.width <= 0 || rect.height <= 0) return
        const px = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
        const py = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height))
        const rx = (0.5 - py) * 10
        const ry = (px - 0.5) * 14
        const mx = (px - 0.5) * 14
        const my = (py - 0.5) * 10
        if (rafRef.current) window.cancelAnimationFrame(rafRef.current)
        rafRef.current = window.requestAnimationFrame(() => {
          tilt.style.transform = `perspective(1200px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`
          stage.style.setProperty('--hero-px', `${mx.toFixed(1)}px`)
          stage.style.setProperty('--hero-py', `${my.toFixed(1)}px`)
        })
      }}
      onPointerLeave={() => {
        const stage = stageRef.current
        const tilt = tiltRef.current
        if (rafRef.current) {
          window.cancelAnimationFrame(rafRef.current)
          rafRef.current = 0
        }
        if (tilt) tilt.style.transform = 'perspective(1200px) rotateX(0deg) rotateY(0deg)'
        if (stage) {
          stage.style.setProperty('--hero-px', '0px')
          stage.style.setProperty('--hero-py', '0px')
        }
      }}
      className="relative flex items-center justify-center w-full min-h-[340px] sm:min-h-[430px] lg:min-h-[480px] select-none"
    >
      {/* Subtle Ambient Orbital Ellipse Behind Fan */}
      <svg
        aria-hidden="true"
        viewBox="0 0 600 420"
        className="pointer-events-none absolute inset-0 w-full h-full opacity-70"
      >
        <ellipse
          cx="300"
          cy="228"
          rx="236"
          ry="104"
          fill="none"
          stroke="rgba(139, 232, 211, 0.14)"
          strokeWidth="1"
          transform="rotate(-11 300 228)"
        />
      </svg>

      {/* Main 3D Tiltable Assembly */}
      <div
        ref={tiltRef}
        className="relative w-full max-w-[490px] h-[360px] sm:h-[400px] flex items-center justify-center transition-transform duration-200 ease-out scale-[0.76] sm:scale-[0.95] lg:scale-100 origin-center"
        style={{ transform: 'perspective(1200px) rotateX(0deg) rotateY(0deg)' }}
      >
        {/* Dynamic Studio Backdrop Aura Behind Fanned Cards */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-[12%] top-[10%] bottom-[26%] rounded-full transition-[background] duration-300 ease-out"
          style={{
            background: `radial-gradient(ellipse 68% 64% at 50% 56%, rgba(${puddleRgb}, 0.24) 0%, rgba(16, 62, 64, 0.12) 48%, transparent 74%)`,
          }}
        />

        {/* Subtle Hover Caption Pill cleanly centered below pedestal (hidden at rest) */}
        <div
          aria-live="polite"
          className={`pointer-events-none absolute -bottom-[10px] left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-2 rounded-full bg-[#091519]/90 backdrop-blur-md border border-white/22 px-3.5 py-1.5 shadow-[0_12px_28px_rgba(0,0,0,0.45)] whitespace-nowrap transition-[opacity,transform] duration-180 ease-out ${
            activeSpec ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-1.5'
          }`}
        >
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ background: activeSpec?.dot || '#30D086' }}
            aria-hidden="true"
          />
          <span className="text-[11.5px] font-bold text-white">
            {activeSpec ? (lang === 'en' ? activeSpec.labelEn : activeSpec.labelId) : ''}
          </span>
          <span className="text-[10.5px] font-mono-num font-bold px-1.5 py-0.5 rounded-full bg-white/12 text-white/90">
            {activeSpec?.pct || ''}
          </span>
          <span className="text-[12px] font-mono-num font-bold text-[#86EFAC]">
            {activeSpec?.val || ''}
          </span>
          <span className="hidden sm:inline text-[11px] text-white/65">
            {activeSpec ? (lang === 'en' ? activeSpec.descEn : activeSpec.descId) : ''}
          </span>
        </div>

        {/* 4 Individually Interactive Fanned Translucent Glass Cards / Envelopes */}
        <div
          onPointerLeave={() => scheduleCard(null)}
          className="relative z-10 w-[410px] h-[250px] -mt-10 flex items-center justify-center"
        >
          {FAN_CARDS.map((card) => {
            const active = liftedIdx === card.idx
            const cardUid = `${uidBase}-c${card.idx}`
            return (
              <button
                key={card.idx}
                type="button"
                aria-label={`${lang === 'en' ? card.labelEn : card.labelId} ${card.pct}, ${card.val} (${lang === 'en' ? card.descEn : card.descId})`}
                aria-pressed={active}
                onPointerEnter={(e) => {
                  if (e.pointerType === 'mouse') scheduleCard(card.idx, true)
                }}
                onFocus={(e) => {
                  if (e.currentTarget.matches(':focus-visible')) scheduleCard(card.idx)
                }}
                onBlur={() => scheduleCard(null)}
                onClick={() => {
                  const recent = lastHoverLiftRef.current
                  if (recent && recent.idx === card.idx && Date.now() - recent.at < 350) {
                    lastHoverLiftRef.current = null
                    return
                  }
                  scheduleCard(liftedRef.current === card.idx ? null : card.idx)
                }}
                className="absolute p-0 bg-transparent border-0 cursor-pointer rounded-[18px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#30D086]"
                style={{
                  width: 128,
                  height: 186,
                  zIndex: active ? 20 : card.baseZ,
                  transform: `translate3d(${card.slotX}px, ${card.slotY}px, 0) rotate(${card.slotDeg}deg)`,
                }}
              >
                <div
                  className="kasku-hero-card-inner relative w-full h-full rounded-[18px] overflow-hidden backdrop-blur-md"
                  style={{
                    background: card.surfaceBg,
                    border: `1.5px solid ${active ? card.activeBorder : card.borderColor}`,
                    transform: active ? 'translate3d(0, -30px, 0) scale(1.06)' : 'translate3d(0, 0, 0) scale(1)',
                    boxShadow: active
                      ? `0 26px 52px rgba(0, 0, 0, 0.56), 0 0 28px rgba(${card.glowRgb}, 0.42), inset 0 1.5px 1px rgba(255, 255, 255, 0.48)`
                      : `0 14px 30px rgba(0, 0, 0, 0.40), 0 0 12px rgba(${card.glowRgb}, 0.14), inset 0 1px 1px rgba(255, 255, 255, 0.28)`,
                  }}
                >
                  {card.kind === 'card' ? (
                    <CardMetallicDetails uid={cardUid} />
                  ) : (
                    <>
                      <EnvelopeFlapSvg uid={cardUid} rimColor={active ? card.activeBorder : card.borderColor} />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.45),transparent)]"
                      />
                    </>
                  )}
                </div>
              </button>
            )
          })}
        </div>

        {/* 3-Tier Matte Obsidian Circular Pedestal */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-[6px] left-1/2 -translate-x-1/2 z-0 w-[370px] h-[110px]"
        >
          <svg viewBox="0 0 380 120" className="w-full h-full overflow-visible">
            <defs>
              <radialGradient id={`${uidBase}-shadow`} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="rgba(0,0,0,0.85)" />
                <stop offset="58%" stopColor="rgba(0,0,0,0.42)" />
                <stop offset="100%" stopColor="rgba(0,0,0,0)" />
              </radialGradient>
              <linearGradient id={`${uidBase}-wall`} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#070C0E" />
                <stop offset="22%" stopColor="#1B282B" />
                <stop offset="50%" stopColor="#26363A" />
                <stop offset="78%" stopColor="#172225" />
                <stop offset="100%" stopColor="#070C0E" />
              </linearGradient>
              <linearGradient id={`${uidBase}-top`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1A2628" />
                <stop offset="55%" stopColor="#0C1416" />
                <stop offset="100%" stopColor="#080D0F" />
              </linearGradient>
              <radialGradient id={`${uidBase}-puddle`} cx="50%" cy="46%" r="52%">
                <stop offset="0%" stopColor={`rgba(${puddleRgb}, 0.28)`} />
                <stop offset="100%" stopColor={`rgba(${puddleRgb}, 0)`} />
              </radialGradient>
            </defs>

            {/* Ground ambient drop shadow */}
            <ellipse cx="190" cy="96" rx="184" ry="24" fill={`url(#${uidBase}-shadow)`} />

            {/* Tier 1 (Bottom wide cylinder) */}
            <path d="M 28 74 L 28 90 A 162 20 0 0 0 352 90 L 352 74 Z" fill={`url(#${uidBase}-wall)`} />
            <ellipse cx="190" cy="74" rx="162" ry="20" fill={`url(#${uidBase}-top)`} stroke="rgba(180,220,220,0.16)" strokeWidth="1" />

            {/* Tier 2 (Middle cylinder) */}
            <path d="M 56 58 L 56 72 A 134 16 0 0 0 324 72 L 324 58 Z" fill={`url(#${uidBase}-wall)`} />
            <ellipse cx="190" cy="58" rx="134" ry="16" fill={`url(#${uidBase}-top)`} stroke="rgba(185,228,225,0.20)" strokeWidth="1" />

            {/* Tier 3 (Top sleek obsidian disc) */}
            <path d="M 86 44 L 86 56 A 104 12.5 0 0 0 294 56 L 294 44 Z" fill={`url(#${uidBase}-wall)`} />
            <ellipse cx="190" cy="44" rx="104" ry="12.5" fill={`url(#${uidBase}-top)`} stroke="rgba(210,242,238,0.28)" strokeWidth="1.1" />

            {/* Dynamic colored reflection puddle on top disc */}
            <ellipse cx="190" cy="44" rx="92" ry="10.5" fill={`url(#${uidBase}-puddle)`} />
          </svg>
        </div>
      </div>

      {/* Universal Feature Pill Top-Left (strictly below fixed navbar on scroll) */}
      <div
        className="hidden sm:flex items-center gap-2 absolute top-[8%] left-[0%] rounded-full bg-[#0A1418]/86 backdrop-blur-md border border-white/16 px-3.5 py-2 shadow-[0_12px_32px_rgba(0,0,0,0.48)] transition-transform duration-200 ease-out pointer-events-none z-10"
        style={{ transform: 'translate3d(calc(var(--hero-px, 0px) * -0.55), calc(var(--hero-py, 0px) * -0.55), 0)' }}
      >
        <span className="w-2 h-2 rounded-full bg-[#30D086] shrink-0" aria-hidden="true" />
        <span className="text-[11.5px] font-bold text-white">{bi('Pos Anggaran', 'Budget Envelopes')}</span>
        <span className="text-[11px] font-medium text-white/65">{bi('Wajib · Belajar · Tabung', 'Needs · Growth · Save')}</span>
      </div>

      {/* Universal Guardrail Pill Bottom-Right (clear of hover caption below pedestal) */}
      <div
        className="hidden sm:flex items-center gap-2 absolute bottom-[18%] right-[0%] rounded-full bg-[#0A1418]/86 backdrop-blur-md border border-[#14B8A6]/38 px-3.5 py-2 shadow-[0_12px_32px_rgba(0,0,0,0.48)] transition-transform duration-200 ease-out pointer-events-none z-10"
        style={{ transform: 'translate3d(calc(var(--hero-px, 0px) * 0.65), calc(var(--hero-py, 0px) * 0.65), 0)' }}
      >
        <span className="text-[11.5px] font-medium text-[#8BE8D3]">{bi('Batas Cicilan', 'Installment Guard')}</span>
        <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-[#30D086]/20 text-[#6EE7B7]">
          {bi('Aman ≤10% Pemasukan', 'Safe ≤10% Income')}
        </span>
      </div>
    </div>
  )
}
