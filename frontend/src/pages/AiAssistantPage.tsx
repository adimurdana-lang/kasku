import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  Sparkles,
  Send,
  RotateCcw,
  Camera,
  Image as ImageIcon,
  Cpu,
  ArrowUpRight,
  Check,
  PencilLine,
  TrendingUp,
  Repeat,
  PieChart,
  ShoppingBag,
  Loader2,
} from 'lucide-react'
import type {
  Account,
  AiChatMessage,
  AiChatResponse,
  BucketKey,
  Category,
  PageRoute,
  SummaryResponse,
  Transaction,
} from '../types'
import { api } from '../lib/api'
import { prepareReceiptFile } from '../lib/compressReceipt'
import {
  formatAiNumbers,
  formatMoney,
  localizeAccountName,
} from '../lib/format'
import { usePreferences } from '../lib/preferences'
import { useToast } from '../lib/toast'
import { DuplicateGuardDialog } from '../components/DuplicateGuardDialog'
import { checkTransactionDuplicate, type DuplicateMatch } from '../lib/duplicateCheck'
import type { TxDraftInitial } from '../components/TransactionSheet'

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
  initialPrompt?: string
  onClearInitialPrompt?: () => void
  onRefreshAll: () => void
  onEditDraft: (d: TxDraftInitial) => void
  onNavigate: (r: PageRoute, bucket?: BucketKey) => void
}

function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function AiAssistantPage({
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
  initialPrompt,
  onClearInitialPrompt,
  onRefreshAll,
  onEditDraft,
  onNavigate,
}: Props) {
  const { lang, bi } = usePreferences()
  const toast = useToast()
  const activeAccounts = useMemo(() => accounts.filter((a) => !a.is_archived), [accounts])

  const [messages, setMessages] = useState<AiChatMessage[]>([])
  const [pendingDup, setPendingDup] = useState<{ msg: AiChatMessage; match: DuplicateMatch } | null>(null)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [draftWallets, setDraftWallets] = useState<Record<string, string>>({})
  const [scanMenuOpen, setScanMenuOpen] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const galleryRef = useRef<HTMLInputElement>(null)
  const scanWrapRef = useRef<HTMLDivElement>(null)
  const consumedInitialRef = useRef<string>('')

  useEffect(() => {
    if (!scanMenuOpen) return
    const onDocDown = (e: MouseEvent) => {
      if (!scanWrapRef.current?.contains(e.target as Node)) setScanMenuOpen(false)
    }
    document.addEventListener('mousedown', onDocDown)
    return () => document.removeEventListener('mousedown', onDocDown)
  }, [scanMenuOpen])

  const starters = useMemo(
    () => [
      {
        Icon: PieChart,
        title: bi('Audit Bulan Ini', 'Monthly Audit'),
        prompt: bi('Cek pengeluaranku bulan ini dan kasih 2 langkah cepat yang paling ngaruh.', 'Review my spending this month and give 2 quick moves that actually matter.'),
      },
      {
        Icon: TrendingUp,
        title: bi('Bagi Bonus / Gaji', 'Split Income / Bonus'),
        prompt: bi('Kalau aku dapat pemasukan tambahan 1jt, enaknya dibagi gimana sesuai budgetku?', 'If I get an extra 1M income, how should I split it?'),
      },
      {
        Icon: ShoppingBag,
        title: bi('Cek Beli Barang Besar', 'Big Purchase Check'),
        prompt: bi('Aman nggak kalau aku mau beli upgrade perangkat sekitar 350rb bulan ini?', 'Is it safe to spend around 350k on a gear upgrade this month?'),
      },
      {
        Icon: Repeat,
        title: bi('Evaluasi Langganan', 'Subscription Audit'),
        prompt: bi('Cek tagihan rutinku sekarang, ada yang bisa dipangkas biar lebih lega?', 'Review my active recurring bills and suggest what I can trim.'),
      },
    ],
    [bi],
  )

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, busy])

  const aiExhausted = aiQuotaLimit > 0 && aiQuotaUsed >= aiQuotaLimit
  const aiRemaining = Math.max(0, aiQuotaLimit - aiQuotaUsed)

  const sendMessage = async (text: string) => {
    const trimmed = text.trim()
    if (!trimmed || busy || aiExhausted) return
    setErr('')
    const userMsg: AiChatMessage = {
      id: makeId(),
      role: 'user',
      content: trimmed,
      createdAt: Date.now(),
    }
    const nextHistory = [...messages, userMsg]
    setMessages(nextHistory)
    setInput('')
    setBusy(true)
    try {
      const res = await api<AiChatResponse>('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          lang,
          messages: nextHistory.slice(-14).map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
      })
      const used = Number(res.ai_prompts_used ?? res.demo_ai_used)
      const limit = Number(res.ai_prompts_limit ?? res.demo_ai_limit)
      if (Number.isFinite(used)) {
        onAiQuotaUpdate?.(used, Number.isFinite(limit) && limit > 0 ? limit : undefined)
      }
      const assistantMsg: AiChatMessage = {
        id: makeId(),
        role: 'assistant',
        content: res.reply,
        engine: res.engine,
        model: res.model,
        highlights: res.highlights,
        actions: res.actions,
        suggested_followups: res.suggested_followups,
        draft: res.draft,
        createdAt: Date.now(),
      }
      setMessages((prev) => [...prev, assistantMsg])
    } catch (e: any) {
      if (e?.code === 'DEMO_AI_LIMIT' || e?.code === 'SESSION_AI_LIMIT') {
        const limit = Number(e?.data?.ai_prompts_limit ?? e?.data?.demo_ai_limit ?? aiQuotaLimit)
        const used = Number(e?.data?.ai_prompts_used ?? e?.data?.demo_ai_used ?? limit)
        onAiQuotaUpdate?.(used, limit)
      }
      setErr(e?.message || bi('Gagal memproses pesan AI.', 'Failed to process AI message.'))
    } finally {
      setBusy(false)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }

  useEffect(() => {
    if (initialPrompt && initialPrompt.trim() && consumedInitialRef.current !== initialPrompt) {
      consumedInitialRef.current = initialPrompt
      sendMessage(initialPrompt)
      onClearInitialPrompt?.()
    }
  }, [initialPrompt])

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    sendMessage(input)
  }

  const handleReceiptPick = async (rawFile: File) => {
    setScanMenuOpen(false)
    setBusy(true)
    setErr('')
    try {
      const file = await prepareReceiptFile(rawFile)
      const fd = new FormData()
      fd.append('file', file)
      const res = await api<any>('/api/ai/scan-receipt', { method: 'POST', body: fd })
      const used = Number(res?.ai_prompts_used ?? res?.demo_ai_used)
      const limit = Number(res?.ai_prompts_limit ?? res?.demo_ai_limit)
      if (Number.isFinite(used)) {
        onAiQuotaUpdate?.(used, Number.isFinite(limit) && limit > 0 ? limit : undefined)
      }
      if (res?.draft) {
        toast.success(bi('Struk berhasil dibaca!', 'Receipt scanned!'))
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
        toast.info(res.message || bi('Struk tersimpan. Lengkapi nominal di form.', 'Receipt saved. Fill in amount.'))
        onEditDraft({
          type: 'expense',
          note: bi('Scan struk', 'Receipt scan'),
          source: 'receipt_scan',
          receipt_path: res.receipt_path,
        })
      } else if (res?.message) {
        toast.info(res.message)
      }
    } catch (e: any) {
      if (e?.code === 'DEMO_AI_LIMIT' || e?.code === 'SESSION_AI_LIMIT') {
        const limit = Number(e?.data?.ai_prompts_limit ?? e?.data?.demo_ai_limit ?? aiQuotaLimit)
        const used = Number(e?.data?.ai_prompts_used ?? e?.data?.demo_ai_used ?? limit)
        onAiQuotaUpdate?.(used, limit)
      }
      setErr(e?.message || bi('Gagal membaca foto struk.', 'Receipt scan failed.'))
    } finally {
      setBusy(false)
      if (cameraRef.current) cameraRef.current.value = ''
      if (galleryRef.current) galleryRef.current.value = ''
    }
  }

  const performSaveInlineDraft = async (msg: AiChatMessage) => {
    if (!msg.draft) return
    const acctId = draftWallets[msg.id] || msg.draft.account_id || activeAccounts[0]?.id
    if (!acctId) {
      setErr(bi('Belum ada dompet aktif.', 'No active wallet found.'))
      return
    }
    setBusy(true)
    try {
      await api('/api/transactions', {
        method: 'POST',
        body: JSON.stringify({
          type: msg.draft.type,
          account_id: acctId,
          to_account_id: msg.draft.to_account_id || undefined,
          category_id: msg.draft.category_id || undefined,
          amount_minor: msg.draft.amount_minor,
          currency: msg.draft.currency,
          occurred_at: msg.draft.occurred_at,
          note: msg.draft.note,
          source: 'ai_text',
        }),
      })
      toast.success(bi('Transaksi tersimpan dari chat AI.', 'Transaction saved from AI chat.'))
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, draft: null } : m)))
      onRefreshAll()
    } catch (e: any) {
      setErr(e?.message || bi('Gagal menyimpan transaksi.', 'Failed to save transaction.'))
    } finally {
      setBusy(false)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }

  const handleSaveInlineDraft = async (msg: AiChatMessage) => {
    if (!msg.draft) return
    const acctId = draftWallets[msg.id] || msg.draft.account_id || activeAccounts[0]?.id
    if (!acctId) {
      setErr(bi('Belum ada dompet aktif.', 'No active wallet found.'))
      return
    }
    const hit = checkTransactionDuplicate(
      {
        type: msg.draft.type,
        amount_minor: msg.draft.amount_minor,
        currency: msg.draft.currency,
        account_id: acctId,
        category_id: msg.draft.category_id || null,
        occurred_at: msg.draft.occurred_at,
        note: msg.draft.note,
      },
      transactions,
      summary,
      categories,
      lang,
    )
    if (hit) {
      setPendingDup({ msg, match: hit })
      return
    }
    await performSaveInlineDraft(msg)
  }

  return (
    <div className="flex flex-col gap-5 min-h-[calc(100dvh-10.5rem)]">
      {/* Top Status Bar */}
      <div data-tour="ai-workspace-header" className="surface-card px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-[12px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
            <Sparkles size={19} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[15px] font-bold text-[var(--ink-primary)]">
                {bi('Ruang Chat Keuangan', 'AI Money Workspace')}
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                  geminiEnabled
                    ? 'bg-[var(--pos-bg)] text-[var(--pos-text)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)]'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${geminiEnabled ? 'bg-[var(--pos-bar)]' : 'bg-[var(--ink-muted)]'}`}
                  aria-hidden="true"
                />
                {geminiEnabled ? 'Gemini 3.5 Flash Lite' : bi('Mode Lokal', 'Local Mode')}
              </span>
            </div>
            <p className="text-xs text-[var(--ink-muted)] truncate mt-0.5">
              {bi(
                'Tanya mendalam soal budget, pembagian bonus, langganan, atau evaluasi transaksi. Buat input 1 baris cukup pakai bar bawah.',
                'Deep-dive questions on budgets, windfalls, and bills. Use the bottom dock bar for quick 1-line logging.',
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isDemo && (
            <span
              className={`text-[11px] font-mono-num font-bold px-2.5 py-1 rounded-full ${
                aiExhausted
                  ? 'bg-[var(--neg-bg)] text-[var(--neg-text)]'
                  : 'bg-[var(--warn-bg)] text-[var(--warn-text)]'
              }`}
            >
              {bi(`Sisa AI: ${aiRemaining}/${aiQuotaLimit}`, `AI left: ${aiRemaining}/${aiQuotaLimit}`)}
            </span>
          )}
          {!geminiEnabled && !isDemo && (
            <button type="button" className="btn btn-secondary rounded-full text-xs min-h-[34px]" onClick={() => onNavigate('settings')}>
              <Cpu size={14} aria-hidden="true" />
              <span>{bi('Hubungkan Gemini', 'Connect Gemini')}</span>
            </button>
          )}
          {messages.length > 0 && (
            <button
              type="button"
              className="btn btn-ghost rounded-full text-xs min-h-[34px]"
              onClick={() => {
                setMessages([])
                setErr('')
              }}
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>{bi('Obrolan Baru', 'New Chat')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Chat Area */}
      <div className="flex-1 flex flex-col gap-4">
        {messages.length === 0 ? (
          <div className="surface-card p-6 sm:p-8 flex flex-col items-center justify-center gap-6 flex-1">
            <div className="text-center max-w-[460px] flex flex-col gap-1.5">
              <h3 className="text-[19px] font-bold text-[var(--ink-primary)]">
                {bi('Mau bedah apa hari ini?', 'What should we look at today?')}
              </h3>
              <p className="text-[13px] text-[var(--ink-secondary)] leading-relaxed">
                {bi(
                  'Asisten membaca saldo, batas 4 pos, tagihan rutin, dan catatan bulan ini secara langsung.',
                  'Reads your live balances, 4 buckets, recurring bills, and monthly entries directly.',
                )}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 w-full max-w-[760px]">
              {starters.map(({ Icon, title, prompt }) => (
                <button
                  key={title}
                  type="button"
                  onClick={() => sendMessage(prompt)}
                  className="surface-card surface-card-interactive p-4 text-left flex items-start gap-3 cursor-pointer"
                >
                  <div className="w-9 h-9 rounded-[10px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                    <Icon size={17} aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold text-[var(--ink-primary)]">{title}</div>
                    <div className="text-xs text-[var(--ink-muted)] mt-0.5 leading-snug">{prompt}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4 pb-2" aria-live="polite">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`kasku-msg-enter flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {m.role === 'user' ? (
                  <div className="max-w-[85%] sm:max-w-[70%] rounded-[18px] rounded-br-[6px] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] px-4 py-3 text-[13.5px] leading-relaxed shadow-sm">
                    <div>{m.content}</div>
                    <div className="text-[10px] opacity-65 text-right mt-1 font-mono-num">
                      {new Date(m.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })}
                    </div>
                  </div>
                ) : (
                  <article className="max-w-[95%] sm:max-w-[82%] surface-card p-5 flex flex-col gap-3.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[var(--ink-muted)]">
                      <span className="inline-flex items-center gap-1.5">
                        <Cpu size={12} className="text-[var(--accent-primary)]" aria-hidden="true" />
                        <span>
                          {m.engine === 'gemini'
                            ? m.model === 'gemini-flash-lite-latest'
                              ? 'Gemini Flash Lite'
                              : 'Gemini 3.5 Flash Lite'
                            : bi('Mode Lokal', 'Local Engine')}
                        </span>
                      </span>
                      <span className="font-mono-num opacity-75">
                        {new Date(m.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })}
                      </span>
                    </div>

                    <div className="text-[13.5px] text-[var(--ink-primary)] leading-relaxed whitespace-pre-line">
                      {formatAiNumbers(m.content)}
                    </div>

                    {m.highlights && m.highlights.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {m.highlights.map((h) => {
                          const cls =
                            h.tone === 'pos'
                              ? 'bg-[var(--pos-bg)] text-[var(--pos-text)]'
                              : h.tone === 'warn'
                              ? 'bg-[var(--warn-bg)] text-[var(--warn-text)]'
                              : h.tone === 'neg'
                              ? 'bg-[var(--neg-bg)] text-[var(--neg-text)]'
                              : 'bg-[var(--bg-subtle)] text-[var(--ink-primary)]'
                          return (
                            <div key={h.label} className={`px-3 py-1.5 rounded-[10px] text-xs ${cls}`}>
                              <span className="opacity-80">{h.label}: </span>
                              <strong className="font-mono-num">{formatAiNumbers(h.value)}</strong>
                            </div>
                          )
                        })}
                      </div>
                    )}

                    {m.draft && (
                      <div className="rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex flex-col gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-[6px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                            {m.draft.type === 'income' ? bi('Masuk', 'Income') : m.draft.type === 'transfer' ? 'Transfer' : bi('Keluar', 'Expense')}
                          </span>
                          <span className="font-mono-num font-bold text-base text-[var(--ink-primary)]">
                            {formatMoney(m.draft.amount_minor, m.draft.currency, lang)}
                          </span>
                          <span className="text-xs text-[var(--ink-secondary)]">{m.draft.note}</span>
                        </div>
                        {activeAccounts.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {activeAccounts.map((a) => {
                              const picked = (draftWallets[m.id] || m.draft?.account_id) === a.id
                              return (
                                <button
                                  key={a.id}
                                  type="button"
                                  onClick={() => setDraftWallets((p) => ({ ...p, [m.id]: a.id }))}
                                  className={`text-[11.5px] font-semibold px-2.5 py-1 rounded-[8px] border cursor-pointer ${
                                    picked
                                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] border-[var(--accent-primary)]'
                                      : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-hairline)]'
                                  }`}
                                >
                                  {localizeAccountName(a.name, lang)}
                                </button>
                              )
                            })}
                          </div>
                        )}
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            className="btn btn-primary min-h-[34px] text-xs disabled:opacity-50"
                            onClick={() => handleSaveInlineDraft(m)}
                            disabled={busy || isDemo}
                          >
                            <Check size={14} aria-hidden="true" />{' '}
                            {isDemo ? bi('Mode Demo (Terkunci)', 'Demo Mode (Locked)') : bi('Simpan Transaksi', 'Save Transaction')}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary min-h-[34px] text-xs disabled:opacity-50"
                            disabled={isDemo}
                            onClick={() =>
                              onEditDraft({
                                ...m.draft!,
                                account_id: draftWallets[m.id] || m.draft!.account_id,
                              })
                            }
                          >
                            <PencilLine size={14} aria-hidden="true" /> {bi('Edit Detail', 'Edit Details')}
                          </button>
                        </div>
                      </div>
                    )}

                    {m.actions && m.actions.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-hairline)]">
                        {m.actions.map((act) => (
                          <button
                            key={`${act.route}-${act.bucket || ''}`}
                            type="button"
                            onClick={() => onNavigate(act.route, act.bucket)}
                            className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-full bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] border border-[var(--accent-primary-border)] cursor-pointer hover:brightness-95 transition"
                          >
                            <span>{act.label}</span>
                            <ArrowUpRight size={13} aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    )}

                    {m.suggested_followups && m.suggested_followups.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {m.suggested_followups.map((q) => (
                          <button
                            key={q}
                            type="button"
                            disabled={busy}
                            onClick={() => sendMessage(q)}
                            className="text-[11.5px] font-medium px-3 py-1 rounded-full bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border border-[var(--border-hairline)] hover:text-[var(--accent-primary)] hover:border-[var(--accent-primary-border)] cursor-pointer transition-colors"
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    )}
                  </article>
                )}
              </div>
            ))}

            {busy && (
              <div className="flex justify-start kasku-msg-enter">
                <div className="surface-card px-4 py-3.5 w-full max-w-[340px] flex flex-col gap-2.5 border-[var(--accent-primary-border)]">
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--ink-primary)]">
                    <span className="inline-flex items-center gap-2">
                      <Loader2 size={14} className="text-[var(--accent-primary)] animate-spin shrink-0" aria-hidden="true" />
                      <span>{bi('Sedang menganalisa datamu...', 'Analyzing your data...')}</span>
                    </span>
                    <span className="kasku-dot-wave" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </span>
                  </div>
                  <div className="kasku-shimmer-bar" aria-hidden="true" />
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>
        )}
      </div>

      {err && (
        <div role="alert" className="text-xs font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] px-4 py-3 rounded-[10px]">
          {err}
        </div>
      )}

      {/* Composer */}
      {aiExhausted && (
        <div
          role="alert"
          className="rounded-[14px] bg-[var(--neg-bg)] border border-[var(--danger-border)] p-4 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex flex-col gap-0.5 min-w-0">
            <div className="text-sm font-bold text-[var(--neg-text)]">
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
            <p className="text-xs text-[var(--ink-secondary)] m-0">
              {bi(
                'Login ulang untuk memulai sesi baru dengan kuota AI segar.',
                'Sign in again to start a fresh session with reset AI quota.',
              )}
            </p>
          </div>
          {onReloginSession && (
            <button
              type="button"
              onClick={onReloginSession}
              className="btn btn-primary rounded-full min-h-[38px] text-xs px-4 shrink-0"
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>{bi('Login Ulang untuk Sesi Baru', 'Sign In for New Session')}</span>
            </button>
          )}
        </div>
      )}

      <form
        data-tour="ai-workspace-input"
        onSubmit={handleSubmit}
        noValidate
        className={`surface-card p-2.5 pl-4 flex items-center gap-2 sticky bottom-2 ${aiExhausted ? 'opacity-65' : ''}`}
      >
        <input
          ref={inputRef}
          type="text"
          value={input}
          disabled={aiExhausted}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            aiExhausted
              ? bi('Kuota AI sesi habis, silakan login ulang...', 'Session AI quota reached, sign in again...')
              : bi('Tulis pertanyaan panjang, simulasi belanja, atau evaluasi budget...', 'Ask anything about budgets, bonuses, or spending habits...')
          }
          aria-label={bi('Pesan ke Asisten AI', 'Message AI Assistant')}
          className="flex-1 min-w-0 bg-transparent border-0 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none py-2 disabled:cursor-not-allowed"
        />

        <div ref={scanWrapRef} className="relative">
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
          {scanMenuOpen && (
            <div
              role="menu"
              aria-label={bi('Pilih sumber foto struk', 'Choose receipt photo source')}
              className="kasku-popover-up absolute bottom-[calc(100%+10px)] right-0 z-50 w-[210px] surface-card p-1.5 shadow-[var(--shadow-float)] border-[var(--border-strong)] flex flex-col gap-1"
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
          )}
          <button
            type="button"
            aria-expanded={scanMenuOpen}
            onClick={() => setScanMenuOpen((v) => !v)}
            disabled={busy || aiExhausted}
            className="btn btn-ghost btn-icon shrink-0"
            title={bi('Scan foto struk', 'Scan receipt photo')}
            aria-label={bi('Scan foto struk', 'Scan receipt photo')}
          >
            <Camera size={17} />
          </button>
        </div>
        <button
          type="submit"
          disabled={busy || aiExhausted || !input.trim()}
          className="btn btn-primary rounded-full px-5 shrink-0 disabled:opacity-45"
        >
          {busy ? (
            <Loader2 size={15} className="animate-spin" aria-hidden="true" />
          ) : (
            <Send size={15} aria-hidden="true" />
          )}
          <span className="hidden sm:inline">{busy ? bi('Analisa...', 'Analyzing...') : bi('Kirim', 'Send')}</span>
        </button>
      </form>

      <DuplicateGuardDialog
        match={pendingDup?.match || null}
        busy={busy}
        onCancel={() => setPendingDup(null)}
        onViewExisting={() => {
          const target = pendingDup?.match.targetRoute || 'transactions'
          setPendingDup(null)
          onNavigate(target)
        }}
        onProceed={() => {
          const m = pendingDup?.msg
          setPendingDup(null)
          if (m) performSaveInlineDraft(m)
        }}
      />
    </div>
  )
}
