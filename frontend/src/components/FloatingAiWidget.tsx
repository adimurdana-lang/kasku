import { useEffect, useRef, useState } from 'react'
import { Sparkles, X, ArrowUpRight, Cpu, Maximize2, Minimize2 } from 'lucide-react'
import type { Account, BucketKey, Category, PageRoute, SummaryResponse, Transaction } from '../types'
import { usePreferences } from '../lib/preferences'
import { isTypingTarget } from '../lib/shortcuts'
import { AiPromptBar } from './AiPromptBar'
import { KasKuMascot } from './KasKuMascot'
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
  open: boolean
  onOpenChange: (next: boolean) => void
  onRefreshAll: () => void
  onEditDraft: (draft: TxDraftInitial) => void
  onNavigate: (route: PageRoute, bucket?: BucketKey) => void
  onOpenFullChat: (prefillPrompt?: string) => void
  compact?: boolean
  registerHotkey?: boolean
  allowSlashShortcut?: boolean
}

export function FloatingAiWidget({
  accounts,
  categories,
  transactions = [],
  summary,
  baseCurrency,
  geminiEnabled,
  isDemo = false,
  aiQuotaUsed = 0,
  aiQuotaLimit = 3,
  onAiQuotaUpdate,
  onReloginSession,
  open,
  onOpenChange,
  onRefreshAll,
  onEditDraft,
  onNavigate,
  onOpenFullChat,
  compact = false,
  registerHotkey = true,
  allowSlashShortcut = true,
}: Props) {
  const { bi } = usePreferences()
  const wrapRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    if (!registerHotkey) return
    const onGlobalKey = (e: KeyboardEvent) => {
      const typing = isTypingTarget(e.target)
      if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        onOpenChange(!open)
        return
      }
      if (
        allowSlashShortcut &&
        e.key === '/' &&
        !e.shiftKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !typing
      ) {
        e.preventDefault()
        onOpenChange(true)
        return
      }
      if (e.key === 'Escape' && open) {
        e.preventDefault()
        onOpenChange(false)
        triggerRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onGlobalKey)
    return () => window.removeEventListener('keydown', onGlobalKey)
  }, [open, onOpenChange, registerHotkey, allowSlashShortcut])

  useEffect(() => {
    if (!open || !registerHotkey) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node
      const el = target instanceof Element ? target : null
      if (el?.closest('[data-kasku-ai-widget], .kasku-top-popover, dialog')) return
      onOpenChange(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open, onOpenChange, registerHotkey])

  return (
    <div ref={wrapRef} data-kasku-ai-widget="" data-kasku-ai-open={open ? 'true' : 'false'} className="relative flex items-center">
      {open && (
        <>
          <div
            className="kasku-backdrop-enter kasku-overlay-backdrop fixed inset-0 z-30 md:hidden"
            onClick={() => onOpenChange(false)}
            aria-hidden="true"
          />
          <section
            role="dialog"
            aria-label={bi('Asisten AI mengambang', 'Floating AI assistant')}
            className={`kasku-popover-up kasku-glass-overlay fixed right-3 sm:right-5 bottom-[calc(134px+env(safe-area-inset-bottom,0px))] md:bottom-[70px] z-40 flex flex-col overflow-hidden rounded-[22px] border-[var(--border-strong)] max-w-[calc(100vw-1.5rem)] transition-[width,height] duration-220 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              expanded
                ? 'w-[min(520px,calc(100vw-1.5rem))] h-[min(86dvh,820px)] max-h-[calc(100dvh-148px-env(safe-area-inset-bottom,0px))] md:max-h-[calc(100dvh-86px)]'
                : 'w-[min(440px,calc(100vw-1.5rem))] h-[min(78dvh,640px)] max-h-[calc(100dvh-148px-env(safe-area-inset-bottom,0px))] md:max-h-[calc(100dvh-86px)]'
            }`}
            style={{ transformOrigin: 'bottom right' }}
          >
            {/* Sticky Top Header */}
            <div className="shrink-0 px-4 pt-4 pb-3 border-b border-[var(--border-hairline)] flex flex-col gap-3 bg-transparent">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <KasKuMascot mood={geminiEnabled ? 'happy' : 'calm'} size={28} />
                <div className="min-w-0">
                  <div className="text-[13.5px] font-bold text-[var(--ink-primary)] leading-tight truncate">
                    {bi('Asisten AI KasKu', 'KasKu AI Assistant')}
                  </div>
                  <div className="inline-flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[var(--ink-muted)] mt-0.5">
                    <span className="inline-flex items-center gap-1">
                      <Cpu size={11} className={geminiEnabled ? 'text-[var(--accent-primary)]' : ''} aria-hidden="true" />
                      <span>{geminiEnabled ? bi('Asisten AI', 'AI Assistant') : bi('Mode Lokal Offline', 'Local Offline Engine')}</span>
                    </span>
                    {isDemo && (
                      <span
                        className={`font-mono-num font-bold px-1.5 py-0.5 rounded-full text-[10px] ${
                          aiQuotaUsed >= aiQuotaLimit
                            ? 'bg-[var(--neg-bg)] text-[var(--neg-text)]'
                            : 'bg-[var(--warn-bg)] text-[var(--warn-text)]'
                        }`}
                      >
                        {bi(
                          `Sisa AI: ${Math.max(0, aiQuotaLimit - aiQuotaUsed)}/${aiQuotaLimit}`,
                          `AI left: ${Math.max(0, aiQuotaLimit - aiQuotaUsed)}/${aiQuotaLimit}`,
                        )}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setExpanded((v) => !v)}
                  title={expanded ? bi('Perkecil jendela AI', 'Compact AI window') : bi('Perbesar sampai 86% layar', 'Expand up to 86% height')}
                  aria-label={expanded ? bi('Perkecil jendela AI', 'Compact AI window') : bi('Perbesar jendela AI', 'Expand AI window')}
                  className="w-10 h-10 sm:w-8 sm:h-8 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] text-[var(--ink-secondary)] border-0 flex items-center justify-center cursor-pointer transition-colors"
                >
                  {expanded ? <Minimize2 size={14} aria-hidden="true" /> : <Maximize2 size={14} aria-hidden="true" />}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  aria-label={bi('Tutup Asisten AI', 'Close AI Assistant')}
                  className="w-10 h-10 sm:w-8 sm:h-8 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] text-[var(--ink-secondary)] border-0 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <X size={15} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div
              role="tablist"
              aria-label={bi('Mode Asisten AI', 'AI Assistant Mode')}
              className="grid grid-cols-2 gap-1.5 p-1 rounded-[12px] bg-[var(--bg-seg-track)]"
            >
              <button
                type="button"
                role="tab"
                aria-selected="true"
                className="inline-flex items-center justify-center gap-1.5 min-h-[34px] rounded-[9px] text-[11.5px] font-semibold bg-[var(--seg-active-bg)] text-[var(--seg-active-text)] shadow-[var(--shadow-card)] border-0 cursor-default"
              >
                <Sparkles size={12} aria-hidden="true" />
                <span>{bi('Mode Sat-Set', 'Quick Mode')}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected="false"
                onClick={() => {
                  onOpenChange(false)
                  onOpenFullChat()
                }}
                className="inline-flex items-center justify-center gap-1 min-h-[34px] rounded-[9px] text-[11.5px] font-semibold text-[var(--seg-text)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-surface)]/70 border-0 cursor-pointer transition-colors"
              >
                <span className="truncate">{bi('Chat Lengkap', 'Full Chat')}</span>
                <ArrowUpRight size={12} className="shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Scrollable Chat Thread + Pinned Bottom Composer */}
          <div className="flex-1 min-h-0 flex flex-col p-3.5 sm:p-4">
            <AiPromptBar
              accounts={accounts}
              categories={categories}
              transactions={transactions}
              summary={summary}
              baseCurrency={baseCurrency}
              geminiEnabled={geminiEnabled}
              isDemo={isDemo}
              aiQuotaUsed={aiQuotaUsed}
              aiQuotaLimit={aiQuotaLimit}
              onAiQuotaUpdate={onAiQuotaUpdate}
              onReloginSession={onReloginSession}
              onRefreshAll={onRefreshAll}
              onEditDraft={(d) => {
                onOpenChange(false)
                onEditDraft(d)
              }}
              onNavigate={(r, b) => {
                onOpenChange(false)
                onNavigate(r, b)
              }}
              onOpenFullChat={(p) => {
                onOpenChange(false)
                onOpenFullChat(p)
              }}
              variant="inline"
              fillHeight
              onDone={() => onOpenChange(false)}
            />
          </div>
          </section>
        </>
      )}

      <button
        ref={triggerRef}
        type="button"
        data-tour="ai-dock"
        aria-expanded={open}
        aria-label={bi('Buka Asisten AI cepat (Ctrl+K atau /)', 'Open quick AI Assistant (Ctrl+K or /)')}
        title={bi('Asisten AI (Ctrl+K / /)', 'AI Assistant (Ctrl+K / /)')}
        onClick={() => onOpenChange(!open)}
        className={`inline-flex items-center justify-center gap-2 rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] border border-white/10 shadow-[var(--shadow-float)] cursor-pointer hover:scale-[1.03] active:scale-[0.96] transition-transform relative ${
          compact ? 'w-11 h-11 p-0' : 'w-11 h-11 md:w-auto md:px-4 text-[13px] font-semibold'
        }`}
      >
        <Sparkles size={16} className={geminiEnabled ? 'text-[var(--nav-active-icon)]' : ''} aria-hidden="true" />
        {!compact && <span className="hidden md:inline">{bi('Tanya AI', 'Ask AI')}</span>}
        {geminiEnabled && (
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[var(--nav-active-icon)] ring-2 ring-[var(--btn-primary-bg)]"
          />
        )}
      </button>
    </div>
  )
}
