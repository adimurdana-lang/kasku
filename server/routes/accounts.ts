import crypto from 'node:crypto'
import type { Context } from 'hono'
import type { DbClient } from '../db.js'
import { requireAuth } from '../auth.js'
import { AppError } from '../error.js'
import {
  computeAccountBalances,
  convertToBaseForUser,
  nowUnix,
  todayIso,
  validateAmountBound,
  validateCurrency,
  validateIsoDate,
} from '../money.js'

const VALID_ACCOUNT_TYPES = ['cash', 'bank', 'ewallet', 'savings']

export async function listAccounts(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const balances = await computeAccountBalances(db, user.id)
  const res = await db.execute({
    sql: `SELECT id, name, type, currency, initial_balance_minor, is_archived
          FROM accounts WHERE user_id = ?
          ORDER BY is_archived ASC, created_at ASC`,
    args: [user.id],
  })

  const accounts = []
  let totalBaseMinor = 0
  for (const r of res.rows) {
    const id = String(r.id)
    const currency = String(r.currency)
    const initial = Number(r.initial_balance_minor ?? 0)
    const isArchived = Number(r.is_archived ?? 0) !== 0
    const balanceMinor = balances.get(id) ?? initial
    const [fxRate, baseBal] = await convertToBaseForUser(db, user.id, balanceMinor, currency, user.base_currency)
    if (!isArchived) totalBaseMinor += baseBal
    accounts.push({
      id,
      name: String(r.name),
      type: String(r.type),
      currency,
      initial_balance_minor: initial,
      balance_minor: balanceMinor,
      base_balance_minor: baseBal,
      fx_rate_to_base: fxRate,
      is_archived: isArchived,
    })
  }

  return c.json({
    accounts,
    total_base_minor: totalBaseMinor,
    base_currency: user.base_currency,
  })
}

export async function createAccount(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const req = await c.req.json().catch(() => ({}))
  const name = String(req?.name ?? '').trim()
  if (!name || [...name].length > 80) {
    throw AppError.badRequest('Nama dompet wajib diisi (maks 80 karakter)')
  }
  const acctType = String(req?.type ?? '').trim().toLowerCase()
  if (!VALID_ACCOUNT_TYPES.includes(acctType)) {
    throw AppError.badRequest('Tipe dompet tidak valid')
  }
  const currency = validateCurrency(String(req?.currency || user.base_currency))
  const initial = validateAmountBound(Math.trunc(Number(req?.initial_balance_minor ?? 0) || 0))
  const id = crypto.randomUUID()
  const now = nowUnix()

  await db.execute({
    sql: `INSERT INTO accounts (id, user_id, name, type, currency, initial_balance_minor, is_archived, created_at)
          VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
    args: [id, user.id, name, acctType, currency, initial, now],
  })
  const [fxRate, baseBal] = await convertToBaseForUser(db, user.id, initial, currency, user.base_currency)

  return c.json(
    {
      account: {
        id,
        name,
        type: acctType,
        currency,
        initial_balance_minor: initial,
        balance_minor: initial,
        base_balance_minor: baseBal,
        fx_rate_to_base: fxRate,
        is_archived: false,
      },
    },
    201,
  )
}

export async function updateAccount(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const id = c.req.param('id') ?? ''
  const req = await c.req.json().catch(() => ({}))

  const ex = await db.execute({
    sql: 'SELECT name, type, is_archived FROM accounts WHERE id = ? AND user_id = ?',
    args: [id, user.id],
  })
  const row = ex.rows[0]
  if (!row) throw AppError.notFound('Dompet tidak ditemukan')

  const curName = String(row.name)
  const curType = String(row.type)
  const curArch = Number(row.is_archived ?? 0)

  const rawName = req?.name !== undefined ? String(req.name).trim() : ''
  const name = rawName && [...rawName].length <= 80 ? rawName : curName
  const rawType = req?.type !== undefined ? String(req.type).trim().toLowerCase() : ''
  const acctType = VALID_ACCOUNT_TYPES.includes(rawType) ? rawType : curType
  const isArchived = req?.is_archived !== undefined ? (req.is_archived ? 1 : 0) : curArch

  await db.execute({
    sql: 'UPDATE accounts SET name = ?, type = ?, is_archived = ? WHERE id = ? AND user_id = ?',
    args: [name, acctType, isArchived, id, user.id],
  })
  return c.json({ ok: true })
}

export async function removeAccount(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const id = c.req.param('id') ?? ''

  const txCnt = await db.execute({
    sql: 'SELECT COUNT(*) AS cnt FROM transactions WHERE user_id = ? AND (account_id = ? OR to_account_id = ?)',
    args: [user.id, id, id],
  })
  const ruleCnt = await db.execute({
    sql: 'SELECT COUNT(*) AS cnt FROM recurring_rules WHERE user_id = ? AND account_id = ?',
    args: [user.id, id],
  })

  if (Number(txCnt.rows[0]?.cnt ?? 0) > 0 || Number(ruleCnt.rows[0]?.cnt ?? 0) > 0) {
    const upd = await db.execute({
      sql: 'UPDATE accounts SET is_archived = 1 WHERE id = ? AND user_id = ?',
      args: [id, user.id],
    })
    if (upd.rowsAffected === 0) throw AppError.notFound('Dompet tidak ditemukan')
    return c.json({ archived: true, deleted: false })
  }

  const del = await db.execute({
    sql: 'DELETE FROM accounts WHERE id = ? AND user_id = ?',
    args: [id, user.id],
  })
  if (del.rowsAffected === 0) throw AppError.notFound('Dompet tidak ditemukan')
  return c.json({ archived: false, deleted: true })
}

export async function reconcileAccount(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const id = c.req.param('id') ?? ''
  const req = await c.req.json().catch(() => ({}))

  const tx = await db.transaction('write')
  try {
    const ex = await tx.execute({
      sql: 'SELECT currency FROM accounts WHERE id = ? AND user_id = ? AND is_archived = 0',
      args: [id, user.id],
    })
    const currency = ex.rows[0]?.currency ? String(ex.rows[0].currency) : null
    if (!currency) throw AppError.notFound('Dompet tidak ditemukan atau sudah diarsipkan')

    const balances = await computeAccountBalances(tx, user.id)
    const current = balances.get(id) ?? 0
    const actual = validateAmountBound(Math.trunc(Number(req?.actual_balance_minor ?? 0)))
    const diff = actual - current

    if (diff === 0) {
      await tx.rollback().catch(() => {})
      return c.json({ adjusted: false, diff_minor: 0, balance_minor: current })
    }

    const [fxRate, baseDiff] = await convertToBaseForUser(tx, user.id, diff, currency, user.base_currency)
    const occurredAt =
      req?.occurred_at && String(req.occurred_at).trim()
        ? validateIsoDate(String(req.occurred_at))
        : todayIso()
    const rawNote = req?.note ? String(req.note).trim() : ''
    const note = rawNote || 'Cocokkan saldo (selisih tak tercatat)'
    if ([...note].length > 500) throw AppError.badRequest('Catatan maksimal 500 karakter')

    const txId = crypto.randomUUID()
    await tx.execute({
      sql: `INSERT INTO transactions (id, user_id, type, account_id, amount_minor, currency, fx_rate_to_base, base_amount_minor, occurred_at, note, source, created_at)
            VALUES (?, ?, 'adjustment', ?, ?, ?, ?, ?, ?, ?, 'balance_check', ?)`,
      args: [txId, user.id, id, diff, currency, fxRate, baseDiff, occurredAt, note, nowUnix()],
    })
    await tx.commit()

    return c.json({
      adjusted: true,
      transaction_id: txId,
      diff_minor: diff,
      previous_balance_minor: current,
      balance_minor: actual,
    })
  } catch (err) {
    await tx.rollback().catch(() => {})
    throw err
  } finally {
    tx.close()
  }
}
