import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { createClient, type Client, type InArgs, type InStatement, type InValue, type Row } from '@libsql/client'

export type DbClient = Client

export interface DbExecutor {
  execute(stmt: InStatement | { sql: string; args?: InArgs }): Promise<{ rows: Row[]; rowsAffected: number }>
  batch?(stmts: Array<InStatement | [string, InArgs?]>): Promise<unknown>
}

export function resolveDbUrl(env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env): string {
  const raw = env.TURSO_DATABASE_URL?.trim() || env.DATABASE_URL?.trim() || ''
  if (raw) return raw
  return 'file:data/kasku.db'
}

export function createDbClient(
  url?: string,
  authToken?: string,
  env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env,
): DbClient {
  const resolvedUrl = url?.trim() || resolveDbUrl(env)
  if (resolvedUrl.startsWith('file:')) {
    const filePath = resolvedUrl.slice(5)
    if (filePath && filePath !== ':memory:') {
      const dir = path.dirname(filePath)
      if (dir && dir !== '.') {
        fs.mkdirSync(dir, { recursive: true })
      }
    }
  }
  const token = authToken?.trim() || env.TURSO_AUTH_TOKEN?.trim() || undefined
  return createClient({
    url: resolvedUrl,
    authToken: token,
  })
}

export async function initDatabase(client: DbClient, dbUrl?: string): Promise<void> {
  const effectiveUrl = dbUrl ?? resolveDbUrl()
  const isLocalFile = effectiveUrl.startsWith('file:') && effectiveUrl !== 'file::memory:'
  await client.execute('PRAGMA foreign_keys = ON')
  if (isLocalFile) {
    await client.execute('PRAGMA journal_mode = WAL').catch(() => {})
    await client.execute('PRAGMA busy_timeout = 5000').catch(() => {})
    await client.execute('PRAGMA secure_delete = ON').catch(() => {})
    await client.execute('PRAGMA synchronous = NORMAL').catch(() => {})
  }

  const schemaStatements = [
    `CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      base_currency TEXT NOT NULL DEFAULT 'IDR',
      cooling_threshold_minor INTEGER NOT NULL DEFAULT 100000,
      created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT UNIQUE NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('cash','bank','ewallet','savings')),
      currency TEXT NOT NULL DEFAULT 'IDR',
      initial_balance_minor INTEGER NOT NULL DEFAULT 0,
      is_archived INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS exchange_rates (
      base_currency TEXT NOT NULL,
      quote_currency TEXT NOT NULL,
      rate REAL NOT NULL,
      source TEXT NOT NULL DEFAULT 'manual',
      updated_at INTEGER NOT NULL,
      PRIMARY KEY(base_currency, quote_currency)
    )`,
    `CREATE TABLE IF NOT EXISTS user_exchange_rates (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      base_currency TEXT NOT NULL,
      quote_currency TEXT NOT NULL,
      rate REAL NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY(user_id, base_currency, quote_currency)
    )`,
    `CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('income','expense')),
      bucket TEXT CHECK(bucket IN ('needs','education','hedon','savings') OR bucket IS NULL),
      color TEXT NOT NULL,
      icon TEXT NOT NULL,
      is_archived INTEGER NOT NULL DEFAULT 0
    )`,
    `CREATE TABLE IF NOT EXISTS monthly_budgets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      month TEXT NOT NULL,
      bucket TEXT NOT NULL CHECK(bucket IN ('needs','education','hedon','savings')),
      category_id TEXT REFERENCES categories(id) ON DELETE RESTRICT,
      limit_minor INTEGER NOT NULL,
      priority INTEGER NOT NULL DEFAULT 2
    )`,
    `CREATE TABLE IF NOT EXISTS recurring_rules (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
      category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
      name TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL,
      frequency TEXT NOT NULL CHECK(frequency IN ('weekly','monthly','yearly')),
      day_of_month INTEGER NOT NULL DEFAULT 1,
      next_due_date TEXT NOT NULL,
      is_essential INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK(type IN ('income','expense','transfer','adjustment')),
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
      to_account_id TEXT REFERENCES accounts(id) ON DELETE RESTRICT,
      category_id TEXT REFERENCES categories(id) ON DELETE RESTRICT,
      recurring_rule_id TEXT REFERENCES recurring_rules(id) ON DELETE SET NULL,
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL,
      to_amount_minor INTEGER,
      fx_rate_to_base REAL NOT NULL DEFAULT 1.0,
      base_amount_minor INTEGER NOT NULL,
      occurred_at TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'manual',
      import_hash TEXT,
      receipt_path TEXT,
      worth_it TEXT CHECK(worth_it IN ('worth','neutral','regret') OR worth_it IS NULL),
      created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS cooling_items (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'IDR',
      reason TEXT NOT NULL DEFAULT '',
      unlock_at INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'waiting' CHECK(status IN ('waiting','bought','skipped')),
      created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS user_ai_settings (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      gemini_api_key TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS invite_codes (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      label TEXT NOT NULL DEFAULT '',
      max_uses INTEGER NOT NULL DEFAULT 1,
      uses_count INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER,
      created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      revoked_at INTEGER
    )`,
    `CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id TEXT PRIMARY KEY,
      admin_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      action TEXT NOT NULL,
      target_user_id TEXT,
      detail TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS debts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      lender TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('paylater','personal','installment')),
      principal_minor INTEGER NOT NULL,
      remaining_minor INTEGER NOT NULL,
      monthly_installment_minor INTEGER NOT NULL DEFAULT 0,
      interest_rate_pct REAL NOT NULL DEFAULT 0.0,
      currency TEXT NOT NULL DEFAULT 'IDR',
      due_date TEXT,
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','paid')),
      created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS receivables (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      person_name TEXT NOT NULL,
      total_bill_minor INTEGER NOT NULL DEFAULT 0,
      amount_minor INTEGER NOT NULL,
      paid_minor INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'IDR',
      due_date TEXT,
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','partial','settled')),
      created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS debt_installments (
      id TEXT PRIMARY KEY,
      debt_id TEXT NOT NULL REFERENCES debts(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      installment_no INTEGER NOT NULL,
      due_date TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      paid_minor INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','partial','paid')),
      paid_at TEXT,
      created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS rate_limits (
      key TEXT PRIMARY KEY,
      window_start INTEGER NOT NULL,
      count INTEGER NOT NULL
    )`,
  ]

  await client.batch(schemaStatements, 'write')
  await migrateUsersTable(client)
  await migrateRecurringRulesTable(client)
  await migrateAccountsTable(client)
  await migrateSessionsTable(client)

  const indexStatements = [
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_budgets_bucket ON monthly_budgets(user_id, month, bucket) WHERE category_id IS NULL`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_budgets_cat ON monthly_budgets(user_id, month, category_id) WHERE category_id IS NOT NULL`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_tx_import_hash ON transactions(user_id, import_hash) WHERE import_hash IS NOT NULL`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub) WHERE google_sub IS NOT NULL`,
    `CREATE INDEX IF NOT EXISTS idx_tx_user_date ON transactions(user_id, occurred_at)`,
    `CREATE INDEX IF NOT EXISTS idx_tx_user_acct ON transactions(user_id, account_id)`,
    `CREATE INDEX IF NOT EXISTS idx_tx_user_to_acct ON transactions(user_id, to_account_id)`,
    `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_invite_codes_code ON invite_codes(code)`,
    `CREATE INDEX IF NOT EXISTS idx_debts_user ON debts(user_id, status)`,
    `CREATE INDEX IF NOT EXISTS idx_debt_inst_debt ON debt_installments(debt_id, installment_no)`,
    `CREATE INDEX IF NOT EXISTS idx_debt_inst_user_due ON debt_installments(user_id, status, due_date)`,
    `CREATE INDEX IF NOT EXISTS idx_receivables_user ON receivables(user_id, status)`,
    `CREATE INDEX IF NOT EXISTS idx_audit_created ON admin_audit_logs(created_at DESC)`,
  ]
  await client.batch(indexStatements, 'write')
  await seedExchangeRates(client)
}

async function migrateUsersTable(client: DbClient): Promise<void> {
  const info = await client.execute('PRAGMA table_info(users)')
  const existing = new Set(info.rows.map((r) => String(r.name)))
  const columns: [string, string][] = [
    ['is_admin', 'INTEGER NOT NULL DEFAULT 0'],
    ['onboarding_completed', 'INTEGER NOT NULL DEFAULT 1'],
    ['monthly_income_minor', 'INTEGER NOT NULL DEFAULT 0'],
    ['emergency_ratio_pct', 'INTEGER NOT NULL DEFAULT 60'],
    ['savings_goal_name', "TEXT NOT NULL DEFAULT ''"],
    ['savings_goal_target_minor', 'INTEGER NOT NULL DEFAULT 0'],
    ['savings_emergency_minor', 'INTEGER NOT NULL DEFAULT 0'],
    ['savings_locked_minor', 'INTEGER NOT NULL DEFAULT 0'],
    ['is_disabled', 'INTEGER NOT NULL DEFAULT 0'],
    ['must_change_password', 'INTEGER NOT NULL DEFAULT 0'],
    ['google_sub', 'TEXT'],
  ]
  for (const [col, ddl] of columns) {
    if (!existing.has(col)) {
      await client.execute(`ALTER TABLE users ADD COLUMN ${col} ${ddl}`).catch((err) => {
        if (!String(err).toLowerCase().includes('duplicate column')) throw err
      })
    }
  }
  const adminRes = await client.execute('SELECT COUNT(*) AS cnt FROM users WHERE is_admin = 1')
  const adminCount = Number(adminRes.rows[0]?.cnt ?? 0)
  if (adminCount === 0) {
    await client.execute(
      'UPDATE users SET is_admin = 1 WHERE id = (SELECT id FROM users ORDER BY created_at ASC LIMIT 1)',
    )
  }
}

async function migrateRecurringRulesTable(client: DbClient): Promise<void> {
  const info = await client.execute('PRAGMA table_info(recurring_rules)')
  const existing = new Set(info.rows.map((r) => String(r.name)))
  const columns: [string, string][] = [
    ['previous_amount_minor', 'INTEGER NOT NULL DEFAULT 0'],
    ['trial_ends_at', 'TEXT'],
  ]
  for (const [col, ddl] of columns) {
    if (!existing.has(col)) {
      await client.execute(`ALTER TABLE recurring_rules ADD COLUMN ${col} ${ddl}`).catch((err) => {
        if (!String(err).toLowerCase().includes('duplicate column')) throw err
      })
    }
  }
}

async function migrateAccountsTable(client: DbClient): Promise<void> {
  const info = await client.execute('PRAGMA table_info(accounts)')
  const existing = new Set(info.rows.map((r) => String(r.name)))
  const columns: [string, string][] = [
    ['interest_rate_pa', 'REAL NOT NULL DEFAULT 0.0'],
    ['interest_payout', "TEXT NOT NULL DEFAULT 'none'"],
    ['interest_tax_mode', "TEXT NOT NULL DEFAULT 'auto_id'"],
    ['last_interest_date', 'TEXT'],
  ]
  for (const [col, ddl] of columns) {
    if (!existing.has(col)) {
      await client.execute(`ALTER TABLE accounts ADD COLUMN ${col} ${ddl}`).catch((err) => {
        if (!String(err).toLowerCase().includes('duplicate column')) throw err
      })
    }
  }
}

async function migrateSessionsTable(client: DbClient): Promise<void> {
  const info = await client.execute('PRAGMA table_info(sessions)')
  const existing = new Set(info.rows.map((r) => String(r.name)))
  if (!existing.has('ai_prompts_used')) {
    await client.execute('ALTER TABLE sessions ADD COLUMN ai_prompts_used INTEGER NOT NULL DEFAULT 0').catch((err) => {
      if (!String(err).toLowerCase().includes('duplicate column')) throw err
    })
  }
}

export async function ensureNamedCategory(
  exec: DbExecutor,
  userId: string,
  opts: { name: string; kind: 'income' | 'expense'; bucket: string | null; color: string; icon: string },
): Promise<string> {
  const ex = await exec.execute({
    sql: `SELECT id FROM categories
          WHERE user_id = ? AND kind = ? AND LOWER(name) = LOWER(?)
          LIMIT 1`,
    args: [userId, opts.kind, opts.name],
  })
  if (ex.rows[0]?.id) return String(ex.rows[0].id)
  const id = crypto.randomUUID()
  await exec.execute({
    sql: `INSERT INTO categories (id, user_id, name, kind, bucket, color, icon, is_archived)
          VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
    args: [id, userId, opts.name, opts.kind, opts.bucket, opts.color, opts.icon],
  })
  return id
}

export async function seedExchangeRates(client: DbClient): Promise<void> {
  const countRes = await client.execute('SELECT COUNT(*) AS cnt FROM exchange_rates')
  if (Number(countRes.rows[0]?.cnt ?? 0) > 0) return

  const now = Math.floor(Date.now() / 1000)
  const pairs: [string, string, number][] = [
    ['IDR', 'IDR', 1.0],
    ['USD', 'IDR', 16200.0],
    ['SGD', 'IDR', 12100.0],
    ['EUR', 'IDR', 17500.0],
    ['MYR', 'IDR', 3650.0],
    ['JPY', 'IDR', 108.0],
    ['GBP', 'IDR', 20500.0],
    ['AUD', 'IDR', 10500.0],
  ]
  const stmts: InStatement[] = []
  for (const [base, quote, rate] of pairs) {
    stmts.push({
      sql: `INSERT OR IGNORE INTO exchange_rates (base_currency, quote_currency, rate, source, updated_at)
            VALUES (?, ?, ?, 'seed', ?)`,
      args: [base, quote, rate, now],
    })
    if (base !== quote) {
      stmts.push({
        sql: `INSERT OR IGNORE INTO exchange_rates (base_currency, quote_currency, rate, source, updated_at)
              VALUES (?, ?, ?, 'seed', ?)`,
        args: [quote, base, 1.0 / rate, now],
      })
    }
  }
  await client.batch(stmts, 'write')
}

export function personaCoolingThreshold(baseCurrency: string, persona: string): number {
  const isZeroDec = baseCurrency === 'IDR' || baseCurrency === 'JPY' || baseCurrency === 'KRW'
  if (isZeroDec) {
    if (persona === 'worker_flex') return 150_000
    return 50_000
  }
  if (persona === 'tight_500k') return 2_500
  if (persona === 'worker_flex') return 10_000
  return 3_500
}

export async function seedUserDefaults(
  exec: DbExecutor,
  userId: string,
  baseCurrency: string,
  persona = 'student_800k',
): Promise<void> {
  const now = Math.floor(Date.now() / 1000)
  const cur = baseCurrency.toUpperCase()
  const stmts: InStatement[] = []

  const starterAccounts: [string, string][] = [
    ['Tunai', 'cash'],
    ['Bank Utama', 'bank'],
  ]
  for (const [name, acctType] of starterAccounts) {
    stmts.push({
      sql: `INSERT INTO accounts (id, user_id, name, type, currency, initial_balance_minor, is_archived, created_at)
            VALUES (?, ?, ?, ?, ?, 0, 0, ?)`,
      args: [crypto.randomUUID(), userId, name, acctType, cur, now],
    })
  }

  const isZeroDec = cur === 'IDR' || cur === 'JPY' || cur === 'KRW'
  const bucketLimits: [string, number][] = isZeroDec
    ? persona === 'tight_500k'
      ? [
          ['needs', 300_000],
          ['education', 75_000],
          ['hedon', 50_000],
          ['savings', 75_000],
        ]
      : persona === 'worker_flex'
      ? [
          ['needs', 2_200_000],
          ['education', 600_000],
          ['hedon', 600_000],
          ['savings', 600_000],
        ]
      : [
          ['needs', 440_000],
          ['education', 120_000],
          ['hedon', 120_000],
          ['savings', 120_000],
        ]
    : persona === 'tight_500k'
    ? [
        ['needs', 30_000],
        ['education', 7_500],
        ['hedon', 5_000],
        ['savings', 7_500],
      ]
    : persona === 'worker_flex'
    ? [
        ['needs', 110_000],
        ['education', 30_000],
        ['hedon', 30_000],
        ['savings', 30_000],
      ]
    : [
        ['needs', 44_000],
        ['education', 12_000],
        ['hedon', 12_000],
        ['savings', 12_000],
      ]

  const d = new Date()
  const currentMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  for (const [bucket, limitMinor] of bucketLimits) {
    stmts.push({
      sql: `INSERT OR IGNORE INTO monthly_budgets (id, user_id, month, bucket, category_id, limit_minor)
            VALUES (?, ?, ?, ?, NULL, ?)`,
      args: [crypto.randomUUID(), userId, currentMonth, bucket, limitMinor],
    })
  }

  const starterCategories: [string, string, string | null, string, string][] = [
    ['Makan & Minum', 'expense', 'needs', '#137A50', 'utensils'],
    ['Bensin & Transport', 'expense', 'needs', '#1B4FD8', 'fuel'],
    ['Skincare & Perawatan', 'expense', 'needs', '#0F766E', 'droplets'],
    ['Kuota & Utilitas', 'expense', 'needs', '#4E5560', 'wifi'],
    ['Buku & Kuliah', 'expense', 'education', '#1D4ED8', 'book-open'],
    ['Tools & Hardware', 'expense', 'education', '#334155', 'cpu'],
    ['Kerja & AI', 'expense', 'education', '#4F46E5', 'briefcase'],
    ['Jajan & Nongkrong', 'expense', 'hedon', '#B45309', 'coffee'],
    ['Hobi & Game', 'expense', 'hedon', '#B83232', 'gamepad-2'],
    ['Tabungan & Dana Darurat', 'expense', 'savings', '#0F5132', 'piggy-bank'],
    ['Cicilan & Utang', 'expense', 'needs', '#B83232', 'credit-card'],
    ['Biaya Admin', 'expense', 'needs', '#64748B', 'receipt'],
    ['Uang Bulanan', 'income', null, '#137A50', 'wallet'],
    ['Gaji / Proyek', 'income', null, '#15803D', 'briefcase'],
    ['Bunga Bank', 'income', null, '#0F766E', 'trending-up'],
    ['Lainnya', 'income', null, '#4E5560', 'plus-circle'],
  ]

  for (const [name, kind, bucket, color, icon] of starterCategories) {
    stmts.push({
      sql: `INSERT INTO categories (id, user_id, name, kind, bucket, color, icon, is_archived)
            VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
      args: [crypto.randomUUID(), userId, name, kind, bucket, color, icon],
    })
  }

  if (typeof exec.batch === 'function') {
    await exec.batch(stmts)
  } else {
    for (const stmt of stmts) {
      await exec.execute(stmt)
    }
  }
}

export async function getRegistrationMode(
  exec: DbExecutor,
  env: Record<string, string | undefined> = process.env,
): Promise<[string, boolean]> {
  const envMode = env.KASKU_REGISTRATION_MODE?.trim().toLowerCase()
  if (envMode === 'open' || envMode === 'invite_only' || envMode === 'closed') {
    return [envMode, true]
  }
  if (env.KASKU_INVITE_CODE?.trim()) {
    return ['invite_only', true]
  }
  const res = await exec.execute("SELECT value FROM app_settings WHERE key = 'registration_mode'")
  const dbMode = res.rows[0]?.value ? String(res.rows[0].value) : ''
  if (dbMode === 'invite_only') return ['invite_only', false]
  if (dbMode === 'closed') return ['closed', false]
  return ['open', false]
}

export async function isAdminGeminiShared(exec: DbExecutor): Promise<boolean> {
  const res = await exec.execute("SELECT value FROM app_settings WHERE key = 'share_admin_gemini_key'")
  const val = res.rows[0]?.value ? String(res.rows[0].value) : ''
  if (val === '0' || val === 'false') return false
  return true
}

const initPromises = new WeakMap<DbClient, Promise<void>>()

export const DEMO_ACCOUNT_EMAIL = 'demo@kasku.local'
export const DEMO_ACCOUNT_NAME = 'Akun Demo KasKu'
export const DEMO_AI_SESSION_LIMIT = 3
export const USER_AI_SESSION_LIMIT = 50
export const DEMO_SEED_VERSION = 'v4_6m_reconciled'
export const DEMO_INACTIVITY_TTL_SECS = 5 * 60
export const DEMO_SAVINGS_EMERGENCY_MINOR = 4_472_500
export const DEMO_SAVINGS_LOCKED_MINOR = 2_408_200

export function isEphemeralDemoEmail(email: string): boolean {
  return /^demo\+[a-f0-9-]+@kasku\.local$/i.test(email.trim().toLowerCase())
}

export function isDemoEmail(email: string): boolean {
  return email.trim().toLowerCase() === DEMO_ACCOUNT_EMAIL || isEphemeralDemoEmail(email)
}

function shiftYearMonth(baseYear: number, baseMonth1: number, deltaMonths: number): { y: number; m: number; ym: string } {
  const idx = baseYear * 12 + (baseMonth1 - 1) + deltaMonths
  const y = Math.floor(idx / 12)
  const m = (idx % 12) + 1
  return { y, m, ym: `${y}-${String(m).padStart(2, '0')}` }
}

/**
 * Deletes a user and all dependent rows in strict FK-safe order (handles ON DELETE RESTRICT).
 */
export async function deleteUserCascadeSafe(exec: DbExecutor, userId: string): Promise<void> {
  const stmts: InStatement[] = [
    { sql: 'DELETE FROM debt_installments WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM debts WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM receivables WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM cooling_items WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM recurring_rules WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM monthly_budgets WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM transactions WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM user_exchange_rates WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM user_ai_settings WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM categories WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM accounts WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM sessions WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM invite_codes WHERE created_by = ?', args: [userId] },
    { sql: 'DELETE FROM admin_audit_logs WHERE admin_id = ?', args: [userId] },
    { sql: 'DELETE FROM users WHERE id = ?', args: [userId] },
  ]
  if (typeof exec.batch === 'function') {
    await exec.batch(stmts)
  } else {
    for (const stmt of stmts) {
      await exec.execute(stmt)
    }
  }
}

/**
 * Purges orphaned/expired ephemeral demo sandbox users (inactive > 5 min or older than 12 hours).
 */
export async function purgeExpiredDemoSessions(client: DbClient): Promise<void> {
  const now = Math.floor(Date.now() / 1000)
  const cutoff = now - 12 * 3600
  const stale = await client.execute({
    sql: `SELECT id FROM users
          WHERE LOWER(email) LIKE 'demo+%@kasku.local'
            AND (
              created_at <= ?
              OR NOT EXISTS (
                SELECT 1 FROM sessions s WHERE s.user_id = users.id AND s.expires_at > ?
              )
            )`,
    args: [cutoff, now],
  })
  if (stale.rows.length === 0) return
  const tx = await client.transaction('write')
  try {
    for (const r of stale.rows) {
      await deleteUserCascadeSafe(tx, String(r.id))
    }
    await tx.commit()
  } catch (err) {
    await tx.rollback().catch(() => {})
    throw err
  } finally {
    tx.close()
  }
}

/**
 * Helper to build chunked multi-row INSERT statements (<= 40 rows per stmt)
 * to keep remote Turso HTTP round-trips minimal.
 */
function pushChunkedInserts(
  stmts: InStatement[],
  tableAndCols: string,
  rowPlaceholder: string,
  rows: InValue[][],
  prefixSql = 'INSERT INTO',
  chunkSize = 40,
): void {
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize)
    const placeholders = chunk.map(() => rowPlaceholder).join(', ')
    const flatArgs: InValue[] = []
    for (const r of chunk) {
      flatArgs.push(...r)
    }
    stmts.push({
      sql: `${prefixSql} ${tableAndCols} VALUES ${placeholders}`,
      args: flatArgs,
    })
  }
}

/**
 * Seeds the 6-month positive-balance demo preset dataset for a given userId
 * using chunked multi-row INSERTs inside a single batch call.
 */
async function seedDemoDatasetForUser(tx: DbExecutor, userId: string): Promise<void> {
  const now = Math.floor(Date.now() / 1000)
  const nowDate = new Date()
  const baseY = nowDate.getFullYear()
  const baseM = nowDate.getMonth() + 1
  const currentDay = Math.max(1, Math.min(28, nowDate.getDate()))
  const todayStr = `${baseY}-${String(baseM).padStart(2, '0')}-${String(nowDate.getDate()).padStart(2, '0')}`

  const dateFor = (offsetMonths: number, day: number) => {
    const { ym } = shiftYearMonth(baseY, baseM, offsetMonths)
    const maxDay = offsetMonths === 0 ? currentDay : 28
    const clamped = Math.max(1, Math.min(maxDay, day))
    return `${ym}-${String(clamped).padStart(2, '0')}`
  }

  const stmts: InStatement[] = []

  // 1. Four strictly positive wallets
  const bankId = crypto.randomUUID()
  const savingsId = crypto.randomUUID()
  const ewalletId = crypto.randomUUID()
  const cashId = crypto.randomUUID()
  const created180d = now - 180 * 86400
  const demoAccounts: Array<[string, string, string, number, number, string, string]> = [
    [bankId, 'Bank Utama', 'bank', 3_200_000, 3.5, 'monthly', 'exempt'],
    [savingsId, 'Tabungan Darurat', 'savings', 2_800_000, 4.0, 'monthly', 'exempt'],
    [ewalletId, 'E-Wallet Jajan', 'ewallet', 650_000, 0, 'none', 'auto_id'],
    [cashId, 'Tunai', 'cash', 450_000, 0, 'none', 'auto_id'],
  ]
  pushChunkedInserts(
    stmts,
    'accounts (id, user_id, name, type, currency, initial_balance_minor, is_archived, interest_rate_pa, interest_payout, interest_tax_mode, last_interest_date, created_at)',
    "(?, ?, ?, ?, 'IDR', ?, 0, ?, ?, ?, ?, ?)",
    demoAccounts.map(([id, name, type, initBal, ratePa, payout, taxMode]) => [
      id,
      userId,
      name,
      type,
      initBal,
      ratePa,
      payout,
      taxMode,
      todayStr,
      created180d,
    ]),
  )

  // 2. Standard Indonesian categories
  const catDefs: Array<[string, 'income' | 'expense', string | null, string, string]> = [
    ['Makan & Minum', 'expense', 'needs', '#137A50', 'utensils'],
    ['Bensin & Transport', 'expense', 'needs', '#1B4FD8', 'fuel'],
    ['Skincare & Perawatan', 'expense', 'needs', '#0F766E', 'droplets'],
    ['Kuota & Utilitas', 'expense', 'needs', '#4E5560', 'wifi'],
    ['Buku & Kuliah', 'expense', 'education', '#1D4ED8', 'book-open'],
    ['Tools & Hardware', 'expense', 'education', '#334155', 'cpu'],
    ['Kerja & AI', 'expense', 'education', '#4F46E5', 'briefcase'],
    ['Jajan & Nongkrong', 'expense', 'hedon', '#B45309', 'coffee'],
    ['Hobi & Game', 'expense', 'hedon', '#B83232', 'gamepad-2'],
    ['Tabungan & Dana Darurat', 'expense', 'savings', '#0F5132', 'piggy-bank'],
    ['Cicilan & Utang', 'expense', 'needs', '#B83232', 'credit-card'],
    ['Biaya Admin', 'expense', 'needs', '#64748B', 'receipt'],
    ['Gaji / Proyek', 'income', null, '#15803D', 'briefcase'],
    ['Uang Bulanan', 'income', null, '#137A50', 'wallet'],
    ['Bunga Bank', 'income', null, '#0F766E', 'trending-up'],
    ['Lainnya', 'income', null, '#4E5560', 'plus-circle'],
  ]
  const catMap = new Map<string, string>()
  const catRows: InValue[][] = []
  for (const [name, kind, bucket, color, icon] of catDefs) {
    const cid = crypto.randomUUID()
    catMap.set(name, cid)
    catRows.push([cid, userId, name, kind, bucket, color, icon])
  }
  pushChunkedInserts(
    stmts,
    'categories (id, user_id, name, kind, bucket, color, icon, is_archived)',
    '(?, ?, ?, ?, ?, ?, ?, 0)',
    catRows,
  )
  const cId = (name: string) => catMap.get(name) || null

  // 3. Recurring rules (with price hike + free trial / cuttable showcase)
  const kosRuleId = crypto.randomUUID()
  const wifiRuleId = crypto.randomUUID()
  const cloudRuleId = crypto.randomUUID()
  const musicRuleId = crypto.randomUUID()
  const trialEnds = (() => {
    const dt = new Date(nowDate.getTime() + 6 * 86400_000)
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
  })()
  const recurringSeeds: Array<[string, string, string, number, number, number, string | null, number]> = [
    [kosRuleId, 'Kuota & Utilitas', 'Kos & Listrik Bulanan', 950_000, 0, 2, null, 1],
    [wifiRuleId, 'Kuota & Utilitas', 'Paket WiFi & Kuota', 165_000, 0, 8, null, 1],
    [cloudRuleId, 'Kerja & AI', 'Cloud & AI Tools', 149_000, 129_000, 12, null, 1],
    [musicRuleId, 'Jajan & Nongkrong', 'Streaming Musik (Trial)', 55_000, 0, 24, trialEnds, 0],
  ]
  pushChunkedInserts(
    stmts,
    'recurring_rules (id, user_id, account_id, category_id, name, amount_minor, previous_amount_minor, currency, frequency, day_of_month, next_due_date, trial_ends_at, is_essential, is_active, created_at)',
    "(?, ?, ?, ?, ?, ?, ?, 'IDR', 'monthly', ?, ?, ?, ?, 1, ?)",
    recurringSeeds.map(([rid, catName, rName, amt, prevAmt, dom, trialAt, essential]) => {
      const nextMonthOff = dom >= currentDay ? 0 : 1
      const { ym: nextYm } = shiftYearMonth(baseY, baseM, nextMonthOff)
      const nextDue = `${nextYm}-${String(dom).padStart(2, '0')}`
      return [rid, userId, bankId, cId(catName), rName, amt, prevAmt, dom, nextDue, trialAt, essential, created180d]
    }),
  )

  // 4. Six months of budgets + rich positive-balance transactions
  const monthlySpecs = [
    { off: -5, salary: 3_400_000, bonus: 0, saveXfer: 600_000, cloud: 129_000, coffee: 22_000, food: 22_000, fuel: 25_000, edu: 110_000, interest: 9_200, funNote: 'Nonton bioskop bareng teman', eduNote: 'E-book clean architecture', payInstall: false },
    { off: -4, salary: 3_500_000, bonus: 0, saveXfer: 600_000, cloud: 129_000, coffee: 23_000, food: 23_000, fuel: 28_000, edu: 125_000, interest: 10_800, funNote: 'Board game kafe', eduNote: 'Kabel LAN Cat6 & konektor', payInstall: false },
    { off: -3, salary: 3_650_000, bonus: 750_000, saveXfer: 600_000, cloud: 129_000, coffee: 24_000, food: 24_000, fuel: 28_000, edu: 160_000, interest: 12_400, funNote: 'Makan malam akhir pekan', eduNote: 'Kursus keamanan web', payInstall: false },
    { off: -2, salary: 3_800_000, bonus: 0, saveXfer: 700_000, cloud: 129_000, coffee: 25_000, food: 25_000, fuel: 30_000, edu: 140_000, interest: 14_100, funNote: 'Traktir kopi tim proyek', eduNote: 'Buku sistem terdistribusi', payInstall: true },
    { off: -1, salary: 4_000_000, bonus: 500_000, saveXfer: 700_000, cloud: 149_000, coffee: 26_000, food: 26_000, fuel: 30_000, edu: 155_000, interest: 16_000, funNote: 'Merchandise distro lokal', eduNote: 'Domain & lisensi desain', payInstall: true },
    { off: 0, salary: 4_200_000, bonus: 650_000, saveXfer: 800_000, cloud: 149_000, coffee: 28_000, food: 27_000, fuel: 32_000, edu: 135_000, interest: 18_200, funNote: 'Jajan camilan sore QRIS', eduNote: 'Modul praktik jaringan', payInstall: false },
  ]

  const budgetRows: InValue[][] = []
  const txRows: InValue[][] = []
  const queueTx = (
    type: 'income' | 'expense' | 'transfer',
    acctId: string,
    toAcctId: string | null,
    catName: string | null,
    amount: number,
    occurredAt: string,
    note: string,
    worth: 'worth' | 'neutral' | 'regret' | null,
    recId: string | null = null,
  ) => {
    txRows.push([
      crypto.randomUUID(),
      userId,
      type,
      acctId,
      toAcctId,
      catName ? cId(catName) : null,
      recId,
      amount,
      type === 'transfer' ? amount : null,
      amount,
      occurredAt,
      note,
      recId ? 'recurring' : 'manual',
      worth,
      now - Math.max(0, Math.floor((Date.now() - new Date(occurredAt).getTime()) / 1000)),
    ])
  }

  for (const sp of monthlySpecs) {
    const { ym } = shiftYearMonth(baseY, baseM, sp.off)
    const budgetDefs: Array<[string, number]> = [
      ['needs', 1_750_000],
      ['education', 450_000],
      ['hedon', 350_000],
      ['savings', 850_000],
    ]
    for (const [b, lim] of budgetDefs) {
      budgetRows.push([crypto.randomUUID(), userId, ym, b, lim])
    }

    queueTx('income', bankId, null, 'Gaji / Proyek', sp.salary, dateFor(sp.off, 1), 'Gaji bulanan', null)
    if (sp.bonus > 0) {
      queueTx('income', bankId, null, 'Lainnya', sp.bonus, dateFor(sp.off, 14), 'Bonus proyek freelance', null)
    }
    queueTx('income', savingsId, null, 'Bunga Bank', sp.interest, dateFor(sp.off, 27), 'Bunga Tabungan Darurat (4% p.a.)', null)

    queueTx('transfer', bankId, savingsId, null, sp.saveXfer, dateFor(sp.off, 2), 'Setor rutin Dana Darurat', null)
    queueTx('transfer', bankId, ewalletId, null, 450_000, dateFor(sp.off, 2), 'Top up E-Wallet Jajan', null)
    queueTx('transfer', bankId, cashId, null, 450_000, dateFor(sp.off, 3), 'Tarik tunai harian', null)

    queueTx('expense', bankId, null, 'Kuota & Utilitas', 950_000, dateFor(sp.off, 2), 'Kos & Listrik Bulanan', 'worth', kosRuleId)
    queueTx('expense', bankId, null, 'Kuota & Utilitas', 165_000, dateFor(sp.off, 8), 'Paket WiFi & Kuota', 'worth', wifiRuleId)
    queueTx('expense', bankId, null, 'Kerja & AI', sp.cloud, dateFor(sp.off, 12), 'Langganan Cloud & AI Tools', 'worth', cloudRuleId)
    queueTx('expense', bankId, null, 'Tools & Hardware', sp.edu, dateFor(sp.off, 16), sp.eduNote, 'worth')
    if (sp.payInstall) {
      queueTx('expense', bankId, null, 'Cicilan & Utang', 200_000, dateFor(sp.off, 19), 'Cicilan Upgrade SSD NVMe (SPayLater)', 'worth')
    }

    queueTx('expense', ewalletId, null, 'Jajan & Nongkrong', sp.coffee, dateFor(sp.off, 4), 'Es kopi susu QRIS', 'neutral')
    queueTx('expense', ewalletId, null, 'Jajan & Nongkrong', sp.coffee + 2_000, dateFor(sp.off, 9), 'Kopi gula aren QRIS', sp.off >= -1 ? 'regret' : 'neutral')
    queueTx('expense', ewalletId, null, 'Makan & Minum', sp.food * 2, dateFor(sp.off, 13), 'Makan siang rice bowl QRIS', 'worth')
    queueTx('expense', ewalletId, null, 'Jajan & Nongkrong', 65_000, dateFor(sp.off, 18), sp.funNote, sp.off === -2 ? 'regret' : 'neutral')
    queueTx('expense', ewalletId, null, 'Jajan & Nongkrong', sp.coffee + 4_000, dateFor(sp.off, 22), 'Es teh & camilan QRIS', 'neutral')

    queueTx('expense', cashId, null, 'Makan & Minum', sp.food * 3, dateFor(sp.off, 5), 'Warteg makan siang (3x)', 'worth')
    queueTx('expense', cashId, null, 'Bensin & Transport', sp.fuel, dateFor(sp.off, 7), 'Isi Pertalite 2.5 L', 'worth')
    queueTx('expense', cashId, null, 'Makan & Minum', sp.food * 3 + 6_000, dateFor(sp.off, 15), 'Nasi padang & sayur', 'worth')
    queueTx('expense', cashId, null, 'Bensin & Transport', sp.fuel, dateFor(sp.off, 20), 'Isi Pertalite 2.5 L', 'worth')
    queueTx('expense', cashId, null, 'Skincare & Perawatan', 48_000, dateFor(sp.off, 23), 'Sabun muka & kebutuhan mandi', 'worth')
  }

  pushChunkedInserts(
    stmts,
    'monthly_budgets (id, user_id, month, bucket, category_id, limit_minor, priority)',
    '(?, ?, ?, ?, NULL, ?, 2)',
    budgetRows,
    'INSERT OR IGNORE INTO',
  )
  pushChunkedInserts(
    stmts,
    'transactions (id, user_id, type, account_id, to_account_id, category_id, recurring_rule_id, amount_minor, currency, to_amount_minor, fx_rate_to_base, base_amount_minor, occurred_at, note, source, worth_it, created_at)',
    "(?, ?, ?, ?, ?, ?, ?, ?, 'IDR', ?, 1.0, ?, ?, ?, ?, ?, ?)",
    txRows,
  )

  // 5. One safe PayLater debt (< 10% of Rp 4.2jt income => Rp 200rb/bln = 4.8% "PayLater Aman")
  const debtId = crypto.randomUUID()
  const nextInstDue = dateFor(1, 19)
  const created65d = now - 65 * 86400
  stmts.push({
    sql: `INSERT INTO debts (
            id, user_id, name, lender, kind, principal_minor, remaining_minor,
            monthly_installment_minor, interest_rate_pct, currency, due_date, note, status, created_at
          ) VALUES (?, ?, 'Upgrade SSD NVMe 1TB', 'SPayLater', 'paylater', 600000, 200000, 200000, 0.0, 'IDR', ?, 'Tenor 3 bulan promo 0% (sisa 1 cicilan)', 'active', ?)`,
    args: [debtId, userId, nextInstDue, created65d],
  })
  const instSpecs: Array<[number, string, number, number, string, string | null]> = [
    [1, dateFor(-2, 19), 200_000, 200_000, 'paid', dateFor(-2, 19)],
    [2, dateFor(-1, 19), 200_000, 200_000, 'paid', dateFor(-1, 19)],
    [3, nextInstDue, 200_000, 0, 'pending', null],
  ]
  pushChunkedInserts(
    stmts,
    'debt_installments (id, debt_id, user_id, installment_no, due_date, amount_minor, paid_minor, status, paid_at, created_at)',
    '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    instSpecs.map(([no, due, amt, paid, st, paidAt]) => [
      crypto.randomUUID(),
      debtId,
      userId,
      no,
      due,
      amt,
      paid,
      st,
      paidAt,
      created65d,
    ]),
  )

  // 6. One open split-bill receivable
  stmts.push({
    sql: `INSERT INTO receivables (
            id, user_id, title, person_name, total_bill_minor, amount_minor, paid_minor,
            currency, due_date, note, status, created_at
          ) VALUES (?, ?, 'Talangan makan proyek', 'Raka', 150000, 75000, 0, 'IDR', ?, 'Patungan makan bareng selesai sprint', 'open', ?)`,
    args: [crypto.randomUUID(), userId, dateFor(1, 5), now - 5 * 86400],
  })

  // 7. Three cooling-off 48h items (1 waiting, 2 skipped => Rp 870.000 saved)
  const coolDefs: Array<[string, number, string, number, 'waiting' | 'skipped', string]> = [
    ['Keyboard Mechanical Low-Profile', 450_000, 'Cek dulu keyboard lama masih nyaman dipakai', now + 36 * 3600, 'waiting', 'Tools & Hardware'],
    ['Mouse Wireless RGB', 320_000, 'Mouse lama masih responsif, tahan impulsif', now - 20 * 86400, 'skipped', 'Tools & Hardware'],
    ['TWS ANC Promo', 550_000, 'Headset kabel masih jernih untuk kuliah', now - 45 * 86400, 'skipped', 'Hobi & Game'],
  ]
  pushChunkedInserts(
    stmts,
    'cooling_items (id, user_id, category_id, name, amount_minor, currency, reason, unlock_at, status, created_at)',
    "(?, ?, ?, ?, ?, 'IDR', ?, ?, ?, ?)",
    coolDefs.map(([name, amt, reason, unlockAt, status, catName]) => [
      crypto.randomUUID(),
      userId,
      cId(catName),
      name,
      amt,
      reason,
      unlockAt,
      status,
      unlockAt - 48 * 3600,
    ]),
  )

  if (typeof tx.batch === 'function') {
    await tx.batch(stmts)
  } else {
    for (const stmt of stmts) {
      await tx.execute(stmt)
    }
  }
}

/**
 * Creates a fresh isolated ephemeral demo sandbox user seeded with the 6-month positive preset.
 * Deleted automatically on logout or expiration so concurrent visitors never collide.
 */
export async function createEphemeralDemoUser(
  client: DbClient,
  passwordHash: string,
): Promise<string> {
  const ephemeralId = crypto.randomUUID()
  const ephemeralEmail = `demo+${crypto.randomBytes(6).toString('hex')}@kasku.local`
  const now = Math.floor(Date.now() / 1000)

  const tx = await client.transaction('write')
  try {
    await tx.execute({
      sql: `INSERT INTO users (
              id, name, email, password_hash, base_currency, cooling_threshold_minor,
              is_admin, onboarding_completed, monthly_income_minor,
              emergency_ratio_pct, savings_goal_name, savings_goal_target_minor,
              savings_emergency_minor, savings_locked_minor, is_disabled, must_change_password, created_at
            ) VALUES (?, ?, ?, ?, 'IDR', 150000, 0, 1, 4200000, 65, 'Dana Darurat 6 Bulan', 12000000, ?, ?, 0, 0, ?)`,
      args: [ephemeralId, DEMO_ACCOUNT_NAME, ephemeralEmail, passwordHash, DEMO_SAVINGS_EMERGENCY_MINOR, DEMO_SAVINGS_LOCKED_MINOR, now],
    })
    await seedDemoDatasetForUser(tx, ephemeralId)
    await tx.commit()
    return ephemeralId
  } catch (err) {
    await tx.rollback().catch(() => {})
    throw err
  } finally {
    tx.close()
  }
}

/**
 * Ensures the master non-admin demo template account exists with a rich 6-month
 * positive-balance financial showcase dataset. Upgrades ONLY demo@kasku.local's
 * own rows when DEMO_SEED_VERSION changes (never touches any other user and
 * preserves disabled state if an admin disabled the demo user).
 */
export async function ensureDemoUser(
  client: DbClient,
  passwordHash: string,
): Promise<boolean> {
  const existing = await client.execute({
    sql: 'SELECT id, is_disabled FROM users WHERE LOWER(email) = ? LIMIT 1',
    args: [DEMO_ACCOUNT_EMAIL],
  })
  const verRes = await client.execute({
    sql: "SELECT value FROM app_settings WHERE key = 'demo_seed_version' LIMIT 1",
  })
  const currentVer = verRes.rows[0]?.value ? String(verRes.rows[0].value) : ''

  if (existing.rows.length > 0) {
    const isDisabled = Number(existing.rows[0]?.is_disabled ?? 0) !== 0
    if (isDisabled || currentVer === DEMO_SEED_VERSION) {
      return false
    }
  }

  const now = Math.floor(Date.now() / 1000)
  const cooling = 150_000

  const tx = await client.transaction('write')
  try {
    const recheck = await tx.execute({
      sql: 'SELECT id, is_disabled FROM users WHERE LOWER(email) = ? LIMIT 1',
      args: [DEMO_ACCOUNT_EMAIL],
    })
    const recheckVerRes = await tx.execute({
      sql: "SELECT value FROM app_settings WHERE key = 'demo_seed_version' LIMIT 1",
    })
    const recheckVer = recheckVerRes.rows[0]?.value ? String(recheckVerRes.rows[0].value) : ''

    let userId = ''
    if (recheck.rows.length > 0) {
      if (Number(recheck.rows[0]?.is_disabled ?? 0) !== 0 || recheckVer === DEMO_SEED_VERSION) {
        await tx.commit()
        return false
      }
      userId = String(recheck.rows[0].id)
      // Wipe ONLY demo@kasku.local's own data in FK-safe order
      await tx.execute({ sql: 'DELETE FROM debt_installments WHERE user_id = ?', args: [userId] })
      await tx.execute({ sql: 'DELETE FROM debts WHERE user_id = ?', args: [userId] })
      await tx.execute({ sql: 'DELETE FROM receivables WHERE user_id = ?', args: [userId] })
      await tx.execute({ sql: 'DELETE FROM cooling_items WHERE user_id = ?', args: [userId] })
      await tx.execute({ sql: 'DELETE FROM recurring_rules WHERE user_id = ?', args: [userId] })
      await tx.execute({ sql: 'DELETE FROM monthly_budgets WHERE user_id = ?', args: [userId] })
      await tx.execute({ sql: 'DELETE FROM transactions WHERE user_id = ?', args: [userId] })
      await tx.execute({ sql: 'DELETE FROM user_exchange_rates WHERE user_id = ?', args: [userId] })
      await tx.execute({ sql: 'DELETE FROM user_ai_settings WHERE user_id = ?', args: [userId] })
      await tx.execute({ sql: 'DELETE FROM categories WHERE user_id = ?', args: [userId] })
      await tx.execute({ sql: 'DELETE FROM accounts WHERE user_id = ?', args: [userId] })
      await tx.execute({
        sql: `UPDATE users SET
                name = ?, password_hash = ?, base_currency = 'IDR', cooling_threshold_minor = ?,
                is_admin = 0, onboarding_completed = 1, monthly_income_minor = 4200000,
                emergency_ratio_pct = 65, savings_goal_name = 'Dana Darurat 6 Bulan',
                savings_goal_target_minor = 12000000, savings_emergency_minor = ?,
                savings_locked_minor = ?, must_change_password = 0
              WHERE id = ?`,
        args: [DEMO_ACCOUNT_NAME, passwordHash, cooling, DEMO_SAVINGS_EMERGENCY_MINOR, DEMO_SAVINGS_LOCKED_MINOR, userId],
      })
    } else {
      userId = crypto.randomUUID()
      await tx.execute({
        sql: `INSERT INTO users (
                id, name, email, password_hash, base_currency, cooling_threshold_minor,
                is_admin, onboarding_completed, monthly_income_minor,
                emergency_ratio_pct, savings_goal_name, savings_goal_target_minor,
                savings_emergency_minor, savings_locked_minor, is_disabled, must_change_password, created_at
              ) VALUES (?, ?, ?, ?, 'IDR', ?, 0, 1, 4200000, 65, 'Dana Darurat 6 Bulan', 12000000, ?, ?, 0, 0, ?)`,
        args: [userId, DEMO_ACCOUNT_NAME, DEMO_ACCOUNT_EMAIL, passwordHash, cooling, DEMO_SAVINGS_EMERGENCY_MINOR, DEMO_SAVINGS_LOCKED_MINOR, now - 180 * 86400],
      })
    }

    await seedDemoDatasetForUser(tx, userId)

    await tx.execute({
      sql: `INSERT INTO app_settings (key, value, updated_at)
            VALUES ('demo_seed_version', ?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      args: [DEMO_SEED_VERSION, now],
    })

    await tx.commit()
    return true
  } catch (err) {
    await tx.rollback().catch(() => {})
    throw err
  } finally {
    tx.close()
  }
}

export async function ensureDbReady(client: DbClient, dbUrl?: string): Promise<void> {
  let p = initPromises.get(client)
  if (!p) {
    p = initDatabase(client, dbUrl).catch((err) => {
      initPromises.delete(client)
      throw err
    })
    initPromises.set(client, p)
  }
  return p
}
