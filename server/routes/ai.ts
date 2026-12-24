import type { Context } from 'hono'
import type { DbClient } from '../db.js'
import { isAdminGeminiShared } from '../db.js'
import { checkRateLimit, consumeSessionAiPrompt, decryptSecret, encryptSecret, requireAuth } from '../auth.js'
import { AppError } from '../error.js'
import {
  computeAccountBalances,
  convertToBaseForUser,
  currentMonthIso,
  formatMoneySimple,
  MAX_AMOUNT_MINOR,
  nowUnix,
  SUPPORTED_CURRENCIES,
  todayIso,
  validateIsoDate,
} from '../money.js'

export const VALID_ROUTES = [
  'overview',
  'transactions',
  'accounts',
  'categories',
  'reports',
  'budgets',
  'recurring',
  'debts',
  'cooling',
  'ai',
  'learn',
  'manual',
  'admin',
  'settings',
] as const

const VALID_BUCKETS = ['needs', 'education', 'hedon', 'savings']
export const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest']

export function extractGeminiText(val: any): string | null {
  const parts = val?.candidates?.[0]?.content?.parts
  if (!Array.isArray(parts)) return null
  let out = ''
  for (const p of parts) {
    if (p?.thought) continue
    if (typeof p?.text === 'string') out += p.text
  }
  let trimmed = out.trim()
  if (!trimmed) return null
  if (trimmed.startsWith('```')) {
    const nl = trimmed.indexOf('\n')
    if (nl >= 0) trimmed = trimmed.slice(nl + 1)
    const end = trimmed.lastIndexOf('```')
    if (end >= 0) trimmed = trimmed.slice(0, end)
    trimmed = trimmed.trim()
  }
  return trimmed || null
}

export function maskKey(key: string): string {
  const trimmed = key.trim()
  const chars = [...trimmed]
  if (chars.length >= 12) return `${chars.slice(0, 4).join('')}••••${chars.slice(-4).join('')}`
  if (chars.length >= 6) return `••••${chars.slice(-3).join('')}`
  return '••••'
}

function addDotsId(intStr: string): string {
  return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

function addCommasEn(intStr: string): string {
  return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/**
 * Normalizes raw unformatted money numbers in AI text so users always see
 * readable thousand separators (e.g. Rp1160000 -> Rp 1.160.000, USD 1250.50 -> USD 1,250.50).
 */
export function formatMoneyInAiText(text: string): string {
  if (!text) return text
  // Protect URLs and ISO dates from touching digits inside them
  const protectedTokens: string[] = []
  const masked = text.replace(/https?:\/\/\S+|\b\d{4}-\d{2}-\d{2}\b/g, (m) => {
    const idx = protectedTokens.push(m) - 1
    return `__KASKU_PROT_${idx}__`
  })

  let out = masked
    // Rp / IDR prefixed raw integers (e.g. Rp1160000, -Rp 1237037, IDR 2500000)
    .replace(/(-?)(Rp\.?|IDR)\s*(\d{4,})(?!\d|\.\d|,\d)/gi, (_m, sign, cur, digits) => {
      const sym = /^idr$/i.test(cur) ? 'IDR' : 'Rp'
      return `${sign}${sym} ${addDotsId(digits)}`
    })
    // $ / USD / SGD / EUR / MYR / GBP / AUD prefixed raw numbers
    .replace(/(-?)(\$|USD|SGD|EUR|MYR|GBP|AUD)\s*(\d{4,})(\.\d{1,2})?(?!\d|\.\d|,\d)/gi, (_m, sign, cur, whole, dec = '') => {
      const sym = cur === '$' ? '$' : `${cur.toUpperCase()} `
      return `${sign}${sym}${addCommasEn(whole)}${dec}`
    })
    // Standalone 5+ digit integers in prose (e.g. "uang tunai 1160000," -> "uang tunai 1.160.000,")
    .replace(/(^|[^\w.,])(-?)(\d{5,})(?![\w]|\.\d|,\d)/g, (m, pre, sign, digits) => {
      if (pre.endsWith('#') || pre.endsWith('/')) return m
      return `${pre}${sign}${addDotsId(digits)}`
    })

  return out.replace(/__KASKU_PROT_(\d+)__/g, (_m, idx) => protectedTokens[Number(idx)] ?? '')
}

export async function resolveGeminiKey(
  db: DbClient,
  env: Record<string, string | undefined>,
  userId: string,
): Promise<{ key: string; source: 'user' | 'env' | 'shared' } | null> {
  const uk = await db.execute({
    sql: 'SELECT gemini_api_key FROM user_ai_settings WHERE user_id = ?',
    args: [userId],
  })
  const rawUserKey = uk.rows[0]?.gemini_api_key ? String(uk.rows[0].gemini_api_key) : ''
  const userKey = decryptSecret(rawUserKey, env)
  if (userKey) return { key: userKey, source: 'user' }

  const envKey = env.GEMINI_API_KEY?.trim() || ''
  if (envKey) return { key: envKey, source: 'env' }

  if (await isAdminGeminiShared(db)) {
    const sk = await db.execute(
      `SELECT s.gemini_api_key
       FROM user_ai_settings s
       JOIN users u ON u.id = s.user_id
       WHERE u.is_admin = 1 AND TRIM(s.gemini_api_key) != ''
       LIMIT 1`,
    )
    const rawAdminKey = sk.rows[0]?.gemini_api_key ? String(sk.rows[0].gemini_api_key) : ''
    const adminKey = decryptSecret(rawAdminKey, env)
    if (adminKey) return { key: adminKey, source: 'shared' }
  }
  return null
}

export async function saveAiConfig(
  c: Context,
  db: DbClient,
  env: Record<string, string | undefined>,
) {
  const user = await requireAuth(c, db)
  await checkRateLimit(db, `ai_cfg:${user.id}`, 300, 10)
  const req = await c.req.json().catch(() => ({}))
  const key = String(req?.api_key ?? '').trim()
  const shouldValidate = req?.validate === undefined ? true : Boolean(req.validate)

  if (key.length < 20 || key.length > 200 || !/^[\x21-\x7e]+$/.test(key)) {
    throw AppError.badRequest('Format API key Gemini tidak valid (20-200 karakter ASCII tanpa spasi).')
  }

  if (shouldValidate) {
    let ok = false
    let lastStatus = 0
    let networkErr = false
    for (const model of GEMINI_MODELS) {
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': key,
            },
            body: JSON.stringify({
              contents: [{ parts: [{ text: 'ok' }] }],
              generationConfig: { maxOutputTokens: 16 },
            }),
            signal: AbortSignal.timeout(12_000),
          },
        )
        lastStatus = resp.status
        if (resp.ok) {
          ok = true
          break
        }
        if (lastStatus === 400 || lastStatus === 401 || lastStatus === 403) {
          throw AppError.badRequest('API key Gemini tidak valid atau ditolak oleh Google AI Studio.')
        }
      } catch (err) {
        if (err instanceof AppError) throw err
        networkErr = true
      }
    }
    if (!ok) {
      if (networkErr && lastStatus === 0) {
        throw AppError.badRequest(
          'Tidak dapat terhubung ke Google AI Studio. Cek koneksi internet atau simpan tanpa tes.',
        )
      }
      throw AppError.badRequest(`Validasi Gemini gagal (HTTP ${lastStatus}). Coba lagi beberapa saat.`)
    }
  }

  const storedKey = encryptSecret(key, env)
  await db.execute({
    sql: `INSERT INTO user_ai_settings (user_id, gemini_api_key, updated_at)
          VALUES (?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET gemini_api_key = excluded.gemini_api_key, updated_at = excluded.updated_at`,
    args: [user.id, storedKey, nowUnix()],
  })
  return c.json({
    ok: true,
    gemini_enabled: true,
    gemini_source: 'user',
    gemini_key_hint: maskKey(key),
  })
}

export async function deleteAiConfig(
  c: Context,
  db: DbClient,
  env: Record<string, string | undefined>,
) {
  const user = await requireAuth(c, db)
  await checkRateLimit(db, `ai_cfg:${user.id}`, 300, 10)
  await db.execute({ sql: 'DELETE FROM user_ai_settings WHERE user_id = ?', args: [user.id] })
  const envKey = env.GEMINI_API_KEY?.trim() || ''
  return c.json({
    ok: true,
    gemini_enabled: Boolean(envKey),
    gemini_source: envKey ? 'env' : 'none',
    gemini_key_hint: envKey ? maskKey(envKey) : null,
  })
}

function capFirst(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : ''
}

export function extractAmount(text: string): [number, string] | null {
  const low = text.toLowerCase().replace(/,-/g, ' ')
  const usdMatch = /\$\s*([\d.,]+)/.exec(low)
  if (usdMatch) {
    const v = Number(usdMatch[1].replace(/[,]/g, '.'))
    const minor = Math.round(v * 100)
    if (Number.isFinite(v) && minor >= 1 && minor <= MAX_AMOUNT_MINOR) return [minor, 'USD']
  }

  const rawTokens = low.split(/[\s?!;()\[\]/:]+/).filter(Boolean)
  for (let i = 0; i < rawTokens.length; i++) {
    const t = rawTokens[i].replace(/^[,.\-_]+|[,.\-_]+$/g, '')
    if (['usd', 'sgd', 'eur', 'myr', 'gbp', 'aud'].includes(t)) {
      const code = t.toUpperCase()
      for (const candidate of [rawTokens[i + 1], rawTokens[i - 1]]) {
        if (!candidate) continue
        const n = Number(candidate.replace(/^[,.\-_]+|[,.\-_]+$/g, '').replace(',', '.'))
        const minor = Math.round(n * 100)
        if (Number.isFinite(n) && minor >= 1 && minor <= MAX_AMOUNT_MINOR) return [minor, code]
      }
    }
  }

  const normalized = low.replace(/rp\.?/g, ' ').replace(/idr/g, ' ')
  const tokens = normalized.split(/[\s?!;()\[\]/:]+/).filter(Boolean)
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i].replace(/^[,.\-_]+|[,.\-_]+$/g, '')
    if (!t) continue
    const suffixes: [string, number][] = [
      ['juta', 1_000_000],
      ['jt', 1_000_000],
      ['ribu', 1_000],
      ['rb', 1_000],
      ['k', 1_000],
    ]
    for (const [suf, mult] of suffixes) {
      if (t.endsWith(suf)) {
        const numPart = t.slice(0, -suf.length).replace(/^[,.]+|[,.]+$/g, '').replace(',', '.')
        const v = Number(numPart)
        const minor = Math.round(v * mult)
        if (numPart && Number.isFinite(v) && minor >= 1 && minor <= MAX_AMOUNT_MINOR) return [minor, 'IDR']
      }
    }
    const next = tokens[i + 1]?.replace(/^[,.\-_]+|[,.\-_]+$/g, '') || ''
    const mult = next === 'ribu' || next === 'rb' || next === 'k' ? 1_000 : next === 'juta' || next === 'jt' ? 1_000_000 : 0
    if (mult) {
      const v = Number(t.replace(',', '.'))
      const minor = Math.round(v * mult)
      if (Number.isFinite(v) && minor >= 1 && minor <= MAX_AMOUNT_MINOR) return [minor, 'IDR']
    }
    const digits = t.replace(/[.,]/g, '')
    if (/^\d+$/.test(digits)) {
      const v = Number(digits)
      if (v >= 500 && v <= MAX_AMOUNT_MINOR) return [v, 'IDR']
    }
  }

  // Bali Pertamina per-liter fuel fallback (e.g., "isi pertalite 2.5 liter")
  const literMatch = /([\d]+(?:[.,][\d]+)?)\s*(?:liter|ltr|l)\b/.exec(low)
  if (literMatch) {
    const liters = Number(literMatch[1].replace(',', '.'))
    if (Number.isFinite(liters) && liters > 0 && liters <= 200) {
      const pricePerL = low.includes('pertamax turbo')
        ? 19_600
        : low.includes('pertamax')
        ? 15_950
        : low.includes('pertamina dex')
        ? 25_200
        : low.includes('dexlite')
        ? 23_700
        : low.includes('biosolar') || low.includes('solar')
        ? 6_800
        : 10_000
      return [Math.round(liters * pricePerL), 'IDR']
    }
  }
  return null
}

function extractDate(promptLow: string): string {
  const now = new Date()
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  if (promptLow.includes('kemarin') || promptLow.includes('yesterday')) {
    return fmt(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))
  }
  if (promptLow.includes('2 hari lalu') || promptLow.includes('dua hari lalu') || promptLow.includes('2 days ago')) {
    return fmt(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2))
  }
  const iso = /\b(\d{4}-\d{2}-\d{2})\b/.exec(promptLow)
  if (iso) {
    try {
      return validateIsoDate(iso[1])
    } catch {
      /* ignore */
    }
  }
  const tgl = /\b(?:tgl|tanggal)\s+(\d{1,2})\b/.exec(promptLow)
  if (tgl) {
    const day = Number(tgl[1])
    if (day >= 1 && day <= 31) {
      const d = new Date(now.getFullYear(), now.getMonth(), day)
      if (d.getMonth() === now.getMonth()) return fmt(d)
    }
  }
  return fmt(now)
}

export function extractCleanNote(prompt: string, matchedAcctName?: string | null): string {
  const filler = new Set([
    'catat', 'catatin', 'tambah', 'tambahin', 'nambahin', 'input', 'masukin', 'beli',
    'bayar', 'log', 'add', 'record', 'spent', 'spend', 'paid', 'pay', 'bought', 'buy',
  ])
  const stop = new Set([
    'rp', 'rp.', 'idr', 'usd', 'sgd', 'eur', 'myr', 'gbp', 'aud', 'sebesar', 'harga',
    'kemarin', 'yesterday', 'hari', 'ini', 'today', 'pakai', 'pake', 'via', 'dari',
    'rb', 'ribu', 'k', 'jt', 'juta',
  ])
  const acctTokens = (matchedAcctName || '')
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 3)
  const words = prompt.replace(/,-/g, ' ').split(/[\s()\[\];]+/).filter(Boolean)
  const kept: string[] = []
  for (let i = 0; i < words.length; i++) {
    const w = words[i]
    const trimmed = w.toLowerCase().replace(/^[,.\-_:!?]+|[,.\-_:!?]+$/g, '')
    if (!trimmed) continue
    if (i === 0 && filler.has(trimmed)) continue
    if (i === 1 && kept.length === 0 && filler.has(trimmed)) continue
    if (trimmed.startsWith('$') || (trimmed.startsWith('rp') && /\d/.test(trimmed.slice(2)))) continue
    if (stop.has(trimmed)) continue
    const stripped = trimmed.replace(/(juta|jt|ribu|rb|k)$/, '').replace(/[.,]/g, '')
    if (/^\d+$/.test(stripped)) {
      const hasSuf = /(juta|jt|ribu|rb|k)$/.test(trimmed)
      if (hasSuf || Number(stripped) >= 500) continue
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) continue
    if (acctTokens.includes(trimmed)) continue
    const orig = w.replace(/^[,.\-!?;]+|[,.\-!?;]+$/g, '')
    if (orig) kept.push(orig)
  }
  while (
    kept.length > 0 &&
    ['di', 'ke', 'untuk', 'for', 'with', 'on', 'at', 'seharga', 'tgl', 'tanggal'].includes(
      kept[kept.length - 1].toLowerCase(),
    )
  ) {
    kept.pop()
  }
  return capFirst(kept.join(' ').trim() || prompt.trim())
}

function detectNavigateTarget(low: string): string | null {
  const isNav =
    low.startsWith('buka ') ||
    low.startsWith('ke halaman') ||
    low.startsWith('lihat halaman') ||
    low.startsWith('arahkan ke') ||
    low.startsWith('tampilkan halaman') ||
    low.startsWith('open ') ||
    low.startsWith('go to ') ||
    low.startsWith('navigate to ') ||
    low.startsWith('show page ')
  if (!isNav) return null
  if (low.includes('edukasi') || low.includes('akademi') || low.includes('learn') || low.includes('academy')) return 'learn'
  if (low.includes('anggaran') || low.includes('4 pos') || low.includes('budget')) return 'budgets'
  if (low.includes('tunggu') || low.includes('48') || low.includes('cooling')) return 'cooling'
  if (low.includes('rutin') || low.includes('langganan') || low.includes('recurring')) return 'recurring'
  if (low.includes('dompet') || low.includes('kurs') || low.includes('wallet') || low.includes('account')) return 'accounts'
  if (low.includes('transaksi') || low.includes('riwayat') || low.includes('transaction')) return 'transactions'
  if (low.includes('kategori') || low.includes('categor')) return 'categories'
  if (low.includes('laporan') || low.includes('report')) return 'reports'
  if (low.includes('manual') || low.includes('panduan')) return 'manual'
  if (low.includes('pengaturan') || low.includes('setting') || low.includes('gemini')) return 'settings'
  if (low.includes('overview') || low.includes('beranda') || low.includes('dashboard') || low.includes('ringkasan')) return 'overview'
  return null
}

export function classifyIntent(prompt: string): string {
  const low = prompt.toLowerCase()
  const hasAmount = extractAmount(prompt) !== null
  if (!hasAmount && detectNavigateTarget(low)) return 'navigate'
  if (
    low.includes('aman gak') ||
    low.includes('aman nggak') ||
    low.includes('aman tidak') ||
    low.includes('aman buat beli') ||
    low.includes('aman untuk beli') ||
    low.includes('boleh beli') ||
    low.includes('worth it') ||
    low.includes('can i buy') ||
    low.includes('safe to buy') ||
    low.includes('should i buy') ||
    low.includes('mampu beli') ||
    (low.includes('aman') && low.includes('beli'))
  ) {
    return 'pre_spend_check'
  }
  if (
    low.includes('apa itu') ||
    low.includes('jelaskan') ||
    low.includes('edukasi') ||
    low.includes('mental accounting') ||
    low.includes('pain of paying') ||
    low.includes('future self') ||
    low.includes('implementation intention') ||
    low.includes('tips hemat') ||
    low.includes('tips keuangan') ||
    low.includes('bagaimana cara') ||
    low.includes('gimana cara') ||
    low.includes('what is ') ||
    low.includes('explain ') ||
    low.includes('how to save') ||
    low.includes('how to budget') ||
    low.includes('qris') ||
    low.includes('tap-to-pay')
  ) {
    return 'education'
  }
  if (
    low.includes('?') ||
    (!hasAmount && (
      low.includes('berapa') ||
      low.includes('boros') ||
      low.includes('sisa budget') ||
      low.includes('sisa uang') ||
      low.includes('sisa anggaran') ||
      low.includes('ringkasan') ||
      low.includes('langganan') ||
      low.includes('how much') ||
      low.includes('overspend') ||
      low.includes('remaining') ||
      low.includes('summary') ||
      low.includes('subscription') ||
      low.includes('balance')
    ))
  ) {
    return 'insight'
  }
  return 'draft_transaction'
}

export function detectTxType(prompt: string): 'income' | 'expense' | 'transfer' {
  const low = prompt.toLowerCase()
  if (low.includes('transfer') || low.includes('pindah') || low.includes('tf ') || low.startsWith('tf')) return 'transfer'
  if (
    low.includes('gaji') ||
    low.includes('pemasukan') ||
    low.includes('uang bulanan') ||
    low.includes('dapat uang') ||
    low.includes('bonus') ||
    low.includes('masuk ') ||
    low.includes('income') ||
    low.includes('salary') ||
    low.includes('freelance') ||
    low.includes('allowance')
  ) {
    return 'income'
  }
  return 'expense'
}

function routeLabel(route: string, en: boolean): string {
  const labels: Record<string, [string, string]> = {
    overview: ['Overview', 'Overview'],
    transactions: ['Transaksi', 'Transactions'],
    accounts: ['Dompet & Kurs', 'Wallets & FX'],
    categories: ['Kategori', 'Categories'],
    reports: ['Laporan', 'Reports'],
    budgets: ['Anggaran', 'Budgets'],
    recurring: ['Tagihan Rutin', 'Recurring'],
    debts: ['Utang & PayLater', 'Debts & PayLater'],
    cooling: ['Tunggu 48 Jam', '48h Pause'],
    ai: ['Asisten AI', 'AI Assistant'],
    learn: ['Lab Praktik', 'Practice Lab'],
    manual: ['Manual Book', 'Manual Book'],
    admin: ['Portal Admin', 'Admin Portal'],
    settings: ['Pengaturan', 'Settings'],
  }
  const pair = labels[route] || ['Overview', 'Overview']
  return en ? pair[1] : pair[0]
}

function bucketLabel(key: string, en: boolean): string {
  if (en) {
    if (key === 'needs') return 'Essentials & Routine'
    if (key === 'education') return 'Education & Growth'
    if (key === 'hedon') return 'Leisure & Fun'
    if (key === 'savings') return 'Savings'
    return 'General'
  }
  if (key === 'needs') return 'Kebutuhan & Rutin'
  if (key === 'education') return 'Pendidikan & Growth'
  if (key === 'hedon') return 'Hedon'
  if (key === 'savings') return 'Tabungan'
  return 'Umum'
}

function act(route: string, en: boolean, bucket?: string) {
  return bucket ? { label: routeLabel(route, en), route, bucket } : { label: routeLabel(route, en), route }
}

function sanitizeActions(raw: unknown, en: boolean) {
  if (!Array.isArray(raw)) return []
  const out: { label: string; route: string; bucket?: string }[] = []
  for (const item of raw.slice(0, 3)) {
    const route = String((item as any)?.route ?? '')
    if (!(VALID_ROUTES as readonly string[]).includes(route)) continue
    const rawLabel = String((item as any)?.label ?? '').trim()
    const label = rawLabel && [...rawLabel].length <= 40 ? rawLabel : routeLabel(route, en)
    const rawBucket = String((item as any)?.bucket ?? '')
    const bucket = VALID_BUCKETS.includes(rawBucket) ? rawBucket : undefined
    if (!out.some((a) => a.route === route && a.bucket === bucket)) {
      out.push(bucket ? { label, route, bucket } : { label, route })
    }
  }
  return out
}

function matchAccount<T extends { id: string; name: string; currency: string }>(low: string, accounts: T[]): T | null {
  for (const a of accounts) if (low.includes(a.name.toLowerCase())) return a
  if (low.includes('cash') || low.includes('tunai')) {
    const f = accounts.find((a) => a.name.toLowerCase().includes('tunai') || a.name.toLowerCase().includes('cash'))
    if (f) return f
  }
  if (low.includes('bank') || low.includes('rekening')) {
    const f = accounts.find((a) => a.name.toLowerCase().includes('bank'))
    if (f) return f
  }
  for (const a of accounts) {
    for (const tok of a.name.toLowerCase().split(/\s+/)) {
      if (tok.length >= 3 && low.includes(tok)) return a
    }
  }
  return null
}

function matchCategory(
  low: string,
  txType: string,
  cats: { id: string; name: string; kind: string; bucket: string | null }[],
) {
  const targetKind = txType === 'income' ? 'income' : 'expense'
  for (const c of cats) {
    if (c.kind === targetKind && low.includes(c.name.toLowerCase())) return c
  }
  const rules: [string[], string[]][] = [
    [['kopi', 'coffee', 'makan', 'nasi', 'bakso', 'ayam', 'mie', 'warteg', 'meal', 'food'], ['makan', 'food']],
    [['bensin', 'fuel', 'gas', 'pertalite', 'pertamax', 'spbu', 'parkir', 'gojek', 'grab', 'motor'], ['bensin', 'transport']],
    [['skincare', 'sunscreen', 'serum', 'sabun'], ['skincare', 'perawatan']],
    [['kuota', 'pulsa', 'wifi', 'internet', 'listrik', 'pln', 'kost'], ['kuota', 'utilitas']],
    [['buku', 'book', 'kuliah', 'kursus', 'course', 'sertifikasi'], ['buku', 'kuliah']],
    [['antigravity', 'chatgpt', 'claude', 'gemini', 'cursor', 'copilot', 'openai', 'github', 'vercel', 'vps', 'domain', 'hosting', 'kerja', 'work', 'saas', 'figma', 'notion', 'canva'], ['kerja', 'tools', 'hardware']],
    [['router', 'mikrotik', 'kabel', 'ssd', 'ram', 'keyboard', 'laptop', 'hardware'], ['tools', 'hardware']],
    [['jajan', 'nongkrong', 'snack', 'boba', 'cafe'], ['jajan', 'nongkrong']],
    [['game', 'clash', 'steam', 'hobi', 'netflix', 'spotify'], ['hobi', 'game']],
    [['nabung', 'tabungan', 'darurat', 'saving'], ['tabungan', 'saving']],
    [['gaji', 'salary', 'proyek', 'freelance', 'bonus'], ['gaji', 'proyek']],
    [['bulanan', 'kiriman', 'uang saku', 'allowance'], ['bulanan', 'allowance']],
  ]
  for (const [kws, terms] of rules) {
    if (kws.some((k) => low.includes(k))) {
      for (const t of terms) {
        const hit = cats.find((c) => c.kind === targetKind && c.name.toLowerCase().includes(t))
        if (hit) return hit
      }
    }
  }
  return null
}

async function loadUserSnapshot(db: DbClient, userId: string, baseCurrency: string) {
  const month = currentMonthIso()
  const start = `${month}-01`
  const end = `${month}-31`
  const [balMap, acctsRes, catsRes, blRes, bsRes, recRes, expRes, incRes, topRes, regRes, coolWaitRes, coolSkipRes, debtsRes, recentTxRes] =
    await Promise.all([
      computeAccountBalances(db, userId),
      db.execute({
        sql: 'SELECT id, name, currency, initial_balance_minor FROM accounts WHERE user_id = ? AND is_archived = 0 ORDER BY created_at ASC',
        args: [userId],
      }),
      db.execute({
        sql: 'SELECT id, name, kind, bucket FROM categories WHERE user_id = ? AND is_archived = 0',
        args: [userId],
      }),
      db.execute({
        sql: 'SELECT bucket, limit_minor FROM monthly_budgets WHERE user_id = ? AND month = ? AND category_id IS NULL',
        args: [userId, month],
      }),
      db.execute({
        sql: `SELECT c.bucket, COALESCE(SUM(t.base_amount_minor), 0) AS total
              FROM transactions t JOIN categories c ON c.id = t.category_id
              WHERE t.user_id = ? AND t.type = 'expense' AND t.occurred_at BETWEEN ? AND ? AND c.bucket IS NOT NULL
              GROUP BY c.bucket`,
        args: [userId, start, end],
      }),
      db.execute({
        sql: 'SELECT name, amount_minor, currency, frequency, is_essential, next_due_date FROM recurring_rules WHERE user_id = ? AND is_active = 1 ORDER BY next_due_date ASC LIMIT 12',
        args: [userId],
      }),
      db.execute({
        sql: "SELECT COALESCE(SUM(base_amount_minor), 0) AS t FROM transactions WHERE user_id = ? AND type = 'expense' AND occurred_at BETWEEN ? AND ?",
        args: [userId, start, end],
      }),
      db.execute({
        sql: "SELECT COALESCE(SUM(base_amount_minor), 0) AS t FROM transactions WHERE user_id = ? AND type = 'income' AND occurred_at BETWEEN ? AND ?",
        args: [userId, start, end],
      }),
      db.execute({
        sql: `SELECT c.name, COALESCE(SUM(t.base_amount_minor), 0) AS total
              FROM transactions t JOIN categories c ON c.id = t.category_id
              WHERE t.user_id = ? AND t.type = 'expense' AND t.occurred_at BETWEEN ? AND ?
              GROUP BY c.id ORDER BY total DESC LIMIT 4`,
        args: [userId, start, end],
      }),
      db.execute({
        sql: `SELECT COUNT(*) AS cnt, COALESCE(SUM(base_amount_minor), 0) AS total FROM transactions
              WHERE user_id = ? AND type = 'expense' AND worth_it = 'regret' AND occurred_at BETWEEN ? AND ?`,
        args: [userId, start, end],
      }),
      db.execute({
        sql: "SELECT COUNT(*) AS cnt FROM cooling_items WHERE user_id = ? AND status = 'waiting'",
        args: [userId],
      }),
      db.execute({
        sql: "SELECT amount_minor, currency FROM cooling_items WHERE user_id = ? AND status = 'skipped'",
        args: [userId],
      }),
      db.execute({
        sql: "SELECT name, remaining_minor, monthly_installment_minor, currency FROM debts WHERE user_id = ? AND status = 'active' LIMIT 10",
        args: [userId],
      }).catch(() => ({ rows: [] as any[] })),
      db.execute({
        sql: "SELECT occurred_at, type, amount_minor, currency, note FROM transactions WHERE user_id = ? ORDER BY occurred_at DESC, created_at DESC LIMIT 6",
        args: [userId],
      }).catch(() => ({ rows: [] as any[] })),
    ])

  const accounts = acctsRes.rows.map((r) => {
    const id = String(r.id)
    return {
      id,
      name: String(r.name),
      currency: String(r.currency),
      balance_minor: balMap.get(id) ?? Number(r.initial_balance_minor ?? 0),
    }
  })
  const cats = catsRes.rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    kind: String(r.kind),
    bucket: r.bucket !== null && r.bucket !== undefined ? String(r.bucket) : null,
  }))
  const bucketLimits = new Map<string, number>()
  for (const r of blRes.rows) bucketLimits.set(String(r.bucket), Number(r.limit_minor ?? 0))
  const bucketSpent = new Map<string, number>()
  for (const r of bsRes.rows) bucketSpent.set(String(r.bucket), Number(r.total ?? 0))

  let unpaidRec = 0
  let cuttableTotal = 0
  let cuttableCount = 0
  const recItems = []
  for (const r of recRes.rows) {
    const amt = Number(r.amount_minor ?? 0)
    const cur = String(r.currency)
    const nextDue = String(r.next_due_date)
    const ess = Number(r.is_essential ?? 1) !== 0
    const [, baseAmt] = await convertToBaseForUser(db, userId, amt, cur, baseCurrency)
    if (nextDue.startsWith(month)) unpaidRec += baseAmt
    if (!ess) {
      cuttableTotal += baseAmt
      cuttableCount++
    }
    recItems.push({
      name: String(r.name),
      amount_minor: amt,
      currency: cur,
      frequency: String(r.frequency),
      is_essential: ess,
      next_due_date: nextDue,
    })
  }
  let coolingSaved = 0
  for (const r of coolSkipRes.rows) {
    const [, b] = await convertToBaseForUser(db, userId, Number(r.amount_minor ?? 0), String(r.currency), baseCurrency)
    coolingSaved += b
  }

  let debtsTotal = 0
  let debtsMonthly = 0
  for (const r of debtsRes.rows) {
    const cur = String(r.currency || baseCurrency)
    const [, remBase] = await convertToBaseForUser(db, userId, Number(r.remaining_minor ?? 0), cur, baseCurrency)
    const [, moBase] = await convertToBaseForUser(db, userId, Number(r.monthly_installment_minor ?? 0), cur, baseCurrency)
    debtsTotal += remBase
    debtsMonthly += moBase
  }
  const recentTxs = recentTxRes.rows.map((r) => {
    const cur = String(r.currency || baseCurrency)
    const amt = Number(r.amount_minor ?? 0)
    return {
      date: String(r.occurred_at),
      type: String(r.type),
      amount_formatted: formatMoneySimple(amt, cur),
      note: String(r.note || ''),
    }
  })

  return {
    month,
    today: todayIso(),
    accounts,
    cats,
    bucketLimits,
    bucketSpent,
    unpaidRec,
    cuttableTotal,
    cuttableCount,
    recItems,
    monthExpense: Number(expRes.rows[0]?.t ?? 0),
    monthIncome: Number(incRes.rows[0]?.t ?? 0),
    topCats: topRes.rows.map((r) => ({ name: String(r.name), total_minor: Number(r.total ?? 0) })),
    regretCount: Number(regRes.rows[0]?.cnt ?? 0),
    regretTotal: Number(regRes.rows[0]?.total ?? 0),
    coolingWaiting: Number(coolWaitRes.rows[0]?.cnt ?? 0),
    coolingSaved,
    debtsTotal,
    debtsMonthly,
    recentTxs,
  }
}

export function isOutOfScopePrompt(prompt: string): {
  outOfScope: boolean
  topic: 'coding' | 'homework' | 'general' | null
} {
  const low = prompt.toLowerCase().trim()
  if (!low) return { outOfScope: false, topic: null }

  const hasAmount = extractAmount(prompt) !== null
  const financeKeywords = [
    'uang', 'duit', 'saldo', 'dompet', 'wallet', 'bank', 'tunai', 'cash',
    'budget', 'anggaran', 'pos', 'amplop', 'transaksi', 'catat',
    'pengeluaran', 'pemasukan', 'gaji', 'bonus', 'nabung', 'tabungan',
    'darurat', 'utang', 'hutang', 'piutang', 'cicilan', 'paylater',
    'tagihan', 'rutin', 'langganan', 'bunga', 'pajak', 'kurs', 'idr',
    'usd', 'rupiah', 'hemat', 'boros', 'qris', 'struk', 'nota', 'beli',
    'bayar', 'harga', 'biaya', 'worth', 'nyesel', 'tunggu 48', 'cooling',
    'kasku', 'laporan', 'inflasi', 'mental accounting', 'pain of paying',
    'sunk cost', 'saving', 'expense', 'income', 'debt', 'receipt',
    'finance', 'finansial', 'keuangan', 'investasi', 'reksadana', 'saham',
    'crypto', 'deposito', 'kredit', 'transfer', 'mutasi', 'split bill',
  ]
  const hasFinanceIntent = hasAmount || financeKeywords.some((k) => low.includes(k))

  const explicitCodeGen =
    /\b(buatin|buatkan|tulis(kan)?|bikinin|bikin|write|generate|contoh|kasih)\s+(kode|code|program|script|skrip|query|sql|html|css|fungsi|function|algoritma)\b/i.test(low) ||
    /\b(bubble\s*sort|quick\s*sort|merge\s*sort|binary\s*search|linked\s*list|algoritma|algorithm|source\s*code|coding|koding|debug|compile|regex)\b/i.test(low)

  if (explicitCodeGen) {
    return { outOfScope: true, topic: 'coding' }
  }

  const codingLangMention =
    /\b(python|javascript|typescript|java|c\+\+|c#|golang|rust|php|html|css|sql|react|nextjs|node\.?js)\b/i.test(low)
  if (codingLangMention && !hasFinanceIntent) {
    return { outOfScope: true, topic: 'coding' }
  }

  const homeworkOrGeneral =
    /\b(kerjain|kerjakan|bantu\s+tugas|tugas\s+kuliah|tugas\s+sekolah|pr\s+matematika|soal\s+fisika|soal\s+kimia|soal\s+biologi|soal\s+sejarah|makalah|esai|essay|puisi|cerpen|pantun|lirik\s+lagu|sinopsis|resep\s+masakan|cara\s+masak|terjemahkan|translate\s+kalimat|ramalan\s+zodiak)\b/i.test(low)
  if (homeworkOrGeneral && !hasFinanceIntent) {
    return { outOfScope: true, topic: 'homework' }
  }

  return { outOfScope: false, topic: null }
}

export function buildOutOfScopeReply(
  topic: 'coding' | 'homework' | 'general' | null,
  en: boolean,
): string {
  if (en) {
    if (topic === 'coding') {
      return 'Sorry, KasKu AI is strictly for personal finance and cannot help with coding, Python, or programming tasks. Try logging an expense, checking your 4-bucket budget, or asking if a purchase is safe.'
    }
    if (topic === 'homework') {
      return 'Sorry, KasKu AI only handles personal finance and cannot help with homework, essays, or general tasks. Try asking about your spending, recurring bills, or savings plan.'
    }
    return 'Sorry, KasKu AI is focused strictly on personal finance inside KasKu. Try logging a transaction, scanning a receipt, or checking your monthly budget.'
  }
  if (topic === 'coding') {
    return 'Maaf ya, AI KasKu khusus buat urusan keuangan pribadi di app ini, jadi tidak bisa membantu bikin kode, Python, atau tugas pemrograman. Coba pakai untuk catat transaksi, cek 4 pos anggaran, atau tanya apakah suatu pembelian aman.'
  }
  if (topic === 'homework') {
    return 'Maaf ya, AI KasKu hanya melayani urusan keuangan pribadi, jadi belum bisa membantu mengerjakan tugas, makalah, atau pertanyaan umum di luar finansial. Coba tanya soal pengeluaran bulan ini, tagihan rutin, atau simulasi belanja.'
  }
  return 'Maaf ya, AI KasKu khusus buat keuangan pribadi. Coba ketik transaksi singkat seperti "kopi 28rb", scan struk, atau cek pos anggaranmu.'
}

export interface RemainderTransferResult {
  matched: true
  source: { id: string; name: string; currency: string; balance_minor: number }
  dest: { id: string; name: string; currency: string; balance_minor: number } | null
  statedRemaining: number
  transferMinor: number
  insufficient: boolean
  answer: string
  note: string
}

/**
 * Handles Indonesian/English remainder-transfer phrasing such as:
 * "sisa uangku sekarang 2000, sisanya tadi aku transfer ke bank"
 * Computes transferMinor = source.balance_minor - statedRemaining instead of using statedRemaining.
 */
export function tryParseRemainderTransfer(
  prompt: string,
  accounts: Array<{ id: string; name: string; currency: string; balance_minor: number }>,
  en: boolean,
): RemainderTransferResult | null {
  const low = prompt.toLowerCase()
  const hasRemainder = /\b(sisa(?:nya)?|tersisa|tinggal|left|remaining|the rest)\b/.test(low)
  const hasTransfer = /\b(transfer|pindah|pindahin|tf|kirim|setor|move|send)\b/.test(low)
  if (!hasRemainder || !hasTransfer || accounts.length === 0) return null

  // Extract stated remaining balance (handles "habis" / "0" / "2000" / "2rb" / "5.000")
  let statedRemaining: number | null = null
  if (/\b(habis|kosong|ludes|nol|zero)\b/.test(low)) {
    statedRemaining = 0
  } else {
    const afterCue = /(?:sisa(?:nya)?|tersisa|tinggal|remaining|left|sekarang(?:\s+ini)?(?:\s+ada)?)\s*(?:di\s+[a-z0-9\s]{1,24}?\s*)?(?:ada|is|cuma|hanya|sebesar)?\s*([^\s,.;!?]+(?:\s*(?:rb|ribu|k|jt|juta))?)/i.exec(prompt)
    if (afterCue?.[1]) {
      const snippet = afterCue[1].trim()
      if (/^0+$/.test(snippet.replace(/[.,]/g, ''))) {
        statedRemaining = 0
      } else {
        const parsed = extractAmount(snippet)
        if (parsed) statedRemaining = parsed[0]
      }
    }
    if (statedRemaining === null) {
      const fallbackAmt = extractAmount(prompt)
      if (fallbackAmt) statedRemaining = fallbackAmt[0]
    }
  }
  if (statedRemaining === null) return null

  // Identify destination account from "ke <acct>" / "to <acct>"
  const destMatch = /\b(?:ke|to)\s+([a-z0-9\s]+?)(?:[,.;!?]|$)/i.exec(prompt)
  const destRaw = destMatch?.[1]?.trim().toLowerCase() || ''
  const dest = destRaw ? matchAccount(destRaw, accounts) : null

  // Identify source account (prefer phrase before transfer/sisa cue, exclude dest)
  const otherAccounts = dest ? accounts.filter((a) => a.id !== dest.id) : accounts
  const transferIdx = low.search(/\b(sisanya|transfer|pindah|pindahin|tf|kirim|setor|the rest|move|send)\b/)
  const leftPart = transferIdx > 0 ? low.slice(0, transferIdx) : low
  let source = matchAccount(leftPart, otherAccounts)
  if (!source) {
    source = otherAccounts.find((a) => a.name.toLowerCase().includes('tunai') || a.name.toLowerCase().includes('cash')) ?? null
  }
  if (!source) {
    source = otherAccounts[0] ?? accounts[0]
  }
  if (!source) return null

  const transferMinor = source.balance_minor - statedRemaining
  const cur = source.currency
  const srcBalFmt = formatMoneySimple(source.balance_minor, cur)
  const remFmt = formatMoneySimple(statedRemaining, cur)
  const destLabel = dest ? dest.name : en ? 'destination wallet' : 'dompet tujuan'

  if (transferMinor <= 0) {
    return {
      matched: true,
      source,
      dest,
      statedRemaining,
      transferMinor: 0,
      insufficient: true,
      note: en ? `Transfer remainder from ${source.name} to ${destLabel}` : `Transfer sisa dari ${source.name} ke ${destLabel}`,
      answer: en
        ? `Your ${source.name} balance is currently ${srcBalFmt}, which is not higher than your stated remaining ${remFmt}. Double-check the wallet or balance first before logging a transfer.`
        : `Saldo ${source.name} tercatat ${srcBalFmt}, tidak lebih besar dari sisa yang kamu sebut (${remFmt}). Cek ulang dompet atau saldo terbarunya dulu sebelum mencatat transfer.`,
    }
  }

  const xferFmt = formatMoneySimple(transferMinor, cur)
  return {
    matched: true,
    source,
    dest,
    statedRemaining,
    transferMinor,
    insufficient: false,
    note: en
      ? `Transfer remainder to ${destLabel} (left ${remFmt})`
      : `Transfer sisa ke ${destLabel} (sisa ${remFmt})`,
    answer: en
      ? `Since ${source.name} had ${srcBalFmt} and ${remFmt} is left, the transferred amount is ${srcBalFmt} - ${remFmt} = ${xferFmt}. Review the draft before saving.`
      : `Karena saldo ${source.name} tercatat ${srcBalFmt} dan sekarang tersisa ${remFmt}, nominal yang ditransfer adalah ${srcBalFmt} - ${remFmt} = ${xferFmt}. Cek draft dulu sebelum disimpan.`,
  }
}

export async function aiCommand(
  c: Context,
  db: DbClient,
  env: Record<string, string | undefined>,
) {
  const user = await requireAuth(c, db)
  await checkRateLimit(db, `ai:${user.id}`, 300, 40)
  const req = await c.req.json().catch(() => ({}))
  const en = String(req?.lang ?? '').trim().toLowerCase() === 'en'
  const prompt = String(req?.prompt ?? '').trim()
  if (!prompt) {
    throw AppError.badRequest(en ? 'Please enter a command or question first' : 'Tulis perintah atau pertanyaan terlebih dahulu')
  }
  if ([...prompt].length > 500) {
    throw AppError.badRequest(en ? 'Command must be 500 characters or fewer' : 'Perintah maksimal 500 karakter')
  }
  const aiQuota = await consumeSessionAiPrompt(c, db, user)
  const quotaMeta = {
    ai_prompts_used: aiQuota.used,
    ai_prompts_limit: aiQuota.limit,
    ...(aiQuota.is_demo ? { demo_ai_used: aiQuota.used, demo_ai_limit: aiQuota.limit } : {}),
  }

  const scope = isOutOfScopePrompt(prompt)
  if (scope.outOfScope) {
    return c.json({
      intent: 'out_of_scope',
      engine: 'local',
      answer: buildOutOfScopeReply(scope.topic, en),
      actions: [],
      ...quotaMeta,
    })
  }

  const promptLow = prompt.toLowerCase()
  const localIntent = classifyIntent(prompt)
  const snap = await loadUserSnapshot(db, user.id, user.base_currency)
  const remainderRes = tryParseRemainderTransfer(prompt, snap.accounts, en)

  const gemini = await resolveGeminiKey(db, env, user.id)
  if (gemini) {
    const langDir = en
      ? 'Respond strictly in crisp, natural English for Gen Z. Zero em-dashes, zero AI filler.'
      : 'Jawab dalam Bahasa Indonesia santai-cerdas untuk Gen Z. Dilarang pakai em-dash, hindari bahasa template, langsung ke angka asli user.'
    const cur = user.base_currency
    const walletsCtx = snap.accounts.map((a) => ({
      ...a,
      balance_formatted: formatMoneySimple(a.balance_minor, a.currency),
    }))
    const bucketsCtx = VALID_BUCKETS.map((b) => {
      const lim = snap.bucketLimits.get(b) ?? 0
      const sp = snap.bucketSpent.get(b) ?? 0
      return {
        bucket: b,
        limit_minor: lim,
        spent_minor: sp,
        remaining_minor: lim - sp,
        limit_formatted: formatMoneySimple(lim, cur),
        spent_formatted: formatMoneySimple(sp, cur),
        remaining_formatted: formatMoneySimple(lim - sp, cur),
      }
    })
    const sysPrompt = `You are KasKu's smart personal finance advisor. ${langDir}
STRICT SCOPE GUARDRAIL: You are ONLY allowed to help with personal finance inside KasKu (recording transactions, 4-bucket budgets, wallets, recurring bills, debts/PayLater, receipt scanning, cashflow insights, and behavioral finance education). If the user asks for anything outside personal finance (coding, Python, algorithms, homework, essays, math problems, recipes, trivia, or general chat), REFUSE politely in 1-2 short sentences explaining KasKu AI is only for personal finance, and return intent="out_of_scope", actions=[], auto_navigate=null, verdict=null, suggest_cooling=false, draft=null.
CRITICAL FORMATTING: ALWAYS format every money number with thousand separators (IDR: "Rp 1.160.000" using dots; USD/SGD/EUR: "$1,250.00" or "USD 1,250.00"). NEVER output raw unformatted digits like "1160000" or "Rp1160000".
REMAINDER TRANSFER RULE: If the user says they don't know the exact transfer amount and only states their REMAINING balance (e.g. "sisa uangku sekarang 2000, sisanya transfer ke bank" / "remaining cash 2000, transferred the rest to bank"), NEVER use the stated remaining balance as amount_minor! Instead compute transfer_amount = source_wallet.balance_minor - stated_remaining and create intent="draft_transaction", type="transfer" with that difference. Show the subtraction clearly in your answer.
Today: ${snap.today} (month: ${snap.month}). Base currency: ${cur}. 48h threshold: ${formatMoneySimple(user.cooling_threshold_minor, cur)}.
Wallets: ${JSON.stringify(walletsCtx)}
Categories: ${JSON.stringify(snap.cats)}
4-Bucket Budgets: ${JSON.stringify(bucketsCtx)}
Debts: total_remaining=${formatMoneySimple(snap.debtsTotal, cur)}, monthly_installments=${formatMoneySimple(snap.debtsMonthly, cur)}
Month Summary: income=${formatMoneySimple(snap.monthIncome, cur)}, expense=${formatMoneySimple(snap.monthExpense, cur)}, unpaid_recurring=${formatMoneySimple(snap.unpaidRec, cur)}, cuttable=${formatMoneySimple(snap.cuttableTotal, cur)}, regret=${formatMoneySimple(snap.regretTotal, cur)}, cooling_saved=${formatMoneySimple(snap.coolingSaved, cur)}, top=${JSON.stringify(snap.topCats.map((t) => ({ name: t.name, total_formatted: formatMoneySimple(t.total_minor, cur) })))}
Recent Transactions: ${JSON.stringify(snap.recentTxs)}
Return STRICT JSON only (no markdown):
{
  "intent": "draft_transaction" | "pre_spend_check" | "insight" | "education" | "navigate" | "out_of_scope",
  "answer": "2-4 sharp sentences tailored to user's actual numbers",
  "verdict": "safe" | "caution" | "stop" | null,
  "suggest_cooling": boolean,
  "extracted_amount_minor": integer,
  "extracted_currency": "IDR" | "USD" | "SGD" | "EUR" | "MYR" | "JPY" | "GBP" | "AUD",
  "extracted_name": "string",
  "target_bucket": "needs" | "education" | "hedon" | "savings" | null,
  "auto_navigate": "overview"|"transactions"|"accounts"|"categories"|"reports"|"budgets"|"recurring"|"debts"|"cooling"|"learn"|"manual"|"settings"|null,
  "actions": [{"label": "short label", "route": "valid route", "bucket": "optional"}],
  "draft": null | {
    "type": "income"|"expense"|"transfer",
    "amount_minor": integer,
    "currency": "IDR"|"USD"|"SGD"|"EUR"|"MYR"|"JPY"|"GBP"|"AUD",
    "account_id": "exact id or null",
    "to_account_id": "exact id or null",
    "wallet_explicit": boolean,
    "category_id": "exact id or null",
    "occurred_at": "YYYY-MM-DD",
    "note": "clean description without amount"
  }
}
If pre_spend_check has NO price mentioned, set verdict='caution', NEVER 'safe'.
User input: ${prompt}`

    for (const model of GEMINI_MODELS) {
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': gemini.key },
            body: JSON.stringify({
              contents: [{ parts: [{ text: sysPrompt }] }],
              generationConfig: {
                temperature: 0.65,
                maxOutputTokens: 1200,
                response_mime_type: 'application/json',
              },
            }),
            signal: AbortSignal.timeout(16_000),
          },
        )
        if (!resp.ok) continue
        const txt = extractGeminiText(await resp.json())
        if (!txt) continue
        const g = JSON.parse(txt)
        const answerText = formatMoneyInAiText(String(g?.answer ?? '').trim())
        if (!answerText) continue
        const gIntent = ['draft_transaction', 'pre_spend_check', 'insight', 'education', 'navigate', 'out_of_scope'].includes(g?.intent)
          ? String(g.intent)
          : localIntent
        if (gIntent === 'out_of_scope') {
          return c.json({
            intent: 'out_of_scope',
            engine: 'gemini',
            model,
            answer: answerText,
            verdict: null,
            suggest_cooling: false,
            auto_navigate: null,
            actions: [],
            ...quotaMeta,
          })
        }
        const actions = sanitizeActions(g?.actions, en)
        const autoNav = (VALID_ROUTES as readonly string[]).includes(g?.auto_navigate) ? String(g.auto_navigate) : null

        if (gIntent === 'draft_transaction' && g?.draft && typeof g.draft === 'object') {
          const gd = g.draft
          const localAmt = extractAmount(prompt)
          const rawAmt = Number(gd.amount_minor ?? 0)
          const amtMinor = rawAmt > 0 && rawAmt <= MAX_AMOUNT_MINOR ? Math.trunc(rawAmt) : localAmt?.[0] ?? 0
          // Guardrail: override Gemini if it mistakenly put the stated remaining balance as the transfer amount
          if (remainderRes && !remainderRes.insufficient && amtMinor === remainderRes.statedRemaining) {
            return c.json({
              intent: 'draft_transaction',
              engine: 'local',
              answer: remainderRes.answer,
              actions: [act('transactions', en)],
              ...quotaMeta,
              draft: {
                type: 'transfer',
                amount_minor: remainderRes.transferMinor,
                currency: remainderRes.source.currency,
                account_id: remainderRes.source.id,
                account_name: remainderRes.source.name,
                to_account_id: remainderRes.dest?.id ?? null,
                to_account_name: remainderRes.dest?.name ?? null,
                category_id: null,
                category_name: null,
                occurred_at: extractDate(promptLow),
                note: remainderRes.note,
                source: 'ai_text',
                wallet_explicit: true,
              },
            })
          }
          if (remainderRes && remainderRes.insufficient) {
            return c.json({
              intent: 'insight',
              engine: 'local',
              answer: remainderRes.answer,
              actions: [act('accounts', en)],
              ...quotaMeta,
            })
          }
          if (amtMinor > 0) {
            const txType = ['income', 'expense', 'transfer'].includes(gd.type) ? gd.type : detectTxType(prompt)
            const cur = (SUPPORTED_CURRENCIES as readonly string[]).includes(gd.currency)
              ? gd.currency
              : localAmt?.[1] ?? user.base_currency
            const acctValid = snap.accounts.find((a) => a.id === gd.account_id) ?? null
            const walletExplicit = Boolean(gd.wallet_explicit && acctValid)
            const finalAcct = acctValid ?? matchAccount(promptLow, snap.accounts) ?? snap.accounts[0] ?? null
            const toAcct = txType === 'transfer' ? snap.accounts.find((a) => a.id === gd.to_account_id) ?? null : null
            const targetKind = txType === 'income' ? 'income' : 'expense'
            const catValid =
              txType === 'transfer'
                ? null
                : snap.cats.find((cat) => cat.id === gd.category_id && cat.kind === targetKind) ??
                  matchCategory(promptLow, txType, snap.cats)
            let occurredAt = snap.today
            if (typeof gd.occurred_at === 'string') {
              try {
                occurredAt = validateIsoDate(gd.occurred_at)
              } catch {
                occurredAt = extractDate(promptLow)
              }
            }
            const note = String(gd.note ?? '').trim() || extractCleanNote(prompt, finalAcct?.name)
            return c.json({
              intent: 'draft_transaction',
              engine: 'gemini',
              model,
              answer: answerText,
              actions: actions.length > 0 ? actions : [act('transactions', en)],
              ...quotaMeta,
              draft: {
                type: txType,
                amount_minor: amtMinor,
                currency: cur,
                account_id: finalAcct?.id ?? null,
                account_name: finalAcct?.name ?? null,
                to_account_id: toAcct?.id ?? null,
                to_account_name: toAcct?.name ?? null,
                category_id: catValid?.id ?? null,
                category_name: catValid?.name ?? null,
                occurred_at: occurredAt,
                note,
                source: 'ai_text',
                wallet_explicit: walletExplicit,
              },
            })
          }
        } else {
          const targetBucket = VALID_BUCKETS.includes(g?.target_bucket) ? String(g.target_bucket) : null
          const verdict = ['safe', 'caution', 'stop'].includes(g?.verdict) ? String(g.verdict) : null
          const extAmt =
            Number.isFinite(Number(g?.extracted_amount_minor)) && Number(g.extracted_amount_minor) >= 0
              ? Math.trunc(Number(g.extracted_amount_minor))
              : extractAmount(prompt)?.[0] ?? 0
          const extCur = (SUPPORTED_CURRENCIES as readonly string[]).includes(g?.extracted_currency)
            ? String(g.extracted_currency)
            : user.base_currency
          const extName = String(g?.extracted_name ?? '').trim() || extractCleanNote(prompt)
          const remBucket = targetBucket
            ? (snap.bucketLimits.get(targetBucket) ?? 0) - (snap.bucketSpent.get(targetBucket) ?? 0)
            : undefined
          return c.json({
            intent: gIntent,
            engine: 'gemini',
            model,
            answer: answerText,
            verdict,
            suggest_cooling: Boolean(g?.suggest_cooling),
            extracted_amount_minor: extAmt,
            extracted_currency: extCur,
            extracted_name: extName,
            target_bucket: targetBucket,
            remaining_bucket_minor: remBucket,
            auto_navigate: autoNav,
            actions:
              actions.length > 0
                ? actions
                : gIntent === 'pre_spend_check'
                ? [act('budgets', en), act('cooling', en)]
                : gIntent === 'education'
                ? [act('learn', en)]
                : [act('overview', en)],
            ...quotaMeta,
          })
        }
      } catch {
        continue
      }
    }
  }

  // Local fallback engine
  if (remainderRes) {
    if (remainderRes.insufficient) {
      return c.json({
        intent: 'insight',
        engine: 'local',
        answer: remainderRes.answer,
        actions: [act('accounts', en)],
        ...quotaMeta,
      })
    }
    return c.json({
      intent: 'draft_transaction',
      engine: 'local',
      answer: remainderRes.answer,
      draft: {
        type: 'transfer',
        amount_minor: remainderRes.transferMinor,
        currency: remainderRes.source.currency,
        account_id: remainderRes.source.id,
        account_name: remainderRes.source.name,
        to_account_id: remainderRes.dest?.id ?? null,
        to_account_name: remainderRes.dest?.name ?? null,
        category_id: null,
        category_name: null,
        occurred_at: extractDate(promptLow),
        note: remainderRes.note,
        source: 'ai_text',
        wallet_explicit: true,
      },
      actions: [act('transactions', en)],
      ...quotaMeta,
    })
  }

  if (localIntent === 'navigate') {
    const target = detectNavigateTarget(promptLow) ?? 'overview'
    const lbl = routeLabel(target, en)
    return c.json({
      intent: 'navigate',
      engine: 'local',
      answer: en ? `Opening the ${lbl} page for you now.` : `Membuka halaman resmi ${lbl} sekarang.`,
      auto_navigate: target,
      actions: [act(target, en)],
      ...quotaMeta,
    })
  }

  if (localIntent === 'education') {
    const cur = user.base_currency
    if (promptLow.includes('mental') || promptLow.includes('4 pos') || promptLow.includes('amplop')) {
      return c.json({
        intent: 'education',
        engine: 'local',
        answer: en
          ? 'Mental Accounting (Thaler, 1999): splitting money into 4 buckets right when it lands stops bills money from drifting into impulse buys. Check Budgets to set monthly caps.'
          : 'Mental Accounting (Thaler, 1999): uang di satu rekening terasa besar, jadi gampang habis tanpa sadar. Pisah langsung ke 4 pos saat uang masuk biar jatah wajib tetap aman.',
        actions: [act('learn', en), act('budgets', en)],
        ...quotaMeta,
      })
    }
    if (promptLow.includes('pain') || promptLow.includes('bocor') || promptLow.includes('qris') || promptLow.includes('cashless')) {
      return c.json({
        intent: 'education',
        engine: 'local',
        answer: en
          ? `Pain of Paying: tapping your phone feels way lighter than handing over cash, so small buys pile up quietly. You spent ${formatMoneySimple(snap.monthExpense, cur)} this month.`
          : `Pain of Paying: scan QRIS terasa jauh lebih enteng dibanding keluarin uang kertas. Total keluar bulan ini ${formatMoneySimple(snap.monthExpense, cur)}. Cek Transaksi buat lihat pola kecilnya.`,
        actions: [act('learn', en), act('transactions', en)],
        ...quotaMeta,
      })
    }
    return c.json({
      intent: 'education',
      engine: 'local',
      answer: en
        ? `Learn packs practical behavioral finance guides tied to your numbers. So far you saved ${formatMoneySimple(snap.coolingSaved, cur)} by pausing impulse buys for 48 hours.`
        : `Halaman Lab Praktik & Edukasi merangkum panduan perilaku yang langsung nyambung ke datamu. Sejauh ini kamu sudah menghemat ${formatMoneySimple(snap.coolingSaved, cur)} dari Tunggu 48 Jam.`,
      actions: [act('learn', en), act('cooling', en)],
      ...quotaMeta,
    })
  }

  if (localIntent === 'pre_spend_check') {
    const ext = extractAmount(prompt)
    const amountMinor = ext?.[0] ?? 0
    const currency = ext?.[1] ?? user.base_currency
    const amountBase =
      amountMinor > 0 ? (await convertToBaseForUser(db, user.id, amountMinor, currency, user.base_currency))[1] : 0
    const matchedCat = matchCategory(promptLow, 'expense', snap.cats)
    const targetBucket = matchedCat?.bucket ?? 'hedon'
    const limit = snap.bucketLimits.get(targetBucket) ?? 0
    const spent = snap.bucketSpent.get(targetBucket) ?? 0
    const remBucket = limit - spent
    const bLbl = bucketLabel(targetBucket, en)
    const cur = user.base_currency
    const cleanItem = extractCleanNote(prompt)

    let verdict: 'safe' | 'caution' | 'stop' = 'caution'
    let suggestCooling = true
    let answer = ''

    if (amountMinor === 0) {
      verdict = 'caution'
      suggestCooling = true
      answer = en
        ? `I need an estimated price to judge "${cleanItem}". Your remaining ${bLbl} headroom is ${formatMoneySimple(remBucket, cur)} (unpaid recurring: ${formatMoneySimple(snap.unpaidRec, cur)}). Try adding a price like "safe to buy router 350k?"`
        : `Harga barang belum disebut, jadi belum bisa dibilang aman. Sisa ruang pos ${bLbl} saat ini ${formatMoneySimple(remBucket, cur)} (tagihan rutin belum bayar ${formatMoneySimple(snap.unpaidRec, cur)}). Coba sertakan harga, misal "aman gak beli router 350rb?"`
    } else if (limit === 0) {
      verdict = 'caution'
      suggestCooling = amountBase >= user.cooling_threshold_minor
      answer = en
        ? `Your ${bLbl} bucket has no monthly limit yet, so ${formatMoneySimple(amountBase, cur)} cannot be stress-tested against a cap. Consider setting a cap first.`
        : `Pos ${bLbl} belum punya batas bulanan, jadi pembelian ${formatMoneySimple(amountBase, cur)} belum punya pagar pengaman. Pasang batas anggaran dulu supaya sisa kas terukur.`
    } else if (amountBase > remBucket) {
      verdict = 'stop'
      suggestCooling = true
      answer = en
        ? `Hold off on "${cleanItem}". At ${formatMoneySimple(amountBase, cur)}, it exceeds your remaining ${bLbl} budget (${formatMoneySimple(remBucket, cur)}).`
        : `Sebaiknya tahan dulu untuk "${cleanItem}". Harga ${formatMoneySimple(amountBase, cur)} melewati sisa pos ${bLbl} (${formatMoneySimple(remBucket, cur)}). Parkir 48 jam dulu.`
    } else if (amountBase >= user.cooling_threshold_minor) {
      verdict = 'caution'
      suggestCooling = true
      answer = en
        ? `Budget-wise, ${bLbl} covers ${formatMoneySimple(amountBase, cur)} (leaving ${formatMoneySimple(remBucket - amountBase, cur)}), but it crosses your 48h threshold. Sleep on it first.`
        : `Dari sisi angka, pos ${bLbl} masih cukup untuk ${formatMoneySimple(amountBase, cur)} (tersisa ${formatMoneySimple(remBucket - amountBase, cur)}). Namun nominal ini melewati ambang tunggu ${formatMoneySimple(user.cooling_threshold_minor, cur)}, sebaiknya parkir 48 jam dulu.`
    } else {
      verdict = 'safe'
      suggestCooling = false
      answer = en
        ? `Looks comfortable. After ${formatMoneySimple(amountBase, cur)}, your ${bLbl} envelope still holds ${formatMoneySimple(remBucket - amountBase, cur)}.`
        : `Cukup aman. Setelah ${formatMoneySimple(amountBase, cur)}, sisa pos ${bLbl} masih sekitar ${formatMoneySimple(remBucket - amountBase, cur)}.`
    }

    return c.json({
      intent: 'pre_spend_check',
      engine: 'local',
      verdict,
      answer,
      suggest_cooling: suggestCooling,
      extracted_amount_minor: amountMinor,
      extracted_currency: currency,
      extracted_name: cleanItem,
      target_bucket: targetBucket,
      category_id: matchedCat?.id ?? null,
      remaining_bucket_minor: remBucket,
      actions: [act('budgets', en, targetBucket), act('cooling', en), act('learn', en)],
      ...quotaMeta,
    })
  }

  if (localIntent === 'insight') {
    const cur = user.base_currency
    const topTxt = snap.topCats[0]
      ? `${snap.topCats[0].name} (${formatMoneySimple(snap.topCats[0].total_minor, cur)})`
      : en
      ? 'none yet'
      : 'belum ada'
    const net = snap.monthIncome - snap.monthExpense
    const answer = en
      ? `${snap.month} snapshot: income ${formatMoneySimple(snap.monthIncome, cur)}, expenses ${formatMoneySimple(snap.monthExpense, cur)}, net ${formatMoneySimple(net, cur)}. Top category: ${topTxt}. Cuttable recurring: ${formatMoneySimple(snap.cuttableTotal, cur)}.`
      : `Ringkasan ${snap.month}: pemasukan ${formatMoneySimple(snap.monthIncome, cur)}, pengeluaran ${formatMoneySimple(snap.monthExpense, cur)}, selisih ${formatMoneySimple(net, cur)}. Pos terbesar: ${topTxt}. Rutin bisa dipangkas: ${formatMoneySimple(snap.cuttableTotal, cur)}.`
    return c.json({
      intent: 'insight',
      engine: 'local',
      answer,
      actions: [act('overview', en), act('transactions', en), act('budgets', en)],
      metrics: {
        month: snap.month,
        income_minor: snap.monthIncome,
        expense_minor: snap.monthExpense,
        net_minor: net,
        cuttable_recurring_minor: snap.cuttableTotal,
        unpaid_recurring_minor: snap.unpaidRec,
      },
      ...quotaMeta,
    })
  }

  // Default: draft_transaction
  const txType = detectTxType(prompt)
  const ext = extractAmount(prompt)
  if (!ext) {
    throw AppError.badRequest(
      en
        ? 'Amount not detected. Try: "coffee 28k", "kopi Rp30.000", or "safe to buy router 350k?"'
        : 'Nominal tidak terdeteksi. Contoh: "kopi Rp30.000", "kopi 28rb", atau "aman gak beli router 350rb?"',
    )
  }
  const [amountMinor, currency] = ext
  let acct = null
  let toAcct = null
  let walletExplicit = false
  if (txType === 'transfer') {
    const sep = promptLow.includes(' ke ') ? ' ke ' : promptLow.includes(' to ') ? ' to ' : null
    if (sep) {
      const [left, right] = promptLow.split(sep)
      acct = matchAccount(left, snap.accounts)
      toAcct = matchAccount(right, snap.accounts)
      walletExplicit = Boolean(acct)
    } else {
      acct = matchAccount(promptLow, snap.accounts)
      walletExplicit = Boolean(acct)
    }
  } else {
    const matched = matchAccount(promptLow, snap.accounts)
    walletExplicit = Boolean(matched)
    acct = matched ?? snap.accounts[0] ?? null
  }
  const cat = txType === 'transfer' ? null : matchCategory(promptLow, txType, snap.cats)
  const note = extractCleanNote(prompt, walletExplicit ? acct?.name : null)

  return c.json({
    intent: 'draft_transaction',
    engine: 'local',
    answer: en
      ? walletExplicit
        ? 'Draft ready. Double-check before saving.'
        : 'Draft ready. Pick the wallet first before saving.'
      : walletExplicit
      ? 'Draft siap dicek sebelum disimpan.'
      : 'Draft siap. Pilih dompetnya dulu sebelum disimpan.',
    draft: {
      type: txType,
      amount_minor: amountMinor,
      currency,
      account_id: acct?.id ?? null,
      account_name: acct?.name ?? null,
      to_account_id: toAcct?.id ?? null,
      to_account_name: toAcct?.name ?? null,
      category_id: cat?.id ?? null,
      category_name: cat?.name ?? null,
      occurred_at: extractDate(promptLow),
      note,
      source: 'ai_text',
      wallet_explicit: walletExplicit,
    },
    actions: [act('transactions', en)],
    ...quotaMeta,
  })
}

export async function aiChat(
  c: Context,
  db: DbClient,
  env: Record<string, string | undefined>,
) {
  const user = await requireAuth(c, db)
  await checkRateLimit(db, `ai_chat:${user.id}`, 300, 30)
  const req = await c.req.json().catch(() => ({}))
  const en = String(req?.lang ?? '').trim().toLowerCase() === 'en'
  const rawMsgs = Array.isArray(req?.messages) ? req.messages : []
  if (rawMsgs.length === 0 || rawMsgs.length > 16) {
    throw AppError.badRequest(en ? 'Send between 1 and 16 messages' : 'Jumlah pesan harus antara 1 sampai 16')
  }
  const cleanMsgs: { role: 'user' | 'model'; content: string }[] = []
  for (const m of rawMsgs) {
    const r = String(m?.role ?? '').trim().toLowerCase()
    const role = r === 'assistant' || r === 'model' ? 'model' : r === 'user' ? 'user' : null
    if (!role) continue
    const text = String(m?.content ?? '').trim()
    if (!text || [...text].length > 1500) {
      throw AppError.badRequest(en ? 'Each message must be 1 to 1500 characters' : 'Tiap pesan harus 1 sampai 1500 karakter')
    }
    cleanMsgs.push({ role, content: text })
  }
  const lastUser = [...cleanMsgs].reverse().find((m) => m.role === 'user')?.content
  if (!lastUser) {
    throw AppError.badRequest(en ? 'Please write a message first' : 'Tulis pesan dulu sebelum mengirim')
  }
  const aiQuota = await consumeSessionAiPrompt(c, db, user)
  const quotaMeta = {
    ai_prompts_used: aiQuota.used,
    ai_prompts_limit: aiQuota.limit,
    ...(aiQuota.is_demo ? { demo_ai_used: aiQuota.used, demo_ai_limit: aiQuota.limit } : {}),
  }

  const chatScope = isOutOfScopePrompt(lastUser)
  if (chatScope.outOfScope) {
    return c.json({
      engine: 'local',
      reply: buildOutOfScopeReply(chatScope.topic, en),
      highlights: [],
      actions: [],
      suggested_followups: en
        ? ['Audit my spending this month', 'Check if a 250k purchase is safe']
        : ['Cek pos paling boros bulan ini', 'Aman gak beli barang 250rb?'],
      draft: null,
      ...quotaMeta,
    })
  }

  const snap = await loadUserSnapshot(db, user.id, user.base_currency)
  const chatRemainder = tryParseRemainderTransfer(lastUser, snap.accounts, en)
  const gemini = await resolveGeminiKey(db, env, user.id)
  if (gemini) {
    const langDir = en
      ? 'Respond in crisp, friendly English for Gen Z. Zero em-dashes, zero academic citations.'
      : 'Jawab dalam Bahasa Indonesia santai-cerdas untuk Gen Z. Dilarang pakai em-dash, langsung ke inti berdasarkan angka asli user.'
    const cur = user.base_currency
    const walletsCtx = snap.accounts.map((a) => ({
      ...a,
      balance_formatted: formatMoneySimple(a.balance_minor, a.currency),
    }))
    const bucketsCtx = VALID_BUCKETS.map((b) => {
      const lim = snap.bucketLimits.get(b) ?? 0
      const sp = snap.bucketSpent.get(b) ?? 0
      return {
        bucket: b,
        limit_minor: lim,
        spent_minor: sp,
        remaining_minor: lim - sp,
        limit_formatted: formatMoneySimple(lim, cur),
        spent_formatted: formatMoneySimple(sp, cur),
        remaining_formatted: formatMoneySimple(lim - sp, cur),
      }
    })
    const sysText = `You are KasKu's full AI financial assistant. ${langDir}
STRICT SCOPE GUARDRAIL: You ONLY answer questions about personal finance, budgeting, transactions, debts/PayLater, savings, bills, and financial habits inside KasKu. If the user asks for coding, Python, algorithms, homework, essays, math problems, recipes, trivia, or any non-finance task, REFUSE politely in 1-2 short sentences stating KasKu AI is strictly for personal finance, and return out_of_scope=true, highlights=[], actions=[], draft=null.
CRITICAL FORMATTING: ALWAYS format every money number with thousand separators (IDR: "Rp 1.160.000" using dots; USD/SGD/EUR: "$1,250.00" or "USD 1,250.00"). NEVER output raw unformatted digits like "1160000" or "Rp1160000".
REMAINDER TRANSFER RULE: If the user states their remaining balance after a transfer (e.g. "sisa uangku sekarang 2000, sisanya transfer ke bank"), NEVER treat 2000 as the transfer amount! Compute source_wallet.balance_minor - stated_remaining and explain the subtraction clearly.
Today: ${snap.today} (month ${snap.month}). Base currency: ${cur}.
Wallets: ${JSON.stringify(walletsCtx)}
Categories: ${JSON.stringify(snap.cats)}
4-Bucket Budgets: ${JSON.stringify(bucketsCtx)}
Debts: total_remaining=${formatMoneySimple(snap.debtsTotal, cur)}, monthly_installments=${formatMoneySimple(snap.debtsMonthly, cur)}
Totals: income=${formatMoneySimple(snap.monthIncome, cur)}, expense=${formatMoneySimple(snap.monthExpense, cur)}, top=${JSON.stringify(snap.topCats.map((t) => ({ name: t.name, total_formatted: formatMoneySimple(t.total_minor, cur) })))}, recurring=${JSON.stringify(snap.recItems)}, cooling_saved=${formatMoneySimple(snap.coolingSaved, cur)}.
Recent Transactions: ${JSON.stringify(snap.recentTxs)}
Return STRICT JSON only:
{"out_of_scope":false,"reply":"string","highlights":[{"label":"string","value":"string","tone":"neutral"|"pos"|"warn"|"neg"}],"actions":[{"label":"string","route":"valid","bucket":"optional"}],"suggested_followups":["q1","q2"],"draft":null}`
    for (const model of GEMINI_MODELS) {
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': gemini.key },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: sysText }] },
              contents: cleanMsgs.map((m) => ({ role: m.role, parts: [{ text: m.content }] })),
              generationConfig: {
                temperature: 0.65,
                maxOutputTokens: 1600,
                response_mime_type: 'application/json',
              },
            }),
            signal: AbortSignal.timeout(20_000),
          },
        )
        if (!resp.ok) continue
        const txt = extractGeminiText(await resp.json())
        if (!txt) continue
        const parsed = JSON.parse(txt)
        const reply = formatMoneyInAiText(String(parsed?.reply ?? '').trim())
        if (!reply) continue
        const isRefusal = Boolean(parsed?.out_of_scope)
        const actions = isRefusal ? [] : sanitizeActions(parsed?.actions, en)
        const highlights = isRefusal
          ? []
          : Array.isArray(parsed?.highlights)
          ? parsed.highlights
              .slice(0, 3)
              .filter((h: any) => h?.label && h?.value)
              .map((h: any) => ({
                label: String(h.label).trim(),
                value: formatMoneyInAiText(String(h.value).trim()),
                tone: ['pos', 'warn', 'neg'].includes(h.tone) ? h.tone : 'neutral',
              }))
          : []
        const followups = Array.isArray(parsed?.suggested_followups)
          ? parsed.suggested_followups.slice(0, 3).map((f: any) => String(f).trim()).filter(Boolean)
          : []
        return c.json({
          engine: 'gemini',
          model,
          reply,
          highlights,
          actions: isRefusal ? [] : actions.length > 0 ? actions : [act('budgets', en), act('transactions', en)],
          suggested_followups: followups,
          draft: null,
          ...quotaMeta,
        })
      } catch {
        continue
      }
    }
  }

  // Contextual local fallback
  if (chatRemainder) {
    const cur = chatRemainder.source.currency
    return c.json({
      engine: 'local',
      reply: chatRemainder.answer,
      highlights: chatRemainder.insufficient
        ? [{ label: chatRemainder.source.name, value: formatMoneySimple(chatRemainder.source.balance_minor, cur), tone: 'warn' }]
        : [
            { label: en ? 'Before' : 'Saldo Awal', value: formatMoneySimple(chatRemainder.source.balance_minor, cur), tone: 'neutral' },
            { label: en ? 'Left' : 'Sisa Sekarang', value: formatMoneySimple(chatRemainder.statedRemaining, cur), tone: 'neutral' },
            { label: en ? 'Transferred' : 'Ditransfer', value: formatMoneySimple(chatRemainder.transferMinor, cur), tone: 'pos' },
          ],
      actions: [act('transactions', en), act('accounts', en)],
      suggested_followups: en
        ? ['Audit my spending this month', 'Check my remaining budget']
        : ['Cek pos paling boros bulan ini', 'Cek sisa anggaranku'],
      draft: chatRemainder.insufficient
        ? null
        : {
            type: 'transfer',
            amount_minor: chatRemainder.transferMinor,
            currency: cur,
            account_id: chatRemainder.source.id,
            account_name: chatRemainder.source.name,
            to_account_id: chatRemainder.dest?.id ?? null,
            to_account_name: chatRemainder.dest?.name ?? null,
            category_id: null,
            category_name: null,
            occurred_at: todayIso(),
            note: chatRemainder.note,
            source: 'ai_text',
            wallet_explicit: true,
          },
      ...quotaMeta,
    })
  }

  const low = lastUser.toLowerCase()
  const cur = user.base_currency
  if (low.includes('bagi') || low.includes('split') || low.includes('bonus') || low.includes('gaji')) {
    const amt = extractAmount(lastUser)?.[0] ?? (user.monthly_income_minor > 0 ? user.monthly_income_minor : 1_000_000)
    const sav = Math.round(amt * 0.5)
    const edu = Math.round(amt * 0.3)
    const hed = amt - sav - edu
    const emerg = Math.round(sav * (user.emergency_ratio_pct / 100))
    const locked = sav - emerg
    return c.json({
      engine: 'local',
      reply: en
        ? `For ${formatMoneySimple(amt, cur)} using 50/30/20:\n• Savings ${formatMoneySimple(sav, cur)}: ${formatMoneySimple(emerg, cur)} emergency + ${formatMoneySimple(locked, cur)} locked goal\n• Growth: ${formatMoneySimple(edu, cur)}\n• Fun: ${formatMoneySimple(hed, cur)}`
        : `Untuk ${formatMoneySimple(amt, cur)} pakai pembagian 50/30/20:\n• Tabungan ${formatMoneySimple(sav, cur)}: ${formatMoneySimple(emerg, cur)} ke Darurat Cair + ${formatMoneySimple(locked, cur)} ke Target Kunci\n• Belajar & Alat: ${formatMoneySimple(edu, cur)}\n• Hedon aman: ${formatMoneySimple(hed, cur)}`,
      highlights: [
        { label: en ? 'Emergency' : 'Darurat Cair', value: formatMoneySimple(emerg, cur), tone: 'pos' },
        { label: en ? 'Growth' : 'Belajar', value: formatMoneySimple(edu, cur), tone: 'neutral' },
        { label: en ? 'Fun' : 'Hedon', value: formatMoneySimple(hed, cur), tone: 'warn' },
      ],
      actions: [act('learn', en), act('budgets', en)],
      suggested_followups: en
        ? ['Audit my recurring bills', 'Check this month spending']
        : ['Evaluasi tagihan rutinku', 'Cek pos paling boros bulan ini'],
      draft: null,
      ...quotaMeta,
    })
  }

  const net = snap.monthIncome - snap.monthExpense
  const totalBal = snap.accounts.reduce((acc, a) => acc + a.balance_minor, 0)
  const topLine = snap.topCats[0]
    ? `${snap.topCats[0].name} (${formatMoneySimple(snap.topCats[0].total_minor, cur)})`
    : en
    ? 'none yet'
    : 'belum ada'
  return c.json({
    engine: 'local',
    reply: en
      ? `Quick snapshot for ${snap.month}: income ${formatMoneySimple(snap.monthIncome, cur)}, expenses ${formatMoneySimple(snap.monthExpense, cur)}, net ${formatMoneySimple(net, cur)}. Total balance ${formatMoneySimple(totalBal, cur)}. Biggest category: ${topLine}.`
      : `Ringkasan ${snap.month}: masuk ${formatMoneySimple(snap.monthIncome, cur)}, keluar ${formatMoneySimple(snap.monthExpense, cur)}, selisih ${formatMoneySimple(net, cur)}. Total saldo ${formatMoneySimple(totalBal, cur)}. Kategori terbesar: ${topLine}.`,
    highlights: [
      { label: en ? 'Income' : 'Masuk', value: formatMoneySimple(snap.monthIncome, cur), tone: 'pos' },
      { label: en ? 'Expenses' : 'Keluar', value: formatMoneySimple(snap.monthExpense, cur), tone: snap.monthExpense > snap.monthIncome && snap.monthIncome > 0 ? 'neg' : 'neutral' },
      { label: en ? '48h Saved' : 'Hemat 48j', value: formatMoneySimple(snap.coolingSaved, cur), tone: 'pos' },
    ],
    actions: [act('budgets', en), act('transactions', en), act('settings', en)],
    suggested_followups: en
      ? ['Split a 1M bonus for me', 'Review my cuttable subscriptions']
      : ['Bagi bonus 1jt buat aku', 'Cek langganan yang bisa di-cut'],
    draft: null,
    ...quotaMeta,
  })
}

export function sniffImageType(bytes: Uint8Array): [string, string] | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return ['image/jpeg', 'jpg']
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return ['image/png', 'png']
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return ['image/webp', 'webp']
  }
  return null
}

/**
 * In-memory Vision AI receipt scan (zero disk writes for serverless Vercel deployments).
 */
export async function scanReceipt(
  c: Context,
  db: DbClient,
  env: Record<string, string | undefined>,
) {
  const user = await requireAuth(c, db)
  await checkRateLimit(db, `receipt:${user.id}`, 300, 15)
  const aiQuota = await consumeSessionAiPrompt(c, db, user)
  const quotaMeta = {
    ai_prompts_used: aiQuota.used,
    ai_prompts_limit: aiQuota.limit,
    ...(aiQuota.is_demo ? { demo_ai_used: aiQuota.used, demo_ai_limit: aiQuota.limit } : {}),
  }

  const form = await c.req.formData().catch(() => null)
  if (!form) throw AppError.badRequest('Format unggahan file tidak valid')
  const file = (form.get('file') || form.get('receipt')) as File | null
  if (!file || typeof file.arrayBuffer !== 'function') {
    throw AppError.badRequest('Tidak ada file gambar struk')
  }
  if (file.size === 0) throw AppError.badRequest('File gambar kosong')
  if (file.size > 4.5 * 1024 * 1024) {
    throw AppError.badRequest('Ukuran file maksimal 4,5 MB')
  }

  const bytes = new Uint8Array(await file.arrayBuffer())
  const sniffed = sniffImageType(bytes)
  if (!sniffed) {
    throw AppError.badRequest('Isi file bukan gambar JPG, PNG, atau WebP yang valid')
  }
  const [mime] = sniffed

  const gemini = await resolveGeminiKey(db, env, user.id)
  if (!gemini) {
    return c.json({
      needs_api_key: true,
      receipt_path: null,
      message:
        'Hubungkan Gemini API key gratis di Pengaturan > Data & AI untuk scan struk otomatis (foto tidak disimpan di server).',
      ...quotaMeta,
    })
  }

  const b64 = Buffer.from(bytes).toString('base64')
  const payload = {
    contents: [
      {
        parts: [
          {
            text: 'Baca struk ini dan kembalikan JSON saja tanpa markdown: {"merchant": string, "date": "YYYY-MM-DD", "total": integer, "currency": "IDR"|"USD", "note": string}. Ambil total akhir yang dibayar.',
          },
          { inline_data: { mime_type: mime, data: b64 } },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: 600,
      response_mime_type: 'application/json',
    },
  }

  for (const model of GEMINI_MODELS) {
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': gemini.key },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(20_000),
        },
      )
      if (!resp.ok) continue
      const txt = extractGeminiText(await resp.json())
      if (!txt) continue
      const parsed = JSON.parse(txt)
      return c.json({
        needs_api_key: false,
        model,
        receipt_path: null,
        draft: {
          type: 'expense',
          merchant: String(parsed?.merchant || 'Struk belanja'),
          occurred_at: String(parsed?.date || todayIso()),
          amount_minor: Math.trunc(Number(parsed?.total || 0)),
          currency: String(parsed?.currency || 'IDR'),
          note: String(parsed?.note || 'Scan struk'),
          source: 'receipt_scan',
          receipt_path: null,
        },
        ...quotaMeta,
      })
    } catch {
      continue
    }
  }

  return c.json({
    needs_api_key: false,
    receipt_path: null,
    message: 'Vision AI belum berhasil membaca nominal struk. Silakan isi manual (foto tidak disimpan di server).',
    ...quotaMeta,
  })
}
