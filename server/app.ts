import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { createDbClient, ensureDbReady, resolveDbUrl, type DbClient } from './db.js'
import { AppError } from './error.js'
import { isCookieSecure } from './auth.js'
import {
  changePassword,
  completeOnboarding,
  createInvite,
  exportBackup,
  getPolicy,
  listInvites,
  listSessions,
  login,
  logout,
  logoutAll,
  me,
  register,
  revokeInvite,
  setRegistrationMode,
  updateMe,
  updateSavings,
} from './routes/auth.js'
import { handleGoogleCallback, startGoogleOAuth } from './routes/oauth.js'
import {
  adminDeleteUser,
  adminOverview,
  adminResetPassword,
  adminRevokeUserSessions,
  adminSetGeminiSharing,
  adminSetUserStatus,
} from './routes/admin.js'
import {
  createAccount,
  listAccounts,
  reconcileAccount,
  removeAccount,
  triggerAccrueInterest,
  updateAccount,
} from './routes/accounts.js'
import {
  createCategory,
  listCategories,
  removeCategory,
  updateCategory,
} from './routes/categories.js'
import {
  copyPreviousBudgets,
  listBudgets,
  removeBudget,
  upsertBudget,
} from './routes/budgets.js'
import {
  createRecurring,
  listRecurring,
  payRecurring,
  removeRecurring,
  updateRecurring,
} from './routes/recurring.js'
import {
  createTransaction,
  exportCsv,
  listTransactions,
  removeTransaction,
  updateTransaction,
} from './routes/transactions.js'
import {
  createCooling,
  listCooling,
  removeCooling,
  updateCooling,
} from './routes/cooling.js'
import {
  analyzeDebts,
  createDebt,
  listDebts,
  payDebt,
  removeDebt,
  updateDebt,
} from './routes/debts.js'
import {
  createReceivable,
  listReceivables,
  removeReceivable,
  settleReceivable,
} from './routes/receivables.js'
import { getInsights, getSummary } from './routes/summary.js'
import { getBootstrap } from './routes/bootstrap.js'
import { listRates, syncRates, upsertRate } from './routes/rates.js'
import { csvImport } from './routes/imports.js'
import { aiChat, aiCommand, deleteAiConfig, saveAiConfig, scanReceipt } from './routes/ai.js'

export interface CreateAppOptions {
  db?: DbClient
  env?: Record<string, string | undefined>
}

function getAllowedOrigins(env: Record<string, string | undefined>): string[] {
  const fromEnv = env.ALLOWED_ORIGINS?.trim()
  if (fromEnv) {
    const list = fromEnv
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean)
    if (list.length > 0) return list
  }
  const defaults = [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:3001',
    'http://127.0.0.1:3001',
    'https://sakawi.me',
  ]
  if (env.APP_URL?.trim()) defaults.push(env.APP_URL.trim().replace(/\/+$/, ''))
  if (env.VERCEL_URL?.trim()) defaults.push(`https://${env.VERCEL_URL.trim().replace(/\/+$/, '')}`)
  return [...new Set(defaults)]
}

export function createApp(opts: CreateAppOptions = {}) {
  const env: Record<string, string | undefined> = opts.env ?? process.env
  const dbUrl = resolveDbUrl(env)
  const db = opts.db ?? createDbClient(dbUrl, undefined, env)
  const allowed = getAllowedOrigins(env)
  const app = new Hono()

  // 1. Secret-safe structured request logger
  app.use('*', async (c, next) => {
    const start = Date.now()
    await next()
    const path = new URL(c.req.url).pathname
    if (path.startsWith('/api') || c.res.status >= 400) {
      const ms = Date.now() - start
      const ts = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
      console.log(`[${ts}] ${c.req.method} ${path} -> ${c.res.status} (${ms}ms)`)
    }
  })

  // 2. Security headers
  app.use('*', async (c, next) => {
    await next()
    c.res.headers.set('X-Content-Type-Options', 'nosniff')
    c.res.headers.set('X-Frame-Options', 'DENY')
    c.res.headers.set('Referrer-Policy', 'same-origin')
    c.res.headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
    c.res.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
    c.res.headers.set('Cross-Origin-Resource-Policy', 'same-origin')
    if (isCookieSecure(env)) {
      c.res.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
    }
    if (!c.res.headers.has('Cache-Control')) {
      c.res.headers.set('Cache-Control', 'no-store')
    }
  })

  // 3. CORS
  app.use(
    '/api/*',
    cors({
      origin: (origin) => {
        const clean = origin.replace(/\/+$/, '')
        return allowed.some((a) => a.toLowerCase() === clean.toLowerCase()) ? origin : ''
      },
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Cookie', 'X-Requested-With'],
      credentials: true,
    }),
  )

  // 4. CSRF Guard on state-changing requests
  app.use('/api/*', async (c, next) => {
    const method = c.req.method
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      return next()
    }
    const originHeader = c.req.header('origin')?.trim().replace(/\/+$/, '') || ''
    const secFetchSite = c.req.header('sec-fetch-site')?.trim().toLowerCase() || ''
    const xReq = c.req.header('x-requested-with')?.trim() || ''
    const reqOrigin = new URL(c.req.url).origin.replace(/\/+$/, '')
    const originAllowed =
      Boolean(originHeader) &&
      (allowed.some((a) => a.toLowerCase() === originHeader.toLowerCase()) ||
        originHeader.toLowerCase() === reqOrigin.toLowerCase())

    if (originHeader && !originAllowed) {
      return c.json({ error: 'Permintaan lintas origin ditolak' }, 403)
    }
    const hasCookie = Boolean(c.req.header('cookie')?.trim())
    if (hasCookie && xReq !== 'kasku') {
      return c.json({ error: 'Header keamanan CSRF tidak valid' }, 403)
    }
    if (secFetchSite === 'cross-site') {
      return c.json({ error: 'Permintaan lintas origin ditolak' }, 403)
    }
    if (secFetchSite === 'same-site' && !(originAllowed && xReq === 'kasku')) {
      return c.json({ error: 'Permintaan lintas origin ditolak' }, 403)
    }
    return next()
  })

  // 5. Cold-start idempotent DB initialization
  app.use('/api/*', async (c, next) => {
    const path = new URL(c.req.url).pathname
    if (path !== '/api/health') {
      await ensureDbReady(db, dbUrl)
    }
    return next()
  })

  // Health
  app.get('/api/health', (c) =>
    c.json({
      ok: true,
      service: 'kasku-api',
      version: '1.2.1',
      runtime: 'vercel-hono-turso',
    }),
  )

  // Auth & Policy
  app.get('/api/auth/policy', (c) => getPolicy(c, db, env))
  app.post('/api/auth/register', (c) => register(c, db, env))
  app.post('/api/auth/login', (c) => login(c, db, env))
  app.post('/api/auth/logout', (c) => logout(c, db, env))
  app.post('/api/auth/logout-all', (c) => logoutAll(c, db))
  app.get('/api/auth/sessions', (c) => listSessions(c, db))
  app.post('/api/auth/change-password', (c) => changePassword(c, db, env))
  app.get('/api/auth/me', (c) => me(c, db, env))
  app.patch('/api/auth/me', (c) => updateMe(c, db))
  app.post('/api/auth/onboarding', (c) => completeOnboarding(c, db))
  app.patch('/api/auth/savings', (c) => updateSavings(c, db))
  app.get('/api/auth/backup', (c) => exportBackup(c, db))
  app.get('/api/auth/invites', (c) => listInvites(c, db, env))
  app.post('/api/auth/invites', (c) => createInvite(c, db))
  app.delete('/api/auth/invites/:id', (c) => revokeInvite(c, db))
  app.patch('/api/auth/registration-mode', (c) => setRegistrationMode(c, db, env))

  // Google OAuth 2.0
  app.get('/api/auth/google', (c) => startGoogleOAuth(c, db, env))
  app.get('/api/auth/google/callback', (c) => handleGoogleCallback(c, db, env))

  // Single-Admin Privacy-Safe Console
  app.get('/api/admin/overview', (c) => adminOverview(c, db, env))
  app.post('/api/admin/users/:id/reset-password', (c) => adminResetPassword(c, db))
  app.patch('/api/admin/users/:id/status', (c) => adminSetUserStatus(c, db))
  app.post('/api/admin/users/:id/revoke-sessions', (c) => adminRevokeUserSessions(c, db))
  app.delete('/api/admin/users/:id', (c) => adminDeleteUser(c, db))
  app.patch('/api/admin/gemini-sharing', (c) => adminSetGeminiSharing(c, db))

  // Debts & PayLater
  app.get('/api/debts', (c) => listDebts(c, db))
  app.post('/api/debts', (c) => createDebt(c, db))
  app.post('/api/debts/analyze', (c) => analyzeDebts(c, db, env))
  app.patch('/api/debts/:id', (c) => updateDebt(c, db))
  app.delete('/api/debts/:id', (c) => removeDebt(c, db))
  app.post('/api/debts/:id/pay', (c) => payDebt(c, db))

  // Receivables & Split Bill
  app.get('/api/receivables', (c) => listReceivables(c, db))
  app.post('/api/receivables', (c) => createReceivable(c, db))
  app.delete('/api/receivables/:id', (c) => removeReceivable(c, db))
  app.post('/api/receivables/:id/settle', (c) => settleReceivable(c, db))

  // Accounts
  app.get('/api/accounts', (c) => listAccounts(c, db))
  app.post('/api/accounts', (c) => createAccount(c, db))
  app.post('/api/accounts/accrue-interest', (c) => triggerAccrueInterest(c, db))
  app.patch('/api/accounts/:id', (c) => updateAccount(c, db))
  app.delete('/api/accounts/:id', (c) => removeAccount(c, db))
  app.post('/api/accounts/:id/reconcile', (c) => reconcileAccount(c, db))

  // Categories
  app.get('/api/categories', (c) => listCategories(c, db))
  app.post('/api/categories', (c) => createCategory(c, db))
  app.patch('/api/categories/:id', (c) => updateCategory(c, db))
  app.delete('/api/categories/:id', (c) => removeCategory(c, db))

  // Budgets
  app.get('/api/budgets', (c) => listBudgets(c, db))
  app.put('/api/budgets', (c) => upsertBudget(c, db))
  app.post('/api/budgets/copy-previous', (c) => copyPreviousBudgets(c, db))
  app.delete('/api/budgets/:id', (c) => removeBudget(c, db))

  // Recurring rules
  app.get('/api/recurring', (c) => listRecurring(c, db))
  app.post('/api/recurring', (c) => createRecurring(c, db))
  app.patch('/api/recurring/:id', (c) => updateRecurring(c, db))
  app.delete('/api/recurring/:id', (c) => removeRecurring(c, db))
  app.post('/api/recurring/:id/pay', (c) => payRecurring(c, db))

  // Transactions & Export
  app.get('/api/transactions', (c) => listTransactions(c, db))
  app.post('/api/transactions', (c) => createTransaction(c, db))
  app.get('/api/transactions/export', (c) => exportCsv(c, db))
  app.patch('/api/transactions/:id', (c) => updateTransaction(c, db))
  app.delete('/api/transactions/:id', (c) => removeTransaction(c, db))

  // Cooling-off 48h items
  app.get('/api/cooling', (c) => listCooling(c, db))
  app.post('/api/cooling', (c) => createCooling(c, db))
  app.patch('/api/cooling/:id', (c) => updateCooling(c, db))
  app.delete('/api/cooling/:id', (c) => removeCooling(c, db))

  // Bootstrap (aggregated single-request initial state)
  app.get('/api/bootstrap', (c) => getBootstrap(c, db))

  // Summary & Insights
  app.get('/api/summary', (c) => getSummary(c, db))
  app.get('/api/summary/insights', (c) => getInsights(c, db))

  // Exchange Rates
  app.get('/api/rates', (c) => listRates(c, db))
  app.put('/api/rates', (c) => upsertRate(c, db))
  app.post('/api/rates/sync', (c) => syncRates(c, db))

  // CSV Import
  app.post('/api/imports/csv', (c) => csvImport(c, db))

  // AI & Zero-Storage Vision Receipt Scan
  app.post('/api/ai/config', (c) => saveAiConfig(c, db, env))
  app.delete('/api/ai/config', (c) => deleteAiConfig(c, db, env))
  app.post('/api/ai/command', (c) => aiCommand(c, db, env))
  app.post('/api/ai/chat', (c) => aiChat(c, db, env))
  app.post('/api/ai/scan-receipt', (c) => scanReceipt(c, db, env))
  app.get('/api/receipts/:filename', (c) =>
    c.json({ error: 'Penyimpanan file struk dinonaktifkan pada mode cloud hemat (hanya scan AI).' }, 404),
  )

  app.notFound((c) => c.json({ error: 'Endpoint tidak ditemukan' }, 404))

  app.onError((err, c) => {
    if (err instanceof AppError) {
      return c.json({ error: err.message, ...(err.extra ?? {}) }, err.status as any)
    }
    const msg = err instanceof Error ? err.message : 'Unknown error'
    console.error(`[KasKu API Error] ${c.req.method} ${new URL(c.req.url).pathname}: ${msg}`)
    return c.json({ error: 'Terjadi kesalahan pada server' }, 500)
  })

  return app
}
