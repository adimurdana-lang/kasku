import { useEffect, useState, type FormEvent } from 'react'
import { Copy, Save, Trash2, ShieldCheck, Lock, ArrowUpRight, PencilLine, X, Sparkles, ChevronDown, ChevronUp } from 'lucide-react'
import type { BucketKey, BudgetItem, Category, PageRoute, User } from '../types'
import { api } from '../lib/api'
import {
  formatMoney,
  getBucketMeta,
  localizeCategoryName,
  toMajorString,
  toMinor,
} from '../lib/format'
import { usePreferences } from '../lib/preferences'
import { useToast } from '../lib/toast'
import { StatusChip } from '../components/StatusBadge'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { DuplicateGuardDialog } from '../components/DuplicateGuardDialog'
import { checkBudgetDuplicate, type DuplicateMatch } from '../lib/duplicateCheck'
import { CustomSelect } from '../components/ui/CustomSelect'
import { MonthPicker } from '../components/ui/MonthPicker'
import { RangeSlider } from '../components/ui/RangeSlider'
import { MoneyInput } from '../components/ui/MoneyInput'
import { AnimatedMoney } from '../components/ui/AnimatedMoney'

interface Props {
  user: User
  month: string
  onMonthChange: (m: string) => void
  buckets: BudgetItem[]
  categoryCaps: BudgetItem[]
  categories: Category[]
  baseCurrency: string
  avgNeeds3mMinor?: number
  monthlyIncomeMinor?: number
  savingsWalletTotalMinor?: number
  onRefresh: () => void
  onUserUpdated: (u: User) => void
  onNavigate: (r: PageRoute) => void
  onLogWindfall?: (amtMinor: number) => void
}

const BUCKET_ORDER: BucketKey[] = ['needs', 'education', 'hedon', 'savings']

export function BudgetsPage({
  user,
  month,
  onMonthChange,
  buckets,
  categoryCaps,
  categories,
  baseCurrency,
  avgNeeds3mMinor = 0,
  monthlyIncomeMinor = 0,
  savingsWalletTotalMinor = 0,
  onRefresh,
  onUserUpdated,
  onNavigate,
  onLogWindfall,
}: Props) {
  const { lang, bi } = usePreferences()
  const toast = useToast()
  const bucketMeta = getBucketMeta(lang)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [capCatId, setCapCatId] = useState('')
  const [capLimit, setCapLimit] = useState('')
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmCap, setConfirmCap] = useState<BudgetItem | null>(null)
  const [confirmPreset, setConfirmPreset] = useState<'500k' | '800k' | 'copy' | null>(null)
  const [dupState, setDupState] = useState<{ match: DuplicateMatch; run: () => Promise<void>; section: 'buckets' | 'caps' } | null>(null)
  const [windfallOpen, setWindfallOpen] = useState(false)
  const [windfallInput, setWindfallInput] = useState('')

  // Dual Sub-Savings Editor
  const [editingSavings, setEditingSavings] = useState(false)
  const [emergInput, setEmergInput] = useState(toMajorString(user.savings_emergency_minor || 0, baseCurrency))
  const [lockedInput, setLockedInput] = useState(toMajorString(user.savings_locked_minor || 0, baseCurrency))
  const [goalNameInput, setGoalNameInput] = useState(user.savings_goal_name || '')
  const [goalTargetInput, setGoalTargetInput] = useState(toMajorString(user.savings_goal_target_minor || 0, baseCurrency))
  const [emergRatio, setEmergRatio] = useState(user.emergency_ratio_pct || 60)

  useEffect(() => {
    setDrafts({})
  }, [month])

  useEffect(() => {
    setEmergInput(toMajorString(user.savings_emergency_minor || 0, baseCurrency))
    setLockedInput(toMajorString(user.savings_locked_minor || 0, baseCurrency))
    setGoalNameInput(user.savings_goal_name || '')
    setGoalTargetInput(toMajorString(user.savings_goal_target_minor || 0, baseCurrency))
    setEmergRatio(user.emergency_ratio_pct || 60)
  }, [user, baseCurrency])

  const getBucketItem = (key: BucketKey) => buckets.find((b) => b.bucket === key)

  const performSaveBucket = async (key: BucketKey, limMinor: number) => {
    setErr('')
    setMsg('')
    setBusy(true)
    try {
      await api('/api/budgets', {
        method: 'PUT',
        body: JSON.stringify({
          month,
          bucket: key,
          limit_minor: limMinor,
        }),
      })
      const label = bi(`Batas ${bucketMeta[key].label} tersimpan.`, `${bucketMeta[key].label} limit saved.`)
      setMsg(label)
      toast.success(label)
      onRefresh()
    } catch (e: any) {
      setErr(e?.message || bi('Gagal menyimpan batas pos', 'Failed to save bucket limit'))
    } finally {
      setBusy(false)
    }
  }

  const handleSaveBucket = async (key: BucketKey) => {
    const raw = drafts[key] ?? toMajorString(getBucketItem(key)?.limit_minor || 0, baseCurrency)
    const limMinor = toMinor(raw, baseCurrency)
    const basis = monthlyIncomeMinor || user.monthly_income_minor || 0
    const hit = checkBudgetDuplicate(
      { mode: 'bucket', bucket: key, limit_minor: limMinor, currency: baseCurrency },
      buckets,
      categoryCaps,
      categories,
      basis,
      lang,
    )
    if (hit) {
      setDupState({ match: hit, run: () => performSaveBucket(key, limMinor), section: 'buckets' })
      return
    }
    await performSaveBucket(key, limMinor)
  }

  const handleSaveSavings = async (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      const res = await api<{ user: User }>('/api/auth/savings', {
        method: 'PATCH',
        body: JSON.stringify({
          emergency_ratio_pct: emergRatio,
          savings_emergency_minor: Math.max(0, toMinor(emergInput, baseCurrency)),
          savings_locked_minor: Math.max(0, toMinor(lockedInput, baseCurrency)),
          savings_goal_name: goalNameInput.trim(),
          savings_goal_target_minor: Math.max(0, toMinor(goalTargetInput, baseCurrency)),
        }),
      })
      onUserUpdated(res.user)
      setEditingSavings(false)
      toast.success(bi('Kantong tabungan diperbarui.', 'Savings jars updated.'))
    } catch (e: any) {
      setErr(e?.message || bi('Gagal memperbarui kantong tabungan.', 'Failed to update savings jars.'))
    } finally {
      setBusy(false)
    }
  }

  const handleCopyPrev = async () => {
    setErr('')
    setMsg('')
    setBusy(true)
    try {
      const res = await api<any>('/api/budgets/copy-previous', {
        method: 'POST',
        body: JSON.stringify({ target_month: month }),
      })
      const label = bi(
        `Disalin ${res.copied} aturan anggaran dari bulan ${res.source_month}.`,
        `Copied ${res.copied} budget rules from ${res.source_month}.`,
      )
      setMsg(label)
      toast.success(label)
      onRefresh()
    } catch (e: any) {
      setErr(e?.message || bi('Gagal menyalin anggaran bulan lalu', 'Failed to copy previous month budgets'))
    } finally {
      setBusy(false)
    }
  }

  const performAddCap = async (catId: string, limMinor: number) => {
    setErr('')
    setBusy(true)
    try {
      const cat = categories.find((c) => c.id === catId)
      await api('/api/budgets', {
        method: 'PUT',
        body: JSON.stringify({
          month,
          bucket: cat?.bucket || 'needs',
          category_id: catId,
          limit_minor: limMinor,
        }),
      })
      setCapCatId('')
      setCapLimit('')
      const label = bi('Batas khusus kategori tersimpan.', 'Category cap saved.')
      setMsg(label)
      toast.success(label)
      onRefresh()
    } catch (e: any) {
      setErr(e?.message || bi('Gagal menyimpan batas kategori', 'Failed to save category cap'))
    } finally {
      setBusy(false)
    }
  }

  const handleAddCap = async (e: FormEvent) => {
    e.preventDefault()
    if (!capCatId) {
      setErr(bi('Pilih kategori terlebih dahulu.', 'Please select a category first.'))
      return
    }
    const limMinor = toMinor(capLimit, baseCurrency)
    if (limMinor <= 0) {
      setErr(bi('Isi nominal batas maksimal lebih dari 0.', 'Enter a limit greater than 0.'))
      return
    }
    const basis = monthlyIncomeMinor || user.monthly_income_minor || 0
    const hit = checkBudgetDuplicate(
      { mode: 'cap', category_id: capCatId, limit_minor: limMinor, currency: baseCurrency },
      buckets,
      categoryCaps,
      categories,
      basis,
      lang,
    )
    if (hit) {
      setDupState({ match: hit, run: () => performAddCap(capCatId, limMinor), section: 'caps' })
      return
    }
    await performAddCap(capCatId, limMinor)
  }

  const handleDeleteCapConfirm = async () => {
    if (!confirmCap) return
    setBusy(true)
    try {
      await api(`/api/budgets/${confirmCap.id}`, { method: 'DELETE' })
      toast.success(bi('Batas kategori dihapus.', 'Category cap deleted.'))
      setConfirmCap(null)
      onRefresh()
    } catch (e: any) {
      setErr(e?.message || bi('Gagal menghapus batas kategori', 'Failed to delete category cap'))
    } finally {
      setBusy(false)
    }
  }

  const applyPreset = async (mode: '500k' | '800k') => {
    setErr('')
    setMsg('')
    setBusy(true)
    try {
      const plan: Record<BucketKey, number> =
        mode === '800k'
          ? { needs: 440000, education: 120000, hedon: 120000, savings: 120000 }
          : { needs: 300000, education: 75000, hedon: 50000, savings: 75000 }
      for (const key of BUCKET_ORDER) {
        await api('/api/budgets', {
          method: 'PUT',
          body: JSON.stringify({ month, bucket: key, limit_minor: plan[key] }),
        })
      }
      setDrafts({})
      const label = bi(
        `Preset realistis Rp ${mode === '800k' ? '800.000' : '500.000'} diterapkan.`,
        `Realistic Rp ${mode === '800k' ? '800,000' : '500,000'} preset applied.`,
      )
      setMsg(label)
      toast.success(label)
      onRefresh()
    } catch (e: any) {
      setErr(e?.message || bi('Gagal menerapkan preset', 'Failed to apply preset'))
    } finally {
      setBusy(false)
    }
  }

  const totalPlanned = BUCKET_ORDER.reduce((acc, k) => acc + (getBucketItem(k)?.limit_minor || 0), 0)
  const emergMinor = user.savings_emergency_minor || 0
  const lockedMinor = user.savings_locked_minor || 0
  const jarsTotalMinor = emergMinor + lockedMinor
  const savingsDiffMinor = savingsWalletTotalMinor > 0 ? savingsWalletTotalMinor - jarsTotalMinor : 0
  const targetMinor = user.savings_goal_target_minor || 0
  const goalPct = targetMinor > 0 ? Math.min(100, Math.round((lockedMinor / targetMinor) * 100)) : 0

  const handleSyncSavingsToWallet = async () => {
    if (savingsWalletTotalMinor <= 0 || busy) return
    const ratio = user.emergency_ratio_pct || 60
    const nextEmerg = Math.round((savingsWalletTotalMinor * ratio) / 100)
    const nextLocked = Math.max(0, savingsWalletTotalMinor - nextEmerg)
    setErr('')
    setBusy(true)
    try {
      const res = await api<{ user: User }>('/api/auth/savings', {
        method: 'PATCH',
        body: JSON.stringify({
          emergency_ratio_pct: ratio,
          savings_emergency_minor: nextEmerg,
          savings_locked_minor: nextLocked,
          savings_goal_name: user.savings_goal_name || '',
          savings_goal_target_minor: user.savings_goal_target_minor || 0,
        }),
      })
      onUserUpdated(res.user)
      toast.success(bi('Kantong tabungan disamakan dengan saldo dompet.', 'Savings jars synced to wallet balance.'))
    } catch (e: any) {
      setErr(e?.message || bi('Gagal menyamakan saldo kantong.', 'Failed to sync jars.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <p className="text-[13.5px] text-[var(--ink-secondary)] leading-relaxed">
          {bi(
            'Pakai angka tetap biar rencana tetap aman waktu pemasukan naik-turun. Pisahkan dana darurat cair dari target kunci.',
            'Use fixed limits so your plan stays steady when income fluctuates. Separate liquid emergency cash from your locked goal.',
          )}
        </p>
        <div className="flex flex-wrap items-center justify-start sm:justify-end gap-2.5 lg:ml-auto w-full lg:w-auto shrink-0">
          <MonthPicker
            value={month}
            onChange={onMonthChange}
            variant="field"
            align="right"
            ariaLabel={bi('Pilih bulan anggaran', 'Select budget month')}
          />
          <button type="button" className="btn btn-secondary rounded-full" onClick={() => setConfirmPreset('copy')} disabled={busy}>
            <Copy size={15} /> {bi('Salin Bulan Lalu', 'Copy Last Month')}
          </button>
          <button type="button" className="btn btn-primary rounded-full" onClick={() => onNavigate('learn')}>
            <span>{bi('Bagi Pemasukan', 'Split Income')}</span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="surface-card p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="text-[13px] text-[var(--ink-secondary)]">
          {bi('Total alokasi bulan ini:', 'Total monthly allocation:')}{' '}
          <strong className="font-mono-num text-base text-[var(--ink-primary)] money-val ml-1">
            <AnimatedMoney value={totalPlanned} format={(n) => formatMoney(n, baseCurrency, lang)} />
          </strong>
        </div>
        {baseCurrency === 'IDR' && (
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-secondary rounded-full text-xs min-h-[36px] px-3.5" onClick={() => setConfirmPreset('800k')} disabled={busy}>
              {bi('Preset 800rb', '800k Preset')}
            </button>
            <button type="button" className="btn btn-secondary rounded-full text-xs min-h-[36px] px-3.5" onClick={() => setConfirmPreset('500k')} disabled={busy}>
              {bi('Mode Hemat 500rb', 'Lean 500k Mode')}
            </button>
          </div>
        )}
      </div>

      {err && <div role="alert" className="text-xs font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] px-4 py-3 rounded-[10px]">{err}</div>}
      {msg && <div role="status" className="text-xs font-medium text-[var(--pos-text)] bg-[var(--pos-bg)] px-4 py-3 rounded-[10px]">{msg}</div>}

      {/* 4 Bucket Cards */}
      <div data-tour="budgets-buckets" className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {BUCKET_ORDER.map((key) => {
          const meta = bucketMeta[key]
          const item = getBucketItem(key)
          const spent = item?.spent_minor || 0
          const limit = item?.limit_minor || 0
          const pct = Math.min(100, item?.percent || 0)
          const val = drafts[key] ?? toMajorString(limit, baseCurrency)
          return (
            <div key={key} className="surface-card p-6 flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <h2 className="text-base font-bold">{meta.label}</h2>
                  <p className="text-xs text-[var(--ink-muted)] leading-relaxed">{meta.hint}</p>
                </div>
                <StatusChip status={item?.status || 'safe'} />
              </div>

              <div className="flex items-center justify-between text-xs font-mono-num money-val">
                <span>
                  {bi('Terpakai:', 'Spent:')} <AnimatedMoney value={spent} format={(n) => formatMoney(n, baseCurrency, lang)} />
                </span>
                <span className="text-[var(--ink-muted)]">
                  {bi('Sisa:', 'Left:')} <AnimatedMoney value={limit - spent} format={(n) => formatMoney(n, baseCurrency, lang)} />
                </span>
              </div>

              <div className="bar-track" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={meta.label}>
                <div
                  className="bar-fill-hatched"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: item?.status === 'over' ? 'var(--neg-bar)' : item?.status === 'warn' ? 'var(--warn-bar)' : meta.color,
                  }}
                />
              </div>

              <div className="flex items-center gap-2.5 pt-1">
                <MoneyInput
                  currency={baseCurrency}
                  ariaLabel={bi(`Batas ${meta.label}`, `${meta.label} limit`)}
                  value={val}
                  onChange={(raw) => setDrafts((d) => ({ ...d, [key]: raw }))}
                />
                <button type="button" className="btn btn-primary shrink-0" onClick={() => handleSaveBucket(key)} disabled={busy}>
                  <Save size={15} /> {bi('Simpan', 'Save')}
                </button>
              </div>
            </div>
          )
        })}
      </div>

      {/* Dual Sub-Savings Card: Darurat Cair vs Target Kunci */}
      <section data-tour="budgets-savings" className="surface-card p-6 flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--ink-primary)]">
              {bi('Tabungan 2 Kantong', 'Dual Savings Jars')}
            </h2>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5 leading-relaxed">
              {bi(
                `Rasio otomatis tiap setor: ${user.emergency_ratio_pct || 60}% Darurat Cair · ${100 - (user.emergency_ratio_pct || 60)}% Target Kunci.`,
                `Default split on every deposit: ${user.emergency_ratio_pct || 60}% Liquid Emergency · ${100 - (user.emergency_ratio_pct || 60)}% Locked Goal.`,
              )}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary rounded-full min-h-[36px] text-xs px-4"
            onClick={() => setEditingSavings((v) => !v)}
          >
            {editingSavings ? <X size={14} aria-hidden="true" /> : <PencilLine size={14} aria-hidden="true" />}
            <span>{editingSavings ? bi('Tutup', 'Close') : bi('Atur Kantong', 'Edit Jars')}</span>
          </button>
        </div>

        {savingsWalletTotalMinor > 0 && (
          <div
            className={`rounded-[12px] border px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
              Math.abs(savingsDiffMinor) > 0
                ? 'bg-[var(--warn-bg)] border-[var(--warn-border)] text-[var(--warn-text)]'
                : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--ink-secondary)]'
            }`}
          >
            <span className="font-mono-num money-val">
              {bi('Saldo dompet tabungan:', 'Savings wallet balance:')}{' '}
              <strong className="text-[var(--ink-primary)]">{formatMoney(savingsWalletTotalMinor, baseCurrency, lang)}</strong>
              {Math.abs(savingsDiffMinor) > 0
                ? bi(
                    ` · Selisih ${formatMoney(Math.abs(savingsDiffMinor), baseCurrency, lang)} dari total 2 kantong`,
                    ` · Differs by ${formatMoney(Math.abs(savingsDiffMinor), baseCurrency, lang)} from jar total`,
                  )
                : bi(' · Sinkron dengan total 2 kantong', ' · Synced with jar total')}
            </span>
            {Math.abs(savingsDiffMinor) > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={handleSyncSavingsToWallet}
                className="btn btn-secondary rounded-full min-h-[30px] text-[11.5px] px-3"
              >
                {bi('Samakan ke saldo dompet', 'Sync to wallet')}
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-[14px] bg-[var(--pos-bg)] border border-[var(--pos-border)] p-5 flex flex-col gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--pos-text)]">
              <ShieldCheck size={15} aria-hidden="true" />
              <span>{bi('Darurat Cair', 'Liquid Emergency')}</span>
            </div>
            <div className="font-mono-num font-bold text-2xl text-[var(--ink-primary)] money-val">
              <AnimatedMoney value={emergMinor} format={(n) => formatMoney(n, baseCurrency, lang)} />
            </div>
            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
              {bi('Aman dipakai saat beneran kepepet biar nggak perlu utang atau PayLater.', 'Safe to tap during real emergencies so you avoid high-interest debt.')}
            </p>
          </div>

          <div className="rounded-[14px] bg-[var(--accent-primary-soft)] border border-[var(--accent-primary-border)] p-5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2 text-xs font-bold text-[var(--accent-primary)]">
              <span className="inline-flex items-center gap-1.5">
                <Lock size={14} aria-hidden="true" />
                {user.savings_goal_name || bi('Target Kunci', 'Locked Goal')}
              </span>
              {targetMinor > 0 && <span className="font-mono-num">{goalPct}%</span>}
            </div>
            <div className="font-mono-num font-bold text-2xl text-[var(--ink-primary)] money-val">
              <AnimatedMoney value={lockedMinor} format={(n) => formatMoney(n, baseCurrency, lang)} />
            </div>
            {targetMinor > 0 ? (
              <div className="flex flex-col gap-1">
                <div className="h-2 w-full rounded-full bg-[var(--bg-surface)]/80 overflow-hidden">
                  <div className="bar-fill bg-[var(--accent-primary)]" style={{ width: `${goalPct}%` }} />
                </div>
                <span className="text-[11px] font-mono-num text-[var(--ink-secondary)]">
                  {bi('dari target', 'of')} {formatMoney(targetMinor, baseCurrency, lang)}
                </span>
              </div>
            ) : (
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                {bi('Tetapkan nama & nominal target biar lebih semangat nabung.', 'Set a concrete goal name and target to keep momentum.')}
              </p>
            )}
          </div>
        </div>

        {/* Dynamic Emergency Fund Ladder (1 -> 3 -> 6 months of Wajib) */}
        {(() => {
          const baseNeeds = avgNeeds3mMinor > 0 ? avgNeeds3mMinor : (getBucketItem('needs')?.limit_minor || 0)
          if (baseNeeds <= 0) return null
          const tiers = [
            { level: 1, label: bi('1 Bulan Wajib', '1 Mo Essentials'), target: baseNeeds },
            { level: 3, label: bi('3 Bulan Wajib', '3 Mo Essentials'), target: baseNeeds * 3 },
            { level: 6, label: bi('6 Bulan Wajib', '6 Mo Essentials'), target: baseNeeds * 6 },
          ]
          return (
            <div className="pt-4 border-t border-[var(--border-hairline)] flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[var(--ink-primary)]">
                  {bi('Tangga Dana Darurat Dinamis', 'Dynamic Emergency Fund Ladder')}
                </span>
                <span className="text-[var(--ink-muted)] font-mono-num">
                  {bi('Basis Wajib:', 'Essentials basis:')} {formatMoney(baseNeeds, baseCurrency, lang)}/{bi('bln', 'mo')}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {tiers.map((t) => {
                  const pct = Math.min(100, Math.round((emergMinor / t.target) * 100))
                  return (
                    <div key={t.level} className="rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-3.5 flex flex-col gap-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[var(--ink-primary)]">{t.label}</span>
                        <span className={`font-mono-num font-bold ${pct >= 100 ? 'text-[var(--pos-text)]' : 'text-[var(--accent-primary)]'}`}>
                          {pct}%
                        </span>
                      </div>
                      <div className="bar-track">
                        <div
                          className="bar-fill"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: pct >= 100 ? 'var(--pos-bar)' : 'var(--accent-primary)',
                          }}
                        />
                      </div>
                      <div className="text-[11px] font-mono-num text-[var(--ink-muted)]">
                        {formatMoney(Math.min(emergMinor, t.target), baseCurrency, lang)} / {formatMoney(t.target, baseCurrency, lang)}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })()}

        {editingSavings && (
          <form onSubmit={handleSaveSavings} noValidate className="kasku-popover-enter pt-4 border-t border-[var(--border-hairline)] flex flex-col gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="sav-emerg" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Saldo Darurat Cair', 'Emergency Balance')} ({baseCurrency})</label>
                <MoneyInput id="sav-emerg" currency={baseCurrency} value={emergInput} onChange={setEmergInput} />
              </div>
              <div>
                <label htmlFor="sav-locked" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Saldo Target Kunci', 'Locked Goal Balance')} ({baseCurrency})</label>
                <MoneyInput id="sav-locked" currency={baseCurrency} value={lockedInput} onChange={setLockedInput} />
              </div>
              <div>
                <label htmlFor="sav-gname" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Nama Target', 'Goal Name')}</label>
                <input id="sav-gname" value={goalNameInput} onChange={(e) => setGoalNameInput(e.target.value)} placeholder={bi('Mis. Laptop / Motor', 'e.g. Laptop / Emergency')} className="input-field" />
              </div>
              <div>
                <label htmlFor="sav-gtgt" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Target Nominal', 'Goal Target')} ({baseCurrency})</label>
                <MoneyInput id="sav-gtgt" currency={baseCurrency} value={goalTargetInput} onChange={setGoalTargetInput} />
              </div>
            </div>
            <RangeSlider
              id="sav-ratio"
              label={bi('Porsi otomatis ke Darurat Cair', 'Default share to Emergency')}
              valueText={`${emergRatio}% / ${100 - emergRatio}%`}
              min={10}
              max={90}
              step={5}
              value={emergRatio}
              onChange={setEmergRatio}
            />
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-secondary" onClick={() => setEditingSavings(false)}>{bi('Batal', 'Cancel')}</button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                <Save size={15} /> {bi('Simpan Kantong', 'Save Jars')}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Windfall / Bonus Protocol (Psychology of Money) */}
      <section className="surface-card p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-[10px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <Sparkles size={16} aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-bold text-[var(--ink-primary)] m-0">
                {bi('Ada Bonus / Pemasukan Ekstra?', 'Got a Bonus / Windfall?')}
              </h2>
              <p className="text-xs text-[var(--ink-muted)] mt-0.5 m-0">
                {bi('Bagi otomatis sebelum kepakai impulsif: 50% Tabungan, 30% Belajar, 20% Hedon.', 'Split extra cash upfront: 50% Savings, 30% Growth, 20% Fun.')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setWindfallOpen((v) => !v)}
            aria-expanded={windfallOpen}
            className="btn btn-secondary rounded-full min-h-[34px] text-xs px-3.5"
          >
            <span>{windfallOpen ? bi('Tutup', 'Close') : bi('Hitung Pembagian', 'Calculate Split')}</span>
            {windfallOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>

        <div className="kasku-expand" data-open={windfallOpen} aria-hidden={!windfallOpen}>
          <div className="kasku-expand-inner">
            <div className="flex flex-col gap-4 pt-1">
              <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                <div className="flex-1 max-w-[320px]">
                  <label htmlFor="windfall-amt" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                    {bi('Nominal bonus / honor ekstra', 'Extra income amount')} ({baseCurrency})
                  </label>
                  <MoneyInput
                    id="windfall-amt"
                    currency={baseCurrency}
                    value={windfallInput}
                    onChange={setWindfallInput}
                    placeholder={baseCurrency === 'IDR' ? '500.000' : '150'}
                  />
                </div>
                {onLogWindfall && toMinor(windfallInput, baseCurrency) > 0 && (
                  <button
                    type="button"
                    className="btn btn-primary rounded-full min-h-[42px]"
                    onClick={() => onLogWindfall(toMinor(windfallInput, baseCurrency))}
                  >
                    {bi('Catat sebagai Pemasukan', 'Log as Income')}
                  </button>
                )}
              </div>

              {(() => {
                const total = toMinor(windfallInput, baseCurrency)
                const emerg = Math.round(total * 0.3)
                const goal = Math.round(total * 0.2)
                const edu = Math.round(total * 0.3)
                const fun = Math.max(0, total - emerg - goal - edu)
                return (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="rounded-[12px] bg-[var(--pos-bg)]/70 border border-[var(--pos-border)] p-4">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pos-text)]">
                        {bi('50% Tabungan', '50% Savings')}
                      </div>
                      <div className="text-[18px] font-semibold font-mono-num text-[var(--ink-primary)] mt-1 money-val">
                        {formatMoney(emerg + goal, baseCurrency, lang)}
                      </div>
                      <div className="text-[11px] text-[var(--ink-secondary)] mt-1 font-mono-num">
                        {bi(`30% Darurat (${formatMoney(emerg, baseCurrency, lang)})`, `30% Emergency (${formatMoney(emerg, baseCurrency, lang)})`)}
                        <br />
                        {bi(`20% Target (${formatMoney(goal, baseCurrency, lang)})`, `20% Goal (${formatMoney(goal, baseCurrency, lang)})`)}
                      </div>
                    </div>
                    <div className="rounded-[12px] bg-[var(--accent-primary-soft)]/70 border border-[var(--accent-primary-border)] p-4">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent-primary)]">
                        {bi('30% Belajar & Upgrade', '30% Learning & Gear')}
                      </div>
                      <div className="text-[18px] font-semibold font-mono-num text-[var(--ink-primary)] mt-1 money-val">
                        {formatMoney(edu, baseCurrency, lang)}
                      </div>
                      <div className="text-[11px] text-[var(--ink-secondary)] mt-1">
                        {bi('Buku, kursus, atau upgrade alat kerja.', 'Books, courses, or work tools.')}
                      </div>
                    </div>
                    <div className="rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                        {bi('20% Hedon Bebas', '20% Guilt-Free Fun')}
                      </div>
                      <div className="text-[18px] font-semibold font-mono-num text-[var(--ink-primary)] mt-1 money-val">
                        {formatMoney(fun, baseCurrency, lang)}
                      </div>
                      <div className="text-[11px] text-[var(--ink-secondary)] mt-1">
                        {bi('Nikmati tanpa rasa bersalah.', 'Enjoy without messing up monthly caps.')}
                      </div>
                    </div>
                  </div>
                )
              })()}
            </div>
          </div>
        </div>
      </section>

      {/* Category Caps */}
      <section className="surface-card p-6 flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-bold">{bi('Batas Khusus per Kategori (Opsional)', 'Category Caps (Optional)')}</h2>
          <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
            {bi(
              'Contoh: batas Skincare Rp 100rb/bulan atau Jajan Rp 50rb/bulan.',
              'Example: cap Skincare at Rp 100k/month or Snacks at Rp 50k/month.',
            )}
          </p>
        </div>

        <form onSubmit={handleAddCap} noValidate className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div>
            <label htmlFor="cap-cat" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">{bi('Kategori', 'Category')}</label>
            <CustomSelect
              id="cap-cat"
              value={capCatId}
              onChange={setCapCatId}
              placeholder={bi('Pilih kategori...', 'Select category...')}
              ariaLabel={bi('Kategori', 'Category')}
              options={[
                { value: '', label: bi('Pilih kategori...', 'Select category...') },
                ...categories
                  .filter((c) => !c.is_archived && c.kind === 'expense')
                  .map((c) => ({
                    value: c.id,
                    label: localizeCategoryName(c.name, lang),
                    dotColor: c.color,
                  })),
              ]}
            />
          </div>
          <div>
            <label htmlFor="cap-limit" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">{bi('Batas Maksimal', 'Max Limit')} ({baseCurrency})</label>
            <MoneyInput id="cap-limit" currency={baseCurrency} value={capLimit} onChange={setCapLimit} placeholder="100.000" />
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy}>{bi('Pasang Batas', 'Set Cap')}</button>
        </form>

        {categoryCaps.length > 0 && (
          <ul className="list-none p-0 divide-y divide-[var(--border-hairline)]">
            {categoryCaps.map((c) => {
              const catLabel = c.category_name ? localizeCategoryName(c.category_name, lang) : ''
              return (
                <li key={c.id} className="py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 flex flex-col gap-1">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <span>{catLabel}</span>
                      <StatusChip status={c.status} />
                    </div>
                    <div className="text-xs font-mono-num text-[var(--ink-muted)] money-val">
                      {formatMoney(c.spent_minor, baseCurrency, lang)} / {formatMoney(c.limit_minor, baseCurrency, lang)}
                    </div>
                  </div>
                  <button type="button" className="btn btn-ghost btn-icon" onClick={() => setConfirmCap(c)} aria-label={bi(`Hapus batas ${catLabel}`, `Delete cap for ${catLabel}`)}>
                    <Trash2 size={15} />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(confirmPreset)}
        title={
          confirmPreset === 'copy'
            ? bi('Salin anggaran bulan lalu?', 'Copy last month budgets?')
            : confirmPreset === '800k'
            ? bi('Terapkan Preset 800rb?', 'Apply 800k preset?')
            : bi('Terapkan Mode Hemat 500rb?', 'Apply Lean 500k preset?')
        }
        description={
          confirmPreset === 'copy'
            ? bi(
                'Batas pos anggaran pada bulan ini akan ditimpa dengan aturan dari bulan sebelumnya. Transaksi lama tidak terpengaruh.',
                'This month bucket limits will be replaced with last month rules. Existing transactions remain untouched.',
              )
            : bi(
                'Batas pos anggaran bulan ini akan langsung berubah ke angka preset tersebut. Pastikan memang ingin mengganti anggaran aktif.',
                'Your current budget limits for this month will be overwritten by this preset.',
              )
        }
        confirmLabel={confirmPreset === 'copy' ? bi('Ya, Salin', 'Yes, Copy') : bi('Ya, Terapkan', 'Yes, Apply')}
        tone="primary"
        busy={busy}
        onConfirm={async () => {
          const action = confirmPreset
          setConfirmPreset(null)
          if (action === 'copy') await handleCopyPrev()
          else if (action === '800k' || action === '500k') await applyPreset(action)
        }}
        onCancel={() => setConfirmPreset(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmCap)}
        title={bi(`Hapus batas "${confirmCap?.category_name ? localizeCategoryName(confirmCap.category_name, lang) : ''}"?`, `Delete cap for "${confirmCap?.category_name ? localizeCategoryName(confirmCap.category_name, lang) : ''}"?`)}
        description={bi(
          'Batas khusus kategori ini akan dihapus untuk bulan ini. Transaksi yang sudah tercatat tidak akan berubah.',
          'This category cap will be removed for this month. Recorded transactions remain unchanged.',
        )}
        confirmLabel={bi('Hapus Batas', 'Delete Cap')}
        busy={busy}
        onConfirm={handleDeleteCapConfirm}
        onCancel={() => setConfirmCap(null)}
      />
      <DuplicateGuardDialog
        match={dupState?.match || null}
        busy={busy}
        onCancel={() => setDupState(null)}
        onViewExisting={() => {
          const sec = dupState?.section
          setDupState(null)
          if (sec === 'buckets') {
            document.querySelector('[data-tour="budgets-buckets"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }
          toast.info(bi('Cek nominal yang sudah tersimpan di layar ini.', 'Review the existing limit on screen.'))
        }}
        onProceed={() => {
          const run = dupState?.run
          setDupState(null)
          if (run) run()
        }}
      />
    </div>
  )
}
