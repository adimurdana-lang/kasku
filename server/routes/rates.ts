import type { Context } from 'hono'
import type { DbClient } from '../db.js'
import { checkRateLimit, requireAuth } from '../auth.js'
import { AppError } from '../error.js'
import { nowUnix, SUPPORTED_CURRENCIES, validateCurrency } from '../money.js'

const fxSyncLast = new Map<string, number>()

export async function listRates(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const map = new Map<string, { base_currency: string; quote_currency: string; rate: number; source: string; updated_at: number }>()

  const [gRes, uRes] = await Promise.all([
    db.execute("SELECT base_currency, quote_currency, rate, source, updated_at FROM exchange_rates WHERE quote_currency = 'IDR' OR base_currency = 'IDR'"),
    db.execute({
      sql: 'SELECT base_currency, quote_currency, rate, updated_at FROM user_exchange_rates WHERE user_id = ?',
      args: [user.id],
    }),
  ])

  for (const r of gRes.rows) {
    const b = String(r.base_currency)
    const q = String(r.quote_currency)
    map.set(`${b}:${q}`, {
      base_currency: b,
      quote_currency: q,
      rate: Number(r.rate),
      source: String(r.source),
      updated_at: Number(r.updated_at ?? 0),
    })
  }
  for (const r of uRes.rows) {
    const b = String(r.base_currency)
    const q = String(r.quote_currency)
    map.set(`${b}:${q}`, {
      base_currency: b,
      quote_currency: q,
      rate: Number(r.rate),
      source: 'manual',
      updated_at: Number(r.updated_at ?? 0),
    })
  }

  const rates = [...map.values()].sort(
    (a, b) => a.base_currency.localeCompare(b.base_currency) || a.quote_currency.localeCompare(b.quote_currency),
  )
  return c.json({ rates })
}

export async function upsertRate(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const req = await c.req.json().catch(() => ({}))
  const base = validateCurrency(String(req?.base_currency ?? ''))
  const quote = validateCurrency(String(req?.quote_currency ?? ''))
  if (base === quote) throw AppError.badRequest('Mata uang asal dan tujuan harus berbeda')
  const rate = Number(req?.rate)
  if (!Number.isFinite(rate) || rate <= 0 || rate >= 1_000_000_000) {
    throw AppError.badRequest('Nilai kurs tidak valid')
  }
  const now = nowUnix()
  await db.batch(
    [
      {
        sql: `INSERT INTO user_exchange_rates (user_id, base_currency, quote_currency, rate, updated_at)
              VALUES (?, ?, ?, ?, ?)
              ON CONFLICT(user_id, base_currency, quote_currency)
              DO UPDATE SET rate = excluded.rate, updated_at = excluded.updated_at`,
        args: [user.id, base, quote, rate, now],
      },
      {
        sql: `INSERT INTO user_exchange_rates (user_id, base_currency, quote_currency, rate, updated_at)
              VALUES (?, ?, ?, ?, ?)
              ON CONFLICT(user_id, base_currency, quote_currency)
              DO UPDATE SET rate = excluded.rate, updated_at = excluded.updated_at`,
        args: [user.id, quote, base, 1 / rate, now],
      },
    ],
    'write',
  )
  return c.json({ ok: true })
}

export async function syncRates(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  await checkRateLimit(db, `fx:${user.id}`, 300, 5)
  const base = validateCurrency(user.base_currency)
  const now = nowUnix()

  const lastTs = fxSyncLast.get(base) ?? 0
  if (now - lastTs < 60) {
    throw AppError.tooManyRequests('Kurs baru saja diperbarui. Tunggu 1 menit sebelum sinkronisasi ulang.')
  }

  let body: { rates?: Record<string, number> }
  try {
    const resp = await fetch(`https://open.er-api.com/v6/latest/${base}`, {
      redirect: 'error',
      signal: AbortSignal.timeout(8_000),
    })
    if (!resp.ok) {
      throw AppError.badRequest('Layanan kurs online sedang tidak tersedia.')
    }
    const text = await resp.text()
    if (text.length > 256 * 1024) {
      throw AppError.badRequest('Respons kurs online terlalu besar.')
    }
    body = JSON.parse(text)
  } catch (err) {
    if (err instanceof AppError) throw err
    throw AppError.badRequest('Gagal mengambil kurs online. Coba lagi nanti.')
  }

  const ratesObj = body?.rates
  if (!ratesObj || typeof ratesObj !== 'object') {
    throw AppError.badRequest('Data kurs tidak tersedia dari API')
  }

  const stmts = []
  let updated = 0
  for (const code of SUPPORTED_CURRENCIES) {
    const r = Number(ratesObj[code])
    if (Number.isFinite(r) && r > 0 && r < 1_000_000_000) {
      stmts.push({
        sql: `INSERT INTO exchange_rates (base_currency, quote_currency, rate, source, updated_at)
              VALUES (?, ?, ?, 'api', ?)
              ON CONFLICT(base_currency, quote_currency)
              DO UPDATE SET rate = excluded.rate, source = 'api', updated_at = excluded.updated_at`,
        args: [base, code, r, now],
      })
      if (code !== base) {
        stmts.push({
          sql: `INSERT INTO exchange_rates (base_currency, quote_currency, rate, source, updated_at)
                VALUES (?, ?, ?, 'api', ?)
                ON CONFLICT(base_currency, quote_currency)
                DO UPDATE SET rate = excluded.rate, source = 'api', updated_at = excluded.updated_at`,
          args: [code, base, 1 / r, now],
        })
      }
      updated++
    }
  }
  if (stmts.length > 0) {
    await db.batch(stmts, 'write')
  }
  fxSyncLast.set(base, now)
  return c.json({ ok: true, base, updated })
}
