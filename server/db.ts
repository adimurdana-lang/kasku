import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { createClient, type Client, type InArgs, type InStatement, type Row } from '@libsql/client'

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
