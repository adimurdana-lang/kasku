import { useRef, useState, type FormEvent } from 'react'
import {
  Users,
  Plus,
  Trash2,
  X,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Wallet,
} from 'lucide-react'
import type { Account, ReceivableItem, ReceivableSummary } from '../types'
import { api } from '../lib/api'
import {
  formatCompact,
  formatDateFull,
  formatMoney,
  localizeAccountName,
  todayIso,
  toMajorString,
  toMinor,
} from '../lib/format'
import { usePreferences } from '../lib/preferences'
import { useToast } from '../lib/toast'
import { ConfirmDialog } from './ConfirmDialog'
import { DuplicateGuardDialog } from './DuplicateGuardDialog'
import { checkReceivableDuplicate, type DuplicateMatch } from '../lib/duplicateCheck'
import { CustomSelect } from './ui/CustomSelect'
import { DatePicker } from './ui/DatePicker'
import { ToggleSwitch } from './ui/ToggleSwitch'
import { MoneyInput } from './ui/MoneyInput'

interface Props {
  receivables: ReceivableItem[]
  summary: ReceivableSummary | null
  accounts: Account[]
  baseCurrency: string
  onRefresh: () => void
}

interface SplitRow {
  key: string
  name: string
  amount: string
}

export function ReceivablesPanel({
  receivables,
  summary,
  accounts,
  baseCurrency,
  onRefresh,
}: Props) {
  const { lang, bi } = usePreferences()
  const toast = useToast()
  const activeAccounts = accounts.filter((a) => !a.is_archived)
  const today = todayIso()

  const [mode, setMode] = useState<'single' | 'split'>('split')
  const [title, setTitle] = useState('')
  const [personName, setPersonName] = useState('')
  const [singleAmount, setSingleAmount] = useState('')
  const [totalBill, setTotalBill] = useState('')
  const [includeMe, setIncludeMe] = useState(true)
  const [rows, setRows] = useState<SplitRow[]>([
    { key: 'p1', name: '', amount: '' },
    { key: 'p2', name: '', amount: '' },
  ])
  const [dueDate, setDueDate] = useState('')
  const [note, setNote] = useState('')
  const [deductFromAccount, setDeductFromAccount] = useState(false)
  const [deductAccountId, setDeductAccountId] = useState(activeAccounts[0]?.id || '')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  // Settle modal
  const settleDlgRef = useRef<HTMLDialogElement>(null)
  const [settling, setSettling] = useState<ReceivableItem | null>(null)
  const [settleAmt, setSettleAmt] = useState('')
  const [settleAcctId, setSettleAcctId] = useState(activeAccounts[0]?.id || '')
  const [settleDate, setSettleDate] = useState(todayIso())
  const [recordIncome, setRecordIncome] = useState(true)
  const [settleNote, setSettleNote] = useState('')
  const [settleBusy, setSettleBusy] = useState(false)
  const [settleErr, setSettleErr] = useState('')

  // Delete confirm
  const [confirmItem, setConfirmItem] = useState<ReceivableItem | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [dupMatch, setDupMatch] = useState<DuplicateMatch | null>(null)

  const autoDivide = (billStr: string, curRows: SplitRow[], withMe: boolean) => {
    const billMinor = toMinor(billStr, baseCurrency)
    if (billMinor <= 0 || curRows.length === 0) return curRows
    const divisor = curRows.length + (withMe ? 1 : 0)
    const share = Math.round(billMinor / divisor)
    return curRows.map((r) => ({ ...r, amount: toMajorString(share, baseCurrency) }))
  }

  const handleSplitEvenly = () => {
    if (toMinor(totalBill, baseCurrency) <= 0) {
      setErr(bi('Isi dulu total tagihan sebelum bagi rata.', 'Enter the total bill first to split evenly.'))
      return
    }
    setErr('')
    setRows((prev) => autoDivide(totalBill, prev, includeMe))
  }

  const addParticipant = () => {
    if (rows.length >= 20) return
    const next = [...rows, { key: `p-${Date.now()}-${rows.length}`, name: '', amount: '' }]
    setRows(toMinor(totalBill, baseCurrency) > 0 ? autoDivide(totalBill, next, includeMe) : next)
  }

  const removeParticipant = (key: string) => {
    if (rows.length <= 1) return
    const next = rows.filter((r) => r.key !== key)
    setRows(toMinor(totalBill, baseCurrency) > 0 ? autoDivide(totalBill, next, includeMe) : next)
  }

  const performCreate = async () => {
    if (mode === 'single') {
      const amtMinor = toMinor(singleAmount, baseCurrency)
      setSaving(true)
      try {
        await api('/api/receivables', {
          method: 'POST',
          body: JSON.stringify({
            title: title.trim(),
            person_name: personName.trim(),
            amount_minor: amtMinor,
            total_bill_minor: amtMinor,
            currency: baseCurrency,
            due_date: dueDate || undefined,
            note: note.trim(),
            deduct_from_account: deductFromAccount,
            account_id: deductFromAccount ? (deductAccountId || activeAccounts[0]?.id) : undefined,
            occurred_at: todayIso(),
          }),
        })
        setTitle('')
        setPersonName('')
        setSingleAmount('')
        setDueDate('')
        setNote('')
        toast.success(bi('Piutang tercatat!', 'Receivable saved!'))
        onRefresh()
      } catch (e2: any) {
        setErr(e2?.message || bi('Gagal menyimpan piutang.', 'Failed to save receivable.'))
      } finally {
        setSaving(false)
      }
      return
    }

    const participants = rows
      .map((r) => ({ person_name: r.name.trim(), amount_minor: toMinor(r.amount, baseCurrency) }))
      .filter((p) => p.person_name.length > 0 || p.amount_minor > 0)
    const billMinor = toMinor(totalBill, baseCurrency)
    setSaving(true)
    try {
      const res = await api<{ count: number }>('/api/receivables', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          total_bill_minor: billMinor > 0 ? billMinor : undefined,
          participants,
          currency: baseCurrency,
          due_date: dueDate || undefined,
          note: note.trim(),
          deduct_from_account: deductFromAccount,
          account_id: deductFromAccount ? (deductAccountId || activeAccounts[0]?.id) : undefined,
          occurred_at: todayIso(),
        }),
      })
      setTitle('')
      setTotalBill('')
      setRows([
        { key: 'p1', name: '', amount: '' },
        { key: 'p2', name: '', amount: '' },
      ])
      setDueDate('')
      setNote('')
      toast.success(
        bi(`Split bill disimpan untuk ${res.count} teman!`, `Split bill saved for ${res.count} friends!`),
      )
      onRefresh()
    } catch (e2: any) {
      setErr(e2?.message || bi('Gagal menyimpan split bill.', 'Failed to save split bill.'))
    } finally {
      setSaving(false)
    }
  }

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    if (!title.trim()) {
      setErr(bi('Judul tagihan wajib diisi (mis. Makan Bareng Ramen).', 'Bill title is required (e.g. Ramen Dinner).'))
      return
    }

    if (mode === 'single') {
      const amtMinor = toMinor(singleAmount, baseCurrency)
      if (!personName.trim()) {
        setErr(bi('Nama teman yang meminjam wajib diisi.', 'Friend name is required.'))
        return
      }
      if (amtMinor <= 0) {
        setErr(bi('Nominal piutang harus lebih dari 0.', 'Amount must be greater than 0.'))
        return
      }
      const hit = checkReceivableDuplicate(
        [{ title: title.trim(), person_name: personName.trim(), amount_minor: amtMinor, currency: baseCurrency }],
        receivables,
        lang,
      )
      if (hit) {
        setDupMatch(hit)
        return
      }
      await performCreate()
      return
    }

    const participants = rows
      .map((r) => ({ person_name: r.name.trim(), amount_minor: toMinor(r.amount, baseCurrency) }))
      .filter((p) => p.person_name.length > 0 || p.amount_minor > 0)
    if (participants.length === 0) {
      setErr(bi('Tambahkan minimal 1 teman dengan nama dan nominal.', 'Add at least 1 friend with name and amount.'))
      return
    }
    for (const p of participants) {
      if (!p.person_name) {
        setErr(bi('Semua baris split bill harus punya nama teman.', 'Every split row needs a friend name.'))
        return
      }
      if (p.amount_minor <= 0) {
        setErr(bi(`Bagian untuk ${p.person_name} harus lebih dari 0.`, `Share for ${p.person_name} must be greater than 0.`))
        return
      }
    }
    const hit = checkReceivableDuplicate(
      participants.map((p) => ({
        title: title.trim(),
        person_name: p.person_name,
        amount_minor: p.amount_minor,
        currency: baseCurrency,
      })),
      receivables,
      lang,
    )
    if (hit) {
      setDupMatch(hit)
      return
    }
    await performCreate()
  }

  const openSettle = (item: ReceivableItem) => {
    setSettling(item)
    setSettleAmt(toMajorString(item.remaining_minor, item.currency))
    setSettleAcctId(activeAccounts[0]?.id || '')
    setSettleDate(todayIso())
    setRecordIncome(true)
    setSettleNote(`Pelunasan ${item.title} dari ${item.person_name}`)
    setSettleErr('')
    settleDlgRef.current?.showModal()
  }

  const handleSettleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!settling) return
    setSettleErr('')
    const amt = toMinor(settleAmt, settling.currency)
    if (amt <= 0) {
      setSettleErr(bi('Nominal harus lebih dari 0.', 'Amount must be greater than 0.'))
      return
    }
    if (recordIncome && !settleAcctId) {
      setSettleErr(bi('Pilih dompet tujuan pemasukan.', 'Choose a destination wallet.'))
      return
    }
    setSettleBusy(true)
    try {
      const res = await api<{ status: string }>(`/api/receivables/${settling.id}/settle`, {
        method: 'POST',
        body: JSON.stringify({
          amount_minor: amt,
          account_id: recordIncome ? settleAcctId : undefined,
          occurred_at: settleDate,
          note: settleNote.trim(),
          record_income: recordIncome,
        }),
      })
      settleDlgRef.current?.close()
      toast.success(
        res.status === 'settled'
          ? bi('Lunas diterima! Saldo dompet ikut diperbarui.', 'Settled! Wallet balance updated.')
          : bi('Pembayaran sebagian tercatat.', 'Partial payment recorded.'),
      )
      onRefresh()
    } catch (e2: any) {
      setSettleErr(e2?.message || bi('Gagal mencatat pelunasan.', 'Failed to settle receivable.'))
    } finally {
      setSettleBusy(false)
    }
  }

  const handleDeleteConfirm = async () => {
    if (!confirmItem) return
    setDeleteBusy(true)
    try {
      await api(`/api/receivables/${confirmItem.id}`, { method: 'DELETE' })
      setConfirmItem(null)
      toast.success(bi('Catatan piutang dihapus.', 'Receivable deleted.'))
      onRefresh()
    } catch (e2: any) {
      toast.error(e2?.message || bi('Gagal menghapus piutang.', 'Failed to delete receivable.'))
    } finally {
      setDeleteBusy(false)
    }
  }

  const totalOut = summary?.total_outstanding_base_minor || 0
  const openTotal = (summary?.open_count || 0) + (summary?.partial_count || 0)
  const overdueTotal = summary?.overdue_count || 0
  const settledTotal = summary?.settled_count || 0

  return (
    <div className="flex flex-col gap-5">
      {/* KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="surface-card p-5">
          <div className="text-xs text-[var(--ink-muted)]">{bi('Total Uang Di Luar', 'Total Outstanding')}</div>
          <div className="text-[22px] font-semibold font-mono-num text-[var(--accent-primary)] mt-1 money-val">
            {formatMoney(totalOut, baseCurrency, lang)}
          </div>
          <div className="text-[11.5px] text-[var(--ink-muted)] mt-1">
            {openTotal} {bi('orang belum lunas', 'pending friend(s)')}
          </div>
        </div>
        <div className="surface-card p-5">
          <div className="text-xs text-[var(--ink-muted)]">{bi('Lewat Jatuh Tempo', 'Overdue')}</div>
          <div className={`text-[22px] font-semibold font-mono-num mt-1 ${overdueTotal > 0 ? 'text-[var(--neg-text)]' : 'text-[var(--pos-text)]'}`}>
            {overdueTotal}
          </div>
          <div className="text-[11.5px] text-[var(--ink-muted)] mt-1">
            {overdueTotal > 0 ? bi('Waktunya follow-up santai.', 'Time for a friendly nudge.') : bi('Aman, tidak ada yang telat.', 'All clear, none overdue.')}
          </div>
        </div>
        <div className="surface-card p-5">
          <div className="text-xs text-[var(--ink-muted)]">{bi('Sudah Lunas', 'Settled')}</div>
          <div className="text-[22px] font-semibold font-mono-num text-[var(--pos-text)] mt-1">
            {settledTotal}
          </div>
          <div className="text-[11.5px] text-[var(--ink-muted)] mt-1">
            {bi('Sudah masuk riwayat dompet.', 'Logged cleanly.')}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Receivables List */}
        <section className="lg:col-span-7 surface-card p-5 sm:p-6 flex flex-col gap-4">
          <h2 className="text-[15.5px] font-bold text-[var(--ink-primary)] m-0">
            {bi('Daftar Piutang & Split Bill', 'Receivables & Split Bills')} ({receivables.length})
          </h2>

          {receivables.length === 0 ? (
            <div className="rounded-[12px] border border-dashed border-[var(--border-strong)] p-8 text-center text-xs text-[var(--ink-muted)]">
              {bi(
                'Belum ada piutang aktif. Pakai form Split Bill di kanan saat habis talangin makan atau patungan.',
                'No open receivables yet. Use the Split Bill form when you cover friends.',
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {receivables.map((item) => {
                const pct = item.amount_minor > 0 ? Math.min(100, Math.round((item.paid_minor / item.amount_minor) * 100)) : 0
                const isSettled = item.status === 'settled'
                const isOverdue = !isSettled && item.due_date && item.due_date < today
                return (
                  <article
                    key={item.id}
                    className={`rounded-[14px] border p-4 flex flex-col gap-3 transition-colors ${
                      isSettled
                        ? 'bg-[var(--bg-subtle)]/55 border-[var(--border-hairline)] opacity-80'
                        : isOverdue
                        ? 'bg-[var(--neg-bg)]/45 border-[var(--neg-border)]'
                        : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[14.5px] font-semibold text-[var(--ink-primary)]">
                            {item.person_name}
                          </span>
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                            {item.title}
                          </span>
                          {isSettled ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--pos-bg)] text-[var(--pos-text)]">
                              <CheckCircle2 size={11} aria-hidden="true" /> {bi('Lunas', 'Settled')}
                            </span>
                          ) : isOverdue ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--neg-bg)] text-[var(--neg-text)]">
                              <AlertTriangle size={11} aria-hidden="true" /> {bi('Telat', 'Overdue')}
                            </span>
                          ) : item.status === 'partial' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--warn-bg)] text-[var(--warn-text)]">
                              <Clock size={11} aria-hidden="true" /> {bi('Nyicil', 'Partial')}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs text-[var(--ink-muted)] mt-1">
                          {item.due_date ? `${bi('Jatuh tempo', 'Due')} ${formatDateFull(item.due_date, lang)}` : bi('Tanpa tenggat', 'No due date')}
                          {item.note ? ` · ${item.note}` : ''}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-[15px] font-semibold font-mono-num text-[var(--ink-primary)] money-val">
                          {formatMoney(item.remaining_minor, item.currency, lang)}
                        </div>
                        <div className="text-[11px] font-mono-num text-[var(--ink-muted)]">
                          {bi('dari', 'of')} {formatCompact(item.amount_minor, item.currency, lang)}
                        </div>
                      </div>
                    </div>

                    <div className="bar-track">
                      <div
                        className="bar-fill"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: isSettled ? 'var(--pos-bar)' : 'var(--accent-primary)',
                        }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-[var(--ink-muted)] font-mono-num">
                        {pct}% {bi('diterima', 'received')}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {!isSettled && (
                          <button
                            type="button"
                            onClick={() => openSettle(item)}
                            className="btn btn-primary rounded-full min-h-[34px] text-xs px-3.5"
                          >
                            <Wallet size={13} aria-hidden="true" />
                            <span>{bi('Terima Bayar', 'Receive Payment')}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setConfirmItem(item)}
                          aria-label={bi('Hapus catatan piutang', 'Delete receivable')}
                          className="btn btn-ghost btn-icon min-h-[34px] w-[34px] text-[var(--ink-muted)] hover:text-[var(--neg-text)]"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>

        {/* Right: Single / Batch Split Bill Form */}
        <section className="lg:col-span-5 surface-card p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users size={17} className="text-[var(--accent-primary)]" aria-hidden="true" />
              <h2 className="text-[15.5px] font-bold text-[var(--ink-primary)] m-0">
                {bi('Catat Split Bill', 'New Split Bill')}
              </h2>
            </div>
            <div className="seg-group relative rounded-full grid grid-cols-2 p-[3px]" role="group" aria-label={bi('Mode piutang', 'Receivable mode')}>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-[3px] left-[3px] w-[calc((100%-6px)/2)] rounded-full bg-[var(--seg-active-bg)] shadow-[0_2px_6px_rgba(17,18,22,0.16)] transition-transform duration-180 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{ transform: `translateX(${mode === 'single' ? 0 : 100}%)` }}
              />
              <button
                type="button"
                onClick={() => {
                  setMode('single')
                  setDeductFromAccount(true)
                  if (!deductAccountId && activeAccounts[0]?.id) setDeductAccountId(activeAccounts[0].id)
                }}
                aria-pressed={mode === 'single'}
                className={`seg-btn relative z-10 rounded-full !bg-transparent !shadow-none px-2.5 text-[11px] whitespace-nowrap ${
                  mode === 'single' ? '!text-[var(--seg-active-text)]' : ''
                }`}
              >
                {bi('1 Orang', '1 Person')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('split')
                  setDeductFromAccount(false)
                }}
                aria-pressed={mode === 'split'}
                className={`seg-btn relative z-10 rounded-full !bg-transparent !shadow-none px-2.5 text-[11px] whitespace-nowrap ${
                  mode === 'split' ? '!text-[var(--seg-active-text)]' : ''
                }`}
              >
                Split Bill
              </button>
            </div>
          </div>

          <form onSubmit={handleCreate} noValidate className="flex flex-col gap-3.5">
            <div>
              <label htmlFor="recv-title" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                {bi('Judul keperluan / patungan', 'Bill / Purpose title')}
              </label>
              <input
                id="recv-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={bi('Mis. Makan Bareng Ramen / Patungan Wi-Fi', 'e.g. Ramen Dinner / Wi-Fi Split')}
                className="input-field"
              />
            </div>

            {mode === 'single' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="recv-person" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                    {bi('Nama teman', 'Friend name')}
                  </label>
                  <input
                    id="recv-person"
                    type="text"
                    value={personName}
                    onChange={(e) => setPersonName(e.target.value)}
                    placeholder={bi('Mis. Budi', 'e.g. Alex')}
                    className="input-field"
                  />
                </div>
                <div>
                  <label htmlFor="recv-amount" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                    {bi('Nominal', 'Amount')} ({baseCurrency})
                  </label>
                  <MoneyInput
                    id="recv-amount"
                    currency={baseCurrency}
                    value={singleAmount}
                    onChange={setSingleAmount}
                    placeholder="60.000"
                  />
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <label htmlFor="recv-total" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                      {bi('Total nota', 'Total bill')} ({baseCurrency})
                    </label>
                    <MoneyInput
                      id="recv-total"
                      currency={baseCurrency}
                      value={totalBill}
                      onChange={setTotalBill}
                      placeholder="180.000"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleSplitEvenly}
                    className="btn btn-secondary min-h-[42px] text-xs px-3 shrink-0"
                  >
                    {bi('Bagi Rata', 'Split Even')}
                  </button>
                </div>

                <ToggleSwitch
                  id="recv-include-me"
                  size="sm"
                  checked={includeMe}
                  onChange={(v) => {
                    setIncludeMe(v)
                    if (toMinor(totalBill, baseCurrency) > 0) {
                      setRows((prev) => autoDivide(totalBill, prev, v))
                    }
                  }}
                  label={bi('Ikut hitung bagian saya sendiri', 'Include my own share in split')}
                />

                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-[var(--ink-secondary)]">
                    <span>{bi('Daftar teman', 'Friends')} ({rows.length})</span>
                    <button
                      type="button"
                      onClick={addParticipant}
                      className="text-xs font-semibold text-[var(--accent-primary)] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                    >
                      + {bi('Tambah orang', 'Add person')}
                    </button>
                  </div>
                  {rows.map((r, idx) => (
                    <div key={r.key} className="grid grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        aria-label={bi(`Nama teman ${idx + 1}`, `Friend ${idx + 1} name`)}
                        value={r.name}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((x) => (x.key === r.key ? { ...x, name: e.target.value } : x)),
                          )
                        }
                        placeholder={bi(`Teman ${idx + 1}`, `Friend ${idx + 1}`)}
                        className="input-field col-span-6 min-h-[38px] text-xs"
                      />
                      <MoneyInput
                        currency={baseCurrency}
                        ariaLabel={bi(`Nominal teman ${idx + 1}`, `Friend ${idx + 1} amount`)}
                        value={r.amount}
                        onChange={(v) =>
                          setRows((prev) =>
                            prev.map((x) => (x.key === r.key ? { ...x, amount: v } : x)),
                          )
                        }
                        placeholder="0"
                        className="input-field col-span-5 min-h-[38px] text-xs font-mono-num"
                      />
                      <button
                        type="button"
                        disabled={rows.length <= 1}
                        onClick={() => removeParticipant(r.key)}
                        aria-label={bi('Hapus baris', 'Remove row')}
                        className="col-span-1 w-8 h-8 rounded-[8px] flex items-center justify-center bg-transparent border-0 text-[var(--ink-muted)] hover:text-[var(--neg-text)] disabled:opacity-30 cursor-pointer"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="recv-due" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                  {bi('Tenggat bayar (opsional)', 'Due date (optional)')}
                </label>
                <DatePicker id="recv-due" value={dueDate} onChange={setDueDate} allowClear />
              </div>
              <div>
                <label htmlFor="recv-note" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                  {bi('Catatan', 'Note')}
                </label>
                <input
                  id="recv-note"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={bi('Mis. Talangin QRIS', 'e.g. Paid via QR')}
                  className="input-field"
                />
              </div>
            </div>

            {activeAccounts.length > 0 && (
              <div className="rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-3.5 flex flex-col gap-3">
                <ToggleSwitch
                  id="recv-deduct"
                  size="sm"
                  checked={deductFromAccount}
                  onChange={(v) => {
                    setDeductFromAccount(v)
                    if (v && !deductAccountId && activeAccounts[0]?.id) {
                      setDeductAccountId(activeAccounts[0].id)
                    }
                  }}
                  label={bi('Potong saldo dompet saat pinjaman dicatat', 'Deduct from wallet balance when saved')}
                  description={bi(
                    'Saldo real berkurang sekarang tanpa menaikkan pengeluaran pos anggaran. Nanti saat dibayar, saldo otomatis balik.',
                    'Reduces wallet balance now without inflating spending buckets. Restored when settled.',
                  )}
                />
                {deductFromAccount && (
                  <div>
                    <label htmlFor="recv-wallet" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                      {bi('Ambil dari dompet', 'Source wallet')}
                    </label>
                    <CustomSelect
                      id="recv-wallet"
                      value={deductAccountId || activeAccounts[0]?.id || ''}
                      onChange={setDeductAccountId}
                      ariaLabel={bi('Pilih dompet sumber pinjaman', 'Choose source wallet')}
                      options={activeAccounts.map((a) => ({
                        value: a.id,
                        label: localizeAccountName(a.name, lang),
                        meta: formatCompact(a.balance_minor, a.currency, lang),
                      }))}
                    />
                  </div>
                )}
              </div>
            )}

            {err && (
              <div role="alert" className="text-xs font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] px-3.5 py-2.5 rounded-[10px]">
                {err}
              </div>
            )}

            <button type="submit" disabled={saving} className="btn btn-primary w-full mt-1">
              <Plus size={16} aria-hidden="true" />
              <span>
                {saving
                  ? bi('Menyimpan...', 'Saving...')
                  : mode === 'split'
                  ? bi('Simpan Split Bill', 'Save Split Bill')
                  : bi('Simpan Piutang', 'Save Receivable')}
              </span>
            </button>
          </form>
        </section>
      </div>

      {/* Settle / Receive Payment Dialog */}
      <dialog
        ref={settleDlgRef}
        className="modal-dialog"
        aria-labelledby="settle-recv-title"
        onClick={(e) => {
          if (e.target === settleDlgRef.current) settleDlgRef.current?.close()
        }}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-hairline)]">
          <h2 id="settle-recv-title" className="text-base font-bold m-0">
            {bi('Terima Pembayaran Piutang', 'Receive Payment')}
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={() => settleDlgRef.current?.close()}
            aria-label={bi('Tutup', 'Close')}
          >
            <X size={18} />
          </button>
        </div>
        <form onSubmit={handleSettleSubmit} noValidate className="p-6 flex flex-col gap-4">
          {settling && (
            <div className="text-xs text-[var(--ink-secondary)] rounded-[10px] bg-[var(--bg-subtle)] px-3.5 py-2.5">
              <strong>{settling.person_name}</strong> · {settling.title}
              <div className="font-mono-num text-[var(--ink-muted)] mt-0.5">
                {bi('Sisa tagihan:', 'Remaining:')}{' '}
                <strong className="text-[var(--ink-primary)]">
                  {formatMoney(settling.remaining_minor, settling.currency, lang)}
                </strong>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="settle-amt" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                {bi('Nominal diterima', 'Amount received')}
              </label>
              <MoneyInput
                id="settle-amt"
                currency={settling?.currency || baseCurrency}
                value={settleAmt}
                onChange={setSettleAmt}
              />
            </div>
            <div>
              <label htmlFor="settle-date" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                {bi('Tanggal masuk', 'Date received')}
              </label>
              <DatePicker id="settle-date" value={settleDate} onChange={setSettleDate} align="right" />
            </div>
          </div>

          <ToggleSwitch
            id="settle-record-income"
            size="sm"
            checked={recordIncome}
            onChange={setRecordIncome}
            label={bi('Catat sebagai pemasukan di dompet', 'Record as wallet income')}
            description={bi('Saldo dompet langsung bertambah otomatis.', 'Wallet balance updates automatically.')}
          />

          {recordIncome && (
            <div>
              <label htmlFor="settle-acct" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                {bi('Dompet tujuan', 'Destination wallet')}
              </label>
              <CustomSelect
                id="settle-acct"
                value={settleAcctId}
                onChange={setSettleAcctId}
                ariaLabel={bi('Pilih dompet tujuan', 'Choose wallet')}
                options={activeAccounts.map((a) => ({
                  value: a.id,
                  label: `${localizeAccountName(a.name, lang)} (${formatCompact(a.balance_minor, a.currency, lang)})`,
                }))}
              />
            </div>
          )}

          <div>
            <label htmlFor="settle-note" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
              {bi('Catatan', 'Note')}
            </label>
            <input
              id="settle-note"
              type="text"
              value={settleNote}
              onChange={(e) => setSettleNote(e.target.value)}
              className="input-field"
            />
          </div>

          {settleErr && (
            <div role="alert" className="text-xs text-[var(--neg-text)] bg-[var(--neg-bg)] px-3.5 py-2.5 rounded-[10px]">
              {settleErr}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn btn-secondary" onClick={() => settleDlgRef.current?.close()}>
              {bi('Batal', 'Cancel')}
            </button>
            <button type="submit" disabled={settleBusy} className="btn btn-primary">
              {settleBusy ? bi('Menyimpan...', 'Saving...') : bi('Konfirmasi Terima', 'Confirm Receipt')}
            </button>
          </div>
        </form>
      </dialog>

      <ConfirmDialog
        open={!!confirmItem}
        title={bi('Hapus Catatan Piutang?', 'Delete Receivable?')}
        description={
          confirmItem
            ? bi(
                `Hapus tagihan "${confirmItem.title}" atas nama ${confirmItem.person_name}? Transaksi pemasukan yang sudah tercatat tidak akan terhapus.`,
                `Delete "${confirmItem.title}" for ${confirmItem.person_name}? Previously logged income transactions stay intact.`,
              )
            : ''
        }
        confirmLabel={bi('Hapus', 'Delete')}
        tone="danger"
        busy={deleteBusy}
        onCancel={() => setConfirmItem(null)}
        onConfirm={handleDeleteConfirm}
      />
      <DuplicateGuardDialog
        match={dupMatch}
        busy={saving}
        onCancel={() => setDupMatch(null)}
        onViewExisting={() => {
          setDupMatch(null)
          toast.info(bi('Cek daftar piutang aktif di bawah.', 'Review your open splits below.'))
        }}
        onProceed={() => {
          setDupMatch(null)
          performCreate()
        }}
      />
    </div>
  )
}
