import { useMemo, useState, type FormEvent } from 'react'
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
} from 'lucide-react'
import type { Account, BucketKey, Category, CoolingItem, PageRoute, SummaryResponse, User } from '../types'
import { api } from '../lib/api'
import {
  currentMonth,
  formatCompact,
  formatMoney,
  localizeAccountName,
  todayIso,
  toMinor,
} from '../lib/format'
import { usePreferences } from '../lib/preferences'
import { useToast } from '../lib/toast'
import { PRACTICAL_RULES } from '../lib/learnCurriculum'
import { CustomSelect } from '../components/ui/CustomSelect'
import { RangeSlider } from '../components/ui/RangeSlider'
import { MoneyInput } from '../components/ui/MoneyInput'
import { ToggleSwitch } from '../components/ui/ToggleSwitch'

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

type LabTab = 'split' | 'sim' | 'rules'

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
  const activeAccounts = useMemo(() => accounts.filter((a) => !a.is_archived), [accounts])
  const incomeCats = useMemo(() => categories.filter((c) => !c.is_archived && c.kind === 'income'), [categories])

  const [tab, setTab] = useState<LabTab>('split')

  // Tab 1: Live Payday / Surplus Auto-Splitter
  const [splitMode, setSplitMode] = useState<'monthly' | 'bonus'>('bonus')
  const [splitAmt, setSplitAmt] = useState(baseCurrency === 'IDR' ? '1000000' : '500')
  const [splitWalletId, setSplitWalletId] = useState(activeAccounts[0]?.id || '')
  const [splitNote, setSplitNote] = useState('')
  const [applyBudgets, setApplyBudgets] = useState(true)
  const [applySavingsJars, setApplySavingsJars] = useState(true)
  const [splitBusy, setSplitBusy] = useState(false)
  const [splitErr, setSplitErr] = useState('')

  // Tab 2: Quick Decision Simulators
  const [itemName, setItemName] = useState('')
  const [itemPrice, setItemPrice] = useState(baseCurrency === 'IDR' ? '250000' : '45')
  const [oldWorks, setOldWorks] = useState(true)
  const [blocksWork, setBlocksWork] = useState(false)
  const [parkBusy, setParkBusy] = useState(false)

  const [qrisPrice, setQrisPrice] = useState(15000)
  const [qrisFreq, setQrisFreq] = useState(4)
  const [sunkOrig, setSunkOrig] = useState('120000')
  const [sunkAddon, setSunkAddon] = useState('60000')
  const [satHours, setSatHours] = useState('3')
  const [satPrice, setSatPrice] = useState('150000')

  // Tab 3: Checkable Personal Rules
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

  // Payday split computation
  const splitMinor = Math.max(0, toMinor(splitAmt || '0', baseCurrency))
  const emergRatio = (user.emergency_ratio_pct || 60) / 100
  const alloc = useMemo(() => {
    if (splitMode === 'monthly') {
      const needs = Math.round(splitMinor * 0.55)
      const education = Math.round(splitMinor * 0.15)
      const hedon = Math.round(splitMinor * 0.15)
      const savings = Math.max(0, splitMinor - needs - education - hedon)
      const emergency = Math.round(savings * emergRatio)
      const locked = Math.max(0, savings - emergency)
      return { needs, education, hedon, savings, emergency, locked }
    }
    const savings = Math.round(splitMinor * 0.5)
    const education = Math.round(splitMinor * 0.3)
    const hedon = Math.max(0, splitMinor - savings - education)
    const emergency = Math.round(savings * emergRatio)
    const locked = Math.max(0, savings - emergency)
    return { needs: 0, education, hedon, savings, emergency, locked }
  }, [splitMinor, splitMode, emergRatio])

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
          note: splitNote.trim() || (splitMode === 'monthly' ? bi('Pemasukan bulanan (Bagi 4 Pos)', 'Monthly income (Split)') : bi('Bonus / proyek (Split 50/30/20)', 'Bonus / project (50/30/20)')),
          source: 'manual',
        }),
      })

      if (applyBudgets && splitMode === 'monthly') {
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

  // Buy vs Park verdict
  const buyBucket: 'education' | 'hedon' = blocksWork && !oldWorks ? 'education' : blocksWork ? 'education' : 'hedon'
  const handleParkFromLab = async () => {
    const nm = itemName.trim() || bi('Rencana belanja', 'Planned purchase')
    const amt = Math.max(0, toMinor(itemPrice || '0', baseCurrency))
    if (amt <= 0) {
      toast.info(bi('Isi harga barang dulu.', 'Enter item price first.'))
      return
    }
    setParkBusy(true)
    try {
      await api('/api/cooling', {
        method: 'POST',
        body: JSON.stringify({
          name: nm,
          amount_minor: amt,
          currency: baseCurrency,
          reason: buyBucket === 'hedon'
            ? bi('Dari Tes Keputusan: masuk pos Hedon, tahan 48 jam dulu.', 'From Decision Sim: tagged as Fun, pausing 48h.')
            : bi('Dari Tes Keputusan: cek dulu sebelum beli.', 'From Decision Sim: cooling 48h before buying.'),
        }),
      })
      setItemName('')
      toast.success(bi(`"${nm}" diparkir 48 jam!`, `"${nm}" parked for 48 hours!`))
      onRefresh()
    } catch (err: any) {
      toast.error(err?.message || bi('Gagal memarkir barang.', 'Failed to park item.'))
    } finally {
      setParkBusy(false)
    }
  }

  // KPIs
  const decidedCooling = coolingItems.filter((c) => c.status === 'skipped' || c.status === 'bought')
  const skippedCount = coolingItems.filter((c) => c.status === 'skipped').length
  const abandonRate = decidedCooling.length > 0 ? Math.round((skippedCount / decidedCooling.length) * 100) : null
  const coolingSaved = summary?.radar.cooling.saved_minor || 0
  const rulesDoneCount = PRACTICAL_RULES.filter((r) => checkedRules[r.id]).length

  // Calculators
  const qrisMonthly = qrisPrice * qrisFreq * 4
  const qrisPct500 = Math.round((qrisMonthly / 500_000) * 100)
  const qrisPct800 = Math.round((qrisMonthly / 800_000) * 100)
  const sunkOrigNum = Math.max(0, Number(sunkOrig) || 0)
  const sunkAddonNum = Math.max(0, Number(sunkAddon) || 0)
  const sunkRatio = sunkOrigNum > 0 ? Math.round((sunkAddonNum / sunkOrigNum) * 100) : 0
  const timeCost = Math.max(0, Number(satHours) || 0) * 25_000

  return (
    <div className="flex flex-col gap-6">
      <p className="text-[13.5px] text-[var(--ink-secondary)] leading-relaxed">
        {bi(
          'Langsung praktik tanpa baca teori panjang. Bagi pemasukan ke 4 pos sekali klik, uji rencana belanja, atau pantau skor kebiasaanmu.',
          'Hands-on tools instead of theory walls. Split income in 1 click, sanity-check purchases, and track your habits.',
        )}
      </p>

      {/* 3-Tab Segmented Navigation */}
      <div data-tour="learn-tabs" className="flex flex-wrap gap-2" role="tablist" aria-label={bi('Menu lab praktik', 'Practice lab sections')}>
        {(
          [
            { id: 'split', label: bi('Bagi Pemasukan', 'Payday Splitter'), Icon: Wallet },
            { id: 'sim', label: bi('Simulator Keputusan', 'Decision Lab'), Icon: FlaskConical },
            { id: 'rules', label: bi('Checklist & Skor', 'Checklist & Score'), Icon: Target },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = tab === id
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(id)}
              className={`btn rounded-full text-[13px] ${active ? 'btn-primary' : 'btn-secondary'}`}
            >
              <Icon size={15} aria-hidden="true" />
              <span>{label}</span>
            </button>
          )
        })}
      </div>

      {/* TAB 1: Live Payday & Surplus Auto-Splitter */}
      {tab === 'split' && (
        <section data-tour="learn-content" className="kasku-tab-enter surface-card p-6 flex flex-col gap-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[var(--ink-primary)]">
                {bi('Bagi Pemasukan Otomatis', 'Auto-Split Payday & Bonus')}
              </h2>
              <p className="text-xs text-[var(--ink-muted)] mt-1 leading-relaxed">
                {bi(
                  'Masukkan gaji bulanan atau bonus proyek, lihat pembagiannya, lalu catat & alokasikan langsung ke KasKu.',
                  'Enter a paycheck or bonus, preview the split, and record + allocate it directly.',
                )}
              </p>
            </div>
            <div className="seg-group rounded-full" role="group" aria-label={bi('Mode pembagian', 'Split mode')}>
              <button type="button" className="seg-btn rounded-full" aria-pressed={splitMode === 'monthly'} onClick={() => setSplitMode('monthly')}>
                {bi('Gaji Bulanan', 'Monthly')}
              </button>
              <button type="button" className="seg-btn rounded-full" aria-pressed={splitMode === 'bonus'} onClick={() => setSplitMode('bonus')}>
                {bi('Bonus 50/30/20', 'Bonus 50/30/20')}
              </button>
            </div>
          </div>

          <form onSubmit={handleApplySplit} noValidate className="flex flex-col gap-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="split-amt" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">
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
                <label htmlFor="split-wallet" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">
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
              <div>
                <label htmlFor="split-note" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">
                  {bi('Catatan (opsional)', 'Note (optional)')}
                </label>
                <input
                  id="split-note"
                  value={splitNote}
                  onChange={(e) => setSplitNote(e.target.value)}
                  placeholder={splitMode === 'monthly' ? bi('Uang bulanan', 'Monthly paycheck') : bi('Honor proyek', 'Freelance bonus')}
                  className="input-field"
                />
              </div>
            </div>

            {/* Live Allocation Preview */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              {splitMode === 'monthly' && (
                <div className="p-4 rounded-[14px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
                  <div className="text-[11.5px] font-semibold text-[var(--ink-secondary)]">{bi('55% Wajib', '55% Essentials')}</div>
                  <div className="text-lg font-bold font-mono-num text-[var(--ink-primary)] mt-1 money-val">
                    {formatMoney(alloc.needs, baseCurrency, lang)}
                  </div>
                </div>
              )}
              <div className="p-4 rounded-[14px] bg-[var(--pos-bg)] border border-[var(--pos-border)]">
                <div className="text-[11.5px] font-semibold text-[var(--pos-text)]">{bi('Darurat Cair', 'Liquid Emergency')}</div>
                <div className="text-lg font-bold font-mono-num text-[var(--ink-primary)] mt-1 money-val">
                  {formatMoney(alloc.emergency, baseCurrency, lang)}
                </div>
              </div>
              <div className="p-4 rounded-[14px] bg-[var(--accent-primary-soft)] border border-[var(--accent-primary-border)]">
                <div className="text-[11.5px] font-semibold text-[var(--accent-primary)]">{bi('Target Kunci', 'Locked Goal')}</div>
                <div className="text-lg font-bold font-mono-num text-[var(--ink-primary)] mt-1 money-val">
                  {formatMoney(alloc.locked, baseCurrency, lang)}
                </div>
              </div>
              <div className="p-4 rounded-[14px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
                <div className="text-[11.5px] font-semibold text-[var(--ink-secondary)]">
                  {splitMode === 'monthly' ? bi('15% Belajar & Alat', '15% Growth') : bi('30% Belajar & Alat', '30% Growth')}
                </div>
                <div className="text-lg font-bold font-mono-num text-[var(--ink-primary)] mt-1 money-val">
                  {formatMoney(alloc.education, baseCurrency, lang)}
                </div>
              </div>
              <div className="p-4 rounded-[14px] bg-[var(--warn-bg)] border border-[var(--warn-border)]">
                <div className="text-[11.5px] font-semibold text-[var(--warn-text)]">
                  {splitMode === 'monthly' ? bi('15% Hedon', '15% Fun') : bi('20% Hedon Aman', '20% Guilt-Free Fun')}
                </div>
                <div className="text-lg font-bold font-mono-num text-[var(--ink-primary)] mt-1 money-val">
                  {formatMoney(alloc.hedon, baseCurrency, lang)}
                </div>
              </div>
            </div>

            <div className="p-4 rounded-[14px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex flex-col gap-3.5">
              {splitMode === 'monthly' && (
                <ToggleSwitch
                  checked={applyBudgets}
                  onChange={setApplyBudgets}
                  size="sm"
                  label={bi('Perbarui batas 4 pos bulan ini otomatis', 'Update this month’s 4 bucket limits automatically')}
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
                <span>{splitBusy ? bi('Memproses...', 'Applying...') : bi('Catat Pemasukan & Terapkan', 'Log Income & Apply')}</span>
              </button>
            </div>
          </form>
        </section>
      )}

      {/* TAB 2: Interactive Decision Lab */}
      {tab === 'sim' && (
        <div data-tour="learn-content" className="kasku-tab-enter grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Interactive Buy vs Park Tester */}
          <section className="surface-card p-6 flex flex-col gap-4">
            <div>
              <h3 className="text-base font-bold text-[var(--ink-primary)]">
                {bi('1. Tes Beli vs Parkir 48 Jam', '1. Buy vs 48h Pause Tester')}
              </h3>
              <p className="text-xs text-[var(--ink-muted)] mt-1">
                {bi('Uji cepat barang teknis atau keinginan sebelum checkout.', 'Sanity-check any tempting upgrade before checkout.')}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="lab-item" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Barang incaran', 'Item name')}</label>
                <input id="lab-item" value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder={bi('Router Wi-Fi 6 / TWS', 'Wi-Fi 6 Router / Earbuds')} className="input-field" />
              </div>
              <div>
                <label htmlFor="lab-price" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Harga', 'Price')} ({baseCurrency})</label>
                <MoneyInput id="lab-price" currency={baseCurrency} value={itemPrice} onChange={setItemPrice} />
              </div>
            </div>

            <div className="rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col gap-3">
              <ToggleSwitch
                checked={oldWorks}
                onChange={setOldWorks}
                size="sm"
                label={bi('Barang lama masih jalan normal?', 'Does your current one still work?')}
              />
              <ToggleSwitch
                checked={blocksWork}
                onChange={setBlocksWork}
                size="sm"
                label={bi('Beneran nghambat tugas atau kerja minggu ini?', 'Is it blocking real work this week?')}
              />
            </div>

            <div className={`rounded-[12px] p-4 flex flex-col gap-2 text-xs leading-relaxed ${buyBucket === 'hedon' ? 'bg-[var(--warn-bg)] text-[var(--warn-text)]' : 'bg-[var(--pos-bg)] text-[var(--pos-text)]'}`}>
              <div className="font-bold text-[13px]">
                {buyBucket === 'hedon'
                  ? bi('Hasil: Masuk pos Hedon (Tahan dulu 48 jam)', 'Result: Counts as Fun (Pause 48h first)')
                  : bi('Hasil: Sah masuk Belajar & Kerja', 'Result: Valid Growth / Work buy')}
              </div>
              <p className="text-[var(--ink-primary)]/85">
                {buyBucket === 'hedon'
                  ? bi('Kalau alat lama masih berfungsi, anggap ini keinginan spek. Parkir dulu biar nggak nyesel.', 'Since your current setup still works, park it for 48 hours to avoid buyer’s remorse.')
                  : bi('Ada hambatan nyata yang perlu dibereskan. Tetap cek sisa saldo pos Belajarmu dulu.', 'There is a real blocker here. Double-check remaining Growth balance first.')}
              </p>
              <div className="pt-1">
                <button type="button" onClick={handleParkFromLab} disabled={parkBusy} className="btn btn-primary rounded-full min-h-[36px] text-xs">
                  <Clock size={14} aria-hidden="true" />
                  <span>{bi('Parkir 48 Jam Sekarang', 'Park for 48h Now')}</span>
                </button>
              </div>
            </div>
          </section>

          {/* QRIS Accumulator */}
          <section className="surface-card p-6 flex flex-col gap-4">
            <div>
              <h3 className="text-base font-bold text-[var(--ink-primary)]">
                {bi('2. Cek Efek Jajan QRIS', '2. Small Tap-to-Pay Accumulator')}
              </h3>
              <p className="text-xs text-[var(--ink-muted)] mt-1">
                {bi('Geser nominal & seberapa sering jajan biar kelihatan total sebulan aslinya.', 'See what small frequent taps actually cost each month.')}
              </p>
            </div>
            <div className="flex flex-col gap-4">
              <RangeSlider
                id="qris-price"
                label={bi('Sekali jajan', 'Per transaction')}
                valueText={formatMoney(qrisPrice, 'IDR', lang)}
                min={10000}
                max={35000}
                step={5000}
                value={qrisPrice}
                onChange={setQrisPrice}
              />
              <RangeSlider
                id="qris-freq"
                label={bi('Berapa kali seminggu', 'Times per week')}
                valueText={`${qrisFreq}x / ${bi('mgg', 'wk')}`}
                min={1}
                max={14}
                step={1}
                value={qrisFreq}
                onChange={setQrisFreq}
              />
            </div>
            <div className="rounded-[14px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col gap-2">
              <div className="text-xs text-[var(--ink-muted)]">{bi('Total sebulan (4 minggu)', 'Monthly total (4 weeks)')}</div>
              <div className="text-2xl font-bold font-mono-num text-[var(--neg-text)] money-val">
                {formatMoney(qrisMonthly, 'IDR', lang)}
              </div>
              <div className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                {bi(
                  `Setara ${qrisPct500}% dari pemasukan Rp 500rb, atau ${qrisPct800}% dari Rp 800rb. Solusi simpel: pisahin jatah jajan mingguan di e-wallet terpisah.`,
                  `Equals ${qrisPct500}% of Rp 500k or ${qrisPct800}% of Rp 800k. Easy fix: cap weekly snacks inside a separate e-wallet.`,
                )}
              </div>
            </div>
          </section>

          {/* Zero-Base Check */}
          <section className="surface-card p-6 flex flex-col gap-4">
            <div>
              <h3 className="text-base font-bold text-[var(--ink-primary)]">
                {bi('3. Tes Upgrade Aksesori', '3. Add-On Escalation Check')}
              </h3>
              <p className="text-xs text-[var(--ink-muted)] mt-1">
                {bi('Cek sebelum beli pelengkap tambahan buat barang lama yang sudah terlanjur dibeli.', 'Check before throwing more add-on cash at an older purchase.')}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="sunk-orig" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Harga barang awal', 'Original price')}</label>
                <MoneyInput id="sunk-orig" currency={baseCurrency} value={sunkOrig} onChange={setSunkOrig} />
              </div>
              <div>
                <label htmlFor="sunk-addon" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Biaya tambahan', 'Add-on cost')}</label>
                <MoneyInput id="sunk-addon" currency={baseCurrency} value={sunkAddon} onChange={setSunkAddon} />
              </div>
            </div>
            <div className={`rounded-[14px] p-4 text-xs leading-relaxed flex items-start gap-2.5 ${sunkRatio > 35 ? 'bg-[var(--neg-bg)] text-[var(--neg-text)]' : 'bg-[var(--pos-bg)] text-[var(--pos-text)]'}`}>
              {sunkRatio > 35 ? <AlertTriangle size={16} className="shrink-0 mt-0.5" /> : <CheckCircle2 size={16} className="shrink-0 mt-0.5" />}
              <div>
                <div className="font-bold font-mono-num mb-1">
                  {bi(`Rasio tambahan: ${sunkRatio}% (batas aman 35%)`, `Add-on ratio: ${sunkRatio}% (safe limit 35%)`)}
                </div>
                <p>
                  {sunkRatio > 35
                    ? bi('Kalau barang ini hilang hari ini, mau nggak beli ulang pakai harga gabungannya? Kalau nggak, stop di sini.', 'If this item vanished today, would you pay the combined cash again? If not, stop here.')
                    : bi('Masih wajar di bawah 35%. Pastikan memang beneran membereskan masalah utamanya.', 'Still under 35%. Make sure it actually solves the root problem.')}
                </p>
              </div>
            </div>
          </section>

          {/* Time Cost */}
          <section className="surface-card p-6 flex flex-col gap-4">
            <div>
              <h3 className="text-base font-bold text-[var(--ink-primary)]">
                {bi('4. Biaya Waktu Scroll & Bandingin', '4. Research Time Cost')}
              </h3>
              <p className="text-xs text-[var(--ink-muted)] mt-1">
                {bi('Asumsi waktumu bernilai Rp 25rb/jam. Cek kapan riset terlalu lama malah bikin rugi.', 'Valuing your time at Rp 25k/hr, spot when endless comparisons cost more than the deal.')}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="sat-hours" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Jam riset / scroll', 'Hours researching')}</label>
                <input id="sat-hours" type="number" min="0" step="0.5" value={satHours} onChange={(e) => setSatHours(e.target.value)} className="input-field font-mono-num" />
              </div>
              <div>
                <label htmlFor="sat-price" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Harga barang', 'Item price')}</label>
                <MoneyInput id="sat-price" currency={baseCurrency} value={satPrice} onChange={setSatPrice} />
              </div>
            </div>
            <div className="rounded-[14px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col gap-1.5 text-xs">
              <div className="text-[var(--ink-muted)]">{bi('Biaya waktu tersembunyi:', 'Hidden time cost:')}</div>
              <div className="text-xl font-bold font-mono-num text-[var(--ink-primary)]">
                {formatMoney(timeCost, 'IDR', lang)}
              </div>
              <p className="text-[var(--ink-secondary)] leading-relaxed mt-1">
                {bi(
                  `Total biaya aslimu (barang + waktu) jadi ${formatMoney((Number(satPrice) || 0) + timeCost, 'IDR', lang)}. Cukup bandingin maksimal 3 kandidat lalu putuskan.`,
                  `True cost (item + time) becomes ${formatMoney((Number(satPrice) || 0) + timeCost, 'IDR', lang)}. Compare max 3 options and pick.`,
                )}
              </p>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: Live KPI & Practical Rules Checklist */}
      {tab === 'rules' && (
        <div data-tour="learn-content" className="kasku-tab-enter flex flex-col gap-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="surface-card p-5">
              <div className="text-[12px] text-[var(--ink-muted)]">{bi('Rasio Batal Beli 48j', '48h Skip Rate')}</div>
              <div className="text-2xl font-bold font-mono-num text-[var(--ink-primary)] mt-1">
                {abandonRate !== null ? `${abandonRate}%` : '-'}
              </div>
              <div className="text-[11px] text-[var(--ink-muted)] mt-1">{bi('Target: 40-60%', 'Target: 40-60%')}</div>
            </div>
            <div className="surface-card p-5">
              <div className="text-[12px] text-[var(--ink-muted)]">{bi('Uang Diselamatkan', 'Saved via 48h Pause')}</div>
              <div className="text-2xl font-bold font-mono-num text-[var(--pos-text)] mt-1 money-val">
                {formatCompact(coolingSaved, baseCurrency, lang)}
              </div>
              <div className="text-[11px] text-[var(--ink-muted)] mt-1">{skippedCount} {bi('item batal beli', 'skipped')}</div>
            </div>
            <div className="surface-card p-5">
              <div className="text-[12px] text-[var(--ink-muted)]">{bi('Beban Tagihan Rutin', 'Recurring Load')}</div>
              <div className="text-2xl font-bold font-mono-num text-[var(--ink-primary)] mt-1">
                {Math.round(summary?.radar.recurring_burden.percent_of_plan || 0)}%
              </div>
              <div className="text-[11px] text-[var(--ink-muted)] mt-1">{bi('dari rencana bulanan', 'of monthly plan')}</div>
            </div>
            <div className="surface-card p-5">
              <div className="text-[12px] text-[var(--ink-muted)]">{bi('Streak Check-In', 'Check-in Streak')}</div>
              <div className="text-2xl font-bold font-mono-num text-[var(--accent-primary)] mt-1">
                {checkinStreak} {bi('mgg', 'wk')}
              </div>
              <button
                type="button"
                onClick={onOpenCheckin}
                className="text-[11px] font-semibold text-[var(--accent-primary)] hover:underline bg-transparent border-0 p-0 mt-1 cursor-pointer"
              >
                {bi('Mulai check-in 2 mnt →', 'Run 2-min check-in →')}
              </button>
            </div>
          </div>

          <section className="surface-card p-6 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles size={17} className="text-[var(--accent-primary)]" aria-hidden="true" />
                <h3 className="text-base font-bold text-[var(--ink-primary)]">
                  {bi('10 Kebiasaan Praktis Harian', '10 Practical Money Habits')}
                </h3>
              </div>
              <span className="text-xs font-mono-num font-semibold text-[var(--accent-primary)]">{rulesDoneCount} / 10</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {PRACTICAL_RULES.map((r) => {
                const active = Boolean(checkedRules[r.id])
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => toggleRule(r.id)}
                    aria-pressed={active}
                    className={`flex items-start gap-3 p-3.5 rounded-[12px] border text-left cursor-pointer transition-colors ${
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
