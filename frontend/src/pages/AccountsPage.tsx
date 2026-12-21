import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Plus, Scale, RefreshCw, Trash2, X, Save, Percent } from 'lucide-react'
import type { Account, ExchangeRate } from '../types'
import { api } from '../lib/api'
import {
  CURRENCIES,
  formatMoney,
  localizeAccountName,
  localizeAccountType,
  toMajorString,
  toMinor,
} from '../lib/format'
import { usePreferences } from '../lib/preferences'
import { useToast } from '../lib/toast'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { CustomSelect } from '../components/ui/CustomSelect'
import { MoneyInput } from '../components/ui/MoneyInput'
import { ContactlessSvg, EmvChipSvg, getWalletCardStyle } from '../components/ui/WalletStack3D'

interface Props {
  accounts: Account[]
  rates: ExchangeRate[]
  baseCurrency: string
  onRefresh: () => void
}

export function AccountsPage({ accounts, rates, baseCurrency, onRefresh }: Props) {
  const { lang, bi } = usePreferences()
  const toast = useToast()
  const [name, setName] = useState('')
  const [acctType, setAcctType] = useState<'cash' | 'bank' | 'ewallet' | 'savings'>('bank')
  const [currency, setCurrency] = useState(baseCurrency)
  const [initial, setInitial] = useState('0')
  const [createRate, setCreateRate] = useState('')
  const [createPayout, setCreatePayout] = useState<'none' | 'daily' | 'monthly'>('daily')
  const [createTaxMode, setCreateTaxMode] = useState<'auto_id' | 'exempt' | 'tax_20'>('auto_id')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const [syncMsg, setSyncMsg] = useState('')
  const [syncing, setSyncing] = useState(false)
  const [manualBase, setManualBase] = useState(baseCurrency === 'USD' ? 'EUR' : 'USD')
  const [manualRate, setManualRate] = useState('')

  useEffect(() => {
    setCurrency(baseCurrency)
    setManualBase((prev) => (prev === baseCurrency ? (baseCurrency === 'USD' ? 'EUR' : 'USD') : prev))
  }, [baseCurrency])

  const [confirmAcct, setConfirmAcct] = useState<Account | null>(null)
  const [busyDel, setBusyDel] = useState(false)

  const recDlgRef = useRef<HTMLDialogElement>(null)
  const [recTarget, setRecTarget] = useState<Account | null>(null)
  const [recActual, setRecActual] = useState('')
  const [recNote, setRecNote] = useState('')
  const [recErr, setRecErr] = useState('')

  const intDlgRef = useRef<HTMLDialogElement>(null)
  const [intTarget, setIntTarget] = useState<Account | null>(null)
  const [intRate, setIntRate] = useState('0')
  const [intPayout, setIntPayout] = useState<'none' | 'daily' | 'monthly'>('daily')
  const [intTaxMode, setIntTaxMode] = useState<'auto_id' | 'exempt' | 'tax_20'>('auto_id')
  const [intErr, setIntErr] = useState('')

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    const trimmed = name.trim()
    if (!trimmed) {
      setError(bi('Nama dompet wajib diisi.', 'Wallet name is required.'))
      return
    }
    const rateVal = acctType === 'bank' || acctType === 'savings' ? Number(createRate) || 0 : 0
    if (rateVal < 0 || rateVal > 50) {
      setError(bi('Suku bunga harus antara 0% sampai 50% p.a.', 'Interest rate must be between 0% and 50% p.a.'))
      return
    }
    setBusy(true)
    try {
      await api('/api/accounts', {
        method: 'POST',
        body: JSON.stringify({
          name: trimmed,
          type: acctType,
          currency,
          initial_balance_minor: toMinor(initial, currency),
          interest_rate_pa: rateVal,
          interest_payout: rateVal > 0 ? createPayout : 'none',
          interest_tax_mode: createTaxMode,
        }),
      })
      setName('')
      setInitial('0')
      setCreateRate('')
      toast.success(bi(`Dompet "${trimmed}" dibuat.`, `Wallet "${trimmed}" created.`))
      onRefresh()
    } catch (err: any) {
      setError(err?.message || bi('Gagal membuat dompet', 'Failed to create wallet'))
    } finally {
      setBusy(false)
    }
  }

  const openInterestDialog = (a: Account) => {
    setIntTarget(a)
    setIntRate(a.interest_rate_pa ? String(a.interest_rate_pa) : '3.5')
    setIntPayout(a.interest_payout && a.interest_payout !== 'none' ? a.interest_payout : 'daily')
    setIntTaxMode(a.interest_tax_mode || 'auto_id')
    setIntErr('')
    intDlgRef.current?.showModal()
  }

  const handleSaveInterest = async (e: FormEvent) => {
    e.preventDefault()
    if (!intTarget) return
    setIntErr('')
    const r = Number(intRate)
    if (!Number.isFinite(r) || r < 0 || r > 50) {
      setIntErr(bi('Suku bunga harus antara 0% sampai 50% p.a.', 'Interest rate must be between 0% and 50% p.a.'))
      return
    }
    setBusy(true)
    try {
      await api(`/api/accounts/${intTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          interest_rate_pa: r,
          interest_payout: r > 0 ? intPayout : 'none',
          interest_tax_mode: intTaxMode,
        }),
      })
      intDlgRef.current?.close()
      toast.success(bi('Pengaturan bunga bank disimpan.', 'Bank interest settings saved.'))
      onRefresh()
    } catch (err: any) {
      setIntErr(err?.message || bi('Gagal menyimpan bunga bank', 'Failed to save interest settings'))
    } finally {
      setBusy(false)
    }
  }

  const handleReconcile = async (e: FormEvent) => {
    e.preventDefault()
    if (!recTarget) return
    setRecErr('')
    setBusy(true)
    try {
      await api(`/api/accounts/${recTarget.id}/reconcile`, {
        method: 'POST',
        body: JSON.stringify({
          actual_balance_minor: toMinor(recActual, recTarget.currency),
          note: recNote || undefined,
        }),
      })
      recDlgRef.current?.close()
      toast.success(bi(`Saldo ${localizeAccountName(recTarget.name, lang)} dicocokkan.`, `${localizeAccountName(recTarget.name, lang)} reconciled.`))
      setRecTarget(null)
      onRefresh()
    } catch (err: any) {
      setRecErr(err?.message || bi('Gagal mencocokkan saldo', 'Failed to reconcile balance'))
    } finally {
      setBusy(false)
    }
  }

  const handleSyncRates = async () => {
    setSyncing(true)
    setSyncMsg('')
    try {
      const res = await api<any>('/api/rates/sync', { method: 'POST' })
      setSyncMsg(bi(`Berhasil update ${res.updated} kurs terbaru.`, `Updated ${res.updated} live exchange rates.`))
      toast.success(bi(`${res.updated} kurs diperbarui.`, `${res.updated} FX rates updated.`))
      onRefresh()
    } catch (err: any) {
      setSyncMsg(err?.message || bi('Gagal sinkronisasi kurs (pakai kurs tersimpan).', 'FX sync failed (using cached rates).'))
    } finally {
      setSyncing(false)
    }
  }

  const handleManualRate = async (e: FormEvent) => {
    e.preventDefault()
    setSyncMsg('')
    const rateVal = Number(manualRate)
    if (!Number.isFinite(rateVal) || rateVal <= 0) {
      setSyncMsg(bi('Masukkan angka kurs yang lebih dari 0.', 'Enter a valid exchange rate greater than 0.'))
      return
    }
    try {
      await api('/api/rates', {
        method: 'PUT',
        body: JSON.stringify({
          base_currency: manualBase,
          quote_currency: baseCurrency,
          rate: rateVal,
        }),
      })
      setManualRate('')
      setSyncMsg(
        bi(
          `Kurs pribadi 1 ${manualBase} ke ${baseCurrency} diperbarui (tidak memengaruhi user lain).`,
          `Custom rate 1 ${manualBase} to ${baseCurrency} saved (private to your account).`,
        ),
      )
      onRefresh()
    } catch (err: any) {
      setSyncMsg(err?.message || bi('Gagal menyimpan kurs manual', 'Failed to save custom rate'))
    }
  }

  const handleDeleteConfirm = async () => {
    if (!confirmAcct) return
    setBusyDel(true)
    setError('')
    try {
      await api(`/api/accounts/${confirmAcct.id}`, { method: 'DELETE' })
      toast.success(bi('Dompet diperbarui/dihapus.', 'Wallet deleted or archived.'))
      setConfirmAcct(null)
      onRefresh()
    } catch (err: any) {
      setError(err?.message || bi('Gagal menghapus dompet', 'Failed to delete wallet'))
    } finally {
      setBusyDel(false)
    }
  }

  const currencyOpts = [...CURRENCIES, 'GBP', 'AUD'].map((c) => ({ value: c, label: c }))

  return (
    <div className="flex flex-col gap-6">
      <p className="text-[13.5px] text-[var(--ink-secondary)] leading-relaxed">
        {bi(
          'Saldo otomatis ikut riwayat transaksi. Pakai Cocokkan Saldo kalau sempat lupa nyatat beberapa hari.',
          'Balances update from your transactions. Use Reconcile Balance if you skipped a few days.',
        )}
      </p>

      {/* Account cards — flat Vault-style radial gradients (no 3D tilt) with management layout */}
      <div data-tour="accounts-grid" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {accounts
          .filter((a) => !a.is_archived)
          .map((a, idx) => {
            const displayName = localizeAccountName(a.name, lang)
            const st = getWalletCardStyle(idx)
            const hasInterest =
              (a.interest_rate_pa ?? 0) > 0 && a.interest_payout && a.interest_payout !== 'none'
            return (
              <div
                key={a.id}
                style={{ background: st.bg }}
                className={`rounded-[22px] border p-5 sm:p-6 flex flex-col justify-between gap-5 shadow-[var(--shadow-card)] ${st.border} ${
                  st.dark ? 'text-white' : 'text-[#0E0F12]'
                }`}
              >
                {/* Top Row: Chip + Contactless + Type | Currency Pill + Delete */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <EmvChipSvg tone={st.chip} />
                    <ContactlessSvg dark={!st.dark} />
                    <span
                      className={`text-[11px] font-semibold uppercase tracking-[0.06em] truncate ${
                        st.dark ? 'text-white/65' : 'text-[#4F5660]'
                      }`}
                    >
                      {localizeAccountType(a.type, lang)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`text-[10.5px] font-bold font-mono-num px-2.5 py-0.5 rounded-full ${
                        st.dark
                          ? 'bg-white/12 text-white border border-white/15'
                          : 'bg-white text-[#0E0F12] border border-black/10'
                      }`}
                    >
                      {a.currency}
                    </span>
                    <button
                      type="button"
                      className={`w-8 h-8 rounded-full inline-flex items-center justify-center border-0 bg-transparent cursor-pointer transition-colors ${
                        st.dark
                          ? 'text-white/60 hover:text-[#FDA4AF] hover:bg-white/10'
                          : 'text-[#5F6773] hover:text-[#B82E3B] hover:bg-black/6'
                      }`}
                      onClick={() => setConfirmAcct(a)}
                      aria-label={bi(`Hapus atau arsipkan ${displayName}`, `Delete or archive ${displayName}`)}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Middle: Wallet Name, Balance & Yield */}
                <div className="flex flex-col gap-1">
                  <h2
                    className={`text-[14px] font-semibold m-0 truncate ${
                      st.dark ? 'text-white/80' : 'text-[#434952]'
                    }`}
                  >
                    {displayName}
                  </h2>
                  <div
                    className={`font-mono-num font-bold text-[24px] sm:text-[26px] tracking-[-0.03em] leading-tight money-val ${
                      a.balance_minor < 0 ? (st.dark ? 'text-[#FDA4AF]' : 'text-[#B82E3B]') : ''
                    }`}
                  >
                    {formatMoney(a.balance_minor, a.currency, lang)}
                  </div>
                  {a.currency !== baseCurrency && (
                    <div
                      className={`text-xs font-mono-num money-val ${
                        a.base_balance_minor < 0
                          ? st.dark
                            ? 'text-[#FDA4AF]'
                            : 'text-[#B82E3B]'
                          : st.dark
                          ? 'text-white/65'
                          : 'text-[#5F6773]'
                      }`}
                    >
                      ≈ {formatMoney(a.base_balance_minor, baseCurrency, lang)}
                    </div>
                  )}
                  {hasInterest && (
                    <div
                      className={`mt-2 rounded-[12px] px-3 py-2 text-[11.5px] flex flex-col gap-0.5 border ${
                        st.dark
                          ? 'bg-[#2EC37C]/16 border-[#30D086]/32 text-[#86EFAC]'
                          : 'bg-[#E6F8EE] border-[#B6E7CB] text-[#15804D]'
                      }`}
                    >
                      <div className="font-semibold flex items-center gap-1.5">
                        <Percent size={12} aria-hidden="true" />
                        <span>
                          {a.interest_rate_pa}% p.a. · {a.interest_payout === 'daily' ? bi('Cair harian', 'Daily') : bi('Cair bulanan', 'Monthly')}
                        </span>
                      </div>
                      <div className={`font-mono-num money-val ${st.dark ? 'text-white/80' : 'text-[#434952]'}`}>
                        {bi('Est.', 'Est.')} +{formatMoney(a.est_daily_interest_minor || 0, a.currency, lang)}/{bi('hr', 'd')} · +{formatMoney(a.est_monthly_interest_minor || 0, a.currency, lang)}/{bi('bln', 'mo')}
                      </div>
                    </div>
                  )}
                </div>

                {/* Bottom Action Bar */}
                <div
                  className={`flex items-center gap-2 pt-3.5 border-t ${
                    st.dark ? 'border-white/12' : 'border-black/10'
                  }`}
                >
                  <button
                    type="button"
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-full text-[12px] font-semibold px-3.5 cursor-pointer border transition-colors ${
                      st.dark
                        ? 'bg-white/12 hover:bg-white/18 text-white border-white/16'
                        : 'bg-white hover:bg-[#F2F4F5] text-[#0E0F12] border-black/12'
                    }`}
                    onClick={() => {
                      setRecTarget(a)
                      setRecActual(toMajorString(a.balance_minor, a.currency))
                      setRecNote('')
                      setRecErr('')
                      recDlgRef.current?.showModal()
                    }}
                  >
                    <Scale size={14} aria-hidden="true" /> {bi('Cocokkan Saldo', 'Reconcile')}
                  </button>
                  {(a.type === 'bank' || a.type === 'savings') && (
                    <button
                      type="button"
                      className={`inline-flex items-center justify-center gap-1 min-h-[38px] rounded-full text-[12px] font-semibold px-3.5 cursor-pointer border shrink-0 transition-colors ${
                        st.dark
                          ? 'bg-[#2EC37C]/20 hover:bg-[#2EC37C]/30 text-[#86EFAC] border-[#30D086]/36'
                          : 'bg-[#E6F8EE] hover:bg-[#D4F3E1] text-[#15804D] border-[#B6E7CB]'
                      }`}
                      onClick={() => openInterestDialog(a)}
                      title={bi('Atur bunga bank harian/bulanan', 'Configure bank interest')}
                    >
                      <Percent size={13} aria-hidden="true" /> {bi('Bunga', 'Yield')}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
      </div>

      {/* Add Account Form */}
      <section className="surface-card p-6 flex flex-col gap-5">
        <h2 className="text-base font-bold">{bi('Tambah Dompet / Rekening', 'Add Wallet / Account')}</h2>
        <form onSubmit={handleCreate} noValidate className="grid grid-cols-1 sm:grid-cols-5 gap-4 items-end">
          <div className="sm:col-span-2">
            <label htmlFor="ac-name" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">{bi('Nama', 'Name')}</label>
            <input id="ac-name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="BCA / GoPay / Wise USD" className="input-field" />
          </div>
          <div>
            <label htmlFor="ac-type" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">{bi('Tipe', 'Type')}</label>
            <CustomSelect
              id="ac-type"
              value={acctType}
              onChange={(v) => setAcctType(v as any)}
              ariaLabel={bi('Tipe dompet', 'Wallet type')}
              options={[
                { value: 'bank', label: 'Bank' },
                { value: 'cash', label: bi('Tunai', 'Cash') },
                { value: 'ewallet', label: 'E-Wallet' },
                { value: 'savings', label: bi('Tabungan', 'Savings') },
              ]}
            />
          </div>
          <div>
            <label htmlFor="ac-cur" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">{bi('Mata Uang', 'Currency')}</label>
            <CustomSelect
              id="ac-cur"
              value={currency}
              onChange={setCurrency}
              ariaLabel={bi('Mata Uang', 'Currency')}
              options={currencyOpts}
            />
          </div>
          <div>
            <label htmlFor="ac-init" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">{bi('Saldo Awal', 'Initial Balance')}</label>
            <MoneyInput id="ac-init" currency={currency} allowNegative value={initial} onChange={setInitial} placeholder={currency === 'IDR' ? '500.000' : '100.00'} />
          </div>
          {(acctType === 'bank' || acctType === 'savings') && (
            <div className="sm:col-span-5 grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-[var(--border-hairline)]">
              <div>
                <label htmlFor="ac-rate" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">
                  {bi('Bunga % / tahun (opsional)', 'Interest % p.a. (optional)')}
                </label>
                <input
                  id="ac-rate"
                  type="number"
                  step="0.05"
                  min="0"
                  max="50"
                  value={createRate}
                  onChange={(e) => setCreateRate(e.target.value)}
                  placeholder="3.5"
                  className="input-field font-mono-num"
                />
              </div>
              <div>
                <label htmlFor="ac-payout" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">
                  {bi('Frekuensi cair bunga', 'Payout schedule')}
                </label>
                <CustomSelect
                  id="ac-payout"
                  value={createPayout}
                  onChange={(v) => setCreatePayout(v as any)}
                  ariaLabel={bi('Frekuensi cair bunga', 'Payout schedule')}
                  options={[
                    { value: 'daily', label: bi('Harian (SeaBank / Superbank)', 'Daily compounding') },
                    { value: 'monthly', label: bi('Bulanan', 'Monthly') },
                    { value: 'none', label: bi('Nonaktif', 'Disabled') },
                  ]}
                />
              </div>
              <div>
                <label htmlFor="ac-tax" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">
                  {bi('Aturan pajak bunga', 'Interest tax rule')}
                </label>
                <CustomSelect
                  id="ac-tax"
                  value={createTaxMode}
                  onChange={(v) => setCreateTaxMode(v as any)}
                  ariaLabel={bi('Aturan pajak bunga', 'Interest tax rule')}
                  options={[
                    { value: 'auto_id', label: bi('Otomatis (0% <= Rp7,5jt, 20% > Rp7,5jt)', 'Auto ID (0% <= 7.5M, 20% above)') },
                    { value: 'exempt', label: bi('Selalu 0% (bebas pajak)', 'Always 0% (tax exempt)') },
                    { value: 'tax_20', label: bi('Selalu potong pajak 20%', 'Always 20% tax') },
                  ]}
                />
              </div>
            </div>
          )}
          <div className="sm:col-span-5 flex items-center justify-between gap-3 pt-1">
            {error ? <span role="alert" className="text-xs font-medium text-[var(--neg-text)]">{error}</span> : <span />}
            <button type="submit" className="btn btn-primary" disabled={busy}>
              <Plus size={15} /> {bi('Tambah Dompet', 'Add Wallet')}
            </button>
          </div>
        </form>
      </section>

      {/* Exchange Rates Panel */}
      <section data-tour="accounts-fx" className="surface-card p-6 flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-bold">{bi('Kurs Mata Uang', 'Exchange Rates')}</h2>
            <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
              {bi(
                'Override kurs manual tersimpan khusus untuk akunmu (tidak memengaruhi user lain).',
                'Manual overrides are stored privately for your account only.',
              )}
            </p>
          </div>
          <button type="button" className="btn btn-secondary" onClick={handleSyncRates} disabled={syncing}>
            <RefreshCw size={14} /> {syncing ? bi('Menyinkronkan...', 'Syncing...') : bi('Update Kurs Online', 'Sync Live Rates')}
          </button>
        </div>

        {syncMsg && <div role="status" className="text-xs font-medium text-[var(--ink-secondary)] bg-[var(--bg-subtle)] px-3.5 py-2.5 rounded-[9px]">{syncMsg}</div>}

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {rates
            .filter((r) => r.quote_currency === baseCurrency && r.base_currency !== baseCurrency)
            .map((r) => (
              <div key={`${r.base_currency}-${r.quote_currency}`} className="p-3.5 rounded-[11px] bg-[var(--bg-shell)] border border-[var(--border-hairline)]">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11px] font-semibold text-[var(--ink-muted)]">1 {r.base_currency}</span>
                  {r.source === 'manual' && (
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-[5px] bg-[var(--bg-subtle)] text-[var(--ink-secondary)] leading-none">
                      {bi('Manual', 'Custom')}
                    </span>
                  )}
                </div>
                <div className="font-mono-num font-bold text-sm mt-1">
                  {baseCurrency} {r.rate >= 10 ? Math.round(r.rate).toLocaleString(lang === 'en' ? 'en-US' : 'id-ID') : r.rate.toFixed(4)}
                </div>
              </div>
            ))}
        </div>

        {/* Manual FX Override */}
        <form onSubmit={handleManualRate} noValidate className="pt-4 border-t border-[var(--border-hairline)] flex flex-wrap items-end gap-3">
          <div className="w-[120px]">
            <label htmlFor="fx-base" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">{bi('Mata Uang', 'Currency')}</label>
            <CustomSelect
              id="fx-base"
              value={manualBase}
              onChange={setManualBase}
              ariaLabel={bi('Mata Uang', 'Currency')}
              options={['IDR', 'USD', 'SGD', 'EUR', 'MYR', 'JPY', 'GBP', 'AUD']
                .filter((c) => c !== baseCurrency)
                .map((c) => ({ value: c, label: c }))}
            />
          </div>
          <div className="flex-1 min-w-[180px]">
            <label htmlFor="fx-val" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">{bi(`Kurs ke ${baseCurrency} (manual)`, `Rate to ${baseCurrency} (manual)`)}</label>
            <input id="fx-val" type="number" inputMode="decimal" step="0.0001" min="0.0001" required value={manualRate} onChange={(e) => setManualRate(e.target.value)} placeholder={baseCurrency === 'IDR' ? '16200' : '1.08'} className="input-field font-mono-num" />
          </div>
          <button type="submit" className="btn btn-secondary">
            <Save size={14} /> {bi('Set Kurs Pribadi', 'Save Custom Rate')}
          </button>
        </form>
      </section>

      <ConfirmDialog
        open={Boolean(confirmAcct)}
        title={bi(`Hapus dompet "${confirmAcct ? localizeAccountName(confirmAcct.name, lang) : ''}"?`, `Delete wallet "${confirmAcct ? localizeAccountName(confirmAcct.name, lang) : ''}"?`)}
        description={bi(
          'Jika dompet sudah memiliki riwayat transaksi, dompet akan diarsipkan secara aman agar riwayat lama tetap utuh.',
          'If this wallet has transactions, it will be safely archived so past history remains intact.',
        )}
        confirmLabel={bi('Lanjutkan', 'Continue')}
        busy={busyDel}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setConfirmAcct(null)}
      />

      {/* Bank Interest Dialog */}
      <dialog
        ref={intDlgRef}
        className="modal-dialog"
        aria-labelledby="int-title"
        onClick={(e) => {
          if (e.target === intDlgRef.current) intDlgRef.current?.close()
        }}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-hairline)]">
          <h2 id="int-title" className="text-lg font-bold">
            {bi('Atur Bunga Bank:', 'Bank Interest:')} {intTarget ? localizeAccountName(intTarget.name, lang) : ''}
          </h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={() => intDlgRef.current?.close()} aria-label={bi('Tutup', 'Close')}>
            <X size={18} />
          </button>
        </div>
        <form onSubmit={handleSaveInterest} noValidate className="p-6 flex flex-col gap-4">
          <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
            {bi(
              'Bunga dihitung majemuk dari saldo harian dan otomatis dicatat ke kategori Bunga Bank saat kamu membuka KasKu (tanpa duplikat). Aturan pajak bank digital Indonesia: bebas pajak jika saldo <= Rp7,5 juta, PPh Final 20% dari bunga jika di atas Rp7,5 juta.',
              'Interest compounds daily and is posted automatically to Bank Interest when you open KasKu (idempotent). Indonesia rule: 0% tax up to Rp7.5M, 20% PPh Final on interest above Rp7.5M.',
            )}
          </p>
          <div>
            <label htmlFor="int-rate" className="block text-xs font-semibold mb-2">
              {bi('Suku bunga (% per tahun / p.a.)', 'Interest rate (% p.a.)')}
            </label>
            <input
              id="int-rate"
              type="number"
              step="0.05"
              min="0"
              max="50"
              value={intRate}
              onChange={(e) => setIntRate(e.target.value)}
              className="input-field font-mono-num text-base font-bold"
            />
          </div>
          <div>
            <label htmlFor="int-payout" className="block text-xs font-semibold mb-2">
              {bi('Jadwal cair bunga', 'Payout schedule')}
            </label>
            <CustomSelect
              id="int-payout"
              value={intPayout}
              onChange={(v) => setIntPayout(v as any)}
              ariaLabel={bi('Jadwal cair bunga', 'Payout schedule')}
              options={[
                { value: 'daily', label: bi('Harian (compounding)', 'Daily (compounding)') },
                { value: 'monthly', label: bi('Bulanan (akhir bulan)', 'Monthly (end of month)') },
                { value: 'none', label: bi('Matikan bunga otomatis', 'Disable auto interest') },
              ]}
            />
          </div>
          <div>
            <label htmlFor="int-tax" className="block text-xs font-semibold mb-2">
              {bi('Potongan pajak PPh bunga', 'Interest tax mode')}
            </label>
            <CustomSelect
              id="int-tax"
              value={intTaxMode}
              onChange={(v) => setIntTaxMode(v as any)}
              ariaLabel={bi('Potongan pajak PPh bunga', 'Interest tax mode')}
              options={[
                { value: 'auto_id', label: bi('Otomatis (0% <= Rp7,5jt, 20% > Rp7,5jt)', 'Auto ID (0% <= 7.5M, 20% above)') },
                { value: 'exempt', label: bi('Selalu 0% (tanpa potongan)', 'Always 0% (exempt)') },
                { value: 'tax_20', label: bi('Selalu potong 20%', 'Always 20% tax') },
              ]}
            />
          </div>
          {intErr && <div role="alert" className="text-xs font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] px-3.5 py-2.5 rounded-[9px]">{intErr}</div>}
          <div className="flex gap-2.5 pt-1">
            <button type="button" className="btn btn-secondary flex-1" onClick={() => intDlgRef.current?.close()}>{bi('Batal', 'Cancel')}</button>
            <button type="submit" className="btn btn-primary flex-1" disabled={busy}>{bi('Simpan Bunga', 'Save Interest')}</button>
          </div>
        </form>
      </dialog>

      {/* Reconcile Modal */}
      <dialog
        ref={recDlgRef}
        className="modal-dialog"
        aria-labelledby="rec-title"
        onClick={(e) => {
          if (e.target === recDlgRef.current) recDlgRef.current?.close()
        }}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-hairline)]">
          <h2 id="rec-title" className="text-lg font-bold">
            {bi('Cocokkan Saldo:', 'Reconcile Balance:')} {recTarget ? localizeAccountName(recTarget.name, lang) : ''}
          </h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={() => recDlgRef.current?.close()} aria-label={bi('Tutup', 'Close')}>
            <X size={18} />
          </button>
        </div>
        <form onSubmit={handleReconcile} noValidate className="p-6 flex flex-col gap-4">
          <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
            {bi(
              'Isi saldo asli yang ada di rekening/dompet sekarang. Selisihnya otomatis dicatat sebagai penyesuaian tanpa bikin pusing cari receh hilang.',
              'Enter your real account balance now. Any gap is automatically recorded as an adjustment.',
            )}
          </p>
          <div>
            <label htmlFor="rec-actual" className="block text-xs font-semibold mb-2">
              {bi('Saldo Asli', 'Actual Balance')} ({recTarget?.currency})
            </label>
            <MoneyInput
              id="rec-actual"
              currency={recTarget?.currency || baseCurrency}
              allowNegative
              required
              autoFocus
              value={recActual}
              onChange={setRecActual}
              className="input-field font-mono-num text-lg font-bold"
            />
          </div>
          <div>
            <label htmlFor="rec-note" className="block text-xs font-semibold mb-2">{bi('Catatan (opsional)', 'Note (optional)')}</label>
            <input id="rec-note" value={recNote} onChange={(e) => setRecNote(e.target.value)} placeholder={bi('Mis. Cek saldo akhir pekan', 'e.g. Weekend balance check')} className="input-field" />
          </div>
          {recErr && <div role="alert" className="text-xs font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] px-3.5 py-2.5 rounded-[9px]">{recErr}</div>}
          <div className="flex gap-2.5 pt-1">
            <button type="button" className="btn btn-secondary flex-1" onClick={() => recDlgRef.current?.close()}>{bi('Batal', 'Cancel')}</button>
            <button type="submit" className="btn btn-primary flex-1" disabled={busy}>{bi('Cocokkan', 'Reconcile')}</button>
          </div>
        </form>
      </dialog>
    </div>
  )
}
