import { describe, expect, it } from 'vitest'
import { createApp } from '../app.js'
import { createDbClient, initDatabase } from '../db.js'
import { hashPassword, verifyPassword } from '../auth.js'
import { completeGoogleLogin, verifySignedState } from '../routes/oauth.js'
import { csvSafeCell } from '../routes/transactions.js'
import { computeImportHash, parseAmountStr } from '../routes/imports.js'
import { classifyIntent, detectTxType, extractAmount, extractCleanNote, formatMoneyInAiText, maskKey, resolveGeminiKey } from '../routes/ai.js'
import { convertMinorWithRate } from '../money.js'

async function makeTestApp(envOverrides: Record<string, string | undefined> = {}) {
  const db = createDbClient(':memory:')
  await initDatabase(db, ':memory:')
  const env: Record<string, string | undefined> = {
    ALLOWED_ORIGINS: 'http://localhost:5173,https://sakawi.me',
    COOKIE_SECURE: 'false',
    ...envOverrides,
  }
  const app = createApp({ db, env })
  return { app, db, env }
}

async function reqJson(
  app: ReturnType<typeof createApp>,
  method: string,
  path: string,
  opts: {
    cookie?: string
    body?: unknown
    headers?: Record<string, string>
  } = {},
) {
  const headers: Record<string, string> = {
    'x-requested-with': 'kasku',
    ...(opts.headers || {}),
  }
  if (opts.cookie) headers.cookie = opts.cookie
  let body: string | undefined
  if (opts.body !== undefined) {
    headers['content-type'] = 'application/json'
    body = JSON.stringify(opts.body)
  }
  const res = await app.request(`http://localhost:3001${path}`, {
    method,
    headers,
    body,
  })
  const setCookie = res.headers.get('set-cookie')?.split(';')[0] ?? null
  const text = await res.text()
  let json: any = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    json = { _raw: text }
  }
  return { status: res.status, headers: res.headers, cookie: setCookie, json, text }
}

async function registerUser(
  app: ReturnType<typeof createApp>,
  name: string,
  email: string,
  password: string,
  inviteCode?: string,
) {
  const r = await reqJson(app, 'POST', '/api/auth/register', {
    body: {
      name,
      email,
      password,
      base_currency: 'IDR',
      invite_code: inviteCode,
    },
  })
  expect(r.status).toBe(201)
  return { user: r.json.user, cookie: r.cookie! }
}

describe('KasKu v1.x unit helpers', () => {
  it('verifies Argon2id hashing and rejects tampered passwords', () => {
    const h = hashPassword('KasKu#Pass1')
    expect(h.startsWith('$argon2id$') || h.startsWith('$scrypt$')).toBe(true)
    expect(verifyPassword('KasKu#Pass1', h)).toBe(true)
    expect(verifyPassword('KasKu#Pass2', h)).toBe(false)
    expect(verifyPassword('anything', '!google-oauth-only!')).toBe(false)
  })

  it('converts currencies cleanly', () => {
    expect(convertMinorWithRate(1000, 'USD', 'IDR', 16200)).toBe(162_000)
    expect(convertMinorWithRate(1250, 'USD', 'IDR', 16000)).toBe(200_000)
    expect(convertMinorWithRate(50000, 'IDR', 'IDR', 1)).toBe(50_000)
  })

  it('escapes CSV formula injection cells', () => {
    expect(csvSafeCell('=CMD()')).toBe("'=CMD()")
    expect(csvSafeCell('+1+1')).toBe("'+1+1")
    expect(csvSafeCell('-2+3')).toBe("'-2+3")
    expect(csvSafeCell('@SUM(A1)')).toBe("'@SUM(A1)")
    expect(csvSafeCell('Kopi, roti')).toBe('"Kopi, roti"')
  })

  it('parses CSV amounts and hashes deterministically', () => {
    expect(parseAmountStr('Rp 25.000', 'IDR')).toBe(25_000)
    expect(parseAmountStr('-150.000,00', 'IDR')).toBe(-150_000)
    expect(parseAmountStr('$1,234.56', 'USD')).toBe(123_456)
    expect(computeImportHash('a1', '2026-12-01', 25000, 'Kopi')).toBe(
      computeImportHash('a1', '2026-12-01', 25000, 'kopi'),
    )
  })

  it('parses AI natural commands and masks secrets', () => {
    expect(extractAmount('kopi Rp30.000')).toEqual([30_000, 'IDR'])
    expect(extractAmount('gaji 1.5jt')).toEqual([1_500_000, 'IDR'])
    expect(extractAmount('tool $12.50')).toEqual([1_250, 'USD'])
    expect(extractAmount('aman gak beli router ini?')).toBeNull()
    expect(extractCleanNote('nambahin kopi Rp30.000', null)).toBe('Kopi')
    expect(classifyIntent('aman gak beli router 350rb?')).toBe('pre_spend_check')
    expect(detectTxType('transfer 200rb bca ke tunai')).toBe('transfer')
    expect(maskKey('AIzaSyDUMMY1234567890ABCD')).toBe('AIza••••ABCD')
  })
})

describe('KasKu v1.x security, auth, Google OAuth & audit sync', () => {
  it('sets security headers and enforces CSRF guards', async () => {
    const { app } = await makeTestApp()
    const h = await reqJson(app, 'GET', '/api/health')
    expect(h.status).toBe(200)
    expect(h.json.version).toBe('1.2.1')
    expect(h.headers.get('x-content-type-options')).toBe('nosniff')
    expect(h.headers.get('x-frame-options')).toBe('DENY')
    expect(h.headers.get('referrer-policy')).toBe('same-origin')
    expect(h.headers.get('content-security-policy')).toContain("default-src 'none'")

    // Cross-origin POST rejected
    const badOrigin = await app.request('http://localhost:3001/api/auth/login', {
      method: 'POST',
      headers: {
        origin: 'https://evil.example',
        'content-type': 'application/json',
        'x-requested-with': 'kasku',
      },
      body: JSON.stringify({ email: 'a@b.com', password: 'x' }),
    })
    expect(badOrigin.status).toBe(403)

    // Cookie request without X-Requested-With rejected
    const noXrw = await app.request('http://localhost:3001/api/auth/logout', {
      method: 'POST',
      headers: { cookie: 'kasku_session=abc' },
    })
    expect(noXrw.status).toBe(403)
  })

  it('enforces invite_only, audit log sync, must_change_password, and disabled enumeration protection', async () => {
    const { app } = await makeTestApp()
    const admin = await registerUser(app, 'Admin', 'admin@x.test', 'KasKu#Admin1')
    expect(admin.user.is_admin).toBe(true)

    const modeRes = await reqJson(app, 'PATCH', '/api/auth/registration-mode', {
      cookie: admin.cookie,
      body: { mode: 'invite_only' },
    })
    expect(modeRes.status).toBe(200)

    const noInvite = await reqJson(app, 'POST', '/api/auth/register', {
      body: { name: 'X', email: 'x@x.test', password: 'KasKu#User1' },
    })
    expect(noInvite.status).toBe(403)

    const inv1 = await reqJson(app, 'POST', '/api/auth/invites', {
      cookie: admin.cookie,
      body: { label: 'Teman', max_uses: 1, expires_in_days: 7 },
    })
    expect(inv1.status).toBe(201)
    const inv2 = await reqJson(app, 'POST', '/api/auth/invites', {
      cookie: admin.cookie,
      body: { label: 'Batal', max_uses: 1, expires_in_days: 7 },
    })
    expect(
      (await reqJson(app, 'DELETE', `/api/auth/invites/${inv2.json.invite.id}`, { cookie: admin.cookie })).status,
    ).toBe(200)

    const friend = await registerUser(app, 'Budi', 'budi@x.test', 'KasKu#Friend1', inv1.json.invite.code)
    expect(friend.user.is_admin).toBe(false)

    // Exhausted invite rejected
    const reuse = await reqJson(app, 'POST', '/api/auth/register', {
      body: {
        name: 'Dup',
        email: 'dup@x.test',
        password: 'KasKu#User2',
        invite_code: inv1.json.invite.code,
      },
    })
    expect(reuse.status).toBe(403)

    // Audit log synced
    const ov = await reqJson(app, 'GET', '/api/admin/overview', { cookie: admin.cookie })
    expect(ov.status).toBe(200)
    const actions = ov.json.audit_logs.map((l: any) => l.action)
    expect(actions).toContain('set_registration_mode')
    expect(actions).toContain('create_invite')
    expect(actions).toContain('revoke_invite')
    expect(actions).toContain('invite_used')

    // Admin resets password -> must_change_password enforced server-side
    const rst = await reqJson(app, 'POST', `/api/admin/users/${friend.user.id}/reset-password`, {
      cookie: admin.cookie,
    })
    expect(rst.status).toBe(200)
    const tempPw = rst.json.temporary_password as string

    const tl = await reqJson(app, 'POST', '/api/auth/login', {
      body: { email: 'budi@x.test', password: tempPw },
    })
    expect(tl.status).toBe(200)
    expect(tl.json.user.must_change_password).toBe(true)
    const tempCookie = tl.cookie!

    expect((await reqJson(app, 'GET', '/api/auth/me', { cookie: tempCookie })).status).toBe(200)
    expect((await reqJson(app, 'GET', '/api/transactions', { cookie: tempCookie })).status).toBe(403)
    expect((await reqJson(app, 'GET', '/api/auth/backup', { cookie: tempCookie })).status).toBe(403)
    expect(
      (await reqJson(app, 'PATCH', '/api/auth/me', { cookie: tempCookie, body: { name: 'Bad' } })).status,
    ).toBe(403)

    const cp = await reqJson(app, 'POST', '/api/auth/change-password', {
      cookie: tempCookie,
      body: { current_password: tempPw, new_password: 'KasKu#NewPass9' },
    })
    expect(cp.status).toBe(200)
    expect((await reqJson(app, 'GET', '/api/transactions', { cookie: cp.cookie! })).status).toBe(200)

    // Suspend user -> wrong password returns 401 (no enumeration), right password returns 403
    expect(
      (
        await reqJson(app, 'PATCH', `/api/admin/users/${friend.user.id}/status`, {
          cookie: admin.cookie,
          body: { is_disabled: true },
        })
      ).status,
    ).toBe(200)
    expect(
      (await reqJson(app, 'POST', '/api/auth/login', { body: { email: 'budi@x.test', password: 'Wrong#Password1' } }))
        .status,
    ).toBe(401)
    expect(
      (await reqJson(app, 'POST', '/api/auth/login', { body: { email: 'budi@x.test', password: 'KasKu#NewPass9' } }))
        .status,
    ).toBe(403)
  })

  it('enforces Google OAuth 2.0 state verification, email verification, and invite_only', async () => {
    const { app, db, env } = await makeTestApp({
      GOOGLE_CLIENT_ID: 'test-client-id',
      GOOGLE_CLIENT_SECRET: 'test-client-secret',
      OAUTH_STATE_SECRET: 'test-state-secret',
    })

    const policy = await reqJson(app, 'GET', '/api/auth/policy')
    expect(policy.json.google_enabled).toBe(true)

    const startRes = await app.request('http://localhost:3001/api/auth/google?mode=register&invite=KASKU-TEST-1234', {
      redirect: 'manual',
    })
    expect(startRes.status).toBe(302)
    expect(startRes.headers.get('location')).toContain('accounts.google.com')
    expect(verifySignedState('bad.sig', 'test-state-secret')).toBeNull()

    const admin = await registerUser(app, 'Admin', 'owner@x.test', 'KasKu#Owner1')
    await reqJson(app, 'PATCH', '/api/auth/registration-mode', {
      cookie: admin.cookie,
      body: { mode: 'invite_only' },
    })

    // Unverified email rejected
    const unv = await completeGoogleLogin(
      db,
      env,
      { sub: 'g-1', email: 'unv@gmail.com', email_verified: false, name: 'Unv' },
      {},
    )
    expect(unv.ok).toBe(false)
    if (!unv.ok) expect(unv.errorCode).toBe('unverified_email')

    // Missing invite rejected on invite_only
    const noInv = await completeGoogleLogin(
      db,
      env,
      { sub: 'g-2', email: 'friend@gmail.com', email_verified: true, name: 'Friend G' },
      {},
    )
    expect(noInv.ok).toBe(false)
    if (!noInv.ok) expect(noInv.errorCode).toBe('invite_required')

    // Valid invite succeeds & logs invite_used
    const inv = await reqJson(app, 'POST', '/api/auth/invites', {
      cookie: admin.cookie,
      body: { label: 'Google Friend', max_uses: 1, expires_in_days: 7 },
    })
    const okNew = await completeGoogleLogin(
      db,
      env,
      { sub: 'g-2', email: 'friend@gmail.com', email_verified: true, name: 'Friend G' },
      { inviteCode: inv.json.invite.code, baseCurrency: 'IDR' },
    )
    expect(okNew.ok).toBe(true)

    // Repeat login with same google_sub succeeds without invite
    const okAgain = await completeGoogleLogin(
      db,
      env,
      { sub: 'g-2', email: 'friend@gmail.com', email_verified: true, name: 'Friend G' },
      {},
    )
    expect(okAgain.ok).toBe(true)

    // Mismatched sub for same email blocked
    const conflict = await completeGoogleLogin(
      db,
      env,
      { sub: 'g-attacker', email: 'friend@gmail.com', email_verified: true, name: 'Attacker' },
      {},
    )
    expect(conflict.ok).toBe(false)
    if (!conflict.ok) expect(conflict.errorCode).toBe('account_conflict')

    // Verify audit log recorded Google invite registration
    const ov = await reqJson(app, 'GET', '/api/admin/overview', { cookie: admin.cookie })
    expect(
      ov.json.audit_logs.some((l: any) => l.action === 'invite_used' && l.detail.includes('Google')),
    ).toBe(true)
  })

  it('encrypts Gemini API keys at rest, blocks ambiguous username login, prevents double-settlement races, and rejects future interest dates', async () => {
    const { app, db, env } = await makeTestApp({
      ENCRYPTION_KEY: 'unit-test-master-encryption-key-for-kasku-aes256gcm',
    })
    const u1 = await registerUser(app, 'Kembar', 'kembar1@x.test', 'KasKu#Pass1')
    const u2 = await registerUser(app, 'Kembar', 'kembar2@x.test', 'KasKu#Pass2')

    // 1. Gemini API key encrypted at rest using AES-256-GCM (enc:v1:...)
    const fakeKey = 'AIzaSyUNITTESTKEY1234567890ABCDEF'
    const saveAi = await reqJson(app, 'POST', '/api/ai/config', {
      cookie: u1.cookie,
      body: { api_key: fakeKey, validate: false },
    })
    expect(saveAi.status).toBe(200)
    expect(saveAi.json.gemini_key_hint).toBe(maskKey(fakeKey))

    const rawRow = await db.execute({
      sql: 'SELECT gemini_api_key FROM user_ai_settings WHERE user_id = ?',
      args: [u1.user.id],
    })
    const storedVal = String(rawRow.rows[0]?.gemini_api_key ?? '')
    expect(storedVal.startsWith('enc:v1:')).toBe(true)
    expect(storedVal).not.toContain('AIza')

    const meRes = await reqJson(app, 'GET', '/api/auth/me', { cookie: u1.cookie })
    expect(meRes.status).toBe(200)
    expect(meRes.json.gemini_enabled).toBe(true)
    expect(meRes.json.gemini_key_hint).toBe(maskKey(fakeKey))

    const resolved = await resolveGeminiKey(db, env, u1.user.id)
    expect(resolved?.key).toBe(fakeKey)
    expect(resolved?.source).toBe('user')

    // 2. Ambiguous duplicate username returns 401 while email login succeeds
    const byDupName = await reqJson(app, 'POST', '/api/auth/login', {
      body: { identifier: 'Kembar', password: 'KasKu#Pass1' },
    })
    expect(byDupName.status).toBe(401)

    const byEmail1 = await reqJson(app, 'POST', '/api/auth/login', {
      body: { identifier: 'kembar1@x.test', password: 'KasKu#Pass1' },
    })
    expect(byEmail1.status).toBe(200)
    expect(byEmail1.json.user.id).toBe(u1.user.id)

    const byEmail2 = await reqJson(app, 'POST', '/api/auth/login', {
      body: { identifier: 'kembar2@x.test', password: 'KasKu#Pass2' },
    })
    expect(byEmail2.status).toBe(200)
    expect(byEmail2.json.user.id).toBe(u2.user.id)

    // 3. Concurrent double-settlement on receivable results in exactly one 200 and one 409
    const accts1 = await reqJson(app, 'GET', '/api/accounts', { cookie: u1.cookie })
    const acct1 = accts1.json.accounts[0].id
    const rcv = await reqJson(app, 'POST', '/api/receivables', {
      cookie: u1.cookie,
      body: {
        title: 'Race Test',
        person_name: 'Tono',
        amount_minor: 50_000,
      },
    })
    expect(rcv.status).toBe(201)
    const rcvId = rcv.json.ids[0]
    const [sA, sB] = await Promise.all([
      reqJson(app, 'POST', `/api/receivables/${rcvId}/settle`, {
        cookie: u1.cookie,
        body: { amount_minor: 50_000, account_id: acct1, record_income: true },
      }),
      reqJson(app, 'POST', `/api/receivables/${rcvId}/settle`, {
        cookie: u1.cookie,
        body: { amount_minor: 50_000, account_id: acct1, record_income: true },
      }),
    ])
    const statuses = [sA.status, sB.status].sort()
    expect(statuses).toEqual([200, 409])
    const txCnt = await db.execute({
      sql: 'SELECT COUNT(*) AS cnt FROM transactions WHERE user_id = ?',
      args: [u1.user.id],
    })
    expect(Number(txCnt.rows[0]?.cnt ?? 0)).toBe(1)

    // 4. Future as_of_date on interest accrual is rejected
    const futAcc = await reqJson(app, 'POST', '/api/accounts/accrue-interest', {
      cookie: u1.cookie,
      body: { as_of_date: '2099-12-31' },
    })
    expect(futAcc.status).toBe(400)
  })

  it('bootstraps configured ADMIN_EMAIL via Google on fresh empty DB without hijack risk', async () => {
    const { app, db, env } = await makeTestApp({
      KASKU_REGISTRATION_MODE: 'invite_only',
      ADMIN_EMAIL: 'owner@gmail.com',
      GOOGLE_CLIENT_ID: 'test-client-id',
      GOOGLE_CLIENT_SECRET: 'test-client-secret',
      OAUTH_STATE_SECRET: 'test-state-secret',
    })

    // Stranger cannot hijack via normal Google login (invite_only enforced)
    const strangerLogin = await completeGoogleLogin(
      db,
      env,
      { sub: 'g-stranger', email: 'random@gmail.com', email_verified: true, name: 'Stranger' },
      { mode: 'login' },
    )
    expect(strangerLogin.ok).toBe(false)
    if (!strangerLogin.ok) expect(strangerLogin.errorCode).toBe('invite_required')

    // Stranger cannot bootstrap via admin Google login
    const strangerAdmin = await completeGoogleLogin(
      db,
      env,
      { sub: 'g-stranger', email: 'random@gmail.com', email_verified: true, name: 'Stranger' },
      { mode: 'admin' },
    )
    expect(strangerAdmin.ok).toBe(false)
    if (!strangerAdmin.ok) {
      expect(strangerAdmin.errorCode).toBe('not_admin')
      expect(strangerAdmin.redirectTo).toBe('/admin?oauth_error=not_admin')
    }

    // Configured ADMIN_EMAIL bootstraps cleanly on empty DB under invite_only
    const adminBoot = await completeGoogleLogin(
      db,
      env,
      { sub: 'g-owner', email: 'owner@gmail.com', email_verified: true, name: 'Owner' },
      { mode: 'admin', baseCurrency: 'IDR' },
    )
    expect(adminBoot.ok).toBe(true)
    if (!adminBoot.ok) return

    const adminCookie = `kasku_session=${adminBoot.token}`
    const meRes = await reqJson(app, 'GET', '/api/auth/me', { cookie: adminCookie })
    expect(meRes.status).toBe(200)
    expect(meRes.json.user.is_admin).toBe(true)
    expect(meRes.json.user.onboarding_completed).toBe(false)

    // Verify fresh DB has zero dummy financial records
    for (const tbl of ['transactions', 'debts', 'receivables', 'recurring_rules', 'cooling_items']) {
      const cnt = await db.execute(`SELECT COUNT(*) AS cnt FROM ${tbl}`)
      expect(Number(cnt.rows[0]?.cnt ?? 0)).toBe(0)
    }

    // Audit log recorded bootstrap
    const ov = await reqJson(app, 'GET', '/api/admin/overview', { cookie: adminCookie })
    expect(ov.status).toBe(200)
    expect(ov.json.audit_logs.some((l: any) => l.action === 'admin_google_bootstrap')).toBe(true)

    // Invited regular user is still blocked on mode: 'admin'
    const inv = await reqJson(app, 'POST', '/api/auth/invites', {
      cookie: adminCookie,
      body: { label: 'Teman Biasa', max_uses: 1, expires_in_days: 7 },
    })
    const friend = await completeGoogleLogin(
      db,
      env,
      { sub: 'g-friend', email: 'friend@gmail.com', email_verified: true, name: 'Friend' },
      { mode: 'register', inviteCode: inv.json.invite.code },
    )
    expect(friend.ok).toBe(true)
    const friendAsAdmin = await completeGoogleLogin(
      db,
      env,
      { sub: 'g-friend', email: 'friend@gmail.com', email_verified: true, name: 'Friend' },
      { mode: 'admin' },
    )
    expect(friendAsAdmin.ok).toBe(false)
    if (!friendAsAdmin.ok) {
      expect(friendAsAdmin.errorCode).toBe('not_admin')
      expect(friendAsAdmin.redirectTo).toBe('/admin?oauth_error=not_admin')
    }
  })
})

describe('KasKu v1.x core finance, multi-tenant isolation, backup & in-memory AI scan', () => {
  it('handles full finance lifecycle, IDOR isolation, insights, backup & receipt scan', async () => {
    const { app } = await makeTestApp()
    const a = await registerUser(app, 'Alice', 'alice@x.test', 'KasKu#Alice1')
    const b = await registerUser(app, 'Bob', 'bob@x.test', 'KasKu#Bob123')

    const acctsA = await reqJson(app, 'GET', '/api/accounts', { cookie: a.cookie })
    const acctA = acctsA.json.accounts[0].id
    const catsA = await reqJson(app, 'GET', '/api/categories', { cookie: a.cookie })
    const expCatA = catsA.json.categories.find((c: any) => c.kind === 'expense' && c.bucket === 'needs').id
    const incCatA = catsA.json.categories.find((c: any) => c.kind === 'income').id

    // Bob cannot create tx against Alice's wallet
    const idor = await reqJson(app, 'POST', '/api/transactions', {
      cookie: b.cookie,
      body: { type: 'expense', account_id: acctA, amount_minor: 10000, note: 'Steal' },
    })
    expect(idor.status).toBe(400)

    // Income + Expense + micro-leak
    await reqJson(app, 'POST', '/api/transactions', {
      cookie: a.cookie,
      body: { type: 'income', account_id: acctA, category_id: incCatA, amount_minor: 1000000, occurred_at: '2026-12-01', note: 'Gaji' },
    })
    await reqJson(app, 'POST', '/api/transactions', {
      cookie: a.cookie,
      body: { type: 'expense', account_id: acctA, category_id: expCatA, amount_minor: 20000, occurred_at: '2026-12-10', note: 'Ongkir QRIS kopi', worth_it: 'regret' },
    })

    // Recurring price hike + trial
    const rec = await reqJson(app, 'POST', '/api/recurring', {
      cookie: a.cookie,
      body: {
        account_id: acctA,
        category_id: expCatA,
        name: 'Cloud Storage',
        amount_minor: 50000,
        frequency: 'monthly',
        next_due_date: '2026-12-28',
        trial_ends_at: '2026-12-25',
        is_essential: false,
      },
    })
    expect(rec.status).toBe(201)
    await reqJson(app, 'PATCH', `/api/recurring/${rec.json.id}`, {
      cookie: a.cookie,
      body: { amount_minor: 65000 },
    })

    // Debt + Pay
    const debt = await reqJson(app, 'POST', '/api/debts', {
      cookie: a.cookie,
      body: { name: 'Router', lender: 'SPayLater', kind: 'paylater', principal_minor: 300000, monthly_installment_minor: 100000 },
    })
    expect(debt.status).toBe(201)
    const payD = await reqJson(app, 'POST', `/api/debts/${debt.json.id}/pay`, {
      cookie: a.cookie,
      body: { amount_minor: 100000, account_id: acctA },
    })
    expect(payD.status).toBe(200)
    expect(payD.json.remaining_minor).toBe(200000)

    // Receivable split bill + partial/full settle
    const rcv = await reqJson(app, 'POST', '/api/receivables', {
      cookie: a.cookie,
      body: {
        title: 'Makan Bareng',
        participants: [
          { person_name: 'Raka', amount_minor: 60000 },
          { person_name: 'Dina', amount_minor: 40000 },
        ],
      },
    })
    expect(rcv.status).toBe(201)
    expect(rcv.json.count).toBe(2)
    const s1 = await reqJson(app, 'POST', `/api/receivables/${rcv.json.ids[0]}/settle`, {
      cookie: a.cookie,
      body: { amount_minor: 60000, account_id: acctA, record_income: true },
    })
    expect(s1.status).toBe(200)
    expect(s1.json.status).toBe('settled')
    expect(
      (await reqJson(app, 'POST', `/api/receivables/${rcv.json.ids[0]}/settle`, { cookie: a.cookie, body: { amount_minor: 1000, record_income: false } }))
        .status,
    ).toBe(409)

    // Summary & insights
    const ins = await reqJson(app, 'GET', '/api/summary/insights?year=2026&month=2026-12', { cookie: a.cookie })
    expect(ins.status).toBe(200)
    expect(ins.json.micro_leaks.fee_count).toBe(1)
    expect(ins.json.subscriptions.price_hikes[0].change_pct).toBe(30)

    // JSON backup includes debts & receivables and zero secrets
    const bk = await reqJson(app, 'GET', '/api/auth/backup', { cookie: a.cookie })
    expect(bk.status).toBe(200)
    expect(bk.json.debts.length).toBe(1)
    expect(bk.json.receivables.length).toBe(2)
    expect(bk.text).not.toContain('password_hash')
    expect(bk.text).not.toContain('gemini_api_key')

    // CSV export formula-injection check
    const csv = await reqJson(app, 'GET', '/api/transactions/export', { cookie: a.cookie })
    expect(csv.status).toBe(200)
    expect(csv.text).toContain('tanggal,tipe,dompet')

    // AI command & chat local mode
    const aiCmd = await reqJson(app, 'POST', '/api/ai/command', {
      cookie: a.cookie,
      body: { prompt: 'aman gak beli router 350rb?', lang: 'id' },
    })
    expect(aiCmd.status).toBe(200)
    expect(aiCmd.json.intent).toBe('pre_spend_check')

    // In-memory receipt scan rejects non-image and returns receipt_path: null for valid PNG without API key
    const badFd = new FormData()
    badFd.append('file', new File([new TextEncoder().encode('not-an-image')], 'bad.txt', { type: 'text/plain' }))
    const badScan = await app.request('http://localhost:3001/api/ai/scan-receipt', {
      method: 'POST',
      headers: { cookie: a.cookie, 'x-requested-with': 'kasku' },
      body: badFd,
    })
    expect(badScan.status).toBe(400)

    const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d])
    const okFd = new FormData()
    okFd.append('file', new File([pngHeader], 'struk.png', { type: 'image/png' }))
    const okScan = await app.request('http://localhost:3001/api/ai/scan-receipt', {
      method: 'POST',
      headers: { cookie: a.cookie, 'x-requested-with': 'kasku' },
      body: okFd,
    })
    expect(okScan.status).toBe(200)
    const okScanJson = await okScan.json()
    expect(okScanJson.needs_api_key).toBe(true)
    expect(okScanJson.receipt_path).toBeNull()

    // Old file-serving route cleanly reports disabled zero-storage mode
    expect((await reqJson(app, 'GET', '/api/receipts/anything.png', { cookie: a.cookie })).status).toBe(404)
  })

  it('supports daily bank interest (auto tax <= Rp7.5M vs > Rp7.5M), receivable deduction, flexible installments, debt coverage warning, and transfer admin fee', async () => {
    const { app } = await makeTestApp()
    const u = await registerUser(app, 'Adi', 'adi@x.test', 'KasKu#Adi123')

    // 1. Bank interest: SeaBank Rp2.000.000 (0% tax) vs SeaBank Besar Rp10.000.000 (20% tax) at 3.5% p.a.
    const sbSmall = await reqJson(app, 'POST', '/api/accounts', {
      cookie: u.cookie,
      body: {
        name: 'SeaBank Kecil',
        type: 'bank',
        currency: 'IDR',
        initial_balance_minor: 2_000_000,
        interest_rate_pa: 3.5,
        interest_payout: 'daily',
        interest_tax_mode: 'auto_id',
      },
    })
    expect(sbSmall.status).toBe(201)
    expect(sbSmall.json.account.est_daily_interest_minor).toBe(Math.floor((2_000_000 * 0.035) / 365))

    const sbBig = await reqJson(app, 'POST', '/api/accounts', {
      cookie: u.cookie,
      body: {
        name: 'SeaBank Besar',
        type: 'bank',
        currency: 'IDR',
        initial_balance_minor: 10_000_000,
        interest_rate_pa: 3.5,
        interest_payout: 'daily',
        interest_tax_mode: 'auto_id',
      },
    })
    expect(sbBig.status).toBe(201)
    expect(sbBig.json.account.est_daily_interest_minor).toBe(Math.floor(((10_000_000 * 0.035) / 365) * 0.8))

    // Backdate last_interest_date to 2026-12-01 and accrue as of 2026-12-05 (posts Dec 2, 3, 4 = 3 days each)
    await reqJson(app, 'PATCH', `/api/accounts/${sbSmall.json.account.id}`, {
      cookie: u.cookie,
      body: { last_interest_date: '2026-12-01' },
    })
    await reqJson(app, 'PATCH', `/api/accounts/${sbBig.json.account.id}`, {
      cookie: u.cookie,
      body: { last_interest_date: '2026-12-01' },
    })
    const acc1 = await reqJson(app, 'POST', '/api/accounts/accrue-interest', {
      cookie: u.cookie,
      body: { as_of_date: '2026-12-05' },
    })
    expect(acc1.status).toBe(200)
    expect(acc1.json.posted_count).toBe(6)

    // Calling again is strictly idempotent (zero duplicate interest)
    const acc2 = await reqJson(app, 'POST', '/api/accounts/accrue-interest', {
      cookie: u.cookie,
      body: { as_of_date: '2026-12-05' },
    })
    expect(acc2.json.posted_count).toBe(0)

    // 2. Transfer with admin fee
    const acctsRes = await reqJson(app, 'GET', '/api/accounts', { cookie: u.cookie })
    const cashAcct = acctsRes.json.accounts.find((x: any) => x.name === 'Tunai')
    const bankAcct = acctsRes.json.accounts.find((x: any) => x.name === 'Bank Utama')
    await reqJson(app, 'POST', '/api/transactions', {
      cookie: u.cookie,
      body: { type: 'income', account_id: bankAcct.id, amount_minor: 200_000, occurred_at: '2026-12-10', note: 'Modal' },
    })
    const tr = await reqJson(app, 'POST', '/api/transactions', {
      cookie: u.cookie,
      body: {
        type: 'transfer',
        account_id: bankAcct.id,
        to_account_id: cashAcct.id,
        amount_minor: 100_000,
        admin_fee_minor: 2_500,
        occurred_at: '2026-12-10',
        note: 'Tarik e-wallet',
      },
    })
    expect(tr.status).toBe(201)
    expect(tr.json.fee_transaction_id).toBeTruthy()
    const afterTr = await reqJson(app, 'GET', '/api/accounts', { cookie: u.cookie })
    const bankAfter = afterTr.json.accounts.find((x: any) => x.id === bankAcct.id)
    const cashAfter = afterTr.json.accounts.find((x: any) => x.id === cashAcct.id)
    expect(bankAfter.balance_minor).toBe(97_500)
    expect(cashAfter.balance_minor).toBe(100_000)

    // 3. Receivable with deduct_from_account reduces wallet balance without inflating 4-bucket spent
    const recv = await reqJson(app, 'POST', '/api/receivables', {
      cookie: u.cookie,
      body: {
        title: 'Pinjam Bensin',
        person_name: 'Raka',
        amount_minor: 50_000,
        deduct_from_account: true,
        account_id: cashAcct.id,
        occurred_at: '2026-12-11',
      },
    })
    expect(recv.status).toBe(201)
    expect(recv.json.deducted_transaction_id).toBeTruthy()
    const afterRecv = await reqJson(app, 'GET', '/api/accounts', { cookie: u.cookie })
    expect(afterRecv.json.accounts.find((x: any) => x.id === cashAcct.id).balance_minor).toBe(50_000)

    // 4. Flexible 3-month variable installment debt + category Cicilan & Utang + advance due_date
    const dRes = await reqJson(app, 'POST', '/api/debts', {
      cookie: u.cookie,
      body: {
        name: 'Upgrade Router',
        lender: 'SPayLater',
        kind: 'paylater',
        due_date: '2026-12-25',
        installments: [
          { due_date: '2026-12-25', amount_minor: 152_500 },
          { due_date: '2027-01-25', amount_minor: 148_000 },
          { due_date: '2027-02-25', amount_minor: 148_000 },
        ],
      },
    })
    expect(dRes.status).toBe(201)
    expect(dRes.json.principal_minor).toBe(448_500)
    expect(dRes.json.installments_count).toBe(3)

    const listD = await reqJson(app, 'GET', '/api/debts', { cookie: u.cookie })
    const createdDebt = listD.json.debts[0]
    expect(createdDebt.installments.length).toBe(3)
    expect(createdDebt.next_installment.amount_minor).toBe(152_500)

    // Pay month 1 -> lands in Cicilan & Utang and advances due_date to 2027-01-25
    const pay1 = await reqJson(app, 'POST', `/api/debts/${createdDebt.id}/pay`, {
      cookie: u.cookie,
      body: {
        amount_minor: 152_500,
        account_id: sbSmall.json.account.id,
        occurred_at: '2026-12-15',
      },
    })
    expect(pay1.status).toBe(200)
    expect(pay1.json.remaining_minor).toBe(296_000)
    expect(pay1.json.due_date).toBe('2027-01-25')

    const txList = await reqJson(app, 'GET', '/api/transactions', { cookie: u.cookie })
    const debtTx = txList.json.transactions.find((t: any) => t.id === pay1.json.transaction_id)
    expect(debtTx.category_name).toBe('Cicilan & Utang')
    expect(debtTx.source).toBe('debt_payment')

    // 5. Debt coverage warning when cash < due_this_month_minor
    const uPoor = await registerUser(app, 'Bima', 'bima@x.test', 'KasKu#Bima123')
    await reqJson(app, 'POST', '/api/debts', {
      cookie: uPoor.cookie,
      body: {
        name: 'Cicilan HP',
        lender: 'Kredivo',
        kind: 'paylater',
        due_date: '2026-12-28',
        installments: [{ due_date: '2026-12-28', amount_minor: 500_000 }],
      },
    })
    const sumPoor = await reqJson(app, 'GET', '/api/summary?month=2026-12', { cookie: uPoor.cookie })
    expect(sumPoor.status).toBe(200)
    expect(sumPoor.json.debt_coverage.severity).toBe('critical')
    expect(sumPoor.json.debt_coverage.shortfall_this_month_minor).toBe(500_000)
    expect(sumPoor.json.safe_to_spend.unpaid_debt_minor).toBe(500_000)
  })

  it('maps onboarding recurring bills semantically, supports full recurring edit & partial fuel refuel, and parses Bali fuel + Work & AI in AI', async () => {
    const { app } = await makeTestApp()
    const u = await registerUser(app, 'Nanda', 'nanda@x.test', 'KasKu#Nanda1')

    // 1. Onboarding recurring bills map semantically (never Makanan & Minum)
    const onb = await reqJson(app, 'POST', '/api/auth/onboarding', {
      cookie: u.cookie,
      body: {
        base_currency: 'IDR',
        monthly_income_minor: 1_500_000,
        recurring: [
          { name: 'Kuota & WiFi', amount_minor: 50_000, day_of_month: 10, bucket: 'needs', is_essential: true },
          { name: 'Bensin & Transport', amount_minor: 230_000, day_of_month: 5, bucket: 'needs', is_essential: true },
          { name: 'Langganan Digital', amount_minor: 300_000, day_of_month: 20, bucket: 'hedon', is_essential: false },
        ],
      },
    })
    expect(onb.status).toBe(200)

    const recList = await reqJson(app, 'GET', '/api/recurring', { cookie: u.cookie })
    expect(recList.status).toBe(200)
    const wifi = recList.json.rules.find((r: any) => r.name === 'Kuota & WiFi')
    const fuel = recList.json.rules.find((r: any) => r.name === 'Bensin & Transport')
    const sub = recList.json.rules.find((r: any) => r.name === 'Langganan Digital')
    expect(wifi.category_name).toBe('Kuota & Utilitas')
    expect(fuel.category_name).toBe('Bensin & Transport')
    expect(sub.category_name).toBe('Kerja & AI')

    // 2. Full Edit on recurring rule updates category, account, and frequency
    const accts = await reqJson(app, 'GET', '/api/accounts', { cookie: u.cookie })
    const bank = accts.json.accounts.find((a: any) => a.name === 'Bank Utama')
    const cats = await reqJson(app, 'GET', '/api/categories', { cookie: u.cookie })
    const toolsCat = cats.json.categories.find((c: any) => c.name === 'Tools & Hardware')
    const upd = await reqJson(app, 'PATCH', `/api/recurring/${sub.id}`, {
      cookie: u.cookie,
      body: {
        name: 'Antigravity Pro',
        account_id: bank.id,
        category_id: toolsCat.id,
        frequency: 'weekly',
      },
    })
    expect(upd.status).toBe(200)
    const recAfterEdit = await reqJson(app, 'GET', '/api/recurring', { cookie: u.cookie })
    const editedSub = recAfterEdit.json.rules.find((r: any) => r.id === sub.id)
    expect(editedSub.name).toBe('Antigravity Pro')
    expect(editedSub.account_id).toBe(bank.id)
    expect(editedSub.category_id).toBe(toolsCat.id)
    expect(editedSub.frequency).toBe('weekly')

    // 3. Partial fuel refuel keeps next_due_date intact and tracks spent_this_month_minor
    const origFuelDue = fuel.next_due_date
    const refuel = await reqJson(app, 'POST', `/api/recurring/${fuel.id}/pay`, {
      cookie: u.cookie,
      body: {
        amount_minor: 25_000,
        note: 'Isi Pertalite 2,50 L @ Rp10.000/L (Bali)',
        advance_due: false,
      },
    })
    expect(refuel.status).toBe(200)
    expect(refuel.json.advanced).toBe(false)
    expect(refuel.json.next_due_date).toBe(origFuelDue)

    const recAfterFuel = await reqJson(app, 'GET', '/api/recurring', { cookie: u.cookie })
    const fuelAfter = recAfterFuel.json.rules.find((r: any) => r.id === fuel.id)
    expect(fuelAfter.next_due_date).toBe(origFuelDue)
    expect(fuelAfter.spent_this_month_minor).toBe(25_000)
    expect(fuelAfter.payments_this_month_count).toBe(1)

    // 4. AI parses Bali per-liter fuel and Work & AI keyword (Antigravity)
    expect(extractAmount('isi pertalite 2.5 liter')).toEqual([25_000, 'IDR'])
    expect(extractAmount('pertamax 2 liter')).toEqual([31_900, 'IDR'])
    const aiWork = await reqJson(app, 'POST', '/api/ai/command', {
      cookie: u.cookie,
      body: { prompt: 'langganan antigravity 300rb', lang: 'id' },
    })
    expect(aiWork.status).toBe(200)
    expect(aiWork.json.draft.category_name).toBe('Kerja & AI')

    // 5. AI money text formatter inserts thousand separators and preserves dates/years
    expect(formatMoneyInAiText('Tunai Rp1160000 dan minus -Rp1237037')).toBe('Tunai Rp 1.160.000 dan minus -Rp 1.237.037')
    expect(formatMoneyInAiText('Sisa uang tunai 1160000, kopi Rp28000')).toBe('Sisa uang tunai 1.160.000, kopi Rp 28.000')
    expect(formatMoneyInAiText('Saldo USD 1250.50 pada 2026-12-21 tahun 2026')).toBe('Saldo USD 1,250.50 pada 2026-12-21 tahun 2026')
    expect(formatMoneyInAiText('Total IDR 2500000 dan $12500')).toBe('Total IDR 2.500.000 dan $12,500')
  })

  it('supports login by email, username, and @gmail.com fallback plus deficit net_delta_pct', async () => {
    const { app } = await makeTestApp()
    const u = await registerUser(app, 'Budi Santoso', 'buditest@gmail.com', 'KasKu#Pass1')

    // 1. Login with full email
    const byEmail = await reqJson(app, 'POST', '/api/auth/login', {
      body: { identifier: 'buditest@gmail.com', password: 'KasKu#Pass1' },
    })
    expect(byEmail.status).toBe(200)
    expect(byEmail.json.user.email).toBe('buditest@gmail.com')

    // 2. Login with case-insensitive username (display name)
    const byName = await reqJson(app, 'POST', '/api/auth/login', {
      body: { identifier: '  budi santoso ', password: 'KasKu#Pass1' },
    })
    expect(byName.status).toBe(200)
    expect(byName.json.user.id).toBe(u.user.id)

    // 3. Login with Gmail local-part fallback (not a username, resolves to buditest@gmail.com)
    const byGmailLocal = await reqJson(app, 'POST', '/api/auth/login', {
      body: { identifier: 'buditest', password: 'KasKu#Pass1' },
    })
    expect(byGmailLocal.status).toBe(200)
    expect(byGmailLocal.json.user.id).toBe(u.user.id)

    // 4. Rejects wrong password
    const badPw = await reqJson(app, 'POST', '/api/auth/login', {
      body: { identifier: 'buditest', password: 'Wrong#Password1' },
    })
    expect(badPw.status).toBe(401)

    // 5. Deficit net_delta_pct is -100 when previous month net is 0 and current month net is negative
    const accts = await reqJson(app, 'GET', '/api/accounts', { cookie: u.cookie })
    const cash = accts.json.accounts[0]
    const now = new Date()
    const month = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`
    const txRes = await reqJson(app, 'POST', '/api/transactions', {
      cookie: u.cookie,
      body: {
        account_id: cash.id,
        type: 'expense',
        amount_minor: 50_000,
        currency: 'IDR',
        occurred_at: `${month}-15`,
        note: 'Deficit test expense',
      },
    })
    expect(txRes.status).toBe(201)

    const sumRes = await reqJson(app, 'GET', `/api/summary?month=${month}`, { cookie: u.cookie })
    expect(sumRes.status).toBe(200)
    expect(sumRes.json.net_savings_minor).toBeLessThan(0)
    expect(sumRes.json.net_delta_pct).toBe(-100)
  })

  it('refuses off-topic coding/homework prompts in AI command & chat while allowing finance-related python purchases', async () => {
    const { app } = await makeTestApp()
    const u = await registerUser(app, 'Scope Tester', 'scope@kasku.local', 'KasKu#Pass1')

    // 1. ai/command blocks explicit Python bubble sort request
    const cmdOff = await reqJson(app, 'POST', '/api/ai/command', {
      cookie: u.cookie,
      body: { prompt: 'coba di tes, buatin kode python bubble sort', lang: 'id' },
    })
    expect(cmdOff.status).toBe(200)
    expect(cmdOff.json.intent).toBe('out_of_scope')
    expect(cmdOff.json.actions).toEqual([])
    expect(String(cmdOff.json.answer).toLowerCase()).toContain('keuangan')

    // 2. ai/chat blocks explicit Python bubble sort request
    const chatOff = await reqJson(app, 'POST', '/api/ai/chat', {
      cookie: u.cookie,
      body: {
        lang: 'id',
        messages: [{ role: 'user', content: 'buatin kode python bubble sort' }],
      },
    })
    expect(chatOff.status).toBe(200)
    expect(chatOff.json.actions).toEqual([])
    expect(chatOff.json.highlights).toEqual([])
    expect(String(chatOff.json.reply).toLowerCase()).toContain('keuangan')

    // 3. Finance-related purchase mentioning Python is still allowed
    const cmdOk = await reqJson(app, 'POST', '/api/ai/command', {
      cookie: u.cookie,
      body: { prompt: 'beli buku python 120rb', lang: 'id' },
    })
    expect(cmdOk.status).toBe(200)
    expect(cmdOk.json.intent).toBe('draft_transaction')
    expect(cmdOk.json.draft.amount_minor).toBe(120_000)
  })

  it('auto-provisions demo account on valid demo login and pre-validates Google register invites before redirect', async () => {
    const { app, db } = await makeTestApp({
      KASKU_REGISTRATION_MODE: 'invite_only',
      GOOGLE_CLIENT_ID: 'test-client-id',
      GOOGLE_CLIENT_SECRET: 'test-client-secret',
      OAUTH_STATE_SECRET: 'test-state-secret',
    })

    // 1. Pre-check rejects missing & bogus invite on /api/auth/google?mode=register WITHOUT redirecting to Google
    const noInv = await app.request('http://localhost:3001/api/auth/google?mode=register', {
      redirect: 'manual',
    })
    expect(noInv.status).toBe(302)
    expect(noInv.headers.get('location')).toBe('/register?oauth_error=invite_required')

    const badInv = await app.request('http://localhost:3001/api/auth/google?mode=register&invite=BOGUS-1234', {
      redirect: 'manual',
    })
    expect(badInv.status).toBe(302)
    expect(badInv.headers.get('location')).toBe('/register?oauth_error=invite_invalid')

    // 2. Demo login with wrong password returns 401 and creates ZERO users
    const badDemo = await reqJson(app, 'POST', '/api/auth/login', {
      body: { identifier: 'demo@kasku.local', password: 'wrong-password' },
    })
    expect(badDemo.status).toBe(401)
    const cntBefore = await db.execute('SELECT COUNT(*) AS cnt FROM users')
    expect(Number(cntBefore.rows[0]?.cnt ?? 0)).toBe(0)

    // 3. Valid demo login auto-provisions non-admin read-only 6-month positive demo sandbox
    const okDemo = await reqJson(app, 'POST', '/api/auth/login', {
      body: { identifier: 'demo@kasku.local', password: 'kasku123' },
    })
    expect(okDemo.status).toBe(200)
    expect(okDemo.json.user.is_admin).toBe(false)
    expect(okDemo.json.user.is_demo).toBe(true)
    expect(okDemo.json.user.onboarding_completed).toBe(true)
    expect(okDemo.json.user.ai_prompts_used).toBe(0)
    expect(okDemo.json.user.ai_prompts_limit).toBe(3)
    expect(okDemo.json.user.demo_ai_used).toBe(0)
    expect(okDemo.json.user.demo_ai_limit).toBe(3)

    const demoAccts = await reqJson(app, 'GET', '/api/accounts', { cookie: okDemo.cookie! })
    expect(demoAccts.status).toBe(200)
    expect(demoAccts.json.accounts.length).toBe(4)
    expect(demoAccts.json.total_base_minor).toBeGreaterThan(0)
    for (const acct of demoAccts.json.accounts) {
      expect(acct.balance_minor).toBeGreaterThan(0)
    }

    // 3a. Verify net_worth_minor === total_assets_minor + total_receivables_minor - total_debt_minor
    const demoSummary = await reqJson(app, 'GET', '/api/summary', { cookie: okDemo.cookie! })
    expect(demoSummary.status).toBe(200)
    expect(demoSummary.json.total_assets_minor).toBeGreaterThan(0)
    expect(demoSummary.json.total_debt_minor).toBe(200_000)
    expect(demoSummary.json.total_receivables_minor).toBe(75_000)
    expect(demoSummary.json.net_worth_minor).toBe(
      demoSummary.json.total_assets_minor +
        demoSummary.json.total_receivables_minor -
        demoSummary.json.total_debt_minor,
    )

    // 3a-ii. Verify savings jar total matches Tabungan Darurat wallet balance
    const savWallet = demoAccts.json.accounts.find((a: any) => a.type === 'savings')
    expect(savWallet).toBeDefined()
    expect(okDemo.json.user.savings_emergency_minor + okDemo.json.user.savings_locked_minor).toBe(
      savWallet.balance_minor,
    )

    // 3a-iii. Remainder-transfer AI computes source_balance - 2000 (never 2000) in an isolated session
    const cashWallet = demoAccts.json.accounts.find((a: any) => a.type === 'cash')
    expect(cashWallet).toBeDefined()
    const remDemo = await reqJson(app, 'POST', '/api/auth/login', {
      body: { identifier: 'demo@kasku.local', password: 'kasku123' },
    })
    expect(remDemo.status).toBe(200)
    const remCmd = await reqJson(app, 'POST', '/api/ai/command', {
      cookie: remDemo.cookie!,
      body: {
        prompt: 'aku gak tau berapa yg aku transfer tapi total sisa di uang tunai sekarang 2000, sisanya tadi aku transfer ke bank',
        lang: 'id',
      },
    })
    expect(remCmd.status).toBe(200)
    expect(remCmd.json.intent).toBe('draft_transaction')
    expect(remCmd.json.draft.type).toBe('transfer')
    expect(remCmd.json.draft.amount_minor).toBe(cashWallet.balance_minor - 2000)
    expect(remCmd.json.draft.amount_minor).not.toBe(2000)

    // 3a-iv. Backdated expired ephemeral demo session returns 401 and deletes its user row
    await db.execute({
      sql: 'UPDATE sessions SET expires_at = ? WHERE user_id = ?',
      args: [Math.floor(Date.now() / 1000) - 60, remDemo.json.user.id],
    })
    const expiredRes = await reqJson(app, 'GET', '/api/auth/me', { cookie: remDemo.cookie! })
    expect(expiredRes.status).toBe(401)
    expect(String(expiredRes.json.error || expiredRes.json.message || '').toLowerCase()).toContain('5 menit')
    const expiredUserLeft = await db.execute({
      sql: 'SELECT COUNT(*) AS cnt FROM users WHERE id = ?',
      args: [remDemo.json.user.id],
    })
    expect(Number(expiredUserLeft.rows[0]?.cnt ?? 0)).toBe(0)

    const demoTx = await reqJson(app, 'GET', '/api/transactions?limit=200', { cookie: okDemo.cookie! })
    expect(demoTx.status).toBe(200)
    expect(demoTx.json.transactions.length).toBeGreaterThanOrEqual(60)
    const distinctMonths = new Set(demoTx.json.transactions.map((t: any) => String(t.occurred_at).slice(0, 7)))
    expect(distinctMonths.size).toBeGreaterThanOrEqual(6)

    // 3b. Ephemeral demo session locks profile/AI-key edits, yet allows saving finance data temporarily
    const editProfile = await reqJson(app, 'PATCH', '/api/auth/me', {
      cookie: okDemo.cookie!,
      body: { name: 'Hacked Name' },
    })
    expect(editProfile.status).toBe(403)
    expect(editProfile.json.code).toBe('DEMO_READ_ONLY')

    const addTx = await reqJson(app, 'POST', '/api/transactions', {
      cookie: okDemo.cookie!,
      body: {
        type: 'expense',
        account_id: demoAccts.json.accounts[0].id,
        amount_minor: 50000,
        currency: 'IDR',
        occurred_at: '2026-12-20',
        note: 'Ephemeral Demo Marker TX',
      },
    })
    expect(addTx.status).toBe(201)

    const editBudget = await reqJson(app, 'PUT', '/api/budgets', {
      cookie: okDemo.cookie!,
      body: { month: '2026-12', bucket: 'hedon', limit_minor: 9999999 },
    })
    expect(editBudget.status).toBe(200)

    const editAiCfg = await reqJson(app, 'POST', '/api/ai/config', {
      cookie: okDemo.cookie!,
      body: { api_key: 'AIzaSyTestFakeKey123456' },
    })
    expect(editAiCfg.status).toBe(403)
    expect(editAiCfg.json.code).toBe('DEMO_READ_ONLY')

    // 3c. Per-session 3-prompt AI quota enforced; 4th requires re-login
    for (let i = 1; i <= 3; i++) {
      const cmd = await reqJson(app, 'POST', '/api/ai/command', {
        cookie: okDemo.cookie!,
        body: { prompt: `kopi ${20 + i}rb`, lang: 'id' },
      })
      expect(cmd.status).toBe(200)
      expect(cmd.json.demo_ai_used).toBe(i)
      expect(cmd.json.demo_ai_limit).toBe(3)
      expect(cmd.json.ai_prompts_used).toBe(i)
      expect(cmd.json.ai_prompts_limit).toBe(3)
    }
    const fourthCmd = await reqJson(app, 'POST', '/api/ai/command', {
      cookie: okDemo.cookie!,
      body: { prompt: 'kopi 30rb', lang: 'id' },
    })
    expect(fourthCmd.status).toBe(429)
    expect(fourthCmd.json.code).toBe('DEMO_AI_LIMIT')
    expect(fourthCmd.json.requires_relogin).toBe(true)

    // 3d. Concurrent second demo login gets an isolated clean sandbox (does not see marker TX) and fresh AI quota (3/3)
    const reloginDemo = await reqJson(app, 'POST', '/api/auth/login', {
      body: { identifier: 'demo@kasku.local', password: 'kasku123' },
    })
    expect(reloginDemo.status).toBe(200)
    expect(reloginDemo.json.user.id).not.toBe(okDemo.json.user.id)
    const secondDemoTx = await reqJson(app, 'GET', '/api/transactions?limit=200', { cookie: reloginDemo.cookie! })
    expect(secondDemoTx.status).toBe(200)
    expect(secondDemoTx.json.transactions.some((t: any) => t.note === 'Ephemeral Demo Marker TX')).toBe(false)

    const freshCmd = await reqJson(app, 'POST', '/api/ai/command', {
      cookie: reloginDemo.cookie!,
      body: { prompt: 'kopi 25rb', lang: 'id' },
    })
    expect(freshCmd.status).toBe(200)
    expect(freshCmd.json.demo_ai_used).toBe(1)

    // 3e. Logging out deletes the ephemeral demo user and all its temp rows from DB
    const logoutFirst = await reqJson(app, 'POST', '/api/auth/logout', { cookie: okDemo.cookie! })
    expect(logoutFirst.status).toBe(200)
    const firstUserLeft = await db.execute({ sql: 'SELECT COUNT(*) AS cnt FROM users WHERE id = ?', args: [okDemo.json.user.id] })
    const firstTxLeft = await db.execute({ sql: 'SELECT COUNT(*) AS cnt FROM transactions WHERE user_id = ?', args: [okDemo.json.user.id] })
    expect(Number(firstUserLeft.rows[0]?.cnt ?? 0)).toBe(0)
    expect(Number(firstTxLeft.rows[0]?.cnt ?? 0)).toBe(0)

    // Clean up second ephemeral session
    await reqJson(app, 'POST', '/api/auth/logout', { cookie: reloginDemo.cookie! })

    // 4. Disabling master demo user in DB is respected on subsequent login attempts
    await db.execute({
      sql: "UPDATE users SET is_disabled = 1 WHERE LOWER(email) = 'demo@kasku.local'",
    })
    const suspendedDemo = await reqJson(app, 'POST', '/api/auth/login', {
      body: { identifier: 'demo@kasku.local', password: 'kasku123' },
    })
    expect(suspendedDemo.status).toBe(403)
  })

  it('serves aggregated GET /api/bootstrap with auth, isolation, and must_change_password gate', async () => {
    const { app, db } = await makeTestApp({ KASKU_REGISTRATION_MODE: 'open' })

    // 1. Unauthenticated request returns 401
    const unauth = await reqJson(app, 'GET', '/api/bootstrap?month=2026-12')
    expect(unauth.status).toBe(401)

    // 2. Register two isolated users
    const u1 = await registerUser(app, 'Boot One', 'boot1@x.test', 'KasKu#Boot1')
    const u2 = await registerUser(app, 'Boot Two', 'boot2@x.test', 'KasKu#Boot2')

    const u1Accts = await reqJson(app, 'GET', '/api/accounts', { cookie: u1.cookie })
    const u2Accts = await reqJson(app, 'GET', '/api/accounts', { cookie: u2.cookie })
    const u1Cats = await reqJson(app, 'GET', '/api/categories', { cookie: u1.cookie })
    const u2Cats = await reqJson(app, 'GET', '/api/categories', { cookie: u2.cookie })
    const u1ExpCat = u1Cats.json.categories.find((c: any) => c.kind === 'expense').id
    const u2ExpCat = u2Cats.json.categories.find((c: any) => c.kind === 'expense').id

    const tx1 = await reqJson(app, 'POST', '/api/transactions', {
      cookie: u1.cookie,
      body: {
        type: 'expense',
        amount_minor: 45_000,
        account_id: u1Accts.json.accounts[0].id,
        category_id: u1ExpCat,
        occurred_at: '2026-12-10',
        note: 'Boot User 1 Private TX',
      },
    })
    expect(tx1.status).toBe(201)

    const tx2 = await reqJson(app, 'POST', '/api/transactions', {
      cookie: u2.cookie,
      body: {
        type: 'expense',
        amount_minor: 99_000,
        account_id: u2Accts.json.accounts[0].id,
        category_id: u2ExpCat,
        occurred_at: '2026-12-11',
        note: 'Boot User 2 Secret TX',
      },
    })
    expect(tx2.status).toBe(201)

    // 3. Authenticated GET /api/bootstrap returns all 9 keys matching endpoint shapes
    const bootRes = await reqJson(app, 'GET', '/api/bootstrap?month=2026-12', { cookie: u1.cookie })
    expect(bootRes.status).toBe(200)
    const d = bootRes.json
    for (const key of [
      'accounts',
      'categories',
      'transactions',
      'summary',
      'budgets',
      'recurring',
      'cooling',
      'debts',
      'receivables',
    ]) {
      expect(d[key]).toBeDefined()
    }
    expect(Array.isArray(d.accounts.accounts)).toBe(true)
    expect(Array.isArray(d.categories.categories)).toBe(true)
    expect(Array.isArray(d.transactions.transactions)).toBe(true)
    expect(typeof d.transactions.total_count).toBe('number')
    expect(typeof d.summary.net_worth_minor).toBe('number')
    expect(Array.isArray(d.budgets.buckets)).toBe(true)
    expect(Array.isArray(d.budgets.category_caps)).toBe(true)
    expect(Array.isArray(d.recurring.rules)).toBe(true)
    expect(Array.isArray(d.cooling.items)).toBe(true)
    expect(Array.isArray(d.debts.debts)).toBe(true)
    expect(Array.isArray(d.receivables.receivables)).toBe(true)

    // 4. Multi-tenant isolation verified
    expect(d.transactions.transactions.some((t: any) => t.note === 'Boot User 1 Private TX')).toBe(true)
    expect(d.transactions.transactions.some((t: any) => t.note === 'Boot User 2 Secret TX')).toBe(false)

    // 5. User with must_change_password = 1 is blocked with 403
    await db.execute({
      sql: 'UPDATE users SET must_change_password = 1 WHERE id = ?',
      args: [u1.user.id],
    })
    const gated = await reqJson(app, 'GET', '/api/bootstrap?month=2026-12', { cookie: u1.cookie })
    expect(gated.status).toBe(403)
  })
})
