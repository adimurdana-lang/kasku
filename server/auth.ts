import crypto from 'node:crypto'
import type { Context } from 'hono'
import { getCookie } from 'hono/cookie'
import type { Row } from '@libsql/client'
import {
  DEMO_ACCOUNT_EMAIL,
  DEMO_AI_SESSION_LIMIT,
  DEMO_INACTIVITY_TTL_SECS,
  USER_AI_SESSION_LIMIT,
  deleteUserCascadeSafe,
  isDemoEmail,
  isEphemeralDemoEmail,
  type DbClient,
  type DbExecutor,
} from './db.js'
import { AppError } from './error.js'
import { nowUnix } from './money.js'

export const SESSION_COOKIE_NAME = 'kasku_session'
export const SESSION_TTL_SECS = 60 * 60 * 24 * 30 // 30 days
export const AUTH_RATE_WINDOW_SECS = 300 // 5 minutes
export const AUTH_RATE_MAX_ATTEMPTS = 15
export const GOOGLE_ONLY_HASH = '!google-oauth-only!'

export interface AuthUser {
  id: string
  name: string
  email: string
  base_currency: string
  cooling_threshold_minor: number
  is_admin: boolean
  is_demo: boolean
  ai_prompts_used: number
  ai_prompts_limit: number
  demo_ai_used?: number
  demo_ai_limit?: number
  onboarding_completed: boolean
  monthly_income_minor: number
  emergency_ratio_pct: number
  savings_goal_name: string
  savings_goal_target_minor: number
  savings_emergency_minor: number
  savings_locked_minor: number
  is_disabled: boolean
  must_change_password: boolean
}

export function rowToAuthUser(r: Row): AuthUser {
  const email = String(r.email)
  const isDemo = isDemoEmail(email)
  const aiUsed = Number(r.ai_prompts_used ?? 0)
  const aiLimit = isDemo ? DEMO_AI_SESSION_LIMIT : USER_AI_SESSION_LIMIT
  return {
    id: String(r.id),
    name: String(r.name),
    email: isDemo ? DEMO_ACCOUNT_EMAIL : email,
    base_currency: String(r.base_currency),
    cooling_threshold_minor: Number(r.cooling_threshold_minor ?? 0),
    is_admin: isDemo ? false : Number(r.is_admin ?? 0) !== 0,
    is_demo: isDemo,
    ai_prompts_used: aiUsed,
    ai_prompts_limit: aiLimit,
    ...(isDemo ? { demo_ai_used: aiUsed, demo_ai_limit: DEMO_AI_SESSION_LIMIT } : {}),
    onboarding_completed: Number(r.onboarding_completed ?? 0) !== 0,
    monthly_income_minor: Number(r.monthly_income_minor ?? 0),
    emergency_ratio_pct: Number(r.emergency_ratio_pct ?? 60),
    savings_goal_name: String(r.savings_goal_name ?? ''),
    savings_goal_target_minor: Number(r.savings_goal_target_minor ?? 0),
    savings_emergency_minor: Number(r.savings_emergency_minor ?? 0),
    savings_locked_minor: Number(r.savings_locked_minor ?? 0),
    is_disabled: Number(r.is_disabled ?? 0) !== 0,
    must_change_password: Number(r.must_change_password ?? 0) !== 0,
  }
}

export function validateStrongPassword(password: string): void {
  const len = [...password].length
  let hasLower = false
  let hasUpper = false
  let hasDigit = false
  let hasSymbol = false
  for (const ch of password) {
    const code = ch.charCodeAt(0)
    if (code >= 97 && code <= 122) hasLower = true
    else if (code >= 65 && code <= 90) hasUpper = true
    else if (code >= 48 && code <= 57) hasDigit = true
    else if (code >= 33 && code <= 126) hasSymbol = true
  }
  const classes = Number(hasLower) + Number(hasUpper) + Number(hasDigit) + Number(hasSymbol)
  if (len < 10 || len > 128 || classes < 3) {
    throw AppError.badRequest(
      'Password minimal 10 karakter dengan kombinasi minimal 3 jenis: huruf besar, huruf kecil, angka, atau simbol.',
    )
  }
}

export function generateInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const pick = (n: number) => {
    let out = ''
    for (let i = 0; i < n; i++) out += alphabet[crypto.randomInt(alphabet.length)]
    return out
  }
  return `KASKU-${pick(4)}-${pick(4)}`
}

export function generateTempPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const lower = 'abcdefghjkmnpqrstuvwxyz'
  const digit = '23456789'
  const u1 = upper[crypto.randomInt(upper.length)]
  const u2 = upper[crypto.randomInt(upper.length)]
  const l1 = lower[crypto.randomInt(lower.length)]
  const l2 = lower[crypto.randomInt(lower.length)]
  const d1 = digit[crypto.randomInt(digit.length)]
  const d2 = digit[crypto.randomInt(digit.length)]
  return `Kasku#${u1}${l1}${u2}${l2}${d1}${d2}`
}

function b64NoPadEncode(buf: Buffer): string {
  return buf.toString('base64').replace(/=+$/g, '')
}

function b64NoPadDecode(str: string): Buffer {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4))
  return Buffer.from(str + pad, 'base64')
}

const hasNativeArgon2 = typeof (crypto as any).argon2Sync === 'function'

/**
 * Hashes password in PHC Argon2id format compatible with existing Rust argon2 hashes.
 * Falls back to scrypt only on runtimes lacking Node 24's native crypto.argon2Sync.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16)
  if (hasNativeArgon2) {
    const m = 19456
    const t = 2
    const p = 1
    const tag: Buffer = (crypto as any).argon2Sync('argon2id', {
      message: password,
      nonce: salt,
      parallelism: p,
      tagLength: 32,
      memory: m,
      passes: t,
    })
    return `$argon2id$v=19$m=${m},t=${t},p=${p}$${b64NoPadEncode(salt)}$${b64NoPadEncode(tag)}`
  }
  const derived = crypto.scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1 })
  return `$scrypt$N=16384,r=8,p=1$${b64NoPadEncode(salt)}$${b64NoPadEncode(derived)}`
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || storedHash === GOOGLE_ONLY_HASH) {
    return false
  }
  try {
    if (storedHash.startsWith('$argon2id$')) {
      if (!hasNativeArgon2) return false
      const parts = storedHash.split('$')
      // ['', 'argon2id', 'v=19', 'm=...,t=...,p=...', salt, tag]
      if (parts.length !== 6) return false
      const paramStr = parts[3]
      const params: Record<string, number> = {}
      for (const kv of paramStr.split(',')) {
        const [k, v] = kv.split('=')
        params[k] = Number(v)
      }
      const m = params.m
      const t = params.t
      const p = params.p
      if (!Number.isInteger(m) || !Number.isInteger(t) || !Number.isInteger(p) || m < 1024 || t < 1 || p < 1) {
        return false
      }
      const salt = b64NoPadDecode(parts[4])
      const expected = b64NoPadDecode(parts[5])
      if (salt.length < 8 || expected.length < 16) return false
      const actual: Buffer = (crypto as any).argon2Sync('argon2id', {
        message: password,
        nonce: salt,
        parallelism: p,
        tagLength: expected.length,
        memory: m,
        passes: t,
      })
      return actual.length === expected.length && crypto.timingSafeEqual(actual, expected)
    }

    if (storedHash.startsWith('$scrypt$')) {
      const parts = storedHash.split('$')
      if (parts.length !== 5) return false
      const paramStr = parts[2]
      const params: Record<string, number> = {}
      for (const kv of paramStr.split(',')) {
        const [k, v] = kv.split('=')
        params[k] = Number(v)
      }
      const salt = b64NoPadDecode(parts[3])
      const expected = b64NoPadDecode(parts[4])
      const actual = crypto.scryptSync(password, salt, expected.length, {
        N: params.N || 16384,
        r: params.r || 8,
        p: params.p || 1,
      })
      return actual.length === expected.length && crypto.timingSafeEqual(actual, expected)
    }
  } catch {
    return false
  }
  return false
}

let cachedDummyHash: string | null = null
export function verifyDummyPassword(password: string): void {
  if (!cachedDummyHash) {
    cachedDummyHash = hashPassword('kasku_dummy_constant_time_check')
  }
  verifyPassword(password, cachedDummyHash)
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex')
}

export function extractClientIp(c: Context): string | null {
  const candidates = [
    c.req.header('x-vercel-forwarded-for'),
    c.req.header('cf-connecting-ip'),
    c.req.header('x-real-ip'),
    c.req.header('x-forwarded-for'),
  ]
  for (const raw of candidates) {
    if (!raw) continue
    const first = raw.split(',')[0]?.trim() || ''
    if (/^[0-9a-fA-F:.]{3,64}$/.test(first)) {
      return first
    }
  }
  return null
}

function deriveSecretKey(env: Record<string, string | undefined>): Buffer | null {
  const master = env.ENCRYPTION_KEY?.trim() || env.OAUTH_STATE_SECRET?.trim() || ''
  if (!master) return null
  return Buffer.from(
    crypto.hkdfSync(
      'sha256',
      Buffer.from(master, 'utf8'),
      Buffer.from('kasku-secret-v1', 'utf8'),
      Buffer.from('gemini-api-key', 'utf8'),
      32,
    ),
  )
}

export function encryptSecret(
  plaintext: string,
  env: Record<string, string | undefined>,
): string {
  const clean = plaintext.trim()
  if (!clean) return ''
  const key = deriveSecretKey(env)
  if (!key) return clean
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const ct = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `enc:v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${ct.toString('base64url')}`
}

export function decryptSecret(
  stored: string,
  env: Record<string, string | undefined>,
): string {
  const clean = stored.trim()
  if (!clean) return ''
  if (!clean.startsWith('enc:v1:')) return clean
  const key = deriveSecretKey(env)
  if (!key) return ''
  const parts = clean.split(':')
  if (parts.length !== 5) return ''
  try {
    const iv = Buffer.from(parts[2], 'base64url')
    const tag = Buffer.from(parts[3], 'base64url')
    const ct = Buffer.from(parts[4], 'base64url')
    if (iv.length !== 12 || tag.length !== 16) return ''
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAuthTag(tag)
    const pt = Buffer.concat([decipher.update(ct), decipher.final()])
    return pt.toString('utf8').trim()
  } catch {
    return ''
  }
}

export async function createSession(
  exec: DbExecutor,
  userId: string,
  ttlSecs: number = SESSION_TTL_SECS,
): Promise<string> {
  const token = crypto.randomBytes(32).toString('hex')
  const tokenHash = hashToken(token)
  const now = nowUnix()
  const expiresAt = now + ttlSecs

  await exec.execute({ sql: 'DELETE FROM sessions WHERE expires_at <= ?', args: [now] })
  await exec.execute({
    sql: 'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
    args: [crypto.randomUUID(), userId, tokenHash, expiresAt, now],
  })
  return token
}

export function isCookieSecure(env: Record<string, string | undefined> = process.env): boolean {
  return env.COOKIE_SECURE === 'true' || env.VERCEL === '1'
}

export function buildSessionCookie(
  token: string,
  env: Record<string, string | undefined> = process.env,
): string {
  const sec = isCookieSecure(env) ? '; Secure' : ''
  return `${SESSION_COOKIE_NAME}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL_SECS}${sec}`
}

export function buildClearCookie(env: Record<string, string | undefined> = process.env): string {
  const sec = isCookieSecure(env) ? '; Secure' : ''
  return `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${sec}`
}

export function extractSessionToken(c: Context): string | null {
  const val = getCookie(c, SESSION_COOKIE_NAME)
  return val && val.trim().length > 0 ? val.trim() : null
}

/**
 * Distributed SQLite/Turso fixed-window rate limiter safe for serverless instances.
 */
export async function checkRateLimit(
  exec: DbExecutor,
  key: string,
  windowSecs: number,
  maxAttempts: number,
): Promise<void> {
  const now = nowUnix()
  const cutoff = now - windowSecs

  // Opportunistic prune of stale rate-limit rows
  if (crypto.randomInt(20) === 0) {
    await exec.execute({
      sql: 'DELETE FROM rate_limits WHERE window_start <= ?',
      args: [now - 3600],
    }).catch(() => {})
  }

  const res = await exec.execute({
    sql: `INSERT INTO rate_limits (key, window_start, count)
          VALUES (?, ?, 1)
          ON CONFLICT(key) DO UPDATE SET
            count = CASE WHEN rate_limits.window_start <= ? THEN 1 ELSE rate_limits.count + 1 END,
            window_start = CASE WHEN rate_limits.window_start <= ? THEN ? ELSE rate_limits.window_start END
          RETURNING count`,
    args: [key, now, cutoff, cutoff, now],
  })

  const count = Number(res.rows[0]?.count ?? 1)
  if (count > maxAttempts) {
    throw AppError.tooManyRequests('Terlalu banyak percobaan. Tunggu beberapa menit lalu coba lagi.')
  }
}

export async function checkAuthRateLimit(exec: DbExecutor, key: string): Promise<void> {
  return checkRateLimit(exec, key, AUTH_RATE_WINDOW_SECS, AUTH_RATE_MAX_ATTEMPTS)
}

export async function loadAuthUser(exec: DbExecutor, userId: string): Promise<AuthUser> {
  const res = await exec.execute({
    sql: `SELECT id, name, email, base_currency, cooling_threshold_minor,
                 is_admin, onboarding_completed, monthly_income_minor,
                 emergency_ratio_pct, savings_goal_name,
                 savings_goal_target_minor, savings_emergency_minor,
                 savings_locked_minor, is_disabled, must_change_password
          FROM users WHERE id = ?`,
    args: [userId],
  })
  const row = res.rows[0]
  if (!row) throw AppError.notFound('User tidak ditemukan')
  return rowToAuthUser(row)
}

const DEMO_LOCKED_WRITE_PATHS = new Set([
  '/api/auth/me',
  '/api/auth/change-password',
  '/api/auth/logout-all',
  '/api/ai/config',
])

export async function consumeSessionAiPrompt(
  c: Context,
  db: DbClient,
  user: AuthUser,
): Promise<{ used: number; limit: number; is_demo: boolean }> {
  const token = extractSessionToken(c)
  if (!token) {
    throw AppError.unauthorized('Silakan login terlebih dahulu')
  }
  const tokenHash = hashToken(token)
  const limit = user.is_demo ? DEMO_AI_SESSION_LIMIT : USER_AI_SESSION_LIMIT

  const res = await db.execute({
    sql: `UPDATE sessions
          SET ai_prompts_used = ai_prompts_used + 1
          WHERE token_hash = ? AND ai_prompts_used < ?
          RETURNING ai_prompts_used`,
    args: [tokenHash, limit],
  })

  if (res.rows.length === 0) {
    if (user.is_demo) {
      throw new AppError(
        429,
        `Batas ${DEMO_AI_SESSION_LIMIT}x tanya AI di sesi demo ini sudah habis. Silakan login ulang untuk memulai sesi demo baru.`,
        {
          code: 'DEMO_AI_LIMIT',
          requires_relogin: true,
          ai_prompts_used: limit,
          ai_prompts_limit: limit,
          demo_ai_used: limit,
          demo_ai_limit: limit,
        },
      )
    }
    throw new AppError(
      429,
      `Batas ${limit}x pemakaian AI pada sesi ini sudah habis. Silakan login ulang untuk memulai sesi baru.`,
      {
        code: 'SESSION_AI_LIMIT',
        requires_relogin: true,
        ai_prompts_used: limit,
        ai_prompts_limit: limit,
      },
    )
  }

  return {
    used: Number(res.rows[0].ai_prompts_used ?? limit),
    limit,
    is_demo: user.is_demo,
  }
}

const authRequestCache = new WeakMap<Request, AuthUser>()

export async function requireAuth(c: Context, db: DbClient): Promise<AuthUser> {
  const method = c.req.method.toUpperCase()
  const rawReq = c.req.raw
  if (method === 'GET' && rawReq) {
    const cached = authRequestCache.get(rawReq)
    if (cached) return cached
  }
  const token = extractSessionToken(c)
  if (!token) {
    throw AppError.unauthorized('Silakan login terlebih dahulu')
  }
  const tokenHash = hashToken(token)
  const now = nowUnix()

  const res = await db.execute({
    sql: `SELECT u.id, u.name, u.email, u.base_currency, u.cooling_threshold_minor,
                 u.is_admin, u.onboarding_completed, u.monthly_income_minor,
                 u.emergency_ratio_pct, u.savings_goal_name,
                 u.savings_goal_target_minor, u.savings_emergency_minor,
                 u.savings_locked_minor, u.is_disabled, u.must_change_password,
                 s.ai_prompts_used, s.expires_at
          FROM sessions s
          JOIN users u ON u.id = s.user_id
          WHERE s.token_hash = ?`,
    args: [tokenHash],
  })
  const row = res.rows[0]
  if (!row) {
    throw AppError.unauthorized('Sesi berakhir, silakan login kembali')
  }
  const rawEmail = String(row.email)
  const expiresAt = Number(row.expires_at ?? 0)
  const isEphemeralDemo = isEphemeralDemoEmail(rawEmail)
  if (expiresAt <= now) {
    await db.execute({ sql: 'DELETE FROM sessions WHERE token_hash = ?', args: [tokenHash] }).catch(() => {})
    if (isEphemeralDemo) {
      await deleteUserCascadeSafe(db, String(row.id)).catch(() => {})
      throw AppError.unauthorized('Sesi demo berakhir setelah 5 menit tidak aktif. Silakan masuk demo lagi.')
    }
    throw AppError.unauthorized('Sesi berakhir, silakan login kembali')
  }
  if (isEphemeralDemo) {
    await db.execute({
      sql: 'UPDATE sessions SET expires_at = ? WHERE token_hash = ?',
      args: [now + DEMO_INACTIVITY_TTL_SECS, tokenHash],
    }).catch(() => {})
  }
  const user = rowToAuthUser(row)
  if (user.is_disabled) {
    throw AppError.forbidden('Akun dinonaktifkan oleh admin.')
  }
  const pathname = new URL(c.req.url).pathname
  if (user.is_demo && method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    if (DEMO_LOCKED_WRITE_PATHS.has(pathname)) {
      throw new AppError(
        403,
        'Profil, password, dan kunci AI dikunci di mode demo.',
        { code: 'DEMO_READ_ONLY' },
      )
    }
  }
  if (user.must_change_password) {
    const allowedWhileTemp =
      (pathname === '/api/auth/me' && c.req.method === 'GET') ||
      pathname === '/api/auth/change-password' ||
      pathname === '/api/auth/logout'
    if (!allowedWhileTemp) {
      throw AppError.forbidden('Wajib mengganti password sementara sebelum mengakses fitur lain.')
    }
  }
  if (method === 'GET' && rawReq) {
    authRequestCache.set(rawReq, user)
  }
  return user
}

export function requireAdmin(user: AuthUser): void {
  if (!user.is_admin) {
    throw AppError.forbidden('Akses khusus admin server.')
  }
}
