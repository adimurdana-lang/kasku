import 'dotenv/config'
import crypto from 'node:crypto'
import { createDbClient, initDatabase, resolveDbUrl, seedUserDefaults, personaCoolingThreshold } from '../db.js'
import { hashPassword } from '../auth.js'
import { nowUnix } from '../money.js'

const DEMO_EMAIL = 'demo@kasku.local'
const DEMO_NAME = 'Akun Demo'
const DEMO_PASS = process.env.KASKU_DEMO_PASSWORD?.trim() || 'kasku123'

const url = resolveDbUrl()
const client = createDbClient(url)
await initDatabase(client, url)

const existing = await client.execute({
  sql: 'SELECT id, is_disabled FROM users WHERE LOWER(email) = ?',
  args: [DEMO_EMAIL],
})

const pwHash = hashPassword(DEMO_PASS)
const now = nowUnix()

if (existing.rows.length > 0) {
  const id = String(existing.rows[0].id)
  await client.execute({
    sql: 'UPDATE users SET password_hash = ?, is_disabled = 0, must_change_password = 0 WHERE id = ?',
    args: [pwHash, id],
  })
  console.log(`Akun demo ${DEMO_EMAIL} sudah ada dan password telah disinkronkan (${url.startsWith('file:') ? url : 'Turso Cloud'}).`)
} else {
  const userId = crypto.randomUUID()
  const cooling = personaCoolingThreshold('IDR', 'student_800k')
  const tx = await client.transaction('write')
  try {
    await tx.execute({
      sql: `INSERT INTO users (
              id, name, email, password_hash, base_currency, cooling_threshold_minor,
              is_admin, onboarding_completed, monthly_income_minor,
              emergency_ratio_pct, savings_goal_name, savings_goal_target_minor,
              savings_emergency_minor, savings_locked_minor, is_disabled, must_change_password, created_at
            ) VALUES (?, ?, ?, ?, 'IDR', ?, 0, 1, 800000, 60, 'Dana Darurat', 1200000, 200000, 0, 0, 0, ?)`,
      args: [userId, DEMO_NAME, DEMO_EMAIL, pwHash, cooling, now],
    })
    await seedUserDefaults(tx, userId, 'IDR', 'student_800k')
    await tx.commit()
  } catch (err) {
    await tx.rollback().catch(() => {})
    throw err
  } finally {
    tx.close()
  }
  console.log(`Akun demo ${DEMO_EMAIL} berhasil dibuat (${url.startsWith('file:') ? url : 'Turso Cloud'}).`)
}

client.close()
