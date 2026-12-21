import crypto from 'node:crypto'
import type { Context } from 'hono'
import type { InStatement } from '@libsql/client'
import type { DbClient } from '../db.js'
import { ensureNamedCategory } from '../db.js'
import { requireAuth } from '../auth.js'
import { AppError } from '../error.js'
import {
  convertToBaseForUser,
  nowUnix,
  todayIso,
  validateAmountBound,
  validateCurrency,
  validateIsoDate,
} from '../money.js'

export async function listReceivables(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const today = todayIso()
  const res = await db.execute({
    sql: `SELECT id, title, person_name, total_bill_minor, amount_minor, paid_minor,
                 currency, due_date, note, status, created_at
          FROM receivables
          WHERE user_id = ?
          ORDER BY CASE status WHEN 'open' THEN 0 WHEN 'partial' THEN 1 ELSE 2 END,
                   COALESCE(due_date, '9999-12-31') ASC,
                   created_at DESC`,
    args: [user.id],
  })

  const receivables = []
  let totalOutstanding = 0
  let openCount = 0
  let partialCount = 0
  let settledCount = 0
  let overdueCount = 0

  for (const r of res.rows) {
    const amount = Number(r.amount_minor ?? 0)
    const paid = Number(r.paid_minor ?? 0)
    const remaining = Math.max(0, amount - paid)
    const currency = String(r.currency)
    const status = String(r.status)
    const dueDate = r.due_date !== null && r.due_date !== undefined ? String(r.due_date) : null
    const [, baseRem] = await convertToBaseForUser(db, user.id, remaining, currency, user.base_currency)

    if (status === 'open') openCount++
    else if (status === 'partial') partialCount++
    else settledCount++

    if (status !== 'settled') {
      totalOutstanding += baseRem
      if (dueDate && dueDate < today) overdueCount++
    }
    receivables.push({
      id: String(r.id),
      title: String(r.title),
      person_name: String(r.person_name),
      total_bill_minor: Number(r.total_bill_minor ?? 0),
      amount_minor: amount,
      paid_minor: paid,
      remaining_minor: remaining,
      currency,
      base_remaining_minor: baseRem,
      due_date: dueDate,
      note: String(r.note ?? ''),
      status,
      created_at: Number(r.created_at ?? 0),
    })
  }

  return c.json({
    receivables,
    summary: {
      total_outstanding_base_minor: totalOutstanding,
      open_count: openCount,
      partial_count: partialCount,
      settled_count: settledCount,
      overdue_count: overdueCount,
    },
  })
}

export async function createReceivable(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const req = await c.req.json().catch(() => ({}))
  const title = String(req?.title ?? '').trim()
  if (!title || [...title].length > 100) {
    throw AppError.badRequest('Judul tagihan / piutang wajib diisi (maks 100 karakter).')
  }
  const currency = validateCurrency(String(req?.currency || user.base_currency))
  const dueDate =
    req?.due_date && String(req.due_date).trim() ? validateIsoDate(String(req.due_date)) : null
  const note = [...String(req?.note ?? '').trim()].slice(0, 300).join('')

  const entries: [string, number][] = []
  if (Array.isArray(req?.participants)) {
    if (req.participants.length === 0) {
      throw AppError.badRequest('Minimal harus ada 1 orang di daftar split bill.')
    }
    if (req.participants.length > 25) {
      throw AppError.badRequest('Maksimal 25 orang per split bill.')
    }
    for (const p of req.participants) {
      const pname = String(p?.person_name ?? '').trim()
      if (!pname || [...pname].length > 80) {
        throw AppError.badRequest('Nama setiap teman wajib diisi (maks 80 karakter).')
      }
      const amt = validateAmountBound(Math.trunc(Number(p?.amount_minor ?? 0)))
      if (amt <= 0) throw AppError.badRequest('Bagian tagihan setiap orang harus lebih dari 0.')
      entries.push([pname, amt])
    }
  } else {
    const pname = String(req?.person_name ?? '').trim()
    if (!pname || [...pname].length > 80) {
      throw AppError.badRequest('Nama orang yang berhutang wajib diisi (maks 80 karakter).')
    }
    const amt = validateAmountBound(Math.trunc(Number(req?.amount_minor ?? 0)))
    if (amt <= 0) throw AppError.badRequest('Nominal piutang harus lebih dari 0.')
    entries.push([pname, amt])
  }

  const entriesSum = entries.reduce((acc, [, a]) => acc + a, 0)
  const totalBillRaw = Number(req?.total_bill_minor ?? 0)
  const totalBill = totalBillRaw > 0 ? validateAmountBound(Math.trunc(totalBillRaw)) : entriesSum
  const deductFromAccount = Boolean(req?.deduct_from_account)
  const occurredAt =
    req?.occurred_at && String(req.occurred_at).trim()
      ? validateIsoDate(String(req.occurred_at))
      : todayIso()
  const now = nowUnix()

  let deductAcctId: string | null = null
  if (deductFromAccount) {
    const aid = String(req?.account_id ?? '').trim()
    if (!aid) throw AppError.badRequest('Pilih dompet sumber untuk memotong saldo pinjaman.')
    const aRes = await db.execute({
      sql: 'SELECT id FROM accounts WHERE id = ? AND user_id = ? AND is_archived = 0',
      args: [aid, user.id],
    })
    if (aRes.rows.length === 0) throw AppError.badRequest('Dompet sumber tidak ditemukan atau sudah diarsipkan.')
    deductAcctId = aid
  }

  const ids: string[] = []
  const stmts = entries.map(([pname, amt]) => {
    const id = crypto.randomUUID()
    ids.push(id)
    return {
      sql: `INSERT INTO receivables (
              id, user_id, title, person_name, total_bill_minor, amount_minor, paid_minor,
              currency, due_date, note, status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 'open', ?)`,
      args: [id, user.id, title, pname, totalBill, amt, currency, dueDate, note, now],
    }
  })

  let deductedTxId: string | null = null
  if (deductAcctId) {
    // bucket: null so lending money reduces real wallet balance without inflating spending envelopes
    const catId = await ensureNamedCategory(db, user.id, {
      name: 'Piutang Teman',
      kind: 'expense',
      bucket: null,
      color: '#3A67C0',
      icon: 'users',
    })
    const [fxRate, baseAmt] = await convertToBaseForUser(db, user.id, entriesSum, currency, user.base_currency)
    deductedTxId = crypto.randomUUID()
    const namesSummary = entries.map(([n]) => n).join(', ')
    const txNote = `Pinjaman ke ${namesSummary} (${title})`.slice(0, 500)
    stmts.push({
      sql: `INSERT INTO transactions (
              id, user_id, type, account_id, category_id, amount_minor, currency,
              fx_rate_to_base, base_amount_minor, occurred_at, note, source, created_at
            ) VALUES (?, ?, 'expense', ?, ?, ?, ?, ?, ?, ?, ?, 'receivable', ?)`,
      args: [deductedTxId, user.id, deductAcctId, catId, entriesSum, currency, fxRate, baseAmt, occurredAt, txNote, now],
    })
  }

  await db.batch(stmts, 'write')
  return c.json({ ids, count: ids.length, deducted_transaction_id: deductedTxId }, 201)
}

export async function settleReceivable(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const id = c.req.param('id') ?? ''
  const req = await c.req.json().catch(() => ({}))
  const payAmt = validateAmountBound(Math.trunc(Number(req?.amount_minor ?? 0)))
  if (payAmt <= 0) throw AppError.badRequest('Nominal pelunasan harus lebih dari 0.')
  const recordIncome = req?.record_income === undefined ? true : Boolean(req.record_income)
  const occurredAt =
    req?.occurred_at && String(req.occurred_at).trim()
      ? validateIsoDate(String(req.occurred_at))
      : todayIso()

  const ex = await db.execute({
    sql: 'SELECT title, person_name, amount_minor, paid_minor, currency, status FROM receivables WHERE id = ? AND user_id = ?',
    args: [id, user.id],
  })
  const row = ex.rows[0]
  if (!row) throw AppError.notFound('Catatan piutang tidak ditemukan.')

  const amount = Number(row.amount_minor ?? 0)
  const paid = Number(row.paid_minor ?? 0)
  const currentRem = Math.max(0, amount - paid)
  if (String(row.status) === 'settled' && currentRem === 0) {
    throw AppError.conflict('Piutang ini sudah lunas.')
  }

  let acctId: string | null = null
  if (recordIncome) {
    const aid = String(req?.account_id ?? '').trim()
    if (!aid) throw AppError.badRequest('Pilih dompet tujuan untuk mencatat pemasukan.')
    const aRes = await db.execute({
      sql: 'SELECT id FROM accounts WHERE id = ? AND user_id = ? AND is_archived = 0',
      args: [aid, user.id],
    })
    if (aRes.rows.length === 0) throw AppError.badRequest('Dompet tujuan tidak ditemukan.')
    acctId = aid
  }

  const applied = Math.min(payAmt, currentRem)
  const newPaid = paid + applied
  const newRem = Math.max(0, amount - newPaid)
  const newStatus = newRem === 0 ? 'settled' : 'partial'
  const currency = String(row.currency)
  const [fxRate, baseAmt] = await convertToBaseForUser(db, user.id, applied, currency, user.base_currency)

  const catId = recordIncome
    ? ((
        await db.execute({
          sql: "SELECT id FROM categories WHERE user_id = ? AND kind = 'income' AND is_archived = 0 LIMIT 1",
          args: [user.id],
        })
      ).rows[0]?.id as string | undefined) ?? null
    : null

  const noteTxt =
    req?.note && String(req.note).trim()
      ? String(req.note).trim()
      : `Pelunasan ${String(row.title)} dari ${String(row.person_name)}`

  let txIdOut: string | null = null
  const stmts: InStatement[] = [
    {
      sql: "UPDATE receivables SET paid_minor = ?, status = ? WHERE id = ? AND user_id = ? AND paid_minor = ? AND status != 'settled'",
      args: [newPaid, newStatus, id, user.id, paid],
    },
  ]
  if (acctId) {
    txIdOut = crypto.randomUUID()
    stmts.push({
      sql: `INSERT INTO transactions (id, user_id, type, account_id, category_id, amount_minor, currency, fx_rate_to_base, base_amount_minor, occurred_at, note, source, created_at)
            SELECT ?, ?, 'income', ?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?
            WHERE changes() = 1`,
      args: [txIdOut, user.id, acctId, catId, applied, currency, fxRate, baseAmt, occurredAt, noteTxt, nowUnix()],
    })
  }
  const results = await db.batch(stmts, 'write')
  if ((results[0]?.rowsAffected ?? 0) !== 1) {
    throw AppError.conflict('Status piutang berubah bersamaan, silakan muat ulang.')
  }

  return c.json({
    ok: true,
    transaction_id: txIdOut,
    paid_minor: newPaid,
    remaining_minor: newRem,
    status: newStatus,
  })
}

export async function removeReceivable(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const id = c.req.param('id') ?? ''
  const del = await db.execute({ sql: 'DELETE FROM receivables WHERE id = ? AND user_id = ?', args: [id, user.id] })
  if (del.rowsAffected === 0) throw AppError.notFound('Catatan piutang tidak ditemukan.')
  return c.json({ deleted: true })
}
