import crypto from 'node:crypto'
import type { Context } from 'hono'
import type { DbClient } from '../db.js'
import { requireAuth } from '../auth.js'
import { AppError } from '../error.js'
import {
  currentMonthIso,
  prevMonthStr,
  statusFor,
  validateAmountBound,
  validateIsoMonth,
} from '../money.js'

const VALID_BUCKETS = ['needs', 'education', 'hedon', 'savings']

export async function listBudgets(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const rawMonth = c.req.query('month')?.trim()
  const month = rawMonth ? validateIsoMonth(rawMonth) : currentMonthIso()
  const start = `${month}-01`
  const end = `${month}-31`

  const res = await db.execute({
    sql: `SELECT b.id, b.month, b.bucket, b.category_id, c.name AS category_name, b.limit_minor, b.priority
          FROM monthly_budgets b
          LEFT JOIN categories c ON c.id = b.category_id
          WHERE b.user_id = ? AND b.month = ?
          ORDER BY b.priority ASC, b.bucket ASC, c.name ASC`,
    args: [user.id, month],
  })

  const buckets = []
  const categoryCaps = []
  let totalPlanned = 0
  let totalSpent = 0

  for (const r of res.rows) {
    const id = String(r.id)
    const bucket = String(r.bucket)
    const categoryId = r.category_id !== null && r.category_id !== undefined ? String(r.category_id) : null
    const limitMinor = Number(r.limit_minor ?? 0)
    const priority = Number(r.priority ?? 2)

    let spentMinor = 0
    if (categoryId) {
      const s = await db.execute({
        sql: `SELECT COALESCE(SUM(base_amount_minor), 0) AS total FROM transactions
              WHERE user_id = ? AND type = 'expense' AND category_id = ?
                AND occurred_at BETWEEN ? AND ?`,
        args: [user.id, categoryId, start, end],
      })
      spentMinor = Number(s.rows[0]?.total ?? 0)
    } else {
      const s = await db.execute({
        sql: `SELECT COALESCE(SUM(t.base_amount_minor), 0) AS total
              FROM transactions t
              JOIN categories c ON c.id = t.category_id
              WHERE t.user_id = ? AND t.type = 'expense' AND c.bucket = ?
                AND t.occurred_at BETWEEN ? AND ?`,
        args: [user.id, bucket, start, end],
      })
      spentMinor = Number(s.rows[0]?.total ?? 0)
    }

    const [percent, status] = statusFor(limitMinor, spentMinor)
    const item = {
      id,
      month: String(r.month),
      bucket,
      category_id: categoryId,
      category_name: r.category_name !== null && r.category_name !== undefined ? String(r.category_name) : null,
      limit_minor: limitMinor,
      spent_minor: spentMinor,
      percent,
      status,
      priority,
    }
    if (categoryId) {
      categoryCaps.push(item)
    } else {
      buckets.push(item)
      totalPlanned += limitMinor
      totalSpent += spentMinor
    }
  }

  return c.json({
    month,
    buckets,
    category_caps: categoryCaps,
    total_planned_minor: totalPlanned,
    total_spent_minor: totalSpent,
  })
}

export async function upsertBudget(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const req = await c.req.json().catch(() => ({}))
  const month = validateIsoMonth(String(req?.month ?? ''))
  const bucket = String(req?.bucket ?? '').trim().toLowerCase()
  if (!VALID_BUCKETS.includes(bucket)) throw AppError.badRequest('Pos tidak valid')
  const limitRaw = Math.trunc(Number(req?.limit_minor ?? 0))
  if (limitRaw < 0) throw AppError.badRequest('Batas anggaran tidak boleh negatif')
  const limitMinor = validateAmountBound(limitRaw)
  const defaultPriority = bucket === 'needs' ? 1 : bucket === 'savings' ? 2 : bucket === 'education' ? 3 : 4
  const priority = req?.priority !== undefined ? Math.trunc(Number(req.priority)) : defaultPriority
  const categoryId = req?.category_id && String(req.category_id).trim() ? String(req.category_id).trim() : null

  if (categoryId) {
    const catRes = await db.execute({
      sql: 'SELECT kind FROM categories WHERE id = ? AND user_id = ?',
      args: [categoryId, user.id],
    })
    const kind = catRes.rows[0]?.kind ? String(catRes.rows[0].kind) : null
    if (!kind) throw AppError.badRequest('Kategori tidak ditemukan')
    if (kind !== 'expense') throw AppError.badRequest('Batas anggaran hanya berlaku untuk kategori pengeluaran')

    const ex = await db.execute({
      sql: 'SELECT id FROM monthly_budgets WHERE user_id = ? AND month = ? AND category_id = ?',
      args: [user.id, month, categoryId],
    })
    if (ex.rows[0]?.id) {
      const eid = String(ex.rows[0].id)
      await db.execute({
        sql: 'UPDATE monthly_budgets SET limit_minor = ?, bucket = ?, priority = ? WHERE id = ?',
        args: [limitMinor, bucket, priority, eid],
      })
      return c.json({ id: eid, updated: true })
    }
  } else {
    const ex = await db.execute({
      sql: 'SELECT id FROM monthly_budgets WHERE user_id = ? AND month = ? AND bucket = ? AND category_id IS NULL',
      args: [user.id, month, bucket],
    })
    if (ex.rows[0]?.id) {
      const eid = String(ex.rows[0].id)
      await db.execute({
        sql: 'UPDATE monthly_budgets SET limit_minor = ?, priority = ? WHERE id = ?',
        args: [limitMinor, priority, eid],
      })
      return c.json({ id: eid, updated: true })
    }
  }

  const id = crypto.randomUUID()
  await db.execute({
    sql: `INSERT INTO monthly_budgets (id, user_id, month, bucket, category_id, limit_minor, priority)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
    args: [id, user.id, month, bucket, categoryId, limitMinor, priority],
  })
  return c.json({ id, updated: false })
}

export async function copyPreviousBudgets(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const req = await c.req.json().catch(() => ({}))
  const targetMonth = validateIsoMonth(String(req?.target_month ?? ''))
  const sourceMonth = prevMonthStr(targetMonth)

  const res = await db.execute({
    sql: 'SELECT bucket, category_id, limit_minor, priority FROM monthly_budgets WHERE user_id = ? AND month = ?',
    args: [user.id, sourceMonth],
  })
  let copied = 0
  const tx = await db.transaction('write')
  try {
    for (const r of res.rows) {
      const cid = r.category_id !== null && r.category_id !== undefined ? String(r.category_id) : null
      const ins = await tx.execute({
        sql: `INSERT OR IGNORE INTO monthly_budgets (id, user_id, month, bucket, category_id, limit_minor, priority)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        args: [
          crypto.randomUUID(),
          user.id,
          targetMonth,
          String(r.bucket),
          cid,
          Number(r.limit_minor ?? 0),
          Number(r.priority ?? 2),
        ],
      })
      copied += ins.rowsAffected
    }
    await tx.commit()
  } catch (err) {
    await tx.rollback().catch(() => {})
    throw err
  } finally {
    tx.close()
  }
  return c.json({ source_month: sourceMonth, copied })
}

export async function removeBudget(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const id = c.req.param('id') ?? ''
  const del = await db.execute({
    sql: 'DELETE FROM monthly_budgets WHERE id = ? AND user_id = ?',
    args: [id, user.id],
  })
  if (del.rowsAffected === 0) throw AppError.notFound('Anggaran tidak ditemukan')
  return c.json({ deleted: true })
}
