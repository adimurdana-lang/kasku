import { useMemo, useState } from 'react'
import {
  Scale,
  Clock,
  ShieldCheck,
  AlertTriangle,
  Wallet,
  CreditCard,
  Hourglass,
} from 'lucide-react'
import type { DebtSummary, PageRoute } from '../types'
import { api } from '../lib/api'
import { formatCompact, formatMoney, toMinor } from '../lib/format'
import { usePreferences } from '../lib/preferences'
import { useToast } from '../lib/toast'
import { CustomSelect } from './ui/CustomSelect'
import { MoneyInput } from './ui/MoneyInput'
import { AnimatedMoney, AnimatedNumber } from './ui/AnimatedMoney'

interface Props {
  baseCurrency: string
  debtSummary: DebtSummary | null
  safeDailyMinor: number
  remainingDays: number
  liquidCashMinor: number
  monthlyIncomeMinor: number
  onRefresh: () => void
  onNavigate?: (r: PageRoute) => void
}

export function PrePayLaterSimulator({
  baseCurrency,
  debtSummary,
  safeDailyMinor,
  remainingDays,
  liquidCashMinor,
  monthlyIncomeMinor,
  onRefresh,
  onNavigate,
}: Props) {
  const { lang, bi } = usePreferences()
  const toast = useToast()

  const [itemName, setItemName] = useState('')
  const [priceStr, setPriceStr] = useState(baseCurrency === 'IDR' ? '450000' : '120')
  const [tenor, setTenor] = useState('3')
  const [ratePct, setRatePct] = useState('2.95')
  const [adminFeeStr, setAdminFeeStr] = useState(baseCurrency === 'IDR' ? '2500' : '1')
  const [adminPreset, setAdminPreset] = useState(baseCurrency === 'IDR' ? '2500' : '1')
  const [estUses, setEstUses] = useState('100')
  const [parking, setParking] = useState(false)

  const calc = useMemo(() => {
    const price = toMinor(priceStr, baseCurrency)
    const months = Math.max(1, Number(tenor) || 1)
    const rate = Math.max(0, Number(ratePct) || 0)
    const adminFee = toMinor(adminFeeStr, baseCurrency)

    const interestTotal = Math.round(price * (rate / 100) * months)
    const extraCost = interestTotal + adminFee
    const totalPayLater = price + extraCost
    const monthlyInstallment = Math.round(totalPayLater / months)

    const incomeBasis = Math.max(
      monthlyIncomeMinor,
      debtSummary?.monthly_income_basis_minor || 0,
    )
    const currentPayLaterMo = debtSummary?.paylater_monthly_base_minor || 0
    const newPayLaterMo = currentPayLaterMo + monthlyInstallment
    const newRatioPct = incomeBasis > 0 ? (newPayLaterMo / incomeBasis) * 100 : newPayLaterMo > 0 ? 100 : 0

    const daysLeft = Math.max(1, remainingDays || 30)
    const dailyImpact = Math.round(monthlyInstallment / daysLeft)
    const nextSafeDaily = safeDailyMinor - dailyImpact

    const cashShortfall = Math.max(0, price - Math.max(0, liquidCashMinor))
    const monthlySaveCapacity = incomeBasis > 0 ? Math.max(1, Math.round(incomeBasis * 0.2)) : Math.max(1, Math.round(price / months))
    const monthsToSaveCash = cashShortfall > 0 ? Math.ceil(cashShortfall / monthlySaveCapacity) : 0

    // Life Energy (hours of work equivalent using ~160 hrs/month baseline)
    const hourlyWage = incomeBasis > 0 ? incomeBasis / 160 : 0
    const hoursCash = hourlyWage > 0 ? price / hourlyWage : 0
    const hoursPayLater = hourlyWage > 0 ? totalPayLater / hourlyWage : 0
    const extraHours = Math.max(0, hoursPayLater - hoursCash)

    let verdict: 'ok' | 'warn' | 'stop' = 'ok'
    let verdictTitle = bi('Masih Aman, Tapi Cek Ulang', 'Safe Range, Still Worth a Pause')
    let verdictDesc = bi(
      'Rasio cicilanmu masih di bawah 10%, tapi tetap ada biaya ekstra dibanding bayar tunai.',
      'Your installment ratio stays under 10%, though you still pay extra vs cash.',
    )

    if (newRatioPct > 20 || nextSafeDaily < 0) {
      verdict = 'stop'
      verdictTitle = bi('Mending Tahan Cicilan Dulu', 'Hold Off on PayLater')
      verdictDesc = bi(
        `Cicilan baru bikin rasio PayLater jadi ${newRatioPct.toFixed(1)}% atau jatah harianmu minus. Lebih aman parkir 48 jam atau nabung dulu.`,
        `This installment pushes PayLater to ${newRatioPct.toFixed(1)}% or drags daily safe spend negative. Park it for 48 hours first.`,
      )
    } else if (newRatioPct > 10 || (price > 0 && extraCost / price > 0.1)) {
      verdict = 'warn'
      verdictTitle = bi('Waspada: Lewat Batas Nyaman', 'Caution: Past Comfort Cap')
      verdictDesc = bi(
        `Rasio naik ke ${newRatioPct.toFixed(1)}% (batas aman 10%) dengan selisih biaya ${formatCompact(extraCost, baseCurrency, lang)}.`,
        `Ratio climbs to ${newRatioPct.toFixed(1)}% (10% cap) with ${formatCompact(extraCost, baseCurrency, lang)} extra cost.`,
      )
    }

    return {
      price,
      months,
      extraCost,
      interestTotal,
      adminFee,
      totalPayLater,
      monthlyInstallment,
      newRatioPct,
      dailyImpact,
      nextSafeDaily,
      cashShortfall,
      monthsToSaveCash,
      hoursCash,
      hoursPayLater,
      extraHours,
      verdict,
      verdictTitle,
      verdictDesc,
    }
  }, [priceStr, tenor, ratePct, adminFeeStr, baseCurrency, monthlyIncomeMinor, debtSummary, safeDailyMinor, remainingDays, liquidCashMinor, lang, bi])

  const handlePark48h = async () => {
    if (calc.price <= 0) {
      toast.error(bi('Isi harga barang dulu sebelum parkir 48 jam.', 'Enter an item price first.'))
      return
    }
    setParking(true)
    try {
      await api('/api/cooling', {
        method: 'POST',
        body: JSON.stringify({
          name: itemName.trim() || bi('Rencana cicilan PayLater', 'Planned PayLater item'),
          amount_minor: calc.price,
          currency: baseCurrency,
          reason: bi(
            `Simulasi ${calc.months} bln: total ${formatCompact(calc.totalPayLater, baseCurrency, lang)} (bunga/biaya +${formatCompact(calc.extraCost, baseCurrency, lang)})`,
            `${calc.months}mo sim: total ${formatCompact(calc.totalPayLater, baseCurrency, lang)} (fees +${formatCompact(calc.extraCost, baseCurrency, lang)})`,
          ),
        }),
      })
      toast.success(bi('Diparkir ke Tunggu 48 Jam! Biar keputusan tetap dingin.', 'Parked in 48h Pause! Keep the decision cool.'))
      onRefresh()
      onNavigate?.('cooling')
    } catch (e2: any) {
      toast.error(e2?.message || bi('Gagal memarkir barang.', 'Failed to park item.'))
    } finally {
      setParking(false)
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Input Panel */}
      <section className="lg:col-span-5 surface-card p-5 sm:p-6 flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <Scale size={18} className="text-[var(--accent-primary)]" aria-hidden="true" />
          <div>
            <h2 className="text-[15.5px] font-bold text-[var(--ink-primary)] m-0">
              {bi('Simulasi PayLater & Cicilan', 'PayLater & Installment Simulator')}
            </h2>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5 m-0">
              {bi('Bandingkan total bayar PayLater atau cicilan QRIS vs bayar tunai / nabung dulu.', 'Compare PayLater or QRIS installment totals vs paying cash or saving up.')}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3.5">
          <div>
            <label htmlFor="sim-pl-name" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
              {bi('Nama barang / keperluan', 'Item name')}
            </label>
            <input
              id="sim-pl-name"
              type="text"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder={bi('Mis. Router MikroTik / Headset', 'e.g. Router / Headphones')}
              className="input-field"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="sim-pl-price" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                {bi('Harga tunai', 'Cash price')} ({baseCurrency})
              </label>
              <MoneyInput
                id="sim-pl-price"
                currency={baseCurrency}
                value={priceStr}
                onChange={setPriceStr}
              />
            </div>
            <div>
              <label htmlFor="sim-pl-tenor" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                {bi('Tenor cicilan', 'Installment term')}
              </label>
              <CustomSelect
                id="sim-pl-tenor"
                value={tenor}
                onChange={setTenor}
                ariaLabel={bi('Pilih tenor cicilan', 'Choose installment term')}
                options={[
                  { value: '1', label: bi('1 bulan (Bayar nanti)', '1 month') },
                  { value: '3', label: bi('3 bulan', '3 months') },
                  { value: '6', label: bi('6 bulan', '6 months') },
                  { value: '12', label: bi('12 bulan', '12 months') },
                ]}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="sim-pl-rate" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                {bi('Bunga % / bln', 'Interest % / mo')}
              </label>
              <input
                id="sim-pl-rate"
                type="number"
                step="0.05"
                min={0}
                max={100}
                value={ratePct}
                onChange={(e) => setRatePct(e.target.value)}
                className="input-field font-mono-num"
              />
            </div>
            <div>
              <label htmlFor="sim-pl-admin-preset" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                {bi('Biaya admin / penanganan', 'Admin fee')}
              </label>
              <CustomSelect
                id="sim-pl-admin-preset"
                value={adminPreset}
                onChange={(val) => {
                  setAdminPreset(val)
                  if (val !== 'custom') setAdminFeeStr(val)
                }}
                ariaLabel={bi('Pilih rata-rata biaya admin', 'Choose average admin fee')}
                options={
                  baseCurrency === 'IDR'
                    ? [
                        { value: '0', label: bi('Tanpa biaya admin', 'No admin fee'), meta: 'Rp 0' },
                        { value: '1000', label: bi('QRIS / admin ringan', 'Light QRIS / fee'), meta: 'Rp 1.000' },
                        { value: '2500', label: bi('Rata-rata umum / BI-FAST', 'Average / BI-FAST'), meta: 'Rp 2.500' },
                        { value: '6500', label: bi('Transfer antarbank', 'Interbank transfer'), meta: 'Rp 6.500' },
                        { value: '15000', label: bi('Biaya layanan aplikasi', 'App service fee'), meta: 'Rp 15.000' },
                        { value: 'custom', label: bi('Nominal lain (isi manual)...', 'Custom amount...') },
                      ]
                    : [
                        { value: '0', label: bi('Tanpa biaya admin', 'No admin fee'), meta: '0' },
                        { value: '1', label: bi('Rata-rata ringan', 'Light fee'), meta: '1' },
                        { value: '2.50', label: bi('Biaya layanan standar', 'Standard fee'), meta: '2.50' },
                        { value: 'custom', label: bi('Nominal lain (isi manual)...', 'Custom amount...') },
                      ]
                }
              />
            </div>
          </div>
          <div className="kasku-expand" data-open={adminPreset === 'custom'} aria-hidden={adminPreset !== 'custom'}>
            <div className="kasku-expand-inner">
              <div className="pt-0.5">
                <label htmlFor="sim-pl-admin-custom" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                  {bi('Nominal biaya admin manual', 'Custom admin fee amount')} ({baseCurrency})
                </label>
                <MoneyInput
                  id="sim-pl-admin-custom"
                  currency={baseCurrency}
                  value={adminFeeStr}
                  onChange={setAdminFeeStr}
                />
              </div>
            </div>
          </div>
          <div>
            <label htmlFor="sim-pl-uses" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
              {bi('Estimasi dipakai berapa kali? (Cost-per-Use)', 'Estimated uses (Cost-per-Use)')}
            </label>
            <input
              id="sim-pl-uses"
              type="number"
              min={1}
              value={estUses}
              onChange={(e) => setEstUses(e.target.value)}
              placeholder="100"
              className="input-field font-mono-num"
            />
          </div>
        </div>

        <button
          type="button"
          disabled={parking || calc.price <= 0}
          onClick={handlePark48h}
          className="btn btn-secondary w-full mt-1"
        >
          <Clock size={15} aria-hidden="true" />
          <span>{parking ? bi('Memarkir...', 'Parking...') : bi('Parkir 48 Jam Dulu', 'Park for 48h First')}</span>
        </button>
      </section>

      {/* Side-by-side comparison */}
      <div className="lg:col-span-7 flex flex-col gap-4">
        {/* Verdict Banner */}
        <section
          className={`rounded-[16px] border p-5 flex items-start gap-3 ${
            calc.verdict === 'stop'
              ? 'bg-[var(--neg-bg)] border-[var(--neg-border)] text-[var(--neg-text)]'
              : calc.verdict === 'warn'
              ? 'bg-[var(--warn-bg)] border-[var(--warn-border)] text-[var(--warn-text)]'
              : 'bg-[var(--pos-bg)] border-[var(--pos-border)] text-[var(--pos-text)]'
          }`}
        >
          {calc.verdict === 'ok' ? (
            <ShieldCheck size={20} className="shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <AlertTriangle size={20} className="shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <div>
            <h3 className="text-[15px] font-bold m-0">{calc.verdictTitle}</h3>
            <p className="text-xs opacity-90 mt-1 m-0 leading-relaxed">{calc.verdictDesc}</p>
          </div>
        </section>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Option A: PayLater */}
          <section className="card-obsidian rounded-[18px] p-5 flex flex-col gap-3">
            <div className="flex items-center gap-2 text-white">
              <CreditCard size={17} aria-hidden="true" />
              <h3 className="text-[14.5px] font-bold m-0">
                {bi(`Kalau Pakai PayLater (${calc.months} bln)`, `With PayLater (${calc.months} mo)`)}
              </h3>
            </div>
            <div>
              <div className="text-[11px] text-white/60">{bi('Total dibayar', 'Total paid')}</div>
              <div className="text-[24px] font-semibold font-mono-num text-white money-val">
                <AnimatedMoney value={calc.totalPayLater} format={(n) => formatMoney(n, baseCurrency, lang)} />
              </div>
              <div className="text-xs font-mono-num text-[#FDA4AF] mt-0.5">
                +<AnimatedMoney value={calc.extraCost} format={(n) => formatCompact(n, baseCurrency, lang)} /> {bi('bunga & admin', 'interest & fees')}
              </div>
            </div>
            <div className="pt-3 border-t border-white/10 space-y-2 text-xs text-[#CBD5E1] font-mono-num">
              <div className="flex justify-between gap-2">
                <span>{bi('Cicilan / bln', 'Monthly pay')}</span>
                <strong className="text-white">
                  <AnimatedMoney value={calc.monthlyInstallment} format={(n) => formatCompact(n, baseCurrency, lang)} />
                </strong>
              </div>
              <div className="flex justify-between gap-2">
                <span>{bi('Rasio PayLater baru', 'New ratio')}</span>
                <strong className={calc.newRatioPct > 10 ? 'text-[#FDA4AF]' : 'text-[#86EFAC]'}>
                  <AnimatedNumber value={calc.newRatioPct} decimals={1} suffix="%" />
                </strong>
              </div>
              <div className="flex justify-between gap-2">
                <span>{bi('Jatah / hari jadi', 'Daily limit drops to')}</span>
                <strong className={calc.nextSafeDaily < 0 ? 'text-[#FDA4AF]' : 'text-white'}>
                  <AnimatedMoney value={calc.nextSafeDaily} format={(n) => formatCompact(n, baseCurrency, lang)} />
                </strong>
              </div>
              {Number(estUses) > 0 && (
                <div className="flex justify-between gap-2">
                  <span>{bi('Biaya / pakai', 'Cost / use')}</span>
                  <strong className="text-[#FDA4AF]">
                    <AnimatedMoney value={Math.round(calc.totalPayLater / Math.max(1, Number(estUses)))} format={(n) => formatCompact(n, baseCurrency, lang)} />
                  </strong>
                </div>
              )}
              {calc.hoursPayLater > 0 && (
                <div className="flex justify-between gap-2 pt-1.5 border-t border-white/10">
                  <span className="inline-flex items-center gap-1">
                    <Hourglass size={12} aria-hidden="true" /> {bi('Energi Hidup', 'Life Energy')}
                  </span>
                  <strong className="text-[#86EFAC]">
                    ≈ <AnimatedNumber value={calc.hoursPayLater} decimals={1} /> {bi('jam kerja', 'work hrs')}
                  </strong>
                </div>
              )}
            </div>
          </section>

          {/* Option B: Cash / Save Up */}
          <section className="surface-card p-5 flex flex-col gap-3">
            <div className="flex items-center gap-2 text-[var(--ink-primary)]">
              <Wallet size={17} className="text-[var(--pos-bar)]" aria-hidden="true" />
              <h3 className="text-[14.5px] font-bold m-0">
                {bi('Kalau Bayar Tunai / Nabung', 'If Paid Cash / Saved')}
              </h3>
            </div>
            <div>
              <div className="text-[11px] text-[var(--ink-muted)]">{bi('Total dibayar', 'Total paid')}</div>
              <div className="text-[24px] font-semibold font-mono-num text-[var(--pos-text)] money-val">
                <AnimatedMoney value={calc.price} format={(n) => formatMoney(n, baseCurrency, lang)} />
              </div>
              <div className="text-xs font-mono-num text-[var(--pos-text)] mt-0.5">
                {bi('Hemat', 'Save')} <AnimatedMoney value={calc.extraCost} format={(n) => formatCompact(n, baseCurrency, lang)} /> {bi('tanpa bunga', 'in fees')}
              </div>
            </div>
            <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2 text-xs text-[var(--ink-secondary)] font-mono-num">
              <div className="flex justify-between gap-2">
                <span>{bi('Saldo cair sekarang', 'Current cash')}</span>
                <strong className="text-[var(--ink-primary)]">{formatCompact(Math.max(0, liquidCashMinor), baseCurrency, lang)}</strong>
              </div>
              <div className="flex justify-between gap-2">
                <span>{bi('Kurang berapa?', 'Shortfall')}</span>
                <strong className={calc.cashShortfall > 0 ? 'text-[var(--warn-text)]' : 'text-[var(--pos-text)]'}>
                  {calc.cashShortfall > 0
                    ? <AnimatedMoney value={calc.cashShortfall} format={(n) => formatCompact(n, baseCurrency, lang)} />
                    : bi('Cukup sekarang', 'Enough now')}
                </strong>
              </div>
              <div className="flex justify-between gap-2">
                <span>{bi('Estimasi nabung 20%', 'Save time (20%/mo)')}</span>
                <strong className="text-[var(--ink-primary)]">
                  {calc.monthsToSaveCash > 0 ? `${calc.monthsToSaveCash} ${bi('bln', 'mo')}` : bi('Siap beli', 'Ready')}
                </strong>
              </div>
              {Number(estUses) > 0 && (
                <div className="flex justify-between gap-2">
                  <span>{bi('Biaya / pakai', 'Cost / use')}</span>
                  <strong className="text-[var(--pos-text)]">
                    <AnimatedMoney value={Math.round(calc.price / Math.max(1, Number(estUses)))} format={(n) => formatCompact(n, baseCurrency, lang)} />
                  </strong>
                </div>
              )}
              {calc.hoursCash > 0 && (
                <div className="flex justify-between gap-2 pt-1.5 border-t border-[var(--border-hairline)]">
                  <span className="inline-flex items-center gap-1">
                    <Hourglass size={12} aria-hidden="true" /> {bi('Energi Hidup', 'Life Energy')}
                  </span>
                  <strong className="text-[var(--pos-text)]">
                    ≈ <AnimatedNumber value={calc.hoursCash} decimals={1} /> {bi('jam', 'hrs')}
                    {calc.extraHours >= 0.2 ? ` (-${calc.extraHours.toFixed(1)})` : ''}
                  </strong>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Takeaway card */}
        <section className="surface-card p-4 text-xs text-[var(--ink-secondary)] leading-relaxed">
          {calc.extraCost > 0
            ? bi(
                `Beli pakai PayLater berarti kamu kerja ekstra sekitar ${calc.extraHours > 0 ? `${calc.extraHours.toFixed(1)} jam` : 'lebih lama'} buat bayar bunga & admin sebesar ${formatMoney(calc.extraCost, baseCurrency, lang)}. Kalau bukan kebutuhan mendesak, coba tahan 48 jam dulu.`,
                `Choosing PayLater adds ${formatMoney(calc.extraCost, baseCurrency, lang)} in fees and interest${calc.extraHours > 0 ? ` (about ${calc.extraHours.toFixed(1)} extra work hours)` : ''}. Unless urgent, give it a 48h pause first.`,
              )
            : bi(
                'Bunga dan biaya admin 0%. Tetap pastikan cicilan bulanan nggak memakan jatah kebutuhan rutin atau batas 10% pemasukan.',
                'Zero fees and interest modeled here. Still double-check that monthly payments stay under 10% of income.',
              )}
        </section>
      </div>
    </div>
  )
}
