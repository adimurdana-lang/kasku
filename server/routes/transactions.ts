import crypto from 'node:crypto'
import type { Context } from 'hono'
import type { InValue } from '@libsql/client'
import type { DbClient } from '../db.js'
import { ensureNamedCategory } from '../db.js'
import { checkRateLimit, requireAuth } from '../auth.js'
import { AppError } from '../error.js'
import {
  convertToBaseForUser,
  currencyDecimals,
  MAX_AMOUNT_MINOR,
  nowUnix,
  todayIso,
  validateAmountBound,
  validateCurrency,
  validateIsoDate,
} from '../money.js'

const VALID_TX_TYPES = ['income', 'expense', 'transfer', 'adjustment']
const VALID_SOURCES = [
  'manual',
  'ai_text',
  'receipt_scan',
  'csv_import',
  'recurring',
  'balance_check',
  'interest',
  'transfer_fee',
  'debt_payment',
  'receivable',
]

export function csvSafeCell(val: string): string {
  const trimmed = val.replace(/^[\s\x00-\x1f]+/, '')
  const needsPrefix =
    trimmed.startsWith('=') ||
    trimmed.startsWith('+') ||
    trimmed.startsWith('-') ||
    trimmed.startsWith('@') ||
    val.startsWith('\t') ||
    val.startsWith('\r') ||
    val.startsWith('\n')
  const safe = needsPrefix ? `'${val}` : val
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n') || safe.includes('\r')) {
    return `"${safe.replace(/"/g, '""')}"`
  }
  return safe
}

export async function listTransactions(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const limit = Math.max(1, Math.min(200, Math.trunc(Number(c.req.query('limit') || 50))))
  const offset = Math.max(0, Math.trunc(Number(c.req.query('offset') || 0)))

  let sql = `SELECT t.id, t.type, t.account_id, a.name AS account_name, t.to_account_id, ta.name AS to_account_name,
                    t.category_id, c.name AS category_name, c.bucket, t.recurring_rule_id,
                    t.amount_minor, t.currency, t.to_amount_minor,
                    t.fx_rate_to_base, t.base_amount_minor, t.occurred_at,
                    t.note, t.source, t.receipt_path, t.worth_it, t.created_at
             FROM transactions t
             JOIN accounts a ON a.id = t.account_id
             LEFT JOIN accounts ta ON ta.id = t.to_account_id
             LEFT JOIN categories c ON c.id = t.category_id
             WHERE t.user_id = ?`
  const args: InValue[] = [user.id]

  const from = c.req.query('from')?.trim()
  if (from) {
    sql += ' AND t.occurred_at >= ?'
    args.push(validateIsoDate(from))
  }
  const to = c.req.query('to')?.trim()
  if (to) {
    sql += ' AND t.occurred_at <= ?'
    args.push(validateIsoDate(to))
  }
  const txType = c.req.query('type')?.trim()
  if (txType && VALID_TX_TYPES.includes(txType)) {
    sql += ' AND t.type = ?'
    args.push(txType)
  }
  const accountId = c.req.query('account_id')?.trim()
  if (accountId) {
    sql += ' AND (t.account_id = ? OR t.to_account_id = ?)'
    args.push(accountId, accountId)
  }
  const categoryId = c.req.query('category_id')?.trim()
  if (categoryId) {
    sql += ' AND t.category_id = ?'
    args.push(categoryId)
  }
  const bucket = c.req.query('bucket')?.trim()
  if (bucket && ['needs', 'education', 'hedon', 'savings'].includes(bucket)) {
    sql += ' AND c.bucket = ?'
    args.push(bucket)
  }
  const q = c.req.query('q')?.trim()
  if (q) {
    const pat = `%${q}%`
    sql += ' AND (t.note LIKE ? OR c.name LIKE ? OR a.name LIKE ?)'
    args.push(pat, pat, pat)
  }

  sql += ' ORDER BY t.occurred_at DESC, t.created_at DESC LIMIT ? OFFSET ?'
  args.push(limit, offset)

  const [res, cntRes] = await Promise.all([
    db.execute({ sql, args }),
    db.execute({ sql: 'SELECT COUNT(*) AS cnt FROM transactions WHERE user_id = ?', args: [user.id] }),
  ])

  const transactions = res.rows.map((r) => ({
    id: String(r.id),
    type: String(r.type),
    account_id: String(r.account_id),
    account_name: String(r.account_name),
    to_account_id: r.to_account_id !== null && r.to_account_id !== undefined ? String(r.to_account_id) : null,
    to_account_name: r.to_account_name !== null && r.to_account_name !== undefined ? String(r.to_account_name) : null,
    category_id: r.category_id !== null && r.category_id !== undefined ? String(r.category_id) : null,
    category_name: r.category_name !== null && r.category_name !== undefined ? String(r.category_name) : null,
    bucket: r.bucket !== null && r.bucket !== undefined ? String(r.bucket) : null,
    recurring_rule_id: r.recurring_rule_id !== null && r.recurring_rule_id !== undefined ? String(r.recurring_rule_id) : null,
    amount_minor: Number(r.amount_minor ?? 0),
    currency: String(r.currency),
    to_amount_minor: r.to_amount_minor !== null && r.to_amount_minor !== undefined ? Number(r.to_amount_minor) : null,
    fx_rate_to_base: Number(r.fx_rate_to_base ?? 1),
    base_amount_minor: Number(r.base_amount_minor ?? 0),
    occurred_at: String(r.occurred_at),
    note: String(r.note ?? ''),
    source: String(r.source ?? 'manual'),
    receipt_path: r.receipt_path !== null && r.receipt_path !== undefined ? String(r.receipt_path) : null,
    worth_it: r.worth_it !== null && r.worth_it !== undefined ? String(r.worth_it) : null,
    created_at: Number(r.created_at ?? 0),
  }))

  return c.json({
    transactions,
    total_count: Number(cntRes.rows[0]?.cnt ?? 0),
  })
}

export async function exportCsv(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  await checkRateLimit(db, `export:${user.id}`, 300, 20)

  const res = await db.execute({
    sql: `SELECT t.occurred_at, t.type, a.name AS acct, COALESCE(ta.name, '') AS to_acct, COALESCE(c.name, '') AS cat,
                 t.amount_minor, t.currency, t.base_amount_minor, t.note, COALESCE(t.worth_it, '') AS worth, t.source
          FROM transactions t
          JOIN accounts a ON a.id = t.account_id
          LEFT JOIN accounts ta ON ta.id = t.to_account_id
          LEFT JOIN categories c ON c.id = t.category_id
          WHERE t.user_id = ?
          ORDER BY t.occurred_at DESC, t.created_at DESC
          LIMIT 10000`,
    args: [user.id],
  })

  const baseDec = currencyDecimals(user.base_currency)
  let out = 'tanggal,tipe,dompet,dompet_tujuan,kategori,nominal,mata_uang,nominal_utama,catatan,worth_it,sumber\n'
  for (const r of res.rows) {
    const cur = String(r.currency)
    const dec = currencyDecimals(cur)
    const amt = Number(r.amount_minor ?? 0)
    const baseAmt = Number(r.base_amount_minor ?? 0)
    const majorStr = dec === 0 ? String(amt) : (amt / 100).toFixed(2)
    const baseStr = baseDec === 0 ? String(baseAmt) : (baseAmt / 100).toFixed(2)
    out += [
      csvSafeCell(String(r.occurred_at)),
      csvSafeCell(String(r.type)),
      csvSafeCell(String(r.acct)),
      csvSafeCell(String(r.to_acct)),
      csvSafeCell(String(r.cat)),
      majorStr,
      csvSafeCell(cur),
      baseStr,
      csvSafeCell(String(r.note ?? '')),
      csvSafeCell(String(r.worth ?? '')),
      csvSafeCell(String(r.source ?? '')),
    ].join(',') + '\n'
  }

  return new Response(out, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="kasku-transaksi.csv"',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    },
  })
}

export async function createTransaction(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const req = await c.req.json().catch(() => ({}))
  const txType = String(req?.type ?? '').trim().toLowerCase()
  if (!VALID_TX_TYPES.includes(txType)) {
    throw AppError.badRequest('Tipe transaksi tidak valid')
  }
  const amountMinor = validateAmountBound(Math.trunc(Number(req?.amount_minor ?? 0)))
  if (txType !== 'adjustment' && amountMinor <= 0) {
    throw AppError.badRequest('Nominal harus lebih dari 0')
  }
  const note = String(req?.note ?? '').trim()
  if ([...note].length > 500) {
    throw AppError.badRequest('Catatan maksimal 500 karakter')
  }
  const occurredAt =
    req?.occurred_at && String(req.occurred_at).trim()
      ? validateIsoDate(String(req.occurred_at))
      : todayIso()

  const accountId = String(req?.account_id ?? '')
  const acctRes = await db.execute({
    sql: 'SELECT currency FROM accounts WHERE id = ? AND user_id = ? AND is_archived = 0',
    args: [accountId, user.id],
  })
  const acctCur = acctRes.rows[0]?.currency ? String(acctRes.rows[0].currency) : null
  if (!acctCur) throw AppError.badRequest('Dompet asal tidak ditemukan atau sudah diarsipkan')

  let toAccountId: string | null = null
  let toAcctCur: string | null = null
  if (txType === 'transfer') {
    const tid = String(req?.to_account_id ?? '').trim()
    if (!tid) throw AppError.badRequest('Dompet tujuan wajib dipilih untuk transfer')
    if (tid === accountId) throw AppError.badRequest('Dompet asal dan tujuan harus berbeda')
    const toRes = await db.execute({
      sql: 'SELECT currency FROM accounts WHERE id = ? AND user_id = ? AND is_archived = 0',
      args: [tid, user.id],
    })
    toAcctCur = toRes.rows[0]?.currency ? String(toRes.rows[0].currency) : null
    if (!toAcctCur) throw AppError.badRequest('Dompet tujuan tidak ditemukan atau sudah diarsipkan')
    toAccountId = tid
  }

  let categoryId: string | null = null
  if (txType === 'income' || txType === 'expense') {
    const rawCid = req?.category_id ? String(req.category_id).trim() : ''
    if (rawCid) {
      const catRes = await db.execute({
        sql: 'SELECT kind FROM categories WHERE id = ? AND user_id = ?',
        args: [rawCid, user.id],
      })
      const kind = catRes.rows[0]?.kind ? String(catRes.rows[0].kind) : null
      if (!kind) throw AppError.badRequest('Kategori tidak ditemukan')
      if (kind !== txType) throw AppError.badRequest('Tipe kategori tidak cocok dengan tipe transaksi')
      categoryId = rawCid
    }
  }

  const rawWorth = String(req?.worth_it ?? '').trim().toLowerCase()
  const worthIt = ['worth', 'neutral', 'regret'].includes(rawWorth) ? rawWorth : null
  const currency = req?.currency && String(req.currency).trim() ? validateCurrency(String(req.currency)) : acctCur

  let toAmountMinor: number | null = null
  if (txType === 'transfer') {
    if (req?.to_amount_minor !== undefined && req?.to_amount_minor !== null) {
      const amt = Math.trunc(Number(req.to_amount_minor))
      if (!Number.isFinite(amt) || amt <= 0 || amt > MAX_AMOUNT_MINOR) {
        throw AppError.badRequest('Nominal tujuan transfer tidak valid')
      }
      toAmountMinor = amt
    } else if (toAcctCur && toAcctCur !== currency) {
      const [, conv] = await convertToBaseForUser(db, user.id, amountMinor, currency, toAcctCur)
      toAmountMinor = conv
    } else {
      toAmountMinor = amountMinor
    }
  }

  const [fxRate, baseAmt] = await convertToBaseForUser(db, user.id, amountMinor, currency, user.base_currency)
  const rawSrc = String(req?.source ?? '').trim().toLowerCase()
  const source = VALID_SOURCES.includes(rawSrc) ? rawSrc : 'manual'
  const id = crypto.randomUUID()
  const now = nowUnix()

  let adminFeeMinor = 0
  if (txType === 'transfer' && req?.admin_fee_minor !== undefined && req?.admin_fee_minor !== null && req?.admin_fee_minor !== '') {
    const rawFee = Math.trunc(Number(req.admin_fee_minor))
    if (!Number.isFinite(rawFee) || rawFee < 0) {
      throw AppError.badRequest('Biaya admin transfer tidak boleh negatif')
    }
    adminFeeMinor = validateAmountBound(rawFee)
  }

  let feeTxId: string | null = null
  if (txType === 'transfer' && adminFeeMinor > 0) {
    const feeCatId = await ensureNamedCategory(db, user.id, {
      name: 'Biaya Admin',
      kind: 'expense',
      bucket: 'needs',
      color: '#64748B',
      icon: 'receipt',
    })
    const [feeFx, feeBase] = await convertToBaseForUser(db, user.id, adminFeeMinor, currency, user.base_currency)
    feeTxId = crypto.randomUUID()
    const feeNote = note ? `Biaya admin transfer: ${note}` : 'Biaya admin transfer'
    await db.batch(
      [
        {
          sql: `INSERT INTO transactions (
                  id, user_id, type, account_id, to_account_id, category_id,
                  amount_minor, currency, to_amount_minor, fx_rate_to_base, base_amount_minor,
                  occurred_at, note, source, receipt_path, worth_it, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
          args: [id, user.id, txType, accountId, toAccountId, categoryId, amountMinor, currency, toAmountMinor, fxRate, baseAmt, occurredAt, note, source, worthIt, now],
        },
        {
          sql: `INSERT INTO transactions (
                  id, user_id, type, account_id, to_account_id, category_id,
                  amount_minor, currency, to_amount_minor, fx_rate_to_base, base_amount_minor,
                  occurred_at, note, source, receipt_path, worth_it, created_at
                ) VALUES (?, ?, 'expense', ?, NULL, ?, ?, ?, NULL, ?, ?, ?, ?, 'transfer_fee', NULL, NULL, ?)`,
          args: [feeTxId, user.id, accountId, feeCatId, adminFeeMinor, currency, feeFx, feeBase, occurredAt, feeNote, now],
        },
      ],
      'write',
    )
    return c.json({ id, base_amount_minor: baseAmt, fee_transaction_id: feeTxId }, 201)
  }

  // Zero-storage cloud mode: do not persist external receipt filenames on new transactions
  await db.execute({
    sql: `INSERT INTO transactions (
            id, user_id, type, account_id, to_account_id, category_id,
            amount_minor, currency, to_amount_minor, fx_rate_to_base, base_amount_minor,
            occurred_at, note, source, receipt_path, worth_it, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
    args: [id, user.id, txType, accountId, toAccountId, categoryId, amountMinor, currency, toAmountMinor, fxRate, baseAmt, occurredAt, note, source, worthIt, now],
  })

  return c.json({ id, base_amount_minor: baseAmt, fee_transaction_id: null }, 201)
}

export async function updateTransaction(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const id = c.req.param('id') ?? ''
  const req = await c.req.json().catch(() => ({}))

  const ex = await db.execute({
    sql: `SELECT type, amount_minor, currency, account_id, to_account_id, category_id, occurred_at, note, worth_it, to_amount_minor
          FROM transactions WHERE id = ? AND user_id = ?`,
    args: [id, user.id],
  })
  const row = ex.rows[0]
  if (!row) throw AppError.notFound('Transaksi tidak ditemukan')

  const txType = String(row.type)
  const curAmt = Number(row.amount_minor ?? 0)
  const curCurrency = String(row.currency)
  const curAcct = String(row.account_id)
  const toAcctId = row.to_account_id !== null && row.to_account_id !== undefined ? String(row.to_account_id) : null
  const curCat = row.category_id !== null && row.category_id !== undefined ? String(row.category_id) : null
  const curDate = String(row.occurred_at)
  const curNote = String(row.note ?? '')
  const curWorth = row.worth_it !== null && row.worth_it !== undefined ? String(row.worth_it) : null
  const curToAmt = row.to_amount_minor !== null && row.to_amount_minor !== undefined ? Number(row.to_amount_minor) : null

  let amount = curAmt
  if (req?.amount_minor !== undefined && req?.amount_minor !== null) {
    const v = validateAmountBound(Math.trunc(Number(req.amount_minor)))
    if (txType !== 'adjustment' && v <= 0) throw AppError.badRequest('Nominal harus lebih dari 0')
    amount = v
  }

  let accountId = curAcct
  let currency = curCurrency
  if (req?.account_id !== undefined && req?.account_id !== null) {
    const aid = String(req.account_id)
    if (txType === 'transfer' && toAcctId === aid) {
      throw AppError.badRequest('Dompet asal dan tujuan harus berbeda')
    }
    const aRes = await db.execute({
      sql: 'SELECT currency FROM accounts WHERE id = ? AND user_id = ?',
      args: [aid, user.id],
    })
    const newCur = aRes.rows[0]?.currency ? String(aRes.rows[0].currency) : null
    if (!newCur) throw AppError.badRequest('Dompet tidak ditemukan')
    accountId = aid
    currency = newCur
  }

  let categoryId = curCat
  if (req?.category_id !== undefined) {
    const rawCid = String(req.category_id ?? '').trim()
    if (!rawCid) {
      categoryId = null
    } else if (txType !== 'income' && txType !== 'expense') {
      throw AppError.badRequest('Transfer atau penyesuaian saldo tidak menggunakan kategori')
    } else {
      const catRes = await db.execute({
        sql: 'SELECT kind FROM categories WHERE id = ? AND user_id = ?',
        args: [rawCid, user.id],
      })
      const kind = catRes.rows[0]?.kind ? String(catRes.rows[0].kind) : null
      if (!kind) throw AppError.badRequest('Kategori tidak ditemukan')
      if (kind !== txType) throw AppError.badRequest('Tipe kategori tidak cocok dengan tipe transaksi')
      categoryId = rawCid
    }
  }

  const occurredAt =
    req?.occurred_at && String(req.occurred_at).trim()
      ? validateIsoDate(String(req.occurred_at))
      : curDate
  let note = curNote
  if (req?.note !== undefined) {
    const t = String(req.note ?? '').trim()
    if ([...t].length > 500) throw AppError.badRequest('Catatan maksimal 500 karakter')
    note = t
  }
  let worthIt = curWorth
  if (req?.clear_worth_it) {
    worthIt = null
  } else if (req?.worth_it !== undefined) {
    const wl = String(req.worth_it ?? '').trim().toLowerCase()
    if (['worth', 'neutral', 'regret'].includes(wl)) worthIt = wl
  }

  let toAmountMinor: number | null = null
  if (txType === 'transfer') {
    if (toAcctId) {
      const toRes = await db.execute({
        sql: 'SELECT currency FROM accounts WHERE id = ? AND user_id = ?',
        args: [toAcctId, user.id],
      })
      const tc = toRes.rows[0]?.currency ? String(toRes.rows[0].currency) : null
      if (tc) {
        toAmountMinor =
          tc === currency ? amount : (await convertToBaseForUser(db, user.id, amount, currency, tc))[1]
      } else {
        toAmountMinor = curToAmt
      }
    } else {
      toAmountMinor = curToAmt
    }
  }

  const [fxRate, baseAmt] = await convertToBaseForUser(db, user.id, amount, currency, user.base_currency)
  await db.execute({
    sql: `UPDATE transactions
          SET amount_minor = ?, currency = ?, account_id = ?, category_id = ?,
              to_amount_minor = ?, occurred_at = ?, note = ?, worth_it = ?,
              fx_rate_to_base = ?, base_amount_minor = ?
          WHERE id = ? AND user_id = ?`,
    args: [amount, currency, accountId, categoryId, toAmountMinor, occurredAt, note, worthIt, fxRate, baseAmt, id, user.id],
  })
  return c.json({ ok: true })
}

export async function removeTransaction(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const id = c.req.param('id') ?? ''
  const del = await db.execute({
    sql: 'DELETE FROM transactions WHERE id = ? AND user_id = ?',
    args: [id, user.id],
  })
  if (del.rowsAffected === 0) throw AppError.notFound('Transaksi tidak ditemukan')
  return c.json({ deleted: true })
}
