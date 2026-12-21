import crypto from 'node:crypto'
import type { Context } from 'hono'
import type { DbClient } from '../db.js'
import { requireAuth } from '../auth.js'
import { AppError } from '../error.js'
import { validateHexColor } from '../money.js'

const VALID_BUCKETS = ['needs', 'education', 'hedon', 'savings']

export async function listCategories(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const res = await db.execute({
    sql: `SELECT id, name, kind, bucket, color, icon, is_archived
          FROM categories WHERE user_id = ?
          ORDER BY is_archived ASC, kind DESC, name ASC`,
    args: [user.id],
  })
  const categories = res.rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    kind: String(r.kind),
    bucket: r.bucket !== null && r.bucket !== undefined ? String(r.bucket) : null,
    color: String(r.color),
    icon: String(r.icon),
    is_archived: Number(r.is_archived ?? 0) !== 0,
  }))
  return c.json({ categories })
}

export async function createCategory(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const req = await c.req.json().catch(() => ({}))
  const name = String(req?.name ?? '').trim()
  if (!name || [...name].length > 80) {
    throw AppError.badRequest('Nama kategori wajib diisi (maks 80 karakter)')
  }
  const kind = String(req?.kind ?? '').trim().toLowerCase()
  if (kind !== 'income' && kind !== 'expense') {
    throw AppError.badRequest('Kind harus income atau expense')
  }
  let bucket: string | null = null
  if (kind === 'expense') {
    const b = String(req?.bucket || 'needs').trim().toLowerCase()
    if (!VALID_BUCKETS.includes(b)) throw AppError.badRequest('Pos tidak valid')
    bucket = b
  }
  const color =
    req?.color && String(req.color).trim()
      ? validateHexColor(String(req.color))
      : '#4E5560'
  const rawIcon = req?.icon ? String(req.icon).trim() : ''
  const icon = rawIcon && [...rawIcon].length <= 40 ? rawIcon : 'tag'
  const id = crypto.randomUUID()

  await db.execute({
    sql: `INSERT INTO categories (id, user_id, name, kind, bucket, color, icon, is_archived)
          VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
    args: [id, user.id, name, kind, bucket, color, icon],
  })
  return c.json({ category: { id, name, kind, bucket, color, icon, is_archived: false } }, 201)
}

export async function updateCategory(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const id = c.req.param('id') ?? ''
  const req = await c.req.json().catch(() => ({}))

  const ex = await db.execute({
    sql: 'SELECT name, kind, bucket, color, icon, is_archived FROM categories WHERE id = ? AND user_id = ?',
    args: [id, user.id],
  })
  const row = ex.rows[0]
  if (!row) throw AppError.notFound('Kategori tidak ditemukan')

  const curName = String(row.name)
  const kind = String(row.kind)
  const curBucket = row.bucket !== null ? String(row.bucket) : null
  const curColor = String(row.color)
  const curIcon = String(row.icon)
  const curArch = Number(row.is_archived ?? 0)

  let name = curName
  if (req?.name !== undefined) {
    const t = String(req.name).trim()
    if (!t || [...t].length > 80) throw AppError.badRequest('Nama kategori harus 1-80 karakter')
    name = t
  }
  let bucket: string | null = null
  if (kind === 'expense') {
    const rawB = req?.bucket ? String(req.bucket).trim().toLowerCase() : ''
    bucket = VALID_BUCKETS.includes(rawB) ? rawB : curBucket
  }
  const color =
    req?.color && String(req.color).trim() ? validateHexColor(String(req.color)) : curColor
  const rawIcon = req?.icon ? String(req.icon).trim() : ''
  const icon = rawIcon && [...rawIcon].length <= 40 ? rawIcon : curIcon
  const isArchived = req?.is_archived !== undefined ? (req.is_archived ? 1 : 0) : curArch

  await db.execute({
    sql: `UPDATE categories SET name = ?, bucket = ?, color = ?, icon = ?, is_archived = ?
          WHERE id = ? AND user_id = ?`,
    args: [name, bucket, color, icon, isArchived, id, user.id],
  })
  return c.json({ ok: true })
}

export async function removeCategory(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  const id = c.req.param('id') ?? ''

  const usedRes = await db.execute({
    sql: `SELECT
            (SELECT COUNT(*) FROM transactions WHERE user_id = ? AND category_id = ?) +
            (SELECT COUNT(*) FROM monthly_budgets WHERE user_id = ? AND category_id = ?) +
            (SELECT COUNT(*) FROM recurring_rules WHERE user_id = ? AND category_id = ?) AS used`,
    args: [user.id, id, user.id, id, user.id, id],
  })
  if (Number(usedRes.rows[0]?.used ?? 0) > 0) {
    const upd = await db.execute({
      sql: 'UPDATE categories SET is_archived = 1 WHERE id = ? AND user_id = ?',
      args: [id, user.id],
    })
    if (upd.rowsAffected === 0) throw AppError.notFound('Kategori tidak ditemukan')
    return c.json({ archived: true, deleted: false })
  }
  const del = await db.execute({
    sql: 'DELETE FROM categories WHERE id = ? AND user_id = ?',
    args: [id, user.id],
  })
  if (del.rowsAffected === 0) throw AppError.notFound('Kategori tidak ditemukan')
  return c.json({ archived: false, deleted: true })
}
