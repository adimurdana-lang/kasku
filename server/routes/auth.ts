import crypto from 'node:crypto'
import type { Context } from 'hono'
import type { DbClient } from '../db.js'
import {
  DEMO_ACCOUNT_EMAIL,
  DEMO_ACCOUNT_NAME,
  DEMO_INACTIVITY_TTL_SECS,
  createEphemeralDemoUser,
  deleteUserCascadeSafe,
  ensureDemoUser,
  getRegistrationMode,
  isAdminGeminiShared,
  isEphemeralDemoEmail,
  personaCoolingThreshold,
  purgeExpiredDemoSessions,
  seedUserDefaults,
} from '../db.js'
import {
  buildClearCookie,
  buildSessionCookie,
  checkAuthRateLimit,
  checkRateLimit,
  createSession,
  decryptSecret,
  extractClientIp,
  extractSessionToken,
  generateInviteCode,
  hashPassword,
  hashToken,
  loadAuthUser,
  requireAdmin,
  requireAuth,
  validateStrongPassword,
  verifyDummyPassword,
  verifyPassword,
} from '../auth.js'
import { AppError } from '../error.js'
import { currentMonthIso, nowUnix, todayIso, validateAmountBound, validateCurrency, validateIsoDate } from '../money.js'
import { writeAudit } from './admin.js'
import { maskKey } from './ai.js'
import { addMonthsIso } from './debts.js'

function isGoogleEnabled(env: Record<string, string | undefined>): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID?.trim() && env.GOOGLE_CLIENT_SECRET?.trim())
}

function nextDueFromDay(day: number): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = now.getMonth() + 1
  const d = now.getDate()
  const clamped = Math.max(1, Math.min(28, Math.floor(day)))
  if (clamped >= d) {
    return `${y}-${String(m).padStart(2, '0')}-${String(clamped).padStart(2, '0')}`
  }
  const ny = m === 12 ? y + 1 : y
  const nm = m === 12 ? 1 : m + 1
  return `${ny}-${String(nm).padStart(2, '0')}-${String(clamped).padStart(2, '0')}`
}

export async function getPolicy(
  c: Context,
  db: DbClient,
  env: Record<string, string | undefined>,
) {
  const [mode] = await getRegistrationMode(db, env)
  return c.json({
    registration_mode: mode,
    password_min_length: 10,
    require_classes: 3,
    google_enabled: isGoogleEnabled(env),
  })
}

export async function register(
  c: Context,
  db: DbClient,
  env: Record<string, string | undefined>,
) {
  const req = await c.req.json().catch(() => ({}))
  const name = String(req?.name ?? '').trim()
  const email = String(req?.email ?? '').trim().toLowerCase()
  const password = String(req?.password ?? '')

  await checkRateLimit(db, 'global:register', 300, 30)
  await checkAuthRateLimit(db, `register:${email}`)

  if (!name || [...name].length > 100) {
    throw AppError.badRequest('Nama wajib diisi (maks 100 karakter)')
  }
  if (!email.includes('@') || email.length < 5 || email.length > 160) {
    throw AppError.badRequest('Email tidak valid')
  }
  validateStrongPassword(password)

  const baseCurrency = validateCurrency(String(req?.base_currency || 'IDR'))
  const personaRaw = String(req?.persona || 'student_800k')
  const persona =
    personaRaw === 'tight_500k' || personaRaw === 'worker_flex' ? personaRaw : 'student_800k'
  const initialCooling = personaCoolingThreshold(baseCurrency, persona)
  const priorToken = extractSessionToken(c)
  const priorHash = priorToken ? hashToken(priorToken) : null
  const inviteInput = String(req?.invite_code ?? '').trim().toUpperCase() || null

  const pwHash = hashPassword(password)
  const userId = crypto.randomUUID()
  const now = nowUnix()

  const configuredAdminEmail = env.ADMIN_EMAIL?.trim().toLowerCase() || ''
  const isConfiguredAdmin = Boolean(configuredAdminEmail && email === configuredAdminEmail)

  const [regMode] = await getRegistrationMode(db, env)
  if (!isConfiguredAdmin && regMode === 'closed') {
    throw AppError.forbidden('Pendaftaran ditutup oleh pemilik server.')
  }

  let matchedInvite: { id: string; createdBy: string; code: string; label: string } | null = null
  if (!isConfiguredAdmin && regMode === 'invite_only') {
    if (!inviteInput) {
      throw AppError.forbidden('Kode undangan wajib diisi untuk mendaftar di server privat ini.')
    }
    const envCode = env.KASKU_INVITE_CODE?.trim().toUpperCase() || ''
    const envMatch = Boolean(envCode && envCode === inviteInput)
    if (!envMatch) {
      const invRes = await db.execute({
        sql: `SELECT id, created_by, code, label FROM invite_codes
              WHERE UPPER(code) = UPPER(?)
                AND revoked_at IS NULL
                AND uses_count < max_uses
                AND (expires_at IS NULL OR expires_at > ?)`,
        args: [inviteInput, now],
      })
      const inv = invRes.rows[0]
      if (!inv) {
        throw AppError.forbidden('Kode undangan tidak valid, sudah dipakai, atau kedaluwarsa.')
      }
      matchedInvite = {
        id: String(inv.id),
        createdBy: String(inv.created_by),
        code: String(inv.code),
        label: String(inv.label ?? ''),
      }
    }
  }

  const existRes = await db.execute({ sql: 'SELECT id FROM users WHERE email = ?', args: [email] })
  if (existRes.rows.length > 0) {
    throw AppError.conflict('Email sudah terdaftar')
  }

  const tx = await db.transaction('write')
  let token: string
  try {
    if (matchedInvite) {
      const upd = await tx.execute({
        sql: `UPDATE invite_codes
              SET uses_count = uses_count + 1
              WHERE id = ? AND revoked_at IS NULL AND uses_count < max_uses
                AND (expires_at IS NULL OR expires_at > ?)`,
        args: [matchedInvite.id, now],
      })
      if (upd.rowsAffected !== 1) {
        throw AppError.forbidden('Kode undangan tidak valid, sudah dipakai, atau kedaluwarsa.')
      }
    }
    if (priorHash) {
      await tx.execute({ sql: 'DELETE FROM sessions WHERE token_hash = ?', args: [priorHash] })
    }
    const cntRes = await tx.execute('SELECT COUNT(*) AS cnt FROM users')
    const userCount = Number(cntRes.rows[0]?.cnt ?? 0)
    const isAdmin = configuredAdminEmail ? (isConfiguredAdmin ? 1 : 0) : (userCount === 0 ? 1 : 0)
    await tx.execute({
      sql: `INSERT INTO users (
              id, name, email, password_hash, base_currency, cooling_threshold_minor,
              is_admin, onboarding_completed, monthly_income_minor,
              emergency_ratio_pct, savings_goal_name, savings_goal_target_minor,
              savings_emergency_minor, savings_locked_minor, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 60, '', 0, 0, 0, ?)`,
      args: [userId, name, email, pwHash, baseCurrency, initialCooling, isAdmin, now],
    })
    await seedUserDefaults(tx, userId, baseCurrency, persona)
    token = await createSession(tx, userId)
    await tx.commit()
  } catch (err) {
    await tx.rollback().catch(() => {})
    throw err
  } finally {
    tx.close()
  }

  if (matchedInvite) {
    const labelNote = matchedInvite.label ? ` (${matchedInvite.label})` : ''
    await writeAudit(
      db,
      matchedInvite.createdBy,
      'invite_used',
      userId,
      `Akun baru ${email} mendaftar via undangan ${matchedInvite.code}${labelNote}`,
    )
  }

  const authUser = await loadAuthUser(db, userId)
  c.header('Set-Cookie', buildSessionCookie(token, env))
  return c.json({ user: authUser }, 201)
}

export async function login(
  c: Context,
  db: DbClient,
  env: Record<string, string | undefined>,
) {
  const req = await c.req.json().catch(() => ({}))
  const rawId = String(req?.identifier ?? req?.email ?? req?.username ?? '').trim()
  const identifier = rawId.replace(/\s+/g, ' ').toLowerCase()
  const password = String(req?.password ?? '')

  await checkRateLimit(db, 'global:login', 300, 300)
  const clientIp = extractClientIp(c)
  if (clientIp) {
    await checkRateLimit(db, `ip_login:${clientIp}`, 300, 30)
  }
  await checkAuthRateLimit(db, `login:${identifier || 'empty'}`)

  const priorToken = extractSessionToken(c)
  const priorHash = priorToken ? hashToken(priorToken) : null

  if (!identifier || !password) {
    verifyDummyPassword(password)
    throw AppError.unauthorized('Username/email atau password salah')
  }

  // Ephemeral per-session demo sandbox: isolated copy of the 6-month positive preset,
  // writable during the session and deleted automatically on logout or expiry.
  const demoEnabled = env.KASKU_DEMO_ENABLED?.trim().toLowerCase() !== 'false'
  const demoPass = env.KASKU_DEMO_PASSWORD?.trim() || 'kasku123'
  const isDemoAttempt =
    demoEnabled &&
    (identifier === DEMO_ACCOUNT_EMAIL ||
      identifier === DEMO_ACCOUNT_NAME.toLowerCase() ||
      identifier === 'akun demo') &&
    password === demoPass

  if (isDemoAttempt) {
    const pwHash = hashPassword(demoPass)
    await ensureDemoUser(db, pwHash)
    const masterRes = await db.execute({
      sql: 'SELECT is_disabled FROM users WHERE LOWER(email) = ? LIMIT 1',
      args: [DEMO_ACCOUNT_EMAIL],
    })
    if (Number(masterRes.rows[0]?.is_disabled ?? 0) !== 0) {
      throw AppError.forbidden('Akun ini sedang dinonaktifkan oleh admin.')
    }
    if (priorHash) {
      const priorRes = await db.execute({
        sql: 'SELECT s.user_id, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?',
        args: [priorHash],
      })
      await db.execute({ sql: 'DELETE FROM sessions WHERE token_hash = ?', args: [priorHash] }).catch(() => {})
      const pRow = priorRes.rows[0]
      if (pRow && isEphemeralDemoEmail(String(pRow.email))) {
        await deleteUserCascadeSafe(db, String(pRow.user_id)).catch(() => {})
      }
    }
    await purgeExpiredDemoSessions(db).catch(() => {})
    const ephemeralId = await createEphemeralDemoUser(db, pwHash)
    const token = await createSession(db, ephemeralId, DEMO_INACTIVITY_TTL_SECS)
    const authUser = await loadAuthUser(db, ephemeralId)
    c.header('Set-Cookie', buildSessionCookie(token, env))
    return c.json({ user: authUser })
  }

  let matchedRow: { id: string; isDisabled: boolean } | null = null
  let checkedAny = false

  if (identifier.includes('@')) {
    const res = await db.execute({
      sql: 'SELECT id, password_hash, is_disabled FROM users WHERE LOWER(email) = ?',
      args: [identifier],
    })
    const row = res.rows[0]
    if (row) {
      checkedAny = true
      if (verifyPassword(password, String(row.password_hash))) {
        matchedRow = { id: String(row.id), isDisabled: Number(row.is_disabled ?? 0) !== 0 }
      }
    }
  } else {
    // 1) Try matching unique username (display name); refuse ambiguous names to prevent Argon2id amplification
    const nameRes = await db.execute({
      sql: 'SELECT id, password_hash, is_disabled FROM users WHERE LOWER(TRIM(name)) = ? LIMIT 2',
      args: [identifier],
    })
    if (nameRes.rows.length === 1) {
      const row = nameRes.rows[0]
      checkedAny = true
      if (verifyPassword(password, String(row.password_hash))) {
        matchedRow = { id: String(row.id), isDisabled: Number(row.is_disabled ?? 0) !== 0 }
      }
    }

    // 2) Fallback: check local-part as @gmail.com email (skip if identifier contains whitespace)
    if (!matchedRow && !identifier.includes(' ')) {
      const gmailRes = await db.execute({
        sql: 'SELECT id, password_hash, is_disabled FROM users WHERE LOWER(email) = ?',
        args: [`${identifier}@gmail.com`],
      })
      const gRow = gmailRes.rows[0]
      if (gRow) {
        checkedAny = true
        if (verifyPassword(password, String(gRow.password_hash))) {
          matchedRow = { id: String(gRow.id), isDisabled: Number(gRow.is_disabled ?? 0) !== 0 }
        }
      }
    }
  }

  if (!checkedAny) {
    verifyDummyPassword(password)
  }
  if (!matchedRow) {
    throw AppError.unauthorized('Username/email atau password salah')
  }
  if (matchedRow.isDisabled) {
    throw AppError.forbidden('Akun ini sedang dinonaktifkan oleh admin.')
  }

  const id = matchedRow.id
  if (priorHash) {
    const priorRes = await db.execute({
      sql: 'SELECT s.user_id, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?',
      args: [priorHash],
    })
    await db.execute({ sql: 'DELETE FROM sessions WHERE token_hash = ?', args: [priorHash] })
    const pRow = priorRes.rows[0]
    if (pRow && isEphemeralDemoEmail(String(pRow.email))) {
      await deleteUserCascadeSafe(db, String(pRow.user_id)).catch(() => {})
    }
  }
  const token = await createSession(db, id)
  const authUser = await loadAuthUser(db, id)
  c.header('Set-Cookie', buildSessionCookie(token, env))
  return c.json({ user: authUser })
}

export async function logout(
  c: Context,
  db: DbClient,
  env: Record<string, string | undefined>,
) {
  const token = extractSessionToken(c)
  if (token) {
    const tokenHash = hashToken(token)
    const sessRes = await db.execute({
      sql: 'SELECT s.user_id, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?',
      args: [tokenHash],
    }).catch(() => ({ rows: [] as any[] }))
    await db.execute({ sql: 'DELETE FROM sessions WHERE token_hash = ?', args: [tokenHash] }).catch(() => {})
    const row = sessRes.rows[0]
    if (row && isEphemeralDemoEmail(String(row.email))) {
      await deleteUserCascadeSafe(db, String(row.user_id)).catch(() => {})
    }
  }
  c.header('Set-Cookie', buildClearCookie(env))
  return c.json({ ok: true })
}

export async function logoutAll(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const token = extractSessionToken(c)
  const res = token
    ? await db.execute({
        sql: 'DELETE FROM sessions WHERE user_id = ? AND token_hash != ?',
        args: [user.id, hashToken(token)],
      })
    : await db.execute({
        sql: 'DELETE FROM sessions WHERE user_id = ?',
        args: [user.id],
      })
  return c.json({ ok: true, revoked_sessions: res.rowsAffected })
}

export async function listSessions(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const curToken = extractSessionToken(c)
  const curHash = curToken ? hashToken(curToken) : null
  const now = nowUnix()

  const res = await db.execute({
    sql: `SELECT id, token_hash, created_at, expires_at
          FROM sessions
          WHERE user_id = ? AND expires_at > ?
          ORDER BY created_at DESC`,
    args: [user.id, now],
  })
  const sessions = res.rows.map((r) => ({
    id: String(r.id),
    created_at: Number(r.created_at ?? 0),
    expires_at: Number(r.expires_at ?? 0),
    is_current: curHash !== null && curHash === String(r.token_hash),
  }))
  return c.json({ sessions })
}

export async function changePassword(
  c: Context,
  db: DbClient,
  env: Record<string, string | undefined>,
) {
  const user = await requireAuth(c, db)
  await checkRateLimit(db, `pw:${user.id}`, 300, 10)
  const req = await c.req.json().catch(() => ({}))
  const curPw = String(req?.current_password ?? '')
  const newPw = String(req?.new_password ?? '')
  validateStrongPassword(newPw)

  const hadCur = extractSessionToken(c) !== null
  const res = await db.execute({ sql: 'SELECT password_hash FROM users WHERE id = ?', args: [user.id] })
  const currentHash = String(res.rows[0]?.password_hash ?? '')

  if (!verifyPassword(curPw, currentHash)) {
    throw AppError.unauthorized('Password saat ini salah')
  }
  const newHash = hashPassword(newPw)

  const tx = await db.transaction('write')
  let newToken: string
  let revokedOther = 0
  try {
    await tx.execute({
      sql: 'UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?',
      args: [newHash, user.id],
    })
    const delRes = await tx.execute({ sql: 'DELETE FROM sessions WHERE user_id = ?', args: [user.id] })
    revokedOther = Math.max(0, delRes.rowsAffected - (hadCur ? 1 : 0))
    newToken = await createSession(tx, user.id)
    await tx.commit()
  } catch (err) {
    await tx.rollback().catch(() => {})
    throw err
  } finally {
    tx.close()
  }

  c.header('Set-Cookie', buildSessionCookie(newToken, env))
  return c.json({ ok: true, revoked_sessions: revokedOther })
}

export async function me(
  c: Context,
  db: DbClient,
  env: Record<string, string | undefined>,
) {
  const user = await requireAuth(c, db)
  const ukRes = await db.execute({
    sql: 'SELECT gemini_api_key FROM user_ai_settings WHERE user_id = ?',
    args: [user.id],
  })
  const rawUserKey = ukRes.rows[0]?.gemini_api_key ? String(ukRes.rows[0].gemini_api_key) : ''
  const userKey = decryptSecret(rawUserKey, env)
  const envKey = env.GEMINI_API_KEY?.trim() || ''

  let sharedAdminKeyExists = false
  if (!userKey && (await isAdminGeminiShared(db))) {
    const skRes = await db.execute(
      `SELECT s.gemini_api_key FROM user_ai_settings s
       JOIN users u ON u.id = s.user_id
       WHERE u.is_admin = 1 AND TRIM(s.gemini_api_key) != ''
       LIMIT 1`,
    )
    const rawAdminKey = skRes.rows[0]?.gemini_api_key ? String(skRes.rows[0].gemini_api_key) : ''
    sharedAdminKeyExists = Boolean(decryptSecret(rawAdminKey, env))
  }

  let geminiEnabled = false
  let geminiSource: 'user' | 'env' | 'shared' | 'none' = 'none'
  let geminiKeyHint: string | null = null
  if (userKey) {
    geminiEnabled = true
    geminiSource = 'user'
    geminiKeyHint = maskKey(userKey)
  } else if (envKey) {
    geminiEnabled = true
    geminiSource = 'env'
    geminiKeyHint = maskKey(envKey)
  } else if (sharedAdminKeyExists) {
    geminiEnabled = true
    geminiSource = 'shared'
    geminiKeyHint = null
  }

  return c.json({
    user,
    gemini_enabled: geminiEnabled,
    gemini_source: geminiSource,
    gemini_key_hint: geminiKeyHint,
  })
}

export async function updateMe(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const req = await c.req.json().catch(() => ({}))

  const rawName = req?.name !== undefined ? String(req.name).trim() : ''
  const name = rawName && [...rawName].length <= 100 ? rawName : user.name
  const baseCurrency =
    req?.base_currency !== undefined && String(req.base_currency).trim()
      ? validateCurrency(String(req.base_currency))
      : user.base_currency
  let threshold = user.cooling_threshold_minor
  if (req?.cooling_threshold_minor !== undefined && req.cooling_threshold_minor !== null) {
    const v = Number(req.cooling_threshold_minor)
    if (v < 0) throw AppError.badRequest('Ambang tunggu tidak boleh negatif')
    threshold = validateAmountBound(Math.trunc(v))
  }

  await db.execute({
    sql: 'UPDATE users SET name = ?, base_currency = ?, cooling_threshold_minor = ? WHERE id = ?',
    args: [name, baseCurrency, threshold, user.id],
  })
  return c.json({ user: await loadAuthUser(db, user.id) })
}

export async function updateSavings(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const req = await c.req.json().catch(() => ({}))

  const ratio =
    req?.emergency_ratio_pct !== undefined
      ? Math.max(10, Math.min(90, Math.trunc(Number(req.emergency_ratio_pct))))
      : user.emergency_ratio_pct
  const goalName =
    req?.savings_goal_name !== undefined
      ? [...String(req.savings_goal_name).trim()].slice(0, 80).join('')
      : user.savings_goal_name

  const readNonNeg = (raw: unknown, fallback: number, msg: string) => {
    if (raw === undefined || raw === null) return fallback
    const v = Math.trunc(Number(raw))
    if (v < 0) throw AppError.badRequest(msg)
    return validateAmountBound(v)
  }

  const goalTarget = readNonNeg(
    req?.savings_goal_target_minor,
    user.savings_goal_target_minor,
    'Target tabungan tidak boleh negatif',
  )
  const emergencyBal = readNonNeg(
    req?.savings_emergency_minor,
    user.savings_emergency_minor,
    'Saldo dana darurat tidak boleh negatif',
  )
  const lockedBal = readNonNeg(
    req?.savings_locked_minor,
    user.savings_locked_minor,
    'Saldo target kunci tidak boleh negatif',
  )

  await db.execute({
    sql: `UPDATE users
          SET emergency_ratio_pct = ?,
              savings_goal_name = ?,
              savings_goal_target_minor = ?,
              savings_emergency_minor = ?,
              savings_locked_minor = ?
          WHERE id = ?`,
    args: [ratio, goalName, goalTarget, emergencyBal, lockedBal, user.id],
  })
  return c.json({ user: await loadAuthUser(db, user.id) })
}

export async function completeOnboarding(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const req = await c.req.json().catch(() => ({}))

  if (req?.skip) {
    await db.execute({ sql: 'UPDATE users SET onboarding_completed = 1 WHERE id = ?', args: [user.id] })
    return c.json({ ok: true, user: await loadAuthUser(db, user.id) })
  }

  const baseCurrency =
    req?.base_currency && String(req.base_currency).trim()
      ? validateCurrency(String(req.base_currency))
      : user.base_currency
  const readNonNeg = (raw: unknown, fallback: number, msg: string) => {
    if (raw === undefined || raw === null) return fallback
    const v = Math.trunc(Number(raw))
    if (v < 0) throw AppError.badRequest(msg)
    return validateAmountBound(v)
  }
  const monthlyIncome = readNonNeg(
    req?.monthly_income_minor,
    user.monthly_income_minor,
    'Pemasukan bulanan tidak boleh negatif',
  )
  const coolingThreshold = readNonNeg(
    req?.cooling_threshold_minor,
    user.cooling_threshold_minor,
    'Ambang tunggu tidak boleh negatif',
  )
  const emergencyRatio =
    req?.emergency_ratio_pct !== undefined
      ? Math.max(10, Math.min(90, Math.trunc(Number(req.emergency_ratio_pct))))
      : user.emergency_ratio_pct
  const goalName =
    req?.savings_goal_name !== undefined
      ? [...String(req.savings_goal_name).trim()].slice(0, 80).join('')
      : user.savings_goal_name
  const goalTarget = readNonNeg(
    req?.savings_goal_target_minor,
    user.savings_goal_target_minor,
    'Target tabungan tidak boleh negatif',
  )

  const month = currentMonthIso()
  const now = nowUnix()

  const tx = await db.transaction('write')
  try {
    await tx.execute({
      sql: `UPDATE users
            SET base_currency = ?, cooling_threshold_minor = ?, monthly_income_minor = ?,
                emergency_ratio_pct = ?, savings_goal_name = ?, savings_goal_target_minor = ?,
                onboarding_completed = 1
            WHERE id = ?`,
      args: [baseCurrency, coolingThreshold, monthlyIncome, emergencyRatio, goalName, goalTarget, user.id],
    })

    if (Array.isArray(req?.budgets)) {
      for (const b of req.budgets) {
        const bucket = String(b?.bucket ?? '')
        if (!['needs', 'education', 'hedon', 'savings'].includes(bucket)) continue
        const lim = validateAmountBound(Math.max(0, Math.trunc(Number(b?.limit_minor ?? 0))))
        const ex = await tx.execute({
          sql: `SELECT id FROM monthly_budgets
                WHERE user_id = ? AND month = ? AND bucket = ? AND category_id IS NULL`,
          args: [user.id, month, bucket],
        })
        if (ex.rows[0]?.id) {
          await tx.execute({
            sql: 'UPDATE monthly_budgets SET limit_minor = ? WHERE id = ?',
            args: [lim, String(ex.rows[0].id)],
          })
        } else {
          await tx.execute({
            sql: `INSERT INTO monthly_budgets (id, user_id, month, bucket, category_id, limit_minor)
                  VALUES (?, ?, ?, ?, NULL, ?)`,
            args: [crypto.randomUUID(), user.id, month, bucket, lim],
          })
        }
      }
    }

    if (Array.isArray(req?.wallets)) {
      for (const w of req.wallets.slice(0, 6)) {
        const wname = String(w?.name ?? '').trim()
        if (!wname || [...wname].length > 60) continue
        const rawType = String(w?.acct_type ?? 'ewallet')
        const wtype = ['cash', 'bank', 'ewallet', 'savings'].includes(rawType) ? rawType : 'ewallet'
        const bal = validateAmountBound(Math.max(0, Math.trunc(Number(w?.initial_balance_minor ?? 0))))
        const ex = await tx.execute({
          sql: `SELECT id FROM accounts
                WHERE user_id = ? AND LOWER(name) = LOWER(?) AND is_archived = 0 LIMIT 1`,
          args: [user.id, wname],
        })
        if (ex.rows[0]?.id) {
          await tx.execute({
            sql: 'UPDATE accounts SET initial_balance_minor = ?, currency = ? WHERE id = ?',
            args: [bal, baseCurrency, String(ex.rows[0].id)],
          })
        } else {
          await tx.execute({
            sql: `INSERT INTO accounts (id, user_id, name, type, currency, initial_balance_minor, is_archived, created_at)
                  VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
            args: [crypto.randomUUID(), user.id, wname, wtype, baseCurrency, bal, now],
          })
        }
      }
    }

    const acctRes = await tx.execute({
      sql: 'SELECT id FROM accounts WHERE user_id = ? AND is_archived = 0 ORDER BY created_at ASC LIMIT 1',
      args: [user.id],
    })
    const defaultAcct = acctRes.rows[0]?.id ? String(acctRes.rows[0].id) : null

    if (Array.isArray(req?.recurring) && defaultAcct) {
      for (const item of req.recurring.slice(0, 12)) {
        const rname = String(item?.name ?? '').trim()
        const amtRaw = Math.trunc(Number(item?.amount_minor ?? 0))
        if (!rname || [...rname].length > 80 || amtRaw <= 0) continue
        const amt = validateAmountBound(amtRaw)
        const targetBucket = String(item?.bucket || 'needs')
        const rLow = rname.toLowerCase()
        const preferTerms =
          /bensin|fuel|transport|pertalite|pertamax|bbm/.test(rLow)
            ? ['bensin', 'transport']
            : /kuota|wifi|internet|kost|sewa|listrik|data|rent|dorm/.test(rLow)
            ? ['kuota', 'utilitas']
            : /skincare|perawatan|care/.test(rLow)
            ? ['skincare', 'perawatan']
            : /langganan|digital|antigravity|kerja|ai|subs|subscription/.test(rLow)
            ? ['kerja', 'tools', 'hobi']
            : []
        let catRes: { rows: Array<Record<string, unknown>> } = { rows: [] }
        for (const term of preferTerms) {
          const found = await tx.execute({
            sql: `SELECT id FROM categories
                  WHERE user_id = ? AND kind = 'expense' AND LOWER(name) LIKE ? AND is_archived = 0 LIMIT 1`,
            args: [user.id, `%${term}%`],
          })
          if (found.rows.length > 0) {
            catRes = found
            break
          }
        }
        if (catRes.rows.length === 0) {
          catRes = await tx.execute({
            sql: `SELECT id FROM categories
                  WHERE user_id = ? AND kind = 'expense' AND bucket = ? AND is_archived = 0 LIMIT 1`,
            args: [user.id, targetBucket],
          })
        }
        if (catRes.rows.length === 0) {
          catRes = await tx.execute({
            sql: `SELECT id FROM categories WHERE user_id = ? AND kind = 'expense' AND is_archived = 0 LIMIT 1`,
            args: [user.id],
          })
        }
        const cid = catRes.rows[0]?.id ? String(catRes.rows[0].id) : null
        if (!cid) continue
        const dup = await tx.execute({
          sql: `SELECT id FROM recurring_rules
                WHERE user_id = ? AND LOWER(name) = LOWER(?) AND is_active = 1 LIMIT 1`,
          args: [user.id, rname],
        })
        if (dup.rows.length > 0) continue
        const day = Math.max(1, Math.min(28, Math.trunc(Number(item?.day_of_month ?? 1))))
        const due = nextDueFromDay(day)
        await tx.execute({
          sql: `INSERT INTO recurring_rules (id, user_id, account_id, category_id, name, amount_minor, currency, frequency, day_of_month, next_due_date, is_essential, is_active, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'monthly', ?, ?, ?, 1, ?)`,
          args: [
            crypto.randomUUID(),
            user.id,
            defaultAcct,
            cid,
            rname,
            amt,
            baseCurrency,
            day,
            due,
            item?.is_essential ? 1 : 0,
            now,
          ],
        })
      }
    }

    if (Array.isArray(req?.debts)) {
      for (const item of req.debts.slice(0, 6)) {
        const dname = String(item?.name ?? '').trim()
        const lender = String(item?.lender ?? 'PayLater').trim() || 'PayLater'
        if (!dname || [...dname].length > 100) continue
        const rawKind = String(item?.kind || 'paylater').toLowerCase()
        const dkind = rawKind === 'personal' || rawKind === 'installment' ? rawKind : 'paylater'
        const baseDue =
          item?.due_date && String(item.due_date).trim()
            ? validateIsoDate(String(item.due_date))
            : todayIso()
        const rawInsts = Array.isArray(item?.installments) ? item.installments.slice(0, 36) : []
        const insts: Array<{ no: number; dueDate: string; amountMinor: number }> = []
        let sumAmt = 0
        for (let i = 0; i < rawInsts.length; i++) {
          const amtRaw = Math.trunc(Number(rawInsts[i]?.amount_minor ?? 0))
          if (amtRaw <= 0) continue
          const amt = validateAmountBound(amtRaw)
          const due =
            rawInsts[i]?.due_date && String(rawInsts[i].due_date).trim()
              ? validateIsoDate(String(rawInsts[i].due_date))
              : addMonthsIso(baseDue, insts.length)
          insts.push({ no: insts.length + 1, dueDate: due, amountMinor: amt })
          sumAmt += amt
        }
        if (insts.length === 0 || sumAmt <= 0) continue
        const debtId = crypto.randomUUID()
        await tx.execute({
          sql: `INSERT INTO debts (
                  id, user_id, name, lender, kind, principal_minor, remaining_minor,
                  monthly_installment_minor, interest_rate_pct, currency, due_date, note, status, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 'active', ?)`,
          args: [
            debtId,
            user.id,
            dname,
            lender.slice(0, 100),
            dkind,
            sumAmt,
            sumAmt,
            insts[0].amountMinor,
            baseCurrency,
            insts[0].dueDate,
            'Dicatat saat setup awal',
            now,
          ],
        })
        for (const inst of insts) {
          await tx.execute({
            sql: `INSERT INTO debt_installments (
                    id, debt_id, user_id, installment_no, due_date, amount_minor, paid_minor, status, paid_at, created_at
                  ) VALUES (?, ?, ?, ?, ?, ?, 0, 'pending', NULL, ?)`,
            args: [crypto.randomUUID(), debtId, user.id, inst.no, inst.dueDate, inst.amountMinor, now],
          })
        }
      }
    }

    await tx.commit()
  } catch (err) {
    await tx.rollback().catch(() => {})
    throw err
  } finally {
    tx.close()
  }

  return c.json({ ok: true, user: await loadAuthUser(db, user.id) })
}

export async function listInvites(
  c: Context,
  db: DbClient,
  env: Record<string, string | undefined>,
) {
  const user = await requireAuth(c, db)
  requireAdmin(user)
  const [mode, envLocked] = await getRegistrationMode(db, env)
  const res = await db.execute(
    `SELECT id, code, label, max_uses, uses_count, expires_at, created_at, revoked_at
     FROM invite_codes
     ORDER BY created_at DESC
     LIMIT 50`,
  )
  const invites = res.rows.map((r) => ({
    id: String(r.id),
    code: String(r.code),
    label: String(r.label ?? ''),
    max_uses: Number(r.max_uses ?? 1),
    uses_count: Number(r.uses_count ?? 0),
    expires_at: r.expires_at !== null && r.expires_at !== undefined ? Number(r.expires_at) : null,
    created_at: Number(r.created_at ?? 0),
    revoked_at: r.revoked_at !== null && r.revoked_at !== undefined ? Number(r.revoked_at) : null,
  }))
  return c.json({ registration_mode: mode, env_locked: envLocked, invites })
}

export async function setRegistrationMode(
  c: Context,
  db: DbClient,
  env: Record<string, string | undefined>,
) {
  const user = await requireAuth(c, db)
  requireAdmin(user)
  const req = await c.req.json().catch(() => ({}))
  const mode = String(req?.mode ?? '').trim().toLowerCase()
  if (!['open', 'invite_only', 'closed'].includes(mode)) {
    throw AppError.badRequest('Mode registrasi tidak valid.')
  }
  const [, envLocked] = await getRegistrationMode(db, env)
  if (envLocked) {
    throw AppError.badRequest('Mode registrasi dikunci oleh environment variable server.')
  }
  await db.execute({
    sql: `INSERT INTO app_settings (key, value, updated_at)
          VALUES ('registration_mode', ?, ?)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    args: [mode, nowUnix()],
  })
  await writeAudit(db, user.id, 'set_registration_mode', null, `Mengubah mode registrasi menjadi ${mode}`)
  return c.json({ ok: true, registration_mode: mode })
}

export async function createInvite(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  requireAdmin(user)
  await checkRateLimit(db, `invite:${user.id}`, 300, 20)
  const req = await c.req.json().catch(() => ({}))
  const label = [...String(req?.label ?? '').trim()].slice(0, 60).join('')
  const maxUses = Math.max(1, Math.min(50, Math.trunc(Number(req?.max_uses ?? 1) || 1)))
  const now = nowUnix()
  const expDays = Number(req?.expires_in_days ?? 0)
  const expiresAt = expDays > 0 ? now + Math.max(1, Math.min(365, Math.trunc(expDays))) * 86_400 : null
  const id = crypto.randomUUID()
  const code = generateInviteCode()

  await db.execute({
    sql: `INSERT INTO invite_codes (id, code, label, max_uses, uses_count, expires_at, created_by, created_at, revoked_at)
          VALUES (?, ?, ?, ?, 0, ?, ?, ?, NULL)`,
    args: [id, code, label, maxUses, expiresAt, user.id, now],
  })
  const labelNote = label ? ` · ${label}` : ''
  await writeAudit(
    db,
    user.id,
    'create_invite',
    null,
    `Membuat kode undangan ${code} (maks ${maxUses}x)${labelNote}`,
  )

  return c.json(
    {
      invite: {
        id,
        code,
        label,
        max_uses: maxUses,
        uses_count: 0,
        expires_at: expiresAt,
        created_at: now,
        revoked_at: null,
      },
    },
    201,
  )
}

export async function revokeInvite(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  requireAdmin(user)
  const id = c.req.param('id') ?? ''
  const found = await db.execute({
    sql: 'SELECT code FROM invite_codes WHERE id = ? AND revoked_at IS NULL',
    args: [id],
  })
  const code = found.rows[0]?.code ? String(found.rows[0].code) : null
  if (!code) throw AppError.notFound('Kode undangan tidak ditemukan atau sudah dicabut.')
  await db.execute({
    sql: 'UPDATE invite_codes SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL',
    args: [nowUnix(), id],
  })
  await writeAudit(db, user.id, 'revoke_invite', null, `Mencabut kode undangan ${code}`)
  return c.json({ ok: true })
}

export async function exportBackup(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  await checkRateLimit(db, `export:${user.id}`, 300, 20)

  const [accountsRes, catsRes, budgetsRes, recRes, coolRes, txRes, debtsRes, debtInstRes, recvRes] = await Promise.all([
    db.execute({
      sql: `SELECT id, name, type, currency, initial_balance_minor, is_archived,
                   interest_rate_pa, interest_payout, interest_tax_mode, last_interest_date, created_at
            FROM accounts WHERE user_id = ? ORDER BY created_at ASC`,
      args: [user.id],
    }),
    db.execute({
      sql: 'SELECT id, name, kind, bucket, color, icon, is_archived FROM categories WHERE user_id = ?',
      args: [user.id],
    }),
    db.execute({
      sql: 'SELECT id, month, bucket, category_id, limit_minor, priority FROM monthly_budgets WHERE user_id = ? ORDER BY month DESC',
      args: [user.id],
    }),
    db.execute({
      sql: 'SELECT id, account_id, category_id, name, amount_minor, currency, frequency, day_of_month, next_due_date, is_essential, is_active FROM recurring_rules WHERE user_id = ?',
      args: [user.id],
    }),
    db.execute({
      sql: 'SELECT id, category_id, name, amount_minor, currency, reason, unlock_at, status, created_at FROM cooling_items WHERE user_id = ? ORDER BY created_at DESC',
      args: [user.id],
    }),
    db.execute({
      sql: 'SELECT id, type, account_id, to_account_id, category_id, amount_minor, currency, base_amount_minor, occurred_at, note, source, worth_it, created_at FROM transactions WHERE user_id = ? ORDER BY occurred_at DESC, created_at DESC',
      args: [user.id],
    }),
    db.execute({
      sql: 'SELECT id, name, lender, kind, principal_minor, remaining_minor, monthly_installment_minor, interest_rate_pct, currency, due_date, note, status, created_at FROM debts WHERE user_id = ? ORDER BY created_at DESC',
      args: [user.id],
    }),
    db.execute({
      sql: 'SELECT id, debt_id, installment_no, due_date, amount_minor, paid_minor, status, paid_at, created_at FROM debt_installments WHERE user_id = ? ORDER BY debt_id ASC, installment_no ASC',
      args: [user.id],
    }),
    db.execute({
      sql: 'SELECT id, title, person_name, total_bill_minor, amount_minor, paid_minor, currency, due_date, note, status, created_at FROM receivables WHERE user_id = ? ORDER BY created_at DESC',
      args: [user.id],
    }),
  ])

  const payload = {
    format: 'kasku-backup-v1',
    exported_at: new Date().toISOString(),
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      base_currency: user.base_currency,
      cooling_threshold_minor: user.cooling_threshold_minor,
      monthly_income_minor: user.monthly_income_minor,
      emergency_ratio_pct: user.emergency_ratio_pct,
      savings_goal_name: user.savings_goal_name,
      savings_goal_target_minor: user.savings_goal_target_minor,
      savings_emergency_minor: user.savings_emergency_minor,
      savings_locked_minor: user.savings_locked_minor,
    },
    accounts: accountsRes.rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      type: String(r.type),
      currency: String(r.currency),
      initial_balance_minor: Number(r.initial_balance_minor ?? 0),
      is_archived: Number(r.is_archived ?? 0) !== 0,
      interest_rate_pa: Number(r.interest_rate_pa ?? 0),
      interest_payout: String(r.interest_payout ?? 'none'),
      interest_tax_mode: String(r.interest_tax_mode ?? 'auto_id'),
      last_interest_date: r.last_interest_date !== null ? String(r.last_interest_date) : null,
      created_at: Number(r.created_at ?? 0),
    })),
    categories: catsRes.rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      kind: String(r.kind),
      bucket: r.bucket !== null ? String(r.bucket) : null,
      color: String(r.color),
      icon: String(r.icon),
      is_archived: Number(r.is_archived ?? 0) !== 0,
    })),
    monthly_budgets: budgetsRes.rows.map((r) => ({
      id: String(r.id),
      month: String(r.month),
      bucket: String(r.bucket),
      category_id: r.category_id !== null ? String(r.category_id) : null,
      limit_minor: Number(r.limit_minor ?? 0),
      priority: Number(r.priority ?? 2),
    })),
    recurring_rules: recRes.rows.map((r) => ({
      id: String(r.id),
      account_id: String(r.account_id),
      category_id: String(r.category_id),
      name: String(r.name),
      amount_minor: Number(r.amount_minor ?? 0),
      currency: String(r.currency),
      frequency: String(r.frequency),
      day_of_month: Number(r.day_of_month ?? 1),
      next_due_date: String(r.next_due_date),
      is_essential: Number(r.is_essential ?? 0) !== 0,
      is_active: Number(r.is_active ?? 0) !== 0,
    })),
    cooling_items: coolRes.rows.map((r) => ({
      id: String(r.id),
      category_id: r.category_id !== null ? String(r.category_id) : null,
      name: String(r.name),
      amount_minor: Number(r.amount_minor ?? 0),
      currency: String(r.currency),
      reason: String(r.reason ?? ''),
      unlock_at: Number(r.unlock_at ?? 0),
      status: String(r.status),
      created_at: Number(r.created_at ?? 0),
    })),
    transactions: txRes.rows.map((r) => ({
      id: String(r.id),
      type: String(r.type),
      account_id: String(r.account_id),
      to_account_id: r.to_account_id !== null ? String(r.to_account_id) : null,
      category_id: r.category_id !== null ? String(r.category_id) : null,
      amount_minor: Number(r.amount_minor ?? 0),
      currency: String(r.currency),
      base_amount_minor: Number(r.base_amount_minor ?? 0),
      occurred_at: String(r.occurred_at),
      note: String(r.note ?? ''),
      source: String(r.source),
      worth_it: r.worth_it !== null ? String(r.worth_it) : null,
      created_at: Number(r.created_at ?? 0),
    })),
    debts: debtsRes.rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      lender: String(r.lender),
      kind: String(r.kind),
      principal_minor: Number(r.principal_minor ?? 0),
      remaining_minor: Number(r.remaining_minor ?? 0),
      monthly_installment_minor: Number(r.monthly_installment_minor ?? 0),
      interest_rate_pct: Number(r.interest_rate_pct ?? 0),
      currency: String(r.currency),
      due_date: r.due_date !== null ? String(r.due_date) : null,
      note: String(r.note ?? ''),
      status: String(r.status),
      created_at: Number(r.created_at ?? 0),
    })),
    debt_installments: debtInstRes.rows.map((r) => ({
      id: String(r.id),
      debt_id: String(r.debt_id),
      installment_no: Number(r.installment_no ?? 1),
      due_date: String(r.due_date),
      amount_minor: Number(r.amount_minor ?? 0),
      paid_minor: Number(r.paid_minor ?? 0),
      status: String(r.status),
      paid_at: r.paid_at !== null ? String(r.paid_at) : null,
      created_at: Number(r.created_at ?? 0),
    })),
    receivables: recvRes.rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      person_name: String(r.person_name),
      total_bill_minor: Number(r.total_bill_minor ?? 0),
      amount_minor: Number(r.amount_minor ?? 0),
      paid_minor: Number(r.paid_minor ?? 0),
      currency: String(r.currency),
      due_date: r.due_date !== null ? String(r.due_date) : null,
      note: String(r.note ?? ''),
      status: String(r.status),
      created_at: Number(r.created_at ?? 0),
    })),
  }

  return new Response(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': 'attachment; filename="kasku-backup.json"',
      'Cache-Control': 'no-store',
    },
  })
}
