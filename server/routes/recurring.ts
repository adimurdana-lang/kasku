import crypto from 'node:crypto'
import type { Context } from 'hono'
import type { DbClient } from '../db.js'
import { requireAuth } from '../auth.js'
import { AppError } from '../error.js'
import {
  convertToBaseForUser,
  currentMonthIso,
  daysInMonth,
  nowUnix,
  todayIso,
  validateAmountBound,
  validateCurrency,
  validateIsoDate,
} from '../money.js'

export function monthlyEquivalent(baseMinor: number, frequency: string): number {
  if (frequency === 'weekly') return baseMinor * 4
  if (frequency === 'yearly') return Math.round(baseMinor / 12)
  return baseMinor
}

export function advanceDueDate(current: string, frequency: string, dayOfMonth: number): string {
  const [y, m, d] = current.split('-').map(Number)
  if (!y || !m || !d) return todayIso()
  if (frequency === 'weekly') {
    const dt = new Date(Date.UTC(y, m - 1, d + 7))
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
  }
  if (frequency === 'yearly') {
    return `${y + 1}-${String(m).padStart(2, '0')}-${String(Math.min(28, d)).padStart(2, '0')}`
  }
  const ny = m === 12 ? y + 1 : y
  const nm = m === 12 ? 1 : m + 1
  const maxD = daysInMonth(ny, nm)
  const targetDay = Math.min(Math.max(1, dayOfMonth), maxD)
  return `${ny}-${String(nm).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`
}

export async function listRecurring(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const month = currentMonthIso()
  const [res, spentRes] = await Promise.all([
    db.execute({
      sql: `SELECT r.id, r.account_id, a.name AS account_name, r.category_id, c.name AS category_name, c.bucket,
                   r.name, r.amount_minor, COALESCE(r.previous_amount_minor, 0) AS previous_amount_minor,
                   r.currency, r.frequency, r.day_of_month, r.next_due_date, r.trial_ends_at,
                   r.is_essential, r.is_active
            FROM recurring_rules r
            JOIN accounts a ON a.id = r.account_id
            JOIN categories c ON c.id = r.category_id
            WHERE r.user_id = ?
            ORDER BY r.is_active DESC, r.next_due_date ASC`,
      args: [user.id],
    }),
    db.execute({
      sql: `SELECT recurring_rule_id, COALESCE(SUM(amount_minor), 0) AS spent, COUNT(*) AS cnt
            FROM transactions
            WHERE user_id = ? AND recurring_rule_id IS NOT NULL AND substr(occurred_at, 1, 7) = ?
            GROUP BY recurring_rule_id`,
      args: [user.id, month],
    }),
  ])

  const spentMap = new Map<string, { spent: number; cnt: number }>()
  for (const sr of spentRes.rows) {
    if (sr.recurring_rule_id) {
      spentMap.set(String(sr.recurring_rule_id), {
        spent: Number(sr.spent ?? 0),
        cnt: Number(sr.cnt ?? 0),
      })
    }
  }

  const rules = []
  let totalEssential = 0
  let totalCuttable = 0

  for (const r of res.rows) {
    const amountMinor = Number(r.amount_minor ?? 0)
    const prevMinor = Number(r.previous_amount_minor ?? 0)
    const currency = String(r.currency)
    const frequency = String(r.frequency)
    const isEssential = Number(r.is_essential ?? 0) !== 0
    const isActive = Number(r.is_active ?? 0) !== 0
    const [, baseAmountMinor] = await convertToBaseForUser(db, user.id, amountMinor, currency, user.base_currency)
    const monthlyEq = monthlyEquivalent(baseAmountMinor, frequency)
    const priceChangePct =
      prevMinor > 0 ? Math.round(((amountMinor - prevMinor) / prevMinor) * 1000) / 10 : 0
    if (isActive) {
      if (isEssential) totalEssential += monthlyEq
      else totalCuttable += monthlyEq
    }
    rules.push({
      id: String(r.id),
      account_id: String(r.account_id),
      account_name: String(r.account_name),
      category_id: String(r.category_id),
      category_name: String(r.category_name),
      bucket: r.bucket !== null && r.bucket !== undefined ? String(r.bucket) : null,
      name: String(r.name),
      amount_minor: amountMinor,
      previous_amount_minor: prevMinor,
      price_change_pct: priceChangePct,
      currency,
      base_amount_minor: baseAmountMinor,
      monthly_base_equivalent_minor: monthlyEq,
      quarterly_base_equivalent_minor: monthlyEq * 3,
      frequency,
      day_of_month: Number(r.day_of_month ?? 1),
      next_due_date: String(r.next_due_date),
      trial_ends_at: r.trial_ends_at !== null && r.trial_ends_at !== undefined ? String(r.trial_ends_at) : null,
      is_essential: isEssential,
      is_active: isActive,
      spent_this_month_minor: spentMap.get(String(r.id))?.spent ?? 0,
      payments_this_month_count: spentMap.get(String(r.id))?.cnt ?? 0,
    })
  }

  return c.json({
    rules,
    total_essential_monthly_minor: totalEssential,
    total_cuttable_monthly_minor: totalCuttable,
    total_monthly_minor: totalEssential + totalCuttable,
  })
}

export async function createRecurring(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const req = await c.req.json().catch(() => ({}))
  const name = String(req?.name ?? '').trim()
  if (!name || [...name].length > 100) {
    throw AppError.badRequest('Nama pengeluaran rutin wajib diisi')
  }
  const amountMinor = validateAmountBound(Math.trunc(Number(req?.amount_minor ?? 0)))
  if (amountMinor <= 0) throw AppError.badRequest('Nominal harus lebih dari 0')
  const frequency = String(req?.frequency ?? '').trim().toLowerCase()
  if (!['weekly', 'monthly', 'yearly'].includes(frequency)) {
    throw AppError.badRequest('Frekuensi tidak valid')
  }

  const acctRes = await db.execute({
    sql: 'SELECT currency FROM accounts WHERE id = ? AND user_id = ? AND is_archived = 0',
    args: [String(req?.account_id ?? ''), user.id],
  })
  const acctCur = acctRes.rows[0]?.currency ? String(acctRes.rows[0].currency) : null
  if (!acctCur) throw AppError.badRequest('Dompet tidak ditemukan atau sudah diarsipkan')

  const catRes = await db.execute({
    sql: "SELECT id FROM categories WHERE id = ? AND user_id = ? AND kind = 'expense' AND is_archived = 0",
    args: [String(req?.category_id ?? ''), user.id],
  })
  if (catRes.rows.length === 0) {
    throw AppError.badRequest('Kategori pengeluaran tidak ditemukan atau sudah diarsipkan')
  }

  const currency = req?.currency && String(req.currency).trim() ? validateCurrency(String(req.currency)) : acctCur
  const day = Math.max(1, Math.min(31, Math.trunc(Number(req?.day_of_month ?? 1))))
  const nextDue =
    req?.next_due_date && String(req.next_due_date).trim()
      ? validateIsoDate(String(req.next_due_date))
      : todayIso()
  const trialEndsAt =
    req?.trial_ends_at && String(req.trial_ends_at).trim()
      ? validateIsoDate(String(req.trial_ends_at))
      : null
  const isEssential = req?.is_essential === undefined ? 1 : req.is_essential ? 1 : 0
  const id = crypto.randomUUID()

  await db.execute({
    sql: `INSERT INTO recurring_rules (id, user_id, account_id, category_id, name, amount_minor, previous_amount_minor, currency, frequency, day_of_month, next_due_date, trial_ends_at, is_essential, is_active, created_at)
          VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, 1, ?)`,
    args: [id, user.id, String(req.account_id), String(req.category_id), name, amountMinor, currency, frequency, day, nextDue, trialEndsAt, isEssential, nowUnix()],
  })
  return c.json({ id }, 201)
}

export async function updateRecurring(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const id = c.req.param('id') ?? ''
  const req = await c.req.json().catch(() => ({}))

  const ex = await db.execute({
    sql: `SELECT account_id, category_id, currency, frequency, day_of_month,
                 name, amount_minor, COALESCE(previous_amount_minor, 0) AS prev,
                 is_essential, is_active, next_due_date, trial_ends_at
          FROM recurring_rules WHERE id = ? AND user_id = ?`,
    args: [id, user.id],
  })
  const row = ex.rows[0]
  if (!row) throw AppError.notFound('Aturan rutin tidak ditemukan')

  let accountId = String(row.account_id)
  let categoryId = String(row.category_id)
  let currency = String(row.currency)
  let frequency = String(row.frequency)
  let dayOfMonth = Number(row.day_of_month ?? 1)
  const curName = String(row.name)
  const curAmt = Number(row.amount_minor ?? 0)
  const curPrev = Number(row.prev ?? 0)
  const curEss = Number(row.is_essential ?? 1)
  const curAct = Number(row.is_active ?? 1)
  const curDue = String(row.next_due_date)
  const curTrial = row.trial_ends_at !== null && row.trial_ends_at !== undefined ? String(row.trial_ends_at) : null

  if (req?.account_id !== undefined && String(req.account_id).trim()) {
    const nextAcct = String(req.account_id).trim()
    const aRes = await db.execute({
      sql: 'SELECT currency FROM accounts WHERE id = ? AND user_id = ? AND is_archived = 0',
      args: [nextAcct, user.id],
    })
    const aCur = aRes.rows[0]?.currency ? String(aRes.rows[0].currency) : null
    if (!aCur) throw AppError.badRequest('Dompet tidak ditemukan atau sudah diarsipkan')
    accountId = nextAcct
    currency = aCur
  }
  if (req?.category_id !== undefined && String(req.category_id).trim()) {
    const nextCat = String(req.category_id).trim()
    const cRes = await db.execute({
      sql: "SELECT id FROM categories WHERE id = ? AND user_id = ? AND kind = 'expense' AND is_archived = 0",
      args: [nextCat, user.id],
    })
    if (cRes.rows.length === 0) {
      throw AppError.badRequest('Kategori pengeluaran tidak ditemukan atau sudah diarsipkan')
    }
    categoryId = nextCat
  }
  if (req?.frequency !== undefined && String(req.frequency).trim()) {
    const nextFreq = String(req.frequency).trim().toLowerCase()
    if (!['weekly', 'monthly', 'yearly'].includes(nextFreq)) {
      throw AppError.badRequest('Frekuensi tidak valid')
    }
    frequency = nextFreq
  }

  const rawName = req?.name !== undefined ? String(req.name).trim() : ''
  const name = rawName && [...rawName].length <= 100 ? rawName : curName
  let amount = curAmt
  if (req?.amount_minor !== undefined && req.amount_minor !== null) {
    const v = validateAmountBound(Math.trunc(Number(req.amount_minor)))
    if (v <= 0) throw AppError.badRequest('Nominal harus lebih dari 0')
    amount = v
  }
  const nextPrev = amount !== curAmt ? curAmt : curPrev
  const ess = req?.is_essential !== undefined ? (req.is_essential ? 1 : 0) : curEss
  const act = req?.is_active !== undefined ? (req.is_active ? 1 : 0) : curAct
  const due = req?.next_due_date && String(req.next_due_date).trim() ? validateIsoDate(String(req.next_due_date)) : curDue
  if (req?.day_of_month !== undefined && req.day_of_month !== null) {
    dayOfMonth = Math.max(1, Math.min(31, Math.trunc(Number(req.day_of_month)) || 1))
  } else if (req?.next_due_date && String(req.next_due_date).trim()) {
    dayOfMonth = Math.max(1, Math.min(31, Number(due.slice(8, 10)) || dayOfMonth))
  }
  let trial = curTrial
  if (req?.trial_ends_at !== undefined) {
    const t = String(req.trial_ends_at ?? '').trim()
    trial = t === '' ? null : validateIsoDate(t)
  }

  await db.execute({
    sql: `UPDATE recurring_rules
          SET account_id = ?, category_id = ?, currency = ?, frequency = ?, day_of_month = ?,
              name = ?, amount_minor = ?, previous_amount_minor = ?, is_essential = ?, is_active = ?,
              next_due_date = ?, trial_ends_at = ?
          WHERE id = ? AND user_id = ?`,
    args: [accountId, categoryId, currency, frequency, dayOfMonth, name, amount, nextPrev, ess, act, due, trial, id, user.id],
  })
  return c.json({ ok: true })
}

export async function removeRecurring(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const id = c.req.param('id') ?? ''
  const del = await db.execute({
    sql: 'DELETE FROM recurring_rules WHERE id = ? AND user_id = ?',
    args: [id, user.id],
  })
  if (del.rowsAffected === 0) throw AppError.notFound('Aturan rutin tidak ditemukan')
  return c.json({ deleted: true })
}

export async function payRecurring(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const id = c.req.param('id') ?? ''
  const req = await c.req.json().catch(() => ({}))

  const ex = await db.execute({
    sql: `SELECT account_id, category_id, name, amount_minor, currency, frequency, day_of_month, next_due_date
          FROM recurring_rules WHERE id = ? AND user_id = ? AND is_active = 1`,
    args: [id, user.id],
  })
  const row = ex.rows[0]
  if (!row) throw AppError.notFound('Aturan rutin tidak ditemukan')

  let amountMinor = Number(row.amount_minor ?? 0)
  if (req?.amount_minor !== undefined && req.amount_minor !== null) {
    const v = validateAmountBound(Math.trunc(Number(req.amount_minor)))
    if (v <= 0) throw AppError.badRequest('Nominal harus lebih dari 0')
    amountMinor = v
  }
  let accountId = String(row.account_id)
  let currency = String(row.currency)
  if (req?.account_id !== undefined && String(req.account_id).trim()) {
    const nextAcct = String(req.account_id).trim()
    const aRes = await db.execute({
      sql: 'SELECT currency FROM accounts WHERE id = ? AND user_id = ? AND is_archived = 0',
      args: [nextAcct, user.id],
    })
    const aCur = aRes.rows[0]?.currency ? String(aRes.rows[0].currency) : null
    if (!aCur) throw AppError.badRequest('Dompet pembayaran tidak ditemukan atau sudah diarsipkan')
    accountId = nextAcct
    currency = aCur
  }
  const occurredAt =
    req?.occurred_at && String(req.occurred_at).trim()
      ? validateIsoDate(String(req.occurred_at))
      : todayIso()
  const rawNote = req?.note !== undefined ? String(req.note).trim() : ''
  const note = (rawNote || String(row.name)).slice(0, 500)
  const shouldAdvance = req?.advance_due === undefined ? true : Boolean(req.advance_due)

  const [fxRate, baseAmt] = await convertToBaseForUser(db, user.id, amountMinor, currency, user.base_currency)
  const curDue = String(row.next_due_date)
  const nextDue = shouldAdvance
    ? advanceDueDate(curDue, String(row.frequency), Number(row.day_of_month ?? 1))
    : curDue
  const txId = crypto.randomUUID()

  const stmts = [
    {
      sql: `INSERT INTO transactions (id, user_id, type, account_id, category_id, recurring_rule_id, amount_minor, currency, fx_rate_to_base, base_amount_minor, occurred_at, note, source, created_at)
            VALUES (?, ?, 'expense', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'recurring', ?)`,
      args: [
        txId,
        user.id,
        accountId,
        String(row.category_id),
        id,
        amountMinor,
        currency,
        fxRate,
        baseAmt,
        occurredAt,
        note,
        nowUnix(),
      ],
    },
  ]
  if (shouldAdvance) {
    stmts.push({
      sql: 'UPDATE recurring_rules SET next_due_date = ? WHERE id = ? AND user_id = ?',
      args: [nextDue, id, user.id],
    } as any)
  }
  await db.batch(stmts, 'write')
  return c.json({ transaction_id: txId, next_due_date: nextDue, amount_minor: amountMinor, advanced: shouldAdvance })
}
