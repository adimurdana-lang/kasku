import type { DbExecutor } from './db.js'
import { AppError } from './error.js'

export const SUPPORTED_CURRENCIES = ['IDR', 'USD', 'SGD', 'EUR', 'MYR', 'JPY', 'GBP', 'AUD'] as const
export const MAX_AMOUNT_MINOR = 1_000_000_000_000_000

export function todayIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function currentMonthIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function nowUnix(): number {
  return Math.floor(Date.now() / 1000)
}

export function validateCurrency(code: string): string {
  const norm = code.trim().toUpperCase()
  if ((SUPPORTED_CURRENCIES as readonly string[]).includes(norm)) {
    return norm
  }
  throw AppError.badRequest(`Mata uang tidak didukung: ${norm}. Pilihan: ${SUPPORTED_CURRENCIES.join(', ')}`)
}

export function validateIsoDate(raw: string): string {
  const s = raw.trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    throw AppError.badRequest('Format tanggal harus YYYY-MM-DD')
  }
  const [y, m, d] = s.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) {
    throw AppError.badRequest('Tanggal tidak valid (format YYYY-MM-DD)')
  }
  return s
}

export function validateIsoMonth(raw: string): string {
  const s = raw.trim()
  if (!/^\d{4}-\d{2}$/.test(s)) {
    throw AppError.badRequest('Format bulan harus YYYY-MM')
  }
  const [y, m] = s.split('-').map(Number)
  if (y < 1900 || y > 2200 || m < 1 || m > 12) {
    throw AppError.badRequest('Bulan tidak valid (format YYYY-MM)')
  }
  return s
}

export function validateHexColor(raw: string): string {
  const s = raw.trim()
  if (/^#[0-9a-fA-F]{6}$/.test(s)) {
    return s.toUpperCase()
  }
  throw AppError.badRequest('Format warna harus hex (#RRGGBB)')
}

export function validateAmountBound(amountMinor: number): number {
  if (!Number.isFinite(amountMinor) || !Number.isInteger(amountMinor) || Math.abs(amountMinor) > MAX_AMOUNT_MINOR) {
    throw AppError.badRequest('Nominal melewati batas yang diizinkan')
  }
  return amountMinor
}

export function currencyDecimals(code: string): number {
  const norm = code.trim().toUpperCase()
  return norm === 'IDR' || norm === 'JPY' || norm === 'KRW' ? 0 : 2
}

export function prevMonthStr(month: string): string {
  const [y, m] = month.split('-').map(Number)
  if (!y || !m) return currentMonthIso()
  if (m === 1) return `${String(y - 1).padStart(4, '0')}-12`
  return `${String(y).padStart(4, '0')}-${String(m - 1).padStart(2, '0')}`
}

export function statusFor(limit: number, spent: number): [number, 'safe' | 'warn' | 'over'] {
  if (limit <= 0) {
    return spent > 0 ? [100.0, 'over'] : [0.0, 'safe']
  }
  const pct = (spent / limit) * 100.0
  const status = pct > 100.0 ? 'over' : pct >= 80.0 ? 'warn' : 'safe'
  return [pct, status]
}

async function queryRateTable(
  exec: DbExecutor,
  userId: string | null,
  from: string,
  to: string,
): Promise<number | null> {
  if (userId) {
    const ur = await exec.execute({
      sql: 'SELECT rate FROM user_exchange_rates WHERE user_id = ? AND base_currency = ? AND quote_currency = ?',
      args: [userId, from, to],
    })
    const v = ur.rows[0]?.rate
    if (v !== undefined && v !== null) {
      const n = Number(v)
      if (Number.isFinite(n) && n > 0) return n
    }
  }
  const gr = await exec.execute({
    sql: 'SELECT rate FROM exchange_rates WHERE base_currency = ? AND quote_currency = ?',
    args: [from, to],
  })
  const gv = gr.rows[0]?.rate
  if (gv !== undefined && gv !== null) {
    const n = Number(gv)
    if (Number.isFinite(n) && n > 0) return n
  }
  return null
}

export async function lookupFxRateForUser(
  exec: DbExecutor,
  userId: string | null,
  fromCurrency: string,
  toCurrency: string,
): Promise<number> {
  const from = fromCurrency.trim().toUpperCase()
  const to = toCurrency.trim().toUpperCase()
  if (from === to) return 1.0

  const direct = await queryRateTable(exec, userId, from, to)
  if (direct !== null) return direct

  const inverse = await queryRateTable(exec, userId, to, from)
  if (inverse !== null) return 1.0 / inverse

  if (from !== 'IDR' && to !== 'IDR') {
    const fromIdr = await lookupFxRateForUser(exec, userId, from, 'IDR')
    const idrTo = await lookupFxRateForUser(exec, userId, 'IDR', to)
    if (fromIdr > 0 && idrTo > 0) return fromIdr * idrTo
  }

  return 1.0
}

export function convertMinorWithRate(
  amountMinor: number,
  fromCurrency: string,
  baseCurrency: string,
  rate: number,
): number {
  if (fromCurrency.toUpperCase() === baseCurrency.toUpperCase()) {
    return amountMinor
  }
  const fromScale = 10 ** currencyDecimals(fromCurrency)
  const baseScale = 10 ** currencyDecimals(baseCurrency)
  const major = amountMinor / fromScale
  const baseMajor = major * rate
  return Math.round(baseMajor * baseScale)
}

export async function convertToBaseForUser(
  exec: DbExecutor,
  userId: string,
  amountMinor: number,
  fromCurrency: string,
  baseCurrency: string,
): Promise<[number, number]> {
  const rate = await lookupFxRateForUser(exec, userId, fromCurrency, baseCurrency)
  const converted = convertMinorWithRate(amountMinor, fromCurrency, baseCurrency, rate)
  return [rate, converted]
}

export async function computeAccountBalances(
  exec: DbExecutor,
  userId: string,
): Promise<Map<string, number>> {
  const balances = new Map<string, number>()

  const accts = await exec.execute({
    sql: 'SELECT id, initial_balance_minor FROM accounts WHERE user_id = ?',
    args: [userId],
  })
  for (const r of accts.rows) {
    balances.set(String(r.id), Number(r.initial_balance_minor ?? 0))
  }

  const outRes = await exec.execute({
    sql: `SELECT account_id,
            SUM(CASE
              WHEN type = 'income' THEN amount_minor
              WHEN type = 'expense' THEN -amount_minor
              WHEN type = 'transfer' THEN -amount_minor
              WHEN type = 'adjustment' THEN amount_minor
              ELSE 0
            END) AS delta
          FROM transactions
          WHERE user_id = ?
          GROUP BY account_id`,
    args: [userId],
  })
  for (const r of outRes.rows) {
    const id = String(r.account_id)
    const delta = Number(r.delta ?? 0)
    balances.set(id, (balances.get(id) ?? 0) + delta)
  }

  const inRes = await exec.execute({
    sql: `SELECT to_account_id,
            SUM(COALESCE(to_amount_minor, amount_minor)) AS delta
          FROM transactions
          WHERE user_id = ? AND type = 'transfer' AND to_account_id IS NOT NULL
          GROUP BY to_account_id`,
    args: [userId],
  })
  for (const r of inRes.rows) {
    const id = String(r.to_account_id)
    const delta = Number(r.delta ?? 0)
    balances.set(id, (balances.get(id) ?? 0) + delta)
  }

  return balances
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) return 30
  return 31
}

export function formatMoneySimple(amountMinor: number, currency: string): string {
  const neg = amountMinor < 0
  const abs = Math.abs(Math.round(amountMinor))
  const code = currency.toUpperCase()
  if (code === 'IDR' || code === 'JPY' || code === 'KRW') {
    const s = String(abs).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
    const sym = code === 'IDR' ? 'Rp ' : '¥'
    return neg ? `-${sym}${s}` : `${sym}${s}`
  }
  const major = Math.floor(abs / 100)
  const majorFormatted = String(major).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  const cents = String(abs % 100).padStart(2, '0')
  return neg ? `-${code} ${majorFormatted}.${cents}` : `${code} ${majorFormatted}.${cents}`
}
