import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  CreditCard,
  Plus,
  Sparkles,
  Trash2,
  X,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Wallet,
  Loader2,
} from 'lucide-react'
import type {
  Account,
  Category,
  DebtAnalysisResponse,
  DebtItem,
  DebtSummary,
  PageRoute,
  ReceivableItem,
  ReceivableSummary,
  RecurringRule,
} from '../types'
import { api } from '../lib/api'
import {
  formatCompact,
  formatDateFull,
  formatMoney,
  localizeAccountName,
  localizeCategoryName,
  todayIso,
  toMajorString,
  toMinor,
} from '../lib/format'
import { usePreferences } from '../lib/preferences'
import { useToast } from '../lib/toast'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { DuplicateGuardDialog } from '../components/DuplicateGuardDialog'
import { checkDebtDuplicate, type DuplicateMatch } from '../lib/duplicateCheck'
import { ReceivablesPanel } from '../components/ReceivablesPanel'
import { PrePayLaterSimulator } from '../components/PrePayLaterSimulator'
import { DueCalendarPanel } from '../components/DueCalendarPanel'
import { CustomSelect } from '../components/ui/CustomSelect'
import { MoneyInput } from '../components/ui/MoneyInput'
import { DatePicker } from '../components/ui/DatePicker'
import { ToggleSwitch } from '../components/ui/ToggleSwitch'

function addMonthsLocal(isoDate: string, months: number): string {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number)
  const total = y * 12 + (m - 1) + months
  const ny = Math.floor(total / 12)
  const nm = (total % 12) + 1
  const maxD = new Date(Date.UTC(ny, nm, 0)).getUTCDate()
  return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(Math.max(1, d || 1), maxD)).padStart(2, '0')}`
}

type DebtsTab = 'debts' | 'receivables' | 'simulate' | 'calendar'

interface Props {
  debts: DebtItem[]
  summary: DebtSummary | null
  receivables?: ReceivableItem[]
  receivableSummary?: ReceivableSummary | null
  recurringRules?: RecurringRule[]
  accounts: Account[]
  categories?: Category[]
  baseCurrency: string
  liquidCashMinor?: number
  monthlyIncomeMinor?: number
  safeDailyMinor?: number
  remainingDays?: number
  prefillAmountMinor?: number | null
  onClearPrefill?: () => void
  onNavigate?: (r: PageRoute) => void
  onRefresh: () => void
}

const LENDER_PRESETS = [
  'SPayLater',
  'GoPay Later',
  'Kredivo',
  'Akulaku',
  'TikTok PayLater',
  'Atome',
  'Kartu Kredit',
  'Teman / Keluarga',
]

function extractDebtCategory(note: string): { category: string | null; cleanNote: string } {
  const m = note.match(/^\[Kategori:\s*([^\]]+)\]\s*(.*)$/i)
  if (!m) return { category: null, cleanNote: note }
  return { category: m[1].trim(), cleanNote: m[2].trim() }
}

export function DebtsPage({
  debts,
  summary,
  receivables = [],
  receivableSummary = null,
  recurringRules = [],
  accounts,
  categories = [],
  baseCurrency,
  liquidCashMinor = 0,
  monthlyIncomeMinor = 0,
  safeDailyMinor = 0,
  remainingDays = 30,
  prefillAmountMinor,
  onClearPrefill,
  onNavigate,
  onRefresh,
}: Props) {
  const { lang, bi } = usePreferences()
  const toast = useToast()
  const [tab, setTab] = useState<DebtsTab>('debts')
  const activeAccounts = accounts.filter((a) => !a.is_archived)
  const expenseCategories = categories.filter((c) => !c.is_archived && c.kind === 'expense')

  // Add debt form
  const [name, setName] = useState('')
  const [lenderChoice, setLenderChoice] = useState('SPayLater')
  const [customLender, setCustomLender] = useState('')
  const [debtCategoryId, setDebtCategoryId] = useState('')
  const [kind, setKind] = useState<'paylater' | 'personal' | 'installment'>('paylater')
  const [principal, setPrincipal] = useState('')
  const [monthly, setMonthly] = useState('')
  const [interest, setInterest] = useState('0')
  const [dueDate, setDueDate] = useState('')
  const [note, setNote] = useState('')
  const [useSchedule, setUseSchedule] = useState(false)
  const [tenorCount, setTenorCount] = useState(3)
  const [firstDueDate, setFirstDueDate] = useState(todayIso())
  const [scheduleAmts, setScheduleAmts] = useState<string[]>(['', '', ''])
  const [dismissEmptyPrompt, setDismissEmptyPrompt] = useState(false)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const [dupMatch, setDupMatch] = useState<DuplicateMatch | null>(null)
  const formRef = useRef<HTMLElement>(null)

  // Pay modal
  const payDlgRef = useRef<HTMLDialogElement>(null)
  const [payingDebt, setPayingDebt] = useState<DebtItem | null>(null)
  const [payingInstId, setPayingInstId] = useState<string>('')
  const [payCategoryId, setPayCategoryId] = useState('')
  const [payAmount, setPayAmount] = useState('')
  const [payAccountId, setPayAccountId] = useState(activeAccounts[0]?.id || '')
  const [payDate, setPayDate] = useState(todayIso())
  const [payNote, setPayNote] = useState('')
  const [payBusy, setPayBusy] = useState(false)
  const [payErr, setPayErr] = useState('')

  // Delete dialog
  const [confirmDebt, setConfirmDebt] = useState<DebtItem | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  // AI payoff coach
  const [analysis, setAnalysis] = useState<DebtAnalysisResponse | null>(null)
  const [aiBusy, setAiBusy] = useState(false)
  const [aiErr, setAiErr] = useState('')

  useEffect(() => {
    if (prefillAmountMinor && prefillAmountMinor > 0) {
      setTab('debts')
      setName(bi('Defisit saldo bulan ini', 'Current balance deficit'))
      setLenderChoice('SPayLater')
      setCustomLender('')
      setKind('paylater')
      setPrincipal(toMajorString(prefillAmountMinor, baseCurrency))
      setMonthly(toMajorString(prefillAmountMinor, baseCurrency))
      toast.info(bi('Nominal defisit sudah diisi otomatis di form utang.', 'Deficit amount prefilled in the debt form.'))
      onClearPrefill?.()
    }
  }, [prefillAmountMinor, baseCurrency])

  const ratioPct = summary?.paylater_ratio_pct || 0
  const totalRem = summary?.total_remaining_base_minor || 0
  const totalMo = summary?.total_monthly_installment_base_minor || 0
  const incBasis = summary?.monthly_income_basis_minor || 0
  const status = summary?.status || 'safe'
  const barWidth = Math.min(100, Math.round((ratioPct / 30) * 100))

  const applyTenor = (nextLen: number) => {
    const clamped = Math.max(1, Math.min(36, Math.trunc(nextLen) || 1))
    setTenorCount(clamped)
    setScheduleAmts((prev) => {
      if (prev.length === clamped) return prev
      if (clamped < prev.length) return prev.slice(0, clamped)
      return [...prev, ...Array.from({ length: clamped - prev.length }, () => prev[0] || '')]
    })
  }

  const startSchedulePrompt = (months: number) => {
    setUseSchedule(true)
    setKind('paylater')
    applyTenor(months)
    setDismissEmptyPrompt(true)
    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      document.getElementById('debt-name')?.focus()
    }, 60)
  }

  const equalizeSchedule = () => {
    const seed = scheduleAmts[0] || (principal.trim() ? toMajorString(Math.ceil(toMinor(principal, baseCurrency) / tenorCount), baseCurrency) : '')
    if (!seed) return
    setScheduleAmts(Array.from({ length: tenorCount }, () => seed))
  }

  const scheduleSumMinor = useSchedule
    ? scheduleAmts.reduce((acc, s) => acc + Math.max(0, toMinor(s || '0', baseCurrency)), 0)
    : 0

  const coverage = summary?.coverage ?? null

  const performCreate = async () => {
    const installmentsPayload = useSchedule
      ? scheduleAmts.map((s, idx) => ({
          due_date: addMonthsLocal(firstDueDate || todayIso(), idx),
          amount_minor: toMinor(s || '0', baseCurrency),
        }))
      : undefined
    const principalMinor = useSchedule ? scheduleSumMinor : toMinor(principal, baseCurrency)
    const monthlyMinor = useSchedule
      ? (installmentsPayload?.[0]?.amount_minor || 0)
      : monthly.trim()
      ? toMinor(monthly, baseCurrency)
      : principalMinor
    const rateNum = Number(interest) || 0
    const resolvedLender = lenderChoice === '__custom__' ? customLender.trim() : lenderChoice
    const pickedCat = expenseCategories.find((c) => c.id === debtCategoryId)
    const finalNote = pickedCat
      ? `[Kategori: ${localizeCategoryName(pickedCat.name, lang)}] ${note.trim()}`.trim()
      : note.trim()
    setSaving(true)
    try {
      await api('/api/debts', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          lender: resolvedLender,
          kind,
          principal_minor: principalMinor,
          monthly_installment_minor: monthlyMinor,
          interest_rate_pct: Math.max(0, Math.min(100, rateNum)),
          currency: baseCurrency,
          due_date: useSchedule ? (firstDueDate || todayIso()) : dueDate || undefined,
          installments: installmentsPayload,
          note: finalNote,
        }),
      })
      setName('')
      setCustomLender('')
      setDebtCategoryId('')
      setPrincipal('')
      setMonthly('')
      setInterest('0')
      setDueDate('')
      setNote('')
      setScheduleAmts(Array.from({ length: tenorCount }, () => ''))
      toast.success(
        useSchedule
          ? bi(`Jadwal cicilan ${tenorCount} bulan disimpan.`, `${tenorCount}-month installment schedule saved.`)
          : bi('Catatan utang / PayLater ditambahkan.', 'Debt / PayLater entry added.'),
      )
      onRefresh()
    } catch (e2: any) {
      setErr(e2?.message || bi('Gagal menyimpan utang.', 'Failed to save debt.'))
    } finally {
      setSaving(false)
    }
  }

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    const principalMinor = useSchedule ? scheduleSumMinor : toMinor(principal, baseCurrency)
    const monthlyMinor = useSchedule
      ? toMinor(scheduleAmts[0] || '0', baseCurrency)
      : monthly.trim()
      ? toMinor(monthly, baseCurrency)
      : principalMinor
    const resolvedLender = lenderChoice === '__custom__' ? customLender.trim() : lenderChoice
    if (!name.trim()) {
      setErr(bi('Nama utang atau barang wajib diisi.', 'Debt or item name is required.'))
      return
    }
    if (useSchedule) {
      for (let i = 0; i < scheduleAmts.length; i++) {
        if (toMinor(scheduleAmts[i] || '0', baseCurrency) <= 0) {
          setErr(bi(`Nominal bulan ke-${i + 1} harus lebih dari 0.`, `Month ${i + 1} amount must be greater than 0.`))
          return
        }
      }
    } else if (principalMinor <= 0) {
      setErr(bi('Total pokok utang harus lebih dari 0.', 'Principal amount must be greater than 0.'))
      return
    }
    if (!resolvedLender) {
      setErr(bi('Pilih atau isi sumber utang / platform.', 'Select or enter a lender or platform.'))
      return
    }
    const hit = checkDebtDuplicate(
      {
        name: name.trim(),
        lender: resolvedLender,
        kind,
        principal_minor: principalMinor,
        monthly_installment_minor: monthlyMinor,
        currency: baseCurrency,
      },
      debts,
      incBasis,
      lang,
    )
    if (hit) {
      setDupMatch(hit)
      return
    }
    await performCreate()
  }

  const openPay = (d: DebtItem) => {
    setPayingDebt(d)
    const nextInst = d.next_installment || d.installments?.find((x) => x.status !== 'paid') || null
    const suggested = nextInst
      ? nextInst.remaining_minor
      : d.monthly_installment_minor > 0
      ? Math.min(d.remaining_minor, d.monthly_installment_minor)
      : d.remaining_minor
    setPayingInstId(nextInst?.id || '')
    const defaultDebtCat = expenseCategories.find((c) => c.name.toLowerCase() === 'cicilan & utang')
    setPayCategoryId(defaultDebtCat?.id || '')
    setPayAmount(toMajorString(suggested, d.currency))
    setPayAccountId(activeAccounts[0]?.id || '')
    setPayDate(todayIso())
    setPayNote(
      nextInst
        ? `Cicilan ke-${nextInst.installment_no} ${d.name} (${d.lender})`
        : `Bayar cicilan ${d.name} (${d.lender})`,
    )
    setPayErr('')
    payDlgRef.current?.showModal()
  }

  const handlePaySubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!payingDebt) return
    setPayErr('')
    const amt = toMinor(payAmount, payingDebt.currency)
    if (amt <= 0) {
      setPayErr(bi('Nominal bayar harus lebih dari 0.', 'Payment amount must be greater than 0.'))
      return
    }
    if (!payAccountId) {
      setPayErr(bi('Pilih dompet pembayaran.', 'Select a wallet to pay from.'))
      return
    }
    setPayBusy(true)
    try {
      const res = await api<{ status: string; remaining_minor: number }>(`/api/debts/${payingDebt.id}/pay`, {
        method: 'POST',
        body: JSON.stringify({
          amount_minor: amt,
          account_id: payAccountId,
          category_id: payCategoryId || undefined,
          installment_id: payingInstId || undefined,
          occurred_at: payDate,
          note: payNote.trim(),
        }),
      })
      payDlgRef.current?.close()
      toast.success(
        res.status === 'paid'
          ? bi('Lunas! Saldo dompet & riwayat transaksi otomatis diperbarui.', 'Paid off! Wallet and transactions updated.')
          : bi('Cicilan tercatat sebagai transaksi keluar.', 'Installment recorded as an expense transaction.'),
      )
      onRefresh()
    } catch (e2: any) {
      setPayErr(e2?.message || bi('Gagal mencatat pembayaran.', 'Failed to record payment.'))
    } finally {
      setPayBusy(false)
    }
  }

  const handleDeleteConfirm = async () => {
    if (!confirmDebt) return
    setDeleteBusy(true)
    try {
      await api(`/api/debts/${confirmDebt.id}`, { method: 'DELETE' })
      setConfirmDebt(null)
      toast.success(bi('Catatan utang dihapus.', 'Debt entry deleted.'))
      onRefresh()
    } catch (e2: any) {
      toast.error(e2?.message || bi('Gagal menghapus utang.', 'Failed to delete debt.'))
    } finally {
      setDeleteBusy(false)
    }
  }

  const runAnalyze = async () => {
    setAiErr('')
    setAiBusy(true)
    try {
      const res = await api<DebtAnalysisResponse>('/api/debts/analyze', {
        method: 'POST',
        body: JSON.stringify({ lang }),
      })
      setAnalysis(res)
    } catch (e2: any) {
      setAiErr(e2?.message || bi('Gagal menganalisis strategi pelunasan.', 'Failed to analyze payoff plan.'))
    } finally {
      setAiBusy(false)
    }
  }

  const tabs: { id: DebtsTab; label: string }[] = [
    { id: 'debts', label: bi('Utang & PayLater', 'Debts & PayLater') },
    { id: 'receivables', label: bi('Piutang & Split Bill', 'Splits & Owed') },
    { id: 'simulate', label: bi('Simulasi Gesek', 'PayLater Sim') },
    { id: 'calendar', label: bi('Kalender Jatuh Tempo', 'Due Calendar') },
  ]
  const tabIdx = Math.max(0, tabs.findIndex((t) => t.id === tab))

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <div className="flex flex-col gap-3">
        <p className="text-[13.5px] text-[var(--ink-secondary)] leading-relaxed m-0">
          {bi(
            'Satu pusat kontrol untuk utang, split bill teman, simulasi sebelum gesek PayLater, dan kalender jatuh tempo.',
            'One hub for debts, friend split bills, pre-PayLater simulation, and a unified due-date calendar.',
          )}
        </p>

        {/* Responsive 4-tab bar: 2x2 grid on mobile, sliding pill on sm+ */}
        <div data-tour="debts-tabs">
          <div
            role="tablist"
            aria-label={bi('Menu utang dan piutang', 'Debts and splits sections')}
            className="seg-group relative rounded-[16px] sm:rounded-full grid grid-cols-2 gap-1 sm:gap-0 sm:inline-grid sm:grid-cols-4 w-full sm:w-auto p-[4px] sm:p-[3px]"
          >
            <span
              aria-hidden="true"
              className="hidden sm:block pointer-events-none absolute inset-y-[3px] left-[3px] w-[calc((100%-6px)/4)] rounded-full bg-[var(--seg-active-bg)] shadow-[0_2px_6px_rgba(17,18,22,0.16)] transition-transform duration-180 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ transform: `translateX(${tabIdx * 100}%)` }}
            />
            {tabs.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                aria-pressed={tab === item.id}
                onClick={() => setTab(item.id)}
                className={`seg-btn relative z-10 rounded-[12px] sm:rounded-full sm:!bg-transparent sm:!shadow-none px-2.5 sm:px-4 text-[12px] sm:text-[0.76rem] truncate ${
                  tab === item.id
                    ? 'bg-[var(--seg-active-bg)] !text-[var(--seg-active-text)] shadow-[0_2px_6px_rgba(17,18,22,0.16)]'
                    : '!bg-transparent !shadow-none'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {tab === 'receivables' && (
        <div key="receivables" className="kasku-tab-enter">
          <ReceivablesPanel
            receivables={receivables}
            summary={receivableSummary}
            accounts={accounts}
            baseCurrency={baseCurrency}
            onRefresh={onRefresh}
          />
        </div>
      )}

      {tab === 'simulate' && (
        <div key="simulate" className="kasku-tab-enter">
          <PrePayLaterSimulator
            baseCurrency={baseCurrency}
            debtSummary={summary}
            safeDailyMinor={safeDailyMinor}
            remainingDays={remainingDays}
            liquidCashMinor={liquidCashMinor}
            monthlyIncomeMinor={monthlyIncomeMinor}
            onRefresh={onRefresh}
            onNavigate={onNavigate}
          />
        </div>
      )}

      {tab === 'calendar' && (
        <div key="calendar" className="kasku-tab-enter">
          <DueCalendarPanel
            recurringRules={recurringRules}
            debts={debts}
            receivables={receivables}
            baseCurrency={baseCurrency}
          />
        </div>
      )}

      {tab === 'debts' && (
      <div key="debts" className="kasku-tab-enter flex flex-col gap-6">

      {/* Debt Coverage Warning Banner */}
      {coverage && coverage.severity !== 'ok' && (
        <section
          role="alert"
          className={`rounded-[16px] border p-4 sm:p-5 flex items-start gap-3 ${
            coverage.severity === 'critical'
              ? 'bg-[var(--neg-bg)] border-[var(--neg-border)] text-[var(--neg-text)]'
              : 'bg-[var(--warn-bg)] border-[var(--warn-border)] text-[var(--warn-text)]'
          }`}
        >
          <AlertTriangle size={20} className="shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <h2 className="text-[14.5px] font-bold m-0">
              {coverage.severity === 'critical'
                ? bi(
                    `Uang saat ini belum cukup untuk bayar cicilan bulan ini (kurang ${formatMoney(coverage.shortfall_this_month_minor, baseCurrency, lang)})`,
                    `Available balance cannot cover this month's installments (short ${formatMoney(coverage.shortfall_this_month_minor, baseCurrency, lang)})`,
                  )
                : bi(
                    `Total sisa utang melebihi saldo sekarang (selisih ${formatMoney(coverage.shortfall_total_minor, baseCurrency, lang)})`,
                    `Total remaining debt exceeds current cash (gap ${formatMoney(coverage.shortfall_total_minor, baseCurrency, lang)})`,
                  )}
            </h2>
            <p className="text-xs opacity-90 mt-1 mb-0 leading-relaxed">
              {bi(
                `Saldo semua dompet: ${formatMoney(coverage.liquid_cash_minor, baseCurrency, lang)} · Cicilan bulan ini: ${formatMoney(coverage.due_this_month_minor, baseCurrency, lang)} · Total sisa utang: ${formatMoney(coverage.total_remaining_debt_minor, baseCurrency, lang)}${
                  coverage.nearest_due_name && coverage.nearest_due_date
                    ? ` · Paling dekat: ${coverage.nearest_due_name} (${formatDateFull(coverage.nearest_due_date, lang)})`
                    : ''
                }${
                  coverage.daily_needed_minor > 0
                    ? ` · Target sisihkan: ${formatMoney(coverage.daily_needed_minor, baseCurrency, lang)}/hari`
                    : ''
                }`,
                `All wallets: ${formatMoney(coverage.liquid_cash_minor, baseCurrency, lang)} · Due this month: ${formatMoney(coverage.due_this_month_minor, baseCurrency, lang)} · Total remaining: ${formatMoney(coverage.total_remaining_debt_minor, baseCurrency, lang)}`,
              )}
            </p>
          </div>
        </section>
      )}

      {/* First-time empty installment prompt */}
      {debts.length === 0 && !dismissEmptyPrompt && (
        <section className="surface-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-[var(--accent-primary-border)] bg-[var(--accent-primary-soft)]/50">
          <div>
            <h2 className="text-[15.5px] font-bold text-[var(--ink-primary)] m-0">
              {bi('Apakah kamu sedang punya cicilan aktif (PayLater / barang)?', 'Do you currently have any active installments or PayLater?')}
            </h2>
            <p className="text-xs text-[var(--ink-secondary)] mt-1 mb-0">
              {bi(
                'Pilih tenor di samping supaya kamu bisa isi nominal bulan ke-1, ke-2, ke-3, dst. Sistem akan otomatis mengingatkan jika saldo belum cukup.',
                'Pick a term length to enter month-by-month amounts. KasKu warns you automatically if cash runs short.',
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            {[3, 6, 12].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => startSchedulePrompt(m)}
                className="btn btn-primary rounded-full min-h-[36px] text-xs px-3.5"
              >
                {m} {bi('bulan', 'mo')}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setDismissEmptyPrompt(true)}
              className="btn btn-secondary rounded-full min-h-[36px] text-xs px-3.5"
            >
              {bi('Tidak ada', 'None')}
            </button>
          </div>
        </section>
      )}

      {/* Top Guardrail PayLater 10% Card */}
      <section data-tour="debts-cap" className="surface-card p-6 flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className={`w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0 ${
                status === 'danger'
                  ? 'bg-[var(--neg-bg)] text-[var(--neg-bar)]'
                  : status === 'warn'
                  ? 'bg-[var(--warn-bg)] text-[var(--warn-bar)]'
                  : 'bg-[var(--pos-bg)] text-[var(--pos-bar)]'
              }`}
            >
              {status === 'safe' ? (
                <ShieldCheck size={18} aria-hidden="true" />
              ) : (
                <AlertTriangle size={18} aria-hidden="true" />
              )}
            </span>
            <div>
              <h2 className="text-[16px] font-bold text-[var(--ink-primary)]">
                {bi('Guardrail PayLater 10%', '10% PayLater Guardrail')}
              </h2>
              <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                {bi(
                  `Basis pemasukan bulanan: ${formatMoney(incBasis, baseCurrency, lang)}`,
                  `Monthly income basis: ${formatMoney(incBasis, baseCurrency, lang)}`,
                )}
              </p>
            </div>
          </div>

          <span
            className={`px-3 py-1 rounded-full text-xs font-bold ${
              status === 'danger'
                ? 'bg-[var(--neg-bg)] text-[var(--neg-text)]'
                : status === 'warn'
                ? 'bg-[var(--warn-bg)] text-[var(--warn-text)]'
                : 'bg-[var(--pos-bg)] text-[var(--pos-text)]'
            }`}
          >
            {status === 'danger'
              ? bi('Risiko Tinggi (>20%)', 'High Risk (>20%)')
              : status === 'warn'
              ? bi('Waspada (10-20%)', 'Caution (10-20%)')
              : bi('Aman (<=10%)', 'Safe (<=10%)')}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4">
            <div className="text-xs text-[var(--ink-muted)]">{bi('Total Sisa Utang', 'Total Remaining')}</div>
            <div className={`text-[22px] font-semibold font-mono-num mt-1 money-val ${totalRem > 0 ? 'text-[var(--ink-primary)]' : 'text-[var(--pos-text)]'}`}>
              {formatMoney(totalRem, baseCurrency, lang)}
            </div>
          </div>
          <div className="rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4">
            <div className="text-xs text-[var(--ink-muted)]">{bi('Cicilan / Bulan', 'Monthly Installment')}</div>
            <div className="text-[22px] font-semibold font-mono-num text-[var(--ink-primary)] mt-1 money-val">
              {formatMoney(totalMo, baseCurrency, lang)}
            </div>
          </div>
          <div className="rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4">
            <div className="text-xs text-[var(--ink-muted)]">{bi('Rasio PayLater / Pemasukan', 'PayLater / Income Ratio')}</div>
            <div
              className={`text-[22px] font-semibold font-mono-num mt-1 ${
                status === 'danger'
                  ? 'text-[var(--neg-text)]'
                  : status === 'warn'
                  ? 'text-[var(--warn-text)]'
                  : 'text-[var(--pos-text)]'
              }`}
            >
              {ratioPct.toFixed(1)}%
            </div>
          </div>
        </div>

        {/* Bar with explicit 10% marker line */}
        <div className="flex flex-col gap-1.5">
          <div className="relative h-[12px] w-full rounded-full bg-[var(--bar-track-bg)] overflow-visible">
            <div
              className="h-full rounded-full transition-[width,background-color] duration-250"
              style={{
                width: `${barWidth}%`,
                backgroundColor:
                  status === 'danger'
                    ? 'var(--neg-bar)'
                    : status === 'warn'
                    ? 'var(--warn-bar)'
                    : 'var(--pos-bar)',
              }}
            />
            <div
              title={bi('Batas aman 10%', '10% safe cap')}
              className="absolute -top-1 -bottom-1 w-[2px] bg-[var(--ink-primary)] rounded-full"
              style={{ left: '33.3%' }}
            />
          </div>
          <div className="flex justify-between text-[11px] font-mono-num text-[var(--ink-muted)]">
            <span>0%</span>
            <span className="font-semibold text-[var(--ink-primary)]" style={{ marginLeft: '14%' }}>
              {bi('Batas aman 10%', '10% Safe Cap')}
            </span>
            <span>30%+</span>
          </div>
        </div>
      </section>

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Gemini Payoff Coach + Active/Paid List */}
        <div className="lg:col-span-7 flex flex-col gap-5 min-w-0">
          {/* Gemini AI Strategy Card */}
          <section className="card-obsidian rounded-[18px] p-5 sm:p-6 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-[10px] hero-glass flex items-center justify-center text-white">
                  <Sparkles size={16} aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-[15.5px] font-bold text-white m-0">
                    {bi('Strategi Lunas (Asisten AI)', 'Payoff Coach (AI Assistant)')}
                  </h2>
                  <p className="text-[11.5px] text-[#9FB0C3] mt-0.5">
                    {bi('Analisis rasio, urutan pelunasan, dan tagihan yang bisa dijeda.', 'Ratio review, payoff order, and cuttable bill tips.')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={aiBusy}
                onClick={runAnalyze}
                className="h-9 px-4 rounded-full bg-white text-[#101921] hover:bg-white/90 text-xs font-semibold border-0 cursor-pointer transition-colors disabled:opacity-70 inline-flex items-center gap-1.5"
              >
                {aiBusy && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
                <span>{aiBusy ? bi('Menganalisa...', 'Analyzing...') : bi('Analisis Sekarang', 'Analyze Now')}</span>
              </button>
            </div>

            {aiBusy && (
              <div className="kasku-popover-enter rounded-[12px] bg-white/[0.06] border border-white/[0.08] p-4 flex flex-col gap-2.5">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-white">
                  <Loader2 size={14} className="animate-spin text-[#30D086]" aria-hidden="true" />
                  <span>{bi('Asisten AI sedang menyusun urutan pelunasan...', 'AI Assistant is building your payoff order...')}</span>
                </div>
                <div className="kasku-shimmer-bar opacity-90" aria-hidden="true" />
              </div>
            )}

            {aiErr && (
              <div role="alert" className="text-xs rounded-[10px] bg-white/10 text-[#FDA4AF] px-3.5 py-2.5">
                {aiErr}
              </div>
            )}

            {analysis ? (
              <div className="kasku-popover-enter rounded-[14px] bg-white/[0.06] border border-white/[0.08] p-4 flex flex-col gap-3 text-xs text-[#E2E8F0]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 text-white font-semibold">
                    {analysis.analysis.strategy_name}
                  </span>
                  <span className="text-[11px] font-mono-num text-[#9FB0C3]">
                    {analysis.engine === 'gemini'
                      ? bi('Asisten AI', 'AI Assistant')
                      : bi('Mode Lokal', 'Local Engine')}
                    {analysis.analysis.estimated_months > 0
                      ? ` · ~${analysis.analysis.estimated_months} ${bi('bln', 'mo')}`
                      : ''}
                  </span>
                </div>
                <p className="text-[13px] text-white leading-relaxed m-0">
                  {analysis.analysis.summary}
                </p>
                <ol className="list-decimal pl-4 space-y-1.5 text-[#CBD5E1] leading-relaxed m-0">
                  {analysis.analysis.steps.map((s, idx) => (
                    <li key={idx}>{s}</li>
                  ))}
                </ol>
                {analysis.analysis.cuttable_tip && (
                  <div className="pt-2 border-t border-white/10 text-[#86EFAC]">
                    <strong>{bi('Saran pangkas:', 'Cut tip:')}</strong> {analysis.analysis.cuttable_tip}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#9FB0C3] m-0">
                {bi(
                  'Klik "Analisis Sekarang" buat dapat urutan pelunasan Avalanche/Snowball sesuai daftar utang dan langganan aktifmu.',
                  'Click "Analyze Now" to get an Avalanche/Snowball plan based on your active debts and bills.',
                )}
              </p>
            )}
          </section>

          {/* Debts List */}
          <section className="surface-card p-5 sm:p-6 flex flex-col gap-4">
            <h2 className="text-[15.5px] font-bold text-[var(--ink-primary)] m-0">
              {bi('Daftar Utang & PayLater', 'Debts & PayLater List')} ({debts.length})
            </h2>
            {debts.length === 0 ? (
              <div className="rounded-[12px] border border-dashed border-[var(--border-strong)] p-8 text-center text-xs text-[var(--ink-muted)]">
                {bi('Mantap! Belum ada utang atau cicilan PayLater yang aktif.', 'Nice! No active debts or PayLater balances yet.')}
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {debts.map((d) => {
                  const paid = d.principal_minor > 0
                    ? Math.max(0, d.principal_minor - d.remaining_minor)
                    : 0
                  const pct = d.principal_minor > 0
                    ? Math.min(100, Math.round((paid / d.principal_minor) * 100))
                    : 0
                  const isPaid = d.status === 'paid'
                  const parsedNote = extractDebtCategory(d.note || '')
                  return (
                    <article
                      key={d.id}
                      className={`rounded-[14px] border p-4 flex flex-col gap-3 transition-colors ${
                        isPaid
                          ? 'bg-[var(--bg-subtle)]/55 border-[var(--border-hairline)] opacity-80'
                          : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[14.5px] font-semibold text-[var(--ink-primary)] truncate">
                              {d.name}
                            </span>
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                              {d.kind === 'paylater'
                                ? 'PayLater'
                                : d.kind === 'installment'
                                ? bi('Cicilan', 'Installment')
                                : bi('Pinjaman', 'Personal')}
                            </span>
                            {parsedNote.category && (
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
                                {parsedNote.category}
                              </span>
                            )}
                            {isPaid && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--pos-bg)] text-[var(--pos-text)]">
                                <CheckCircle2 size={11} aria-hidden="true" /> {bi('Lunas', 'Paid')}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[var(--ink-muted)] mt-1">
                            {d.lender}
                            {d.interest_rate_pct > 0 ? ` · ${d.interest_rate_pct}%/${bi('bln', 'mo')}` : ''}
                            {d.due_date ? ` · ${bi('Jatuh tempo', 'Due')} ${formatDateFull(d.due_date, lang)}` : ''}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-[15px] font-semibold font-mono-num text-[var(--ink-primary)] money-val">
                            {formatMoney(d.remaining_minor, d.currency, lang)}
                          </div>
                          <div className="text-[11px] font-mono-num text-[var(--ink-muted)]">
                            {bi('Cicilan', 'Mo')}: {formatCompact(d.monthly_installment_minor, d.currency, lang)}
                          </div>
                        </div>
                      </div>

                      <div className="bar-track">
                        <div
                          className="bar-fill"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: isPaid ? 'var(--pos-bar)' : 'var(--accent-primary)',
                          }}
                        />
                      </div>

                      {d.installments && d.installments.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {d.installments.map((inst) => (
                            <span
                              key={inst.id}
                              title={`${formatDateFull(inst.due_date, lang)} · ${formatMoney(inst.amount_minor, d.currency, lang)}`}
                              className={`text-[10.5px] font-mono-num font-semibold px-2 py-0.5 rounded-full border ${
                                inst.status === 'paid'
                                  ? 'bg-[var(--pos-bg)] border-[var(--pos-border)] text-[var(--pos-text)]'
                                  : inst.status === 'partial'
                                  ? 'bg-[var(--warn-bg)] border-[var(--warn-border)] text-[var(--warn-text)]'
                                  : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--ink-secondary)]'
                              }`}
                            >
                              {bi(`Bln ${inst.installment_no}`, `M${inst.installment_no}`)}: {formatCompact(inst.remaining_minor > 0 ? inst.remaining_minor : inst.amount_minor, d.currency, lang)}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-[var(--ink-muted)] font-mono-num">
                          {d.total_installments_count && d.total_installments_count > 0
                            ? bi(
                                `${d.paid_installments_count || 0}/${d.total_installments_count} bln lunas · ${pct}%`,
                                `${d.paid_installments_count || 0}/${d.total_installments_count} mo paid · ${pct}%`,
                              )
                            : `${pct}% ${bi('terbayar dari', 'paid of')} ${formatCompact(d.principal_minor, d.currency, lang)}`}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {!isPaid && (
                            <button
                              type="button"
                              onClick={() => openPay(d)}
                              className="btn btn-primary rounded-full min-h-[34px] text-xs px-3.5"
                            >
                              <Wallet size={13} aria-hidden="true" />
                              <span>{bi('Bayar Cicilan', 'Pay Installment')}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setConfirmDebt(d)}
                            aria-label={bi('Hapus catatan utang', 'Delete debt')}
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
        </div>

        {/* Right: Add Debt Form */}
        <section ref={formRef} className="lg:col-span-5 surface-card p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <CreditCard size={17} className="text-[var(--accent-primary)]" aria-hidden="true" />
            <h2 className="text-[15.5px] font-bold text-[var(--ink-primary)] m-0">
              {bi('Tambah Utang / PayLater', 'Add Debt / PayLater')}
            </h2>
          </div>

          <form onSubmit={handleCreate} noValidate className="flex flex-col gap-3.5">
            <div>
              <label htmlFor="debt-name" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                {bi('Nama keperluan', 'Item / Purpose')}
              </label>
              <input
                id="debt-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={bi('Mis. Router baru / servis motor', 'e.g. Router upgrade / bike service')}
                className="input-field"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="debt-lender" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                  {bi('Utang ke mana', 'Lender / Platform')}
                </label>
                <CustomSelect
                  id="debt-lender"
                  value={lenderChoice}
                  onChange={setLenderChoice}
                  ariaLabel={bi('Pilih sumber utang', 'Choose lender')}
                  options={[
                    ...LENDER_PRESETS.map((p) => ({ value: p, label: p })),
                    { value: '__custom__', label: bi('Lainnya (ketik sendiri)...', 'Other (custom)...') },
                  ]}
                />
              </div>
              <div>
                <label htmlFor="debt-kind" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                  {bi('Jenis', 'Type')}
                </label>
                <CustomSelect
                  id="debt-kind"
                  value={kind}
                  onChange={(v) => setKind(v as 'paylater' | 'personal' | 'installment')}
                  ariaLabel={bi('Jenis utang', 'Debt type')}
                  options={[
                    { value: 'paylater', label: 'PayLater' },
                    { value: 'installment', label: bi('Cicilan Barang', 'Installment') },
                    { value: 'personal', label: bi('Pinjaman Pribadi', 'Personal Loan') },
                  ]}
                />
              </div>
            </div>

            <div className="kasku-expand" data-open={lenderChoice === '__custom__'} aria-hidden={lenderChoice !== '__custom__'}>
              <div className="kasku-expand-inner">
                <div>
                  <label htmlFor="debt-lender-custom" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                    {bi('Nama platform / pemberi pinjaman', 'Custom lender / platform')}
                  </label>
                  <input
                    id="debt-lender-custom"
                    type="text"
                    value={customLender}
                    onChange={(e) => setCustomLender(e.target.value)}
                    placeholder={bi('Mis. Koperasi / Pinjaman Kampus', 'e.g. Campus coop / Bank')}
                    className="input-field"
                  />
                </div>
              </div>
            </div>

            {expenseCategories.length > 0 && (
              <div>
                <label htmlFor="debt-category" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                  {bi('Kategori (opsional)', 'Category (optional)')}
                </label>
                <CustomSelect
                  id="debt-category"
                  value={debtCategoryId}
                  onChange={setDebtCategoryId}
                  ariaLabel={bi('Pilih kategori utang', 'Choose debt category')}
                  options={[
                    { value: '', label: bi('Tanpa kategori', 'Uncategorized') },
                    ...expenseCategories.map((c) => ({
                      value: c.id,
                      label: localizeCategoryName(c.name, lang),
                      dotColor: c.color,
                    })),
                  ]}
                />
              </div>
            )}

            <div className="rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-3.5 flex flex-col gap-3">
              <ToggleSwitch
                id="debt-use-schedule"
                size="sm"
                checked={useSchedule}
                onChange={(v) => {
                  setUseSchedule(v)
                  if (v && scheduleAmts.every((x) => !x) && principal.trim()) {
                    const share = Math.ceil(toMinor(principal, baseCurrency) / tenorCount)
                    const s = toMajorString(share, baseCurrency)
                    setScheduleAmts(Array.from({ length: tenorCount }, () => s))
                  }
                }}
                label={bi('Pakai jadwal cicilan per bulan (beda tiap bulan boleh)', 'Use monthly installment schedule (flexible amounts)')}
              />

              {useSchedule ? (
                <div className="flex flex-col gap-3 pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="debt-tenor" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                        {bi('Berapa bulan?', 'How many months?')}
                      </label>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {[1, 3, 6, 12].map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => applyTenor(m)}
                            className={`text-xs font-semibold px-2.5 py-1 rounded-full border cursor-pointer ${
                              tenorCount === m
                                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] border-[var(--accent-primary)]'
                                : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-hairline)]'
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                        <input
                          id="debt-tenor"
                          type="number"
                          min={1}
                          max={36}
                          value={tenorCount}
                          onChange={(e) => applyTenor(Number(e.target.value))}
                          aria-label={bi('Jumlah bulan cicilan', 'Installment months')}
                          className="input-field w-[64px] min-h-[34px] py-1 px-2 text-xs font-mono-num"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="debt-first-due" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                        {bi('Jatuh tempo bulan ke-1', 'Month 1 due date')}
                      </label>
                      <DatePicker id="debt-first-due" value={firstDueDate} onChange={setFirstDueDate} align="right" />
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11.5px]">
                    <span className="font-semibold text-[var(--ink-secondary)]">
                      {bi(`Rincian Bulan 1-${tenorCount}`, `Month 1-${tenorCount} Breakdown`)}
                    </span>
                    <button
                      type="button"
                      onClick={equalizeSchedule}
                      className="text-[11.5px] font-semibold text-[var(--accent-primary)] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                    >
                      {bi('Samakan semua bulan', 'Copy Month 1 to all')}
                    </button>
                  </div>

                  <div className="max-h-[240px] overflow-y-auto pr-1 flex flex-col gap-2">
                    {scheduleAmts.map((val, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                        <div className="col-span-5 text-[11.5px] text-[var(--ink-secondary)] leading-tight">
                          <span className="font-semibold">{bi(`Bulan ${idx + 1}`, `Month ${idx + 1}`)}</span>
                          <span className="block text-[10.5px] text-[var(--ink-muted)] font-mono-num">
                            {formatDateFull(addMonthsLocal(firstDueDate || todayIso(), idx), lang)}
                          </span>
                        </div>
                        <div className="col-span-7">
                          <MoneyInput
                            currency={baseCurrency}
                            ariaLabel={bi(`Nominal bulan ke-${idx + 1}`, `Month ${idx + 1} amount`)}
                            value={val}
                            onChange={(next) =>
                              setScheduleAmts((prev) => prev.map((x, j) => (j === idx ? next : x)))
                            }
                            placeholder="150.000"
                            className="input-field min-h-[36px] text-xs font-mono-num font-semibold"
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between text-xs pt-2 border-t border-[var(--border-hairline)]">
                    <span className="text-[var(--ink-muted)]">{bi('Total semua cicilan', 'Total installments')}</span>
                    <span className="font-mono-num font-bold text-[var(--ink-primary)]">
                      {formatMoney(scheduleSumMinor, baseCurrency, lang)}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label htmlFor="debt-principal" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                      {bi('Total pokok', 'Principal')} ({baseCurrency})
                    </label>
                    <MoneyInput
                      id="debt-principal"
                      currency={baseCurrency}
                      value={principal}
                      onChange={setPrincipal}
                      placeholder="300.000"
                    />
                  </div>
                  <div>
                    <label htmlFor="debt-monthly" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                      {bi('Cicilan / bln', 'Monthly pay')}
                    </label>
                    <MoneyInput
                      id="debt-monthly"
                      currency={baseCurrency}
                      value={monthly}
                      onChange={setMonthly}
                      placeholder={bi('Otomatis = total', 'Default = total')}
                    />
                  </div>
                </div>
              )}
            </div>

            <div className={`grid grid-cols-1 ${useSchedule ? '' : 'sm:grid-cols-2'} gap-3`}>
              <div>
                <label htmlFor="debt-rate" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                  {bi('Bunga % / bln', 'Interest % / mo')}
                </label>
                <input
                  id="debt-rate"
                  type="number"
                  step="0.1"
                  min={0}
                  max={100}
                  value={interest}
                  onChange={(e) => setInterest(e.target.value)}
                  className="input-field font-mono-num"
                />
              </div>
              {!useSchedule && (
                <div>
                  <label htmlFor="debt-due" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                    {bi('Jatuh tempo (opsional)', 'Due date (optional)')}
                  </label>
                  <DatePicker
                    id="debt-due"
                    value={dueDate}
                    onChange={setDueDate}
                    allowClear
                    align="right"
                  />
                </div>
              )}
            </div>

            <div>
              <label htmlFor="debt-note" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                {bi('Catatan (opsional)', 'Note (optional)')}
              </label>
              <input
                id="debt-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={bi('Contoh: tenor 3 bulan tanpa denda', 'e.g. 3 months zero fee')}
                className="input-field"
              />
            </div>

            {err && (
              <div role="alert" className="text-xs font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] px-3.5 py-2.5 rounded-[10px]">
                {err}
              </div>
            )}

            <button type="submit" disabled={saving} className="btn btn-primary w-full mt-1">
              <Plus size={16} aria-hidden="true" />
              <span>{saving ? bi('Menyimpan...', 'Saving...') : bi('Simpan Catatan Utang', 'Save Debt Entry')}</span>
            </button>
          </form>
        </section>
      </div>
      </div>
      )}

      {/* Pay Installment Custom Dialog */}
      <dialog
        ref={payDlgRef}
        className="modal-dialog"
        aria-labelledby="pay-debt-title"
        onClick={(e) => {
          if (e.target === payDlgRef.current) payDlgRef.current?.close()
        }}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-hairline)]">
          <h2 id="pay-debt-title" className="text-base font-bold m-0">
            {bi('Bayar Cicilan', 'Pay Installment')}
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={() => payDlgRef.current?.close()}
            aria-label={bi('Tutup', 'Close')}
          >
            <X size={18} />
          </button>
        </div>
        <form onSubmit={handlePaySubmit} noValidate className="p-6 flex flex-col gap-4">
          {payingDebt && (
            <div className="text-xs rounded-[10px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] px-3.5 py-2.5">
              <strong>{payingDebt.name}</strong> ({payingDebt.lender}) · {bi('Sisa', 'Left')}:{' '}
              <span className="font-mono-num font-semibold">
                {formatMoney(payingDebt.remaining_minor, payingDebt.currency, lang)}
              </span>
            </div>
          )}
          <div>
            <label htmlFor="pay-amt" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
              {bi('Nominal bayar', 'Payment amount')} ({payingDebt?.currency || baseCurrency})
            </label>
            <MoneyInput
              id="pay-amt"
              currency={payingDebt?.currency || baseCurrency}
              value={payAmount}
              onChange={setPayAmount}
              className="input-field font-mono-num font-semibold"
            />
          </div>
          <div>
            <label htmlFor="pay-wallet" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
              {bi('Bayar dari dompet', 'Pay from wallet')}
            </label>
            <CustomSelect
              id="pay-wallet"
              value={payAccountId}
              onChange={setPayAccountId}
              ariaLabel={bi('Pilih dompet pembayaran', 'Select wallet')}
              options={activeAccounts.map((a) => ({
                value: a.id,
                label: localizeAccountName(a.name, lang),
                meta: formatCompact(a.balance_minor, a.currency, lang),
              }))}
            />
          </div>
          {expenseCategories.length > 0 && (
            <div>
              <label htmlFor="pay-cat" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                {bi('Kategori transaksi', 'Expense category')}
              </label>
              <CustomSelect
                id="pay-cat"
                value={payCategoryId}
                onChange={setPayCategoryId}
                ariaLabel={bi('Pilih kategori pengeluaran', 'Select category')}
                options={[
                  { value: '', label: bi('Otomatis: Cicilan & Utang', 'Auto: Installments & Debt') },
                  ...expenseCategories.map((c) => ({
                    value: c.id,
                    label: localizeCategoryName(c.name, lang),
                    dotColor: c.color,
                  })),
                ]}
              />
            </div>
          )}
          <div>
            <label htmlFor="pay-date" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
              {bi('Tanggal bayar', 'Payment date')}
            </label>
            <DatePicker id="pay-date" value={payDate} onChange={setPayDate} />
          </div>
          <div>
            <label htmlFor="pay-note" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
              {bi('Catatan', 'Note')}
            </label>
            <input id="pay-note" type="text" value={payNote} onChange={(e) => setPayNote(e.target.value)} className="input-field" />
          </div>
          {payErr && (
            <div role="alert" className="text-xs font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] px-3.5 py-2.5 rounded-[10px]">
              {payErr}
            </div>
          )}
          <div className="flex gap-2.5 pt-1">
            <button type="button" className="btn btn-secondary flex-1" onClick={() => payDlgRef.current?.close()}>
              {bi('Batal', 'Cancel')}
            </button>
            <button type="submit" disabled={payBusy} className="btn btn-primary flex-1">
              {payBusy ? bi('Menyimpan...', 'Saving...') : bi('Konfirmasi Bayar', 'Confirm Payment')}
            </button>
          </div>
        </form>
      </dialog>

      <ConfirmDialog
        open={Boolean(confirmDebt)}
        title={bi('Hapus catatan utang ini?', 'Delete this debt entry?')}
        description={bi(
          `"${confirmDebt?.name || ''}" akan dihapus dari daftar utang. Transaksi cicilan yang sudah pernah dibayar tetap aman di riwayat.`,
          `"${confirmDebt?.name || ''}" will be removed from debts. Previously recorded payments stay in history.`,
        )}
        confirmLabel={bi('Hapus', 'Delete')}
        busy={deleteBusy}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setConfirmDebt(null)}
      />
      <DuplicateGuardDialog
        match={dupMatch}
        busy={saving}
        onCancel={() => setDupMatch(null)}
        onViewExisting={() => {
          setDupMatch(null)
          setTab('debts')
          document.querySelector('[data-tour="debts-cap"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }}
        onProceed={() => {
          setDupMatch(null)
          performCreate()
        }}
      />
    </div>
  )
}
