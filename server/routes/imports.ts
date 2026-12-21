import crypto from 'node:crypto'
import type { Context } from 'hono'
import type { DbClient } from '../db.js'
import { checkRateLimit, requireAuth } from '../auth.js'
import { AppError } from '../error.js'
import {
  convertToBaseForUser,
  currencyDecimals,
  MAX_AMOUNT_MINOR,
  nowUnix,
  todayIso,
} from '../money.js'

export function computeImportHash(accountId: string, date: string, amountMinor: number, desc: string): string {
  const payload = `${accountId.trim()}|${date.trim()}|${amountMinor}|${desc.trim().toLowerCase()}`
  return crypto.createHash('sha256').update(payload).digest('hex')
}

export function parseAmountStr(raw: string, currency: string): number | null {
  const cleaned = raw
    .trim()
    .replace(/Rp/gi, '')
    .replace(/IDR/g, '')
    .replace(/\$/g, '')
    .replace(/ /g, '')
  if (!cleaned) return null
  const negative = cleaned.startsWith('-')
  const digitsOnly = cleaned.replace(/^[-+]+/, '')

  let normalized = digitsOnly
  const dotCount = (digitsOnly.match(/\./g) || []).length
  const commaCount = (digitsOnly.match(/,/g) || []).length

  if (dotCount > 0 && commaCount > 0) {
    normalized =
      digitsOnly.lastIndexOf(',') > digitsOnly.lastIndexOf('.')
        ? digitsOnly.replace(/\./g, '').replace(',', '.')
        : digitsOnly.replace(/,/g, '')
  } else if (dotCount > 1) {
    normalized = digitsOnly.replace(/\./g, '')
  } else if (commaCount > 1) {
    normalized = digitsOnly.replace(/,/g, '')
  } else if (commaCount === 1) {
    const after = digitsOnly.length - digitsOnly.lastIndexOf(',') - 1
    normalized = after === 3 ? digitsOnly.replace(',', '') : digitsOnly.replace(',', '.')
  } else if (dotCount === 1) {
    const after = digitsOnly.length - digitsOnly.lastIndexOf('.') - 1
    normalized = after === 3 ? digitsOnly.replace('.', '') : digitsOnly
  }

  const val = Number(normalized)
  if (!Number.isFinite(val)) return null
  const scale = 10 ** currencyDecimals(currency)
  const rounded = Math.round(val * scale)
  return negative ? -rounded : rounded
}

function normalizeDate(raw: string): string {
  const s = raw.trim()
  const iso = /^(\d{4})[-/](\d{2})[-/](\d{2})/.exec(s)
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`
  const dmy = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(s)
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`
  return todayIso()
}

function parseCsvLine(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        cur += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      out.push(cur)
      cur = ''
    } else {
      cur += ch
    }
  }
  out.push(cur)
  return out
}

function guessCategory(
  desc: string,
  kind: string,
  cats: { id: string; name: string; kind: string }[],
): { id: string; name: string } | null {
  const low = desc.toLowerCase()
  const keywordMap: [string[], string[]][] = [
    [['makan', 'kopi', 'cafe', 'resto', 'warteg', 'nasi', 'indomaret', 'alfamart', 'gofood', 'grabfood'], ['makan', 'jajan']],
    [['bensin', 'pertamina', 'shell', 'spbu', 'gojek', 'grab', 'parkir', 'tol', 'servis', 'oli'], ['bensin', 'transport']],
    [['kuota', 'pulsa', 'telkomsel', 'indihome', 'listrik', 'pln', 'wifi', 'internet', 'air'], ['kuota', 'utilitas']],
    [['skincare', 'sunscreen', 'sabun', 'serum', 'apotheke', 'apotek'], ['skincare', 'perawatan']],
    [['buku', 'kursus', 'udemy', 'coursera', 'kuliah', 'ukt', 'modul'], ['buku', 'kuliah']],
    [['mikrotik', 'router', 'kabel', 'ssd', 'ram', 'keyboard', 'hardware', 'tokopedia'], ['tools', 'hardware']],
    [['game', 'steam', 'spotify', 'netflix', 'clash', 'topup', 'bioskop'], ['hobi', 'game', 'jajan']],
    [['gaji', 'salary', 'proyek', 'freelance', 'transfer masuk'], ['gaji', 'bulanan']],
  ]
  for (const [kws, catTerms] of keywordMap) {
    if (kws.some((k) => low.includes(k))) {
      for (const c of cats) {
        if (c.kind === kind && catTerms.some((t) => c.name.toLowerCase().includes(t))) {
          return { id: c.id, name: c.name }
        }
      }
    }
  }
  return null
}

export async function csvImport(c: Context, db: DbClient) {
  const user = await requireAuth(c, db)
  await checkRateLimit(db, `import:${user.id}`, 300, 15)
  const req = await c.req.json().catch(() => ({}))
  const csvText = String(req?.csv_text ?? '')
  if (csvText.length > 2 * 1024 * 1024) {
    throw AppError.badRequest('Ukuran teks CSV maksimal 2 MB')
  }
  const mode = String(req?.mode || 'preview').toLowerCase()
  const accountId = String(req?.account_id ?? '')
  const dateCol = Math.max(0, Math.trunc(Number(req?.date_col ?? 0)))
  const descCol = Math.max(0, Math.trunc(Number(req?.desc_col ?? 1)))
  const amountCol = Math.max(0, Math.trunc(Number(req?.amount_col ?? 2)))
  const typeCol =
    req?.type_col !== undefined && req?.type_col !== null && req?.type_col !== ''
      ? Math.max(0, Math.trunc(Number(req.type_col)))
      : null

  const acctRes = await db.execute({
    sql: 'SELECT currency FROM accounts WHERE id = ? AND user_id = ? AND is_archived = 0',
    args: [accountId, user.id],
  })
  const currency = acctRes.rows[0]?.currency ? String(acctRes.rows[0].currency) : null
  if (!currency) throw AppError.badRequest('Dompet tidak ditemukan atau sudah diarsipkan')

  const catRes = await db.execute({
    sql: 'SELECT id, name, kind FROM categories WHERE user_id = ? AND is_archived = 0',
    args: [user.id],
  })
  const cats = catRes.rows.map((r) => ({ id: String(r.id), name: String(r.name), kind: String(r.kind) }))

  const existingHashesRes = await db.execute({
    sql: 'SELECT import_hash FROM transactions WHERE user_id = ? AND import_hash IS NOT NULL',
    args: [user.id],
  })
  const existingHashes = new Set(existingHashesRes.rows.map((r) => String(r.import_hash)))

  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0)
  const dataLines = lines.slice(1)
  const parsedRows = []
  let duplicateCount = 0

  for (const line of dataLines) {
    const cols = parseCsvLine(line)
    const dateRaw = cols[dateCol] ?? ''
    const descRaw = [...String(cols[descCol] ?? '').trim()].slice(0, 500).join('')
    const amtRaw = cols[amountCol] ?? ''
    const amtSigned = parseAmountStr(amtRaw, currency)
    if (amtSigned === null || amtSigned === 0 || Math.abs(amtSigned) > MAX_AMOUNT_MINOR) continue
    if (parsedRows.length >= 2000) throw AppError.badRequest('Maksimal 2.000 baris per impor CSV')

    const typeRaw = typeCol !== null ? String(cols[typeCol] ?? '').trim().toLowerCase() : ''
    let txType: 'income' | 'expense' = 'expense'
    if (typeRaw.includes('cr') || typeRaw.includes('in') || typeRaw.includes('masuk') || typeRaw.includes('kredit')) {
      txType = 'income'
    } else if (typeRaw.includes('db') || typeRaw.includes('out') || typeRaw.includes('keluar') || typeRaw.includes('debit')) {
      txType = 'expense'
    } else if (amtSigned > 0 && typeCol === null) {
      const lowDesc = descRaw.toLowerCase()
      if (lowDesc.includes('gaji') || lowDesc.includes('masuk')) txType = 'income'
    }

    const amountMinor = Math.abs(amtSigned)
    const date = normalizeDate(dateRaw)
    const hash = computeImportHash(accountId, date, amountMinor, descRaw)
    const isDuplicate = existingHashes.has(hash)
    if (isDuplicate) duplicateCount++
    const cat = guessCategory(descRaw, txType, cats)
    parsedRows.push({
      date,
      description: descRaw,
      amount_minor: amountMinor,
      type: txType,
      import_hash: hash,
      is_duplicate: isDuplicate,
      suggested_category_id: cat?.id ?? null,
      suggested_category_name: cat?.name ?? null,
    })
  }

  if (mode !== 'commit') {
    return c.json({
      mode: 'preview',
      total: parsedRows.length,
      duplicate_count: duplicateCount,
      new_count: Math.max(0, parsedRows.length - duplicateCount),
      rows: parsedRows,
    })
  }

  const now = nowUnix()
  let imported = 0
  let skipped = 0
  const tx = await db.transaction('write')
  try {
    for (const row of parsedRows) {
      if (row.is_duplicate) {
        skipped++
        continue
      }
      const [fxRate, baseAmt] = await convertToBaseForUser(tx, user.id, row.amount_minor, currency, user.base_currency)
      const ins = await tx.execute({
        sql: `INSERT OR IGNORE INTO transactions (
                id, user_id, type, account_id, category_id, amount_minor, currency,
                fx_rate_to_base, base_amount_minor, occurred_at, note, source, import_hash, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'csv_import', ?, ?)`,
        args: [
          crypto.randomUUID(),
          user.id,
          row.type,
          accountId,
          row.suggested_category_id,
          row.amount_minor,
          currency,
          fxRate,
          baseAmt,
          row.date,
          row.description,
          row.import_hash,
          now,
        ],
      })
      if (ins.rowsAffected > 0) imported++
      else skipped++
    }
    await tx.commit()
  } catch (err) {
    await tx.rollback().catch(() => {})
    throw err
  } finally {
    tx.close()
  }

  return c.json({ mode: 'commit', imported, skipped_duplicates: skipped })
}
