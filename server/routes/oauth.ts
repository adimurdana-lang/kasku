import crypto from 'node:crypto'
import type { Context } from 'hono'
import { getCookie } from 'hono/cookie'
import type { DbClient } from '../db.js'
import { getRegistrationMode, personaCoolingThreshold, seedUserDefaults } from '../db.js'
import {
  buildSessionCookie,
  checkRateLimit,
  createSession,
  extractClientIp,
  extractSessionToken,
  GOOGLE_ONLY_HASH,
  hashToken,
  isCookieSecure,
} from '../auth.js'
import { nowUnix, SUPPORTED_CURRENCIES } from '../money.js'
import { writeAudit } from './admin.js'

const OAUTH_COOKIE_NAME = 'kasku_oauth_state'
const OAUTH_TTL_SECS = 600

export interface OAuthStatePayload {
  state: string
  verifier: string
  mode: 'login' | 'register' | 'admin'
  invite?: string
  currency: string
  exp: number
}

export interface GoogleProfile {
  sub: string
  email: string
  email_verified: boolean
  name?: string
}

function getStateSecret(env: Record<string, string | undefined>): string {
  return env.OAUTH_STATE_SECRET?.trim() || env.GOOGLE_CLIENT_SECRET?.trim() || ''
}

function signState(payload: OAuthStatePayload, secret: string): string {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const sig = crypto.createHmac('sha256', secret).update(data).digest('base64url')
  return `${data}.${sig}`
}

export function verifySignedState(cookieVal: string, secret: string): OAuthStatePayload | null {
  const parts = cookieVal.split('.')
  if (parts.length !== 2) return null
  const [data, sig] = parts
  const expected = crypto.createHmac('sha256', secret).update(data).digest('base64url')
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as OAuthStatePayload
    if (!parsed.state || !parsed.verifier || parsed.exp < nowUnix()) return null
    return parsed
  } catch {
    return null
  }
}

function resolvePublicOrigin(c: Context, env: Record<string, string | undefined>): string {
  const appUrl = env.APP_URL?.trim().replace(/\/+$/, '')
  if (appUrl) return appUrl
  const u = new URL(c.req.url)
  return u.origin
}

function clearOauthCookie(env: Record<string, string | undefined>): string {
  const sec = isCookieSecure(env) ? '; Secure' : ''
  return `${OAUTH_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/api/auth/google; Max-Age=0${sec}`
}

export async function startGoogleOAuth(
  c: Context,
  db: DbClient,
  env: Record<string, string | undefined>,
) {
  await checkRateLimit(db, 'global:oauth_start', 300, 120)
  const clientIp = extractClientIp(c)
  if (clientIp) {
    await checkRateLimit(db, `ip_oauth:${clientIp}`, 300, 30)
  }
  const clientId = env.GOOGLE_CLIENT_ID?.trim()
  const secret = getStateSecret(env)
  const rawMode = c.req.query('mode')
  const mode: 'login' | 'register' | 'admin' =
    rawMode === 'register' ? 'register' : rawMode === 'admin' ? 'admin' : 'login'
  const errorBase = mode === 'admin' ? '/admin' : mode === 'register' ? '/register' : '/login'
  if (!clientId || !secret) {
    return c.redirect(`${errorBase}?oauth_error=disabled`, 302)
  }

  const rawInvite = (c.req.query('invite') || '').trim().toUpperCase().slice(0, 40)
  const rawCur = (c.req.query('currency') || 'IDR').trim().toUpperCase()
  const currency = (SUPPORTED_CURRENCIES as readonly string[]).includes(rawCur) ? rawCur : 'IDR'

  // Pre-validate registration mode & invite code BEFORE redirecting to accounts.google.com
  // so invalid/missing invites are rejected locally without triggering Google OAuth sign-in alerts.
  if (mode === 'register') {
    const [regMode] = await getRegistrationMode(db, env)
    if (regMode === 'closed') {
      return c.redirect('/register?oauth_error=closed', 302)
    }
    if (regMode === 'invite_only') {
      if (!rawInvite) {
        return c.redirect('/register?oauth_error=invite_required', 302)
      }
      const envCode = env.KASKU_INVITE_CODE?.trim().toUpperCase() || ''
      const envMatch = Boolean(envCode && envCode === rawInvite)
      if (!envMatch) {
        const invRes = await db.execute({
          sql: `SELECT id FROM invite_codes
                WHERE UPPER(code) = UPPER(?)
                  AND revoked_at IS NULL
                  AND uses_count < max_uses
                  AND (expires_at IS NULL OR expires_at > ?)
                LIMIT 1`,
          args: [rawInvite, nowUnix()],
        })
        if (invRes.rows.length === 0) {
          return c.redirect('/register?oauth_error=invite_invalid', 302)
        }
      }
    }
  }

  const state = crypto.randomBytes(24).toString('base64url')
  const verifier = crypto.randomBytes(32).toString('base64url')
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url')

  const signed = signState(
    {
      state,
      verifier,
      mode,
      invite: rawInvite || undefined,
      currency,
      exp: nowUnix() + OAUTH_TTL_SECS,
    },
    secret,
  )

  const origin = resolvePublicOrigin(c, env)
  const redirectUri = `${origin}/api/auth/google/callback`
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  })

  const sec = isCookieSecure(env) ? '; Secure' : ''
  c.header(
    'Set-Cookie',
    `${OAUTH_COOKIE_NAME}=${signed}; HttpOnly; SameSite=Lax; Path=/api/auth/google; Max-Age=${OAUTH_TTL_SECS}${sec}`,
  )
  return c.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`, 302)
}

export async function completeGoogleLogin(
  db: DbClient,
  env: Record<string, string | undefined>,
  profile: GoogleProfile,
  opts: { inviteCode?: string; baseCurrency?: string; mode?: 'login' | 'register' | 'admin' },
): Promise<{ ok: true; token: string; userId: string } | { ok: false; errorCode: string; redirectTo: string }> {
  const errorBase = opts.mode === 'admin' ? '/admin' : '/login'
  const email = profile.email.trim().toLowerCase()
  const sub = profile.sub.trim()
  if (!sub || !email || !email.includes('@')) {
    return { ok: false, errorCode: 'failed', redirectTo: `${errorBase}?oauth_error=failed` }
  }
  if (!profile.email_verified) {
    return { ok: false, errorCode: 'unverified_email', redirectTo: `${errorBase}?oauth_error=unverified_email` }
  }

  const configuredAdminEmail = env.ADMIN_EMAIL?.trim().toLowerCase() || ''
  const isConfiguredAdmin = Boolean(configuredAdminEmail && email === configuredAdminEmail)

  // Match by google_sub first, then verified email
  const bySub = await db.execute({
    sql: 'SELECT id, google_sub, is_disabled, is_admin FROM users WHERE google_sub = ?',
    args: [sub],
  })
  const byEmail =
    bySub.rows.length > 0
      ? bySub
      : await db.execute({
          sql: 'SELECT id, google_sub, is_disabled, is_admin FROM users WHERE email = ?',
          args: [email],
        })

  const existing = byEmail.rows[0]
  if (existing) {
    const userId = String(existing.id)
    const linkedSub = existing.google_sub ? String(existing.google_sub) : null
    const isDisabled = Number(existing.is_disabled ?? 0) !== 0
    if (isDisabled) {
      return { ok: false, errorCode: 'disabled', redirectTo: `${errorBase}?oauth_error=disabled` }
    }
    if (linkedSub && linkedSub !== sub) {
      return { ok: false, errorCode: 'account_conflict', redirectTo: `${errorBase}?oauth_error=account_conflict` }
    }
    const effectiveAdmin = Number(existing.is_admin ?? 0) !== 0 || isConfiguredAdmin
    if (opts.mode === 'admin' && !effectiveAdmin) {
      return { ok: false, errorCode: 'not_admin', redirectTo: '/admin?oauth_error=not_admin' }
    }
    const shouldPromote = isConfiguredAdmin && Number(existing.is_admin ?? 0) === 0
    if (!linkedSub && shouldPromote) {
      await db.execute({
        sql: 'UPDATE users SET google_sub = ?, is_admin = 1 WHERE id = ?',
        args: [sub, userId],
      })
    } else if (!linkedSub) {
      await db.execute({
        sql: 'UPDATE users SET google_sub = ? WHERE id = ?',
        args: [sub, userId],
      })
    } else if (shouldPromote) {
      await db.execute({
        sql: 'UPDATE users SET is_admin = 1 WHERE id = ?',
        args: [userId],
      })
    }
    if (shouldPromote) {
      await writeAudit(
        db,
        userId,
        'admin_google_bootstrap',
        userId,
        `Akun admin utama terhubung ke Google (${email})`,
      )
    }
    const token = await createSession(db, userId)
    return { ok: true, token, userId }
  }

  // New user registration flow via Google
  if (opts.mode === 'admin' && !isConfiguredAdmin) {
    return { ok: false, errorCode: 'not_admin', redirectTo: '/admin?oauth_error=not_admin' }
  }

  const now = nowUnix()
  const [regMode] = await getRegistrationMode(db, env)
  if (!isConfiguredAdmin && regMode === 'closed') {
    return { ok: false, errorCode: 'closed', redirectTo: '/register?oauth_error=closed' }
  }

  const inviteInput = opts.inviteCode?.trim().toUpperCase() || ''
  let matchedInvite: { id: string; createdBy: string; code: string; label: string } | null = null
  if (!isConfiguredAdmin && regMode === 'invite_only') {
    if (!inviteInput) {
      return { ok: false, errorCode: 'invite_required', redirectTo: '/register?oauth_error=invite_required' }
    }
    const envCode = env.KASKU_INVITE_CODE?.trim().toUpperCase() || ''
    if (!envCode || envCode !== inviteInput) {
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
        return { ok: false, errorCode: 'invite_invalid', redirectTo: '/register?oauth_error=invite_invalid' }
      }
      matchedInvite = {
        id: String(inv.id),
        createdBy: String(inv.created_by),
        code: String(inv.code),
        label: String(inv.label ?? ''),
      }
    }
  }

  const rawCur = (opts.baseCurrency || 'IDR').trim().toUpperCase()
  const baseCurrency = (SUPPORTED_CURRENCIES as readonly string[]).includes(rawCur) ? rawCur : 'IDR'
  const cooling = personaCoolingThreshold(baseCurrency, 'student_800k')
  const rawName = (profile.name || email.split('@')[0] || 'Pengguna').trim()
  const displayName = [...rawName].slice(0, 100).join('') || 'Pengguna'
  const userId = crypto.randomUUID()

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
        await tx.rollback().catch(() => {})
        return { ok: false, errorCode: 'invite_invalid', redirectTo: '/register?oauth_error=invite_invalid' }
      }
    }
    const cntRes = await tx.execute('SELECT COUNT(*) AS cnt FROM users')
    const userCount = Number(cntRes.rows[0]?.cnt ?? 0)
    const isAdmin = configuredAdminEmail ? (isConfiguredAdmin ? 1 : 0) : (userCount === 0 ? 1 : 0)
    await tx.execute({
      sql: `INSERT INTO users (
              id, name, email, password_hash, base_currency, cooling_threshold_minor,
              is_admin, onboarding_completed, monthly_income_minor,
              emergency_ratio_pct, savings_goal_name, savings_goal_target_minor,
              savings_emergency_minor, savings_locked_minor, google_sub, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 60, '', 0, 0, 0, ?, ?)`,
      args: [userId, displayName, email, GOOGLE_ONLY_HASH, baseCurrency, cooling, isAdmin, sub, now],
    })
    await seedUserDefaults(tx, userId, baseCurrency, 'student_800k')
    token = await createSession(tx, userId)
    await tx.commit()
  } catch (err) {
    await tx.rollback().catch(() => {})
    throw err
  } finally {
    tx.close()
  }

  if (isConfiguredAdmin) {
    await writeAudit(
      db,
      userId,
      'admin_google_bootstrap',
      userId,
      `Akun admin utama terhubung ke Google (${email})`,
    )
  }

  if (matchedInvite) {
    const labelNote = matchedInvite.label ? ` (${matchedInvite.label})` : ''
    await writeAudit(
      db,
      matchedInvite.createdBy,
      'invite_used',
      userId,
      `Akun baru ${email} mendaftar via Google + undangan ${matchedInvite.code}${labelNote}`,
    )
  }

  return { ok: true, token, userId }
}

export async function handleGoogleCallback(
  c: Context,
  db: DbClient,
  env: Record<string, string | undefined>,
) {
  await checkRateLimit(db, 'global:oauth_cb', 300, 60)
  const clientId = env.GOOGLE_CLIENT_ID?.trim()
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim()
  const secret = getStateSecret(env)

  c.header('Set-Cookie', clearOauthCookie(env), { append: true })

  if (!clientId || !clientSecret || !secret) {
    return c.redirect('/login?oauth_error=disabled', 302)
  }
  if (c.req.query('error')) {
    return c.redirect('/login?oauth_error=cancelled', 302)
  }
  const code = c.req.query('code') || ''
  const stateParam = c.req.query('state') || ''
  const stateCookie = getCookie(c, OAUTH_COOKIE_NAME) || ''
  const payload = verifySignedState(stateCookie, secret)
  const errorBase = payload?.mode === 'admin' ? '/admin' : '/login'
  if (!payload || !code || !stateParam) {
    return c.redirect(`${errorBase}?oauth_error=state_invalid`, 302)
  }
  const sa = Buffer.from(stateParam)
  const sb = Buffer.from(payload.state)
  if (sa.length !== sb.length || !crypto.timingSafeEqual(sa, sb)) {
    return c.redirect(`${errorBase}?oauth_error=state_invalid`, 302)
  }

  const origin = resolvePublicOrigin(c, env)
  const redirectUri = `${origin}/api/auth/google/callback`

  try {
    const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        code_verifier: payload.verifier,
      }),
      signal: AbortSignal.timeout(10_000),
    })
    if (!tokenResp.ok) {
      const errBody = await tokenResp.json().catch(() => ({})) as { error?: string; error_description?: string }
      console.error('[oauth] token exchange failed', {
        status: tokenResp.status,
        error: errBody.error || 'unknown',
        description: errBody.error_description || '',
        redirectUri,
      })
      return c.redirect(`${errorBase}?oauth_error=failed`, 302)
    }
    const tokenData = (await tokenResp.json()) as { access_token?: string }
    if (!tokenData.access_token) {
      console.error('[oauth] token response missing access_token')
      return c.redirect(`${errorBase}?oauth_error=failed`, 302)
    }

    const userResp = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
      signal: AbortSignal.timeout(10_000),
    })
    if (!userResp.ok) {
      console.error('[oauth] userinfo failed', { status: userResp.status })
      return c.redirect(`${errorBase}?oauth_error=failed`, 302)
    }
    const profile = (await userResp.json()) as GoogleProfile
    const result = await completeGoogleLogin(db, env, profile, {
      inviteCode: payload.invite,
      baseCurrency: payload.currency,
      mode: payload.mode,
    })
    if (!result.ok) {
      // Revoke the Google OAuth access token immediately so unregistered/rejected users
      // do not keep a lingering app grant on their Google account.
      await fetch('https://oauth2.googleapis.com/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: tokenData.access_token }),
        signal: AbortSignal.timeout(4_000),
      }).catch(() => {})
      return c.redirect(result.redirectTo, 302)
    }
    const priorToken = extractSessionToken(c)
    if (priorToken) {
      await db
        .execute({ sql: 'DELETE FROM sessions WHERE token_hash = ?', args: [hashToken(priorToken)] })
        .catch(() => {})
    }
    c.header('Set-Cookie', buildSessionCookie(result.token, env), { append: true })
    return c.redirect('/', 302)
  } catch (err) {
    console.error('[oauth] callback exception', err instanceof Error ? err.message : String(err))
    return c.redirect(`${errorBase}?oauth_error=failed`, 302)
  }
}
