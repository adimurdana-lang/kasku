import { useEffect, useRef, useState, type FormEvent } from 'react'
import { X, Clock, AlertTriangle, Fuel, Loader2 } from 'lucide-react'
import {
  BALI_FUEL_PRESETS,
  formatFuelNote,
  getFuelRegion,
  isFuelLike,
  loadRegionalFuelPrices,
  saveRegionalFuelPrice,
  type BaliFuelPreset,
} from '../lib/fuelBali'
import type { Account, BucketKey, Category, DebtItem, DebtSummary, PageRoute, SummaryResponse, Transaction } from '../types'
import {
  formatCompact,
  formatMoney,
  getBucketMeta,
  localizeAccountName,
  localizeCategoryName,
  todayIso,
  toMajorString,
  toMinor,
} from '../lib/format'
import { api } from '../lib/api'
import { usePreferences } from '../lib/preferences'
import { useToast } from '../lib/toast'
import { CustomSelect } from './ui/CustomSelect'
import { DatePicker } from './ui/DatePicker'
import { MoneyInput } from './ui/MoneyInput'
import { ToggleSwitch } from './ui/ToggleSwitch'
import { DuplicateGuardDialog } from './DuplicateGuardDialog'
import { checkDebtDuplicate, checkTransactionDuplicate, type DuplicateMatch } from '../lib/duplicateCheck'

export interface TxDraftInitial {
  type?: 'income' | 'expense' | 'transfer'
  amount_minor?: number
  currency?: string
  account_id?: string | null
  to_account_id?: string | null
  category_id?: string | null
  occurred_at?: string
  note?: string
  source?: string
  receipt_path?: string | null
}

interface Props {
  open: boolean
  onClose: () => void
  onSaved: () => void
  accounts: Account[]
  categories: Category[]
  transactions?: Transaction[]
  debts?: DebtItem[]
  initial?: TxDraftInitial | null
  editingTx?: Transaction | null
  coolingThresholdMinor?: number
  summary?: SummaryResponse | null
  debtSummary?: DebtSummary | null
  onInspectDuplicate?: (route: PageRoute, searchHint?: string) => void
}

export function TransactionSheet({
  open,
  onClose,
  onSaved,
  accounts,
  categories,
  transactions = [],
  debts = [],
  initial,
  editingTx,
  coolingThresholdMinor = 50_000,
  summary,
  debtSummary,
  onInspectDuplicate,
}: Props) {
  const { lang, fuelRegion, bi } = usePreferences()
  const activeFuelRegion = getFuelRegion(fuelRegion)
  const toast = useToast()
  const ref = useRef<HTMLDialogElement>(null)
  const activeAccounts = accounts.filter((a) => !a.is_archived)
  const [txType, setTxType] = useState<'expense' | 'income' | 'transfer'>('expense')
  const [amount, setAmount] = useState('')
  const [accountId, setAccountId] = useState('')
  const [toAccountId, setToAccountId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [occurredAt, setOccurredAt] = useState(todayIso())
  const [note, setNote] = useState('')
  const [worthIt, setWorthIt] = useState<'' | 'worth' | 'neutral' | 'regret'>('')
  const [adminFee, setAdminFee] = useState('')
  const [fuelTypeId, setFuelTypeId] = useState<BaliFuelPreset['id']>('pertalite')
  const [fuelPrices, setFuelPrices] = useState<Record<string, number>>(() => loadRegionalFuelPrices(fuelRegion))
  const [fuelLiters, setFuelLiters] = useState('')

  useEffect(() => {
    setFuelPrices(loadRegionalFuelPrices(fuelRegion))
  }, [fuelRegion])
  const [usePaylater, setUsePaylater] = useState(false)
  const [lender, setLender] = useState('SPayLater')
  const [customLender, setCustomLender] = useState('')
  const [tenorMonths, setTenorMonths] = useState('1')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [dupMatch, setDupMatch] = useState<DuplicateMatch | null>(null)

  const isEditing = Boolean(editingTx)

  useEffect(() => {
    const dlg = ref.current
    if (!dlg) return
    if (open) {
      if (editingTx) {
        setTxType(editingTx.type === 'income' || editingTx.type === 'transfer' ? editingTx.type : 'expense')
        setAccountId(editingTx.account_id)
        setToAccountId(editingTx.to_account_id || '')
        setCategoryId(editingTx.category_id || '')
        setAmount(toMajorString(Math.abs(editingTx.amount_minor), editingTx.currency))
        setOccurredAt(editingTx.occurred_at)
        setNote(editingTx.note || '')
        setWorthIt(editingTx.worth_it || '')
      } else {
        setTxType(initial?.type || 'expense')
        const defaultAcct = initial?.account_id || activeAccounts[0]?.id || ''
        setAccountId(defaultAcct)
        const acctObj = activeAccounts.find((a) => a.id === defaultAcct)
        const cur = initial?.currency || acctObj?.currency || 'IDR'
        setAmount(initial?.amount_minor ? toMajorString(initial.amount_minor, cur) : '')
        setToAccountId(initial?.to_account_id || activeAccounts.find((a) => a.id !== defaultAcct)?.id || '')
        setCategoryId(initial?.category_id || '')
        setOccurredAt(initial?.occurred_at || todayIso())
        setNote(initial?.note || '')
        setWorthIt('')
        setAdminFee('')
        setFuelPrices(loadRegionalFuelPrices(fuelRegion))
        setFuelLiters('')
        setUsePaylater(false)
        setLender('SPayLater')
        setCustomLender('')
        setTenorMonths('1')
      }
      setError('')
      setDupMatch(null)
      if (!dlg.open) dlg.showModal()
    } else if (dlg.open) {
      dlg.close()
    }
  }, [open, initial, editingTx])

  const selectedAcct = activeAccounts.find((a) => a.id === accountId) || accounts.find((a) => a.id === accountId)
  const currency = selectedAcct?.currency || editingTx?.currency || initial?.currency || 'IDR'
  const filteredCats = categories.filter((c) => !c.is_archived && c.kind === (txType === 'income' ? 'income' : 'expense'))
  const selectedCat = categories.find((c) => c.id === categoryId)
  const liveAmountMinor = toMinor(amount || '0', currency)
  const tenorNum = Math.max(1, Number(tenorMonths) || 1)
  const previewMonthlyInstallment = Math.ceil(liveAmountMinor / tenorNum)
  const basisIncome = debtSummary?.monthly_income_basis_minor || summary?.safe_to_spend.planned_base_minor || 800_000
  const existingPaylaterMo = debtSummary?.paylater_monthly_base_minor || 0
  const previewPaylaterRatio = basisIncome > 0
    ? ((existingPaylaterMo + (usePaylater ? previewMonthlyInstallment : 0)) / basisIncome) * 100
    : 0
  const bucketMeta = getBucketMeta(lang)
  const mappedBucket = selectedCat?.bucket ? (summary?.buckets.find((b) => b.bucket === selectedCat.bucket) || null) : null
  const showCoolingNudge =
    !isEditing &&
    txType === 'expense' &&
    liveAmountMinor > 0 &&
    coolingThresholdMinor > 0 &&
    liveAmountMinor >= coolingThresholdMinor &&
    selectedCat?.bucket !== 'needs' &&
    selectedCat?.bucket !== 'savings'
  const showQrisNudge =
    !isEditing &&
    txType === 'expense' &&
    currency === 'IDR' &&
    selectedCat?.bucket === 'hedon' &&
    liveAmountMinor >= 10_000 &&
    liveAmountMinor <= 35_000

  const handleParkFromSheet = async () => {
    setError('')
    setSaving(true)
    try {
      await api('/api/cooling', {
        method: 'POST',
        body: JSON.stringify({
          name: note.trim() || (selectedCat ? localizeCategoryName(selectedCat.name, lang) : bi('Rencana belanja', 'Planned purchase')),
          amount_minor: liveAmountMinor,
          currency,
          category_id: categoryId || undefined,
          reason: bi('Diparkir langsung dari form catat (batas 48 jam)', 'Parked straight from add form (48h pause)'),
        }),
      })
      onSaved()
      toast.success(bi('Sip! Barang diparkir 48 jam dulu.', 'Nice! Parked for 48 hours.'))
      onClose()
    } catch (err: any) {
      setError(err?.message || bi('Gagal memarkir barang', 'Failed to park item'))
    } finally {
      setSaving(false)
    }
  }

  const performSave = async (amountMinor: number) => {
    setSaving(true)
    try {
      if (editingTx) {
        await api(`/api/transactions/${editingTx.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            amount_minor: amountMinor,
            account_id: accountId,
            category_id: txType !== 'transfer' ? categoryId : undefined,
            occurred_at: occurredAt,
            note,
            worth_it: txType === 'expense' && worthIt ? worthIt : undefined,
            clear_worth_it: txType === 'expense' && !worthIt,
          }),
        })
      } else if (txType === 'expense' && usePaylater) {
        const monthlyInstall = Math.ceil(amountMinor / tenorNum)
        const resolvedLender = lender === '__custom__' ? (customLender.trim() || 'PayLater') : lender
        await api('/api/debts', {
          method: 'POST',
          body: JSON.stringify({
            name: note.trim() || (selectedCat ? localizeCategoryName(selectedCat.name, lang) : resolvedLender),
            lender: resolvedLender,
            kind: 'paylater',
            principal_minor: amountMinor,
            remaining_minor: amountMinor,
            monthly_installment_minor: monthlyInstall,
            interest_rate_pct: 0,
            currency,
            note: selectedCat
              ? `[Kategori: ${localizeCategoryName(selectedCat.name, lang)}] ${bi(`Dicatat lewat form transaksi (${tenorNum}x cicilan)`, `Logged from transaction form (${tenorNum}x installment)`)}`
              : bi(`Dicatat lewat form transaksi (${tenorNum}x cicilan)`, `Logged from transaction form (${tenorNum}x installment)`),
          }),
        })
      } else {
        const feeMinor = txType === 'transfer' ? Math.max(0, toMinor(adminFee || '0', currency)) : 0
        await api('/api/transactions', {
          method: 'POST',
          body: JSON.stringify({
            type: txType,
            account_id: accountId,
            to_account_id: txType === 'transfer' ? toAccountId : undefined,
            category_id: txType !== 'transfer' && categoryId ? categoryId : undefined,
            amount_minor: amountMinor,
            admin_fee_minor: txType === 'transfer' && feeMinor > 0 ? feeMinor : undefined,
            currency,
            occurred_at: occurredAt,
            note,
            source: initial?.source || 'manual',
            receipt_path: initial?.receipt_path || undefined,
            worth_it: txType === 'expense' && worthIt ? worthIt : undefined,
          }),
        })
      }
      onSaved()
      toast.success(
        isEditing
          ? bi('Perubahan transaksi tersimpan.', 'Transaction updated.')
          : txType === 'expense' && usePaylater
          ? bi('Masuk ke Utang & PayLater (saldo dompet tidak terpotong).', 'Saved to Debts & PayLater (wallet balance untouched).')
          : bi('Transaksi berhasil dicatat.', 'Transaction saved.'),
      )
      onClose()
    } catch (err: any) {
      setError(err?.message || bi('Gagal menyimpan transaksi', 'Failed to save transaction'))
    } finally {
      setSaving(false)
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    const isAdj = editingTx?.type === 'adjustment'
    const amountMinor = toMinor(amount, currency)
    if (!isAdj && amountMinor <= 0) {
      setError(bi('Nominal harus lebih dari 0', 'Amount must be greater than 0'))
      return
    }
    if (!usePaylater && !accountId) {
      setError(bi('Pilih dompet terlebih dahulu', 'Please select a wallet'))
      return
    }
    if (!editingTx) {
      if (txType === 'expense' && usePaylater) {
        const resolvedLender = lender === '__custom__' ? (customLender.trim() || 'PayLater') : lender
        const debtHit = checkDebtDuplicate(
          {
            name: note.trim() || (selectedCat ? localizeCategoryName(selectedCat.name, lang) : resolvedLender),
            lender: resolvedLender,
            kind: 'paylater',
            principal_minor: amountMinor,
            monthly_installment_minor: Math.ceil(amountMinor / tenorNum),
            currency,
          },
          debts,
          basisIncome,
          lang,
        )
        if (debtHit) {
          setDupMatch(debtHit)
          return
        }
      } else {
        const txHit = checkTransactionDuplicate(
          {
            type: txType,
            amount_minor: amountMinor,
            currency,
            account_id: accountId,
            category_id: txType !== 'transfer' ? categoryId : null,
            occurred_at: occurredAt,
            note,
          },
          transactions,
          summary,
          categories,
          lang,
        )
        if (txHit) {
          setDupMatch(txHit)
          return
        }
      }
    }
    await performSave(amountMinor)
  }

  return (
    <dialog
      ref={ref}
      className="sheet-dialog"
      aria-labelledby="tx-sheet-title"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      <div aria-hidden="true" className="sm:hidden w-10 h-1 rounded-full bg-[var(--border-strong)] mx-auto mt-2.5 mb-0.5 shrink-0" />
      <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[var(--border-hairline)] shrink-0">
        <h2 id="tx-sheet-title" className="text-lg font-bold">
          {isEditing ? bi('Edit Transaksi', 'Edit Transaction') : bi('Catat Transaksi', 'Add Transaction')}
        </h2>
        <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label={bi('Tutup', 'Close')}>
          <X size={18} />
        </button>
      </div>

      <form onSubmit={handleSubmit} noValidate className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 pb-[max(2rem,calc(env(safe-area-inset-bottom)+1.5rem))] sm:pb-8 flex flex-col gap-5">
        {/* Segmented type selector with sliding pill */}
        {!isEditing && (
          <div className="relative grid grid-cols-3 p-1 rounded-[12px] bg-[var(--bg-subtle)]" role="group" aria-label={bi('Tipe transaksi', 'Transaction type')}>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-8px)/3)] rounded-[9px] bg-[var(--bg-surface)] shadow-sm transition-transform duration-180 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                transform: `translateX(${txType === 'expense' ? 0 : txType === 'income' ? 100 : 200}%)`,
              }}
            />
            {(
              [
                { id: 'expense', label: bi('Keluar', 'Expense') },
                { id: 'income', label: bi('Masuk', 'Income') },
                { id: 'transfer', label: bi('Transfer', 'Transfer') },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={txType === opt.id}
                onClick={() => {
                  setTxType(opt.id)
                  setCategoryId('')
                }}
                className={`relative z-10 min-h-[38px] rounded-[9px] text-sm font-semibold transition-colors cursor-pointer bg-transparent border-0 ${
                  txType === opt.id
                    ? 'text-[var(--ink-primary)]'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        <div>
          <label htmlFor="tx-amount" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">
            {bi('Nominal', 'Amount')} ({currency})
          </label>
          <MoneyInput
            id="tx-amount"
            currency={currency}
            allowNegative={editingTx?.type === 'adjustment'}
            autoFocus
            required
            value={amount}
            onChange={setAmount}
            placeholder={currency === 'IDR' ? '35.000' : '12.50'}
            className="input-field font-mono-num text-lg font-semibold"
          />
          {amount.trim().length > 0 && liveAmountMinor <= 0 && editingTx?.type !== 'adjustment' && (
            <p className="text-[11px] font-medium text-[var(--neg-text)] mt-1.5 leading-snug">
              {bi('Masukkan nominal lebih besar dari 0.', 'Enter an amount greater than 0.')}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="tx-account" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">
              {txType === 'transfer' ? bi('Dari Dompet', 'From Wallet') : bi('Dompet', 'Wallet')}
            </label>
            <CustomSelect
              id="tx-account"
              value={accountId}
              onChange={setAccountId}
              ariaLabel={txType === 'transfer' ? bi('Dari Dompet', 'From Wallet') : bi('Dompet', 'Wallet')}
              options={activeAccounts.map((a) => ({
                value: a.id,
                label: localizeAccountName(a.name, lang),
                meta: a.currency,
              }))}
            />
          </div>

          {txType === 'transfer' && !isEditing ? (
            <div>
              <label htmlFor="tx-to-account" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">
                {bi('Ke Dompet', 'To Wallet')}
              </label>
              <CustomSelect
                id="tx-to-account"
                value={toAccountId}
                onChange={setToAccountId}
                ariaLabel={bi('Ke Dompet', 'To Wallet')}
                options={activeAccounts
                  .filter((a) => a.id !== accountId)
                  .map((a) => ({
                    value: a.id,
                    label: localizeAccountName(a.name, lang),
                    meta: a.currency,
                  }))}
              />
            </div>
          ) : txType !== 'transfer' ? (
            <div>
              <label htmlFor="tx-category" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">
                {bi('Kategori', 'Category')}
              </label>
              <CustomSelect
                id="tx-category"
                value={categoryId}
                onChange={setCategoryId}
                ariaLabel={bi('Kategori', 'Category')}
                options={[
                  { value: '', label: bi('Tanpa kategori', 'Uncategorized') },
                  ...filteredCats.map((c) => ({
                    value: c.id,
                    label: localizeCategoryName(c.name, lang),
                    dotColor: c.color,
                  })),
                ]}
              />
            </div>
          ) : null}
        </div>

        <div>
          <label htmlFor="tx-date" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">
            {bi('Tanggal', 'Date')}
          </label>
          <DatePicker
            id="tx-date"
            value={occurredAt}
            onChange={setOccurredAt}
            ariaLabel={bi('Tanggal transaksi', 'Transaction date')}
          />
        </div>

        {txType === 'transfer' && !isEditing && (() => {
          const feeMinor = Math.max(0, toMinor(adminFee || '0', currency))
          const presets = currency === 'IDR'
            ? [
                { label: 'Rp0', val: '' },
                { label: 'Rp1.000', val: '1000' },
                { label: 'Rp2.500', val: '2500' },
                { label: 'Rp6.500', val: '6500' },
              ]
            : [
                { label: '0', val: '' },
                { label: '1', val: '1' },
                { label: '2.50', val: '2.50' },
              ]
          return (
            <div className="rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-3.5 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="tx-admin-fee" className="text-xs font-semibold text-[var(--ink-secondary)]">
                  {bi('Biaya Admin Transfer (opsional)', 'Transfer Admin Fee (optional)')}
                </label>
                <span className="text-[11px] text-[var(--ink-muted)]">
                  {bi('Masuk Biaya Admin', 'Logged as fee')}
                </span>
              </div>
              <MoneyInput
                id="tx-admin-fee"
                currency={currency}
                value={adminFee}
                onChange={setAdminFee}
                placeholder={currency === 'IDR' ? '2.500' : '1.00'}
                className="input-field font-mono-num text-sm font-semibold"
              />
              <div className="flex flex-wrap gap-1.5">
                {presets.map((p) => {
                  const active = p.val === '' ? !adminFee || adminFee === '0' : adminFee === p.val
                  return (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setAdminFee(p.val)}
                      className={`text-[11.5px] font-semibold font-mono-num px-2.5 py-1 rounded-full border cursor-pointer transition-colors ${
                        active
                          ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] border-[var(--accent-primary)]'
                          : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]'
                      }`}
                    >
                      {p.label}
                    </button>
                  )
                })}
              </div>
              {feeMinor > 0 && liveAmountMinor > 0 && (
                <div className="text-[11.5px] font-mono-num text-[var(--ink-secondary)] pt-0.5">
                  {bi(
                    `Total keluar dari dompet asal: ${formatMoney(liveAmountMinor + feeMinor, currency, lang)} (tujuan terima ${formatMoney(liveAmountMinor, currency, lang)})`,
                    `Total debited: ${formatMoney(liveAmountMinor + feeMinor, currency, lang)} (destination gets ${formatMoney(liveAmountMinor, currency, lang)})`,
                  )}
                </div>
              )}
            </div>
          )
        })()}

        {!isEditing && txType === 'expense' && currency === 'IDR' && isFuelLike(selectedCat?.name, note) && (() => {
          const preset = BALI_FUEL_PRESETS.find((p) => p.id === fuelTypeId) || BALI_FUEL_PRESETS[0]
          const price = fuelPrices[preset.id] || preset.defaultPriceIdr
          const applyLiters = (literStr: string, fid: BaliFuelPreset['id'] = fuelTypeId, map = fuelPrices) => {
            setFuelLiters(literStr)
            const pr = BALI_FUEL_PRESETS.find((p) => p.id === fid) || BALI_FUEL_PRESETS[0]
            const unit = map[pr.id] || pr.defaultPriceIdr
            const l = Number(literStr.replace(',', '.'))
            if (Number.isFinite(l) && l > 0) {
              setAmount(String(Math.round(l * unit)))
              setNote(formatFuelNote(pr.shortLabel, l, unit, activeFuelRegion.shortLabel))
            }
          }
          return (
            <div className="rounded-[12px] bg-[var(--accent-primary-soft)]/50 border border-[var(--accent-primary-border)] p-3.5 flex flex-col gap-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--accent-primary)]">
                <Fuel size={14} aria-hidden="true" />
                <span>{bi(`Kalkulator BBM · ${activeFuelRegion.shortLabel} (Per Liter)`, `Fuel Calculator · ${activeFuelRegion.shortLabel} (Per Liter)`)}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <CustomSelect
                  value={fuelTypeId}
                  onChange={(v) => {
                    const fid = v as BaliFuelPreset['id']
                    setFuelTypeId(fid)
                    if (fuelLiters) applyLiters(fuelLiters, fid)
                  }}
                  ariaLabel={bi('Jenis BBM Bali', 'Bali fuel type')}
                  compact
                  options={BALI_FUEL_PRESETS.map((p) => ({
                    value: p.id,
                    label: p.shortLabel,
                    meta: `Rp${(fuelPrices[p.id] || p.defaultPriceIdr).toLocaleString('id-ID')}/L`,
                  }))}
                />
                <input
                  type="number"
                  min={1000}
                  max={100000}
                  step={50}
                  aria-label={bi('Harga per liter', 'Price per liter')}
                  value={price}
                  onChange={(e) => {
                    const np = Number(e.target.value) || 10000
                    const map = { ...fuelPrices, [fuelTypeId]: np }
                    setFuelPrices(map)
                    saveRegionalFuelPrice(fuelRegion, fuelTypeId, np)
                    if (fuelLiters) applyLiters(fuelLiters, fuelTypeId, map)
                  }}
                  className="input-field min-h-[36px] py-1 text-xs font-mono-num"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  step="0.01"
                  min="0.1"
                  max="200"
                  placeholder={bi('Jumlah liter', 'Liters')}
                  aria-label={bi('Jumlah liter', 'Liters')}
                  value={fuelLiters}
                  onChange={(e) => applyLiters(e.target.value)}
                  className="input-field min-h-[36px] py-1 text-xs font-mono-num flex-1"
                />
                {[1.5, 2, 2.5, 3].map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => applyLiters(l.toFixed(2))}
                    className="btn btn-secondary min-h-[32px] px-2 text-[11px] font-mono-num"
                  >
                    {l}L
                  </button>
                ))}
              </div>
            </div>
          )
        })()}

        <div>
          <label htmlFor="tx-note" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">
            {bi('Catatan (opsional)', 'Note (optional)')}
          </label>
          <input
            id="tx-note"
            type="text"
            className="input-field"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={bi('Mis. Makan siang warteg / beli buku jaringan', 'e.g. Lunch / networking book')}
          />
        </div>

        {/* PayLater / Utang Mode (new expenses only) */}
        {!isEditing && txType === 'expense' && (
          <div className="rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-3.5 flex flex-col gap-3">
            <ToggleSwitch
              id="tx-use-paylater"
              size="sm"
              checked={usePaylater}
              onChange={setUsePaylater}
              label={bi('Bayar pakai PayLater / Utang', 'Pay with PayLater / Debt')}
              description={bi('Otomatis masuk ke menu Utang & cek batas aman 10%/bulan.', 'Logs into Debts & checks the 10%/month safety limit.')}
            />
            <div className="kasku-expand" data-open={usePaylater} aria-hidden={!usePaylater}>
              <div className="kasku-expand-inner">
                <div className="flex flex-col gap-3 pt-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="tx-lender" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                        {bi('Utang ke mana', 'Lender / Platform')}
                      </label>
                      <CustomSelect
                        id="tx-lender"
                        compact
                        value={lender}
                        onChange={setLender}
                        ariaLabel={bi('Pilih sumber PayLater / utang', 'Choose PayLater / lender')}
                        options={[
                          { value: 'SPayLater', label: 'SPayLater' },
                          { value: 'GoPay Later', label: 'GoPay Later' },
                          { value: 'Kredivo', label: 'Kredivo' },
                          { value: 'Akulaku', label: 'Akulaku' },
                          { value: 'TikTok PayLater', label: 'TikTok PayLater' },
                          { value: 'Atome', label: 'Atome' },
                          { value: 'Kartu Kredit', label: 'Kartu Kredit' },
                          { value: 'Teman / Keluarga', label: 'Teman / Keluarga' },
                          { value: '__custom__', label: bi('Lainnya...', 'Other...') },
                        ]}
                      />
                    </div>
                    <div>
                      <label htmlFor="tx-tenor" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                        {bi('Tenor (bulan)', 'Term (months)')}
                      </label>
                      <CustomSelect
                        id="tx-tenor"
                        compact
                        value={tenorMonths}
                        onChange={setTenorMonths}
                        ariaLabel={bi('Tenor cicilan', 'Installment term')}
                        options={[
                          { value: '1', label: bi('1 bulan (sekali bayar)', '1 month (single pay)') },
                          { value: '3', label: bi('3 bulan', '3 months') },
                          { value: '6', label: bi('6 bulan', '6 months') },
                          { value: '12', label: bi('12 bulan', '12 months') },
                        ]}
                      />
                    </div>
                  </div>
                  <div className="kasku-expand" data-open={lender === '__custom__'} aria-hidden={lender !== '__custom__'}>
                    <div className="kasku-expand-inner">
                      <input
                        type="text"
                        value={customLender}
                        onChange={(e) => setCustomLender(e.target.value)}
                        placeholder={bi('Ketik nama platform / teman...', 'Enter lender name...')}
                        aria-label={bi('Nama pemberi pinjaman lainnya', 'Custom lender name')}
                        className="input-field min-h-[36px] text-xs mt-1"
                      />
                    </div>
                  </div>
                  {liveAmountMinor > 0 && (
                    <div
                      className={`rounded-[10px] px-3 py-2 text-xs leading-relaxed border ${
                        previewPaylaterRatio > 20
                          ? 'bg-[var(--neg-bg)] border-[var(--neg-border)] text-[var(--neg-text)]'
                          : previewPaylaterRatio > 10
                          ? 'bg-[var(--warn-bg)] border-[var(--warn-border)] text-[var(--warn-text)]'
                          : 'bg-[var(--pos-bg)] border-[var(--pos-border)] text-[var(--pos-text)]'
                      }`}
                    >
                      <strong>{bi(`Cicilan est. ${formatCompact(previewMonthlyInstallment, currency, lang)}/bln`, `Est. ${formatCompact(previewMonthlyInstallment, currency, lang)}/mo`)}</strong>{' '}
                      ({bi(`total rasio PayLater jadi ${previewPaylaterRatio.toFixed(1)}% dari pemasukan`, `total PayLater ratio becomes ${previewPaylaterRatio.toFixed(1)}% of income`)}).{' '}
                      {previewPaylaterRatio > 10
                        ? bi('Melewati batas aman 10%!', 'Above the 10% safe cap!')
                        : bi('Masih di bawah batas aman 10%.', 'Still within the 10% safe cap.')}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Live Just-In-Time Nudges (Learn by Using) */}
        {!isEditing && !usePaylater && txType === 'expense' && mappedBucket && liveAmountMinor > 0 && mappedBucket.limit_minor > 0 && (
          <div className="rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
            <span className="text-[var(--ink-secondary)]">
              {bi(`Sisa pos ${bucketMeta[mappedBucket.bucket as BucketKey]?.short || mappedBucket.label} setelah ini:`, `${bucketMeta[mappedBucket.bucket as BucketKey]?.short || mappedBucket.label} left after this:`)}
            </span>
            <strong
              className={`font-mono-num money-val ${
                mappedBucket.remaining_minor - liveAmountMinor < 0 ? 'text-[var(--neg-text)]' : 'text-[var(--ink-primary)]'
              }`}
            >
              {formatCompact(mappedBucket.remaining_minor - liveAmountMinor, summary?.base_currency || currency, lang)}
            </strong>
          </div>
        )}

        {showQrisNudge && (
          <div className="rounded-[12px] bg-[var(--accent-primary-soft)] border border-[var(--accent-primary-border)] px-3.5 py-2.5 text-xs text-[var(--ink-secondary)] leading-relaxed">
            {bi(
              `Info cepat: jajan ${formatMoney(liveAmountMinor, 'IDR', lang)} kalau 4x seminggu jadi ${formatMoney(liveAmountMinor * 16, 'IDR', lang)}/bulan.`,
              `Heads up: ${formatMoney(liveAmountMinor, 'IDR', lang)} four times a week hits ${formatMoney(liveAmountMinor * 16, 'IDR', lang)}/month.`,
            )}
          </div>
        )}

        {showCoolingNudge && (
          <div className="rounded-[12px] bg-[var(--warn-bg)] border border-[var(--warn-border)] p-3.5 flex flex-col gap-2.5 text-xs">
            <div className="flex items-start gap-2 text-[var(--warn-text)] font-medium leading-relaxed">
              <AlertTriangle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {bi(
                  `Nominal di atas batas tunggu (${formatCompact(coolingThresholdMinor, currency, lang)}). Yakin langsung bayar, atau mau parkir 48 jam dulu?`,
                  `Above your pause threshold (${formatCompact(coolingThresholdMinor, currency, lang)}). Park for 48 hours first?`,
                )}
              </span>
            </div>
            <div>
              <button
                type="button"
                disabled={saving}
                onClick={handleParkFromSheet}
                className="btn btn-secondary rounded-full min-h-[34px] text-xs px-3.5"
              >
                <Clock size={13} aria-hidden="true" />
                <span>{bi('Parkir 48 Jam Dulu', 'Park for 48h First')}</span>
              </button>
            </div>
          </div>
        )}

        {txType === 'expense' && (
          <div>
            <span className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">
              {bi('Worth it? (opsional, untuk refleksi akhir bulan)', 'Worth it? (optional, for monthly reflection)')}
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'worth', label: bi('Worth it', 'Worth it') },
                  { id: 'neutral', label: bi('Biasa', 'Neutral') },
                  { id: 'regret', label: bi('Nyesel', 'Regret') },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setWorthIt((prev) => (prev === opt.id ? '' : opt.id))}
                  className={`min-h-[38px] rounded-[10px] border text-xs font-semibold cursor-pointer transition-colors ${
                    worthIt === opt.id
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] border-[var(--accent-primary)]'
                      : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {(initial?.receipt_path || editingTx?.receipt_path) && (
          <div className="text-xs text-[var(--ink-secondary)] bg-[var(--bg-subtle)] px-3.5 py-2.5 rounded-[10px]">
            {bi('Struk terlampir:', 'Attached receipt:')}{' '}
            <span className="font-mono-num">{initial?.receipt_path || editingTx?.receipt_path}</span>
          </div>
        )}

        {error && (
          <div role="alert" className="text-sm font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] px-3.5 py-2.5 rounded-[10px]">
            {error}
          </div>
        )}

        {saving && (
          <div className="kasku-shimmer-bar" aria-hidden="true" />
        )}

        <div className="pt-2 flex gap-2.5">
          <button type="button" className="btn btn-secondary flex-1" onClick={onClose}>
            {bi('Batal', 'Cancel')}
          </button>
          <button type="submit" className="btn btn-primary flex-1 gap-2" disabled={saving}>
            {saving ? (
              <>
                <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                <span>{bi('Menyimpan...', 'Saving...')}</span>
              </>
            ) : isEditing ? (
              bi('Simpan Perubahan', 'Save Changes')
            ) : (
              bi('Simpan', 'Save')
            )}
          </button>
        </div>
      </form>

      <DuplicateGuardDialog
        match={dupMatch}
        busy={saving}
        onCancel={() => setDupMatch(null)}
        onParkCooling={
          !isEditing && txType === 'expense' && !usePaylater && liveAmountMinor > 0
            ? () => {
                setDupMatch(null)
                handleParkFromSheet()
              }
            : undefined
        }
        onViewExisting={
          dupMatch
            ? () => {
                const target = dupMatch.targetRoute
                const hint = dupMatch.searchHint
                setDupMatch(null)
                onClose()
                onInspectDuplicate?.(target, hint)
              }
            : undefined
        }
        onProceed={() => {
          setDupMatch(null)
          performSave(toMinor(amount, currency))
        }}
      />
    </dialog>
  )
}
