import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  CornerDownLeft,
  Camera,
  Image as ImageIcon,
  X,
  Clock,
  Check,
  PencilLine,
  ArrowUpRight,
  Cpu,
  Calendar,
  Loader2,
  Sparkles,
  RotateCcw,
} from 'lucide-react'
import type { Account, AiCommandResponse, BucketKey, Category, PageRoute, SummaryResponse, Transaction } from '../types'
import { api } from '../lib/api'
import { prepareReceiptFile } from '../lib/compressReceipt'
import {
  formatAiNumbers,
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
  isDemo?: boolean
  aiQuotaUsed?: number
  aiQuotaLimit?: number
  onAiQuotaUpdate?: (used: number, limit?: number) => void
  onReloginSession?: () => void
  onRefreshAll: () => void
  onEditDraft: (draft: TxDraftInitial) => void
  onNavigate: (route: PageRoute, bucket?: BucketKey) => void
  onOpenFullChat?: (prefillPrompt?: string) => void
  variant?: 'dock' | 'inline'
  fillHeight?: boolean
  onDone?: () => void
}

interface QuickChatItem {
  id: string
  role: 'user' | 'assistant'
  text: string
  time: string
  result?: AiCommandResponse | null
  error?: boolean
  saved?: boolean
  parked?: boolean
  draftAccountId?: string
  draftCategoryId?: string
  sourcePrompt?: string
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

function makeMsgId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

function nowTimeHm() {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function AiPromptBar({
  accounts,
  categories,
  transactions = [],
  summary,
  baseCurrency,
  geminiEnabled,
  isDemo = false,
  aiQuotaUsed = 0,
  aiQuotaLimit = 50,
  onAiQuotaUpdate,
  onReloginSession,
  onRefreshAll,
  onEditDraft,
  onNavigate,
  onOpenFullChat,
  variant = 'dock',
  fillHeight = false,
  onDone,
}: Props) {
  const { lang, bi } = usePreferences()
  const toast = useToast()
  const exampleChips = lang === 'en' ? EXAMPLE_CHIPS_EN : EXAMPLE_CHIPS_ID
  const activeAccounts = useMemo(() => accounts.filter((a) => !a.is_archived), [accounts])

  const [prompt, setPrompt] = useState('')
  const [focused, setFocused] = useState(false)
  const [loading, setLoading] = useState(false)
  const [thread, setThread] = useState<QuickChatItem[]>([])
  const [dupState, setDupState] = useState<{ itemId: string; match: DuplicateMatch } | null>(null)
  const [scanMenuOpen, setScanMenuOpen] = useState(false)
  const [analyzingText, setAnalyzingText] = useState('')
  const [dockResult, setDockResult] = useState<AiCommandResponse | null>(null)
  const [dockAccountId, setDockAccountId] = useState('')
  const [dockCategoryId, setDockCategoryId] = useState('')
  const [dockError, setDockError] = useState('')
  const [dockMessage, setDockMessage] = useState('')

  const cameraRef = useRef<HTMLInputElement>(null)
  const galleryRef = useRef<HTMLInputElement>(null)
  const scanWrapRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const endRef = useRef<HTMLDivElement>(null)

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

  useEffect(() => {
    if (!scanMenuOpen) return
    const onDocDown = (e: MouseEvent) => {
      if (!scanWrapRef.current?.contains(e.target as Node)) {
        setScanMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocDown)
    return () => document.removeEventListener('mousedown', onDocDown)
  }, [scanMenuOpen])

  useEffect(() => {
    if (isInline && (thread.length > 0 || loading)) {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
    }
  }, [isInline, thread, loading])

  const appendUser = (text: string) => {
    setThread((prev) => [
      ...prev,
      { id: makeMsgId(), role: 'user', text, time: nowTimeHm() },
    ])
  }

  const appendAssistant = (patch: Omit<QuickChatItem, 'id' | 'role' | 'time'>) => {
    setThread((prev) => [
      ...prev,
      { id: makeMsgId(), role: 'assistant', time: nowTimeHm(), ...patch },
    ])
  }

  const aiExhausted = aiQuotaLimit > 0 && aiQuotaUsed >= aiQuotaLimit
  const aiRemaining = Math.max(0, aiQuotaLimit - aiQuotaUsed)

  const syncQuotaFromResponse = (res: any) => {
    const used = Number(res?.ai_prompts_used ?? res?.demo_ai_used)
    const limit = Number(res?.ai_prompts_limit ?? res?.demo_ai_limit)
    if (Number.isFinite(used)) {
      onAiQuotaUpdate?.(used, Number.isFinite(limit) && limit > 0 ? limit : undefined)
    }
  }

  const syncQuotaFromError = (err: any) => {
    const code = err?.code
    const data = err?.data
    if (code === 'DEMO_AI_LIMIT' || code === 'SESSION_AI_LIMIT') {
      const limit = Number(data?.ai_prompts_limit ?? data?.demo_ai_limit ?? aiQuotaLimit)
      const used = Number(data?.ai_prompts_used ?? data?.demo_ai_used ?? limit)
      onAiQuotaUpdate?.(used, limit)
    }
  }

  const runPrompt = async (text: string) => {
    const cleaned = text.trim()
    if (!cleaned || loading || aiExhausted) return
    // Immediately clear composer right after clicking Proses / pressing Enter
    setPrompt('')
    setScanMenuOpen(false)
    setLoading(true)
    setAnalyzingText(cleaned)
    setDockError('')
    setDockMessage('')
    setDockResult(null)
    if (isInline) {
      appendUser(cleaned)
    }

    try {
      const res = await api<AiCommandResponse>('/api/ai/command', {
        method: 'POST',
        body: JSON.stringify({ prompt: cleaned, lang }),
      })
      syncQuotaFromResponse(res)
      if (res.intent === 'navigate' && res.auto_navigate) {
        if (isInline) {
          appendAssistant({ text: res.answer, result: res, sourcePrompt: cleaned })
        }
        onDone?.()
        onNavigate(res.auto_navigate)
        return
      }
      if (isInline) {
        appendAssistant({
          text: res.answer,
          result: res,
          draftAccountId: res.draft?.account_id || activeAccounts[0]?.id || '',
          draftCategoryId: res.draft?.category_id || '',
          sourcePrompt: cleaned,
        })
      } else {
        setDockResult(res)
        setDockAccountId(res.draft?.account_id || activeAccounts[0]?.id || '')
        setDockCategoryId(res.draft?.category_id || '')
      }
    } catch (err: any) {
      syncQuotaFromError(err)
      const msg = err?.message || bi('Perintah gagal diproses', 'Command could not be processed')
      if (isInline) {
        appendAssistant({ text: msg, error: true, sourcePrompt: cleaned })
      } else {
        setDockError(msg)
      }
    } finally {
      setLoading(false)
      setAnalyzingText('')
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const current = prompt
    setPrompt('')
    await runPrompt(current)
  }

  const handleActionJump = (route: PageRoute, bucket?: BucketKey) => {
    setDockResult(null)
    setDockError('')
    setDockMessage('')
    onDone?.()
    onNavigate(route, bucket)
  }

  const performSaveDraft = async (itemId: string | null, res: AiCommandResponse, acctId: string, catId: string) => {
    if (!res.draft) return
    const d = res.draft
    if (!acctId) {
      const errMsg = bi('Belum ada dompet aktif', 'No active wallet found')
      if (isInline) appendAssistant({ text: errMsg, error: true })
      else setDockError(errMsg)
      return
    }
    setLoading(true)
    try {
      await api('/api/transactions', {
        method: 'POST',
        body: JSON.stringify({
          type: d.type,
          account_id: acctId,
          to_account_id: d.to_account_id || undefined,
          category_id: d.type !== 'transfer' ? (catId || undefined) : undefined,
          amount_minor: d.amount_minor,
          currency: d.currency,
          occurred_at: d.occurred_at,
          note: d.note,
          source: d.source || 'ai_text',
        }),
      })
      const okMsg = bi('Transaksi berhasil disimpan.', 'Transaction saved.')
      if (isInline && itemId) {
        setThread((prev) => prev.map((it) => (it.id === itemId ? { ...it, saved: true } : it)))
      } else {
        setDockResult(null)
        setDockMessage(okMsg)
      }
      toast.success(okMsg)
      onRefreshAll()
    } catch (err: any) {
      const msg = err?.message || bi('Gagal menyimpan transaksi', 'Failed to save transaction')
      if (isInline) appendAssistant({ text: msg, error: true })
      else setDockError(msg)
    } finally {
      setLoading(false)
    }
  }

  const handleSaveDraft = async (itemId: string | null, res: AiCommandResponse, acctId: string, catId: string) => {
    if (!res.draft) return
    const d = res.draft
    const finalAcct = acctId || d.account_id || activeAccounts[0]?.id || ''
    if (!finalAcct) {
      const errMsg = bi('Belum ada dompet aktif', 'No active wallet found')
      if (isInline) appendAssistant({ text: errMsg, error: true })
      else setDockError(errMsg)
      return
    }
    const hit = checkTransactionDuplicate(
      {
        type: d.type,
        amount_minor: d.amount_minor,
        currency: d.currency,
        account_id: finalAcct,
        category_id: d.type !== 'transfer' ? (catId || null) : null,
        occurred_at: d.occurred_at,
        note: d.note,
      },
      transactions,
      summary,
      categories,
      lang,
    )
    if (hit) {
      setDupState({ itemId: itemId || '__dock__', match: hit })
      return
    }
    await performSaveDraft(itemId, res, finalAcct, catId)
  }

  const handleParkCooling = async (itemId: string | null, res: AiCommandResponse, fallbackName: string) => {
    setLoading(true)
    try {
      await api('/api/cooling', {
        method: 'POST',
        body: JSON.stringify({
          name: res.extracted_name || fallbackName || bi('Rencana belanja', 'Planned buy'),
          amount_minor: res.extracted_amount_minor || 100000,
          currency: res.extracted_currency || baseCurrency,
          category_id: res.category_id || undefined,
          reason: bi('Diparkir dari cek Pre-Spend (aturan tunggu 48 jam)', 'Parked from Pre-Spend check (48-hour cooling rule)'),
        }),
      })
      const okMsg = bi('Barang diparkir 48 jam di daftar tunggu.', 'Item parked for 48h in the Cooling list.')
      if (isInline && itemId) {
        setThread((prev) => prev.map((it) => (it.id === itemId ? { ...it, parked: true } : it)))
      } else {
        setDockResult(null)
        setDockMessage(okMsg)
      }
      toast.success(okMsg)
      onRefreshAll()
    } catch (err: any) {
      const msg = err?.message || bi('Gagal menambahkan ke daftar tunggu', 'Failed to add to cooling list')
      if (isInline) appendAssistant({ text: msg, error: true })
      else setDockError(msg)
    } finally {
      setLoading(false)
    }
  }

  const handleReceiptPick = async (rawFile: File) => {
    setScanMenuOpen(false)
    setLoading(true)
    setAnalyzingText(bi('Memindai foto struk...', 'Scanning receipt...'))
    setDockError('')
    setDockMessage('')
    setDockResult(null)
    if (isInline) {
      appendUser(bi(`Scan struk: ${rawFile.name || 'foto kamera'}`, `Receipt scan: ${rawFile.name || 'camera photo'}`))
    }
    try {
      const file = await prepareReceiptFile(rawFile)
      const fd = new FormData()
      fd.append('file', file)
      const res = await api<any>('/api/ai/scan-receipt', {
        method: 'POST',
        body: fd,
      })
      syncQuotaFromResponse(res)
      if (res?.draft) {
        const msg = bi('Struk terbaca. Cek nominalnya di form detail sebelum simpan.', 'Receipt scanned. Review details in the form before saving.')
        if (isInline) appendAssistant({ text: msg })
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
        const msg = res.message || bi('Foto struk tersimpan. Lengkapi nominal di form.', 'Receipt uploaded. Fill in the amount in the form.')
        if (isInline) appendAssistant({ text: msg })
        else setDockMessage(msg)
        onDone?.()
        onEditDraft({
          type: 'expense',
          note: bi('Scan struk', 'Receipt scan'),
          source: 'receipt_scan',
          receipt_path: res.receipt_path,
        })
      } else if (res?.message) {
        if (isInline) appendAssistant({ text: res.message })
        else setDockMessage(res.message)
      }
    } catch (err: any) {
      syncQuotaFromError(err)
      const msg = err?.message || bi('Upload struk gagal', 'Receipt upload failed')
      if (isInline) appendAssistant({ text: msg, error: true })
      else setDockError(msg)
    } finally {
      setLoading(false)
      setAnalyzingText('')
      if (cameraRef.current) cameraRef.current.value = ''
      if (galleryRef.current) galleryRef.current.value = ''
    }
  }

  const getCategoryOptionsFor = (txType?: string) => {
    if (!txType || txType === 'transfer') return []
    const kind = txType === 'income' ? 'income' : 'expense'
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
  }

  const renderResultBody = (
    res: AiCommandResponse,
    opts: {
      itemId: string | null
      saved?: boolean
      parked?: boolean
      acctId: string
      catId: string
      sourcePrompt: string
      onAcctChange: (id: string) => void
      onCatChange: (id: string) => void
    },
  ) => {
    const catOpts = getCategoryOptionsFor(res.draft?.type)
    return (
      <div className="flex flex-col gap-2.5">
        {/* Engine badge */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[var(--border-hairline)]">
          <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
            <Cpu size={11} className="text-[var(--accent-primary)]" aria-hidden="true" />
            {res.engine === 'gemini'
              ? res.model === 'gemini-flash-lite-latest'
                ? 'Gemini Flash Lite'
                : 'Gemini 3.5 Flash Lite'
              : bi('Parser Lokal', 'Local Engine')}
          </span>
          {!geminiEnabled && res.engine !== 'gemini' && (
            <button
              type="button"
              onClick={() => handleActionJump('settings')}
              className="text-[11px] font-semibold text-[var(--accent-primary)] hover:underline bg-transparent border-0 p-0 cursor-pointer"
            >
              {bi('Aktifkan Gemini →', 'Connect Gemini →')}
            </button>
          )}
        </div>

        {/* Draft Transaction Card */}
        {res.intent === 'draft_transaction' && res.draft && (
          <div className="flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-[6px] bg-[var(--accent-cobalt-soft)] text-[var(--accent-cobalt)]">
                {res.draft.type === 'expense'
                  ? bi('Keluar', 'Expense')
                  : res.draft.type === 'income'
                  ? bi('Masuk', 'Income')
                  : 'Transfer'}
              </span>
              <span className="font-mono-num font-bold text-[15px] text-[var(--ink-primary)]">
                {formatMoney(res.draft.amount_minor, res.draft.currency, lang)}
              </span>
              <span className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                {res.draft.note}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ink-muted)] font-mono-num">
                <Calendar size={11} aria-hidden="true" />
                {formatDateShort(res.draft.occurred_at, lang)}
              </span>
            </div>

            <p className="text-[12.5px] text-[var(--ink-secondary)] leading-relaxed m-0 whitespace-pre-line">
              {formatAiNumbers(res.answer)}
            </p>

            {opts.saved ? (
              <div className="inline-flex self-start items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--pos-bg)] text-[var(--pos-text)] text-xs font-semibold">
                <Check size={13} aria-hidden="true" />
                <span>{bi('Tersimpan di Transaksi', 'Saved to Transactions')}</span>
              </div>
            ) : (
              <>
                {activeAccounts.length > 0 && (
                  <div className="flex flex-col gap-1">
                    <span
                      className={`text-[11px] font-semibold ${
                        res.draft.wallet_explicit === false ? 'text-[var(--accent-primary)]' : 'text-[var(--ink-muted)]'
                      }`}
                    >
                      {res.draft.wallet_explicit === false
                        ? bi('Pilih dompet pembayaran:', 'Which wallet did you pay from?')
                        : bi('Dompet:', 'Wallet:')}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {activeAccounts.map((a) => {
                        const selected = (opts.acctId || res.draft?.account_id) === a.id
                        return (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => opts.onAcctChange(a.id)}
                            className={`text-[11px] font-semibold px-2.5 py-1 rounded-[8px] border cursor-pointer transition-colors ${
                              selected
                                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] border-[var(--accent-primary)]'
                                : 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border-[var(--border-hairline)] hover:border-[var(--accent-primary-border)]'
                            }`}
                          >
                            {localizeAccountName(a.name, lang)} ({a.currency})
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}

                {res.draft.type !== 'transfer' && catOpts.length > 1 && (
                  <div className="max-w-[240px]">
                    <span className="block text-[11px] font-semibold text-[var(--ink-muted)] mb-1">
                      {bi('Kategori:', 'Category:')}
                    </span>
                    <CustomSelect
                      compact
                      value={opts.catId}
                      onChange={opts.onCatChange}
                      options={catOpts}
                      ariaLabel={bi('Pilih kategori', 'Select category')}
                    />
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-0.5">
                  <button
                    type="button"
                    className="btn btn-primary min-h-[34px] text-xs px-3.5 disabled:opacity-50"
                    onClick={() => handleSaveDraft(opts.itemId, res, opts.acctId, opts.catId)}
                    disabled={loading || isDemo}
                    title={isDemo ? bi('Mode demo tidak menyimpan ke database', 'Demo mode does not save to database') : undefined}
                  >
                    <Check size={14} /> {isDemo ? bi('Mode Demo (Terkunci)', 'Demo Mode (Locked)') : bi('Simpan', 'Save')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary min-h-[34px] text-xs px-3 disabled:opacity-50"
                    disabled={isDemo}
                    onClick={() => {
                      onDone?.()
                      onEditDraft({
                        ...res.draft!,
                        account_id: opts.acctId || res.draft!.account_id,
                        category_id: opts.catId || res.draft!.category_id,
                      })
                    }}
                  >
                    <PencilLine size={14} /> {bi('Edit Detail', 'Edit Details')}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Pre-spend check */}
        {res.intent === 'pre_spend_check' && (
          <div className="flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusChip status={res.verdict || 'caution'} />
              {res.extracted_amount_minor ? (
                <span className="text-xs font-mono-num font-semibold text-[var(--ink-secondary)]">
                  {formatMoney(res.extracted_amount_minor, res.extracted_currency || baseCurrency, lang)}
                </span>
              ) : null}
            </div>
            <p className="text-[13px] text-[var(--ink-primary)] leading-relaxed m-0 whitespace-pre-line">
              {formatAiNumbers(res.answer)}
            </p>
            {res.suggest_cooling && (
              opts.parked ? (
                <div className="inline-flex self-start items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--pos-bg)] text-[var(--pos-text)] text-xs font-semibold">
                  <Check size={13} aria-hidden="true" />
                  <span>{bi('Diparkir 48 jam', 'Parked for 48h')}</span>
                </div>
              ) : (
                <div>
                  <button
                    type="button"
                    className="btn btn-obsidian min-h-[34px] text-xs px-3.5 disabled:opacity-50"
                    onClick={() => handleParkCooling(opts.itemId, res, opts.sourcePrompt)}
                    disabled={loading || isDemo}
                    title={isDemo ? bi('Mode demo tidak menyimpan ke database', 'Demo mode does not save to database') : undefined}
                  >
                    <Clock size={14} /> {isDemo ? bi('Mode Demo (Terkunci)', 'Demo Mode (Locked)') : bi('Parkir 48 Jam', 'Park for 48h')}
                  </button>
                </div>
              )
            )}
          </div>
        )}

        {/* Insight / Education / Navigate / Out of scope */}
        {(res.intent === 'insight' || res.intent === 'education' || res.intent === 'navigate' || res.intent === 'out_of_scope') && (
          <p className="text-[13px] text-[var(--ink-primary)] leading-relaxed m-0 whitespace-pre-line">
            {formatAiNumbers(res.answer)}
          </p>
        )}

        {/* Direct page jump chips */}
        {res.actions && res.actions.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-hairline)]">
            <div className="flex flex-wrap items-center gap-1.5">
              {res.actions.map((act) => (
                <button
                  key={`${act.route}-${act.bucket || ''}`}
                  type="button"
                  onClick={() => handleActionJump(act.route, act.bucket)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] border border-[var(--accent-primary-border)] cursor-pointer hover:brightness-95 transition"
                >
                  <span>{act.label}</span>
                  <ArrowUpRight size={12} aria-hidden="true" />
                </button>
              ))}
            </div>
            {onOpenFullChat && (
              <button
                type="button"
                onClick={() => {
                  onDone?.()
                  onOpenFullChat(opts.sourcePrompt || undefined)
                }}
                className="text-[11px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--accent-primary)] bg-transparent border-0 p-0.5 cursor-pointer transition-colors"
              >
                {bi('Chat Penuh ↗', 'Full Chat ↗')}
              </button>
            )}
          </div>
        )}
      </div>
    )
  }

  const scanPopover = scanMenuOpen && (
    <div
      role="menu"
      aria-label={bi('Pilih sumber foto struk', 'Choose receipt photo source')}
      className="kasku-popover-up absolute bottom-[calc(100%+8px)] left-0 z-50 w-[210px] surface-card p-1.5 shadow-[var(--shadow-float)] border-[var(--border-strong)] flex flex-col gap-1"
    >
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          setScanMenuOpen(false)
          cameraRef.current?.click()
        }}
        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[10px] text-[12.5px] font-semibold text-[var(--ink-primary)] bg-transparent hover:bg-[var(--bg-subtle)] border-0 cursor-pointer text-left transition-colors"
      >
        <Camera size={15} className="text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
        <span>{bi('Ambil Foto (Kamera)', 'Take Photo (Camera)')}</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          setScanMenuOpen(false)
          galleryRef.current?.click()
        }}
        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[10px] text-[12.5px] font-semibold text-[var(--ink-primary)] bg-transparent hover:bg-[var(--bg-subtle)] border-0 cursor-pointer text-left transition-colors"
      >
        <ImageIcon size={15} className="text-[var(--ink-secondary)] shrink-0" aria-hidden="true" />
        <span>{bi('Pilih dari Galeri / File', 'Choose from Gallery')}</span>
      </button>
    </div>
  )

  const hiddenFileInputs = (
    <>
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) handleReceiptPick(f)
        }}
      />
      <input
        ref={galleryRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) handleReceiptPick(f)
        }}
      />
    </>
  )

  const activeDupItem =
    dupState && dupState.itemId !== '__dock__'
      ? thread.find((t) => t.id === dupState.itemId) || null
      : null
  const activeDupResult = dupState?.itemId === '__dock__' ? dockResult : activeDupItem?.result || null

  // =========================================================================
  // INLINE MODE (Floating AI Widget & Mobile Quick Capture): WhatsApp-style Chat Thread
  // =========================================================================
  if (isInline) {
    return (
      <div className={fillHeight ? 'flex-1 min-h-0 flex flex-col gap-3' : 'flex flex-col gap-3'}>
        {/* Top conversation reset pill when thread has messages */}
        {thread.length > 0 && (
          <div className="flex items-center justify-between gap-2 shrink-0 px-0.5">
            <span className="text-[11px] font-semibold text-[var(--ink-muted)]">
              {bi(`${thread.length} pesan di sesi ini`, `${thread.length} message(s)`)}
            </span>
            <button
              type="button"
              onClick={() => setThread([])}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] bg-transparent border-0 p-1 cursor-pointer"
            >
              <RotateCcw size={11} aria-hidden="true" />
              <span>{bi('Obrolan Baru', 'Clear Chat')}</span>
            </button>
          </div>
        )}

        {/* Scrollable Chat History Area */}
        <div
          aria-live="polite"
          className={
            fillHeight
              ? 'flex-1 min-h-0 overflow-y-auto flex flex-col gap-3 pr-1'
              : 'max-h-[42dvh] overflow-y-auto flex flex-col gap-3 pr-1'
          }
        >
          {thread.length === 0 && !loading && (
            <div className="flex flex-col gap-3 mt-auto pt-3 pb-0.5">
              <div className="rounded-[14px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-3.5 flex items-start gap-2.5">
                <KasKuMascot mood={geminiEnabled ? 'happy' : 'calm'} size={28} />
                <div className="min-w-0">
                  <div className="text-[12.5px] font-bold text-[var(--ink-primary)]">
                    {bi('Halo! Mau cek atau catat apa?', 'Hi! What should we log or check?')}
                  </div>
                  <p className="text-[11.5px] text-[var(--ink-secondary)] m-0 mt-0.5 leading-relaxed">
                    {bi(
                      'Ketik transaksi 1 baris, tanya kelayakan belanja, atau scan struk langsung dari kamera HP.',
                      'Log 1-line entries, check purchases, or scan receipts with your phone camera.',
                    )}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {exampleChips.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault()
                      runPrompt(chip)
                    }}
                    className="text-[11.5px] font-medium px-3 py-1.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--ink-secondary)] hover:text-[var(--accent-primary)] hover:border-[var(--accent-primary-border)] cursor-pointer transition-colors"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>
          )}

          {thread.map((item) =>
            item.role === 'user' ? (
              <div key={item.id} className="kasku-msg-enter flex justify-end">
                <div className="max-w-[84%] rounded-[16px] rounded-br-[4px] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] px-3.5 py-2.5 shadow-xs">
                  <div className="text-[13px] leading-relaxed whitespace-pre-wrap break-words">
                    {item.text}
                  </div>
                  <div className="text-[10px] opacity-65 text-right mt-1 font-mono-num">
                    {item.time}
                  </div>
                </div>
              </div>
            ) : (
              <div key={item.id} className="kasku-msg-enter flex justify-start items-end gap-2">
                <div className="shrink-0 mb-1 hidden min-[380px]:block">
                  <KasKuMascot mood={item.error ? 'alert' : 'happy'} size={22} />
                </div>
                <div
                  className={`max-w-[90%] rounded-[16px] rounded-bl-[4px] border px-3.5 py-3 shadow-xs ${
                    item.error
                      ? 'bg-[var(--neg-bg)] border-[var(--danger-border)] text-[var(--neg-text)]'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--ink-primary)]'
                  }`}
                >
                  {item.result ? (
                    renderResultBody(item.result, {
                      itemId: item.id,
                      saved: item.saved,
                      parked: item.parked,
                      acctId: item.draftAccountId || item.result.draft?.account_id || activeAccounts[0]?.id || '',
                      catId: item.draftCategoryId || item.result.draft?.category_id || '',
                      sourcePrompt: item.sourcePrompt || '',
                      onAcctChange: (id) =>
                        setThread((prev) => prev.map((it) => (it.id === item.id ? { ...it, draftAccountId: id } : it))),
                      onCatChange: (id) =>
                        setThread((prev) => prev.map((it) => (it.id === item.id ? { ...it, draftCategoryId: id } : it))),
                    })
                  ) : (
                    <p className="text-[12.5px] leading-relaxed m-0 whitespace-pre-line">
                      {item.error ? item.text : formatAiNumbers(item.text)}
                    </p>
                  )}
                  <div className="text-[10px] opacity-60 text-right mt-1.5 font-mono-num">
                    {item.time}
                  </div>
                </div>
              </div>
            ),
          )}

          {loading && (
            <div className="kasku-msg-enter flex justify-start items-end gap-2">
              <div className="shrink-0 mb-1 hidden min-[380px]:block">
                <KasKuMascot mood="thinking" size={22} />
              </div>
              <div className="w-[min(270px,88%)] rounded-[16px] rounded-bl-[4px] bg-[var(--bg-canvas)] border border-[var(--accent-primary-border)] px-3.5 py-3 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--ink-primary)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 size={13} className="animate-spin text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
                    <span>{bi('Menganalisa...', 'Analyzing...')}</span>
                  </span>
                  <span className="kasku-dot-wave" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                </div>
                {analyzingText && (
                  <div className="text-[11px] text-[var(--ink-muted)] truncate">
                    &ldquo;{analyzingText}&rdquo;
                  </div>
                )}
                <div className="kasku-shimmer-bar" aria-hidden="true" />
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* Quota Exhausted Banner (Demo 3/3 or Session Limit) */}
        {aiExhausted && (
          <div
            role="alert"
            className="shrink-0 rounded-[14px] bg-[var(--neg-bg)] border border-[var(--danger-border)] p-3.5 flex flex-col gap-2.5"
          >
            <div className="text-xs font-bold text-[var(--neg-text)]">
              {isDemo
                ? bi(
                    `Batas ${aiQuotaLimit}x tanya AI di sesi demo ini sudah habis.`,
                    `Your ${aiQuotaLimit} AI prompts for this demo session are used up.`,
                  )
                : bi(
                    `Batas ${aiQuotaLimit}x pemakaian AI pada sesi ini sudah habis.`,
                    `Your ${aiQuotaLimit} AI prompts for this session are used up.`,
                  )}
            </div>
            <p className="text-[11.5px] text-[var(--ink-secondary)] m-0 leading-relaxed">
              {bi(
                'Login ulang untuk memulai sesi baru dengan kuota AI segar.',
                'Sign in again to start a fresh session with reset AI quota.',
              )}
            </p>
            {onReloginSession && (
              <button
                type="button"
                onClick={onReloginSession}
                className="btn btn-primary rounded-full min-h-[36px] text-xs self-start px-4"
              >
                <RotateCcw size={13} aria-hidden="true" />
                <span>{bi('Login Ulang untuk Sesi Baru', 'Sign In for New Session')}</span>
              </button>
            )}
          </div>
        )}

        {/* Pinned Bottom Composer */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className={`shrink-0 flex flex-col gap-2 rounded-[14px] p-2.5 border transition-shadow ${
            focused && !aiExhausted
              ? 'bg-[var(--bg-surface)] border-[var(--accent-primary)] shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent-primary)_18%,transparent)]'
              : 'bg-[var(--bg-subtle)] border-[var(--border-strong)]'
          } ${aiExhausted ? 'opacity-65' : ''}`}
        >
          <input
            ref={inputRef}
            type="text"
            value={prompt}
            disabled={aiExhausted}
            onFocus={() => setFocused(true)}
            onBlur={() => setTimeout(() => setFocused(false), 140)}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={
              aiExhausted
                ? bi('Kuota AI sesi habis, silakan login ulang...', 'Session AI quota reached, sign in again...')
                : bi('Ketik: "kopi 28rb" atau tanya AI...', 'Type: "coffee 28k" or ask AI...')
            }
            aria-label={bi('Perintah cepat keuangan', 'Quick finance command')}
            className="w-full min-w-0 bg-transparent border-0 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none px-1 py-1 disabled:cursor-not-allowed"
          />

          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--border-hairline)]">
            <div ref={scanWrapRef} className="relative flex items-center gap-2">
              {hiddenFileInputs}
              {scanPopover}
              <button
                type="button"
                className="btn btn-secondary rounded-full min-h-[36px] px-3 text-xs shrink-0"
                aria-expanded={scanMenuOpen}
                onClick={() => setScanMenuOpen((v) => !v)}
                disabled={loading || aiExhausted}
                aria-label={bi('Scan foto struk', 'Scan receipt photo')}
              >
                <Camera size={15} aria-hidden="true" />
                <span>{bi('Scan Struk', 'Scan Receipt')}</span>
              </button>
              {isDemo && (
                <span className="text-[11px] font-mono-num font-semibold text-[var(--ink-muted)]">
                  {aiRemaining}/{aiQuotaLimit}
                </span>
              )}
            </div>

            <button
              type="submit"
              disabled={loading || aiExhausted || !prompt.trim()}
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

        <DuplicateGuardDialog
          match={dupState?.match || null}
          busy={loading}
          onCancel={() => setDupState(null)}
          onParkCooling={
            activeDupResult?.draft?.type === 'expense'
              ? () => {
                  const id = dupState?.itemId || null
                  const res = activeDupResult
                  const sp = activeDupItem?.sourcePrompt || ''
                  setDupState(null)
                  handleParkCooling(id, res, sp)
                }
              : undefined
          }
          onViewExisting={() => {
            const target = dupState?.match.targetRoute || 'transactions'
            setDupState(null)
            handleActionJump(target)
          }}
          onProceed={() => {
            const id = dupState?.itemId || null
            const res = activeDupResult
            const acctId = activeDupItem?.draftAccountId || res?.draft?.account_id || activeAccounts[0]?.id || ''
            const catId = activeDupItem?.draftCategoryId || res?.draft?.category_id || ''
            setDupState(null)
            if (res) performSaveDraft(id, res, acctId, catId)
          }}
        />
      </div>
    )
  }

  // =========================================================================
  // DOCK MODE (fallback standalone command bar)
  // =========================================================================
  const hasDockFeedback = Boolean(loading || dockResult || dockError || dockMessage)

  return (
    <div className="relative max-w-[820px] mx-auto">
      <div
        aria-live="polite"
        className={hasDockFeedback ? 'absolute bottom-[calc(100%+14px)] inset-x-0 z-30' : ''}
      >
        {hasDockFeedback && (
          <div className="kasku-popover-up surface-card p-5 shadow-[var(--shadow-float)] border-[var(--accent-cobalt-border)]">
            {loading && !dockResult ? (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 text-sm font-bold text-[var(--ink-primary)]">
                    <KasKuMascot mood="thinking" size={26} />
                    <Loader2 size={14} className="animate-spin text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
                    <span>{bi('Sedang menganalisa...', 'Analyzing...')}</span>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                    <Sparkles size={11} aria-hidden="true" />
                    {geminiEnabled ? 'Gemini 3.5 Flash Lite' : bi('Mesin Lokal', 'Local Engine')}
                  </span>
                </div>
                <div className="kasku-shimmer-bar" aria-hidden="true" />
              </div>
            ) : (
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  {dockError && <p role="alert" className="text-sm font-medium text-[var(--neg-text)] m-0">{dockError}</p>}
                  {dockMessage && <p className="text-sm font-medium text-[var(--pos-text)] m-0">{dockMessage}</p>}
                  {dockResult &&
                    renderResultBody(dockResult, {
                      itemId: null,
                      acctId: dockAccountId,
                      catId: dockCategoryId,
                      sourcePrompt: analyzingText,
                      onAcctChange: setDockAccountId,
                      onCatChange: setDockCategoryId,
                    })}
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon shrink-0 min-h-[34px] w-[34px]"
                  onClick={() => {
                    setDockResult(null)
                    setDockError('')
                    setDockMessage('')
                  }}
                  aria-label={bi('Tutup hasil', 'Dismiss result')}
                >
                  <X size={16} />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {!loading && focused && !prompt.trim() && !dockResult && (
        <div className="kasku-popover-up absolute bottom-[calc(100%+14px)] inset-x-0 z-20 flex flex-wrap gap-1.5">
          {exampleChips.map((chip) => (
            <button
              key={chip}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault()
                runPrompt(chip)
              }}
              className="text-xs font-medium px-3 py-1.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--ink-secondary)] hover:text-[var(--accent-cobalt)] cursor-pointer shadow-sm transition-colors"
            >
              {chip}
            </button>
          ))}
        </div>
      )}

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

        <div ref={scanWrapRef} className="relative">
          {hiddenFileInputs}
          {scanPopover}
          <button
            type="button"
            className="btn btn-ghost btn-icon shrink-0 min-h-[36px] w-[36px]"
            aria-expanded={scanMenuOpen}
            onClick={() => setScanMenuOpen((v) => !v)}
            disabled={loading}
            title={bi('Scan foto struk', 'Scan receipt photo')}
            aria-label={bi('Scan foto struk', 'Scan receipt photo')}
          >
            <Camera size={17} />
          </button>
        </div>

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

      <DuplicateGuardDialog
        match={dupState?.match || null}
        busy={loading}
        onCancel={() => setDupState(null)}
        onParkCooling={
          dockResult?.draft?.type === 'expense'
            ? () => {
                setDupState(null)
                handleParkCooling(null, dockResult, analyzingText)
              }
            : undefined
        }
        onViewExisting={() => {
          const target = dupState?.match.targetRoute || 'transactions'
          setDupState(null)
          handleActionJump(target)
        }}
        onProceed={() => {
          const res = dockResult
          setDupState(null)
          if (res) performSaveDraft(null, res, dockAccountId, dockCategoryId)
        }}
      />
    </div>
  )
}
