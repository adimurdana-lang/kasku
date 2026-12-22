import crypto from 'node:crypto'
import type { Context } from 'hono'
import type { DbClient, DbExecutor } from '../db.js'
import { getRegistrationMode, isAdminGeminiShared } from '../db.js'
import { generateTempPassword, hashPassword, requireAdmin, requireAuth } from '../auth.js'
import { AppError } from '../error.js'
import { nowUnix } from '../money.js'

export async function writeAudit(
  exec: DbExecutor,
  adminId: string,
  action: string,
  targetUserId: string | null,
  detail: string,
): Promise<void> {
  try {
    await exec.execute({
      sql: `INSERT INTO admin_audit_logs (id, admin_id, action, target_user_id, detail, created_at)
            VALUES (?, ?, ?, ?, ?, ?)`,
      args: [crypto.randomUUID(), adminId, action, targetUserId, detail, nowUnix()],
    })
  } catch {
    // Audit logging must not crash user-facing success flows.
  }
}

export async function adminOverview(
  c: Context,
  db: DbClient,
  env: Record<string, string | undefined>,
) {
  const user = await requireAuth(c, db)
  requireAdmin(user)
  const now = nowUnix()

  const [regMode, envLocked] = await getRegistrationMode(db, env)
  const shareGemini = await isAdminGeminiShared(db)
  const keyRes = await db.execute(
    `SELECT 1 FROM user_ai_settings s JOIN users u ON u.id = s.user_id
     WHERE u.is_admin = 1 AND TRIM(s.gemini_api_key) != '' LIMIT 1`,
  )
  const adminHasGeminiKey = keyRes.rows.length > 0

  const usersRes = await db.execute({
    sql: `SELECT u.id, u.name, u.email, u.base_currency, u.is_admin, u.is_disabled,
                 u.must_change_password, u.onboarding_completed, u.created_at,
                 (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > ?) AS active_sessions_count
          FROM users u
          WHERE LOWER(u.email) NOT LIKE 'demo+%@kasku.local'
          ORDER BY u.is_admin DESC, u.created_at ASC`,
    args: [now],
  })

  let totalUsers = 0
  let activeUsers = 0
  let disabledUsers = 0
  let totalSessions = 0
  const usersList = usersRes.rows.map((r) => {
    totalUsers++
    const isDisabled = Number(r.is_disabled ?? 0) !== 0
    if (isDisabled) disabledUsers++
    else activeUsers++
    const sessCnt = Number(r.active_sessions_count ?? 0)
    totalSessions += sessCnt
    return {
      id: String(r.id),
      name: String(r.name),
      email: String(r.email),
      base_currency: String(r.base_currency),
      is_admin: Number(r.is_admin ?? 0) !== 0,
      is_disabled: isDisabled,
      must_change_password: Number(r.must_change_password ?? 0) !== 0,
      onboarding_completed: Number(r.onboarding_completed ?? 0) !== 0,
      created_at: Number(r.created_at ?? 0),
      active_sessions_count: sessCnt,
    }
  })

  const invRes = await db.execute(
    `SELECT id, code, label, max_uses, uses_count, expires_at, created_at, revoked_at
     FROM invite_codes ORDER BY created_at DESC LIMIT 50`,
  )
  let activeInvites = 0
  const invites = invRes.rows.map((r) => {
    const maxUses = Number(r.max_uses ?? 1)
    const usesCount = Number(r.uses_count ?? 0)
    const expiresAt = r.expires_at !== null && r.expires_at !== undefined ? Number(r.expires_at) : null
    const revokedAt = r.revoked_at !== null && r.revoked_at !== undefined ? Number(r.revoked_at) : null
    const expired = expiresAt !== null && expiresAt <= now
    if (revokedAt === null && usesCount < maxUses && !expired) {
      activeInvites++
    }
    return {
      id: String(r.id),
      code: String(r.code),
      label: String(r.label ?? ''),
      max_uses: maxUses,
      uses_count: usesCount,
      expires_at: expiresAt,
      created_at: Number(r.created_at ?? 0),
      revoked_at: revokedAt,
    }
  })

  const auditRes = await db.execute(
    `SELECT id, action, target_user_id, detail, created_at
     FROM admin_audit_logs
     ORDER BY created_at DESC
     LIMIT 50`,
  )
  const auditLogs = auditRes.rows.map((r) => ({
    id: String(r.id),
    action: String(r.action),
    target_user_id: r.target_user_id !== null && r.target_user_id !== undefined ? String(r.target_user_id) : null,
    detail: String(r.detail ?? ''),
    created_at: Number(r.created_at ?? 0),
  }))

  return c.json({
    stats: {
      total_users: totalUsers,
      active_users: activeUsers,
      disabled_users: disabledUsers,
      active_sessions: totalSessions,
      active_invites: activeInvites,
    },
    registration_mode: regMode,
    env_locked: envLocked,
    share_admin_gemini_key: shareGemini,
    admin_has_gemini_key: adminHasGeminiKey,
    users: usersList,
    invites,
    audit_logs: auditLogs,
  })
}

export async function adminResetPassword(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  requireAdmin(user)
  const targetId = c.req.param('id') ?? ''
  if (targetId === user.id) {
    throw AppError.badRequest('Gunakan menu Pengaturan > Keamanan untuk mengganti password admin sendiri.')
  }
  const found = await db.execute({ sql: 'SELECT email FROM users WHERE id = ?', args: [targetId] })
  const targetEmail = found.rows[0]?.email ? String(found.rows[0].email) : null
  if (!targetEmail) throw AppError.notFound('Akun user tidak ditemukan.')

  const tempPw = generateTempPassword()
  const pwHash = hashPassword(tempPw)

  await db.batch(
    [
      {
        sql: 'UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?',
        args: [pwHash, targetId],
      },
      {
        sql: 'DELETE FROM sessions WHERE user_id = ?',
        args: [targetId],
      },
    ],
    'write',
  )
  await writeAudit(
    db,
    user.id,
    'reset_password',
    targetId,
    `Reset password sementara untuk ${targetEmail}`,
  )

  return c.json({
    ok: true,
    temporary_password: tempPw,
    email: targetEmail,
  })
}

export async function adminSetUserStatus(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  requireAdmin(user)
  const targetId = c.req.param('id') ?? ''
  if (targetId === user.id) {
    throw AppError.badRequest('Admin tidak dapat menonaktifkan akun sendiri.')
  }
  const body = await c.req.json().catch(() => ({}))
  const isDisabled = Boolean(body?.is_disabled)

  const found = await db.execute({ sql: 'SELECT email FROM users WHERE id = ?', args: [targetId] })
  const email = found.rows[0]?.email ? String(found.rows[0].email) : null
  if (!email) throw AppError.notFound('Akun user tidak ditemukan.')

  await db.execute({
    sql: 'UPDATE users SET is_disabled = ? WHERE id = ?',
    args: [isDisabled ? 1 : 0, targetId],
  })
  if (isDisabled) {
    await db.execute({ sql: 'DELETE FROM sessions WHERE user_id = ?', args: [targetId] })
    await writeAudit(db, user.id, 'suspend_user', targetId, `Menonaktifkan ${email}`)
  } else {
    await writeAudit(db, user.id, 'activate_user', targetId, `Mengaktifkan kembali ${email}`)
  }
  return c.json({ ok: true })
}

export async function adminRevokeUserSessions(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  requireAdmin(user)
  const targetId = c.req.param('id') ?? ''
  if (targetId === user.id) {
    throw AppError.badRequest('Gunakan Keluar Semua Perangkat Lain di Pengaturan untuk sesi sendiri.')
  }
  const found = await db.execute({ sql: 'SELECT email FROM users WHERE id = ?', args: [targetId] })
  const email = found.rows[0]?.email ? String(found.rows[0].email) : null
  if (!email) throw AppError.notFound('Akun user tidak ditemukan.')

  const res = await db.execute({ sql: 'DELETE FROM sessions WHERE user_id = ?', args: [targetId] })
  await writeAudit(
    db,
    user.id,
    'revoke_sessions',
    targetId,
    `Mengeluarkan ${res.rowsAffected} sesi milik ${email}`,
  )
  return c.json({ ok: true, revoked_sessions: res.rowsAffected })
}

export async function adminDeleteUser(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  requireAdmin(user)
  const targetId = c.req.param('id') ?? ''
  if (targetId === user.id) {
    throw AppError.badRequest('Admin tidak dapat menghapus akun sendiri.')
  }
  const found = await db.execute({
    sql: 'SELECT email, is_admin FROM users WHERE id = ?',
    args: [targetId],
  })
  const row = found.rows[0]
  if (!row) throw AppError.notFound('Akun user tidak ditemukan.')
  if (Number(row.is_admin ?? 0) !== 0) {
    throw AppError.badRequest('Akun admin tidak dapat dihapus.')
  }
  const email = String(row.email)
  await db.execute({ sql: 'DELETE FROM users WHERE id = ?', args: [targetId] })
  await writeAudit(db, user.id, 'delete_user', targetId, `Menghapus akun ${email}`)
  return c.json({ ok: true })
}

export async function adminSetGeminiSharing(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  requireAdmin(user)
  const body = await c.req.json().catch(() => ({}))
  const enabled = Boolean(body?.enabled)

  await db.execute({
    sql: `INSERT INTO app_settings (key, value, updated_at)
          VALUES ('share_admin_gemini_key', ?, ?)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    args: [enabled ? '1' : '0', nowUnix()],
  })
  await writeAudit(
    db,
    user.id,
    'toggle_gemini_sharing',
    null,
    enabled
      ? 'Mengaktifkan berbagi API key Gemini ke user terdaftar'
      : 'Menonaktifkan berbagi API key Gemini',
  )
  return c.json({ ok: true, share_admin_gemini_key: enabled })
}
