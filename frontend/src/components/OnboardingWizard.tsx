import { useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Sparkles, Wallet, Repeat, ShieldCheck, Target } from 'lucide-react'
import { api } from '../lib/api'
import { formatCompact, formatMoney, toMinor } from '../lib/format'
import { usePreferences } from '../lib/preferences'
import { useToast } from '../lib/toast'
import { RangeSlider } from './ui/RangeSlider'
import { ToggleSwitch } from './ui/ToggleSwitch'
import { MoneyInput } from './ui/MoneyInput'
import type { BucketKey, User } from '../types'

interface Props {
  user: User
  isReplay?: boolean
  onDone: (updatedUser: User) => void
  onCancelReplay?: () => void
}

type StyleId = 'tight' | 'balanced' | 'saver'

const STYLE_RATIOS: Record<StyleId, Record<BucketKey, number>> = {
  tight: { needs: 65, education: 10, hedon: 10, savings: 15 },
  balanced: { needs: 55, education: 15, hedon: 15, savings: 15 },
  saver: { needs: 50, education: 15, hedon: 10, savings: 25 },
}

interface BillPreset {
  id: string
  nameId: string
  nameEn: string
  defaultIdr: number
  defaultOther: number
  day: number
  isEssential: boolean
  bucket: BucketKey
}

const BILL_PRESETS: BillPreset[] = [
  { id: 'kost', nameId: 'Kost / Sewa', nameEn: 'Rent / Dorm', defaultIdr: 500_000, defaultOther: 300, day: 1, isEssential: true, bucket: 'needs' },
  { id: 'fuel', nameId: 'Bensin & Transport', nameEn: 'Fuel & Transit', defaultIdr: 230_000, defaultOther: 60, day: 5, isEssential: true, bucket: 'needs' },
  { id: 'data', nameId: 'Kuota & WiFi', nameEn: 'Data & WiFi', defaultIdr: 50_000, defaultOther: 25, day: 10, isEssential: true, bucket: 'needs' },
  { id: 'skincare', nameId: 'Skincare & Perawatan', nameEn: 'Skincare & Care', defaultIdr: 100_000, defaultOther: 30, day: 15, isEssential: true, bucket: 'needs' },
  { id: 'subs', nameId: 'Langganan Digital', nameEn: 'Digital Subscriptions', defaultIdr: 55_000, defaultOther: 15, day: 20, isEssential: false, bucket: 'hedon' },
]

export function OnboardingWizard({ user, isReplay = false, onDone, onCancelReplay }: Props) {
  const { lang, bi } = usePreferences()
  const toast = useToast()
  const [step, setStep] = useState(1)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const [currency, setCurrency] = useState(user.base_currency || 'IDR')
  const isZeroDec = currency === 'IDR' || currency === 'JPY' || currency === 'KRW'

  const [incomeMajor, setIncomeMajor] = useState(() => {
    if (user.monthly_income_minor && user.monthly_income_minor > 0) {
      return isZeroDec ? user.monthly_income_minor : Math.round(user.monthly_income_minor / 100)
    }
    return currency === 'IDR' ? 800_000 : 1200
  })

  const [style, setStyle] = useState<StyleId>('balanced')
  const [emergencyRatio, setEmergencyRatio] = useState(user.emergency_ratio_pct || 60)
  const [goalName, setGoalName] = useState(user.savings_goal_name || '')
  const [goalTarget, setGoalTarget] = useState(() => {
    if (user.savings_goal_target_minor && user.savings_goal_target_minor > 0) {
      return String(isZeroDec ? user.savings_goal_target_minor : user.savings_goal_target_minor / 100)
    }
    return currency === 'IDR' ? '1500000' : '500'
  })

  const [selectedBills, setSelectedBills] = useState<Record<string, boolean>>({
    fuel: true,
    data: true,
  })
  const [billAmounts, setBillAmounts] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {}
    for (const b of BILL_PRESETS) {
      out[b.id] = String(currency === 'IDR' ? b.defaultIdr : b.defaultOther)
    }
    return out
  })

  const [cashInit, setCashInit] = useState('0')
  const [bankInit, setBankInit] = useState('0')
  const [createFunWallet, setCreateFunWallet] = useState(true)
  const [coolingMajor, setCoolingMajor] = useState(currency === 'IDR' ? 50_000 : 35)

  const switchCurrency = (nextCur: string) => {
    setCurrency(nextCur)
    if (nextCur === 'IDR') {
      setIncomeMajor(800_000)
      setCoolingMajor(50_000)
      setGoalTarget('1500000')
      const out: Record<string, string> = {}
      for (const b of BILL_PRESETS) out[b.id] = String(b.defaultIdr)
      setBillAmounts(out)
    } else {
      setIncomeMajor(1200)
      setCoolingMajor(35)
      setGoalTarget('500')
      const out: Record<string, string> = {}
      for (const b of BILL_PRESETS) out[b.id] = String(b.defaultOther)
      setBillAmounts(out)
    }
  }

  const incomeMinor = toMinor(String(incomeMajor), currency)
  const ratios = STYLE_RATIOS[style]
  const bucketAlloc = useMemo(() => {
    const needs = Math.round((incomeMinor * ratios.needs) / 100)
    const education = Math.round((incomeMinor * ratios.education) / 100)
    const hedon = Math.round((incomeMinor * ratios.hedon) / 100)
    const savings = Math.max(0, incomeMinor - needs - education - hedon)
    return { needs, education, hedon, savings }
  }, [incomeMinor, ratios])

  const handleSkip = async () => {
    if (isReplay && onCancelReplay) {
      onCancelReplay()
      return
    }
    setBusy(true)
    try {
      const res = await api<{ user: User }>('/api/auth/onboarding', {
        method: 'POST',
        body: JSON.stringify({ skip: true }),
      })
      onDone(res.user)
    } catch {
      setErr(bi('Gagal melewati setup.', 'Failed to skip setup.'))
    } finally {
      setBusy(false)
    }
  }

  const handleFinish = async () => {
    setErr('')
    setBusy(true)
    try {
      const wallets = [
        { name: 'Tunai', acct_type: 'cash', initial_balance_minor: Math.max(0, toMinor(cashInit, currency)) },
        { name: 'Bank Utama', acct_type: 'bank', initial_balance_minor: Math.max(0, toMinor(bankInit, currency)) },
      ]
      if (createFunWallet) {
        wallets.push({
          name: bi('E-Wallet Jajan', 'Fun E-Wallet'),
          acct_type: 'ewallet',
          initial_balance_minor: 0,
        })
      }

      const recurring = BILL_PRESETS.filter((b) => selectedBills[b.id])
        .map((b) => ({
          name: lang === 'en' ? b.nameEn : b.nameId,
          amount_minor: Math.max(0, toMinor(billAmounts[b.id] || '0', currency)),
          is_essential: b.isEssential,
          day_of_month: b.day,
          bucket: b.bucket,
        }))
        .filter((b) => b.amount_minor > 0)

      const res = await api<{ user: User }>('/api/auth/onboarding', {
        method: 'POST',
        body: JSON.stringify({
          base_currency: currency,
          monthly_income_minor: incomeMinor,
          cooling_threshold_minor: toMinor(String(coolingMajor), currency),
          emergency_ratio_pct: emergencyRatio,
          savings_goal_name: goalName.trim(),
          savings_goal_target_minor: Math.max(0, toMinor(goalTarget || '0', currency)),
          budgets: [
            { bucket: 'needs', limit_minor: bucketAlloc.needs },
            { bucket: 'education', limit_minor: bucketAlloc.education },
            { bucket: 'hedon', limit_minor: bucketAlloc.hedon },
            { bucket: 'savings', limit_minor: bucketAlloc.savings },
          ],
          wallets,
          recurring,
        }),
      })
      toast.success(bi('KasKu sudah disesuaikan dengan profilmu!', 'KasKu is now tailored to your profile!'))
      onDone(res.user)
    } catch (e: any) {
      setErr(e?.message || bi('Gagal menyimpan pengaturan awal.', 'Failed to save setup.'))
    } finally {
      setBusy(false)
    }
  }

  const presets = currency === 'IDR'
    ? [500_000, 800_000, 1_500_000, 3_000_000, 5_000_000]
    : [500, 800, 1500, 2500, 4000]

  return (
    <div
      className="min-h-dvh flex flex-col items-center justify-center px-4 py-8 text-[var(--ink-primary)]"
      style={{ background: 'var(--bg-canvas-gradient)' }}
    >
      <div className="w-full max-w-[660px] flex flex-col gap-5">
        {/* Header & Progress */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] flex items-center justify-center font-bold text-sm">
              K
            </span>
            <div>
              <div className="text-sm font-bold text-[var(--ink-primary)] leading-tight">
                {bi('Personalisasi Awal', 'Quick Setup')}
              </div>
              <div className="text-[11.5px] text-[var(--ink-muted)] font-mono-num">
                {bi(`Langkah ${step} dari 4`, `Step ${step} of 4`)}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSkip}
            disabled={busy}
            className="text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink-primary)] bg-transparent border-0 p-1 cursor-pointer transition-colors"
          >
            {isReplay ? bi('Batal', 'Cancel') : bi('Lewati dulu', 'Skip for now')}
          </button>
        </div>

        <div className="h-1.5 w-full rounded-full bg-[var(--bar-track-bg)] overflow-hidden" aria-hidden="true">
          <div
            className="bar-fill bg-[var(--accent-primary)]"
            style={{ width: `${(step / 4) * 100}%` }}
          />
        </div>

        {/* Main Card */}
        <section className="surface-card p-6 sm:p-8 flex flex-col gap-6">
          {step === 1 && (
            <div key="step-1" className="kasku-step-enter flex flex-col gap-5">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-[12px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                  <Wallet size={20} aria-hidden="true" />
                </div>
                <div>
                  <h1 className="text-[22px] font-bold text-[var(--ink-primary)] leading-tight">
                    {bi(`Halo ${user.name}, kira-kira pemasukanmu berapa per bulan?`, `Hi ${user.name}, what is your monthly budget?`)}
                  </h1>
                  <p className="text-[13px] text-[var(--ink-secondary)] mt-1 leading-relaxed">
                    {bi('Angka ini dipakai buat hitung batas 4 pos & jatah harian secara otomatis. Bisa diubah kapan saja.', 'Used to calculate your 4 buckets and daily limit automatically. Editable anytime.')}
                  </p>
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2.5">
                  {bi('Mata Uang Utama', 'Base Currency')}
                </span>
                <div className="grid grid-cols-4 gap-2">
                  {['IDR', 'USD', 'SGD', 'EUR'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => switchCurrency(c)}
                      className={`min-h-[40px] rounded-[10px] border text-xs font-bold cursor-pointer transition-colors ${
                        currency === c
                          ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] border-[var(--btn-primary-bg)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2.5">
                  {bi('Pilih cepat', 'Quick presets')}
                </span>
                <div className="flex flex-wrap gap-2">
                  {presets.map((val) => {
                    const minor = isZeroDec ? val : val * 100
                    const active = incomeMajor === val
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setIncomeMajor(val)}
                        className={`px-3.5 py-2 rounded-full border text-xs font-mono-num font-semibold cursor-pointer transition-colors ${
                          active
                            ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] border-[var(--accent-primary)]'
                            : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        {formatCompact(minor, currency, lang)}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <RangeSlider
                  id="onb-income-range"
                  label={bi('Estimasi pemasukan bulanan', 'Monthly income / budget')}
                  valueText={formatMoney(incomeMinor, currency, lang)}
                  min={currency === 'IDR' ? 300_000 : 200}
                  max={currency === 'IDR' ? 10_000_000 : 8000}
                  step={currency === 'IDR' ? 100_000 : 100}
                  value={Math.min(currency === 'IDR' ? 10_000_000 : 8000, Math.max(currency === 'IDR' ? 300_000 : 200, incomeMajor))}
                  onChange={setIncomeMajor}
                />
                <MoneyInput
                  currency={currency}
                  ariaLabel={bi('Nominal pemasukan bulanan custom', 'Custom monthly income amount')}
                  value={String(incomeMajor || '')}
                  onChange={(raw) => setIncomeMajor(Math.max(0, Number(raw) || 0))}
                  className="input-field font-mono-num font-semibold"
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div key="step-2" className="kasku-step-enter flex flex-col gap-5">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-[12px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                  <Target size={20} aria-hidden="true" />
                </div>
                <div>
                  <h1 className="text-[22px] font-bold text-[var(--ink-primary)] leading-tight">
                    {bi('Pilih gaya bagi uang & target tabungan', 'Pick your split style & goal')}
                  </h1>
                  <p className="text-[13px] text-[var(--ink-secondary)] mt-1 leading-relaxed">
                    {bi('Tabungan dipecah 2 kantong: Darurat Cair (aman dipakai saat kepepet) dan Target Kunci.', 'Savings splits into liquid emergency cash and a locked goal.')}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(
                  [
                    { id: 'tight', title: bi('Hemat Ketat', 'Lean'), sub: '65 / 10 / 10 / 15' },
                    { id: 'balanced', title: bi('Seimbang', 'Balanced'), sub: '55 / 15 / 15 / 15' },
                    { id: 'saver', title: bi('Fokus Nabung', 'Heavy Saver'), sub: '50 / 15 / 10 / 25' },
                  ] as const
                ).map((s) => {
                  const active = style === s.id
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setStyle(s.id)}
                      className={`p-4 rounded-[14px] border text-left cursor-pointer transition-colors duration-150 ${
                        active
                          ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] shadow-sm'
                          : 'bg-[var(--bg-subtle)]/65 border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="text-sm font-bold text-[var(--ink-primary)]">{s.title}</div>
                      <div className="text-xs font-mono-num text-[var(--accent-primary)] mt-1 font-semibold">{s.sub}</div>
                    </button>
                  )
                })}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  { label: bi('Wajib', 'Essentials'), val: bucketAlloc.needs },
                  { label: bi('Belajar', 'Growth'), val: bucketAlloc.education },
                  { label: bi('Hedon', 'Fun'), val: bucketAlloc.hedon },
                  { label: bi('Tabungan', 'Savings'), val: bucketAlloc.savings },
                ].map((b) => (
                  <div key={b.label} className="rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-3">
                    <div className="text-[11px] font-semibold text-[var(--ink-muted)]">{b.label}</div>
                    <div className="text-[13.5px] font-bold font-mono-num text-[var(--ink-primary)] mt-1 truncate">
                      {formatCompact(b.val, currency, lang)}
                    </div>
                  </div>
                ))}
              </div>

              <RangeSlider
                id="onb-emerg-ratio"
                label={bi('Porsi Darurat Cair di dalam Tabungan', 'Liquid Emergency share in Savings')}
                valueText={`${emergencyRatio}% ${bi('Darurat', 'Emerg')} · ${100 - emergencyRatio}% ${bi('Target', 'Goal')}`}
                min={20}
                max={80}
                step={5}
                value={emergencyRatio}
                onChange={setEmergencyRatio}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="onb-goal-name" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                    {bi('Nama Target Tabungan (opsional)', 'Goal Name (optional)')}
                  </label>
                  <input
                    id="onb-goal-name"
                    value={goalName}
                    onChange={(e) => setGoalName(e.target.value)}
                    placeholder={bi('Mis. Upgrade Laptop / Dana Darurat', 'e.g. Laptop Upgrade')}
                    className="input-field"
                  />
                </div>
                <div>
                  <label htmlFor="onb-goal-target" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                    {bi('Nominal Target', 'Target Amount')} ({currency})
                  </label>
                  <MoneyInput
                    id="onb-goal-target"
                    currency={currency}
                    value={goalTarget}
                    onChange={setGoalTarget}
                  />
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div key="step-3" className="kasku-step-enter flex flex-col gap-5">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-[12px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                  <Repeat size={20} aria-hidden="true" />
                </div>
                <div>
                  <h1 className="text-[22px] font-bold text-[var(--ink-primary)] leading-tight">
                    {bi('Tagihan rutin apa saja yang pasti keluar?', 'Which monthly bills apply to you?')}
                  </h1>
                  <p className="text-[13px] text-[var(--ink-secondary)] mt-1 leading-relaxed">
                    {bi('Aktifkan yang relevan biar KasKu otomatis menghitung jatah harianmu.', 'Toggle the bills you pay so daily safe-to-spend stays accurate.')}
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-2.5">
                {BILL_PRESETS.map((b) => {
                  const active = Boolean(selectedBills[b.id])
                  return (
                    <div
                      key={b.id}
                      className={`p-4 rounded-[14px] border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                        active
                          ? 'bg-[var(--accent-primary-soft)]/50 border-[var(--accent-primary-border)]'
                          : 'bg-[var(--bg-subtle)]/50 border-[var(--border-hairline)]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <ToggleSwitch
                          checked={active}
                          onChange={(next) => setSelectedBills((p) => ({ ...p, [b.id]: next }))}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-semibold text-[var(--ink-primary)] truncate">
                            {lang === 'en' ? b.nameEn : b.nameId}
                          </div>
                          <div className="text-[11px] text-[var(--ink-muted)]">
                            {b.isEssential ? bi('Wajib', 'Essential') : bi('Bisa Di-cut', 'Cuttable')} · {bi(`tiap tgl ${b.day}`, `day ${b.day}`)}
                          </div>
                        </div>
                      </div>
                      {active && (
                        <div className="w-full sm:w-[150px] shrink-0">
                          <MoneyInput
                            currency={currency}
                            ariaLabel={`${lang === 'en' ? b.nameEn : b.nameId} amount`}
                            value={billAmounts[b.id] || ''}
                            onChange={(raw) => setBillAmounts((p) => ({ ...p, [b.id]: raw }))}
                            className="input-field font-mono-num min-h-[38px] text-sm font-semibold"
                          />
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {step === 4 && (
            <div key="step-4" className="kasku-step-enter flex flex-col gap-5">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-[12px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                  <ShieldCheck size={20} aria-hidden="true" />
                </div>
                <div>
                  <h1 className="text-[22px] font-bold text-[var(--ink-primary)] leading-tight">
                    {bi('Dompet awal & pagar belanja 48 jam', 'Starting wallets & 48h guardrail')}
                  </h1>
                  <p className="text-[13px] text-[var(--ink-secondary)] mt-1 leading-relaxed">
                    {bi('Langkah terakhir. Saldo awal bisa diisi 0 dulu kalau mau mulai dari transaksi nanti.', 'Last step. You can leave starting balances at 0 if you prefer starting fresh.')}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="onb-cash" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                    {bi('Saldo Awal Tunai', 'Cash Balance')} ({currency})
                  </label>
                  <MoneyInput
                    id="onb-cash"
                    currency={currency}
                    value={cashInit}
                    onChange={setCashInit}
                  />
                </div>
                <div>
                  <label htmlFor="onb-bank" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                    {bi('Saldo Awal Bank Utama', 'Main Bank Balance')} ({currency})
                  </label>
                  <MoneyInput
                    id="onb-bank"
                    currency={currency}
                    value={bankInit}
                    onChange={setBankInit}
                  />
                </div>
              </div>

              <div className="p-4 rounded-[14px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
                <ToggleSwitch
                  checked={createFunWallet}
                  onChange={setCreateFunWallet}
                  label={bi('Buatkan dompet "E-Wallet Jajan" terpisah', 'Create a separate "Fun E-Wallet"')}
                  description={bi('Membantu mengontrol transaksi QRIS mingguan agar tidak menggerus rekening utama.', 'Keeps weekly tap-to-pay snacks separate from your main bank account.')}
                />
              </div>

              <div className="p-4 rounded-[14px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
                <RangeSlider
                  id="onb-cool"
                  label={bi('Ambang tunda 48 jam untuk belanja non-wajib', '48h pause threshold for wants')}
                  valueText={formatMoney(toMinor(String(coolingMajor), currency), currency, lang)}
                  min={currency === 'IDR' ? 25_000 : 10}
                  max={currency === 'IDR' ? 500_000 : 300}
                  step={currency === 'IDR' ? 25_000 : 10}
                  value={coolingMajor}
                  onChange={setCoolingMajor}
                />
              </div>

              <div className="rounded-[12px] bg-[var(--accent-primary-soft)] border border-[var(--accent-primary-border)] p-3.5 text-xs text-[var(--ink-secondary)] flex items-start gap-2.5">
                <Sparkles size={15} className="text-[var(--accent-primary)] shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  {bi(
                    'Tip: Kamu juga bisa menghubungkan API key Gemini gratis kapan saja di menu Pengaturan agar Asisten AI aktif penuh.',
                    'Tip: You can connect a free Gemini API key anytime in Settings to unlock the full AI Assistant.',
                  )}
                </span>
              </div>
            </div>
          )}

          {err && (
            <div role="alert" className="text-xs font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] px-3.5 py-2.5 rounded-[10px]">
              {err}
            </div>
          )}

          {/* Navigation Controls */}
          <div className="pt-4 border-t border-[var(--border-hairline)] flex items-center justify-between gap-3">
            {step > 1 ? (
              <button type="button" className="btn btn-secondary rounded-full" onClick={() => setStep((s) => s - 1)} disabled={busy}>
                <ArrowLeft size={15} aria-hidden="true" />
                <span>{bi('Kembali', 'Back')}</span>
              </button>
            ) : (
              <span />
            )}

            {step < 4 ? (
              <button type="button" className="btn btn-primary rounded-full px-6" onClick={() => setStep((s) => s + 1)}>
                <span>{bi('Lanjut', 'Continue')}</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            ) : (
              <button type="button" className="btn btn-primary rounded-full px-6" onClick={handleFinish} disabled={busy}>
                <Check size={16} aria-hidden="true" />
                <span>{busy ? bi('Menyimpan...', 'Saving...') : bi('Simpan & Masuk Dashboard', 'Finish & Open Dashboard')}</span>
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
