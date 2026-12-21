import crypto from 'node:crypto'
import type { Context } from 'hono'
import type { InStatement } from '@libsql/client'
import type { DbClient } from '../db.js'
import { requireAuth } from '../auth.js'
import { AppError } from '../error.js'
import {
  convertToBaseForUser,
  nowUnix,
  todayIso,
  validateAmountBound,
  validateCurrency,
} from '../money.js'

export async function listCooling(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const now = nowUnix()
  const res = await db.execute({
    sql: `SELECT ci.id, ci.category_id, c.name AS category_name, ci.name, ci.amount_minor, ci.currency,
                 ci.reason, ci.unlock_at, ci.status, ci.created_at
          FROM cooling_items ci
          LEFT JOIN categories c ON c.id = ci.category_id
          WHERE ci.user_id = ?
          ORDER BY CASE ci.status WHEN 'waiting' THEN 0 ELSE 1 END, ci.created_at DESC`,
    args: [user.id],
  })

  const items = []
  let totalSaved = 0
  let waitingCount = 0
  for (const r of res.rows) {
    const amountMinor = Number(r.amount_minor ?? 0)
    const currency = String(r.currency)
    const status = String(r.status)
    const unlockAt = Number(r.unlock_at ?? 0)
    const [, baseAmount] = await convertToBaseForUser(db, user.id, amountMinor, currency, user.base_currency)
    if (status === 'skipped') totalSaved += baseAmount
    if (status === 'waiting') waitingCount++
    items.push({
      id: String(r.id),
      category_id: r.category_id !== null && r.category_id !== undefined ? String(r.category_id) : null,
      category_name: r.category_name !== null && r.category_name !== undefined ? String(r.category_name) : null,
      name: String(r.name),
      amount_minor: amountMinor,
      currency,
      base_amount_minor: baseAmount,
      reason: String(r.reason ?? ''),
      unlock_at: unlockAt,
      status,
      is_unlocked: now >= unlockAt,
      created_at: Number(r.created_at ?? 0),
    })
  }

  return c.json({
    items,
    total_saved_minor: totalSaved,
    waiting_count: waitingCount,
    threshold_minor: user.cooling_threshold_minor,
  })
}

export async function createCooling(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const req = await c.req.json().catch(() => ({}))
  const name = String(req?.name ?? '').trim()
  if (!name || [...name].length > 140) throw AppError.badRequest('Nama barang wajib diisi')
  const amountMinor = validateAmountBound(Math.trunc(Number(req?.amount_minor ?? 0)))
  if (amountMinor <= 0) throw AppError.badRequest('Harga harus lebih dari 0')
  const currency = validateCurrency(String(req?.currency || user.base_currency))
  const reason = String(req?.reason ?? '').trim()
  if ([...reason].length > 500) throw AppError.badRequest('Alasan maksimal 500 karakter')
  const categoryId = req?.category_id && String(req.category_id).trim() ? String(req.category_id).trim() : null

  if (categoryId) {
    const catRes = await db.execute({
      sql: 'SELECT kind FROM categories WHERE id = ? AND user_id = ?',
      args: [categoryId, user.id],
    })
    const kind = catRes.rows[0]?.kind ? String(catRes.rows[0].kind) : null
    if (!kind) throw AppError.badRequest('Kategori tidak ditemukan')
    if (kind !== 'expense') throw AppError.badRequest('Kategori item tunggu harus bertipe pengeluaran')
  }

  const now = nowUnix()
  const unlockAt = now + 48 * 3600
  const id = crypto.randomUUID()
  await db.execute({
    sql: `INSERT INTO cooling_items (id, user_id, category_id, name, amount_minor, currency, reason, unlock_at, status, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'waiting', ?)`,
    args: [id, user.id, categoryId, name, amountMinor, currency, reason, unlockAt, now],
  })
  return c.json({ id, unlock_at: unlockAt }, 201)
}

export async function updateCooling(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const id = c.req.param('id') ?? ''
  const req = await c.req.json().catch(() => ({}))
  const status = String(req?.status ?? '').trim().toLowerCase()
  if (!['waiting', 'bought', 'skipped'].includes(status)) {
    throw AppError.badRequest('Status tidak valid')
  }

  const ex = await db.execute({
    sql: 'SELECT name, amount_minor, currency, category_id, status FROM cooling_items WHERE id = ? AND user_id = ?',
    args: [id, user.id],
  })
  const row = ex.rows[0]
  if (!row) throw AppError.notFound('Item tunggu tidak ditemukan')
  if (String(row.status) !== 'waiting') {
    throw AppError.conflict('Item ini sudah pernah diputuskan sebelumnya')
  }
  if (status === 'waiting') {
    throw AppError.badRequest('Item sudah berada dalam status menunggu')
  }

  const amountMinor = Number(row.amount_minor ?? 0)
  const currency = String(row.currency)
  const categoryId = row.category_id !== null && row.category_id !== undefined ? String(row.category_id) : null
  const [fxRate, baseAmt] = await convertToBaseForUser(db, user.id, amountMinor, currency, user.base_currency)

  let createdTxId: string | null = null
  const accountId = req?.account_id ? String(req.account_id).trim() : ''
  if (status === 'bought' && accountId) {
    const acctRes = await db.execute({
      sql: 'SELECT id FROM accounts WHERE id = ? AND user_id = ?',
      args: [accountId, user.id],
    })
    if (acctRes.rows.length === 0) throw AppError.badRequest('Dompet tidak ditemukan')
  }
  const stmts: InStatement[] = [
    {
      sql: "UPDATE cooling_items SET status = ? WHERE id = ? AND user_id = ? AND status = 'waiting'",
      args: [status, id, user.id],
    },
  ]
  if (status === 'bought' && accountId) {
    createdTxId = crypto.randomUUID()
    stmts.push({
      sql: `INSERT INTO transactions (id, user_id, type, account_id, category_id, amount_minor, currency, fx_rate_to_base, base_amount_minor, occurred_at, note, source, created_at)
            SELECT ?, ?, 'expense', ?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?
            WHERE changes() = 1`,
      args: [
        createdTxId,
        user.id,
        accountId,
        categoryId,
        amountMinor,
        currency,
        fxRate,
        baseAmt,
        todayIso(),
        `${String(row.name)} (setelah 48 jam)`,
        nowUnix(),
      ],
    })
  }
  const results = await db.batch(stmts, 'write')
  if ((results[0]?.rowsAffected ?? 0) !== 1) {
    throw AppError.conflict('Item ini sudah pernah diputuskan sebelumnya')
  }

  return c.json({ ok: true, transaction_id: createdTxId })
}

export async function removeCooling(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const id = c.req.param('id') ?? ''
  const del = await db.execute({
    sql: 'DELETE FROM cooling_items WHERE id = ? AND user_id = ?',
    args: [id, user.id],
  })
  if (del.rowsAffected === 0) throw AppError.notFound('Item tunggu tidak ditemukan')
  return c.json({ deleted: true })
}
