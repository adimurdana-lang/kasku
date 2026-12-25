import { useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  Sparkles,
  CheckCircle2,
  Circle,
  FlaskConical,
  Target,
  Wallet,
  Clock,
  AlertTriangle,
  ArrowUpRight,
  Check,
  RotateCcw,
  ChevronRight,
  ChevronDown,
  BookOpen,
  Flame,
  Gamepad2,
} from 'lucide-react'
import type { Account, BucketKey, Category, CoolingItem, PageRoute, SummaryResponse, User } from '../types'
import { api } from '../lib/api'
import {
  currentMonth,
  formatCompact,
  formatMoney,
  getBucketMeta,
  localizeAccountName,
  todayIso,
  toMinor,
} from '../lib/format'
import { usePreferences } from '../lib/preferences'
import { useToast } from '../lib/toast'
import { PRACTICAL_RULES, SCENARIO_DRILLS, type DrillBar } from '../lib/learnCurriculum'
import { CustomSelect } from '../components/ui/CustomSelect'
import { RangeSlider } from '../components/ui/RangeSlider'
import { MoneyInput } from '../components/ui/MoneyInput'
import { ToggleSwitch } from '../components/ui/ToggleSwitch'
import { GlidingTabs, useVerticalGlidingPill } from '../components/ui/GlidingTabs'
import { AnimatedMoney, AnimatedNumber } from '../components/ui/AnimatedMoney'
import { useSlideDirection } from '../lib/useSlideDirection'

interface Props {
  user: User
  accounts: Account[]
  categories: Category[]
  summary: SummaryResponse | null
  coolingItems?: CoolingItem[]
  checkinStreak?: number
  baseCurrency: string
  onRefresh: () => void
  onUserUpdated: (u: User) => void
  onNavigate: (r: PageRoute) => void
  onOpenCheckin: () => void
}

type LabTab = 'drills' | 'split' | 'sim' | 'rules'
type SimTool = 'buy' | 'qris' | 'addon' | 'time'

function readStoredMap(key: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(key)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function DrillConsequenceChart({
  bars,
  lang,
}: {
  bars: DrillBar[]
  lang: 'id' | 'en'
}) {
  const maxVal = Math.max(100000, ...bars.map((b) => Math.max(0, b.valueIdr)))
  const toneFill = (tone: DrillBar['tone']) =>
    tone === 'good'
      ? 'var(--chart-azure)'
      : tone === 'bad'
      ? 'var(--chart-magenta)'
      : 'var(--accent-cobalt)'

  return (
    <div className="rounded-[16px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col gap-3">
      <div className="text-[11px] font-semibold text-[var(--ink-muted)]">
        {lang === 'en' ? 'Impact Comparison (IDR)' : 'Perbandingan Dampak (IDR)'}
      </div>
      <div className="flex flex-col gap-2.5">
        {bars.map((b, idx) => {
          const pct = b.valueIdr <= 0 ? 4 : Math.max(8, Math.round((b.valueIdr / maxVal) * 100))
          return (
            <div key={`${b.labelId}-${idx}`} className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--ink-primary)]">
                  {lang === 'en' ? b.labelEn : b.labelId}
                </span>
                <span className="font-mono-num font-bold text-[var(--ink-primary)] money-val">
                  <AnimatedMoney value={b.valueIdr} format={(n) => formatCompact(n, 'IDR', lang)} />
                </span>
              </div>
              <div className="h-[10px] w-full rounded-full bg-[var(--bar-track-bg)] overflow-hidden">
                <div
                  className="h-full rounded-full transition-[width] duration-350 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: toneFill(b.tone),
                  }}
                />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function SplitDonutSvg({
  slices,
  totalLabel,
  totalText,
}: {
  slices: { key: string; label: string; value: number; color: string }[]
  totalLabel: string
  totalText: ReactNode
}) {
  const r = 56
  const c = 2 * Math.PI * r
  const sum = Math.max(1, slices.reduce((acc, s) => acc + Math.max(0, s.value), 0))
  let offsetAcc = 0

  return (
    <div className="relative w-[154px] h-[154px] mx-auto shrink-0">
      <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90" role="img" aria-label={totalLabel}>
        <circle cx="70" cy="70" r={r} fill="none" stroke="var(--bar-track-bg)" strokeWidth="14" />
        {slices
          .filter((s) => s.value > 0)
          .map((s) => {
            const frac = s.value / sum
            const len = Math.max(0, frac * c - 2)
            const dashOffset = -offsetAcc
            offsetAcc += frac * c
            return (
              <circle
                key={s.key}
                cx="70"
                cy="70"
                r={r}
                fill="none"
                stroke={s.color}
                strokeWidth="14"
                strokeLinecap="round"
                strokeDasharray={`${len} ${c}`}
                strokeDashoffset={dashOffset}
                className="transition-[stroke-dasharray,stroke-dashoffset] duration-300 ease-out"
              />
            )
          })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3 pointer-events-none">
        <span className="text-[10.5px] font-medium text-[var(--ink-muted)]">{totalLabel}</span>
        <span className="text-[15px] font-bold font-mono-num text-[var(--ink-primary)] leading-tight mt-0.5 money-val truncate max-w-full">
          {totalText}
        </span>
      </div>
    </div>
  )
}

export function LearnPage({
  user,
  accounts,
  categories,
  summary,
  coolingItems = [],
  checkinStreak = 0,
  baseCurrency,
  onRefresh,
  onUserUpdated,
  onNavigate,
  onOpenCheckin,
}: Props) {
  const { lang, bi } = usePreferences()
  const toast = useToast()
  const bucketMeta = getBucketMeta(lang)
  const activeAccounts = useMemo(() => accounts.filter((a) => !a.is_archived), [accounts])
  const incomeCats = useMemo(() => categories.filter((c) => !c.is_archived && c.kind === 'income'), [categories])

  const [tab, setTab] = useState<LabTab>('drills')
  const tabIdx = tab === 'drills' ? 0 : tab === 'split' ? 1 : tab === 'sim' ? 2 : 3
  const tabSlideCls = useSlideDirection(tabIdx)

  // Tab 1: Scenario Drills
  const [drillIdx, setDrillIdx] = useState(0)
  const drillSlideCls = useSlideDirection(drillIdx)
  const [showTheory, setShowTheory] = useState(false)
  const drillRailRef = useRef<HTMLDivElement>(null)
  const drillPillRef = useRef<HTMLSpanElement>(null)
  const [drillAnswers, setDrillAnswers] = useState<Record<string, string>>(() =>
    readStoredMap('kasku_drills_v2'),
  )
  const activeDrill = SCENARIO_DRILLS[drillIdx] || SCENARIO_DRILLS[0]
  const pickedOptionId = drillAnswers[activeDrill.id] || ''
  const pickedOption = activeDrill.options.find((o) => o.id === pickedOptionId) || null
  useVerticalGlidingPill(drillRailRef, drillPillRef, `${tab}:${drillIdx}`)

  const chooseDrillOption = (drillId: string, optionId: string) => {
    setDrillAnswers((prev) => {
      const next = { ...prev, [drillId]: optionId }
      try {
        localStorage.setItem('kasku_drills_v2', JSON.stringify(next))
      } catch {
        /* ignore */
      }
      return next
    })
  }

  const resetCurrentDrill = () => {
    setDrillAnswers((prev) => {
      const next = { ...prev }
      delete next[activeDrill.id]
      try {
        localStorage.setItem('kasku_drills_v2', JSON.stringify(next))
      } catch {
        /* ignore */
      }
      return next
    })
  }

  // Tab 2: Live Payday & Surplus Auto-Splitter
  const [splitMode, setSplitMode] = useState<'monthly' | 'bonus' | 'custom'>('monthly')
  const [splitAmt, setSplitAmt] = useState(baseCurrency === 'IDR' ? '1000000' : '500')
  const [splitWalletId, setSplitWalletId] = useState(activeAccounts[0]?.id || '')
  const [splitNote, setSplitNote] = useState('')
  const [customNeedsPct, setCustomNeedsPct] = useState(50)
  const [customEduPct, setCustomEduPct] = useState(15)
  const [customHedonPct, setCustomHedonPct] = useState(15)
  const [applyBudgets, setApplyBudgets] = useState(true)
  const [applySavingsJars, setApplySavingsJars] = useState(true)
  const [splitBusy, setSplitBusy] = useState(false)
  const [splitErr, setSplitErr] = useState('')

  // Tab 3: Interactive Decision Sandbox
  const [simTool, setSimTool] = useState<SimTool>('buy')
  const simToolIdx = simTool === 'buy' ? 0 : simTool === 'qris' ? 1 : simTool === 'addon' ? 2 : 3
  const simSlideCls = useSlideDirection(simToolIdx)
  const [itemName, setItemName] = useState('')
  const [itemPrice, setItemPrice] = useState(baseCurrency === 'IDR' ? '250000' : '45')
  const [oldWorks, setOldWorks] = useState(true)
  const [blocksWork, setBlocksWork] = useState(false)
  const [parkBusy, setParkBusy] = useState(false)
  const [qrisPrice, setQrisPrice] = useState(15000)
  const [qrisFreq, setQrisFreq] = useState(4)
  const [sunkOrig, setSunkOrig] = useState('150000')
  const [sunkAddon, setSunkAddon] = useState('60000')
  const [satHours, setSatHours] = useState('3')
  const [satPrice, setSatPrice] = useState('150000')

  // Tab 4: Habits & Mastery Checklist
  const [habitFilter, setHabitFilter] = useState<'all' | 'todo' | 'done'>('all')
  const habitFilterIdx = habitFilter === 'all' ? 0 : habitFilter === 'todo' ? 1 : 2
  const habitSlideCls = useSlideDirection(habitFilterIdx)
  const [checkedRules, setCheckedRules] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem('kasku_ifthen_10') || '{}')
    } catch {
      return {}
    }
  })

  const toggleRule = (id: string) => {
    setCheckedRules((prev) => {
      const next = { ...prev, [id]: !prev[id] }
      try {
        localStorage.setItem('kasku_ifthen_10', JSON.stringify(next))
      } catch {
        /* ignore */
      }
      return next
    })
  }

  // Live Score & Mastery calculations
  const drillsCompleted = SCENARIO_DRILLS.filter((d) => Boolean(drillAnswers[d.id])).length
  const drillsOptimal = SCENARIO_DRILLS.filter((d) => {
    const ans = drillAnswers[d.id]
    return d.options.some((o) => o.id === ans && o.isOptimal)
  }).length
  const rulesDoneCount = PRACTICAL_RULES.filter((r) => checkedRules[r.id]).length
  const decidedCooling = coolingItems.filter((c) => c.status === 'skipped' || c.status === 'bought')
  const skippedCount = coolingItems.filter((c) => c.status === 'skipped').length
  const abandonRate = decidedCooling.length > 0 ? Math.round((skippedCount / decidedCooling.length) * 100) : null
  const coolingSaved = summary?.radar.cooling.saved_minor || 0

  const masteryScore = Math.min(
    100,
    Math.round(
      (drillsCompleted / SCENARIO_DRILLS.length) * 40 +
        (rulesDoneCount / PRACTICAL_RULES.length) * 30 +
        Math.min(1, checkinStreak / 4) * 15 +
        (skippedCount > 0 ? Math.min(1, skippedCount / 3) * 15 : 0),
    ),
  )

  const masteryLabel =
    masteryScore >= 85
      ? bi('Kendali Penuh', 'Full Control')
      : masteryScore >= 60
      ? bi('Taktis', 'Sharp')
      : masteryScore >= 30
      ? bi('Terlatih', 'Building')
      : bi('Baru Mulai', 'Getting Started')

  // Payday split math
  const splitMinor = Math.max(0, toMinor(splitAmt || '0', baseCurrency))
  const emergRatio = (user.emergency_ratio_pct || 60) / 100
  const customSavingsPct = Math.max(0, 100 - customNeedsPct - customEduPct - customHedonPct)

  const alloc = useMemo(() => {
    if (splitMode === 'monthly') {
      const needs = Math.round(splitMinor * 0.55)
      const education = Math.round(splitMinor * 0.15)
      const hedon = Math.round(splitMinor * 0.15)
      const savings = Math.max(0, splitMinor - needs - education - hedon)
      const emergency = Math.round(savings * emergRatio)
      const locked = Math.max(0, savings - emergency)
      return { needs, education, hedon, savings, emergency, locked, pcts: { needs: 55, edu: 15, hedon: 15, sav: 15 } }
    }
    if (splitMode === 'custom') {
      const needs = Math.round(splitMinor * (customNeedsPct / 100))
      const education = Math.round(splitMinor * (customEduPct / 100))
      const hedon = Math.round(splitMinor * (customHedonPct / 100))
      const savings = Math.max(0, splitMinor - needs - education - hedon)
      const emergency = Math.round(savings * emergRatio)
      const locked = Math.max(0, savings - emergency)
      return { needs, education, hedon, savings, emergency, locked, pcts: { needs: customNeedsPct, edu: customEduPct, hedon: customHedonPct, sav: customSavingsPct } }
    }
    const savings = Math.round(splitMinor * 0.5)
    const education = Math.round(splitMinor * 0.3)
    const hedon = Math.max(0, splitMinor - savings - education)
    const emergency = Math.round(savings * emergRatio)
    const locked = Math.max(0, savings - emergency)
    return { needs: 0, education, hedon, savings, emergency, locked, pcts: { needs: 0, edu: 30, hedon: 20, sav: 50 } }
  }, [splitMinor, splitMode, emergRatio, customNeedsPct, customEduPct, customHedonPct, customSavingsPct])

  const handleApplySplit = async (e: FormEvent) => {
    e.preventDefault()
    setSplitErr('')
    if (splitMinor <= 0) {
      setSplitErr(bi('Masukkan nominal lebih dari 0.', 'Enter an amount greater than 0.'))
      return
    }
    const acctId = splitWalletId || activeAccounts[0]?.id
    if (!acctId) {
      setSplitErr(bi('Belum ada dompet aktif.', 'No active wallet found.'))
      return
    }
    setSplitBusy(true)
    try {
      await api('/api/transactions', {
        method: 'POST',
        body: JSON.stringify({
          type: 'income',
          account_id: acctId,
          category_id: incomeCats[0]?.id || undefined,
          amount_minor: splitMinor,
          currency: baseCurrency,
          occurred_at: todayIso(),
          note:
            splitNote.trim() ||
            (splitMode === 'bonus'
              ? bi('Bonus / proyek (Split 50/30/20)', 'Bonus / project (50/30/20)')
              : bi(`Pemasukan (${alloc.pcts.needs}/${alloc.pcts.edu}/${alloc.pcts.hedon}/${alloc.pcts.sav})`, `Income split (${alloc.pcts.needs}/${alloc.pcts.edu}/${alloc.pcts.hedon}/${alloc.pcts.sav})`)),
          source: 'manual',
        }),
      })

      if (applyBudgets && splitMode !== 'bonus') {
        const month = currentMonth()
        const pairs: [BucketKey, number][] = [
          ['needs', alloc.needs],
          ['education', alloc.education],
          ['hedon', alloc.hedon],
          ['savings', alloc.savings],
        ]
        for (const [bucket, lim] of pairs) {
          await api('/api/budgets', {
            method: 'PUT',
            body: JSON.stringify({ month, bucket, limit_minor: lim }),
          })
        }
      }

      if (applySavingsJars && alloc.savings > 0) {
        const res = await api<{ user: User }>('/api/auth/savings', {
          method: 'PATCH',
          body: JSON.stringify({
            savings_emergency_minor: (user.savings_emergency_minor || 0) + alloc.emergency,
            savings_locked_minor: (user.savings_locked_minor || 0) + alloc.locked,
          }),
        })
        onUserUpdated(res.user)
      }

      setSplitNote('')
      toast.success(
        bi(
          `${formatCompact(splitMinor, baseCurrency, lang)} dicatat & dialokasikan!`,
          `${formatCompact(splitMinor, baseCurrency, lang)} logged & allocated!`,
        ),
      )
      onRefresh()
    } catch (err: any) {
      setSplitErr(err?.message || bi('Gagal menerapkan pembagian.', 'Failed to apply split.'))
    } finally {
      setSplitBusy(false)
    }
  }

  const parkQuickItem = async (name: string, amountMinor: number, reason: string) => {
    if (amountMinor <= 0) {
      toast.info(bi('Isi harga barang dulu.', 'Enter item price first.'))
      return
    }
    setParkBusy(true)
    try {
      await api('/api/cooling', {
        method: 'POST',
        body: JSON.stringify({
          name,
          amount_minor: amountMinor,
          currency: baseCurrency,
          reason,
        }),
      })
      toast.success(bi(`"${name}" diparkir 48 jam!`, `"${name}" parked for 48 hours!`))
      onRefresh()
    } catch (err: any) {
      toast.error(err?.message || bi('Gagal memarkir barang.', 'Failed to park item.'))
    } finally {
      setParkBusy(false)
    }
  }

  // Real bucket remaining for Decision Sandbox
  const buyBucket: 'education' | 'hedon' = blocksWork && !oldWorks ? 'education' : blocksWork ? 'education' : 'hedon'
  const targetBucketState = summary?.buckets.find((b) => b.bucket === buyBucket)
  const targetRemaining = targetBucketState ? targetBucketState.limit_minor - targetBucketState.spent_minor : null
  const testPriceMinor = Math.max(0, toMinor(itemPrice || '0', baseCurrency))

  // QRIS 12-month cumulative series
  const qrisMonthly = qrisPrice * qrisFreq * 4
  const qrisSeries = useMemo(() => {
    const pts = []
    let burn = 0
    let saved = 0
    for (let m = 0; m <= 12; m++) {
      pts.push({ m, burn: Math.round(burn), saved: Math.round(saved) })
      burn += qrisMonthly
      saved = (saved + qrisMonthly) * (1 + 0.04 / 12)
    }
    return pts
  }, [qrisMonthly])
  const qrisMaxY = Math.max(100000, qrisSeries[12]?.saved || qrisMonthly * 12)

  // Sunk cost & Time cost math
  const sunkOrigNum = Math.max(0, toMinor(sunkOrig || '0', baseCurrency))
  const sunkAddonNum = Math.max(0, toMinor(sunkAddon || '0', baseCurrency))
  const sunkRatio = sunkOrigNum > 0 ? Math.round((sunkAddonNum / sunkOrigNum) * 100) : 0
  const timeCost = Math.max(0, Number(satHours) || 0) * 25_000
  const satPriceNum = Math.max(0, toMinor(satPrice || '0', baseCurrency))

  const filteredRules = PRACTICAL_RULES.filter((r) => {
    const done = Boolean(checkedRules[r.id])
    if (habitFilter === 'done') return done
    if (habitFilter === 'todo') return !done
    return true
  })

  const moduleCards: { num: string; tabId: LabTab; title: string; sub: string; desc: string; bg: string; text: string }[] = [
    {
      num: '01',
      tabId: 'drills',
      title: bi('Latihan Kasus', 'Case Drills'),
      sub: `${drillsCompleted}/${SCENARIO_DRILLS.length} ${bi('selesai', 'done')}`,
      desc: bi(
        `Uji keputusan di ${SCENARIO_DRILLS.length} situasi jebakan uang (PayLater, QRIS, promo). Aman, tidak mengubah saldomu.`,
        `Test choices across ${SCENARIO_DRILLS.length} real money traps. Safe simulation that never touches your balance.`,
      ),
      bg: 'var(--tile-mint-bg)',
      text: 'var(--tile-mint-ink)',
    },
    {
      num: '02',
      tabId: 'split',
      title: bi('Simulasi Bagi', 'Payday Split'),
      sub: bi('Preset / Custom', 'Preset / Custom'),
      desc: bi(
        'Pecah gaji atau bonus langsung ke pos anggaran dan kantong tabungan dalam satu klik.',
        'Split a paycheck or bonus straight into your budget envelopes and savings jars in one click.',
      ),
      bg: 'var(--tile-sky-bg)',
      text: 'var(--tile-sky-ink)',
    },
    {
      num: '03',
      tabId: 'sim',
      title: bi('Uji Belanja', 'Spend Test'),
      sub: bi('4 alat uji', '4 live tools'),
      desc: bi(
        'Cek harga barang incaran vs sisa budget aslimu, lalu parkir 48 jam kalau masih ragu.',
        'Check any item price against your real remaining budget, then pause 48h if unsure.',
      ),
      bg: 'var(--tile-peach-bg)',
      text: 'var(--tile-peach-ink)',
    },
    {
      num: '04',
      tabId: 'rules',
      title: bi('Kebiasaan & Skor', 'Habits & Score'),
      sub: `${rulesDoneCount}/${PRACTICAL_RULES.length} ${bi('jalan', 'active')}`,
      desc: bi(
        'Pantau skor disiplin finansial dari aktivitasmu dan centang 10 aturan harian.',
        'Track your discipline score across real habits and check off 10 daily rules.',
      ),
      bg: 'var(--bg-subtle)',
      text: 'var(--ink-secondary)',
    },
  ]

  return (
    <div className="flex flex-col gap-5 sm:gap-6 pb-16 md:pb-8">
      {/* HALO LAB Filko + Shakuro Studio Hero */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 surface-card p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11.5px] font-bold px-2.5 py-1 rounded-full bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                <Gamepad2 size={13} aria-hidden="true" />
                {bi('Lab Praktik Interaktif', 'Interactive Practice Lab')}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11.5px] font-bold font-mono-num px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] text-[var(--ink-primary)]">
                <Flame size={13} className="text-[#D94E5A]" aria-hidden="true" />
                <AnimatedNumber value={masteryScore} />/100 · {masteryLabel}
              </span>
            </div>

            <div>
              <h2 className="text-[22px] sm:text-[26px] font-bold tracking-[-0.03em] text-[var(--ink-primary)] leading-tight m-0">
                {bi('Latih insting uangmu dalam 2 menit', 'Train smarter money moves in 2 minutes')}
              </h2>
              <p className="text-[13px] text-[var(--ink-secondary)] mt-1.5 m-0 leading-relaxed max-w-[560px]">
                {bi(
                  'Ruang simulasi aman yang nyambung ke angka KasKu-mu. Pakai buat latihan ambil keputusan sebelum keluar uang, bagi gaji ke pos anggaran, uji harga barang incaran, atau pantau kebiasaan harian.',
                  'A safe sandbox wired to your real KasKu numbers. Use it to practice tough money calls before spending, split paydays into budget envelopes, stress-test purchases, and track daily habits.',
                )}
              </p>
            </div>

            {/* Live Progress Bar */}
            <div className="flex flex-col gap-1.5 pt-1">
              <div className="flex items-center justify-between text-[11.5px]">
                <span className="font-semibold text-[var(--ink-secondary)]">
                  {bi('Skor Praktik KasKu', 'KasKu Practice Score')}
                </span>
                <span className="font-mono-num font-bold text-[var(--accent-primary)]">
                  <AnimatedNumber value={masteryScore} suffix="%" />
                </span>
              </div>
              <div className="h-[8px] rounded-full bg-[var(--bar-track-bg)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#2EC37C] transition-[width] duration-300 ease-out"
                  style={{ width: `${masteryScore}%` }}
                />
              </div>
            </div>
          </div>

          {/* 4 Clear Function Cards explaining every Lab Praktik tool */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
            {moduleCards.map((mc) => {
              const active = tab === mc.tabId
              return (
                <button
                  key={mc.num}
                  type="button"
                  onClick={() => setTab(mc.tabId)}
                  aria-pressed={active}
                  className={`rounded-[16px] p-3.5 text-left border cursor-pointer transition-[border-color,box-shadow,background-color] duration-150 flex flex-col justify-between gap-2 ${
                    active
                      ? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/20'
                      : 'border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                  }`}
                  style={{ background: mc.bg }}
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span className="text-[11px] font-bold font-mono-num" style={{ color: mc.text }}>
                      {mc.num}
                    </span>
                    <span
                      className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-[var(--bg-surface)]/80 border border-[var(--border-hairline)]"
                      style={{ color: mc.text }}
                    >
                      {mc.sub}
                    </span>
                  </div>
                  <div>
                    <div className="text-[13.5px] font-bold text-[var(--ink-primary)] leading-snug">
                      {mc.title}
                    </div>
                    <div className="text-[11.5px] text-[var(--ink-secondary)] mt-1 leading-relaxed">
                      {mc.desc}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        {/* Right: Square-proportioned Alif Frosted Glass Mastery Bento Card */}
        <div className="lg:col-span-5 flex">
          <div className="w-full h-full surface-card p-5 sm:p-6 flex flex-col justify-between gap-5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--accent-primary)]">
                  <Sparkles size={13} aria-hidden="true" />
                  {bi('Peta Kemahiran', 'Mastery Map')}
                </span>
                <div className="text-[18px] font-bold tracking-[-0.02em] text-[var(--ink-primary)] mt-1">
                  {masteryLabel}
                </div>
                <div className="text-[12px] text-[var(--ink-secondary)] mt-0.5">
                  {drillsOptimal}/{SCENARIO_DRILLS.length} {bi('keputusan optimal tercapai', 'optimal decisions reached')}
                </div>
              </div>

              <div className="relative w-[78px] h-[78px] shrink-0">
                <svg viewBox="0 0 84 84" className="w-full h-full -rotate-90" aria-hidden="true">
                  <circle cx="42" cy="42" r="34" fill="none" stroke="var(--bar-track-bg)" strokeWidth="8" />
                  <circle
                    cx="42"
                    cy="42"
                    r="34"
                    fill="none"
                    stroke="var(--accent-mint-vivid)"
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={`${Math.max(0.05, masteryScore / 100) * 213.6} 213.6`}
                    className="transition-[stroke-dasharray] duration-300 ease-out"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-[19px] font-bold font-mono-num leading-none text-[var(--ink-primary)]">
                    <AnimatedNumber value={masteryScore} />
                  </span>
                  <span className="text-[9.5px] font-medium text-[var(--ink-muted)] mt-0.5">/100</span>
                </div>
              </div>
            </div>

            {/* Balanced 2x2 Full-Fill Metric Grid */}
            <div className="grid grid-cols-2 gap-3 my-auto">
              <div className="rounded-[18px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col justify-between gap-2.5 min-h-[112px]">
                <span className="text-[11.5px] font-semibold text-[var(--ink-secondary)]">
                  {bi('Latihan Kasus', 'Case Drills')}
                </span>
                <div>
                  <div className="text-[20px] font-bold font-mono-num text-[var(--ink-primary)] leading-tight">
                    <AnimatedNumber value={drillsCompleted} />/{SCENARIO_DRILLS.length}
                  </div>
                  <div className="h-[6px] rounded-full bg-[var(--bar-track-bg)] overflow-hidden mt-2">
                    <div
                      className="h-full rounded-full bg-[#2EC37C] transition-[width] duration-300"
                      style={{ width: `${Math.round((drillsCompleted / SCENARIO_DRILLS.length) * 100)}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-[18px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col justify-between gap-2.5 min-h-[112px]">
                <span className="text-[11.5px] font-semibold text-[var(--ink-secondary)]">
                  {bi('Kebiasaan Aktif', 'Daily Habits')}
                </span>
                <div>
                  <div className="text-[20px] font-bold font-mono-num text-[var(--ink-primary)] leading-tight">
                    <AnimatedNumber value={rulesDoneCount} />/{PRACTICAL_RULES.length}
                  </div>
                  <div className="h-[6px] rounded-full bg-[var(--bar-track-bg)] overflow-hidden mt-2">
                    <div
                      className="h-full rounded-full bg-[var(--accent-cobalt)] transition-[width] duration-300"
                      style={{ width: `${Math.round((rulesDoneCount / PRACTICAL_RULES.length) * 100)}%` }}
                    />
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenCheckin}
                className="text-left rounded-[18px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] p-4 flex flex-col justify-between gap-2 min-h-[112px] cursor-pointer transition-colors"
              >
                <span className="text-[11.5px] font-semibold text-[var(--ink-secondary)]">
                  {bi('Check-in Rutin', 'Weekly Check-in')}
                </span>
                <div>
                  <div className="text-[16.5px] font-bold text-[var(--ink-primary)] leading-tight">
                    {checkinStreak === 0
                      ? bi('Belum mulai', 'Not started')
                      : bi(`${checkinStreak} Minggu`, `${checkinStreak} ${checkinStreak === 1 ? 'Week' : 'Weeks'}`)}
                  </div>
                  <div className="text-[11px] font-medium text-[var(--accent-primary)] mt-1">
                    {bi('Check-in mingguan →', 'Start weekly check →')}
                  </div>
                </div>
              </button>

              <div className="rounded-[18px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col justify-between gap-2 min-h-[112px]">
                <span className="text-[11.5px] font-semibold text-[var(--ink-secondary)]">
                  {bi('Hemat 48 Jam', 'Saved 48h')}
                </span>
                <div>
                  <div className="text-[17px] font-bold font-mono-num text-[var(--pos-text)] leading-tight money-val">
                    <AnimatedMoney value={coolingSaved} format={(n) => formatCompact(n, baseCurrency, lang)} />
                  </div>
                  <div className="text-[11px] text-[var(--ink-muted)] mt-1">
                    {skippedCount} {bi('barang batal beli', 'items skipped')}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const nextIdx = SCENARIO_DRILLS.findIndex((d) => !drillAnswers[d.id])
                  setDrillIdx(nextIdx >= 0 ? nextIdx : 0)
                  setShowTheory(false)
                  setTab('drills')
                }}
                className="btn btn-primary flex-1 min-h-[42px] rounded-full text-[12.5px] px-4"
              >
                <span>
                  {drillsCompleted < SCENARIO_DRILLS.length
                    ? bi('Lanjut Kasus Berikutnya', 'Continue Next Case')
                    : bi('Ulangi Studi Kasus', 'Replay Case Drills')}
                </span>
                <ChevronRight size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onOpenCheckin}
                className="btn btn-secondary min-h-[42px] rounded-full text-[12px] px-4"
              >
                {bi('Check-in 2 Mnt', '2-Min Check-in')}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Centered Gliding Finstack Tab Strip */}
      <div className="flex items-center justify-center w-full sticky top-[calc(max(1rem,env(safe-area-inset-top))+60px)] md:top-3 z-[15] pointer-events-none">
        <GlidingTabs
          dataTour="learn-tabs"
          variant="finstack"
          fullWidthMobile
          enableArrowShortcut
          ariaLabel={bi('Menu lab praktik', 'Practice lab sections')}
          value={tab}
          onChange={(id) => setTab(id)}
          className="pointer-events-auto"
          items={[
            { id: 'drills', label: bi('Latihan Kasus', 'Case Drills'), shortLabel: bi('Kasus', 'Cases'), icon: <Gamepad2 size={14} aria-hidden="true" /> },
            { id: 'split', label: bi('Simulasi Bagi', 'Payday Split'), shortLabel: bi('Bagi', 'Split'), icon: <Wallet size={14} aria-hidden="true" /> },
            { id: 'sim', label: bi('Uji Belanja', 'Spend Test'), shortLabel: bi('Uji', 'Test'), icon: <FlaskConical size={14} aria-hidden="true" /> },
            { id: 'rules', label: bi('Kebiasaan & Skor', 'Habits & Score'), shortLabel: bi('Skor', 'Habits'), icon: <Target size={14} aria-hidden="true" /> },
          ]}
        />
      </div>

      {/* TAB 1: Interactive Scenario Drills */}
      {tab === 'drills' && (
        <div data-tour="learn-content" key="drills" className={`${tabSlideCls} grid grid-cols-1 lg:grid-cols-12 gap-5 items-start`}>
          {/* Active Case Stage */}
          <section key={activeDrill.id} className={`${drillSlideCls} lg:col-span-8 surface-card p-5 sm:p-6 flex flex-col gap-5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                  {lang === 'en' ? activeDrill.tagEn : activeDrill.tagId}
                </span>
                <span className="text-[11px] font-mono-num text-[var(--ink-muted)]">
                  {bi('Kasus', 'Case')} {drillIdx + 1}/{SCENARIO_DRILLS.length} · {lang === 'en' ? activeDrill.durationEn : activeDrill.durationId}
                </span>
              </div>
              {pickedOption && (
                <button
                  type="button"
                  onClick={resetCurrentDrill}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] bg-transparent border-0 p-0 cursor-pointer"
                >
                  <RotateCcw size={13} aria-hidden="true" />
                  {bi('Ulangi', 'Retry')}
                </button>
              )}
            </div>

            <div>
              <h3 className="text-[19px] sm:text-[21px] font-bold text-[var(--ink-primary)] tracking-[-0.02em] m-0">
                {lang === 'en' ? activeDrill.titleEn : activeDrill.titleId}
              </h3>
              <p className="text-[13.5px] text-[var(--ink-secondary)] leading-relaxed mt-2 m-0">
                {lang === 'en' ? activeDrill.situationEn : activeDrill.situationId}
              </p>
            </div>

            <div className="rounded-[12px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-3.5 py-2.5 text-[12px] text-[var(--ink-secondary)] leading-relaxed">
              <strong className="text-[var(--ink-primary)]">{bi('Cara pakai: ', 'How it works: ')}</strong>
              {bi(
                'Pilih salah satu opsi A, B, atau C buat melihat perbandingan dampak Rupiahnya. Latihan ini simulasi aman dan tidak mengubah saldo dompetmu.',
                'Pick option A, B, or C to compare real Rupiah outcomes. This is a safe simulation and does not change your wallet balance.',
              )}
            </div>

            {/* Interactive Theory & Formula Card (toggleable anytime, auto-visible after answer) */}
            <div className="rounded-[16px] bg-[var(--accent-cobalt-soft)] border border-[var(--accent-cobalt-border)] overflow-hidden">
              <button
                type="button"
                aria-expanded={Boolean(pickedOption) || showTheory}
                onClick={() => setShowTheory((v) => !v)}
                className="w-full flex items-center justify-between gap-3 px-4 py-3 bg-transparent border-0 text-left cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 text-[12.5px] font-bold text-[var(--accent-cobalt)]">
                  <BookOpen size={15} aria-hidden="true" />
                  {bi('Teori & Rumus Kasus', 'Case Concept & Formula')}: {lang === 'en' ? activeDrill.theoryTitleEn : activeDrill.theoryTitleId}
                </span>
                <ChevronDown
                  size={15}
                  aria-hidden="true"
                  className={`shrink-0 text-[var(--accent-cobalt)] transition-transform duration-180 ${
                    Boolean(pickedOption) || showTheory ? 'rotate-180' : ''
                  }`}
                />
              </button>
              <div className="kasku-expand" data-open={Boolean(pickedOption) || showTheory}>
                <div className="kasku-expand-inner">
                  <div className="px-4 pb-3.5 pt-0 flex flex-col gap-2.5">
                    <p className="text-[12.5px] text-[var(--ink-primary)] m-0 leading-relaxed">
                      {lang === 'en' ? activeDrill.theoryBodyEn : activeDrill.theoryBodyId}
                    </p>
                    <div className="rounded-[10px] bg-[var(--bg-surface)] border border-[var(--accent-cobalt-border)] px-3 py-2 text-[12px] font-mono-num font-bold text-[var(--accent-cobalt)]">
                      {lang === 'en' ? activeDrill.formulaEn : activeDrill.formulaId}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              {activeDrill.options.map((opt, idx) => {
                const letter = String.fromCharCode(65 + idx)
                const selected = pickedOptionId === opt.id
                const showResult = Boolean(pickedOption)
                const cls = selected
                  ? opt.isOptimal
                    ? 'bg-[var(--pos-bg)] border-[var(--pos-bar)] text-[var(--ink-primary)]'
                    : 'bg-[var(--neg-bg)] border-[var(--neg-bar)] text-[var(--ink-primary)]'
                  : showResult && opt.isOptimal
                  ? 'bg-[var(--pos-bg)]/55 border-[var(--pos-border)] text-[var(--ink-primary)]'
                  : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] hover:border-[var(--border-strong)] text-[var(--ink-primary)]'
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => chooseDrillOption(activeDrill.id, opt.id)}
                    className={`w-full text-left p-4 rounded-[14px] border cursor-pointer transition-colors flex items-start gap-3 ${cls}`}
                  >
                    <span
                      className={`w-7 h-7 rounded-full text-[12px] font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                        selected
                          ? opt.isOptimal
                            ? 'bg-[var(--pos-bar)] text-[var(--pos-bar-ink)]'
                            : 'bg-[var(--neg-bar)] text-[var(--neg-bar-ink)]'
                          : 'bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--ink-primary)]'
                      }`}
                    >
                      {selected && opt.isOptimal ? <Check size={14} /> : letter}
                    </span>
                    <div className="min-w-0 flex-1">
                      <span className="text-[13.5px] font-semibold leading-snug block">
                        {lang === 'en' ? opt.labelEn : opt.labelId}
                      </span>
                      {showResult && opt.isOptimal && !selected && (
                        <span className="text-[11px] font-bold text-[var(--pos-text)] mt-1 inline-block">
                          {bi('Langkah paling aman', 'Best move')}
                        </span>
                      )}
                    </div>
                  </button>
                )
              })}
            </div>

            {pickedOption && (
              <div className="kasku-popover-enter flex flex-col gap-4 pt-3 border-t border-[var(--border-hairline)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {pickedOption.isOptimal ? (
                      <CheckCircle2 size={18} className="text-[var(--pos-bar)] shrink-0" aria-hidden="true" />
                    ) : (
                      <AlertTriangle size={18} className="text-[var(--neg-bar)] shrink-0" aria-hidden="true" />
                    )}
                    <h4 className="text-[15px] font-bold text-[var(--ink-primary)] m-0">
                      {lang === 'en' ? pickedOption.verdictTitleEn : pickedOption.verdictTitleId}
                    </h4>
                  </div>
                  <span
                    className={`text-[11.5px] font-bold font-mono-num px-2.5 py-0.5 rounded-full ${
                      pickedOption.isOptimal
                        ? 'bg-[var(--pos-bg)] text-[var(--pos-text)]'
                        : 'bg-[var(--neg-bg)] text-[var(--neg-text)]'
                    }`}
                  >
                    {lang === 'en' ? pickedOption.deltaLabelEn : pickedOption.deltaLabelId}
                  </span>
                </div>

                <p className="text-[13px] text-[var(--ink-secondary)] leading-relaxed m-0">
                  {lang === 'en' ? pickedOption.feedbackEn : pickedOption.feedbackId}
                </p>

                <DrillConsequenceChart bars={pickedOption.bars} lang={lang} />

                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                  <div className="flex flex-wrap gap-2">
                    {pickedOption.actionKind === 'park' && (
                      <button
                        type="button"
                        disabled={parkBusy}
                        onClick={() =>
                          parkQuickItem(
                            pickedOption.actionItemName || activeDrill.titleId,
                            baseCurrency === 'IDR' ? (pickedOption.actionAmountIdr || activeDrill.amountIdr) : Math.max(500, Math.round((pickedOption.actionAmountIdr || 250000) / 150)),
                            bi('Diparkir dari Latihan Kasus Lab Praktik', 'Parked from Practice Lab drill'),
                          )
                        }
                        className="btn btn-secondary rounded-full min-h-[36px] text-xs"
                      >
                        <Clock size={14} aria-hidden="true" />
                        {bi('Coba Parkir 48 Jam', 'Try 48h Pause')}
                      </button>
                    )}
                    {pickedOption.actionKind === 'split' && (
                      <button
                        type="button"
                        onClick={() => {
                          setSplitMode('bonus')
                          setSplitAmt(baseCurrency === 'IDR' ? String(pickedOption.actionAmountIdr || 1000000) : '100')
                          setTab('split')
                        }}
                        className="btn btn-secondary rounded-full min-h-[36px] text-xs"
                      >
                        <Wallet size={14} aria-hidden="true" />
                        {bi('Buka di Bagi Pemasukan', 'Open in Payday Split')}
                      </button>
                    )}
                    {pickedOption.actionKind === 'budgets' && (
                      <button type="button" onClick={() => onNavigate('budgets')} className="btn btn-secondary rounded-full min-h-[36px] text-xs">
                        {bi('Atur Anggaran', 'Open Budgets')}
                        <ArrowUpRight size={13} aria-hidden="true" />
                      </button>
                    )}
                    {pickedOption.actionKind === 'debts' && (
                      <button type="button" onClick={() => onNavigate('debts')} className="btn btn-secondary rounded-full min-h-[36px] text-xs">
                        {bi('Simulasi PayLater', 'PayLater Simulator')}
                        <ArrowUpRight size={13} aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setDrillIdx((i) => (i + 1) % SCENARIO_DRILLS.length)}
                    className="btn btn-primary rounded-full min-h-[36px] text-xs px-4"
                  >
                    <span>{bi('Kasus Berikutnya', 'Next Case')}</span>
                    <ChevronRight size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Right Queue Rail */}
          <aside className="lg:col-span-4 surface-card p-5 flex flex-col gap-3.5">
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[14.5px] font-bold text-[var(--ink-primary)] m-0">
                  {bi('Daftar Kasus', 'Case Queue')}
                </h3>
                <span className="text-xs font-mono-num font-bold text-[var(--accent-primary)]">
                  {drillsCompleted}/{SCENARIO_DRILLS.length}
                </span>
              </div>
              <p className="text-[11.5px] text-[var(--ink-secondary)] m-0 leading-snug">
                {bi(
                  'Pilih kasus mana saja untuk dicoba. Progres tersimpan otomatis.',
                  'Pick any case to practice. Progress saves automatically.',
                )}
              </p>
            </div>

            <div ref={drillRailRef} className="kasku-gliding-rail flex flex-col gap-1.5">
              <span
                ref={drillPillRef}
                aria-hidden="true"
                className="kasku-gliding-rail-pill"
                style={{ opacity: 0 }}
              />
              {SCENARIO_DRILLS.map((d, idx) => {
                const ans = drillAnswers[d.id]
                const isDone = Boolean(ans)
                const isBest = d.options.some((o) => o.id === ans && o.isOptimal)
                const isAct = idx === drillIdx
                return (
                  <button
                    key={d.id}
                    type="button"
                    data-rail-active={isAct ? 'true' : 'false'}
                    onClick={() => {
                      setDrillIdx(idx)
                      setShowTheory(false)
                    }}
                    className={`kasku-gliding-rail-item w-full text-left p-3 rounded-[14px] border cursor-pointer transition-colors flex items-center gap-3 ${
                      isAct
                        ? 'text-[var(--nav-active-text)] border-transparent'
                        : 'bg-[var(--bg-canvas)] text-[var(--ink-primary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                        isDone
                          ? isBest
                            ? isAct
                              ? 'bg-[var(--nav-active-chip-bg)] text-[var(--nav-active-text)]'
                              : 'bg-[#2EC37C] text-[#0E0F12]'
                            : 'bg-[#E8960C] text-[#0E0F12]'
                          : isAct
                          ? 'bg-[var(--nav-active-chip-bg)] text-[var(--nav-active-text)]'
                          : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border border-[var(--border-strong)]'
                      }`}
                    >
                      {isDone ? <Check size={12} /> : idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] font-semibold truncate">
                        {lang === 'en' ? d.titleEn : d.titleId}
                      </div>
                      <div className={`text-[10.5px] ${isAct ? 'text-[var(--nav-active-muted)]' : 'text-[var(--ink-secondary)]'}`}>
                        {lang === 'en' ? d.tagEn : d.tagId}
                        {isDone ? (isBest ? bi(' · Tepat', ' · Optimal') : bi(' · Dicoba', ' · Tried')) : ''}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          </aside>
        </div>
      )}

      {/* TAB 2: Live Payday & Surplus Auto-Splitter with Donut + Custom % */}
      {tab === 'split' && (
        <section data-tour="learn-content" key="split" className={`${tabSlideCls} surface-card p-5 sm:p-6 flex flex-col gap-5`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[var(--ink-primary)] m-0">
                {bi('Simulasi & Catat Bagi Pemasukan', 'Simulate & Log Payday Split')}
              </h2>
              <p className="text-xs text-[var(--ink-muted)] mt-1 m-0 leading-relaxed">
                {bi(
                  'Masukkan gaji bulanan atau bonus, atur rasio sendiri bila perlu, lalu catat & terapkan ke pos anggaran sekaligus.',
                  'Enter a paycheck or bonus, customize percentages if needed, and log + allocate in one submit.',
                )}
              </p>
            </div>
            <GlidingTabs
              variant="seg"
              roleMode="group"
              ariaLabel={bi('Mode pembagian', 'Split mode')}
              value={splitMode}
              onChange={(id) => setSplitMode(id)}
              items={[
                { id: 'monthly', label: bi('Bulanan', 'Monthly') },
                { id: 'bonus', label: bi('Bonus 50/30/20', 'Bonus'), shortLabel: bi('Bonus', 'Bonus') },
                { id: 'custom', label: 'Custom %' },
              ]}
            />
          </div>

          <form onSubmit={handleApplySplit} noValidate className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="split-amt" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                    {bi('Nominal Masuk', 'Income Amount')} ({baseCurrency})
                  </label>
                  <MoneyInput
                    id="split-amt"
                    currency={baseCurrency}
                    value={splitAmt}
                    onChange={setSplitAmt}
                    className="input-field font-mono-num text-base font-bold"
                  />
                </div>
                <div>
                  <label htmlFor="split-wallet" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                    {bi('Masuk ke Dompet', 'Deposit to Wallet')}
                  </label>
                  <CustomSelect
                    id="split-wallet"
                    value={splitWalletId || activeAccounts[0]?.id || ''}
                    onChange={setSplitWalletId}
                    ariaLabel={bi('Dompet tujuan', 'Target wallet')}
                    options={activeAccounts.map((a) => ({
                      value: a.id,
                      label: localizeAccountName(a.name, lang),
                      meta: a.currency,
                    }))}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="split-note" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                  {bi('Catatan (opsional)', 'Note (optional)')}
                </label>
                <input
                  id="split-note"
                  value={splitNote}
                  onChange={(e) => setSplitNote(e.target.value)}
                  placeholder={splitMode === 'bonus' ? bi('Honor proyek / THR', 'Freelance bonus') : bi('Uang bulanan', 'Monthly paycheck')}
                  className="input-field"
                />
              </div>

              <div className="kasku-expand" data-open={splitMode === 'custom'} aria-hidden={splitMode !== 'custom'}>
                <div className="kasku-expand-inner">
                  <div className="rounded-[14px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col gap-3.5">
                    <RangeSlider
                      id="cust-needs"
                      label={bucketMeta.needs.label}
                      valueText={`${customNeedsPct}%`}
                      min={0}
                      max={80}
                      step={5}
                      value={customNeedsPct}
                      onChange={(v) => {
                        const maxAllowed = 100 - customEduPct - customHedonPct
                        setCustomNeedsPct(Math.min(v, maxAllowed))
                      }}
                    />
                    <RangeSlider
                      id="cust-edu"
                      label={bucketMeta.education.label}
                      valueText={`${customEduPct}%`}
                      min={0}
                      max={50}
                      step={5}
                      value={customEduPct}
                      onChange={(v) => {
                        const maxAllowed = 100 - customNeedsPct - customHedonPct
                        setCustomEduPct(Math.min(v, maxAllowed))
                      }}
                    />
                    <RangeSlider
                      id="cust-hedon"
                      label={bucketMeta.hedon.label}
                      valueText={`${customHedonPct}%`}
                      min={0}
                      max={50}
                      step={5}
                      value={customHedonPct}
                      onChange={(v) => {
                        const maxAllowed = 100 - customNeedsPct - customEduPct
                        setCustomHedonPct(Math.min(v, maxAllowed))
                      }}
                    />
                    <div className="flex items-center justify-between text-xs pt-2 border-t border-[var(--border-hairline)]">
                      <span className="font-semibold text-[var(--ink-secondary)]">{bi('Otomatis masuk Tabungan', 'Auto Savings slice')}</span>
                      <span className="font-mono-num font-bold text-[var(--pos-text)]">{customSavingsPct}%</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-[14px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex flex-col gap-3">
                {splitMode !== 'bonus' && (
                  <ToggleSwitch
                    checked={applyBudgets}
                    onChange={setApplyBudgets}
                    size="sm"
                    label={bi('Perbarui batas pos anggaran bulan ini otomatis', 'Update this month’s budget limits automatically')}
                  />
                )}
                <ToggleSwitch
                  checked={applySavingsJars}
                  onChange={setApplySavingsJars}
                  size="sm"
                  label={bi('Tambahkan porsi Tabungan ke Darurat Cair & Target Kunci', 'Add Savings share into Emergency & Locked Goal jars')}
                />
              </div>

              {splitErr && <div role="alert" className="text-xs font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] px-3.5 py-2.5 rounded-[10px]">{splitErr}</div>}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button type="button" className="btn btn-ghost text-xs" onClick={() => onNavigate('budgets')}>
                  <span>{bi('Lihat halaman Anggaran', 'Open Budgets')}</span>
                  <ArrowUpRight size={14} aria-hidden="true" />
                </button>
                <button type="submit" className="btn btn-primary rounded-full px-6" disabled={splitBusy}>
                  <Check size={16} aria-hidden="true" />
                  <span>{splitBusy ? bi('Memproses...', 'Applying...') : bi('Catat & Terapkan', 'Log & Apply')}</span>
                </button>
              </div>
            </div>

            {/* Right: Live Finstack Donut + Breakdown */}
            <div className="lg:col-span-5 rounded-[18px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-5 flex flex-col gap-4">
              <SplitDonutSvg
                slices={[
                  { key: 'needs', label: bucketMeta.needs.label, value: alloc.needs, color: bucketMeta.needs.color },
                  { key: 'education', label: bucketMeta.education.label, value: alloc.education, color: bucketMeta.education.color },
                  { key: 'hedon', label: bucketMeta.hedon.label, value: alloc.hedon, color: bucketMeta.hedon.color },
                  { key: 'savings', label: bucketMeta.savings.label, value: alloc.savings, color: bucketMeta.savings.color },
                ]}
                totalLabel={bi('Total Dibagi', 'Total Split')}
                totalText={<AnimatedMoney value={splitMinor} format={(n) => formatCompact(n, baseCurrency, lang)} />}
              />

              {/* Stacked Proportional Bar */}
              <div className="h-[10px] rounded-full overflow-hidden flex bg-[var(--bar-track-bg)]">
                {alloc.pcts.needs > 0 && <div className="transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]" style={{ width: `${alloc.pcts.needs}%`, backgroundColor: bucketMeta.needs.color }} />}
                {alloc.pcts.edu > 0 && <div className="transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]" style={{ width: `${alloc.pcts.edu}%`, backgroundColor: bucketMeta.education.color }} />}
                {alloc.pcts.hedon > 0 && <div className="transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]" style={{ width: `${alloc.pcts.hedon}%`, backgroundColor: bucketMeta.hedon.color }} />}
                {alloc.pcts.sav > 0 && <div className="transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]" style={{ width: `${alloc.pcts.sav}%`, backgroundColor: bucketMeta.savings.color }} />}
              </div>

              <div className="space-y-2 text-xs">
                {splitMode !== 'bonus' && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 font-semibold text-[var(--ink-secondary)]">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: bucketMeta.needs.color }} />
                      {alloc.pcts.needs}% {bucketMeta.needs.label}
                    </span>
                    <span className="font-mono-num font-bold text-[var(--ink-primary)] money-val">
                      <AnimatedMoney value={alloc.needs} format={(n) => formatMoney(n, baseCurrency, lang)} />
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-semibold text-[var(--ink-secondary)]">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: bucketMeta.education.color }} />
                    {alloc.pcts.edu}% {bucketMeta.education.label}
                  </span>
                  <span className="font-mono-num font-bold text-[var(--ink-primary)] money-val">
                    <AnimatedMoney value={alloc.education} format={(n) => formatMoney(n, baseCurrency, lang)} />
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-semibold text-[var(--ink-secondary)]">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: bucketMeta.hedon.color }} />
                    {alloc.pcts.hedon}% {bucketMeta.hedon.label}
                  </span>
                  <span className="font-mono-num font-bold text-[var(--ink-primary)] money-val">
                    <AnimatedMoney value={alloc.hedon} format={(n) => formatMoney(n, baseCurrency, lang)} />
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-hairline)]">
                  <span className="inline-flex items-center gap-2 font-semibold text-[var(--pos-text)]">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: bucketMeta.savings.color }} />
                    {alloc.pcts.sav}% {bucketMeta.savings.label}
                  </span>
                  <span className="font-mono-num font-bold text-[var(--pos-text)] money-val">
                    <AnimatedMoney value={alloc.savings} format={(n) => formatMoney(n, baseCurrency, lang)} />
                  </span>
                </div>
                <div className="pl-4 text-[11px] font-mono-num text-[var(--ink-muted)] flex justify-between">
                  <span>{bi('Darurat Cair', 'Emergency')}</span>
                  <AnimatedMoney value={alloc.emergency} format={(n) => formatCompact(n, baseCurrency, lang)} />
                </div>
                <div className="pl-4 text-[11px] font-mono-num text-[var(--ink-muted)] flex justify-between">
                  <span>{bi('Target Kunci', 'Locked Goal')}</span>
                  <AnimatedMoney value={alloc.locked} format={(n) => formatCompact(n, baseCurrency, lang)} />
                </div>
              </div>
            </div>
          </form>
        </section>
      )}

      {/* TAB 3: Interactive 4-Tool Decision Sandbox */}
      {tab === 'sim' && (
        <div data-tour="learn-content" key="sim" className={`${tabSlideCls} flex flex-col gap-4`}>
          <div className="flex items-start">
            <GlidingTabs
              variant="finstack"
              roleMode="group"
              ariaLabel={bi('Pilih alat uji', 'Choose simulator tool')}
              value={simTool}
              onChange={(id) => setSimTool(id)}
              items={[
                { id: 'buy', label: bi('Beli vs 48 Jam', 'Buy vs 48h'), shortLabel: bi('48 Jam', '48h') },
                { id: 'qris', label: bi('Efek QRIS 12 Bln', 'QRIS 12-Mo Curve'), shortLabel: 'QRIS' },
                { id: 'addon', label: bi('Batas Aksesori 35%', '35% Add-On Cap'), shortLabel: '35%' },
                { id: 'time', label: bi('Biaya Waktu Scroll', 'Research Time'), shortLabel: bi('Waktu', 'Time') },
              ]}
            />
          </div>

          <div key={simTool} className={`${simSlideCls} surface-card p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start`}>
            {simTool === 'buy' && (
              <>
                <div className="lg:col-span-5 flex flex-col gap-4">
                  <div>
                    <h3 className="text-[16px] font-bold text-[var(--ink-primary)] m-0">
                      {bi('Uji Beli vs Parkir 48 Jam', 'Buy vs 48h Pause Tester')}
                    </h3>
                    <p className="text-xs text-[var(--ink-muted)] mt-1 m-0">
                      {bi('Bandingkan langsung dengan sisa saldo posmu bulan ini.', 'Checks directly against your live remaining bucket balance.')}
                    </p>
                  </div>
                  <div>
                    <label htmlFor="lab-item" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Barang incaran', 'Item name')}</label>
                    <input id="lab-item" value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder={bi('Router Wi-Fi 6 / TWS', 'Wi-Fi 6 Router / Earbuds')} className="input-field" />
                  </div>
                  <div>
                    <label htmlFor="lab-price" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Harga', 'Price')} ({baseCurrency})</label>
                    <MoneyInput id="lab-price" currency={baseCurrency} value={itemPrice} onChange={setItemPrice} />
                  </div>
                  <div className="rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col gap-3">
                    <ToggleSwitch checked={oldWorks} onChange={setOldWorks} size="sm" label={bi('Barang lama masih jalan normal?', 'Does your current one still work?')} />
                    <ToggleSwitch checked={blocksWork} onChange={setBlocksWork} size="sm" label={bi('Beneran nghambat tugas minggu ini?', 'Is it blocking real work this week?')} />
                  </div>
                </div>

                <div className="lg:col-span-7 flex flex-col gap-4">
                  <div className={`rounded-[16px] border p-5 flex flex-col gap-2 ${buyBucket === 'hedon' ? 'bg-[var(--warn-bg)] border-[var(--warn-border)] text-[var(--warn-text)]' : 'bg-[var(--pos-bg)] border-[var(--pos-border)] text-[var(--pos-text)]'}`}>
                    <div className="text-[15px] font-bold">
                      {buyBucket === 'hedon'
                        ? bi('Masuk Pos Hedon: Tahan 48 Jam Dulu', 'Counts as Fun: Pause 48h First')
                        : bi('Sah Masuk Pos Belajar & Kerja', 'Valid Growth / Work Purchase')}
                    </div>
                    <p className="text-xs text-[var(--ink-primary)]/85 m-0 leading-relaxed">
                      {buyBucket === 'hedon'
                        ? bi('Kalau alat lama masih normal, anggap ini keinginan spek. Parkir 48 jam biar keputusan tenang.', 'Since your current setup still works, pause 48 hours so impulse hype wears off.')
                        : bi('Ada hambatan nyata minggu ini. Pastikan sisa pos Belajar cukup sebelum bayar tunai.', 'There is a real blocker this week. Confirm your Growth bucket covers it in cash.')}
                    </p>
                  </div>

                  {targetRemaining !== null && (
                    <div className="rounded-[16px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col gap-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[var(--ink-secondary)]">
                          {bi(`Sisa pos ${bucketMeta[buyBucket].label} bulan ini`, `Remaining ${bucketMeta[buyBucket].label} balance`)}
                        </span>
                        <span className={`font-mono-num font-bold ${targetRemaining < testPriceMinor ? 'text-[var(--neg-text)]' : 'text-[var(--pos-text)]'}`}>
                          <AnimatedMoney value={targetRemaining} format={(n) => formatMoney(n, baseCurrency, lang)} />
                        </span>
                      </div>
                      <div className="h-[10px] rounded-full bg-[var(--bar-track-bg)] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                          style={{
                            width: `${targetRemaining <= 0 ? 100 : Math.min(100, Math.round((testPriceMinor / Math.max(1, targetRemaining)) * 100))}%`,
                            backgroundColor: testPriceMinor > targetRemaining ? 'var(--chart-magenta)' : 'var(--chart-azure)',
                          }}
                        />
                      </div>
                      <span className="text-[11px] text-[var(--ink-muted)]">
                        {testPriceMinor > targetRemaining ? (
                          <>
                            {bi('Lewat sisa pos sebesar ', 'Over remaining limit by ')}
                            <AnimatedMoney value={testPriceMinor - targetRemaining} format={(n) => formatCompact(n, baseCurrency, lang)} />.
                          </>
                        ) : (
                          bi('Masih muat di sisa anggaran bulan ini.', 'Fits inside this month’s remaining bucket.')
                        )}
                      </span>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={parkBusy}
                    onClick={() =>
                      parkQuickItem(
                        itemName.trim() || bi('Rencana belanja', 'Planned purchase'),
                        testPriceMinor,
                        bi('Dari Uji Belanja Lab Praktik', 'From Practice Lab Spend Test'),
                      )
                    }
                    className="btn btn-primary rounded-full self-start px-5"
                  >
                    <Clock size={15} aria-hidden="true" />
                    <span>{parkBusy ? bi('Memarkir...', 'Parking...') : bi('Parkir 48 Jam Sekarang', 'Park for 48h Now')}</span>
                  </button>
                </div>
              </>
            )}

            {simTool === 'qris' && (
              <>
                <div className="lg:col-span-5 flex flex-col gap-4">
                  <div>
                    <h3 className="text-[16px] font-bold text-[var(--ink-primary)] m-0">
                      {bi('Kurva Efek QRIS 12 Bulan', '12-Month QRIS Leak Curve')}
                    </h3>
                    <p className="text-xs text-[var(--ink-muted)] mt-1 m-0">
                      {bi('Bandingkan total bocor halus vs kalau dialihkan ke tabungan 4%/thn.', 'Compare small frequent taps vs saving them at 4%/yr.')}
                    </p>
                  </div>
                  <RangeSlider id="qris-price" label={bi('Sekali jajan', 'Per tap')} valueText={formatMoney(qrisPrice, 'IDR', lang)} min={10000} max={40000} step={5000} value={qrisPrice} onChange={setQrisPrice} />
                  <RangeSlider id="qris-freq" label={bi('Frekuensi / minggu', 'Times / week')} valueText={`${qrisFreq}x / ${bi('minggu', 'week')}`} min={1} max={14} step={1} value={qrisFreq} onChange={setQrisFreq} />
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div className="card-finstack-rose !rounded-[14px] p-3.5">
                      <div className="text-[11px] text-[var(--ink-secondary)]">{bi('Terpakai / bln', 'Spent / mo')}</div>
                      <div className="text-[17px] font-bold font-mono-num text-[var(--neg-text)] mt-0.5 money-val">
                        <AnimatedMoney value={qrisMonthly} format={(n) => formatCompact(n, 'IDR', lang)} />
                      </div>
                    </div>
                    <div className="card-finstack-mint !rounded-[14px] p-3.5">
                      <div className="text-[11px] text-[var(--ink-secondary)]">{bi('Jika ditabung 1 thn', 'Saved in 1 yr')}</div>
                      <div className="text-[17px] font-bold font-mono-num text-[var(--pos-text)] mt-0.5 money-val">
                        <AnimatedMoney value={qrisSeries[12]?.saved || 0} format={(n) => formatCompact(n, 'IDR', lang)} />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-7 rounded-[16px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col gap-3 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--ink-primary)]">
                      {bi('Proyeksi 12 Bulan', '12-Month Projection')}
                    </span>
                    <div className="flex flex-wrap items-center justify-end gap-3 ml-auto text-[11px] font-medium text-[var(--ink-secondary)]">
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <span className="w-2.5 h-2.5 rounded-full bg-[var(--chart-azure)] shrink-0" />
                        {bi('Disimpan (4%/thn)', 'Saved (4%/yr)')}
                      </span>
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <span className="w-2.5 h-2.5 rounded-full bg-[var(--chart-magenta)] shrink-0" />
                        {bi('Terpakai polos', 'Spent cumulative')}
                      </span>
                    </div>
                  </div>
                  <div className="w-full min-w-0">
                    <svg viewBox="0 0 560 224" className="w-full h-[220px] block" role="img" aria-label={bi('Kurva 12 bulan QRIS', '12-month QRIS curve')}>
                      <defs>
                        <linearGradient id="qris-sav-a" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="var(--chart-azure)" stopOpacity="0.2" />
                          <stop offset="100%" stopColor="var(--chart-azure)" stopOpacity="0.01" />
                        </linearGradient>
                      </defs>
                      {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                        const y = 20 + 172 * (1 - t)
                        return (
                          <g key={t}>
                            <line x1="64" x2="540" y1={y} y2={y} stroke="var(--border-hairline)" strokeDasharray="3 4" />
                            <text x="56" y={y + 4} textAnchor="end" fontSize="10.5" fill="var(--ink-muted)" fontFamily="'Plus Jakarta Sans', sans-serif">
                              {formatCompact(Math.round(qrisMaxY * t), 'IDR', lang).replace('Rp ', '')}
                            </text>
                          </g>
                        )
                      })}
                      {(() => {
                        const xAt = (m: number) => 64 + (m / 12) * 476
                        const yAt = (v: number) => 192 - (v / qrisMaxY) * 172
                        const savLine = qrisSeries.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(p.m).toFixed(1)} ${yAt(p.saved).toFixed(1)}`).join(' ')
                        const burnLine = qrisSeries.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(p.m).toFixed(1)} ${yAt(p.burn).toFixed(1)}`).join(' ')
                        const savArea = `${savLine} L ${xAt(12)} 192 L ${xAt(0)} 192 Z`
                        return (
                          <>
                            <path d={savArea} fill="url(#qris-sav-a)" />
                            <path d={burnLine} fill="none" stroke="var(--chart-magenta)" strokeWidth="2.3" strokeDasharray="5 4" strokeLinecap="round" />
                            <path d={savLine} fill="none" stroke="var(--chart-azure)" strokeWidth="2.6" strokeLinecap="round" />
                            <circle cx={xAt(12)} cy={yAt(qrisSeries[12].saved)} r="4.5" fill="var(--bg-surface)" stroke="var(--chart-azure)" strokeWidth="2.4" />
                            <circle cx={xAt(12)} cy={yAt(qrisSeries[12].burn)} r="3.5" fill="var(--chart-magenta)" />
                          </>
                        )
                      })()}
                      {[0, 3, 6, 9, 12].map((m) => (
                        <text key={m} x={64 + (m / 12) * 476} y="212" textAnchor="middle" fontSize="10.5" fill="var(--ink-muted)" fontFamily="'Plus Jakarta Sans', sans-serif">
                          {m === 0 ? '0' : `${bi('B', 'M')}${m}`}
                        </text>
                      ))}
                    </svg>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--border-hairline)] text-[11px]">
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[var(--ink-muted)]">{bi('Disimpan B12', 'Saved M12')}</span>
                      <span className="font-mono-num font-bold text-[var(--pos-text)] money-val">
                        <AnimatedMoney value={qrisSeries[12]?.saved || 0} format={(n) => formatCompact(n, 'IDR', lang)} />
                      </span>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[var(--ink-muted)]">{bi('Terpakai B12', 'Spent M12')}</span>
                      <span className="font-mono-num font-bold text-[var(--neg-text)] money-val">
                        <AnimatedMoney value={qrisSeries[12]?.burn || 0} format={(n) => formatCompact(n, 'IDR', lang)} />
                      </span>
                    </div>
                    <div className="flex flex-col gap-0.5 text-right">
                      <span className="text-[var(--ink-muted)]">{bi('Selisih Bunga', 'Yield Gain')}</span>
                      <span className="font-mono-num font-bold text-[var(--ink-primary)] money-val">
                        +<AnimatedMoney value={Math.max(0, (qrisSeries[12]?.saved || 0) - (qrisSeries[12]?.burn || 0))} format={(n) => formatCompact(n, 'IDR', lang)} />
                      </span>
                    </div>
                  </div>
                </div>
              </>
            )}

            {simTool === 'addon' && (
              <>
                <div className="lg:col-span-5 flex flex-col gap-4">
                  <div>
                    <h3 className="text-[16px] font-bold text-[var(--ink-primary)] m-0">
                      {bi('Batas Aksesori 35%', '35% Add-On Ceiling')}
                    </h3>
                    <p className="text-xs text-[var(--ink-muted)] mt-1 m-0">
                      {bi('Cek sebelum beli pelengkap tambahan buat barang lama.', 'Catch sunk-cost add-ons before they spiral past 35%.')}
                    </p>
                  </div>
                  <div>
                    <label htmlFor="sunk-orig" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Harga barang awal', 'Original item price')}</label>
                    <MoneyInput id="sunk-orig" currency={baseCurrency} value={sunkOrig} onChange={setSunkOrig} />
                  </div>
                  <div>
                    <label htmlFor="sunk-addon" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Biaya aksesori / tambalan', 'Add-on cost')}</label>
                    <MoneyInput id="sunk-addon" currency={baseCurrency} value={sunkAddon} onChange={setSunkAddon} />
                  </div>
                </div>
                <div className="lg:col-span-7 flex flex-col gap-4">
                  <div className="rounded-[16px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-5 flex flex-col gap-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--ink-secondary)]">{bi('Rasio Tambahan', 'Add-on Ratio')}</span>
                      <span className={`font-mono-num font-bold text-base ${sunkRatio > 35 ? 'text-[var(--neg-text)]' : 'text-[var(--pos-text)]'}`}>
                        <AnimatedNumber value={sunkRatio} suffix="%" />
                      </span>
                    </div>
                    <div className="relative h-[12px] rounded-full bg-[var(--bar-track-bg)]">
                      <div
                        className="h-full rounded-full transition-[width] duration-250"
                        style={{
                          width: `${Math.min(100, sunkRatio)}%`,
                          backgroundColor: sunkRatio > 35 ? 'var(--chart-magenta)' : 'var(--chart-azure)',
                        }}
                      />
                      <span className="absolute -top-1 -bottom-1 w-[2px] bg-[var(--ink-primary)]" style={{ left: '35%' }} aria-hidden="true" />
                    </div>
                    <div className="flex justify-between text-[10.5px] font-mono-num text-[var(--ink-muted)]">
                      <span>0%</span>
                      <span className="font-bold text-[var(--ink-primary)]">{bi('Batas 35%', '35% Cap')}</span>
                      <span>100%</span>
                    </div>
                  </div>
                  <div className={`rounded-[14px] p-4 text-xs leading-relaxed border ${sunkRatio > 35 ? 'bg-[var(--neg-bg)] border-[var(--neg-border)] text-[var(--neg-text)]' : 'bg-[var(--pos-bg)] border-[var(--pos-border)] text-[var(--pos-text)]'}`}>
                    {sunkRatio > 35
                      ? bi('Sudah lewat 35%. Tanya jujur: kalau barang ini hilang hari ini, mau nggak beli ulang seharga gabungannya?', 'Past 35%. Ask honestly: if this vanished today, would you pay the combined price again?')
                      : bi('Masih di bawah batas 35%. Pastikan memang beneran menyelesaikan masalah utamanya.', 'Still under 35%. Confirm it actually fixes the main problem.')}
                  </div>
                </div>
              </>
            )}

            {simTool === 'time' && (
              <>
                <div className="lg:col-span-5 flex flex-col gap-4">
                  <div>
                    <h3 className="text-[16px] font-bold text-[var(--ink-primary)] m-0">
                      {bi('Biaya Waktu Scroll & Bandingin', 'Research Time Cost')}
                    </h3>
                    <p className="text-xs text-[var(--ink-muted)] mt-1 m-0">
                      {bi('Asumsi waktumu bernilai Rp 25rb/jam. Jangan rugi waktu cuma demi selisih tipis.', 'Valuing your hour at Rp 25k, catch endless tab-hunting.')}
                    </p>
                  </div>
                  <div>
                    <label htmlFor="sat-hours" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Jam riset / scroll', 'Hours spent researching')}</label>
                    <input id="sat-hours" type="number" min="0" step="0.5" value={satHours} onChange={(e) => setSatHours(e.target.value)} className="input-field font-mono-num" />
                  </div>
                  <div>
                    <label htmlFor="sat-price" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Harga barang', 'Item price')} ({baseCurrency})</label>
                    <MoneyInput id="sat-price" currency={baseCurrency} value={satPrice} onChange={setSatPrice} />
                  </div>
                </div>
                <div className="lg:col-span-7 flex flex-col gap-4">
                  <DrillConsequenceChart
                    lang={lang}
                    bars={[
                      { labelId: 'Harga Barang', labelEn: 'Item Price', valueIdr: satPriceNum, tone: 'neutral' },
                      { labelId: 'Biaya Waktu Riset', labelEn: 'Time Cost', valueIdr: timeCost, tone: timeCost > satPriceNum * 0.3 ? 'bad' : 'good' },
                      { labelId: 'Total Biaya Asli', labelEn: 'True Total Cost', valueIdr: satPriceNum + timeCost, tone: 'bad' },
                    ]}
                  />
                  <p className="text-xs text-[var(--ink-secondary)] m-0 leading-relaxed">
                    {bi(
                      'Aturan cepat: buat barang di bawah Rp 300rb, bandingkan maksimal 3 opsi selama 20-45 menit lalu putuskan.',
                      'Quick rule: under Rp 300k, compare at most 3 options for 20-45 minutes and move on.',
                    )}
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Mastery Breakdown & Filterable Habits */}
      {tab === 'rules' && (
        <div data-tour="learn-content" key="rules" className={`${tabSlideCls} flex flex-col gap-5`}>
          <div className="rounded-[14px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-4 py-3 text-[12.5px] text-[var(--ink-secondary)] leading-relaxed">
            <strong className="text-[var(--ink-primary)]">{bi('Cara hitung Skor Praktik (0-100): ', 'How your Practice Score (0-100) works: ')}</strong>
            {bi(
              'Latihan Kasus 40%, 10 Kebiasaan Harian 30%, konsistensi Check-in mingguan 15%, dan barang batal beli dari Tunggu 48 Jam 15%.',
              'Case Drills 40%, 10 Daily Habits 30%, weekly Check-in streak 15%, and skipped 48h Pause items 15%.',
            )}
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="card-finstack-mint p-5">
              <div className="text-[12px] text-[var(--ink-secondary)]">{bi('Uang Diselamatkan', 'Saved via 48h')}</div>
              <div className="text-2xl font-bold font-mono-num text-[var(--pos-text)] mt-1 money-val">
                <AnimatedMoney value={coolingSaved} format={(n) => formatCompact(n, baseCurrency, lang)} />
              </div>
              <div className="text-[11px] text-[var(--ink-muted)] mt-1">{skippedCount} {bi('item batal beli', 'skipped')}</div>
            </div>
            <div className="surface-card p-5">
              <div className="text-[12px] text-[var(--ink-muted)]">{bi('Rasio Batal Beli', '48h Skip Rate')}</div>
              <div className="text-2xl font-bold font-mono-num text-[var(--ink-primary)] mt-1">
                {abandonRate !== null ? <AnimatedNumber value={abandonRate} suffix="%" /> : '-'}
              </div>
              <div className="text-[11px] text-[var(--ink-muted)] mt-1">{bi('Target: 40-60%', 'Target: 40-60%')}</div>
            </div>
            <div className="surface-card p-5">
              <div className="text-[12px] text-[var(--ink-muted)]">{bi('Beban Rutin', 'Recurring Load')}</div>
              <div className="text-2xl font-bold font-mono-num text-[var(--ink-primary)] mt-1">
                <AnimatedNumber value={Math.round(summary?.radar.recurring_burden.percent_of_plan || 0)} suffix="%" />
              </div>
              <div className="text-[11px] text-[var(--ink-muted)] mt-1">{bi('dari rencana bulanan', 'of monthly plan')}</div>
            </div>
            <div className="surface-card p-5">
              <div className="text-[12px] text-[var(--ink-muted)]">{bi('Check-in Mingguan', 'Weekly Check-in')}</div>
              <div className="text-xl font-bold text-[var(--accent-primary)] mt-1">
                {checkinStreak === 0
                  ? bi('Belum mulai', 'Not started')
                  : bi(`${checkinStreak} Minggu`, `${checkinStreak} ${checkinStreak === 1 ? 'Week' : 'Weeks'}`)}
              </div>
              <button
                type="button"
                onClick={onOpenCheckin}
                className="text-[11px] font-semibold text-[var(--accent-primary)] hover:underline bg-transparent border-0 p-0 mt-1 cursor-pointer"
              >
                {bi('Mulai check-in →', 'Start check-in →')}
              </button>
            </div>
          </div>

          {/* 4-Pillar Mastery Breakdown */}
          <section className="surface-card p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: bi('Latihan Kasus', 'Case Drills'), pct: Math.round((drillsCompleted / SCENARIO_DRILLS.length) * 100), color: 'var(--chart-azure)' },
              { label: bi('Kebiasaan Aktif', 'Daily Habits'), pct: Math.round((rulesDoneCount / PRACTICAL_RULES.length) * 100), color: 'var(--accent-cobalt)' },
              { label: bi('Konsistensi Check-in', 'Check-in Habit'), pct: Math.min(100, Math.round((checkinStreak / 4) * 100)), color: '#0D9488' },
              { label: bi('Rem Impuls 48j', '48h Cooling'), pct: Math.min(100, Math.round((skippedCount / 3) * 100)), color: 'var(--chart-magenta)' },
            ].map((p) => (
              <div key={p.label} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--ink-primary)]">{p.label}</span>
                  <span className="font-mono-num font-bold text-[var(--ink-secondary)]">
                    <AnimatedNumber value={p.pct} suffix="%" />
                  </span>
                </div>
                <div className="h-[8px] rounded-full bg-[var(--bar-track-bg)] overflow-hidden">
                  <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${p.pct}%`, backgroundColor: p.color }} />
                </div>
              </div>
            ))}
          </section>

          <section className="surface-card p-5 sm:p-6 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles size={17} className="text-[var(--accent-primary)]" aria-hidden="true" />
                <h3 className="text-base font-bold text-[var(--ink-primary)] m-0">
                  {bi('10 Aturan Harian', '10 Daily Rules')} ({rulesDoneCount}/10)
                </h3>
              </div>
              <GlidingTabs
                variant="seg"
                roleMode="group"
                ariaLabel={bi('Filter kebiasaan', 'Filter habits')}
                value={habitFilter}
                onChange={(id) => setHabitFilter(id)}
                items={[
                  { id: 'all', label: bi('Semua', 'All') },
                  { id: 'todo', label: bi('Belum', 'To Do') },
                  { id: 'done', label: bi('Jalan', 'Active') },
                ]}
              />
            </div>

            <div key={habitFilter} className={`${habitSlideCls} grid grid-cols-1 md:grid-cols-2 gap-3`}>
              {filteredRules.map((r) => {
                const active = Boolean(checkedRules[r.id])
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => toggleRule(r.id)}
                    aria-pressed={active}
                    className={`flex items-start gap-3 p-3.5 rounded-[14px] border text-left cursor-pointer transition-colors ${
                      active
                        ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary-border)] text-[var(--ink-primary)]'
                        : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {active ? (
                      <CheckCircle2 size={16} className="text-[var(--accent-primary)] mt-0.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Circle size={16} className="text-[var(--ink-muted)] mt-0.5 shrink-0" aria-hidden="true" />
                    )}
                    <div className="text-[12.5px] leading-relaxed">
                      <strong className="text-[var(--ink-primary)] block">{lang === 'en' ? r.labelEn : r.labelId}</strong>
                      <span>{lang === 'en' ? r.textEn : r.textId}</span>
                    </div>
                  </button>
                )
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
