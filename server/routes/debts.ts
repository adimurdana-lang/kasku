import crypto from 'node:crypto'
import type { Context } from 'hono'
import type { InStatement } from '@libsql/client'
import type { DbClient } from '../db.js'
import { ensureNamedCategory } from '../db.js'
import type { AuthUser } from '../auth.js'
import { checkRateLimit, consumeSessionAiPrompt, requireAuth } from '../auth.js'
import { AppError } from '../error.js'
import {
  computeAccountBalances,
  convertToBaseForUser,
  currentMonthIso,
  daysInMonth,
  nowUnix,
  todayIso,
  validateAmountBound,
  validateCurrency,
  validateIsoDate,
} from '../money.js'
import { extractGeminiText, GEMINI_MODELS, resolveGeminiKey } from './ai.js'

export function addMonthsIso(isoDate: string, months: number): string {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number)
  const totalMonths = (y * 12 + (m - 1)) + Math.trunc(months)
  const ny = Math.floor(totalMonths / 12)
  const nm = (totalMonths % 12) + 1
  const maxD = daysInMonth(ny, nm)
  const nd = Math.min(Math.max(1, d || 1), maxD)
  return `${ny}-${String(nm).padStart(2, '0')}-${String(nd).padStart(2, '0')}`
}

function diffDaysIso(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.slice(0, 10).split('-').map(Number)
  const [ty, tm, td] = toIso.slice(0, 10).split('-').map(Number)
  const a = Date.UTC(fy, fm - 1, fd)
  const b = Date.UTC(ty, tm - 1, td)
  return Math.round((b - a) / 86_400_000)
}

export interface DebtCoverage {
  liquid_cash_minor: number
  due_this_month_minor: number
  total_remaining_debt_minor: number
  shortfall_this_month_minor: number
  shortfall_total_minor: number
  nearest_due_date: string | null
  nearest_due_name: string | null
  nearest_due_amount_minor: number
  days_to_nearest_due: number
  daily_needed_minor: number
  severity: 'ok' | 'warn' | 'critical'
}

export async function computeDebtCoverage(
  db: DbClient,
  user: AuthUser,
  month?: string,
): Promise<DebtCoverage> {
  const refMonth = month || currentMonthIso()
  const [my, mm] = refMonth.split('-').map(Number)
  const endOfMonth = `${refMonth}-${String(daysInMonth(my, mm)).padStart(2, '0')}`
  const today = todayIso()

  const balances = await computeAccountBalances(db, user.id)
  const acctsRes = await db.execute({
    sql: 'SELECT id, currency, initial_balance_minor FROM accounts WHERE user_id = ? AND is_archived = 0',
    args: [user.id],
  })
  let liquidCash = 0
  for (const r of acctsRes.rows) {
    const bal = balances.get(String(r.id)) ?? Number(r.initial_balance_minor ?? 0)
    const [, baseBal] = await convertToBaseForUser(db, user.id, bal, String(r.currency), user.base_currency)
    liquidCash += baseBal
  }

  const [dRes, iRes] = await Promise.all([
    db.execute({
      sql: `SELECT id, name, remaining_minor, monthly_installment_minor, currency, due_date
            FROM debts WHERE user_id = ? AND status = 'active'`,
      args: [user.id],
    }),
    db.execute({
      sql: `SELECT debt_id, due_date, amount_minor, paid_minor, status
            FROM debt_installments
            WHERE user_id = ? AND status != 'paid'
            ORDER BY due_date ASC, installment_no ASC`,
      args: [user.id],
    }),
  ])

  const instByDebt = new Map<string, Array<{ due_date: string; rem: number }>>()
  for (const r of iRes.rows) {
    const debtId = String(r.debt_id)
    const rem = Math.max(0, Number(r.amount_minor ?? 0) - Number(r.paid_minor ?? 0))
    if (rem <= 0) continue
    const list = instByDebt.get(debtId) ?? []
    list.push({ due_date: String(r.due_date), rem })
    instByDebt.set(debtId, list)
  }

  let totalRemainingDebt = 0
  let dueThisMonth = 0
  let nearestDueDate: string | null = null
  let nearestDueName: string | null = null
  let nearestDueAmt = 0

  for (const r of dRes.rows) {
    const id = String(r.id)
    const name = String(r.name)
    const currency = String(r.currency)
    const remaining = Number(r.remaining_minor ?? 0)
    const monthly = Number(r.monthly_installment_minor ?? 0)
    const dueDate = r.due_date !== null && r.due_date !== undefined ? String(r.due_date) : null
    if (remaining <= 0) continue

    const [, baseRem] = await convertToBaseForUser(db, user.id, remaining, currency, user.base_currency)
    totalRemainingDebt += baseRem

    const debtInsts = instByDebt.get(id)
    if (debtInsts && debtInsts.length > 0) {
      for (const item of debtInsts) {
        const [, baseItem] = await convertToBaseForUser(db, user.id, item.rem, currency, user.base_currency)
        if (item.due_date <= endOfMonth) {
          dueThisMonth += baseItem
        }
        if (nearestDueDate === null || item.due_date < nearestDueDate) {
          nearestDueDate = item.due_date
          nearestDueName = name
          nearestDueAmt = baseItem
        }
      }
    } else {
      const legacyDueAmt = Math.min(remaining, monthly > 0 ? monthly : remaining)
      const [, baseLegacy] = await convertToBaseForUser(db, user.id, legacyDueAmt, currency, user.base_currency)
      if (!dueDate || dueDate <= endOfMonth) {
        dueThisMonth += baseLegacy
      }
      if (dueDate && (nearestDueDate === null || dueDate < nearestDueDate)) {
        nearestDueDate = dueDate
        nearestDueName = name
        nearestDueAmt = baseLegacy
      }
    }
  }

  const usableCash = Math.max(0, liquidCash)
  const shortfallThisMonth = Math.max(0, dueThisMonth - usableCash)
  const shortfallTotal = Math.max(0, totalRemainingDebt - usableCash)
  const daysToNearest = nearestDueDate ? Math.max(1, diffDaysIso(today, nearestDueDate)) : 1
  const dailyNeeded = shortfallThisMonth > 0 ? Math.ceil(shortfallThisMonth / daysToNearest) : 0
  const severity: 'ok' | 'warn' | 'critical' =
    shortfallThisMonth > 0 ? 'critical' : shortfallTotal > 0 ? 'warn' : 'ok'

  return {
    liquid_cash_minor: liquidCash,
    due_this_month_minor: dueThisMonth,
    total_remaining_debt_minor: totalRemainingDebt,
    shortfall_this_month_minor: shortfallThisMonth,
    shortfall_total_minor: shortfallTotal,
    nearest_due_date: nearestDueDate,
    nearest_due_name: nearestDueName,
    nearest_due_amount_minor: nearestDueAmt,
    days_to_nearest_due: nearestDueDate ? Math.max(0, diffDaysIso(today, nearestDueDate)) : 0,
    daily_needed_minor: dailyNeeded,
    severity,
  }
}

async function computeIncomeBasis(db: DbClient, user: AuthUser): Promise<number> {
  if (user.monthly_income_minor > 0) return user.monthly_income_minor
  const avgRes = await db.execute({
    sql: `SELECT COALESCE(SUM(base_amount_minor), 0) / 3.0 AS avg_inc
          FROM transactions
          WHERE user_id = ? AND type = 'income'
            AND occurred_at >= date('now', '-90 days')`,
    args: [user.id],
  })
  const avg = Number(avgRes.rows[0]?.avg_inc ?? 0)
  if (avg >= 1) return Math.round(avg)
  const budRes = await db.execute({
    sql: `SELECT COALESCE(SUM(limit_minor), 0) AS total FROM monthly_budgets
          WHERE user_id = ? AND month = ? AND category_id IS NULL`,
    args: [user.id, currentMonthIso()],
  })
  return Number(budRes.rows[0]?.total ?? 0)
}

export async function listDebts(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const [res, instRes] = await Promise.all([
    db.execute({
      sql: `SELECT id, name, lender, kind, principal_minor, remaining_minor,
                   monthly_installment_minor, interest_rate_pct, currency, due_date,
                   note, status, created_at
            FROM debts
            WHERE user_id = ?
            ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END,
                     remaining_minor DESC,
                     created_at DESC`,
      args: [user.id],
    }),
    db.execute({
      sql: `SELECT id, debt_id, installment_no, due_date, amount_minor, paid_minor, status, paid_at
            FROM debt_installments
            WHERE user_id = ?
            ORDER BY installment_no ASC`,
      args: [user.id],
    }),
  ])

  const instMap = new Map<
    string,
    Array<{
      id: string
      installment_no: number
      due_date: string
      amount_minor: number
      paid_minor: number
      remaining_minor: number
      status: string
      paid_at: string | null
    }>
  >()
  for (const ir of instRes.rows) {
    const did = String(ir.debt_id)
    const amt = Number(ir.amount_minor ?? 0)
    const paid = Number(ir.paid_minor ?? 0)
    const arr = instMap.get(did) ?? []
    arr.push({
      id: String(ir.id),
      installment_no: Number(ir.installment_no ?? 1),
      due_date: String(ir.due_date),
      amount_minor: amt,
      paid_minor: paid,
      remaining_minor: Math.max(0, amt - paid),
      status: String(ir.status),
      paid_at: ir.paid_at !== null && ir.paid_at !== undefined ? String(ir.paid_at) : null,
    })
    instMap.set(did, arr)
  }

  const debts = []
  let totalRemaining = 0
  let totalMonthly = 0
  let paylaterMonthly = 0

  for (const r of res.rows) {
    const id = String(r.id)
    const remaining = Number(r.remaining_minor ?? 0)
    const monthly = Number(r.monthly_installment_minor ?? 0)
    const currency = String(r.currency)
    const kind = String(r.kind)
    const status = String(r.status)
    const insts = instMap.get(id) ?? []
    const paidCount = insts.filter((x) => x.status === 'paid').length
    const nextInst = insts.find((x) => x.status !== 'paid') ?? null
    const effectiveMo = nextInst ? nextInst.remaining_minor : monthly
    const [, baseRem] = await convertToBaseForUser(db, user.id, remaining, currency, user.base_currency)
    const [, baseMo] = await convertToBaseForUser(db, user.id, effectiveMo, currency, user.base_currency)
    if (status === 'active') {
      totalRemaining += baseRem
      totalMonthly += baseMo
      if (kind === 'paylater') paylaterMonthly += baseMo
    }
    debts.push({
      id,
      name: String(r.name),
      lender: String(r.lender),
      kind,
      principal_minor: Number(r.principal_minor ?? 0),
      remaining_minor: remaining,
      monthly_installment_minor: effectiveMo,
      interest_rate_pct: Number(r.interest_rate_pct ?? 0),
      currency,
      base_remaining_minor: baseRem,
      base_monthly_installment_minor: baseMo,
      due_date: nextInst
        ? nextInst.due_date
        : r.due_date !== null && r.due_date !== undefined
        ? String(r.due_date)
        : null,
      note: String(r.note ?? ''),
      status,
      created_at: Number(r.created_at ?? 0),
      installments: insts,
      total_installments_count: insts.length,
      paid_installments_count: paidCount,
      next_installment: nextInst,
    })
  }

  const incomeBasis = await computeIncomeBasis(db, user)
  const coverage = await computeDebtCoverage(db, user)
  const paylaterRatioPct =
    incomeBasis > 0
      ? Math.round((paylaterMonthly / incomeBasis) * 1000) / 10
      : paylaterMonthly > 0
      ? 100
      : 0
  const totalDebtRatioPct =
    incomeBasis > 0
      ? Math.round((totalMonthly / incomeBasis) * 1000) / 10
      : totalMonthly > 0
      ? 100
      : 0
  const status = paylaterRatioPct > 20 ? 'danger' : paylaterRatioPct > 10 ? 'warn' : 'safe'

  return c.json({
    debts,
    summary: {
      total_remaining_base_minor: totalRemaining,
      total_monthly_installment_base_minor: totalMonthly,
      paylater_monthly_base_minor: paylaterMonthly,
      monthly_income_basis_minor: incomeBasis,
      paylater_ratio_pct: paylaterRatioPct,
      total_debt_ratio_pct: totalDebtRatioPct,
      status,
      coverage,
    },
  })
}

export async function createDebt(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const req = await c.req.json().catch(() => ({}))
  const name = String(req?.name ?? '').trim()
  const lender = String(req?.lender ?? '').trim()
  if (!name || [...name].length > 100) {
    throw AppError.badRequest('Nama utang wajib diisi (maks 100 karakter).')
  }
  if (!lender || [...lender].length > 100) {
    throw AppError.badRequest('Sumber utang / PayLater wajib diisi.')
  }
  const rawKind = String(req?.kind || 'paylater').trim().toLowerCase()
  const kind = rawKind === 'personal' || rawKind === 'installment' ? rawKind : 'paylater'
  const rate = Number(req?.interest_rate_pct ?? 0)
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    throw AppError.badRequest('Bunga harus antara 0% sampai 100%.')
  }
  const currency = validateCurrency(String(req?.currency || user.base_currency))
  const rawDueDate =
    req?.due_date && String(req.due_date).trim() ? validateIsoDate(String(req.due_date)) : null
  const note = [...String(req?.note ?? '').trim()].slice(0, 300).join('')
  const id = crypto.randomUUID()
  const now = nowUnix()

  if (Array.isArray(req?.installments) && req.installments.length > 0) {
    if (req.installments.length > 60) {
      throw AppError.badRequest('Maksimal 60 bulan jadwal cicilan.')
    }
    const baseDue = rawDueDate || todayIso()
    const normalizedInsts: Array<{ no: number; dueDate: string; amountMinor: number }> = []
    let sumAmt = 0
    for (let i = 0; i < req.installments.length; i++) {
      const item = req.installments[i]
      const amt = validateAmountBound(Math.trunc(Number(item?.amount_minor ?? 0)))
      if (amt <= 0) {
        throw AppError.badRequest(`Nominal cicilan bulan ke-${i + 1} harus lebih dari 0.`)
      }
      const dStr =
        item?.due_date && String(item.due_date).trim()
          ? validateIsoDate(String(item.due_date))
          : addMonthsIso(baseDue, i)
      normalizedInsts.push({ no: i + 1, dueDate: dStr, amountMinor: amt })
      sumAmt += amt
    }
    const first = normalizedInsts[0]
    const stmts: InStatement[] = [
      {
        sql: `INSERT INTO debts (
                id, user_id, name, lender, kind, principal_minor, remaining_minor,
                monthly_installment_minor, interest_rate_pct, currency, due_date, note, status, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
        args: [id, user.id, name, lender, kind, sumAmt, sumAmt, first.amountMinor, rate, currency, first.dueDate, note, now],
      },
      ...normalizedInsts.map((inst) => ({
        sql: `INSERT INTO debt_installments (
                id, debt_id, user_id, installment_no, due_date, amount_minor, paid_minor, status, paid_at, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, 0, 'pending', NULL, ?)`,
        args: [crypto.randomUUID(), id, user.id, inst.no, inst.dueDate, inst.amountMinor, now],
      })),
    ]
    await db.batch(stmts, 'write')
    return c.json({ id, principal_minor: sumAmt, installments_count: normalizedInsts.length }, 201)
  }

  const principal = validateAmountBound(Math.trunc(Number(req?.principal_minor ?? 0)))
  if (principal <= 0) throw AppError.badRequest('Total pokok utang harus lebih dari 0.')
  let monthly = principal
  if (req?.monthly_installment_minor !== undefined && req?.monthly_installment_minor !== null) {
    const v = Math.trunc(Number(req.monthly_installment_minor))
    if (v < 0) throw AppError.badRequest('Cicilan bulanan tidak boleh negatif.')
    monthly = validateAmountBound(v)
  }

  await db.execute({
    sql: `INSERT INTO debts (
            id, user_id, name, lender, kind, principal_minor, remaining_minor,
            monthly_installment_minor, interest_rate_pct, currency, due_date, note, status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
    args: [id, user.id, name, lender, kind, principal, principal, monthly, rate, currency, rawDueDate, note, now],
  })
  return c.json({ id }, 201)
}

export async function updateDebt(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const id = c.req.param('id') ?? ''
  const req = await c.req.json().catch(() => ({}))

  const ex = await db.execute({
    sql: `SELECT name, lender, remaining_minor, monthly_installment_minor, interest_rate_pct, due_date, note, status
          FROM debts WHERE id = ? AND user_id = ?`,
    args: [id, user.id],
  })
  const row = ex.rows[0]
  if (!row) throw AppError.notFound('Catatan utang tidak ditemukan.')

  const curName = String(row.name)
  const curLender = String(row.lender)
  const curRem = Number(row.remaining_minor ?? 0)
  const curMo = Number(row.monthly_installment_minor ?? 0)
  const curRate = Number(row.interest_rate_pct ?? 0)
  const curDue = row.due_date !== null && row.due_date !== undefined ? String(row.due_date) : null
  const curNote = String(row.note ?? '')
  const curStatus = String(row.status)

  const rawName = req?.name !== undefined ? String(req.name).trim() : ''
  const name = rawName && [...rawName].length <= 100 ? rawName : curName
  const rawLender = req?.lender !== undefined ? String(req.lender).trim() : ''
  const lender = rawLender && [...rawLender].length <= 100 ? rawLender : curLender
  let rem = curRem
  if (req?.remaining_minor !== undefined && req?.remaining_minor !== null) {
    const v = Math.trunc(Number(req.remaining_minor))
    if (v < 0) throw AppError.badRequest('Sisa utang tidak boleh negatif.')
    rem = validateAmountBound(v)
  }
  let mo = curMo
  if (req?.monthly_installment_minor !== undefined && req?.monthly_installment_minor !== null) {
    const v = Math.trunc(Number(req.monthly_installment_minor))
    if (v < 0) throw AppError.badRequest('Cicilan bulanan tidak boleh negatif.')
    mo = validateAmountBound(v)
  }
  const rawRate = Number(req?.interest_rate_pct)
  const rate = Number.isFinite(rawRate) && rawRate >= 0 && rawRate <= 100 ? rawRate : curRate
  let due = curDue
  if (req?.due_date !== undefined) {
    const d = String(req.due_date ?? '').trim()
    due = d === '' ? null : validateIsoDate(d)
  }
  const note = req?.note !== undefined ? [...String(req.note).trim()].slice(0, 300).join('') : curNote
  const status =
    req?.status === 'paid' || req?.status === 'active'
      ? String(req.status)
      : rem === 0
      ? 'paid'
      : curStatus

  await db.execute({
    sql: `UPDATE debts
          SET name = ?, lender = ?, remaining_minor = ?, monthly_installment_minor = ?,
              interest_rate_pct = ?, due_date = ?, note = ?, status = ?
          WHERE id = ? AND user_id = ?`,
    args: [name, lender, rem, mo, rate, due, note, status, id, user.id],
  })
  return c.json({ ok: true })
}

export async function removeDebt(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const id = c.req.param('id') ?? ''
  const del = await db.execute({ sql: 'DELETE FROM debts WHERE id = ? AND user_id = ?', args: [id, user.id] })
  if (del.rowsAffected === 0) throw AppError.notFound('Catatan utang tidak ditemukan.')
  return c.json({ deleted: true })
}

export async function payDebt(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const id = c.req.param('id') ?? ''
  const req = await c.req.json().catch(() => ({}))
  const payAmt = validateAmountBound(Math.trunc(Number(req?.amount_minor ?? 0)))
  if (payAmt <= 0) throw AppError.badRequest('Nominal pembayaran harus lebih dari 0.')
  const occurredAt =
    req?.occurred_at && String(req.occurred_at).trim()
      ? validateIsoDate(String(req.occurred_at))
      : todayIso()

  const ex = await db.execute({
    sql: 'SELECT name, lender, remaining_minor, monthly_installment_minor, currency, due_date, status FROM debts WHERE id = ? AND user_id = ?',
    args: [id, user.id],
  })
  const row = ex.rows[0]
  if (!row) throw AppError.notFound('Catatan utang tidak ditemukan.')
  const remaining = Number(row.remaining_minor ?? 0)
  if (String(row.status) === 'paid' && remaining === 0) {
    throw AppError.conflict('Utang ini sudah lunas.')
  }

  const accountId = String(req?.account_id ?? '')
  const acctRes = await db.execute({
    sql: 'SELECT currency FROM accounts WHERE id = ? AND user_id = ? AND is_archived = 0',
    args: [accountId, user.id],
  })
  if (acctRes.rows.length === 0) throw AppError.badRequest('Dompet pembayaran tidak ditemukan.')

  let catId: string
  const requestedCatId = req?.category_id ? String(req.category_id).trim() : ''
  if (requestedCatId) {
    const cCheck = await db.execute({
      sql: "SELECT id FROM categories WHERE id = ? AND user_id = ? AND kind = 'expense'",
      args: [requestedCatId, user.id],
    })
    if (!cCheck.rows[0]?.id) throw AppError.badRequest('Kategori pengeluaran tidak valid.')
    catId = String(cCheck.rows[0].id)
  } else {
    catId = await ensureNamedCategory(db, user.id, {
      name: 'Cicilan & Utang',
      kind: 'expense',
      bucket: 'needs',
      color: '#B83232',
      icon: 'credit-card',
    })
  }

  const currency = String(row.currency)
  const curDue = row.due_date !== null && row.due_date !== undefined ? String(row.due_date) : null
  const curMo = Number(row.monthly_installment_minor ?? 0)
  const [fxRate, baseAmt] = await convertToBaseForUser(db, user.id, payAmt, currency, user.base_currency)

  // Allocate payment across unpaid installment schedule rows if present
  const instRes = await db.execute({
    sql: `SELECT id, installment_no, due_date, amount_minor, paid_minor, status
          FROM debt_installments
          WHERE debt_id = ? AND user_id = ?
          ORDER BY installment_no ASC`,
    args: [id, user.id],
  })
  const preferredInstId = req?.installment_id ? String(req.installment_id).trim() : ''
  const stmts: InStatement[] = []
  let nextDueDate: string | null = curDue
  let nextMonthlyMinor = curMo
  let newRemaining = Math.max(0, remaining - payAmt)

  if (instRes.rows.length > 0) {
    const insts = instRes.rows.map((r) => ({
      id: String(r.id),
      no: Number(r.installment_no ?? 1),
      dueDate: String(r.due_date),
      amount: Number(r.amount_minor ?? 0),
      paid: Number(r.paid_minor ?? 0),
      status: String(r.status),
    }))
    const orderedUnpaid = insts
      .filter((x) => x.status !== 'paid' && x.amount > x.paid)
      .sort((a, b) => {
        if (preferredInstId) {
          if (a.id === preferredInstId) return -1
          if (b.id === preferredInstId) return 1
        }
        return a.no - b.no
      })
    let left = payAmt
    for (const item of orderedUnpaid) {
      if (left <= 0) break
      const itemRem = item.amount - item.paid
      const apply = Math.min(left, itemRem)
      item.paid += apply
      item.status = item.paid >= item.amount ? 'paid' : 'partial'
      left -= apply
      stmts.push({
        sql: 'UPDATE debt_installments SET paid_minor = ?, status = ?, paid_at = ? WHERE id = ? AND user_id = ?',
        args: [item.paid, item.status, occurredAt, item.id, user.id],
      })
    }
    const stillUnpaid = insts.filter((x) => x.status !== 'paid' && x.amount > x.paid)
    newRemaining = stillUnpaid.reduce((acc, x) => acc + (x.amount - x.paid), 0)
    if (stillUnpaid.length > 0) {
      nextDueDate = stillUnpaid[0].dueDate
      nextMonthlyMinor = stillUnpaid[0].amount - stillUnpaid[0].paid
    } else {
      nextMonthlyMinor = 0
    }
  } else if (newRemaining > 0 && curDue) {
    nextDueDate = addMonthsIso(curDue, 1)
  }

  const newStatus = newRemaining === 0 ? 'paid' : 'active'
  const noteTxt =
    req?.note && String(req.note).trim()
      ? String(req.note).trim()
      : `Bayar cicilan ${String(row.name)} (${String(row.lender)})`
  const txId = crypto.randomUUID()
  const batchStmts: InStatement[] = [
    {
      sql: "UPDATE debts SET remaining_minor = ?, monthly_installment_minor = ?, due_date = ?, status = ? WHERE id = ? AND user_id = ? AND remaining_minor = ? AND status != 'paid'",
      args: [newRemaining, nextMonthlyMinor, nextDueDate, newStatus, id, user.id, remaining],
    },
    {
      sql: `INSERT INTO transactions (id, user_id, type, account_id, category_id, amount_minor, currency, fx_rate_to_base, base_amount_minor, occurred_at, note, source, created_at)
            SELECT ?, ?, 'expense', ?, ?, ?, ?, ?, ?, ?, ?, 'debt_payment', ?
            WHERE changes() = 1`,
      args: [txId, user.id, accountId, catId, payAmt, currency, fxRate, baseAmt, occurredAt, noteTxt, nowUnix()],
    },
    ...stmts.map((st) => {
      const s = st as { sql: string; args: any[] }
      return {
        sql: `${s.sql} AND EXISTS (SELECT 1 FROM transactions WHERE id = ? AND user_id = ?)`,
        args: [...s.args, txId, user.id],
      }
    }),
  ]
  const results = await db.batch(batchStmts, 'write')
  if ((results[0]?.rowsAffected ?? 0) !== 1) {
    throw AppError.conflict('Status utang berubah bersamaan, silakan muat ulang.')
  }
  return c.json({ ok: true, transaction_id: txId, remaining_minor: newRemaining, due_date: nextDueDate, status: newStatus })
}

export async function analyzeDebts(
  c: Context,
  db: DbClient,
  env: Record<string, string | undefined>,
) {
  const user = await requireAuth(c, db)
  await checkRateLimit(db, `debt_ai:${user.id}`, 300, 15)
  const aiQuota = await consumeSessionAiPrompt(c, db, user)
  const quotaMeta = {
    ai_prompts_used: aiQuota.used,
    ai_prompts_limit: aiQuota.limit,
    ...(aiQuota.is_demo ? { demo_ai_used: aiQuota.used, demo_ai_limit: aiQuota.limit } : {}),
  }
  const req = await c.req.json().catch(() => ({}))
  const en = String(req?.lang ?? '').trim().toLowerCase() === 'en'

  const dRes = await db.execute({
    sql: `SELECT name, lender, kind, remaining_minor, monthly_installment_minor, interest_rate_pct, currency, due_date
          FROM debts WHERE user_id = ? AND status = 'active'
          ORDER BY interest_rate_pct DESC, remaining_minor ASC`,
    args: [user.id],
  })

  const debtsCtx = []
  let totalRem = 0
  let totalMo = 0
  let paylaterMo = 0
  for (const r of dRes.rows) {
    const rem = Number(r.remaining_minor ?? 0)
    const mo = Number(r.monthly_installment_minor ?? 0)
    const cur = String(r.currency)
    const kind = String(r.kind)
    const [, br] = await convertToBaseForUser(db, user.id, rem, cur, user.base_currency)
    const [, bm] = await convertToBaseForUser(db, user.id, mo, cur, user.base_currency)
    totalRem += br
    totalMo += bm
    if (kind === 'paylater') paylaterMo += bm
    debtsCtx.push({
      name: String(r.name),
      lender: String(r.lender),
      kind,
      remaining_minor: rem,
      monthly_installment_minor: mo,
      interest_rate_pct: Number(r.interest_rate_pct ?? 0),
      currency: cur,
      due_date: r.due_date ?? null,
    })
  }

  const incomeBasis = await computeIncomeBasis(db, user)
  const bals = await computeAccountBalances(db, user.id)
  const aRes = await db.execute({
    sql: 'SELECT id, name, currency FROM accounts WHERE user_id = ? AND is_archived = 0',
    args: [user.id],
  })
  const negWallets = []
  for (const r of aRes.rows) {
    const bal = bals.get(String(r.id)) ?? 0
    if (bal < 0) negWallets.push({ name: String(r.name), currency: String(r.currency), balance_minor: bal })
  }
  const rRes = await db.execute({
    sql: 'SELECT name, amount_minor, currency FROM recurring_rules WHERE user_id = ? AND is_active = 1 AND is_essential = 0',
    args: [user.id],
  })
  const cuttableRecs = rRes.rows.map((r) => ({
    name: String(r.name),
    amount_minor: Number(r.amount_minor ?? 0),
    currency: String(r.currency),
  }))

  const ratioPct =
    incomeBasis > 0 ? Math.round((paylaterMo / incomeBasis) * 1000) / 10 : paylaterMo > 0 ? 100 : 0

  const gemini = await resolveGeminiKey(db, env, user.id)
  if (gemini) {
    const langDir = en
      ? 'Respond in crisp, practical English for Gen Z. Zero em-dashes, zero academic citations.'
      : 'Jawab dalam Bahasa Indonesia santai-cerdas untuk Gen Z, tegas dan realistis tanpa menghakimi. Dilarang pakai em-dash dan dilarang pakai sitasi jurnal.'
    const prompt = `You are KasKu's Debt & PayLater payoff coach. ${langDir}
Base currency: ${user.base_currency}. Monthly income basis: ${incomeBasis}.
Total remaining debt: ${totalRem}. Total monthly installments: ${totalMo}.
PayLater monthly installments: ${paylaterMo} (${ratioPct}% of monthly income; healthy guardrail <= 10%).
Active debts: ${JSON.stringify(debtsCtx)}
Negative wallets: ${JSON.stringify(negWallets)}
Cuttable recurring bills: ${JSON.stringify(cuttableRecs)}

Return STRICT JSON only (no markdown):
{
  "summary": "2 crisp sentences evaluating current debt/PayLater load",
  "ratio_verdict": "safe" | "warn" | "danger",
  "strategy_name": "Avalanche" | "Snowball" | "Reset & Stop",
  "steps": ["step 1", "step 2", "step 3"],
  "estimated_months": integer,
  "cuttable_tip": "1 concrete tip using cuttable recurring bills or stopping new PayLater"
}`
    for (const model of GEMINI_MODELS) {
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': gemini.key,
            },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: {
                temperature: 0.55,
                maxOutputTokens: 1000,
                response_mime_type: 'application/json',
              },
            }),
            signal: AbortSignal.timeout(18_000),
          },
        )
        if (!resp.ok) continue
        const val = await resp.json()
        const txt = extractGeminiText(val)
        if (!txt) continue
        const parsed = JSON.parse(txt)
        if (typeof parsed?.summary === 'string') {
          return c.json({ engine: 'gemini', model, analysis: parsed, ...quotaMeta })
        }
      } catch {
        continue
      }
    }
  }

  const verdict = ratioPct > 20 ? 'danger' : ratioPct > 10 ? 'warn' : 'safe'
  const estMonths = totalMo > 0 ? Math.max(1, Math.ceil(totalRem / totalMo)) : totalRem > 0 ? 6 : 0
  const fallback = en
    ? {
        summary:
          totalRem === 0
            ? 'You currently have zero active debts or PayLater balances. Keep PayLater under 10% of monthly income if you ever use it.'
            : 'Your active PayLater load is compared against the 10% monthly safety cap. Focus on stopping new installments before speeding up payoffs.',
        ratio_verdict: verdict,
        strategy_name: 'Avalanche',
        steps: [
          'Freeze new PayLater checkouts until active ratio drops under 10%.',
          'Pay minimums on all bills, then direct extra cash to the highest-interest item first.',
          'Check negative wallet balances and reconcile if they came from missing income records.',
        ],
        estimated_months: estMonths,
        cuttable_tip:
          'Pause optional subscriptions temporarily and redirect that monthly cash straight into your smallest or highest-interest balance.',
      }
    : {
        summary:
          totalRem === 0
            ? 'Sekarang belum ada catatan utang atau PayLater aktif. Kalau nanti terpaksa pakai, jaga cicilan PayLater maksimal 10% dari pemasukan bulanan.'
            : 'Rasio cicilan PayLater kamu sudah diukur terhadap batas aman 10% pemasukan. Fokus utama: stop nambah cicilan baru lalu kejar pelunasan paling mahal.',
        ratio_verdict: verdict,
        strategy_name: 'Avalanche',
        steps: [
          'Stop transaksi PayLater baru sampai rasio cicilan turun di bawah 10% pemasukan.',
          'Bayar tagihan jatuh tempo terdekat dulu, lalu alihkan uang sisa ke utang dengan bunga tertinggi.',
          'Cek dompet yang minus di Dompet & Kurs: pastikan apakah salah catat saldo awal atau memang utang.',
        ],
        estimated_months: estMonths,
        cuttable_tip:
          'Jeda sementara langganan yang berlabel Bisa Di-cut, lalu pakai uang hematnya buat mempercepat pelunasan.',
      }

  return c.json({ engine: 'local', analysis: fallback, ...quotaMeta })
}
