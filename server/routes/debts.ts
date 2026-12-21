import crypto from 'node:crypto'
import type { Context } from 'hono'
import type { DbClient } from '../db.js'
import type { AuthUser } from '../auth.js'
import { checkRateLimit, requireAuth } from '../auth.js'
import { AppError } from '../error.js'
import {
  computeAccountBalances,
  convertToBaseForUser,
  currentMonthIso,
  nowUnix,
  todayIso,
  validateAmountBound,
  validateCurrency,
  validateIsoDate,
} from '../money.js'
import { extractGeminiText, GEMINI_MODELS, resolveGeminiKey } from './ai.js'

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
  const res = await db.execute({
    sql: `SELECT id, name, lender, kind, principal_minor, remaining_minor,
                 monthly_installment_minor, interest_rate_pct, currency, due_date,
                 note, status, created_at
          FROM debts
          WHERE user_id = ?
          ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END,
                   remaining_minor DESC,
                   created_at DESC`,
    args: [user.id],
  })

  const debts = []
  let totalRemaining = 0
  let totalMonthly = 0
  let paylaterMonthly = 0

  for (const r of res.rows) {
    const remaining = Number(r.remaining_minor ?? 0)
    const monthly = Number(r.monthly_installment_minor ?? 0)
    const currency = String(r.currency)
    const kind = String(r.kind)
    const status = String(r.status)
    const [, baseRem] = await convertToBaseForUser(db, user.id, remaining, currency, user.base_currency)
    const [, baseMo] = await convertToBaseForUser(db, user.id, monthly, currency, user.base_currency)
    if (status === 'active') {
      totalRemaining += baseRem
      totalMonthly += baseMo
      if (kind === 'paylater') paylaterMonthly += baseMo
    }
    debts.push({
      id: String(r.id),
      name: String(r.name),
      lender: String(r.lender),
      kind,
      principal_minor: Number(r.principal_minor ?? 0),
      remaining_minor: remaining,
      monthly_installment_minor: monthly,
      interest_rate_pct: Number(r.interest_rate_pct ?? 0),
      currency,
      base_remaining_minor: baseRem,
      base_monthly_installment_minor: baseMo,
      due_date: r.due_date !== null && r.due_date !== undefined ? String(r.due_date) : null,
      note: String(r.note ?? ''),
      status,
      created_at: Number(r.created_at ?? 0),
    })
  }

  const incomeBasis = await computeIncomeBasis(db, user)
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
  const principal = validateAmountBound(Math.trunc(Number(req?.principal_minor ?? 0)))
  if (principal <= 0) throw AppError.badRequest('Total pokok utang harus lebih dari 0.')
  let monthly = principal
  if (req?.monthly_installment_minor !== undefined && req?.monthly_installment_minor !== null) {
    const v = Math.trunc(Number(req.monthly_installment_minor))
    if (v < 0) throw AppError.badRequest('Cicilan bulanan tidak boleh negatif.')
    monthly = validateAmountBound(v)
  }
  const rate = Number(req?.interest_rate_pct ?? 0)
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    throw AppError.badRequest('Bunga harus antara 0% sampai 100%.')
  }
  const currency = validateCurrency(String(req?.currency || user.base_currency))
  const dueDate =
    req?.due_date && String(req.due_date).trim() ? validateIsoDate(String(req.due_date)) : null
  const note = [...String(req?.note ?? '').trim()].slice(0, 300).join('')
  const id = crypto.randomUUID()

  await db.execute({
    sql: `INSERT INTO debts (
            id, user_id, name, lender, kind, principal_minor, remaining_minor,
            monthly_installment_minor, interest_rate_pct, currency, due_date, note, status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
    args: [id, user.id, name, lender, kind, principal, principal, monthly, rate, currency, dueDate, note, nowUnix()],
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
    sql: 'SELECT name, lender, remaining_minor, currency, status FROM debts WHERE id = ? AND user_id = ?',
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

  const catRes = await db.execute({
    sql: "SELECT id FROM categories WHERE user_id = ? AND kind = 'expense' AND bucket = 'needs' AND is_archived = 0 LIMIT 1",
    args: [user.id],
  })
  const catId = catRes.rows[0]?.id ? String(catRes.rows[0].id) : null
  const currency = String(row.currency)
  const [fxRate, baseAmt] = await convertToBaseForUser(db, user.id, payAmt, currency, user.base_currency)
  const newRemaining = Math.max(0, remaining - payAmt)
  const newStatus = newRemaining === 0 ? 'paid' : 'active'
  const noteTxt =
    req?.note && String(req.note).trim()
      ? String(req.note).trim()
      : `Bayar cicilan ${String(row.name)} (${String(row.lender)})`
  const txId = crypto.randomUUID()

  await db.batch(
    [
      {
        sql: `INSERT INTO transactions (id, user_id, type, account_id, category_id, amount_minor, currency, fx_rate_to_base, base_amount_minor, occurred_at, note, source, created_at)
              VALUES (?, ?, 'expense', ?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?)`,
        args: [txId, user.id, accountId, catId, payAmt, currency, fxRate, baseAmt, occurredAt, noteTxt, nowUnix()],
      },
      {
        sql: 'UPDATE debts SET remaining_minor = ?, status = ? WHERE id = ? AND user_id = ?',
        args: [newRemaining, newStatus, id, user.id],
      },
    ],
    'write',
  )

  return c.json({ ok: true, transaction_id: txId, remaining_minor: newRemaining, status: newStatus })
}

export async function analyzeDebts(
  c: Context,
  db: DbClient,
  env: Record<string, string | undefined>,
) {
  const user = await requireAuth(c, db)
  await checkRateLimit(db, `debt_ai:${user.id}`, 300, 15)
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
          return c.json({ engine: 'gemini', model, analysis: parsed })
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

  return c.json({ engine: 'local', analysis: fallback })
}
