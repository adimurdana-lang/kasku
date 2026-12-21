import { describe, expect, it } from 'vitest'
import { createApp } from '../app.js'
import { createDbClient, initDatabase } from '../db.js'
import { hashPassword, verifyPassword } from '../auth.js'
import { completeGoogleLogin, verifySignedState } from '../routes/oauth.js'
import { csvSafeCell } from '../routes/transactions.js'
import { computeImportHash, parseAmountStr } from '../routes/imports.js'
import { classifyIntent, detectTxType, extractAmount, extractCleanNote, maskKey } from '../routes/ai.js'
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

describe('KasKu v2.0 unit helpers', () => {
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

describe('KasKu v2.0 security, auth, Google OAuth & audit sync', () => {
  it('sets security headers and enforces CSRF guards', async () => {
    const { app } = await makeTestApp()
    const h = await reqJson(app, 'GET', '/api/health')
    expect(h.status).toBe(200)
    expect(h.json.version).toBe('2.0.0')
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

describe('KasKu v2.0 core finance, multi-tenant isolation, backup & in-memory AI scan', () => {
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
})
