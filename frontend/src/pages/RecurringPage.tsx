import { useEffect, useState, type FormEvent } from 'react'
import { Plus, Play, Trash2, Pencil, X, Calendar, AlertTriangle, CheckCircle2, Pause } from 'lucide-react'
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
  const { lang, bi } = usePreferences()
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

  // Edit Dialog State
  const [editing, setEditing] = useState<RecurringRule | null>(null)
  const [editName, setEditName] = useState('')
  const [editAmount, setEditAmount] = useState('')
  const [editDue, setEditDue] = useState(todayIso())
  const [editTrialEnds, setEditTrialEnds] = useState('')
  const [editEss, setEditEss] = useState(true)
  const [editActive, setEditActive] = useState(true)
  const [editErr, setEditErr] = useState('')

  const openEdit = (r: RecurringRule) => {
    setEditing(r)
    setEditName(r.name)
    setEditAmount(toMajorString(r.amount_minor, r.currency))
    setEditDue(r.next_due_date)
    setEditTrialEnds(r.trial_ends_at || '')
    setEditEss(r.is_essential)
    setEditActive(r.is_active)
    setEditErr('')
  }

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault()
    if (!editing) return
    setEditErr('')
    if (!editName.trim()) {
      setEditErr(bi('Nama tagihan wajib diisi.', 'Bill name is required.'))
      return
    }
    const amtMinor = toMinor(editAmount, editing.currency)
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
          next_due_date: editDue,
          trial_ends_at: editTrialEnds,
          is_essential: editEss,
          is_active: editActive,
        }),
      })
      toast.success(bi(`Tagihan "${editName.trim()}" diperbarui.`, `Bill "${editName.trim()}" updated.`))
      setEditing(null)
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

  const handlePayConfirm = async () => {
    if (!confirmPay) return
    setErr('')
    setBusy(true)
    try {
      await api(`/api/recurring/${confirmPay.id}/pay`, { method: 'POST' })
      toast.success(
        bi(
          `"${confirmPay.name}" tercatat (${formatMoney(confirmPay.amount_minor, confirmPay.currency, lang)}).`,
          `"${confirmPay.name}" logged (${formatMoney(confirmPay.amount_minor, confirmPay.currency, lang)}).`,
        ),
      )
      setConfirmPay(null)
      onRefresh()
    } catch (e: any) {
      setErr(e?.message || bi('Gagal mencatat tagihan rutin', 'Failed to record recurring bill'))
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
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <span className="font-mono-num font-bold text-[16px] text-[var(--ink-primary)] mr-2 money-val">
                  {formatMoney(r.amount_minor, r.currency, lang)}
                </span>
                {r.is_active && (
                  <button type="button" className="btn btn-primary rounded-full min-h-[36px] px-4 text-xs" onClick={() => setConfirmPay(r)} disabled={busy}>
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

      {/* Edit Recurring Modal */}
      {editing && (
        <dialog
          open
          className="modal-dialog"
          aria-labelledby="edit-rec-title"
          style={{ position: 'fixed', inset: 0, zIndex: 50, boxShadow: 'var(--shadow-float)' }}
        >
          <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-hairline)]">
            <h2 id="edit-rec-title" className="text-base font-bold">
              {bi('Edit Tagihan Rutin', 'Edit Recurring Bill')}
            </h2>
            <button type="button" className="btn btn-ghost btn-icon" onClick={() => setEditing(null)} aria-label={bi('Tutup', 'Close')}>
              <X size={18} />
            </button>
          </div>
          <form onSubmit={handleSaveEdit} noValidate className="p-6 flex flex-col gap-4">
            <div>
              <label htmlFor="edit-rec-name" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Nama Tagihan', 'Bill Name')}</label>
              <input id="edit-rec-name" value={editName} onChange={(e) => setEditName(e.target.value)} className="input-field" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="edit-rec-amt" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Nominal', 'Amount')} ({editing.currency})</label>
                <MoneyInput id="edit-rec-amt" currency={editing.currency} value={editAmount} onChange={setEditAmount} />
              </div>
              <div>
                <label htmlFor="edit-rec-due" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Jatuh Tempo', 'Next Due')}</label>
                <DatePicker id="edit-rec-due" value={editDue} onChange={setEditDue} align="right" ariaLabel={bi('Jatuh Tempo', 'Next Due')} />
              </div>
            </div>
            <div>
              <label htmlFor="edit-rec-trial" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Akhir Free Trial (opsional)', 'Free Trial End Date (optional)')}</label>
              <DatePicker id="edit-rec-trial" value={editTrialEnds} onChange={setEditTrialEnds} allowClear ariaLabel={bi('Akhir Free Trial', 'Free Trial End Date')} />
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
              <button type="button" className="btn btn-secondary flex-1" onClick={() => setEditing(null)}>{bi('Batal', 'Cancel')}</button>
              <button type="submit" className="btn btn-primary flex-1" disabled={busy}>{bi('Simpan', 'Save')}</button>
            </div>
          </form>
        </dialog>
      )}
      {editing && (
        <div
          className="fixed inset-0 z-40 bg-[#101921]/45"
          onClick={() => setEditing(null)}
          aria-hidden="true"
        />
      )}

      <ConfirmDialog
        open={Boolean(confirmPay)}
        tone="primary"
        title={bi(`Catat tagihan "${confirmPay?.name}"?`, `Log bill "${confirmPay?.name}"?`)}
        description={
          confirmPay
            ? bi(
                `Nominal ${formatMoney(confirmPay.amount_minor, confirmPay.currency, lang)} akan dicatat keluar dari ${localizeAccountName(confirmPay.account_name, lang)} dan jadwal jatuh tempo maju otomatis.`,
                `${formatMoney(confirmPay.amount_minor, confirmPay.currency, lang)} will be logged from ${localizeAccountName(confirmPay.account_name, lang)} and the next due date advances automatically.`,
              )
            : ''
        }
        confirmLabel={bi('Catat Sekarang', 'Log Now')}
        busy={busy}
        onConfirm={handlePayConfirm}
        onCancel={() => setConfirmPay(null)}
      />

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
