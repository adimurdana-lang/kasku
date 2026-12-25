import { useState, type FormEvent } from 'react'
import { Clock, Check, X, Plus, Trash2, Hourglass } from 'lucide-react'
import type { Account, Category, CoolingItem } from '../types'
import { api } from '../lib/api'
import {
  formatMoney,
  localizeAccountName,
  localizeCategoryName,
  toMinor,
} from '../lib/format'
import { usePreferences, type Lang } from '../lib/preferences'
import { useToast } from '../lib/toast'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { DuplicateGuardDialog } from '../components/DuplicateGuardDialog'
import { checkCoolingDuplicate, type DuplicateMatch } from '../lib/duplicateCheck'
import { CustomSelect } from '../components/ui/CustomSelect'
import { MoneyInput } from '../components/ui/MoneyInput'
import { AnimatedMoney, AnimatedNumber } from '../components/ui/AnimatedMoney'

interface Props {
  items: CoolingItem[]
  totalSaved: number
  thresholdMinor: number
  accounts: Account[]
  categories: Category[]
  baseCurrency: string
  monthlyIncomeMinor?: number
  onRefresh: () => void
}

function formatRemaining(unlockAtSec: number, lang: Lang): string {
  const diff = unlockAtSec - Math.floor(Date.now() / 1000)
  if (diff <= 0) return lang === 'en' ? 'Ready to decide' : 'Siap diputuskan'
  const hrs = Math.floor(diff / 3600)
  const mins = Math.floor((diff % 3600) / 60)
  return lang === 'en' ? `${hrs}h ${mins}m left` : `${hrs} jam ${mins} mnt lagi`
}

export function CoolingPage({
  items,
  totalSaved,
  thresholdMinor,
  accounts,
  categories,
  baseCurrency,
  monthlyIncomeMinor = 0,
  onRefresh,
}: Props) {
  const { lang, bi } = usePreferences()
  const toast = useToast()
  const activeAccounts = accounts.filter((a) => !a.is_archived)
  const hourlyWage = monthlyIncomeMinor > 0 ? monthlyIncomeMinor / 160 : 0
  const toWorkHours = (amtMinor: number) => (hourlyWage > 0 && amtMinor > 0 ? amtMinor / hourlyWage : 0)
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [estUses, setEstUses] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [reason, setReason] = useState('')
  const [buyAccountId, setBuyAccountId] = useState(activeAccounts[0]?.id || '')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmItem, setConfirmItem] = useState<CoolingItem | null>(null)
  const [confirmBuy, setConfirmBuy] = useState<CoolingItem | null>(null)
  const [dupMatch, setDupMatch] = useState<DuplicateMatch | null>(null)

  const performCreate = async () => {
    const trimmed = name.trim()
    const amtMinor = toMinor(amount, baseCurrency)
    setBusy(true)
    try {
      await api('/api/cooling', {
        method: 'POST',
        body: JSON.stringify({
          name: trimmed,
          amount_minor: amtMinor,
          currency: baseCurrency,
          category_id: categoryId || undefined,
          reason,
        }),
      })
      setName('')
      setAmount('')
      setEstUses('')
      setReason('')
      toast.success(bi(`"${trimmed}" diparkir selama 48 jam.`, `"${trimmed}" parked for 48 hours.`))
      onRefresh()
    } catch (e: any) {
      setErr(e?.message || bi('Gagal menambah barang tunggu', 'Failed to add cooling item'))
    } finally {
      setBusy(false)
    }
  }

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    const trimmed = name.trim()
    if (!trimmed) {
      setErr(bi('Nama barang wajib diisi.', 'Item name is required.'))
      return
    }
    const amtMinor = toMinor(amount, baseCurrency)
    if (amtMinor <= 0) {
      setErr(bi('Harga barang harus lebih dari 0.', 'Item price must be greater than 0.'))
      return
    }
    const hit = checkCoolingDuplicate(
      { name: trimmed, amount_minor: amtMinor, currency: baseCurrency, category_id: categoryId || undefined },
      items,
      lang,
    )
    if (hit) {
      setDupMatch(hit)
      return
    }
    await performCreate()
  }

  const handleDecision = async (item: CoolingItem, status: 'skipped' | 'bought') => {
    setErr('')
    setBusy(true)
    try {
      await api(`/api/cooling/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          account_id: status === 'bought' ? buyAccountId || activeAccounts[0]?.id : undefined,
        }),
      })
      if (status === 'skipped') {
        toast.success(
          bi(
            `Batal beli! Hemat ${formatMoney(item.amount_minor, item.currency, lang)}.`,
            `Skipped! Saved ${formatMoney(item.amount_minor, item.currency, lang)}.`,
          ),
        )
      } else {
        toast.success(bi(`"${item.name}" dicatat sebagai pembelian.`, `"${item.name}" logged as purchased.`))
      }
      setConfirmBuy(null)
      onRefresh()
    } catch (e: any) {
      setErr(e?.message || bi('Gagal memperbarui keputusan', 'Failed to update decision'))
    } finally {
      setBusy(false)
    }
  }

  const handleDeleteConfirm = async () => {
    if (!confirmItem) return
    setBusy(true)
    try {
      await api(`/api/cooling/${confirmItem.id}`, { method: 'DELETE' })
      toast.success(bi('Item dihapus dari daftar tunggu.', 'Item removed from cooling list.'))
      setConfirmItem(null)
      onRefresh()
    } catch (e: any) {
      setErr(e?.message || bi('Gagal menghapus item', 'Failed to delete item'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="text-[13.5px] text-[var(--ink-secondary)] leading-relaxed">
        {bi('Tahan pembelian di atas ', 'Pause non-essential buys above ')}
        <strong className="money-val">{formatMoney(thresholdMinor, baseCurrency, lang)}</strong>
        {bi(
          ' selama 48 jam biar nggak beli cuma karena tergiur spek atau diskon.',
          ' for 48 hours so specs or flash sales do not decide for you.',
        )}
      </p>

      {err && <div role="alert" className="text-xs font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] px-4 py-3 rounded-[10px]">{err}</div>}

      <div data-tour="cooling-hero" className="card-finstack-mint rounded-[22px] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-[var(--ink-secondary)]">{bi('Total uang terselamatkan dari batal beli', 'Total money saved by skipping')}</div>
          <div className="font-mono-num font-bold text-3xl mt-1.5 money-val text-[var(--pos-text)]">
            <AnimatedMoney
              value={totalSaved}
              format={(n) => formatMoney(n, baseCurrency, lang)}
            />
          </div>
        </div>
        <div className="text-xs text-[var(--ink-secondary)] max-w-[360px] leading-relaxed">
          {bi('Tanya sebelum beli: ', 'Ask before buying: ')}
          <span className="font-semibold text-[var(--ink-primary)]">
            &quot;{bi(
              'Beneran butuh dipakai sekarang, atau cuma seru pas dibayangin?',
              'Do I actually need this now, or just like the idea of owning it?',
            )}&quot;
          </span>
        </div>
      </div>

      <section data-tour="cooling-form" className="surface-card p-6 flex flex-col gap-5">
        <h2 className="text-base font-bold">{bi('Parkir Barang Baru', 'Park a New Item')}</h2>
        <form onSubmit={handleCreate} noValidate className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cool-name" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">{bi('Nama Barang', 'Item Name')}</label>
            <input id="cool-name" required value={name} onChange={(e) => setName(e.target.value)} placeholder={bi('Mis. Router MikroTik / Keyboard baru', 'e.g. MikroTik Router / Mechanical keyboard')} className="input-field" />
          </div>
          <div>
            <label htmlFor="cool-amt" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">{bi('Harga', 'Price')} ({baseCurrency})</label>
            <MoneyInput id="cool-amt" currency={baseCurrency} required value={amount} onChange={setAmount} placeholder="350.000" />
            <div className="flex flex-wrap items-center gap-1.5 mt-1.5 min-h-[24px]">
              {toWorkHours(toMinor(amount, baseCurrency)) > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] text-[11px] font-semibold font-mono-num">
                  <Hourglass size={11} aria-hidden="true" />
                  <span>
                    ≈ <AnimatedNumber value={toWorkHours(toMinor(amount, baseCurrency))} decimals={1} /> {bi('jam kerja', 'work hrs')}
                  </span>
                </span>
              )}
              {(() => {
                const amtMinor = toMinor(amount, baseCurrency)
                const uses = Math.max(0, Number(estUses) || 0)
                if (amtMinor <= 0 || uses <= 0) return null
                const cpu = Math.round(amtMinor / uses)
                const verdict =
                  baseCurrency === 'IDR'
                    ? cpu <= 5_000
                      ? { label: bi('Super Worth', 'Great Value'), cls: 'bg-[var(--pos-bg)] text-[var(--pos-text)]' }
                      : cpu <= 25_000
                      ? { label: bi('Wajar', 'Fair'), cls: 'bg-[var(--warn-bg)] text-[var(--warn-text)]' }
                      : { label: bi('Mahal / pakai', 'Pricey / use'), cls: 'bg-[var(--neg-bg)] text-[var(--neg-text)]' }
                    : { label: bi('Per pakai', 'Per use'), cls: 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)]' }
                return (
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold font-mono-num ${verdict.cls}`}>
                    <span>
                      <AnimatedMoney value={cpu} format={(n) => formatMoney(n, baseCurrency, lang)} />/{bi('pakai', 'use')} · {verdict.label}
                    </span>
                  </span>
                )
              })()}
            </div>
          </div>
          <div>
            <label htmlFor="cool-uses" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">
              {bi('Perkiraan dipakai berapa kali? (opsional)', 'Estimated uses? (optional)')}
            </label>
            <div className="flex items-center gap-2">
              <input
                id="cool-uses"
                type="number"
                min="1"
                value={estUses}
                onChange={(e) => setEstUses(e.target.value)}
                placeholder="100"
                className="input-field font-mono-num flex-1"
              />
              {['10', '50', '365'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setEstUses(preset)}
                  className={`px-2.5 py-2 rounded-[9px] text-xs font-mono-num font-semibold border cursor-pointer transition-colors ${
                    estUses === preset
                      ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] border-[var(--btn-primary-bg)]'
                      : 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  {preset}x
                </button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="cool-cat" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">{bi('Kategori (opsional)', 'Category (optional)')}</label>
            <CustomSelect
              id="cool-cat"
              value={categoryId}
              onChange={setCategoryId}
              placeholder={bi('Pilih...', 'Choose...')}
              ariaLabel={bi('Kategori', 'Category')}
              options={[
                { value: '', label: bi('Pilih...', 'Choose...') },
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
            <label htmlFor="cool-reason" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">{bi('Kenapa kepengin beli?', 'Why does it feel tempting?')}</label>
            <input id="cool-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={bi('Mis. Spek lebih kencang padahal yg lama masih jalan', 'e.g. Faster specs even though current one works')} className="input-field" />
          </div>
          <div className="sm:col-span-2 flex justify-end pt-1">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              <Plus size={15} /> {bi('Mulai Hitung 48 Jam', 'Start 48h Timer')}
            </button>
          </div>
        </form>
      </section>

      <div className="flex flex-col gap-3.5">
        {items.length === 0 ? (
          <div className="surface-card p-6 text-sm text-[var(--ink-muted)]">
            {bi('Belum ada barang di daftar tunggu.', 'No items in the cooling list yet.')}
          </div>
        ) : (
          items.map((item) => (
            <div key={item.id} className="surface-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-col gap-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-[var(--ink-primary)]">{item.name}</span>
                  {item.status === 'waiting' && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-[7px] bg-[var(--accent-cobalt-soft)] text-[var(--accent-cobalt)]">
                      <Clock size={12} /> {formatRemaining(item.unlock_at, lang)}
                    </span>
                  )}
                  {item.status === 'skipped' && (
                    <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-[7px] bg-[var(--pos-bg)] text-[var(--pos-text)]">
                      {bi('Batal beli', 'Skipped')}
                    </span>
                  )}
                  {item.status === 'bought' && (
                    <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-[7px] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
                      {bi('Jadi dibeli', 'Purchased')}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 font-mono-num text-sm font-semibold text-[var(--ink-secondary)] money-val">
                  <span>{formatMoney(item.amount_minor, item.currency, lang)}</span>
                  {toWorkHours(item.amount_minor) > 0 && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
                      <Hourglass size={11} aria-hidden="true" />
                      ≈ {toWorkHours(item.amount_minor).toFixed(1)} {bi('jam kerja', 'work hrs')}
                    </span>
                  )}
                </div>
                {item.reason && <p className="text-xs text-[var(--ink-muted)] leading-relaxed">{item.reason}</p>}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {item.status === 'waiting' && (
                  <>
                    <button type="button" className="btn btn-primary min-h-[36px] text-xs" onClick={() => handleDecision(item, 'skipped')} disabled={busy}>
                      <X size={14} /> {bi('Batal Beli', 'Skip')}
                    </button>
                    <div className="min-w-[140px]">
                      <CustomSelect
                        compact
                        value={buyAccountId || activeAccounts[0]?.id || ''}
                        onChange={setBuyAccountId}
                        ariaLabel={bi('Dompet untuk pembelian', 'Wallet for purchase')}
                        options={activeAccounts.map((a) => ({
                          value: a.id,
                          label: localizeAccountName(a.name, lang),
                        }))}
                      />
                    </div>
                    <button type="button" className="btn btn-secondary min-h-[36px] text-xs" onClick={() => setConfirmBuy(item)} disabled={busy}>
                      <Check size={14} /> {bi('Jadi Beli', 'Buy')}
                    </button>
                  </>
                )}
                <button type="button" className="btn btn-ghost btn-icon md:min-h-[34px] md:w-[34px]" onClick={() => setConfirmItem(item)} aria-label={bi(`Hapus ${item.name}`, `Delete ${item.name}`)}>
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirmBuy)}
        tone="primary"
        title={bi(`Yakin jadi beli "${confirmBuy?.name}"?`, `Confirm buying "${confirmBuy?.name}"?`)}
        description={
          confirmBuy
            ? bi(
                `Nominal ${formatMoney(confirmBuy.amount_minor, confirmBuy.currency, lang)} akan dicatat keluar dari dompet terpilih.`,
                `${formatMoney(confirmBuy.amount_minor, confirmBuy.currency, lang)} will be logged from your selected wallet.`,
              )
            : ''
        }
        confirmLabel={bi('Catat Pembelian', 'Log Purchase')}
        busy={busy}
        onConfirm={() => confirmBuy && handleDecision(confirmBuy, 'bought')}
        onCancel={() => setConfirmBuy(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmItem)}
        title={bi(`Hapus "${confirmItem?.name}"?`, `Delete "${confirmItem?.name}"?`)}
        description={bi('Item ini akan dihapus dari daftar tunggu 48 jam.', 'This item will be removed from the 48-hour cooling list.')}
        confirmLabel={bi('Hapus Item', 'Delete Item')}
        busy={busy}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setConfirmItem(null)}
      />
      <DuplicateGuardDialog
        match={dupMatch}
        busy={busy}
        onCancel={() => setDupMatch(null)}
        onViewExisting={() => {
          setDupMatch(null)
          toast.info(bi('Cek barang yang sudah diparkir di daftar bawah.', 'Check the item already paused below.'))
        }}
        onProceed={() => {
          setDupMatch(null)
          performCreate()
        }}
      />
    </div>
  )
}
