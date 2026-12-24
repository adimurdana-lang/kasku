import type { Context } from 'hono'
import type { DbClient } from '../db.js'
import { requireAuth } from '../auth.js'
import {
  computeAccountBalances,
  convertMinorWithRate,
  convertToBaseForUser,
  currentMonthIso,
  daysInMonth,
  prevMonthStr,
  statusFor,
  validateIsoMonth,
} from '../money.js'
import { monthlyEquivalent } from './recurring.js'
import { computeDebtCoverage } from './debts.js'

function pctDelta(curr: number, prev: number): number {
  if (prev === 0) return curr > 0 ? 100.0 : curr < 0 ? -100.0 : 0.0
  return ((curr - prev) / Math.abs(prev)) * 100.0
}

async function monthTotals(db: DbClient, userId: string, month: string): Promise<[number, number]> {
  const start = `${month}-01`
  const end = `${month}-31`
  const [incRes, expRes] = await Promise.all([
    db.execute({
      sql: "SELECT COALESCE(SUM(base_amount_minor), 0) AS t FROM transactions WHERE user_id = ? AND type = 'income' AND occurred_at BETWEEN ? AND ?",
      args: [userId, start, end],
    }),
    db.execute({
      sql: "SELECT COALESCE(SUM(base_amount_minor), 0) AS t FROM transactions WHERE user_id = ? AND type = 'expense' AND occurred_at BETWEEN ? AND ?",
      args: [userId, start, end],
    }),
  ])
  return [Number(incRes.rows[0]?.t ?? 0), Number(expRes.rows[0]?.t ?? 0)]
}

export async function getSummary(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const now = new Date()
  const nowMonth = currentMonthIso()
  const nowDay = now.getDate()
  const rawMonth = c.req.query('month')?.trim()
  const month = rawMonth ? validateIsoMonth(rawMonth) : nowMonth
  const rawCmp = c.req.query('compare_month')?.trim()
  const compareMonth = rawCmp ? validateIsoMonth(rawCmp) : prevMonthStr(month)

  const [py, pm] = month.split('-').map(Number)
  const totalDays = daysInMonth(py, pm)
  const isCurrentMonth = month === nowMonth
  const elapsedDays = isCurrentMonth ? Math.max(1, nowDay) : month < nowMonth ? totalDays : 1
  const remainingDays = Math.max(1, totalDays - elapsedDays + 1)
  const monthElapsedPct = (elapsedDays / totalDays) * 100

  const start = `${month}-01`
  const end = `${month}-31`

  const balances = await computeAccountBalances(db, user.id)
  const acctsRes = await db.execute({
    sql: 'SELECT id, currency, initial_balance_minor FROM accounts WHERE user_id = ? AND is_archived = 0',
    args: [user.id],
  })
  let totalAssetsMinor = 0
  for (const r of acctsRes.rows) {
    const bal = balances.get(String(r.id)) ?? Number(r.initial_balance_minor ?? 0)
    const [, baseBal] = await convertToBaseForUser(db, user.id, bal, String(r.currency), user.base_currency)
    totalAssetsMinor += baseBal
  }

  const rcvRes = await db.execute({
    sql: "SELECT amount_minor, paid_minor, currency FROM receivables WHERE user_id = ? AND status IN ('open','partial')",
    args: [user.id],
  })
  let totalReceivablesMinor = 0
  for (const r of rcvRes.rows) {
    const rem = Math.max(0, Number(r.amount_minor ?? 0) - Number(r.paid_minor ?? 0))
    if (rem <= 0) continue
    const [, baseRem] = await convertToBaseForUser(db, user.id, rem, String(r.currency), user.base_currency)
    totalReceivablesMinor += baseRem
  }

  const debtCoverage = await computeDebtCoverage(db, user, month)
  const totalDebtMinor = debtCoverage.total_remaining_debt_minor
  const netWorth = totalAssetsMinor + totalReceivablesMinor - totalDebtMinor

  const [[incomeMinor, expenseMinor], [prevIncomeMinor, prevExpenseMinor]] = await Promise.all([
    monthTotals(db, user.id, month),
    monthTotals(db, user.id, compareMonth),
  ])
  const netSavings = incomeMinor - expenseMinor
  const prevNet = prevIncomeMinor - prevExpenseMinor

  const bucketDefs: [string, string][] = [
    ['needs', 'Kebutuhan & Rutin'],
    ['education', 'Pendidikan & Growth'],
    ['hedon', 'Hedon'],
    ['savings', 'Tabungan'],
  ]
  const [bRes, sRes] = await Promise.all([
    db.execute({
      sql: 'SELECT bucket, limit_minor FROM monthly_budgets WHERE user_id = ? AND month = ? AND category_id IS NULL',
      args: [user.id, month],
    }),
    db.execute({
      sql: `SELECT c.bucket, COALESCE(SUM(t.base_amount_minor), 0) AS total
            FROM transactions t
            JOIN categories c ON c.id = t.category_id
            WHERE t.user_id = ? AND t.type = 'expense' AND t.occurred_at BETWEEN ? AND ? AND c.bucket IS NOT NULL
            GROUP BY c.bucket`,
      args: [user.id, start, end],
    }),
  ])
  const limitMap = new Map<string, number>()
  for (const r of bRes.rows) limitMap.set(String(r.bucket), Number(r.limit_minor ?? 0))
  const spentMap = new Map<string, number>()
  for (const r of sRes.rows) spentMap.set(String(r.bucket), Number(r.total ?? 0))

  const buckets = []
  const burnRateAlerts = []
  let totalBudgetMinor = 0
  let savingsLimitMinor = 0

  for (const [key, label] of bucketDefs) {
    const limitMinor = limitMap.get(key) ?? 0
    const spentMinor = spentMap.get(key) ?? 0
    totalBudgetMinor += limitMinor
    if (key === 'savings') savingsLimitMinor = limitMinor
    const [pct, status] = statusFor(limitMinor, spentMinor)
    if (key !== 'savings' && limitMinor > 0 && isCurrentMonth && pct > monthElapsedPct + 15) {
      burnRateAlerts.push({
        bucket: key,
        label,
        percent_spent: Math.round(pct * 10) / 10,
        month_elapsed_pct: Math.round(monthElapsedPct * 10) / 10,
        message: `Pos ${label} sudah terpakai ${Math.round(pct)}%, padahal bulan baru jalan ${Math.round(monthElapsedPct)}%.`,
      })
    }
    buckets.push({
      bucket: key,
      label,
      limit_minor: limitMinor,
      spent_minor: spentMinor,
      remaining_minor: limitMinor - spentMinor,
      percent: Math.round(pct * 10) / 10,
      status,
    })
  }

  const recRes = await db.execute({
    sql: 'SELECT id, name, amount_minor, currency, frequency, next_due_date, is_essential FROM recurring_rules WHERE user_id = ? AND is_active = 1',
    args: [user.id],
  })
  let recurringTotalMonthly = 0
  let unpaidRecurringThisMonth = 0
  const cuttableItems = []
  for (const r of recRes.rows) {
    const [, baseAmt] = await convertToBaseForUser(
      db,
      user.id,
      Number(r.amount_minor ?? 0),
      String(r.currency),
      user.base_currency,
    )
    const monthlyEq = monthlyEquivalent(baseAmt, String(r.frequency))
    recurringTotalMonthly += monthlyEq
    const nextDue = String(r.next_due_date)
    if (nextDue.startsWith(month)) unpaidRecurringThisMonth += baseAmt
    if (Number(r.is_essential ?? 0) === 0) {
      cuttableItems.push({
        id: String(r.id),
        name: String(r.name),
        monthly_minor: monthlyEq,
        next_due_date: nextDue,
      })
    }
  }

  const plannedBase =
    totalBudgetMinor > 0 ? totalBudgetMinor : incomeMinor > 0 ? incomeMinor : Math.max(0, totalAssetsMinor)
  const safeRemaining =
    plannedBase - savingsLimitMinor - unpaidRecurringThisMonth - debtCoverage.due_this_month_minor - expenseMinor
  const safeDaily = Math.trunc(safeRemaining / remainingDays)
  const recurringBurdenPct = plannedBase > 0 ? (recurringTotalMonthly / plannedBase) * 100 : 0

  const dailyRes = await db.execute({
    sql: `SELECT occurred_at, type, SUM(base_amount_minor) AS total
          FROM transactions
          WHERE user_id = ? AND type IN ('income','expense') AND occurred_at BETWEEN ? AND ?
          GROUP BY occurred_at, type`,
    args: [user.id, start, end],
  })
  const dayInc = new Map<number, number>()
  const dayExp = new Map<number, number>()
  for (const r of dailyRes.rows) {
    const day = Number(String(r.occurred_at).slice(8, 10))
    const tot = Number(r.total ?? 0)
    if (!Number.isInteger(day)) continue
    if (String(r.type) === 'income') dayInc.set(day, (dayInc.get(day) ?? 0) + tot)
    else dayExp.set(day, (dayExp.get(day) ?? 0) + tot)
  }
  const dailySeries = Array.from({ length: totalDays }, (_, i) => {
    const day = i + 1
    return {
      day,
      date: `${month}-${String(day).padStart(2, '0')}`,
      income_minor: dayInc.get(day) ?? 0,
      expense_minor: dayExp.get(day) ?? 0,
    }
  })

  const topRes = await db.execute({
    sql: `SELECT c.id, c.name, c.bucket, c.color, COALESCE(SUM(t.base_amount_minor), 0) AS total, COUNT(t.id) AS cnt
          FROM transactions t
          JOIN categories c ON c.id = t.category_id
          WHERE t.user_id = ? AND t.type = 'expense' AND t.occurred_at BETWEEN ? AND ?
          GROUP BY c.id
          ORDER BY total DESC
          LIMIT 6`,
    args: [user.id, start, end],
  })
  const topCategories = topRes.rows.map((r) => ({
    category_id: String(r.id),
    name: String(r.name),
    bucket: r.bucket !== null && r.bucket !== undefined ? String(r.bucket) : null,
    color: String(r.color),
    total_minor: Number(r.total ?? 0),
    count: Number(r.cnt ?? 0),
  }))

  const smallCap =
    user.base_currency === 'IDR'
      ? 50_000
      : Math.max(500, convertMinorWithRate(50_000, 'IDR', user.base_currency, 1 / 16200))
  const leakRes = await db.execute({
    sql: `SELECT c.name, COUNT(t.id) AS cnt, COALESCE(SUM(t.base_amount_minor), 0) AS total
          FROM transactions t
          JOIN categories c ON c.id = t.category_id
          WHERE t.user_id = ? AND t.type = 'expense'
            AND t.occurred_at BETWEEN ? AND ?
            AND t.base_amount_minor <= ?
          GROUP BY c.id
          HAVING COUNT(t.id) >= 5
          ORDER BY SUM(t.base_amount_minor) DESC`,
    args: [user.id, start, end, smallCap],
  })
  const smallFrequentLeaks = leakRes.rows.map((r) => ({
    category_name: String(r.name),
    count: Number(r.cnt ?? 0),
    total_minor: Number(r.total ?? 0),
  }))

  const regretRes = await db.execute({
    sql: `SELECT COUNT(*) AS cnt, COALESCE(SUM(base_amount_minor), 0) AS total
          FROM transactions
          WHERE user_id = ? AND type = 'expense' AND worth_it = 'regret'
            AND occurred_at BETWEEN ? AND ?`,
    args: [user.id, start, end],
  })
  const coolingWaitRes = await db.execute({
    sql: "SELECT COUNT(*) AS cnt FROM cooling_items WHERE user_id = ? AND status = 'waiting'",
    args: [user.id],
  })
  const coolingSkipRes = await db.execute({
    sql: "SELECT amount_minor, currency FROM cooling_items WHERE user_id = ? AND status = 'skipped'",
    args: [user.id],
  })
  let coolingSaved = 0
  for (const r of coolingSkipRes.rows) {
    const [, b] = await convertToBaseForUser(db, user.id, Number(r.amount_minor ?? 0), String(r.currency), user.base_currency)
    coolingSaved += b
  }

  return c.json({
    month,
    compare_month: compareMonth,
    base_currency: user.base_currency,
    total_assets_minor: totalAssetsMinor,
    total_debt_minor: totalDebtMinor,
    total_receivables_minor: totalReceivablesMinor,
    net_worth_minor: netWorth,
    income_minor: incomeMinor,
    income_delta_pct: Math.round(pctDelta(incomeMinor, prevIncomeMinor) * 10) / 10,
    expense_minor: expenseMinor,
    expense_delta_pct: Math.round(pctDelta(expenseMinor, prevExpenseMinor) * 10) / 10,
    net_savings_minor: netSavings,
    net_delta_pct: Math.round(pctDelta(netSavings, prevNet) * 10) / 10,
    safe_to_spend: {
      remaining_minor: safeRemaining,
      daily_minor: safeDaily,
      remaining_days: remainingDays,
      planned_base_minor: plannedBase,
      unpaid_recurring_minor: unpaidRecurringThisMonth,
      unpaid_debt_minor: debtCoverage.due_this_month_minor,
      savings_reserved_minor: savingsLimitMinor,
    },
    debt_coverage: debtCoverage,
    buckets,
    daily_series: dailySeries,
    top_categories: topCategories,
    radar: {
      recurring_burden: {
        total_monthly_minor: recurringTotalMonthly,
        percent_of_plan: Math.round(recurringBurdenPct * 10) / 10,
        cuttable_items: cuttableItems,
      },
      burn_rate_alerts: burnRateAlerts,
      small_frequent_leaks: smallFrequentLeaks,
      regret_summary: {
        count: Number(regretRes.rows[0]?.cnt ?? 0),
        total_minor: Number(regretRes.rows[0]?.total ?? 0),
      },
      cooling: {
        waiting_count: Number(coolingWaitRes.rows[0]?.cnt ?? 0),
        saved_minor: coolingSaved,
      },
    },
  })
}

export async function getInsights(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const rawMonth = c.req.query('month')?.trim()
  const month = rawMonth ? validateIsoMonth(rawMonth) : currentMonthIso()
  const monthYear = Number(month.slice(0, 4))
  const rawYear = Number(c.req.query('year'))
  const year = Number.isInteger(rawYear) && rawYear >= 2000 && rawYear <= 2100 ? rawYear : monthYear

  const isZeroDec = ['IDR', 'JPY', 'KRW'].includes(user.base_currency)
  const microThreshold = isZeroDec ? 30_000 : 500
  const mealUnit = isZeroDec ? 20_000 : 1_000

  // 1. Annual aggregation
  const yStart = `${String(year).padStart(4, '0')}-01-01`
  const yEnd = `${String(year).padStart(4, '0')}-12-31`
  const mInc = new Array<number>(12).fill(0)
  const mExp = new Array<number>(12).fill(0)
  let annualInc = 0
  let annualExp = 0
  const catAnnual = new Map<string, { name: string; color: string; bucket: string | null; total: number; count: number }>()
  let worthCount = 0
  let worthMinor = 0
  let neutralCount = 0
  let neutralMinor = 0
  let regretCount = 0
  let regretMinor = 0

  const annualRes = await db.execute({
    sql: `SELECT t.type, t.base_amount_minor, t.occurred_at, t.category_id,
                 COALESCE(c.name, 'Tanpa Kategori') AS cat_name,
                 COALESCE(c.color, '#64748B') AS color, c.bucket, t.worth_it
          FROM transactions t
          LEFT JOIN categories c ON c.id = t.category_id
          WHERE t.user_id = ? AND t.occurred_at BETWEEN ? AND ?
            AND t.type IN ('income','expense')`,
    args: [user.id, yStart, yEnd],
  })
  for (const r of annualRes.rows) {
    const ttype = String(r.type)
    const amt = Number(r.base_amount_minor ?? 0)
    const mIdx = Math.max(1, Math.min(12, Number(String(r.occurred_at).slice(5, 7)) || 1)) - 1
    if (ttype === 'income') {
      mInc[mIdx] += amt
      annualInc += amt
    } else {
      mExp[mIdx] += amt
      annualExp += amt
      const cid = r.category_id !== null && r.category_id !== undefined ? String(r.category_id) : 'uncat'
      const cur = catAnnual.get(cid) ?? {
        name: String(r.cat_name),
        color: String(r.color),
        bucket: r.bucket !== null && r.bucket !== undefined ? String(r.bucket) : null,
        total: 0,
        count: 0,
      }
      cur.total += amt
      cur.count++
      catAnnual.set(cid, cur)
      const w = r.worth_it !== null && r.worth_it !== undefined ? String(r.worth_it) : ''
      if (w === 'worth') {
        worthCount++
        worthMinor += amt
      } else if (w === 'neutral') {
        neutralCount++
        neutralMinor += amt
      } else if (w === 'regret') {
        regretCount++
        regretMinor += amt
      }
    }
  }

  const months = Array.from({ length: 12 }, (_, i) => ({
    month: `${String(year).padStart(4, '0')}-${String(i + 1).padStart(2, '0')}`,
    month_num: i + 1,
    income_minor: mInc[i],
    expense_minor: mExp[i],
    net_minor: mInc[i] - mExp[i],
  }))
  const quarters = Array.from({ length: 4 }, (_, qi) => {
    const s = qi * 3
    const inc = mInc[s] + mInc[s + 1] + mInc[s + 2]
    const exp = mExp[s] + mExp[s + 1] + mExp[s + 2]
    const net = inc - exp
    const rate = inc > 0 ? Math.round((net / inc) * 1000) / 10 : 0
    return {
      quarter: `Q${qi + 1}`,
      quarter_num: qi + 1,
      income_minor: inc,
      expense_minor: exp,
      net_minor: net,
      savings_rate_pct: rate,
    }
  })
  const annualNet = annualInc - annualExp
  const annualRate = annualInc > 0 ? Math.round((annualNet / annualInc) * 1000) / 10 : 0
  const topAnnual = [...catAnnual.entries()]
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 8)
    .map(([category_id, v]) => ({
      category_id,
      name: v.name,
      color: v.color,
      bucket: v.bucket,
      total_minor: v.total,
      count: v.count,
    }))

  // 2. Personal inflation vs previous 3 months
  const p1 = prevMonthStr(month)
  const p2 = prevMonthStr(p1)
  const p3 = prevMonthStr(p2)
  const prevMonths = [p1, p2, p3]
  const infRes = await db.execute({
    sql: `SELECT substr(t.occurred_at, 1, 7) AS ym, t.base_amount_minor, t.category_id,
                 COALESCE(c.name, 'Tanpa Kategori') AS cat_name,
                 COALESCE(c.color, '#64748B') AS color, c.bucket
          FROM transactions t
          LEFT JOIN categories c ON c.id = t.category_id
          WHERE t.user_id = ? AND t.type = 'expense'
            AND substr(t.occurred_at, 1, 7) IN (?, ?, ?, ?)`,
    args: [user.id, month, p1, p2, p3],
  })

  const curCat = new Map<string, { name: string; color: string; bucket: string | null; total: number; count: number }>()
  const prevCat = new Map<string, { name: string; color: string; bucket: string | null; total: number; count: number }>()
  const needsByMonth = new Map<string, number>()
  const activePrevMonthsSet = new Set<string>()
  let curNeedsMinor = 0

  for (const r of infRes.rows) {
    const ym = String(r.ym)
    const amt = Number(r.base_amount_minor ?? 0)
    const cid = r.category_id !== null && r.category_id !== undefined ? String(r.category_id) : 'uncat'
    const bucket = r.bucket !== null && r.bucket !== undefined ? String(r.bucket) : null
    if (ym === month) {
      const e = curCat.get(cid) ?? { name: String(r.cat_name), color: String(r.color), bucket, total: 0, count: 0 }
      e.total += amt
      e.count++
      curCat.set(cid, e)
      if (bucket === 'needs') curNeedsMinor += amt
    } else if (prevMonths.includes(ym)) {
      activePrevMonthsSet.add(ym)
      const e = prevCat.get(cid) ?? { name: String(r.cat_name), color: String(r.color), bucket, total: 0, count: 0 }
      e.total += amt
      e.count++
      prevCat.set(cid, e)
      if (bucket === 'needs') needsByMonth.set(ym, (needsByMonth.get(ym) ?? 0) + amt)
    }
  }

  const prevNeedsVals = [...needsByMonth.values()].filter((v) => v > 0)
  const avgNeeds3m =
    prevNeedsVals.length > 0
      ? Math.round(prevNeedsVals.reduce((a, b) => a + b, 0) / prevNeedsVals.length)
      : curNeedsMinor
  const activePrevCount = activePrevMonthsSet.size
  const baselineDiv = Math.max(1, activePrevCount)

  let sumCurCmp = 0
  let sumBaseCmp = 0
  const infRows = []
  for (const [cid, cur] of curCat.entries()) {
    const prev = prevCat.get(cid) ?? { total: 0, count: 0 }
    const baseAvg = Math.round(prev.total / baselineDiv)
    if (baseAvg > 0) {
      sumCurCmp += cur.total
      sumBaseCmp += baseAvg
    }
    const changePct = baseAvg > 0 ? Math.round(((cur.total - baseAvg) / baseAvg) * 1000) / 10 : 0
    infRows.push({
      category_id: cid,
      name: cur.name,
      color: cur.color,
      bucket: cur.bucket,
      current_minor: cur.total,
      baseline_3m_minor: baseAvg,
      change_pct: changePct,
      tx_avg_current_minor: cur.count > 0 ? Math.trunc(cur.total / cur.count) : 0,
      tx_avg_baseline_minor: prev.count > 0 ? Math.trunc(prev.total / prev.count) : 0,
    })
  }
  infRows.sort((a, b) => b.change_pct - a.change_pct)
  const overallInflationPct =
    sumBaseCmp > 0 ? Math.round(((sumCurCmp - sumBaseCmp) / sumBaseCmp) * 1000) / 10 : 0

  // 3. Micro-leaks & fees
  const feeKeywords = [
    'ongkir', 'admin', 'biaya', 'layanan', 'parkir', 'tip',
    'gofood', 'grabfood', 'shopeefood', 'delivery', 'fee', 'qris',
  ]
  const microRes = await db.execute({
    sql: `SELECT t.base_amount_minor, t.note, COALESCE(c.name, 'Tanpa Kategori') AS cat_name, COALESCE(c.color, '#64748B') AS color
          FROM transactions t
          LEFT JOIN categories c ON c.id = t.category_id
          WHERE t.user_id = ? AND t.type = 'expense' AND substr(t.occurred_at, 1, 7) = ?`,
    args: [user.id, month],
  })
  let microCount = 0
  let microTotal = 0
  let feeCount = 0
  let feeTotal = 0
  const microMap = new Map<string, { color: string; count: number; total: number }>()
  for (const r of microRes.rows) {
    const amt = Number(r.base_amount_minor ?? 0)
    const noteLow = String(r.note ?? '').toLowerCase()
    const catName = String(r.cat_name)
    const color = String(r.color)
    if (amt > 0 && amt <= microThreshold) {
      microCount++
      microTotal += amt
      const e = microMap.get(catName) ?? { color, count: 0, total: 0 }
      e.count++
      e.total += amt
      microMap.set(catName, e)
    }
    if (feeKeywords.some((kw) => noteLow.includes(kw))) {
      feeCount++
      feeTotal += amt
    }
  }
  const topMicroCats = [...microMap.entries()]
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 4)
    .map(([category_name, v]) => ({
      category_name,
      color: v.color,
      count: v.count,
      total_minor: v.total,
    }))

  // 4. Subscriptions
  const subRes = await db.execute({
    sql: `SELECT id, name, amount_minor, COALESCE(previous_amount_minor, 0) AS prev, currency, frequency, next_due_date, trial_ends_at
          FROM recurring_rules
          WHERE user_id = ? AND is_active = 1
          ORDER BY next_due_date ASC`,
    args: [user.id],
  })
  let monthlyRecTotal = 0
  const priceHikes = []
  const trials = []
  for (const r of subRes.rows) {
    const amt = Number(r.amount_minor ?? 0)
    const prev = Number(r.prev ?? 0)
    const cur = String(r.currency)
    const freq = String(r.frequency)
    const [, baseAmt] = await convertToBaseForUser(db, user.id, amt, cur, user.base_currency)
    monthlyRecTotal += monthlyEquivalent(baseAmt, freq)
    if (prev > 0 && amt > prev) {
      priceHikes.push({
        id: String(r.id),
        name: String(r.name),
        currency: cur,
        previous_amount_minor: prev,
        current_amount_minor: amt,
        change_pct: Math.round(((amt - prev) / prev) * 1000) / 10,
        frequency: freq,
      })
    }
    if (r.trial_ends_at !== null && r.trial_ends_at !== undefined && String(r.trial_ends_at).trim()) {
      trials.push({
        id: String(r.id),
        name: String(r.name),
        currency: cur,
        amount_minor: amt,
        trial_ends_at: String(r.trial_ends_at),
        next_due_date: String(r.next_due_date),
      })
    }
  }

  return c.json({
    year,
    month,
    base_currency: user.base_currency,
    annual: {
      income_minor: annualInc,
      expense_minor: annualExp,
      net_savings_minor: annualNet,
      savings_rate_pct: annualRate,
      months,
      quarters,
      top_categories: topAnnual,
      worth_summary: {
        worth_count: worthCount,
        worth_minor: worthMinor,
        neutral_count: neutralCount,
        neutral_minor: neutralMinor,
        regret_count: regretCount,
        regret_minor: regretMinor,
      },
    },
    inflation: {
      overall_pct: overallInflationPct,
      baseline_months_count: activePrevCount,
      avg_needs_3m_minor: avgNeeds3m,
      categories: infRows.slice(0, 8),
    },
    micro_leaks: {
      threshold_minor: microThreshold,
      count: microCount,
      total_minor: microTotal,
      fee_count: feeCount,
      fee_total_minor: feeTotal,
      meal_equivalent_days: Math.round(microTotal / mealUnit),
      top_categories: topMicroCats,
    },
    subscriptions: {
      monthly_recurring_minor: monthlyRecTotal,
      quarterly_recurring_minor: monthlyRecTotal * 3,
      annual_recurring_minor: monthlyRecTotal * 12,
      price_hikes: priceHikes,
      trials,
    },
  })
}
