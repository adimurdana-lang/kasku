import { useEffect, useRef, useState } from 'react'
import { X, CheckCircle2, Scale, Repeat, Clock, ArrowRight, ArrowLeft, Check } from 'lucide-react'
import type { Account, CoolingItem, RecurringRule, SummaryResponse } from '../types'
import { api } from '../lib/api'
import {
  formatCompact,
  formatDateShort,
  formatMoney,
  localizeAccountName,
  toMajorString,
  toMinor,
} from '../lib/format'
import { usePreferences } from '../lib/preferences'
import { useToast } from '../lib/toast'
import { MoneyInput } from './ui/MoneyInput'

interface Props {
  open: boolean
  userId: string
  onClose: () => void
  accounts: Account[]
  recurringRules: RecurringRule[]
  coolingItems: CoolingItem[]
  summary: SummaryResponse | null
  baseCurrency: string
  onRefreshAll: () => void
  onCompleted: (streak: number) => void
}

function getIsoWeekKey(d = new Date()): string {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const dayNum = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1))
  const weekNo = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`
}

export function WeeklyCheckinDialog({
  open,
  userId,
  onClose,
  accounts,
  recurringRules,
  coolingItems,
  summary,
  baseCurrency,
  onRefreshAll,
  onCompleted,
}: Props) {
  const { lang, bi } = usePreferences()
  const toast = useToast()
  const ref = useRef<HTMLDialogElement>(null)
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1)
  const [balances, setBalances] = useState<Record<string, string>>({})
  const [busyId, setBusyId] = useState<string | null>(null)
  const [doneIds, setDoneIds] = useState<Record<string, boolean>>({})
  const [feedback, setFeedback] = useState('')
  const [err, setErr] = useState('')
  const [streak, setStreak] = useState(1)

  const activeAccounts = accounts.filter((a) => !a.is_archived)
  const activeRecurring = recurringRules.filter((r) => r.is_active)
  const waitingCooling = coolingItems.filter((c) => c.status === 'waiting')

  useEffect(() => {
    const dlg = ref.current
    if (!dlg) return
    if (open) {
      setStep(1)
      const init: Record<string, string> = {}
      for (const a of accounts.filter((x) => !x.is_archived)) {
        init[a.id] = toMajorString(a.balance_minor, a.currency)
      }
      setBalances(init)
      setDoneIds({})
      setFeedback('')
      setErr('')
      if (!dlg.open) dlg.showModal()
    } else if (dlg.open) {
      dlg.close()
    }
  }, [open])

  const handleReconcile = async (acct: Account) => {
    const raw = balances[acct.id]
    const actualMinor = toMinor(raw ?? '', acct.currency)
    setBusyId(acct.id)
    setErr('')
    setFeedback('')
    try {
      const res = await api<{ adjusted: boolean; diff_minor: number }>(`/api/accounts/${acct.id}/reconcile`, {
        method: 'POST',
        body: JSON.stringify({ actual_balance_minor: actualMinor }),
      })
      setDoneIds((prev) => ({ ...prev, [`acc:${acct.id}`]: true }))
      setFeedback(
        res.adjusted
          ? bi(
              `Saldo ${acct.name} dicocokkan (selisih ${formatMoney(res.diff_minor, acct.currency, lang)} dicatat otomatis).`,
              `${acct.name} reconciled (difference ${formatMoney(res.diff_minor, acct.currency, lang)} auto-logged).`,
            )
          : bi(`Saldo ${acct.name} sudah tepat.`, `${acct.name} already matches.`),
      )
      onRefreshAll()
    } catch (e: any) {
      setErr(e?.message || bi('Gagal mencocokkan saldo', 'Failed to reconcile balance'))
    } finally {
      setBusyId(null)
    }
  }

  const handlePayRecurring = async (rule: RecurringRule) => {
    setBusyId(rule.id)
    setErr('')
    setFeedback('')
    try {
      await api(`/api/recurring/${rule.id}/pay`, { method: 'POST' })
      setDoneIds((prev) => ({ ...prev, [`rec:${rule.id}`]: true }))
      setFeedback(bi(`"${rule.name}" berhasil dicatat sebagai transaksi.`, `"${rule.name}" recorded as a transaction.`))
      onRefreshAll()
    } catch (e: any) {
      setErr(e?.message || bi('Gagal mencatat tagihan rutin', 'Failed to record recurring bill'))
    } finally {
      setBusyId(null)
    }
  }

  const handleToggleEssential = async (rule: RecurringRule) => {
    setBusyId(rule.id)
    setErr('')
    try {
      await api(`/api/recurring/${rule.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_essential: !rule.is_essential }),
      })
      onRefreshAll()
    } catch (e: any) {
      setErr(e?.message || bi('Gagal mengubah status tagihan', 'Failed to update bill status'))
    } finally {
      setBusyId(null)
    }
  }

  const handleSkipCooling = async (item: CoolingItem) => {
    setBusyId(item.id)
    setErr('')
    setFeedback('')
    try {
      await api(`/api/cooling/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'skipped' }),
      })
      setDoneIds((prev) => ({ ...prev, [`cool:${item.id}`]: true }))
      setFeedback(
        bi(
          `Terselamatkan ${formatMoney(item.amount_minor, item.currency, lang)}`,
          `Saved ${formatMoney(item.amount_minor, item.currency, lang)}`,
        ),
      )
      onRefreshAll()
    } catch (e: any) {
      setErr(e?.message || bi('Gagal memperbarui barang tunggu', 'Failed to update cooling item'))
    } finally {
      setBusyId(null)
    }
  }

  const finishRitual = () => {
    let nextStreak = 1
    try {
      const thisWeek = getIsoWeekKey()
      const lastWeekKey = `kasku_last_checkin_week_${userId}`
      const streakKey = `kasku_checkin_streak_${userId}`
      const lastKey = `kasku_last_checkin_${userId}`
      const lastWeek = localStorage.getItem(lastWeekKey)
      const prevStreak = Number(localStorage.getItem(streakKey) || '0')
      if (lastWeek === thisWeek) {
        nextStreak = Math.max(1, prevStreak)
      } else {
        const lastDate = new Date(Date.now() - 7 * 86400000)
        const expectedPrev = getIsoWeekKey(lastDate)
        nextStreak = lastWeek === expectedPrev ? prevStreak + 1 : 1
      }
      localStorage.setItem(lastKey, new Date().toISOString())
      localStorage.setItem(lastWeekKey, thisWeek)
      localStorage.setItem(streakKey, String(nextStreak))
    } catch {
      /* ignore storage restrictions */
    }
    setStreak(nextStreak)
    setStep(4)
    toast.success(bi(`Check-in beres! Streak ${nextStreak} minggu.`, `Check-in done! ${nextStreak}-week streak.`))
    onCompleted(nextStreak)
  }

  const stepsMeta = [
    { id: 1 as const, label: bi('Saldo', 'Balances'), Icon: Scale },
    { id: 2 as const, label: bi('Rutin', 'Recurring'), Icon: Repeat },
    { id: 3 as const, label: bi('Refleksi', 'Reflect'), Icon: Clock },
  ]

  return (
    <dialog
      ref={ref}
      className="modal-dialog"
      aria-labelledby="checkin-title"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-hairline)]">
        <div>
          <h2 id="checkin-title" className="text-lg font-bold m-0">
            {bi('Check-in Mingguan 2 Menit', '2-Minute Weekly Check-in')}
          </h2>
          <p className="text-xs text-[var(--ink-muted)] m-0">
            {bi('Nggak perlu catat tiap receh. Rapikan saldo minggu ini aja.', 'Skip daily micro-logging. Just sync this week.')}
          </p>
        </div>
        <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label={bi('Tutup check-in', 'Close check-in')}>
          <X size={18} />
        </button>
      </div>

      {/* Stepper indicator */}
      {step < 4 && (
        <div className="px-5 pt-4 pb-2 flex items-center gap-2">
          {stepsMeta.map((s) => {
            const active = step === s.id
            const done = step > s.id
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setErr('')
                  setFeedback('')
                  setStep(s.id)
                }}
                className={`flex-1 flex items-center justify-center gap-1.5 min-h-[36px] rounded-[10px] text-xs font-semibold border cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--accent-cobalt-soft)] text-[var(--accent-cobalt)] border-[var(--accent-cobalt-border)]'
                    : done
                    ? 'bg-[var(--pos-bg)] text-[var(--pos-text)] border-[var(--pos-border)]'
                    : 'bg-[var(--bg-canvas)] text-[var(--ink-muted)] border-[var(--border-hairline)]'
                }`}
              >
                {done ? <Check size={13} /> : <s.Icon size={13} />}
                <span>
                  {s.id}. {s.label}
                </span>
              </button>
            )
          })}
        </div>
      )}

      {/* Body */}
      <div className="p-5 overflow-y-auto flex-1 space-y-3">
        {err && <div role="alert" className="text-xs font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] px-3 py-2 rounded-[10px]">{err}</div>}
        {feedback && <div role="status" className="text-xs font-medium text-[var(--pos-text)] bg-[var(--pos-bg)] px-3 py-2 rounded-[10px]">{feedback}</div>}

        {step === 1 && (
          <div className="space-y-3">
            <p className="text-xs text-[var(--ink-secondary)] m-0">
              {bi(
                'Cek saldo asli di aplikasi bank atau e-wallet. Masukkan angkanya di sini, selisihnya biar KasKu yang catat.',
                'Check your real bank or e-wallet balance. Enter it here and KasKu logs the difference.',
              )}
            </p>
            {activeAccounts.length === 0 ? (
              <div className="text-xs text-[var(--ink-muted)] p-4 rounded-[12px] bg-[var(--bg-canvas)]">
                {bi('Belum ada dompet aktif.', 'No active wallets yet.')}
              </div>
            ) : (
              activeAccounts.map((a) => {
                const isDone = Boolean(doneIds[`acc:${a.id}`])
                return (
                  <div
                    key={a.id}
                    className="p-3.5 rounded-[14px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[var(--ink-primary)]">
                        {localizeAccountName(a.name, lang)} ({a.currency})
                      </span>
                      <span className="font-mono-num text-[var(--ink-muted)] money-val">
                        {bi('Tercatat:', 'Recorded:')} {formatMoney(a.balance_minor, a.currency, lang)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <MoneyInput
                        currency={a.currency}
                        allowNegative
                        value={balances[a.id] ?? ''}
                        onChange={(v) => setBalances((prev) => ({ ...prev, [a.id]: v }))}
                        ariaLabel={bi(`Saldo aktual ${a.name}`, `Actual balance for ${a.name}`)}
                        className="input-field min-h-[38px] font-mono-num text-sm flex-1"
                      />
                      <button
                        type="button"
                        disabled={busyId === a.id}
                        onClick={() => handleReconcile(a)}
                        className={isDone ? 'btn btn-secondary min-h-[38px] text-xs' : 'btn btn-primary min-h-[38px] text-xs'}
                      >
                        {isDone ? <Check size={14} /> : null}
                        {busyId === a.id ? '...' : isDone ? bi('Cocok', 'Matched') : bi('Cocokkan', 'Match')}
                      </button>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <p className="text-xs text-[var(--ink-secondary)] m-0">
              {bi(
                'Tandai tagihan yang sudah dibayar, atau ubah ke Bisa Di-cut kalau jarang dipakai.',
                'Mark bills you paid, or switch rarely used ones to Cuttable.',
              )}
            </p>
            {activeRecurring.length === 0 ? (
              <div className="text-xs text-[var(--ink-muted)] p-4 rounded-[12px] bg-[var(--bg-canvas)]">
                {bi('Belum ada pengeluaran rutin aktif.', 'No active recurring bills.')}
              </div>
            ) : (
              activeRecurring.map((r) => {
                const paid = Boolean(doneIds[`rec:${r.id}`])
                return (
                  <div
                    key={r.id}
                    className="p-3.5 rounded-[14px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[var(--ink-primary)] truncate">{r.name}</div>
                      <div className="text-xs text-[var(--ink-muted)] font-mono-num money-val">
                        {formatMoney(r.amount_minor, r.currency, lang)} • {bi('Jatuh tempo', 'Due')} {formatDateShort(r.next_due_date, lang)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => handleToggleEssential(r)}
                        className={`min-h-[34px] px-2.5 rounded-[9px] text-[11px] font-semibold border cursor-pointer ${
                          r.is_essential
                            ? 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-strong)]'
                            : 'bg-[var(--warn-bg)] text-[var(--warn-text)] border-[var(--warn-border)]'
                        }`}
                      >
                        {r.is_essential ? bi('Wajib', 'Essential') : bi('Bisa Di-cut', 'Cuttable')}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === r.id || paid}
                        onClick={() => handlePayRecurring(r)}
                        className={paid ? 'btn btn-secondary min-h-[34px] px-3 text-xs' : 'btn btn-primary min-h-[34px] px-3 text-xs'}
                      >
                        {paid ? bi('Tercatat', 'Logged') : bi('Catat', 'Log')}
                      </button>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3.5 rounded-[14px] bg-[var(--pos-bg)] text-[var(--pos-text)]">
                <div className="text-[11px] font-semibold">{bi('Diselamatkan 48 Jam', 'Saved via 48h Rule')}</div>
                <div className="font-mono-num font-bold text-lg mt-0.5 money-val">
                  {formatCompact(summary?.radar.cooling.saved_minor || 0, baseCurrency, lang)}
                </div>
              </div>
              <div className="p-3.5 rounded-[14px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
                <div className="text-[11px] font-semibold text-[var(--ink-secondary)]">{bi('Ditandai Nyesel', 'Marked Regret')}</div>
                <div className="font-mono-num font-bold text-lg mt-0.5 text-[var(--neg-text)] money-val">
                  {summary?.radar.regret_summary.count || 0} tx (
                  {formatCompact(summary?.radar.regret_summary.total_minor || 0, baseCurrency, lang)})
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-[var(--ink-primary)]">
                {bi('Barang Menunggu 48 Jam', 'Items in 48h Cooling')} ({waitingCooling.length})
              </div>
              {waitingCooling.length === 0 ? (
                <p className="text-xs text-[var(--ink-muted)] m-0 p-3.5 rounded-[12px] bg-[var(--bg-canvas)]">
                  {bi('Nggak ada barang yang lagi ditahan minggu ini.', 'Nothing on pause right now.')}
                </p>
              ) : (
                waitingCooling.map((c) => {
                  const skipped = Boolean(doneIds[`cool:${c.id}`])
                  return (
                    <div
                      key={c.id}
                      className="p-3 rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[var(--ink-primary)] truncate">{c.name}</div>
                        <div className="text-xs font-mono-num text-[var(--ink-muted)] money-val">
                          {formatMoney(c.amount_minor, c.currency, lang)}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busyId === c.id || skipped}
                        onClick={() => handleSkipCooling(c)}
                        className={skipped ? 'btn btn-secondary min-h-[34px] text-xs' : 'btn btn-obsidian min-h-[34px] text-xs'}
                      >
                        {skipped ? bi('Batal', 'Skipped') : bi('Batal Beli', 'Skip Purchase')}
                      </button>
                    </div>
                  )
                })
              )}
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="py-6 text-center space-y-3">
            <div className="w-14 h-14 mx-auto rounded-full bg-[var(--pos-bg)] text-[var(--pos-bar)] flex items-center justify-center">
              <CheckCircle2 size={30} />
            </div>
            <h2 className="text-xl font-bold m-0 text-[var(--ink-primary)]">
              {bi('Check-in beres', 'All synced up')}
            </h2>
            <p className="text-sm text-[var(--ink-secondary)] max-w-[360px] mx-auto m-0 leading-relaxed">
              {bi(
                'Saldo minggu ini sudah rapi tanpa harus repot nyatat tiap hari.',
                'Your balances are synced without tedious daily logging.',
              )}
            </p>
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[var(--accent-cobalt-soft)] text-[var(--accent-cobalt)] text-xs font-bold font-mono-num">
              {bi(`Streak Check-in: ${streak} minggu`, `Check-in Streak: ${streak} week${streak > 1 ? 's' : ''}`)}
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="px-5 py-3.5 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2 bg-[var(--bg-canvas)]">
        {step === 4 ? (
          <button type="button" className="btn btn-primary w-full" onClick={onClose}>
            {bi('Kembali ke Overview', 'Back to Overview')}
          </button>
        ) : (
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={step === 1}
              onClick={() => {
                setErr('')
                setFeedback('')
                setStep((prev) => (prev > 1 ? ((prev - 1) as 1 | 2 | 3) : 1))
              }}
            >
              <ArrowLeft size={15} /> {bi('Kembali', 'Back')}
            </button>
            {step < 3 ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setErr('')
                  setFeedback('')
                  setStep((prev) => (prev < 3 ? ((prev + 1) as 1 | 2 | 3) : 3))
                }}
              >
                {bi('Lanjut', 'Next')} <ArrowRight size={15} />
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={finishRitual}>
                <Check size={15} /> {bi('Selesaikan Check-in', 'Finish Check-in')}
              </button>
            )}
          </>
        )}
      </div>
    </dialog>
  )
}
