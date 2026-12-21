import { useEffect, useRef, useState } from 'react'
import { Plus, Upload, Download, Trash2, X, Search, Pencil, Image as ImageIcon } from 'lucide-react'
import type { Account, BucketKey, Category, Transaction } from '../types'
import { api } from '../lib/api'
import {
  formatDateFull,
  formatMoney,
  formatMonthLabel,
  getBucketMeta,
  localizeAccountName,
  localizeCategoryName,
  localizeTxSource,
} from '../lib/format'
import { usePreferences } from '../lib/preferences'
import { useToast } from '../lib/toast'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { CustomSelect } from '../components/ui/CustomSelect'
import { DatePicker } from '../components/ui/DatePicker'

interface Props {
  month: string
  transactions: Transaction[]
  accounts: Account[]
  categories: Category[]
  initialBucketFilter?: BucketKey | ''
  initialSearchQuery?: string
  onClearBucketFilter?: () => void
  onOpenNewTx: () => void
  onEditTx: (tx: Transaction) => void
  onRefresh: () => void
}

export function TransactionsPage({
  month,
  transactions,
  accounts,
  initialBucketFilter = '',
  initialSearchQuery = '',
  onClearBucketFilter,
  onOpenNewTx,
  onEditTx,
  onRefresh,
}: Props) {
  const { lang, bi } = usePreferences()
  const toast = useToast()
  const bucketMeta = getBucketMeta(lang)
  const [search, setSearch] = useState(initialSearchQuery)
  const [dateScope, setDateScope] = useState<'month' | 'all' | 'range'>('month')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')

  useEffect(() => {
    setSearch(initialSearchQuery)
  }, [initialSearchQuery])

  const [typeFilter, setTypeFilter] = useState('')
  const [accountFilter, setAccountFilter] = useState('')
  const [pageErr, setPageErr] = useState('')
  const [confirmTx, setConfirmTx] = useState<Transaction | null>(null)
  const [busyDelete, setBusyDelete] = useState(false)
  const [optimisticWorth, setOptimisticWorth] = useState<Record<string, 'worth' | 'neutral' | 'regret' | null>>({})
  const [worthPopKey, setWorthPopKey] = useState<string>('')

  const receiptDlgRef = useRef<HTMLDialogElement>(null)
  const [receiptUrl, setReceiptUrl] = useState('')

  const csvDlgRef = useRef<HTMLDialogElement>(null)
  const [csvText, setCsvText] = useState('')
  const [csvAccountId, setCsvAccountId] = useState(accounts[0]?.id || '')
  const [bankPreset, setBankPreset] = useState('custom')
  const [dateCol, setDateCol] = useState(0)
  const [descCol, setDescCol] = useState(1)
  const [amountCol, setAmountCol] = useState(2)
  const [typeCol, setTypeCol] = useState<string>('')

  const applyBankPreset = (preset: string) => {
    setBankPreset(preset)
    if (preset === 'bca') {
      setDateCol(0); setDescCol(1); setAmountCol(3); setTypeCol('4')
    } else if (preset === 'mandiri') {
      setDateCol(0); setDescCol(2); setAmountCol(4); setTypeCol('3')
    } else if (preset === 'brimo') {
      setDateCol(0); setDescCol(1); setAmountCol(2); setTypeCol('3')
    } else if (preset === 'jago') {
      setDateCol(0); setDescCol(1); setAmountCol(3); setTypeCol('2')
    } else if (preset === 'kasku') {
      setDateCol(0); setDescCol(1); setAmountCol(2); setTypeCol('3')
    }
  }
  const [preview, setPreview] = useState<any | null>(null)
  const [csvLoading, setCsvLoading] = useState(false)
  const [csvError, setCsvError] = useState('')
  const [csvMsg, setCsvMsg] = useState('')

  const filtered = transactions.filter((t) => {
    if (dateScope === 'month' && !t.occurred_at.startsWith(month)) return false
    if (dateScope === 'range') {
      if (fromDate && t.occurred_at < fromDate) return false
      if (toDate && t.occurred_at > toDate) return false
    }
    if (initialBucketFilter && t.bucket !== initialBucketFilter) return false
    if (typeFilter && t.type !== typeFilter) return false
    if (accountFilter && t.account_id !== accountFilter && t.to_account_id !== accountFilter) return false
    if (search.trim()) {
      const q = search.toLowerCase()
      const locCat = t.category_name ? localizeCategoryName(t.category_name, lang).toLowerCase() : ''
      const locAcct = localizeAccountName(t.account_name, lang).toLowerCase()
      return (
        (t.note || '').toLowerCase().includes(q) ||
        (t.category_name || '').toLowerCase().includes(q) ||
        locCat.includes(q) ||
        t.account_name.toLowerCase().includes(q) ||
        locAcct.includes(q)
      )
    }
    return true
  })

  const handleWorthToggle = async (t: Transaction, val: 'worth' | 'neutral' | 'regret') => {
    setPageErr('')
    const currentVal = Object.prototype.hasOwnProperty.call(optimisticWorth, t.id)
      ? optimisticWorth[t.id]
      : t.worth_it
    const nextVal = currentVal === val ? null : val
    setOptimisticWorth((prev) => ({ ...prev, [t.id]: nextVal }))
    setWorthPopKey(`${t.id}:${val}:${Date.now()}`)
    try {
      await api(`/api/transactions/${t.id}`, {
        method: 'PATCH',
        body: JSON.stringify(nextVal === null ? { clear_worth_it: true } : { worth_it: nextVal }),
      })
      toast.info(
        nextVal === null
          ? bi('Label Worth-It dihapus.', 'Worth-It tag cleared.')
          : bi('Label Worth-It disimpan.', 'Worth-It tag saved.'),
      )
      onRefresh()
    } catch (err: any) {
      setOptimisticWorth((prev) => {
        const copy = { ...prev }
        delete copy[t.id]
        return copy
      })
      const msg = err?.message || bi('Gagal memperbarui label Worth-It', 'Failed to update Worth-It label')
      setPageErr(msg)
      toast.error(msg)
    }
  }

  const handleDeleteConfirm = async () => {
    if (!confirmTx) return
    setBusyDelete(true)
    setPageErr('')
    try {
      await api(`/api/transactions/${confirmTx.id}`, { method: 'DELETE' })
      toast.success(bi('Transaksi dihapus.', 'Transaction deleted.'))
      setConfirmTx(null)
      onRefresh()
    } catch (err: any) {
      setPageErr(err?.message || bi('Gagal menghapus transaksi', 'Failed to delete transaction'))
    } finally {
      setBusyDelete(false)
    }
  }

  const runCsv = async (mode: 'preview' | 'commit') => {
    setCsvError('')
    setCsvMsg('')
    if (!csvText.trim() || !csvAccountId) {
      setCsvError(bi('Pilih dompet dan tempel/unggah isi CSV terlebih dahulu.', 'Select a wallet and paste or upload CSV content first.'))
      return
    }
    setCsvLoading(true)
    try {
      const res = await api<any>('/api/imports/csv', {
        method: 'POST',
        body: JSON.stringify({
          csv_text: csvText,
          account_id: csvAccountId,
          date_col: dateCol,
          desc_col: descCol,
          amount_col: amountCol,
          type_col: typeCol !== '' ? Number(typeCol) : undefined,
          mode,
        }),
      })
      if (mode === 'preview') {
        setPreview(res)
      } else {
        setCsvMsg(
          bi(
            `Berhasil impor ${res.imported} transaksi (${res.skipped_duplicates} duplikat dilewati).`,
            `Imported ${res.imported} transactions (${res.skipped_duplicates} duplicates skipped).`,
          ),
        )
        toast.success(bi(`${res.imported} transaksi diimpor.`, `${res.imported} transactions imported.`))
        setPreview(null)
        onRefresh()
      }
    } catch (err: any) {
      setCsvError(err?.message || bi('Gagal memproses CSV', 'Failed to process CSV'))
    } finally {
      setCsvLoading(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <p className="text-[13.5px] text-[var(--ink-secondary)] leading-relaxed">
          {bi(
            'Semua riwayat masuk-keluar, tanda Worth-It, backup CSV, dan import mutasi anti-duplikat.',
            'Full cashflow history, Worth-It tags, CSV backups, and duplicate-free statement imports.',
          )}
        </p>
        <div className="flex flex-wrap items-center justify-end gap-2 md:ml-auto w-full md:w-auto shrink-0">
          <a href="/api/transactions/export" download="kasku-transaksi.csv" className="btn btn-secondary no-underline">
            <Download size={15} /> Export CSV
          </a>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setCsvAccountId(accounts.find((a) => !a.is_archived)?.id || '')
              setPreview(null)
              setCsvError('')
              setCsvMsg('')
              csvDlgRef.current?.showModal()
            }}
          >
            <Upload size={15} /> Import CSV
          </button>
          <button type="button" className="btn btn-primary" onClick={onOpenNewTx}>
            <Plus size={16} /> {bi('Catat', 'Add')}
          </button>
        </div>
      </div>

      {pageErr && (
        <div role="alert" className="text-sm font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] px-4 py-3 rounded-[10px]">
          {pageErr}
        </div>
      )}

      {/* Active bucket filter chip when jumped from Dashboard 4 Pos card */}
      {initialBucketFilter && (
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-full bg-[var(--accent-cobalt-soft)] text-[var(--accent-cobalt)] border border-[var(--accent-cobalt-border)]">
            {bi('Filter Pos:', 'Bucket Filter:')} {bucketMeta[initialBucketFilter].label}
            {onClearBucketFilter && (
              <button
                type="button"
                onClick={onClearBucketFilter}
                aria-label={bi('Hapus filter pos', 'Clear bucket filter')}
                className="inline-flex items-center justify-center rounded-full hover:bg-[var(--bg-surface)]/60 p-0.5 bg-transparent border-0 text-[var(--accent-cobalt)] cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </span>
        </div>
      )}

      {/* Filter bar with Date Scope + CustomSelect + Custom DatePicker range */}
      <div data-tour="tx-controls" className="surface-card p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="seg-group relative grid grid-cols-3 p-[3px] w-full sm:w-auto" role="group" aria-label={bi('Cakupan tanggal', 'Date scope')}>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-[3px] left-[3px] w-[calc((100%-6px)/3)] rounded-[6px] bg-[var(--seg-active-bg)] shadow-[0_2px_6px_rgba(17,18,22,0.16)] transition-transform duration-180 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                transform: `translateX(${dateScope === 'month' ? 0 : dateScope === 'all' ? 100 : 200}%)`,
              }}
            />
            <button
              type="button"
              className={`seg-btn relative z-10 !bg-transparent !shadow-none px-1.5 sm:px-3 text-[11.5px] sm:text-[0.76rem] truncate ${
                dateScope === 'month' ? '!text-[var(--seg-active-text)]' : ''
              }`}
              aria-pressed={dateScope === 'month'}
              onClick={() => setDateScope('month')}
            >
              {formatMonthLabel(month, lang)}
            </button>
            <button
              type="button"
              className={`seg-btn relative z-10 !bg-transparent !shadow-none px-1.5 sm:px-3 text-[11.5px] sm:text-[0.76rem] truncate ${
                dateScope === 'all' ? '!text-[var(--seg-active-text)]' : ''
              }`}
              aria-pressed={dateScope === 'all'}
              onClick={() => setDateScope('all')}
            >
              {bi('Semua Waktu', 'All Time')}
            </button>
            <button
              type="button"
              className={`seg-btn relative z-10 !bg-transparent !shadow-none px-1.5 sm:px-3 text-[11.5px] sm:text-[0.76rem] truncate ${
                dateScope === 'range' ? '!text-[var(--seg-active-text)]' : ''
              }`}
              aria-pressed={dateScope === 'range'}
              onClick={() => setDateScope('range')}
            >
              {bi('Rentang', 'Custom Range')}
            </button>
          </div>
          <span className="text-xs font-medium text-[var(--ink-muted)] font-mono-num">
            {bi(`${filtered.length} transaksi`, `${filtered.length} transaction${filtered.length === 1 ? '' : 's'}`)}
          </span>
        </div>

        <div className="kasku-expand" data-open={dateScope === 'range'} aria-hidden={dateScope !== 'range'}>
          <div className="kasku-expand-inner">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label htmlFor="tx-from-date" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                  {bi('Dari tanggal', 'From date')}
                </label>
                <DatePicker
                  id="tx-from-date"
                  value={fromDate}
                  onChange={setFromDate}
                  allowClear
                  placeholder={bi('Pilih tanggal mulai...', 'Start date...')}
                />
              </div>
              <div>
                <label htmlFor="tx-to-date" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                  {bi('Sampai tanggal', 'To date')}
                </label>
                <DatePicker
                  id="tx-to-date"
                  value={toDate}
                  onChange={setToDate}
                  allowClear
                  align="right"
                  placeholder={bi('Pilih tanggal akhir...', 'End date...')}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] pointer-events-none" aria-hidden="true" />
            <label htmlFor="tx-search" className="sr-only">{bi('Cari catatan atau kategori', 'Search notes or categories')}</label>
            <input
              id="tx-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={bi('Cari catatan / kategori...', 'Search notes / categories...')}
              className="input-field pl-9"
            />
          </div>

          <CustomSelect
            value={typeFilter}
            onChange={setTypeFilter}
            ariaLabel={bi('Filter tipe', 'Filter type')}
            options={[
              { value: '', label: bi('Semua tipe', 'All types') },
              { value: 'expense', label: bi('Pengeluaran', 'Expense') },
              { value: 'income', label: bi('Pemasukan', 'Income') },
              { value: 'transfer', label: 'Transfer' },
              { value: 'adjustment', label: bi('Penyesuaian saldo', 'Balance adjustment') },
            ]}
          />

          <CustomSelect
            value={accountFilter}
            onChange={setAccountFilter}
            ariaLabel={bi('Filter dompet', 'Filter wallet')}
            options={[
              { value: '', label: bi('Semua dompet', 'All wallets') },
              ...accounts.map((a) => ({
                value: a.id,
                label: localizeAccountName(a.name, lang),
                meta: a.currency,
              })),
            ]}
          />
        </div>
      </div>

      {/* Responsive Table */}
      <div data-tour="tx-table" className="surface-card p-1 sm:p-2 overflow-hidden">
        <div className="tx-table-wrap" tabIndex={0} role="region" aria-label={bi('Daftar transaksi', 'Transactions list')}>
          <table className="tx-table">
            <colgroup>
              <col className="w-[116px]" />
              <col />
              <col className="w-[152px]" />
              <col className="w-[190px]" />
              <col className="w-[136px]" />
              <col className="w-[104px]" />
            </colgroup>
            <thead>
              <tr>
                <th>{bi('Tanggal', 'Date')}</th>
                <th>{bi('Catatan / Kategori', 'Note / Category')}</th>
                <th>{bi('Dompet', 'Wallet')}</th>
                <th>Worth It</th>
                <th className="text-right">{bi('Nominal', 'Amount')}</th>
                <th className="text-right">{bi('Aksi', 'Action')}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-10 text-[var(--ink-muted)]">
                    <div className="flex flex-col items-center gap-2.5">
                      <span>{bi('Belum ada transaksi yang cocok pada filter ini.', 'No matching transactions for this filter.')}</span>
                      {dateScope === 'month' && transactions.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setDateScope('all')}
                          className="btn btn-secondary min-h-[34px] text-xs"
                        >
                          {bi(`Lihat semua (${transactions.length})`, `Show all (${transactions.length})`)}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((t) => {
                  const catDisplay = t.category_name
                    ? localizeCategoryName(t.category_name, lang)
                    : t.type === 'transfer'
                    ? bi('Transfer antar dompet', 'Wallet transfer')
                    : t.type === 'adjustment'
                    ? bi('Cocokkan saldo', 'Balance match')
                    : bi('Tanpa kategori', 'Uncategorized')
                  const acctDisplay = localizeAccountName(t.account_name, lang)
                  const toAcctDisplay = t.to_account_name ? localizeAccountName(t.to_account_name, lang) : null
                  const effectiveWorth = Object.prototype.hasOwnProperty.call(optimisticWorth, t.id)
                    ? optimisticWorth[t.id]
                    : t.worth_it
                  return (
                    <tr key={t.id}>
                      <td data-label={bi('Tanggal', 'Date')} className="font-mono-num text-xs text-[var(--ink-secondary)] whitespace-nowrap">
                        {formatDateFull(t.occurred_at, lang)}
                      </td>
                      <td data-label={bi('Catatan', 'Note')} className="min-w-[160px] max-w-[280px]">
                        <button
                          type="button"
                          onClick={() => onEditTx(t)}
                          title={bi('Klik untuk edit transaksi', 'Click to edit transaction')}
                          className="group w-full text-left bg-transparent border-0 p-0 cursor-pointer"
                        >
                          <div className="font-semibold text-[var(--ink-primary)] group-hover:text-[var(--accent-primary)] transition-colors truncate">
                            {t.note || catDisplay}
                          </div>
                          <div className="text-xs text-[var(--ink-muted)] truncate mt-0.5">
                            {catDisplay}
                            {t.source !== 'manual' ? ` • ${localizeTxSource(t.source, lang)}` : ''}
                          </div>
                        </button>
                      </td>
                      <td data-label={bi('Dompet', 'Wallet')} className="text-xs text-[var(--ink-secondary)] whitespace-nowrap">
                        {acctDisplay}
                        {toAcctDisplay ? ` → ${toAcctDisplay}` : ''}
                      </td>
                      <td data-label="Worth It">
                        {t.type === 'expense' ? (
                          <div className="flex gap-1">
                            {(
                              [
                                { id: 'worth', label: 'Worth' },
                                { id: 'neutral', label: bi('Biasa', 'Neutral') },
                                { id: 'regret', label: bi('Nyesel', 'Regret') },
                              ] as const
                            ).map((w) => {
                              const isPop = worthPopKey.startsWith(`${t.id}:${w.id}:`)
                              const active = effectiveWorth === w.id
                              return (
                                <button
                                  key={isPop ? worthPopKey : w.id}
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() => handleWorthToggle(t, w.id)}
                                  className={`px-2 py-0.5 rounded-[6px] text-[11px] font-semibold border cursor-pointer transition-[background-color,border-color,color,transform] duration-150 active:scale-95 ${
                                    isPop ? 'kasku-worth-pop' : ''
                                  } ${
                                    active
                                      ? w.id === 'regret'
                                        ? 'bg-[var(--neg-bg)] text-[var(--neg-text)] border-[var(--neg-border)]'
                                        : w.id === 'worth'
                                        ? 'bg-[var(--pos-bg)] text-[var(--pos-text)] border-[var(--pos-border)]'
                                        : 'bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] border-[var(--accent-primary)]'
                                      : 'bg-transparent text-[var(--ink-muted)] border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]'
                                  }`}
                                >
                                  {w.label}
                                </button>
                              )
                            })}
                          </div>
                        ) : (
                          <span className="text-xs text-[var(--ink-muted)]">-</span>
                        )}
                      </td>
                      <td
                        data-label={bi('Nominal', 'Amount')}
                        className={`text-right font-mono-num font-semibold whitespace-nowrap money-val ${
                          t.type === 'income' ? 'text-[var(--pos-text)]' : t.type === 'expense' ? 'text-[var(--ink-primary)]' : 'text-[var(--ink-secondary)]'
                        }`}
                      >
                        {t.type === 'income' ? '+' : t.type === 'expense' ? '-' : t.amount_minor >= 0 && t.type === 'adjustment' ? '+' : ''}
                        {formatMoney(t.type === 'adjustment' ? t.amount_minor : Math.abs(t.amount_minor), t.currency, lang)}
                      </td>
                      <td data-label={bi('Aksi', 'Action')} className="text-right">
                        <div className="inline-flex items-center justify-end gap-0.5">
                          {t.receipt_path && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon md:min-h-[34px] md:w-[34px]"
                              onClick={() => {
                                setReceiptUrl(`/api/receipts/${encodeURIComponent(t.receipt_path!)}`)
                                receiptDlgRef.current?.showModal()
                              }}
                              aria-label={bi('Lihat foto struk', 'View receipt photo')}
                              title={bi('Lihat struk', 'View receipt')}
                            >
                              <ImageIcon size={15} />
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon md:min-h-[34px] md:w-[34px]"
                            onClick={() => onEditTx(t)}
                            aria-label={bi('Edit transaksi', 'Edit transaction')}
                            title="Edit"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon md:min-h-[34px] md:w-[34px]"
                            onClick={() => setConfirmTx(t)}
                            aria-label={bi('Hapus transaksi', 'Delete transaction')}
                            title={bi('Hapus', 'Delete')}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirm Delete */}
      <ConfirmDialog
        open={Boolean(confirmTx)}
        title={bi('Hapus transaksi ini?', 'Delete this transaction?')}
        description={bi(
          `"${confirmTx?.note || (confirmTx?.category_name ? localizeCategoryName(confirmTx.category_name, lang) : 'Transaksi')}" (${confirmTx ? formatMoney(Math.abs(confirmTx.amount_minor), confirmTx.currency, lang) : ''}) akan dihapus permanen dan saldo dompet langsung dihitung ulang.`,
          `"${confirmTx?.note || (confirmTx?.category_name ? localizeCategoryName(confirmTx.category_name, lang) : 'Transaction')}" (${confirmTx ? formatMoney(Math.abs(confirmTx.amount_minor), confirmTx.currency, lang) : ''}) will be permanently deleted and wallet balances recalculated.`,
        )}
        confirmLabel={bi('Hapus Transaksi', 'Delete Transaction')}
        busy={busyDelete}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setConfirmTx(null)}
      />

      {/* Receipt Preview Dialog */}
      <dialog
        ref={receiptDlgRef}
        className="modal-dialog"
        aria-labelledby="receipt-dlg-title"
        onClick={(e) => {
          if (e.target === receiptDlgRef.current) receiptDlgRef.current?.close()
        }}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-hairline)]">
          <h2 id="receipt-dlg-title" className="text-base font-bold">{bi('Foto Struk', 'Receipt Photo')}</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={() => receiptDlgRef.current?.close()} aria-label={bi('Tutup', 'Close')}>
            <X size={18} />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex justify-center bg-[var(--bg-canvas)]">
          {receiptUrl && <img src={receiptUrl} alt={bi('Foto struk transaksi', 'Transaction receipt photo')} className="max-h-[65dvh] rounded-[12px] object-contain" />}
        </div>
      </dialog>

      {/* CSV Import Modal */}
      <dialog
        ref={csvDlgRef}
        className="modal-dialog"
        aria-labelledby="csv-title"
        onClick={(e) => {
          if (e.target === csvDlgRef.current) csvDlgRef.current?.close()
        }}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-hairline)]">
          <h2 id="csv-title" className="text-lg font-bold">{bi('Import Mutasi CSV', 'Import CSV Statement')}</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={() => csvDlgRef.current?.close()} aria-label={bi('Tutup', 'Close')}>
            <X size={18} />
          </button>
        </div>
        <div className="p-6 overflow-y-auto flex flex-col gap-4">
          <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
            {bi(
              'Tanpa kredensial bank. Baris yang pernah diimpor otomatis ditandai Duplikat dan tidak akan tercatat dua kali.',
              'No bank credentials required. Previously imported rows are flagged as Duplicates and skipped automatically.',
            )}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="csv-acct" className="block text-xs font-semibold mb-2">{bi('Dompet Tujuan', 'Target Wallet')}</label>
              <CustomSelect
                id="csv-acct"
                value={csvAccountId}
                onChange={setCsvAccountId}
                ariaLabel={bi('Dompet Tujuan', 'Target Wallet')}
                options={accounts
                  .filter((a) => !a.is_archived)
                  .map((a) => ({
                    value: a.id,
                    label: localizeAccountName(a.name, lang),
                    meta: a.currency,
                  }))}
              />
            </div>
            <div>
              <label htmlFor="csv-file" className="block text-xs font-semibold mb-2">{bi('Unggah file .csv', 'Upload .csv file')}</label>
              <input
                id="csv-file"
                type="file"
                accept=".csv,text/csv"
                className="input-field text-xs py-2"
                onChange={async (e) => {
                  const f = e.target.files?.[0]
                  if (f) setCsvText(await f.text())
                }}
              />
            </div>
          </div>

          <div>
            <label htmlFor="csv-text" className="block text-xs font-semibold mb-2">{bi('Atau tempel isi CSV', 'Or paste CSV text')}</label>
            <textarea
              id="csv-text"
              rows={4}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={"date,description,amount,type\n2026-12-01,Coffee Shop,28000,DB\n2026-12-02,Freelance Payout,800000,CR"}
              className="input-field font-mono-num text-xs"
            />
          </div>

          <div>
            <label htmlFor="csv-preset" className="block text-xs font-semibold mb-2">{bi('Preset Bank Lokal', 'Local Bank Preset')}</label>
            <CustomSelect
              id="csv-preset"
              value={bankPreset}
              onChange={applyBankPreset}
              ariaLabel={bi('Pilih preset format CSV bank', 'Choose bank CSV preset')}
              options={[
                { value: 'custom', label: bi('Custom (atur kolom manual)', 'Custom (manual columns)') },
                { value: 'kasku', label: bi('Standar KasKu (tgl, ket, jml, tipe)', 'KasKu Standard (date, desc, amt, type)') },
                { value: 'bca', label: 'BCA e-Statement (tgl, ket, cabang, jml, DB/CR)' },
                { value: 'mandiri', label: "Livin' Mandiri (tgl, ref, ket, tipe, jml)" },
                { value: 'brimo', label: 'BRImo (tgl, ket, jml, tipe)' },
                { value: 'jago', label: 'Bank Jago / SeaBank (tgl, ket, tipe, jml)' },
              ]}
            />
          </div>

          <div className="grid grid-cols-4 gap-2.5 text-xs">
            <div>
              <label htmlFor="csv-col-date" className="block font-semibold mb-1.5">{bi('Kol. Tgl', 'Date Col')}</label>
              <input id="csv-col-date" type="number" min={0} value={dateCol} onChange={(e) => setDateCol(Number(e.target.value))} className="input-field min-h-[38px] text-xs" />
            </div>
            <div>
              <label htmlFor="csv-col-desc" className="block font-semibold mb-1.5">{bi('Kol. Ket', 'Desc Col')}</label>
              <input id="csv-col-desc" type="number" min={0} value={descCol} onChange={(e) => setDescCol(Number(e.target.value))} className="input-field min-h-[38px] text-xs" />
            </div>
            <div>
              <label htmlFor="csv-col-amt" className="block font-semibold mb-1.5">{bi('Kol. Jml', 'Amt Col')}</label>
              <input id="csv-col-amt" type="number" min={0} value={amountCol} onChange={(e) => setAmountCol(Number(e.target.value))} className="input-field min-h-[38px] text-xs" />
            </div>
            <div>
              <label htmlFor="csv-col-type" className="block font-semibold mb-1.5">{bi('Kol. Tipe', 'Type Col')}</label>
              <input id="csv-col-type" type="number" min={0} placeholder="opt" value={typeCol} onChange={(e) => setTypeCol(e.target.value)} className="input-field min-h-[38px] text-xs" />
            </div>
          </div>

          {csvError && <div role="alert" className="text-xs font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] px-3.5 py-2.5 rounded-[9px]">{csvError}</div>}
          {csvMsg && <div role="status" className="text-xs font-medium text-[var(--pos-text)] bg-[var(--pos-bg)] px-3.5 py-2.5 rounded-[9px]">{csvMsg}</div>}

          {preview && (
            <div className="border border-[var(--border-hairline)] rounded-[12px] p-3.5 flex flex-col gap-2 text-xs">
              <div className="font-semibold">
                {bi(`Ditemukan ${preview.total} baris:`, `Found ${preview.total} rows:`)}{' '}
                <span className="text-[var(--pos-text)]">{preview.new_count} {bi('baru', 'new')}</span>,{' '}
                <span className="text-[var(--warn-text)]">{preview.duplicate_count} {bi('duplikat', 'duplicate')}</span>.
              </div>
              <ul className="max-h-40 overflow-y-auto list-none p-0 divide-y divide-[var(--border-hairline)]">
                {preview.rows.slice(0, 20).map((r: any, idx: number) => (
                  <li key={idx} className="py-1.5 flex items-center justify-between gap-2">
                    <span className="truncate">
                      {r.date} • {r.description}
                    </span>
                    <span className="shrink-0 flex items-center gap-1.5 font-mono-num">
                      {r.is_duplicate && (
                        <span className="px-1.5 py-0.5 rounded bg-[var(--warn-bg)] text-[var(--warn-text)]">
                          {bi('Duplikat', 'Duplicate')}
                        </span>
                      )}
                      {r.amount_minor}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex gap-2.5 pt-1">
            <button type="button" className="btn btn-secondary flex-1" onClick={() => runCsv('preview')} disabled={csvLoading}>
              Preview
            </button>
            <button type="button" className="btn btn-primary flex-1" onClick={() => runCsv('commit')} disabled={csvLoading || !preview || preview.new_count === 0}>
              {bi(`Impor ${preview?.new_count || 0} Baru`, `Import ${preview?.new_count || 0} New`)}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  )
}
