import crypto from 'node:crypto'
import type { Context } from 'hono'
import type { InStatement } from '@libsql/client'
import type { DbClient } from '../db.js'
import { ensureNamedCategory } from '../db.js'
import type { AuthUser } from '../auth.js'
import { requireAuth } from '../auth.js'
import { AppError } from '../error.js'
import {
  computeAccountBalances,
  convertToBaseForUser,
  daysInMonth,
  nowUnix,
  todayIso,
  validateAmountBound,
  validateCurrency,
  validateIsoDate,
} from '../money.js'

const VALID_ACCOUNT_TYPES = ['cash', 'bank', 'ewallet', 'savings']
export const VALID_INTEREST_PAYOUTS = ['none', 'daily', 'monthly'] as const
export const VALID_INTEREST_TAX_MODES = ['auto_id', 'exempt', 'tax_20'] as const

type InterestPayout = (typeof VALID_INTEREST_PAYOUTS)[number]
type InterestTaxMode = (typeof VALID_INTEREST_TAX_MODES)[number]

function addDaysIso(iso: string, delta: number): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + delta))
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
}

function nextMonthYm(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  if (m === 12) return `${y + 1}-01`
  return `${y}-${String(m + 1).padStart(2, '0')}`
}

function endOfMonthIso(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  return `${ym}-${String(daysInMonth(y, m)).padStart(2, '0')}`
}

function normalizeInterestPayout(raw: unknown): InterestPayout {
  const v = String(raw ?? 'none').trim().toLowerCase()
  return (VALID_INTEREST_PAYOUTS as readonly string[]).includes(v) ? (v as InterestPayout) : 'none'
}

function normalizeInterestTaxMode(raw: unknown): InterestTaxMode {
  const v = String(raw ?? 'auto_id').trim().toLowerCase()
  return (VALID_INTEREST_TAX_MODES as readonly string[]).includes(v) ? (v as InterestTaxMode) : 'auto_id'
}

function validateInterestRate(raw: unknown): number {
  if (raw === undefined || raw === null || raw === '') return 0
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 0 || n > 50) {
    throw AppError.badRequest('Suku bunga tahunan harus antara 0% sampai 50% p.a.')
  }
  return Math.round(n * 1000) / 1000
}

export function resolveInterestTaxRate(
  balanceMinor: number,
  currency: string,
  taxMode: string,
): number {
  if (taxMode === 'exempt') return 0
  if (taxMode === 'tax_20') return 0.2
  // Indonesia bank tax rule: 0% for total savings <= Rp7.500.000, 20% PPh Final above
  return currency.toUpperCase() === 'IDR' && balanceMinor > 7_500_000 ? 0.2 : 0
}

export function computeDailyInterestMinor(
  balanceMinor: number,
  ratePa: number,
  currency: string,
  taxMode: string,
): number {
  if (balanceMinor <= 0 || ratePa <= 0) return 0
  const taxRate = resolveInterestTaxRate(balanceMinor, currency, taxMode)
  return Math.floor(((balanceMinor * (ratePa / 100)) / 365) * (1 - taxRate))
}

export function computeEstimatedMonthlyInterestMinor(
  balanceMinor: number,
  ratePa: number,
  currency: string,
  payout: string,
  taxMode: string,
): number {
  if (balanceMinor <= 0 || ratePa <= 0 || payout === 'none') return 0
  if (payout === 'daily') {
    let bal = balanceMinor
    let sum = 0
    for (let i = 0; i < 30; i++) {
      const earned = computeDailyInterestMinor(bal, ratePa, currency, taxMode)
      sum += earned
      bal += earned
    }
    return sum
  }
  const taxRate = resolveInterestTaxRate(balanceMinor, currency, taxMode)
  return Math.floor(((balanceMinor * (ratePa / 100)) / 12) * (1 - taxRate))
}

export async function accrueUserAccountInterest(
  db: DbClient,
  user: AuthUser,
  asOfDate?: string,
): Promise<{ posted_count: number; total_posted_base_minor: number }> {
  const res = await db.execute({
    sql: `SELECT id, name, currency, initial_balance_minor, interest_rate_pa,
                 interest_payout, interest_tax_mode, last_interest_date
          FROM accounts
          WHERE user_id = ? AND is_archived = 0
            AND interest_rate_pa > 0
            AND interest_payout IN ('daily', 'monthly')`,
    args: [user.id],
  })
  if (res.rows.length === 0) {
    return { posted_count: 0, total_posted_base_minor: 0 }
  }

  const refToday = asOfDate && asOfDate.trim() ? validateIsoDate(asOfDate.trim()) : todayIso()
  const yesterday = addDaysIso(refToday, -1)
  const balances = await computeAccountBalances(db, user.id)
  const catId = await ensureNamedCategory(db, user.id, {
    name: 'Bunga Bank',
    kind: 'income',
    bucket: null,
    color: '#0F766E',
    icon: 'trending-up',
  })

  const stmts: InStatement[] = []
  let postedCount = 0
  let totalPostedBase = 0
  const now = nowUnix()

  for (const r of res.rows) {
    const acctId = String(r.id)
    const acctName = String(r.name)
    const currency = String(r.currency)
    const ratePa = Number(r.interest_rate_pa ?? 0)
    const payout = normalizeInterestPayout(r.interest_payout)
    const taxMode = normalizeInterestTaxMode(r.interest_tax_mode)
    const lastDate = r.last_interest_date ? String(r.last_interest_date) : null
    if (!lastDate) {
      stmts.push({
        sql: 'UPDATE accounts SET last_interest_date = ? WHERE id = ? AND user_id = ?',
        args: [refToday, acctId, user.id],
      })
      continue
    }

    let runningBal = balances.get(acctId) ?? Number(r.initial_balance_minor ?? 0)
    const [fxRate] = await convertToBaseForUser(db, user.id, 1, currency, user.base_currency)

    if (payout === 'daily' && lastDate < yesterday) {
      let cursor = addDaysIso(lastDate, 1)
      let latestProcessed = lastDate
      let daysRun = 0
      while (cursor <= yesterday && daysRun < 90) {
        const earned = computeDailyInterestMinor(runningBal, ratePa, currency, taxMode)
        if (earned > 0) {
          const [, baseEarned] = await convertToBaseForUser(db, user.id, earned, currency, user.base_currency)
          const taxTag = resolveInterestTaxRate(runningBal, currency, taxMode) > 0 ? ' setelah pajak 20%' : ' bebas pajak'
          stmts.push({
            sql: `INSERT OR IGNORE INTO transactions (
                    id, user_id, type, account_id, category_id, amount_minor, currency,
                    fx_rate_to_base, base_amount_minor, occurred_at, note, source, import_hash, created_at
                  ) VALUES (?, ?, 'income', ?, ?, ?, ?, ?, ?, ?, ?, 'interest', ?, ?)`,
            args: [
              crypto.randomUUID(),
              user.id,
              acctId,
              catId,
              earned,
              currency,
              fxRate,
              baseEarned,
              cursor,
              `Bunga harian ${acctName} (${ratePa}% p.a.${taxTag})`,
              `interest:${acctId}:${cursor}`,
              now,
            ],
          })
          runningBal += earned
          postedCount++
          totalPostedBase += baseEarned
        }
        latestProcessed = cursor
        cursor = addDaysIso(cursor, 1)
        daysRun++
      }
      if (latestProcessed !== lastDate) {
        stmts.push({
          sql: 'UPDATE accounts SET last_interest_date = ? WHERE id = ? AND user_id = ?',
          args: [latestProcessed, acctId, user.id],
        })
      }
    } else if (payout === 'monthly') {
      const refMonth = refToday.slice(0, 7)
      let cursorYm = nextMonthYm(lastDate.slice(0, 7))
      let latestDate = lastDate
      let monthsRun = 0
      while (cursorYm < refMonth && monthsRun < 12) {
        const taxRate = resolveInterestTaxRate(runningBal, currency, taxMode)
        const earned = Math.floor(((runningBal * (ratePa / 100)) / 12) * (1 - taxRate))
        const postDate = endOfMonthIso(cursorYm)
        if (earned > 0) {
          const [, baseEarned] = await convertToBaseForUser(db, user.id, earned, currency, user.base_currency)
          const taxTag = taxRate > 0 ? ' setelah pajak 20%' : ' bebas pajak'
          stmts.push({
            sql: `INSERT OR IGNORE INTO transactions (
                    id, user_id, type, account_id, category_id, amount_minor, currency,
                    fx_rate_to_base, base_amount_minor, occurred_at, note, source, import_hash, created_at
                  ) VALUES (?, ?, 'income', ?, ?, ?, ?, ?, ?, ?, ?, 'interest', ?, ?)`,
            args: [
              crypto.randomUUID(),
              user.id,
              acctId,
              catId,
              earned,
              currency,
              fxRate,
              baseEarned,
              postDate,
              `Bunga bulanan ${acctName} (${ratePa}% p.a.${taxTag})`,
              `interest:${acctId}:${cursorYm}`,
              now,
            ],
          })
          runningBal += earned
          postedCount++
          totalPostedBase += baseEarned
        }
        latestDate = postDate
        cursorYm = nextMonthYm(cursorYm)
        monthsRun++
      }
      if (latestDate !== lastDate) {
        stmts.push({
          sql: 'UPDATE accounts SET last_interest_date = ? WHERE id = ? AND user_id = ?',
          args: [latestDate, acctId, user.id],
        })
      }
    }
  }

  if (stmts.length > 0) {
    await db.batch(stmts, 'write')
  }
  return { posted_count: postedCount, total_posted_base_minor: totalPostedBase }
}

export async function triggerAccrueInterest(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const req = await c.req.json().catch(() => ({}))
  let asOfDate: string | undefined
  if (req?.as_of_date !== undefined && String(req.as_of_date).trim() !== '') {
    asOfDate = validateIsoDate(String(req.as_of_date).trim())
    if (asOfDate > todayIso()) {
      throw AppError.badRequest('Tanggal hitung bunga tidak boleh di masa depan.')
    }
  }
  const result = await accrueUserAccountInterest(db, user, asOfDate)
  return c.json({ ok: true, ...result })
}

export async function listAccounts(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  if (!user.is_demo) {
    await accrueUserAccountInterest(db, user)
  }
  const balances = await computeAccountBalances(db, user.id)
  const res = await db.execute({
    sql: `SELECT id, name, type, currency, initial_balance_minor, is_archived,
                 interest_rate_pa, interest_payout, interest_tax_mode, last_interest_date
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
    const ratePa = Number(r.interest_rate_pa ?? 0)
    const payout = normalizeInterestPayout(r.interest_payout)
    const taxMode = normalizeInterestTaxMode(r.interest_tax_mode)
    const lastInterestDate = r.last_interest_date ? String(r.last_interest_date) : null
    const estDaily =
      !isArchived && ratePa > 0 && payout !== 'none'
        ? computeDailyInterestMinor(balanceMinor, ratePa, currency, taxMode)
        : 0
    const estMonthly =
      !isArchived && ratePa > 0 && payout !== 'none'
        ? computeEstimatedMonthlyInterestMinor(balanceMinor, ratePa, currency, payout, taxMode)
        : 0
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
      interest_rate_pa: ratePa,
      interest_payout: payout,
      interest_tax_mode: taxMode,
      last_interest_date: lastInterestDate,
      est_daily_interest_minor: estDaily,
      est_monthly_interest_minor: estMonthly,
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
  const ratePa = validateInterestRate(req?.interest_rate_pa)
  const payout = ratePa > 0 ? normalizeInterestPayout(req?.interest_payout || 'daily') : 'none'
  const taxMode = normalizeInterestTaxMode(req?.interest_tax_mode || 'auto_id')
  const lastInterestDate = ratePa > 0 && payout !== 'none' ? todayIso() : null
  const id = crypto.randomUUID()
  const now = nowUnix()

  await db.execute({
    sql: `INSERT INTO accounts (
            id, user_id, name, type, currency, initial_balance_minor, is_archived,
            interest_rate_pa, interest_payout, interest_tax_mode, last_interest_date, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`,
    args: [id, user.id, name, acctType, currency, initial, ratePa, payout, taxMode, lastInterestDate, now],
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
        interest_rate_pa: ratePa,
        interest_payout: payout,
        interest_tax_mode: taxMode,
        last_interest_date: lastInterestDate,
        est_daily_interest_minor:
          ratePa > 0 && payout !== 'none' ? computeDailyInterestMinor(initial, ratePa, currency, taxMode) : 0,
        est_monthly_interest_minor:
          ratePa > 0 && payout !== 'none'
            ? computeEstimatedMonthlyInterestMinor(initial, ratePa, currency, payout, taxMode)
            : 0,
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
    sql: `SELECT name, type, is_archived, interest_rate_pa, interest_payout, interest_tax_mode, last_interest_date
          FROM accounts WHERE id = ? AND user_id = ?`,
    args: [id, user.id],
  })
  const row = ex.rows[0]
  if (!row) throw AppError.notFound('Dompet tidak ditemukan')

  const curName = String(row.name)
  const curType = String(row.type)
  const curArch = Number(row.is_archived ?? 0)
  const curRate = Number(row.interest_rate_pa ?? 0)
  const curPayout = normalizeInterestPayout(row.interest_payout)
  const curTax = normalizeInterestTaxMode(row.interest_tax_mode)
  const curLastDate = row.last_interest_date ? String(row.last_interest_date) : null

  const rawName = req?.name !== undefined ? String(req.name).trim() : ''
  const name = rawName && [...rawName].length <= 80 ? rawName : curName
  const rawType = req?.type !== undefined ? String(req.type).trim().toLowerCase() : ''
  const acctType = VALID_ACCOUNT_TYPES.includes(rawType) ? rawType : curType
  const isArchived = req?.is_archived !== undefined ? (req.is_archived ? 1 : 0) : curArch

  const ratePa = req?.interest_rate_pa !== undefined ? validateInterestRate(req.interest_rate_pa) : curRate
  let payout = req?.interest_payout !== undefined ? normalizeInterestPayout(req.interest_payout) : curPayout
  if (ratePa <= 0) payout = 'none'
  const taxMode = req?.interest_tax_mode !== undefined ? normalizeInterestTaxMode(req.interest_tax_mode) : curTax
  const lastInterestDate =
    req?.last_interest_date !== undefined
      ? req.last_interest_date
        ? validateIsoDate(String(req.last_interest_date))
        : null
      : ratePa > 0 && payout !== 'none'
      ? curLastDate || todayIso()
      : curLastDate

  await db.execute({
    sql: `UPDATE accounts
          SET name = ?, type = ?, is_archived = ?,
              interest_rate_pa = ?, interest_payout = ?, interest_tax_mode = ?, last_interest_date = ?
          WHERE id = ? AND user_id = ?`,
    args: [name, acctType, isArchived, ratePa, payout, taxMode, lastInterestDate, id, user.id],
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
