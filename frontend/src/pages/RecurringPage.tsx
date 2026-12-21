import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Plus, Play, Trash2, Pencil, X, Calendar, AlertTriangle, CheckCircle2, Pause, Fuel } from 'lucide-react'
import type { Account, Category, RecurringRule } from '../types'
import { api } from '../lib/api'
import {
  formatCompact,
  formatDateFull,
  formatMoney,
  localizeAccountName,
  localizeCategoryName,
  localizeFrequency,
  todayIso,
  toMajorString,
  toMinor,
} from '../lib/format'
import {
  BALI_FUEL_PRESETS,
  formatFuelNote,
  getFuelRegion,
  isFuelLike,
  loadRegionalFuelPrices,
  saveRegionalFuelPrice,
  type BaliFuelPreset,
} from '../lib/fuelBali'
import { usePreferences } from '../lib/preferences'
import { useToast } from '../lib/toast'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { DuplicateGuardDialog } from '../components/DuplicateGuardDialog'
import { checkRecurringDuplicate, type DuplicateMatch } from '../lib/duplicateCheck'
import { CustomSelect } from '../components/ui/CustomSelect'
import { DatePicker } from '../components/ui/DatePicker'
import { ToggleSwitch } from '../components/ui/ToggleSwitch'
import { MoneyInput } from '../components/ui/MoneyInput'

interface Props {
  rules: RecurringRule[]
  totalEssential: number
  totalCuttable: number
  accounts: Account[]
  categories: Category[]
  baseCurrency: string
  onRefresh: () => void
}

function daysUntil(isoDate: string): number {
  const today = todayIso()
  const a = new Date(`${today}T00:00:00`).getTime()
  const b = new Date(`${isoDate}T00:00:00`).getTime()
  if (Number.isNaN(a) || Number.isNaN(b)) return 999
  return Math.round((b - a) / 86_400_000)
}

export function RecurringPage({
  rules,
  totalEssential,
  totalCuttable,
  accounts,
  categories,
  baseCurrency,
  onRefresh,
}: Props) {
  const { lang, fuelRegion, bi } = usePreferences()
  const activeFuelRegion = getFuelRegion(fuelRegion)
  const toast = useToast()
  const activeAccounts = accounts.filter((a) => !a.is_archived)
  const expenseCats = categories.filter((c) => !c.is_archived && c.kind === 'expense')

  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [accountId, setAccountId] = useState(activeAccounts[0]?.id || '')
  const [categoryId, setCategoryId] = useState(expenseCats[0]?.id || '')

  useEffect(() => {
    if (!accountId && activeAccounts.length > 0) {
      setAccountId(activeAccounts[0].id)
    }
  }, [accountId, activeAccounts])

  useEffect(() => {
    if (!categoryId && expenseCats.length > 0) {
      setCategoryId(expenseCats[0].id)
    }
  }, [categoryId, expenseCats])
  const [frequency, setFrequency] = useState<'weekly' | 'monthly' | 'yearly'>('monthly')
  const [nextDue, setNextDue] = useState(todayIso())
  const [trialEndsAt, setTrialEndsAt] = useState('')
  const [isEssential, setIsEssential] = useState(true)
  const [filter, setFilter] = useState<'all' | 'essential' | 'cuttable' | 'paused'>('all')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmRule, setConfirmRule] = useState<RecurringRule | null>(null)
  const [confirmPay, setConfirmPay] = useState<RecurringRule | null>(null)
  const [dupMatch, setDupMatch] = useState<DuplicateMatch | null>(null)

  // Pay / Fuel Modal State
  const payDlgRef = useRef<HTMLDialogElement>(null)
  const [payAmount, setPayAmount] = useState('')
  const [payAccountId, setPayAccountId] = useState('')
  const [payDate, setPayDate] = useState(todayIso())
  const [payNote, setPayNote] = useState('')
  const [payAdvanceDue, setPayAdvanceDue] = useState(true)
  const [payFuelMode, setPayFuelMode] = useState(false)
  const [fuelTypeId, setFuelTypeId] = useState<BaliFuelPreset['id']>('pertalite')
  const [fuelPrices, setFuelPrices] = useState<Record<string, number>>(() => loadRegionalFuelPrices(fuelRegion))
  const [fuelLiters, setFuelLiters] = useState('2.50')

  useEffect(() => {
    setFuelPrices(loadRegionalFuelPrices(fuelRegion))
  }, [fuelRegion])
  const [payErr, setPayErr] = useState('')

  // Edit Dialog State
  const editDlgRef = useRef<HTMLDialogElement>(null)
  const [editing, setEditing] = useState<RecurringRule | null>(null)
  const [editName, setEditName] = useState('')
  const [editAmount, setEditAmount] = useState('')
  const [editAccountId, setEditAccountId] = useState('')
  const [editCategoryId, setEditCategoryId] = useState('')
  const [editFrequency, setEditFrequency] = useState<'weekly' | 'monthly' | 'yearly'>('monthly')
  const [editDue, setEditDue] = useState(todayIso())
  const [editTrialEnds, setEditTrialEnds] = useState('')
  const [editEss, setEditEss] = useState(true)
  const [editActive, setEditActive] = useState(true)
  const [editErr, setEditErr] = useState('')
  const [creatingWorkCat, setCreatingWorkCat] = useState(false)

  const hasWorkCategory = expenseCats.some((c) => c.name.toLowerCase().includes('kerja'))

  const handleCreateWorkCategory = async (target: 'edit' | 'add') => {
    setCreatingWorkCat(true)
    try {
      const res = await api<{ category?: { id: string } }>('/api/categories', {
        method: 'POST',
        body: JSON.stringify({
          name: 'Kerja & AI',
          kind: 'expense',
          bucket: 'education',
          color: '#4F46E5',
          icon: 'briefcase',
        }),
      })
      const newId = res?.category?.id
      if (newId) {
        if (target === 'edit') setEditCategoryId(newId)
        else setCategoryId(newId)
      }
      toast.success(bi('Kategori "Kerja & AI" ditambahkan.', 'Category "Work & AI" added.'))
      onRefresh()
    } catch (e: any) {
      toast.error(e?.message || bi('Gagal membuat kategori.', 'Failed to create category.'))
    } finally {
      setCreatingWorkCat(false)
    }
  }

  const openEdit = (r: RecurringRule) => {
    setEditing(r)
    setEditName(r.name)
    setEditAmount(toMajorString(r.amount_minor, r.currency))
    setEditAccountId(r.account_id)
    setEditCategoryId(r.category_id)
    setEditFrequency(r.frequency)
    setEditDue(r.next_due_date)
    setEditTrialEnds(r.trial_ends_at || '')
    setEditEss(r.is_essential)
    setEditActive(r.is_active)
    setEditErr('')
    setTimeout(() => editDlgRef.current?.showModal(), 0)
  }

  const closeEdit = () => {
    editDlgRef.current?.close()
    setEditing(null)
  }

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault()
    if (!editing) return
    setEditErr('')
    if (!editName.trim()) {
      setEditErr(bi('Nama tagihan wajib diisi.', 'Bill name is required.'))
      return
    }
    const selAcct = activeAccounts.find((a) => a.id === editAccountId)
    const targetCur = selAcct?.currency || editing.currency
    const amtMinor = toMinor(editAmount, targetCur)
    if (amtMinor <= 0) {
      setEditErr(bi('Nominal harus lebih dari 0.', 'Amount must be greater than 0.'))
      return
    }
    setBusy(true)
    try {
      await api(`/api/recurring/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName.trim(),
          amount_minor: amtMinor,
          account_id: editAccountId || editing.account_id,
          category_id: editCategoryId || editing.category_id,
          frequency: editFrequency,
          day_of_month: Number(editDue.slice(8, 10)) || editing.day_of_month,
          next_due_date: editDue,
          trial_ends_at: editTrialEnds,
          is_essential: editEss,
          is_active: editActive,
        }),
      })
      toast.success(bi(`Tagihan "${editName.trim()}" diperbarui.`, `Bill "${editName.trim()}" updated.`))
      closeEdit()
      onRefresh()
    } catch (e: any) {
      setEditErr(e?.message || bi('Gagal menyimpan perubahan.', 'Failed to update bill.'))
    } finally {
      setBusy(false)
    }
  }

  const performCreate = async () => {
    const acct = activeAccounts.find((a) => a.id === (accountId || activeAccounts[0]?.id))
    const cur = acct?.currency || baseCurrency
    const amtMinor = toMinor(amount, cur)
    setBusy(true)
    try {
      await api('/api/recurring', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          amount_minor: amtMinor,
          currency: cur,
          account_id: accountId || activeAccounts[0]?.id,
          category_id: categoryId || expenseCats[0]?.id,
          frequency,
          next_due_date: nextDue,
          trial_ends_at: trialEndsAt || undefined,
          day_of_month: Number(nextDue.slice(8, 10)) || 1,
          is_essential: isEssential,
        }),
      })
      const createdName = name.trim()
      setName('')
      setAmount('')
      setTrialEndsAt('')
      toast.success(bi(`Tagihan "${createdName}" ditambahkan.`, `Recurring bill "${createdName}" added.`))
      onRefresh()
    } catch (e: any) {
      setErr(e?.message || bi('Gagal menambah pengeluaran rutin', 'Failed to add recurring rule'))
    } finally {
      setBusy(false)
    }
  }

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    if (!name.trim()) {
      setErr(bi('Isi nama tagihan rutin dulu.', 'Please enter a bill name.'))
      return
    }
    const acct = activeAccounts.find((a) => a.id === (accountId || activeAccounts[0]?.id))
    const cur = acct?.currency || baseCurrency
    const amtMinor = toMinor(amount, cur)
    if (amtMinor <= 0) {
      setErr(bi('Nominal harus lebih dari 0.', 'Amount must be greater than 0.'))
      return
    }
    const hit = checkRecurringDuplicate(
      {
        name: name.trim(),
        category_id: categoryId || expenseCats[0]?.id,
        amount_minor: amtMinor,
        currency: cur,
        frequency,
      },
      rules,
      lang,
    )
    if (hit) {
      setDupMatch(hit)
      return
    }
    await performCreate()
  }

  const openPayModal = (r: RecurringRule) => {
    const fuelDetected = r.currency === 'IDR' && isFuelLike(r.name, r.category_name)
    const prices = loadRegionalFuelPrices(fuelRegion)
    setFuelPrices(prices)
    setConfirmPay(r)
    setPayFuelMode(fuelDetected)
    setFuelTypeId('pertalite')
    setPayAccountId(r.account_id || activeAccounts[0]?.id || '')
    setPayDate(todayIso())
    setPayAdvanceDue(!fuelDetected)
    setPayErr('')
    if (fuelDetected) {
      const p = prices.pertalite || 10_000
      const defaultRefuel = 25_000
      const liters = defaultRefuel / p
      setPayAmount(String(defaultRefuel))
      setFuelLiters(liters.toFixed(2))
      setPayNote(formatFuelNote('Pertalite', liters, p, activeFuelRegion.shortLabel))
    } else {
      setPayAmount(toMajorString(r.amount_minor, r.currency))
      setPayNote(r.name)
    }
    setTimeout(() => payDlgRef.current?.showModal(), 0)
  }

  const closePayModal = () => {
    payDlgRef.current?.close()
    setConfirmPay(null)
  }

  const syncFuelFromLiters = (nextLiterStr: string, nextFuelId: BaliFuelPreset['id'] = fuelTypeId, pricesMap = fuelPrices) => {
    setFuelLiters(nextLiterStr)
    const liters = Number(nextLiterStr.replace(',', '.'))
    const preset = BALI_FUEL_PRESETS.find((x) => x.id === nextFuelId) || BALI_FUEL_PRESETS[0]
    const price = pricesMap[preset.id] || preset.defaultPriceIdr
    if (Number.isFinite(liters) && liters > 0) {
      const total = Math.round(liters * price)
      setPayAmount(String(total))
      setPayNote(formatFuelNote(preset.shortLabel, liters, price, activeFuelRegion.shortLabel))
    }
  }

  const syncFuelFromAmount = (nextAmtStr: string) => {
    setPayAmount(nextAmtStr)
    if (!payFuelMode || !confirmPay) return
    const total = toMinor(nextAmtStr, 'IDR')
    const preset = BALI_FUEL_PRESETS.find((x) => x.id === fuelTypeId) || BALI_FUEL_PRESETS[0]
    const price = fuelPrices[preset.id] || preset.defaultPriceIdr
    if (total > 0 && price > 0) {
      const liters = total / price
      setFuelLiters(liters.toFixed(2))
      setPayNote(formatFuelNote(preset.shortLabel, liters, price, activeFuelRegion.shortLabel))
    }
  }

  const handlePaySubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!confirmPay) return
    setPayErr('')
    const selAcct = activeAccounts.find((a) => a.id === payAccountId)
    const cur = selAcct?.currency || confirmPay.currency
    const amtMinor = toMinor(payAmount, cur)
    if (amtMinor <= 0) {
      setPayErr(bi('Nominal harus lebih dari 0.', 'Amount must be greater than 0.'))
      return
    }
    setBusy(true)
    try {
      await api(`/api/recurring/${confirmPay.id}/pay`, {
        method: 'POST',
        body: JSON.stringify({
          amount_minor: amtMinor,
          account_id: payAccountId || confirmPay.account_id,
          occurred_at: payDate,
          note: payNote.trim() || confirmPay.name,
          advance_due: payAdvanceDue,
        }),
      })
      toast.success(
        payAdvanceDue
          ? bi(
              `"${confirmPay.name}" tercatat (${formatMoney(amtMinor, cur, lang)}) & jatuh tempo dimajukan.`,
              `"${confirmPay.name}" logged (${formatMoney(amtMinor, cur, lang)}) & due date advanced.`,
            )
          : bi(
              `Pengisian "${confirmPay.name}" (${formatMoney(amtMinor, cur, lang)}) tercatat! Sisa budget bulan ini tetap terjaga.`,
              `Partial entry "${confirmPay.name}" (${formatMoney(amtMinor, cur, lang)}) saved!`,
            ),
      )
      closePayModal()
      onRefresh()
    } catch (e: any) {
      setPayErr(e?.message || bi('Gagal mencatat tagihan rutin', 'Failed to record recurring bill'))
    } finally {
      setBusy(false)
    }
  }

  const handleToggleEssential = async (r: RecurringRule) => {
    setErr('')
    try {
      await api(`/api/recurring/${r.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_essential: !r.is_essential }),
      })
      toast.info(
        !r.is_essential
          ? bi(`"${r.name}" ditandai Wajib.`, `"${r.name}" marked Essential.`)
          : bi(`"${r.name}" ditandai Bisa Di-cut.`, `"${r.name}" marked Cuttable.`),
      )
      onRefresh()
    } catch (e: any) {
      setErr(e?.message || bi('Gagal memperbarui status', 'Failed to update status'))
    }
  }

  const handleDeleteConfirm = async () => {
    if (!confirmRule) return
    setBusy(true)
    try {
      await api(`/api/recurring/${confirmRule.id}`, { method: 'DELETE' })
      toast.success(bi('Jadwal rutin dihapus.', 'Recurring rule deleted.'))
      setConfirmRule(null)
      onRefresh()
    } catch (e: any) {
      setErr(e?.message || bi('Gagal menghapus aturan rutin', 'Failed to delete recurring rule'))
    } finally {
      setBusy(false)
    }
  }

  const totalMonthly = totalEssential + totalCuttable
  const essPct = totalMonthly > 0 ? Math.round((totalEssential / totalMonthly) * 100) : 0
  const cutPct = totalMonthly > 0 ? Math.max(0, 100 - essPct) : 0
  const activeCount = rules.filter((r) => r.is_active).length
  const pausedCount = rules.filter((r) => !r.is_active).length

  const visible = rules.filter((r) => {
    if (filter === 'paused') return !r.is_active
    if (filter === 'essential') return r.is_active && r.is_essential
    if (filter === 'cuttable') return r.is_active && !r.is_essential
    return r.is_active
  })

  const renderDueBadge = (r: RecurringRule) => {
    if (!r.is_active) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--ink-muted)]">
          <Pause size={11} aria-hidden="true" /> {bi('Dijeda', 'Paused')}
        </span>
      )
    }
    const diff = daysUntil(r.next_due_date)
    if (diff < 0) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--neg-bg)] text-[var(--neg-text)]">
          <AlertTriangle size={11} aria-hidden="true" />
          {bi(`Terlewat ${Math.abs(diff)} hr`, `${Math.abs(diff)}d overdue`)}
        </span>
      )
    }
    if (diff === 0) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--warn-bg)] text-[var(--warn-text)]">
          <Calendar size={11} aria-hidden="true" /> {bi('Jatuh tempo hari ini', 'Due today')}
        </span>
      )
    }
    if (diff <= 3) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--warn-bg)] text-[var(--warn-text)]">
          <Calendar size={11} aria-hidden="true" /> {bi(`${diff} hari lagi`, `In ${diff}d`)}
        </span>
      )
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
        <Calendar size={11} aria-hidden="true" /> {bi(`${diff} hari lagi`, `In ${diff}d`)}
      </span>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="text-[13.5px] text-[var(--ink-secondary)] leading-relaxed">
        {bi(
          'Semua tagihan bulananmu dalam satu tempat. Catat sekali klik saat jatuh tempo, dan lihat mana langganan yang bisa dipangkas biar tabungan lebih lega.',
          'All your recurring bills in one calm view. Log payments in 1 click and spot subscriptions worth trimming.',
        )}
      </p>

      {err && <div role="alert" className="text-xs font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] px-4 py-3 rounded-[10px]">{err}</div>}

      {/* Unified Overview & Composition Card */}
      <section data-tour="recurring-summary" className="surface-card p-6 flex flex-col gap-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          <div>
            <div className="text-xs font-semibold text-[var(--ink-muted)]">{bi('Total Beban / Bulan', 'Total Load / Month')}</div>
            <div className="font-mono-num font-bold text-2xl mt-1 text-[var(--ink-primary)] money-val">
              {formatMoney(totalMonthly, baseCurrency, lang)}
            </div>
            <div className="text-[11.5px] text-[var(--ink-muted)] mt-0.5 font-mono-num">
              {bi(`${activeCount} aktif · Kuartal`, `${activeCount} active · Quarterly`)} {formatCompact(totalMonthly * 3, baseCurrency, lang)} · {bi('Tahun', 'Yr')} {formatCompact(totalMonthly * 12, baseCurrency, lang)}
            </div>
          </div>
          <div>
            <div className="text-xs font-semibold text-[var(--pos-text)]">{bi('Wajib (Prioritas 1)', 'Essential (Priority 1)')}</div>
            <div className="font-mono-num font-bold text-2xl mt-1 text-[var(--ink-primary)] money-val">
              {formatMoney(totalEssential, baseCurrency, lang)}
            </div>
            <div className="text-[11.5px] text-[var(--ink-muted)] mt-0.5 font-mono-num">{essPct}% {bi('dari beban rutin', 'of recurring')}</div>
          </div>
          <div>
            <div className="text-xs font-semibold text-[var(--warn-text)]">{bi('Bisa Di-cut', 'Cuttable')}</div>
            <div className="font-mono-num font-bold text-2xl mt-1 text-[var(--ink-primary)] money-val">
              {formatMoney(totalCuttable, baseCurrency, lang)}
            </div>
            {totalCuttable > 0 ? (
              <div className="text-[11.5px] text-[var(--warn-text)] font-medium mt-0.5 font-mono-num">
                {bi(`Hemat ${formatCompact(totalCuttable * 12, baseCurrency, lang)}/thn jika distop`, `Save ${formatCompact(totalCuttable * 12, baseCurrency, lang)}/yr if cut`)}
              </div>
            ) : (
              <div className="inline-flex items-center gap-1 text-[11.5px] text-[var(--pos-text)] mt-0.5">
                <CheckCircle2 size={12} aria-hidden="true" /> {bi('Semua sudah efisien', 'All bills essential')}
              </div>
            )}
          </div>
        </div>

        {totalMonthly > 0 && (
          <div className="flex flex-col gap-2">
            <div className="h-2.5 w-full rounded-full overflow-hidden flex gap-1 bg-[var(--bar-track-bg)]" role="img" aria-label={bi(`Wajib ${essPct}% dan Bisa Di-cut ${cutPct}%`, `Essential ${essPct}% and Cuttable ${cutPct}%`)}>
              <div className="bar-fill bg-[var(--pos-bar)]" style={{ width: `${essPct}%` }} />
              <div className="bar-fill bg-[var(--warn-bar)]" style={{ width: `${cutPct}%` }} />
            </div>
            <div className="flex items-center justify-between text-[11.5px] text-[var(--ink-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--pos-bar)]" aria-hidden="true" />
                {bi('Wajib', 'Essential')} ({essPct}%)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--warn-bar)]" aria-hidden="true" />
                {bi('Bisa Di-cut', 'Cuttable')} ({cutPct}%)
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'all', label: bi(`Aktif (${activeCount})`, `Active (${activeCount})`) },
            { id: 'essential', label: bi('Wajib', 'Essential') },
            { id: 'cuttable', label: bi('Bisa Di-cut', 'Cuttable') },
            { id: 'paused', label: bi(`Dijeda (${pausedCount})`, `Paused (${pausedCount})`) },
          ] as const
        ).map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`btn rounded-full ${filter === f.id ? 'btn-primary' : 'btn-secondary'} min-h-[36px] text-xs px-4`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Rules List */}
      <div data-tour="recurring-list" className="flex flex-col gap-3">
        {visible.length === 0 ? (
          <div className="surface-card p-6 text-sm text-[var(--ink-muted)] text-center">
            {filter === 'paused'
              ? bi('Tidak ada tagihan yang sedang dijeda.', 'No paused bills right now.')
              : bi(
                  'Belum ada pengeluaran rutin di filter ini. Tambahkan di form bawah seperti bensin, kuota, kost, atau langganan.',
                  'No recurring bills in this filter. Add fuel, data plan, rent, or subscriptions below.',
                )}
          </div>
        ) : (
          visible.map((r) => (
            <article
              key={r.id}
              className={`surface-card surface-card-interactive p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                !r.is_active ? 'opacity-75' : ''
              }`}
            >
              <div className="min-w-0 flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-[15px] text-[var(--ink-primary)]">{r.name}</span>
                  <button
                    type="button"
                    onClick={() => handleToggleEssential(r)}
                    title={bi('Klik untuk ganti status Wajib / Bisa Di-cut', 'Click to toggle Essential / Cuttable')}
                    className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full cursor-pointer border-0 transition-opacity hover:opacity-85 ${
                      r.is_essential
                        ? 'bg-[var(--pos-bg)] text-[var(--pos-text)]'
                        : 'bg-[var(--warn-bg)] text-[var(--warn-text)]'
                    }`}
                  >
                    {r.is_essential ? bi('Wajib', 'Essential') : bi('Bisa Di-cut', 'Cuttable')}
                  </button>
                  {renderDueBadge(r)}
                  {(r.previous_amount_minor || 0) > 0 && r.amount_minor > (r.previous_amount_minor || 0) && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold font-mono-num px-2.5 py-0.5 rounded-full bg-[var(--neg-bg)] text-[var(--neg-text)]">
                      {bi('Naik', 'Up')} +{(r.price_change_pct || 0).toFixed(1)}%
                    </span>
                  )}
                  {r.trial_ends_at && (() => {
                    const td = daysUntil(r.trial_ends_at)
                    return (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold font-mono-num px-2.5 py-0.5 rounded-full bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                        {td < 0 ? bi('Trial habis', 'Trial ended') : td === 0 ? bi('Trial hari ini', 'Trial today') : `Trial H-${td}`}
                      </span>
                    )
                  })()}
                </div>

                <div className="text-xs text-[var(--ink-muted)] leading-relaxed">
                  {localizeCategoryName(r.category_name, lang)} · {localizeAccountName(r.account_name, lang)} · {localizeFrequency(r.frequency, lang)} · {bi('Jatuh tempo:', 'Due:')} {formatDateFull(r.next_due_date, lang)}
                </div>
                {(r.spent_this_month_minor || 0) > 0 && (() => {
                  const spentMo = r.spent_this_month_minor || 0
                  const remMo = Math.max(0, r.amount_minor - spentMo)
                  const pctMo = r.amount_minor > 0 ? Math.min(100, Math.round((spentMo / r.amount_minor) * 100)) : 0
                  return (
                    <div className="flex flex-col gap-1 max-w-[360px] pt-0.5">
                      <div className="bar-track h-[6px]">
                        <div
                          className="bar-fill"
                          style={{
                            width: `${pctMo}%`,
                            backgroundColor: spentMo > r.amount_minor ? 'var(--neg-bar)' : 'var(--accent-primary)',
                          }}
                        />
                      </div>
                      <div className="text-[11px] font-mono-num text-[var(--ink-secondary)]">
                        {bi(
                          `Terpakai ${formatCompact(spentMo, r.currency, lang)} / ${formatCompact(r.amount_minor, r.currency, lang)} · sisa ${formatCompact(remMo, r.currency, lang)} (${r.payments_this_month_count || 1}x catat)`,
                          `Used ${formatCompact(spentMo, r.currency, lang)} / ${formatCompact(r.amount_minor, r.currency, lang)} · left ${formatCompact(remMo, r.currency, lang)} (${r.payments_this_month_count || 1}x)`,
                        )}
                      </div>
                    </div>
                  )
                })()}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <span className="font-mono-num font-bold text-[16px] text-[var(--ink-primary)] mr-2 money-val">
                  {formatMoney(r.amount_minor, r.currency, lang)}
                </span>
                {r.is_active && (
                  <button type="button" className="btn btn-primary rounded-full min-h-[36px] px-4 text-xs" onClick={() => openPayModal(r)} disabled={busy}>
                    <Play size={13} aria-hidden="true" /> {bi('Catat', 'Log')}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-icon md:min-h-[36px] md:w-[36px]"
                  onClick={() => openEdit(r)}
                  aria-label={bi(`Edit ${r.name}`, `Edit ${r.name}`)}
                >
                  <Pencil size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon md:min-h-[36px] md:w-[36px]"
                  onClick={() => setConfirmRule(r)}
                  aria-label={bi(`Hapus ${r.name}`, `Delete ${r.name}`)}
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </div>
            </article>
          ))
        )}
      </div>

      {/* Add Form */}
      <section className="surface-card p-6 flex flex-col gap-5">
        <h2 className="text-base font-bold">{bi('Tambah Pengeluaran Rutin', 'Add Recurring Expense')}</h2>
        <form onSubmit={handleCreate} noValidate className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="rec-name" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">{bi('Nama', 'Name')}</label>
            <input id="rec-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={bi('Bensin / Kuota / Spotify', 'Fuel / Data Plan / Spotify')} className="input-field" />
          </div>
          <div>
            <label htmlFor="rec-amt" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">{bi('Nominal', 'Amount')}</label>
            <MoneyInput
              id="rec-amt"
              currency={activeAccounts.find((a) => a.id === (accountId || activeAccounts[0]?.id))?.currency || baseCurrency}
              value={amount}
              onChange={setAmount}
              placeholder="230.000"
            />
          </div>
          <div>
            <label htmlFor="rec-freq" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">{bi('Frekuensi', 'Frequency')}</label>
            <CustomSelect
              id="rec-freq"
              value={frequency}
              onChange={(v) => setFrequency(v as any)}
              ariaLabel={bi('Frekuensi', 'Frequency')}
              options={[
                { value: 'monthly', label: bi('Bulanan', 'Monthly') },
                { value: 'weekly', label: bi('Mingguan', 'Weekly') },
                { value: 'yearly', label: bi('Tahunan', 'Yearly') },
              ]}
            />
          </div>
          <div>
            <label htmlFor="rec-acct" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">{bi('Dompet', 'Wallet')}</label>
            <CustomSelect
              id="rec-acct"
              value={accountId || activeAccounts[0]?.id || ''}
              onChange={setAccountId}
              ariaLabel={bi('Dompet', 'Wallet')}
              options={activeAccounts.map((a) => ({
                value: a.id,
                label: localizeAccountName(a.name, lang),
                meta: a.currency,
              }))}
            />
          </div>
          <div>
            <label htmlFor="rec-cat" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">{bi('Kategori', 'Category')}</label>
            <CustomSelect
              id="rec-cat"
              value={categoryId || expenseCats[0]?.id || ''}
              onChange={setCategoryId}
              ariaLabel={bi('Kategori', 'Category')}
              options={expenseCats.map((c) => ({
                value: c.id,
                label: localizeCategoryName(c.name, lang),
                dotColor: c.color,
              }))}
            />
            {!hasWorkCategory && (
              <button
                type="button"
                disabled={creatingWorkCat}
                onClick={() => handleCreateWorkCategory('add')}
                className="mt-1.5 text-[11px] font-semibold text-[var(--accent-primary)] hover:underline bg-transparent border-0 p-0 cursor-pointer"
              >
                + {bi('Buat kategori "Kerja & AI" (Antigravity)', 'Create "Work & AI" category')}
              </button>
            )}
          </div>
          <div>
            <label htmlFor="rec-due" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">{bi('Jatuh Tempo Berikutnya', 'Next Due Date')}</label>
            <DatePicker
              id="rec-due"
              value={nextDue}
              onChange={setNextDue}
              align="right"
              ariaLabel={bi('Jatuh Tempo Berikutnya', 'Next Due Date')}
            />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="rec-trial" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">
              {bi('Akhir Free Trial (opsional)', 'Free Trial End Date (optional)')}
            </label>
            <div className="max-w-[280px]">
              <DatePicker
                id="rec-trial"
                value={trialEndsAt}
                onChange={setTrialEndsAt}
                allowClear
                ariaLabel={bi('Akhir Free Trial', 'Free Trial End Date')}
              />
            </div>
          </div>
          <div className="sm:col-span-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-[var(--border-hairline)]">
            <div className="max-w-[460px]">
              <ToggleSwitch
                id="rec-ess"
                checked={isEssential}
                onChange={setIsEssential}
                label={bi('Pengeluaran wajib', 'Essential bill')}
                description={bi('Matikan kalau ini langganan hiburan yang bisa di-cut saat lagi hemat.', 'Turn off if this subscription is optional when tightening your budget.')}
              />
            </div>
            <button type="submit" className="btn btn-primary rounded-full shrink-0" disabled={busy}>
              <Plus size={15} aria-hidden="true" /> {bi('Tambah Rutin', 'Add Recurring')}
            </button>
          </div>
        </form>
      </section>

      {/* Edit Recurring Modal (Full category, wallet, frequency support) */}
      <dialog
        ref={editDlgRef}
        className="modal-dialog"
        aria-labelledby="edit-rec-title"
        onClick={(e) => {
          if (e.target === editDlgRef.current) closeEdit()
        }}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-hairline)] shrink-0">
          <h2 id="edit-rec-title" className="text-base font-bold">
            {bi('Edit Tagihan Rutin', 'Edit Recurring Bill')}
          </h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={closeEdit} aria-label={bi('Tutup', 'Close')}>
            <X size={18} />
          </button>
        </div>
        {editing && (
          <form onSubmit={handleSaveEdit} noValidate className="p-6 overflow-y-auto flex flex-col gap-4">
            <div>
              <label htmlFor="edit-rec-name" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Nama Tagihan', 'Bill Name')}</label>
              <input id="edit-rec-name" value={editName} onChange={(e) => setEditName(e.target.value)} className="input-field" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="edit-rec-amt" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                  {bi('Nominal Target', 'Target Amount')} ({activeAccounts.find((a) => a.id === editAccountId)?.currency || editing.currency})
                </label>
                <MoneyInput
                  id="edit-rec-amt"
                  currency={activeAccounts.find((a) => a.id === editAccountId)?.currency || editing.currency}
                  value={editAmount}
                  onChange={setEditAmount}
                />
              </div>
              <div>
                <label htmlFor="edit-rec-freq" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Frekuensi', 'Frequency')}</label>
                <CustomSelect
                  id="edit-rec-freq"
                  value={editFrequency}
                  onChange={(v) => setEditFrequency(v as any)}
                  ariaLabel={bi('Frekuensi', 'Frequency')}
                  options={[
                    { value: 'weekly', label: bi('Mingguan', 'Weekly') },
                    { value: 'monthly', label: bi('Bulanan', 'Monthly') },
                    { value: 'yearly', label: bi('Tahunan', 'Yearly') },
                  ]}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="edit-rec-acct" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Dompet Pembayaran', 'Payment Wallet')}</label>
                <CustomSelect
                  id="edit-rec-acct"
                  value={editAccountId}
                  onChange={setEditAccountId}
                  ariaLabel={bi('Dompet Pembayaran', 'Payment Wallet')}
                  options={activeAccounts.map((a) => ({
                    value: a.id,
                    label: localizeAccountName(a.name, lang),
                    meta: a.currency,
                  }))}
                />
              </div>
              <div>
                <label htmlFor="edit-rec-cat" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Kategori', 'Category')}</label>
                <CustomSelect
                  id="edit-rec-cat"
                  value={editCategoryId}
                  onChange={setEditCategoryId}
                  ariaLabel={bi('Kategori', 'Category')}
                  options={expenseCats.map((c) => ({
                    value: c.id,
                    label: localizeCategoryName(c.name, lang),
                    dotColor: c.color,
                  }))}
                />
                {!hasWorkCategory && (
                  <button
                    type="button"
                    disabled={creatingWorkCat}
                    onClick={() => handleCreateWorkCategory('edit')}
                    className="mt-1.5 text-[11px] font-semibold text-[var(--accent-primary)] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                  >
                    + {bi('Buat kategori "Kerja & AI"', 'Create "Work & AI" category')}
                  </button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="edit-rec-due" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Jatuh Tempo', 'Next Due')}</label>
                <DatePicker id="edit-rec-due" value={editDue} onChange={setEditDue} align="left" ariaLabel={bi('Jatuh Tempo', 'Next Due')} />
              </div>
              <div>
                <label htmlFor="edit-rec-trial" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Akhir Free Trial (opsional)', 'Free Trial End (optional)')}</label>
                <DatePicker id="edit-rec-trial" value={editTrialEnds} onChange={setEditTrialEnds} allowClear align="right" ariaLabel={bi('Akhir Free Trial', 'Free Trial End Date')} />
              </div>
            </div>
            <div className="p-3.5 rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex flex-col gap-3.5">
              <ToggleSwitch
                checked={editEss}
                onChange={setEditEss}
                size="sm"
                label={bi('Status Wajib', 'Essential Status')}
                description={bi('Matikan untuk menandai Bisa Di-cut.', 'Turn off to mark Cuttable.')}
              />
              <ToggleSwitch
                checked={editActive}
                onChange={setEditActive}
                size="sm"
                label={bi('Tagihan Aktif', 'Active Schedule')}
                description={bi('Matikan untuk menjeda sementara tanpa menghapus.', 'Turn off to pause without deleting.')}
              />
            </div>
            {editErr && <div role="alert" className="text-xs font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] px-3 py-2 rounded-[9px]">{editErr}</div>}
            <div className="flex gap-2.5 pt-1">
              <button type="button" className="btn btn-secondary flex-1" onClick={closeEdit}>{bi('Batal', 'Cancel')}</button>
              <button type="submit" className="btn btn-primary flex-1" disabled={busy}>{bi('Simpan', 'Save')}</button>
            </div>
          </form>
        )}
      </dialog>

      {/* Pay / Bali Fuel Refuel Modal */}
      <dialog
        ref={payDlgRef}
        className="modal-dialog"
        aria-labelledby="pay-rec-title"
        onClick={(e) => {
          if (e.target === payDlgRef.current) closePayModal()
        }}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-hairline)] shrink-0">
          <h2 id="pay-rec-title" className="text-base font-bold flex items-center gap-2">
            {payFuelMode && <Fuel size={16} className="text-[var(--accent-primary)]" aria-hidden="true" />}
            <span>{confirmPay ? bi(`Catat "${confirmPay.name}"`, `Log "${confirmPay.name}"`) : bi('Catat Tagihan', 'Log Bill')}</span>
          </h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={closePayModal} aria-label={bi('Tutup', 'Close')}>
            <X size={18} />
          </button>
        </div>
        {confirmPay && (
          <form onSubmit={handlePaySubmit} noValidate className="p-6 overflow-y-auto flex flex-col gap-4">
            {confirmPay.currency === 'IDR' && (
              <div className="p-3 rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
                <ToggleSwitch
                  id="pay-fuel-toggle"
                  size="sm"
                  checked={payFuelMode}
                  onChange={(v) => {
                    setPayFuelMode(v)
                    if (v) {
                      setPayAdvanceDue(false)
                      const p = fuelPrices[fuelTypeId] || 10_000
                      const liters = Number(fuelLiters.replace(',', '.')) || 2.5
                      setPayAmount(String(Math.round(liters * p)))
                      const preset = BALI_FUEL_PRESETS.find((x) => x.id === fuelTypeId) || BALI_FUEL_PRESETS[0]
                      setPayNote(formatFuelNote(preset.shortLabel, liters, p, activeFuelRegion.shortLabel))
                    } else {
                      setPayAdvanceDue(true)
                      setPayAmount(toMajorString(confirmPay.amount_minor, confirmPay.currency))
                      setPayNote(confirmPay.name)
                    }
                  }}
                  label={bi(
                    `Mode BBM ${activeFuelRegion.shortLabel} (hitung per liter Pertalite / Pertamax)`,
                    `Fuel Mode · ${activeFuelRegion.shortLabel} (per-liter calculator)`,
                  )}
                />
              </div>
            )}

            {payFuelMode && (
              <div className="rounded-[12px] bg-[var(--accent-primary-soft)]/50 border border-[var(--accent-primary-border)] p-3.5 flex flex-col gap-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="pay-fuel-type" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                      {bi(`Jenis BBM (${activeFuelRegion.shortLabel})`, `Fuel Type (${activeFuelRegion.shortLabel})`)}
                    </label>
                    <CustomSelect
                      id="pay-fuel-type"
                      value={fuelTypeId}
                      onChange={(v) => {
                        const fid = v as BaliFuelPreset['id']
                        setFuelTypeId(fid)
                        syncFuelFromLiters(fuelLiters, fid)
                      }}
                      ariaLabel={bi('Jenis BBM', 'Fuel type')}
                      options={BALI_FUEL_PRESETS.map((p) => ({
                        value: p.id,
                        label: p.shortLabel,
                        meta: `Rp${(fuelPrices[p.id] || p.defaultPriceIdr).toLocaleString('id-ID')}/L`,
                      }))}
                    />
                  </div>
                  <div>
                    <label htmlFor="pay-fuel-price" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                      {bi('Harga / Liter (Rp)', 'Price / Liter (IDR)')}
                    </label>
                    <input
                      id="pay-fuel-price"
                      type="number"
                      min={1000}
                      max={100000}
                      step={50}
                      value={fuelPrices[fuelTypeId] || 10000}
                      onChange={(e) => {
                        const nextP = Number(e.target.value) || 10000
                        const nextMap = { ...fuelPrices, [fuelTypeId]: nextP }
                        setFuelPrices(nextMap)
                        saveRegionalFuelPrice(fuelRegion, fuelTypeId, nextP)
                        syncFuelFromLiters(fuelLiters, fuelTypeId, nextMap)
                      }}
                      className="input-field font-mono-num font-semibold"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="pay-fuel-liters" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                    {bi('Jumlah Liter', 'Liters Filled')}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="pay-fuel-liters"
                      type="number"
                      step="0.01"
                      min="0.1"
                      max="200"
                      value={fuelLiters}
                      onChange={(e) => syncFuelFromLiters(e.target.value)}
                      className="input-field font-mono-num font-semibold flex-1"
                    />
                    {[1.5, 2.0, 2.5, 3.0].map((l) => (
                      <button
                        key={l}
                        type="button"
                        onClick={() => syncFuelFromLiters(l.toFixed(2))}
                        className="btn btn-secondary min-h-[34px] text-[11px] font-mono-num px-2.5 shrink-0"
                      >
                        {l}L
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="pay-rec-amt" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                  {bi('Nominal Dicatat', 'Amount to Log')} ({activeAccounts.find((a) => a.id === payAccountId)?.currency || confirmPay.currency})
                </label>
                <MoneyInput
                  id="pay-rec-amt"
                  currency={activeAccounts.find((a) => a.id === payAccountId)?.currency || confirmPay.currency}
                  value={payAmount}
                  onChange={syncFuelFromAmount}
                />
              </div>
              <div>
                <label htmlFor="pay-rec-acct" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                  {bi('Dompet', 'Wallet')}
                </label>
                <CustomSelect
                  id="pay-rec-acct"
                  value={payAccountId}
                  onChange={setPayAccountId}
                  ariaLabel={bi('Dompet pembayaran', 'Wallet')}
                  options={activeAccounts.map((a) => ({
                    value: a.id,
                    label: localizeAccountName(a.name, lang),
                    meta: formatCompact(a.balance_minor, a.currency, lang),
                  }))}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="pay-rec-date" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                  {bi('Tanggal', 'Date')}
                </label>
                <DatePicker id="pay-rec-date" value={payDate} onChange={setPayDate} />
              </div>
              <div>
                <label htmlFor="pay-rec-note" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                  {bi('Catatan', 'Note')}
                </label>
                <input id="pay-rec-note" value={payNote} onChange={(e) => setPayNote(e.target.value)} className="input-field" />
              </div>
            </div>

            <div className="p-3 rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
              <ToggleSwitch
                id="pay-rec-advance"
                size="sm"
                checked={payAdvanceDue}
                onChange={setPayAdvanceDue}
                label={bi('Selesaikan periode ini & geser jatuh tempo', 'Complete period & advance due date')}
                description={bi(
                  'Matikan untuk pengisian sebagian (mis. isi bensin berkali-kali dalam sebulan) agar jatah rutin tidak langsung hilang.',
                  'Turn off for partial entries (e.g., multiple fuel refills per month).',
                )}
              />
            </div>

            {payErr && <div role="alert" className="text-xs font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] px-3 py-2 rounded-[9px]">{payErr}</div>}
            <div className="flex gap-2.5 pt-1">
              <button type="button" className="btn btn-secondary flex-1" onClick={closePayModal}>{bi('Batal', 'Cancel')}</button>
              <button type="submit" className="btn btn-primary flex-1" disabled={busy}>
                {busy ? bi('Menyimpan...', 'Saving...') : bi('Catat Sekarang', 'Log Now')}
              </button>
            </div>
          </form>
        )}
      </dialog>

      <ConfirmDialog
        open={Boolean(confirmRule)}
        title={bi(`Hapus jadwal "${confirmRule?.name}"?`, `Delete rule "${confirmRule?.name}"?`)}
        description={bi(
          'Jadwal berulang akan dihapus. Transaksi yang sudah tercatat di bulan sebelumnya tetap tersimpan.',
          'The recurring schedule will be removed. Past recorded transactions remain intact.',
        )}
        confirmLabel={bi('Hapus Jadwal', 'Delete Rule')}
        busy={busy}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setConfirmRule(null)}
      />
      <DuplicateGuardDialog
        match={dupMatch}
        busy={busy}
        onCancel={() => setDupMatch(null)}
        onViewExisting={() => {
          setDupMatch(null)
          setFilter('all')
          document.querySelector('[data-tour="recurring-list"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }}
        onProceed={() => {
          setDupMatch(null)
          performCreate()
        }}
      />
    </div>
  )
}
