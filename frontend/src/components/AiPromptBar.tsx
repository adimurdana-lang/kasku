import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  CornerDownLeft,
  Camera,
  X,
  Clock,
  Check,
  PencilLine,
  ArrowUpRight,
  Cpu,
  Calendar,
  Loader2,
  Sparkles,
} from 'lucide-react'
import type { Account, AiCommandResponse, BucketKey, Category, PageRoute, SummaryResponse, Transaction } from '../types'
import { api } from '../lib/api'
import {
  formatDateShort,
  formatMoney,
  localizeAccountName,
  localizeCategoryName,
} from '../lib/format'
import { usePreferences } from '../lib/preferences'
import { useToast } from '../lib/toast'
import { StatusChip } from './StatusBadge'
import { CustomSelect } from './ui/CustomSelect'
import { KasKuMascot } from './KasKuMascot'
import { DuplicateGuardDialog } from './DuplicateGuardDialog'
import { checkTransactionDuplicate, type DuplicateMatch } from '../lib/duplicateCheck'
import type { TxDraftInitial } from './TransactionSheet'

interface Props {
  accounts: Account[]
  categories: Category[]
  transactions?: Transaction[]
  summary?: SummaryResponse | null
  baseCurrency: string
  geminiEnabled: boolean
  onRefreshAll: () => void
  onEditDraft: (draft: TxDraftInitial) => void
  onNavigate: (route: PageRoute, bucket?: BucketKey) => void
  onOpenFullChat?: (prefillPrompt?: string) => void
  variant?: 'dock' | 'inline'
  onDone?: () => void
}

const EXAMPLE_CHIPS_ID = [
  'kopi Rp28.000',
  'aman gak beli router 350rb?',
  'boros apa bulan ini?',
  'kenapa QRIS terasa enteng?',
]

const EXAMPLE_CHIPS_EN = [
  'coffee Rp28.000',
  'can I buy a 350k router?',
  'where am I overspending?',
  'why does tap-to-pay feel free?',
]

export function AiPromptBar({
  accounts,
  categories,
  transactions = [],
  summary,
  baseCurrency,
  geminiEnabled,
  onRefreshAll,
  onEditDraft,
  onNavigate,
  onOpenFullChat,
  variant = 'dock',
  onDone,
}: Props) {
  const { lang, bi } = usePreferences()
  const toast = useToast()
  const exampleChips = lang === 'en' ? EXAMPLE_CHIPS_EN : EXAMPLE_CHIPS_ID
  const activeAccounts = useMemo(() => accounts.filter((a) => !a.is_archived), [accounts])

  const [prompt, setPrompt] = useState('')
  const [focused, setFocused] = useState(false)
  const [loading, setLoading] = useState(false)
  const [dupMatch, setDupMatch] = useState<DuplicateMatch | null>(null)
  const [analyzingText, setAnalyzingText] = useState('')
  const [result, setResult] = useState<AiCommandResponse | null>(null)
  const [draftAccountId, setDraftAccountId] = useState('')
  const [draftCategoryId, setDraftCategoryId] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const isInline = variant === 'inline'

  useEffect(() => {
    if (isInline) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      e.preventDefault()
      inputRef.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isInline])

  const runPrompt = async (text: string) => {
    const cleaned = text.trim()
    if (!cleaned || loading) return
    setLoading(true)
    setAnalyzingText(cleaned)
    setError('')
    setMessage('')
    setResult(null)
    try {
      const res = await api<AiCommandResponse>('/api/ai/command', {
        method: 'POST',
        body: JSON.stringify({ prompt: cleaned, lang }),
      })
      if (res.intent === 'navigate' && res.auto_navigate) {
        setResult(res)
        setDraftAccountId('')
        setDraftCategoryId('')
        onDone?.()
        onNavigate(res.auto_navigate)
        return
      }
      setResult(res)
      if (res.draft) {
        setDraftAccountId(res.draft.account_id || activeAccounts[0]?.id || '')
        setDraftCategoryId(res.draft.category_id || '')
      } else {
        setDraftAccountId('')
        setDraftCategoryId('')
      }
    } catch (err: any) {
      setError(err?.message || bi('Perintah gagal diproses', 'Command could not be processed'))
    } finally {
      setLoading(false)
      setAnalyzingText('')
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    await runPrompt(prompt)
  }

  const handleDismiss = () => {
    const hadError = Boolean(error)
    setResult(null)
    setError('')
    setMessage('')
    if (!hadError) {
      setPrompt('')
    }
  }

  const handleActionJump = (route: PageRoute, bucket?: BucketKey) => {
    setResult(null)
    setPrompt('')
    setError('')
    setMessage('')
    onDone?.()
    onNavigate(route, bucket)
  }

  const performSaveDraft = async () => {
    if (!result?.draft) return
    const d = result.draft
    const accountId = draftAccountId || d.account_id || activeAccounts[0]?.id
    if (!accountId) {
      setError(bi('Belum ada dompet aktif', 'No active wallet found'))
      return
    }
    setLoading(true)
    try {
      await api('/api/transactions', {
        method: 'POST',
        body: JSON.stringify({
          type: d.type,
          account_id: accountId,
          to_account_id: d.to_account_id || undefined,
          category_id: d.type !== 'transfer' ? (draftCategoryId || undefined) : undefined,
          amount_minor: d.amount_minor,
          currency: d.currency,
          occurred_at: d.occurred_at,
          note: d.note,
          source: d.source || 'ai_text',
        }),
      })
      setResult(null)
      setPrompt('')
      const okMsg = bi('Transaksi berhasil disimpan.', 'Transaction saved.')
      setMessage(okMsg)
      toast.success(okMsg)
      onRefreshAll()
    } catch (err: any) {
      setError(err?.message || bi('Gagal menyimpan transaksi', 'Failed to save transaction'))
    } finally {
      setLoading(false)
    }
  }

  const handleSaveDraft = async () => {
    if (!result?.draft) return
    const d = result.draft
    const accountId = draftAccountId || d.account_id || activeAccounts[0]?.id
    if (!accountId) {
      setError(bi('Belum ada dompet aktif', 'No active wallet found'))
      return
    }
    const hit = checkTransactionDuplicate(
      {
        type: d.type,
        amount_minor: d.amount_minor,
        currency: d.currency,
        account_id: accountId,
        category_id: d.type !== 'transfer' ? (draftCategoryId || null) : null,
        occurred_at: d.occurred_at,
        note: d.note,
      },
      transactions,
      summary,
      categories,
      lang,
    )
    if (hit) {
      setDupMatch(hit)
      return
    }
    await performSaveDraft()
  }

  const handleParkCooling = async () => {
    if (!result) return
    setLoading(true)
    try {
      await api('/api/cooling', {
        method: 'POST',
        body: JSON.stringify({
          name: result.extracted_name || prompt,
          amount_minor: result.extracted_amount_minor || 100000,
          currency: result.extracted_currency || baseCurrency,
          category_id: result.category_id || undefined,
          reason: bi('Diparkir dari cek Pre-Spend (aturan tunggu 48 jam)', 'Parked from Pre-Spend check (48-hour cooling rule)'),
        }),
      })
      setResult(null)
      setPrompt('')
      const okMsg = bi('Barang diparkir 48 jam di daftar tunggu.', 'Item parked for 48h in the Cooling list.')
      setMessage(okMsg)
      toast.success(okMsg)
      onRefreshAll()
    } catch (err: any) {
      setError(err?.message || bi('Gagal menambahkan ke daftar tunggu', 'Failed to add to cooling list'))
    } finally {
      setLoading(false)
    }
  }

  const handleReceiptPick = async (file: File) => {
    setLoading(true)
    setAnalyzingText(bi('Memindai foto struk...', 'Scanning receipt...'))
    setError('')
    setMessage('')
    setResult(null)
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await api<any>('/api/ai/scan-receipt', {
        method: 'POST',
        body: fd,
      })
      if (res?.draft) {
        onDone?.()
        onEditDraft({
          type: 'expense',
          amount_minor: res.draft.amount_minor || 0,
          currency: res.draft.currency || baseCurrency,
          occurred_at: res.draft.occurred_at,
          note: `${res.draft.merchant || ''} ${res.draft.note || ''}`.trim(),
          source: 'receipt_scan',
          receipt_path: res.receipt_path,
        })
      } else if (res?.receipt_path) {
        onDone?.()
        setMessage(res.message || bi('Foto struk tersimpan. Lengkapi nominal di form.', 'Receipt uploaded. Fill in the amount in the form.'))
        onEditDraft({
          type: 'expense',
          note: bi('Scan struk', 'Receipt scan'),
          source: 'receipt_scan',
          receipt_path: res.receipt_path,
        })
      } else if (res?.message) {
        setMessage(res.message)
      }
    } catch (err: any) {
      setError(err?.message || bi('Upload struk gagal', 'Receipt upload failed'))
    } finally {
      setLoading(false)
      setAnalyzingText('')
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const draftCategoryOptions = useMemo(() => {
    if (!result?.draft || result.draft.type === 'transfer') return []
    const kind = result.draft.type === 'income' ? 'income' : 'expense'
    return [
      { value: '', label: bi('Tanpa kategori', 'Uncategorized') },
      ...categories
        .filter((c) => !c.is_archived && c.kind === kind)
        .map((c) => ({
          value: c.id,
          label: localizeCategoryName(c.name, lang),
          dotColor: c.color,
        })),
    ]
  }, [result, categories, lang, bi])

  const hasFeedback = Boolean(loading || result || error || message)

  return (
    <div className={isInline ? 'flex flex-col gap-3' : 'relative max-w-[820px] mx-auto'}>
      {/* Popover result card above dock (or inline flow in mobile modal) */}
      <div
        aria-live="polite"
        className={
          isInline
            ? 'flex flex-col gap-2'
            : hasFeedback
            ? 'absolute bottom-[calc(100%+14px)] inset-x-0 z-30'
            : ''
        }
      >
        {hasFeedback && (
          <div className="kasku-popover-up surface-card p-5 shadow-[var(--shadow-float)] border-[var(--accent-cobalt-border)]">
            {loading && !result ? (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 text-sm font-bold text-[var(--ink-primary)]">
                    <KasKuMascot mood="thinking" size={26} />
                    <Loader2 size={14} className="animate-spin text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
                    <span>{bi('Sedang menganalisa...', 'Analyzing...')}</span>
                    <span className="kasku-dot-wave" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                    <Sparkles size={11} aria-hidden="true" />
                    {geminiEnabled ? 'Gemini 3.5 Flash Lite' : bi('Mesin Lokal', 'Local Engine')}
                  </span>
                </div>
                <div className="flex flex-col gap-1">
                  {analyzingText && (
                    <div className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                      &ldquo;{analyzingText}&rdquo;
                    </div>
                  )}
                  <p className="text-xs text-[var(--ink-muted)] m-0">
                    {bi(
                      'Mengecek saldo dompet, 4 pos anggaran & pola pengeluaranmu',
                      'Checking wallets, 4 buckets & spending pattern',
                    )}
                  </p>
                </div>
                <div className="kasku-shimmer-bar" aria-hidden="true" />
              </div>
            ) : (
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 flex-1 flex flex-col gap-3">
                {/* Engine badge + quick upgrade prompt when running local */}
                {result && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-hairline)]">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
                      <Cpu size={12} className="text-[var(--accent-primary)]" aria-hidden="true" />
                      {result.engine === 'gemini'
                        ? result.model === 'gemini-flash-lite-latest'
                          ? 'Gemini Flash Lite'
                          : 'Gemini 3.5 Flash Lite'
                        : bi('Parser Lokal', 'Local Engine')}
                    </span>
                    {!geminiEnabled && result.engine !== 'gemini' && (
                      <button
                        type="button"
                        onClick={() => handleActionJump('settings')}
                        className="text-[11.5px] font-semibold text-[var(--accent-primary)] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                      >
                        {bi('Aktifkan Gemini Gratis →', 'Connect Free Gemini →')}
                      </button>
                    )}
                  </div>
                )}

                {error && <p role="alert" className="text-sm font-medium text-[var(--neg-text)]">{error}</p>}
                {message && <p className="text-sm font-medium text-[var(--pos-text)]">{message}</p>}

                {/* Interactive Draft Transaction Preview */}
                {result?.intent === 'draft_transaction' && result.draft && (
                  <div className="flex flex-col gap-3.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-xs font-semibold px-2.5 py-0.5 rounded-[7px] bg-[var(--accent-cobalt-soft)] text-[var(--accent-cobalt)]">
                        {result.draft.type === 'expense'
                          ? bi('Keluar', 'Expense')
                          : result.draft.type === 'income'
                          ? bi('Masuk', 'Income')
                          : bi('Transfer', 'Transfer')}
                      </span>
                      <span className="font-mono-num font-bold text-lg text-[var(--ink-primary)]">
                        {formatMoney(result.draft.amount_minor, result.draft.currency, lang)}
                      </span>
                      <span className="text-sm font-semibold text-[var(--ink-primary)] truncate">
                        {result.draft.note}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs text-[var(--ink-muted)] font-mono-num">
                        <Calendar size={12} aria-hidden="true" />
                        {formatDateShort(result.draft.occurred_at, lang)}
                      </span>
                    </div>

                    <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                      {result.answer}
                    </p>

                    {/* Inline Wallet Selector Chips */}
                    {activeAccounts.length > 0 && (
                      <div className="flex flex-col gap-1.5">
                        <span
                          className={`text-[11.5px] font-semibold ${
                            result.draft.wallet_explicit === false
                              ? 'text-[var(--accent-primary)]'
                              : 'text-[var(--ink-muted)]'
                          }`}
                        >
                          {result.draft.wallet_explicit === false
                            ? bi('Pilih dompet pembayaran:', 'Which wallet did you pay from?')
                            : bi('Dompet:', 'Wallet:')}
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {activeAccounts.map((a) => {
                            const selected = (draftAccountId || result.draft?.account_id) === a.id
                            return (
                              <button
                                key={a.id}
                                type="button"
                                onClick={() => setDraftAccountId(a.id)}
                                className={`text-xs font-semibold px-3 py-1.5 rounded-[8px] border cursor-pointer transition-colors ${
                                  selected
                                    ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]'
                                    : 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border-[var(--border-hairline)] hover:border-[var(--accent-primary-border)] hover:text-[var(--ink-primary)]'
                                }`}
                              >
                                {localizeAccountName(a.name, lang)} ({a.currency})
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}

                    {/* Inline Category Selector (expense/income only) */}
                    {result.draft.type !== 'transfer' && draftCategoryOptions.length > 1 && (
                      <div className="max-w-[260px]">
                        <span className="block text-[11.5px] font-semibold text-[var(--ink-muted)] mb-1">
                          {bi('Kategori:', 'Category:')}
                        </span>
                        <CustomSelect
                          compact
                          value={draftCategoryId}
                          onChange={setDraftCategoryId}
                          options={draftCategoryOptions}
                          ariaLabel={bi('Pilih kategori', 'Select category')}
                        />
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button type="button" className="btn btn-primary" onClick={handleSaveDraft} disabled={loading}>
                        <Check size={15} /> {bi('Simpan', 'Save')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => {
                          onDone?.()
                          onEditDraft({
                            ...result.draft!,
                            account_id: draftAccountId || result.draft!.account_id,
                            category_id: draftCategoryId || result.draft!.category_id,
                          })
                          setResult(null)
                          setPrompt('')
                        }}
                      >
                        <PencilLine size={15} /> {bi('Edit Detail', 'Edit Details')}
                      </button>
                    </div>
                  </div>
                )}

                {/* Pre-spend check */}
                {result?.intent === 'pre_spend_check' && (
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusChip status={result.verdict || 'caution'} />
                      {result.extracted_amount_minor ? (
                        <span className="text-xs font-mono-num font-semibold text-[var(--ink-secondary)]">
                          {formatMoney(result.extracted_amount_minor, result.extracted_currency || baseCurrency, lang)}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-sm text-[var(--ink-primary)] leading-relaxed">{result.answer}</p>
                    {result.suggest_cooling && (
                      <div>
                        <button type="button" className="btn btn-obsidian" onClick={handleParkCooling} disabled={loading}>
                          <Clock size={15} /> {bi('Parkir 48 Jam', 'Park for 48h')}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Insight / Education / Navigate */}
                {(result?.intent === 'insight' ||
                  result?.intent === 'education' ||
                  result?.intent === 'navigate') && (
                  <p className="text-sm text-[var(--ink-primary)] leading-relaxed">{result.answer}</p>
                )}

                {/* Direct official page action links */}
                {result?.actions && result.actions.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--border-hairline)]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-semibold text-[var(--ink-muted)]">
                        {bi('Lanjut ke:', 'Jump to:')}
                      </span>
                      {result.actions.map((act) => (
                        <button
                          key={`${act.route}-${act.bucket || ''}`}
                          type="button"
                          onClick={() => handleActionJump(act.route, act.bucket)}
                          className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-full bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] border border-[var(--accent-primary-border)] cursor-pointer hover:brightness-95 transition"
                        >
                          <span>{act.label}</span>
                          <ArrowUpRight size={13} aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                    {onOpenFullChat && (
                      <button
                        type="button"
                        onClick={() => {
                          const p = prompt.trim()
                          setResult(null)
                          setPrompt('')
                          onDone?.()
                          onOpenFullChat(p || undefined)
                        }}
                        className="text-[11.5px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--accent-primary)] bg-transparent border-0 p-1 cursor-pointer transition-colors"
                      >
                        {bi('Bahas di Chat Penuh ↗', 'Open Full Chat ↗')}
                      </button>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                className="btn btn-ghost btn-icon shrink-0 min-h-[34px] w-[34px]"
                onClick={handleDismiss}
                aria-label={bi('Tutup hasil', 'Dismiss result')}
              >
                <X size={16} />
              </button>
            </div>
            )}
          </div>
        )}
      </div>

      {/* Quick example chips */}
      {!loading && (isInline || (focused && !prompt.trim() && !result)) && (
        <div
          className={
            isInline
              ? 'flex flex-wrap gap-1.5'
              : 'kasku-popover-up absolute bottom-[calc(100%+14px)] inset-x-0 z-20 flex flex-wrap gap-1.5'
          }
        >
          {exampleChips.map((chip) => (
            <button
              key={chip}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault()
                setPrompt(chip)
                runPrompt(chip)
              }}
              className="text-xs font-medium px-3 py-1.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--ink-secondary)] hover:text-[var(--accent-cobalt)] hover:border-[var(--accent-cobalt-border)] hover:bg-[var(--accent-cobalt-soft)] cursor-pointer shadow-sm transition-colors"
            >
              {chip}
            </button>
          ))}
        </div>
      )}

      {/* Command input bar (2-row stacked layout for inline mobile quick-capture so text never clips) */}
      {isInline ? (
        <form
          onSubmit={handleSubmit}
          noValidate
          className={`flex flex-col gap-2.5 rounded-[14px] p-3 border transition-shadow ${
            focused
              ? 'bg-[var(--bg-surface)] border-[var(--accent-primary)] shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent-primary)_18%,transparent)]'
              : 'bg-[var(--bg-subtle)] border-[var(--border-strong)]'
          }`}
        >
          <input
            ref={inputRef}
            type="text"
            value={prompt}
            onFocus={() => setFocused(true)}
            onBlur={() => setTimeout(() => setFocused(false), 140)}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={bi('Ketik: "kopi 28rb" atau tanya AI...', 'Type: "coffee 28k" or ask AI...')}
            aria-label={bi('Perintah cepat keuangan', 'Quick finance command')}
            className="w-full min-w-0 bg-transparent border-0 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none py-1"
          />

          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--border-hairline)]">
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) handleReceiptPick(f)
              }}
            />
            <button
              type="button"
              className="btn btn-secondary rounded-full min-h-[36px] px-3 text-xs shrink-0"
              onClick={() => fileRef.current?.click()}
              disabled={loading}
              aria-label={bi('Scan foto struk', 'Scan receipt photo')}
            >
              <Camera size={15} aria-hidden="true" />
              <span>{bi('Scan Struk', 'Scan Receipt')}</span>
            </button>

            <button
              type="submit"
              disabled={loading || !prompt.trim()}
              className="btn btn-primary rounded-full min-h-[36px] px-4 text-xs shrink-0 disabled:opacity-45"
              aria-label={bi('Kirim perintah', 'Submit command')}
            >
              {loading ? (
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              ) : (
                <CornerDownLeft size={14} aria-hidden="true" />
              )}
              <span>{loading ? bi('Analisa...', 'Analyzing...') : bi('Proses', 'Run')}</span>
            </button>
          </div>
        </form>
      ) : (
        <form
          onSubmit={handleSubmit}
          noValidate
          className={`flex items-center gap-2.5 rounded-[12px] pl-4 pr-2 py-1.5 border transition-shadow ${
            focused
              ? 'bg-[var(--bg-surface)] border-[var(--accent-primary)] shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent-primary)_18%,transparent)]'
              : 'bg-[var(--bg-subtle)] border-[var(--border-strong)]'
          }`}
        >
          <input
            ref={inputRef}
            type="text"
            value={prompt}
            onFocus={() => setFocused(true)}
            onBlur={() => setTimeout(() => setFocused(false), 140)}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={bi(
              'Ketik cepat (/): "kopi 28rb", "aman gak beli router 350rb?", "buka edukasi"',
              'Quick command (/): "coffee 28k", "can I buy a 350k router?", "open learn"',
            )}
            aria-label={bi('Perintah cepat keuangan', 'Quick finance command')}
            className="flex-1 min-w-0 bg-transparent border-0 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none py-1.5"
          />

          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) handleReceiptPick(f)
            }}
          />
          <button
            type="button"
            className="btn btn-ghost btn-icon shrink-0 min-h-[36px] w-[36px]"
            onClick={() => fileRef.current?.click()}
            disabled={loading}
            title={bi('Scan foto struk', 'Scan receipt photo')}
            aria-label={bi('Scan foto struk', 'Scan receipt photo')}
          >
            <Camera size={17} />
          </button>

          {onOpenFullChat && (
            <button
              type="button"
              onClick={() => {
                const p = prompt.trim()
                setPrompt('')
                onOpenFullChat(p || undefined)
              }}
              className="hidden sm:inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-full text-[var(--accent-primary)] bg-[var(--accent-primary-soft)] hover:brightness-95 border-0 cursor-pointer shrink-0 transition"
              title={bi('Buka ruang chat AI penuh', 'Open full AI chat workspace')}
            >
              <span>{bi('Chat Penuh', 'Full Chat')}</span>
              <ArrowUpRight size={13} aria-hidden="true" />
            </button>
          )}

          <button
            type="submit"
            disabled={loading || !prompt.trim()}
            className="btn btn-primary rounded-full min-h-[36px] px-4 shrink-0 disabled:opacity-45"
            aria-label={bi('Kirim perintah', 'Submit command')}
          >
            {loading ? (
              <Loader2 size={15} className="animate-spin" aria-hidden="true" />
            ) : (
              <CornerDownLeft size={15} aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {loading ? bi('Analisa...', 'Analyzing...') : bi('Proses', 'Run')}
            </span>
          </button>
        </form>
      )}

      <DuplicateGuardDialog
        match={dupMatch}
        busy={loading}
        onCancel={() => setDupMatch(null)}
        onParkCooling={
          result?.draft?.type === 'expense'
            ? () => {
                setDupMatch(null)
                handleParkCooling()
              }
            : undefined
        }
        onViewExisting={() => {
          const target = dupMatch?.targetRoute || 'transactions'
          setDupMatch(null)
          handleActionJump(target)
        }}
        onProceed={() => {
          setDupMatch(null)
          performSaveDraft()
        }}
      />
    </div>
  )
}
