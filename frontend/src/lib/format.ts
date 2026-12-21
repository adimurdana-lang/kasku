import type { BucketKey } from '../types'

export const ZERO_DECIMAL_CURRENCIES = new Set(['IDR', 'JPY', 'KRW'])

export function currencyDecimals(code: string): number {
  return ZERO_DECIMAL_CURRENCIES.has(code.toUpperCase()) ? 0 : 2
}

export function formatMoney(amountMinor: number, currency = 'IDR', lang: 'id' | 'en' = 'id'): string {
  const code = currency.toUpperCase()
  const decimals = currencyDecimals(code)
  const major = amountMinor / Math.pow(10, decimals)
  const locale = lang === 'en' ? 'en-US' : 'id-ID'
  if (code === 'IDR') {
    const sign = major < 0 ? '-' : ''
    return `${sign}Rp ${Math.abs(Math.round(major)).toLocaleString(locale)}`
  }
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(major)
  } catch {
    return `${code} ${major.toLocaleString(locale)}`
  }
}

export function formatCompact(amountMinor: number, currency = 'IDR', lang: 'id' | 'en' = 'id'): string {
  const code = currency.toUpperCase()
  const decimals = currencyDecimals(code)
  const major = amountMinor / Math.pow(10, decimals)
  const abs = Math.abs(major)
  const sign = major < 0 ? '-' : ''
  const sym = code === 'IDR' ? 'Rp ' : `${code} `
  const milSuffix = lang === 'en' ? 'M' : 'jt'
  const kSuffix = lang === 'en' ? 'k' : 'rb'
  if (abs >= 1_000_000) return `${sign}${sym}${(abs / 1_000_000).toFixed(1)}${milSuffix}`
  if (abs >= 1_000) return `${sign}${sym}${Math.round(abs / 1_000)}${kSuffix}`
  return formatMoney(amountMinor, code, lang)
}

export function toMinor(majorInput: string | number, currency = 'IDR'): number {
  const dec = currencyDecimals(currency)
  let cleaned: number
  if (typeof majorInput === 'number') {
    cleaned = majorInput
  } else {
    const raw = String(majorInput).trim()
    if (!raw) return 0
    if (dec === 0) {
      // Zero-decimal currencies (IDR/JPY/KRW): strip thousand dots & commas
      const neg = raw.startsWith('-') ? '-' : ''
      const digits = raw.replace(/[^\d]/g, '')
      cleaned = digits ? Number(`${neg}${digits}`) : 0
    } else {
      // Decimal currencies (USD/EUR/SGD): strip thousand commas, keep decimal dot
      const normalized = raw.replace(/,/g, '').replace(/[^\d.-]/g, '')
      cleaned = normalized ? Number(normalized) : 0
    }
  }
  if (!Number.isFinite(cleaned)) return 0
  return Math.round(cleaned * Math.pow(10, dec))
}

export function toMajorString(amountMinor: number, currency = 'IDR'): string {
  const dec = currencyDecimals(currency)
  const major = amountMinor / Math.pow(10, dec)
  return dec === 0 ? String(Math.round(major)) : major.toFixed(dec)
}

export function currentMonth(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function prevMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  if (m === 1) return `${y - 1}-12`
  return `${y}-${String(m - 1).padStart(2, '0')}`
}

export function formatMonthLabel(ym: string, lang: 'id' | 'en' = 'id'): string {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(y, (m || 1) - 1, 1)
  return d.toLocaleDateString(lang === 'en' ? 'en-US' : 'id-ID', { month: 'long', year: 'numeric' })
}

export function formatDateShort(iso: string, lang: 'id' | 'en' = 'id'): string {
  const parts = iso.split('-').map(Number)
  if (parts.length !== 3 || parts.some(Number.isNaN)) return iso
  const d = new Date(parts[0], parts[1] - 1, parts[2])
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString(lang === 'en' ? 'en-US' : 'id-ID', { day: '2-digit', month: 'short' })
}

export function formatDateFull(iso: string, lang: 'id' | 'en' = 'id'): string {
  const parts = iso.split('-').map(Number)
  if (parts.length !== 3 || parts.some(Number.isNaN)) return iso
  const d = new Date(parts[0], parts[1] - 1, parts[2])
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString(lang === 'en' ? 'en-US' : 'id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function todayIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function yesterdayIso(): string {
  const d = new Date()
  d.setDate(d.getDate() - 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const STARTER_ACCOUNT_EN: Record<string, string> = {
  tunai: 'Cash',
  'bank utama': 'Main Bank',
}

const STARTER_CATEGORY_EN: Record<string, string> = {
  'makan & minum': 'Food & Drinks',
  'bensin & transport': 'Fuel & Transport',
  'skincare & perawatan': 'Skincare & Personal Care',
  'kuota & utilitas': 'Data Plan & Utilities',
  'buku & kuliah': 'Books & Study',
  'tools & hardware': 'Tools & Hardware',
  'kerja & ai': 'Work & AI',
  'cicilan & utang': 'Installments & Debt',
  'biaya admin': 'Admin Fees',
  'bunga bank': 'Bank Interest',
  'piutang teman': 'Friend Loans',
  'jajan & nongkrong': 'Snacks & Hangouts',
  'hobi & game': 'Hobbies & Games',
  'tabungan & dana darurat': 'Savings & Emergency Fund',
  'uang bulanan': 'Monthly Allowance',
  'gaji / proyek': 'Salary / Projects',
  lainnya: 'Other Income',
}

export function localizeAccountName(name: string, lang: 'id' | 'en' = 'id'): string {
  if (lang !== 'en') return name
  return STARTER_ACCOUNT_EN[name.trim().toLowerCase()] || name
}

export function localizeCategoryName(name: string, lang: 'id' | 'en' = 'id'): string {
  if (lang !== 'en') return name
  return STARTER_CATEGORY_EN[name.trim().toLowerCase()] || name
}

export function localizeAccountType(type: string, lang: 'id' | 'en' = 'id'): string {
  const key = type.toLowerCase()
  if (lang === 'en') {
    if (key === 'cash') return 'Cash'
    if (key === 'bank') return 'Bank'
    if (key === 'ewallet') return 'E-Wallet'
    if (key === 'savings') return 'Savings'
    return type
  }
  if (key === 'cash') return 'Tunai'
  if (key === 'bank') return 'Bank'
  if (key === 'ewallet') return 'E-Wallet'
  if (key === 'savings') return 'Tabungan'
  return type
}

export function localizeFrequency(freq: string, lang: 'id' | 'en' = 'id'): string {
  const key = freq.toLowerCase()
  if (lang === 'en') {
    if (key === 'weekly') return 'Weekly'
    if (key === 'monthly') return 'Monthly'
    if (key === 'yearly') return 'Yearly'
    return freq
  }
  if (key === 'weekly') return 'Mingguan'
  if (key === 'monthly') return 'Bulanan'
  if (key === 'yearly') return 'Tahunan'
  return freq
}

export function localizeTxSource(src: string, lang: 'id' | 'en' = 'id'): string {
  const key = src.toLowerCase()
  if (lang === 'en') {
    if (key === 'manual') return 'Manual'
    if (key === 'ai_text') return 'Quick AI'
    if (key === 'receipt_scan') return 'Receipt Scan'
    if (key === 'csv_import') return 'CSV Import'
    if (key === 'recurring') return 'Recurring'
    if (key === 'balance_check') return 'Balance Match'
    return src
  }
  if (key === 'manual') return 'Manual'
  if (key === 'ai_text') return 'AI Cepat'
  if (key === 'receipt_scan') return 'Scan Struk'
  if (key === 'csv_import') return 'Impor CSV'
  if (key === 'recurring') return 'Rutin'
  if (key === 'balance_check') return 'Cocokkan Saldo'
  return src
}

export function localizeRateSource(src: string, lang: 'id' | 'en' = 'id'): string {
  const key = src.toLowerCase()
  if (lang === 'en') {
    if (key === 'seed') return 'Default'
    if (key === 'manual') return 'Custom'
    if (key === 'live') return 'Live'
    return src
  }
  if (key === 'seed') return 'Bawaan'
  if (key === 'manual') return 'Manual'
  if (key === 'live') return 'Online'
  return src
}

export const BUCKET_META: Record<BucketKey, { label: string; short: string; color: string; hint: string }> = {
  needs: {
    label: 'Wajib',
    short: 'Wajib',
    color: '#476EF2',
    hint: 'Makan, bensin, kuota, skincare, kost',
  },
  education: {
    label: 'Belajar & Skill',
    short: 'Belajar',
    color: '#0D9488',
    hint: 'Buku, kuliah, kursus, alat kerja',
  },
  hedon: {
    label: 'Hedon',
    short: 'Hedon',
    color: '#D94E5A',
    hint: 'Nongkrong, kopi, game, hobi',
  },
  savings: {
    label: 'Tabungan',
    short: 'Tabung',
    color: '#22A055',
    hint: 'Dana darurat & target simpanan',
  },
}

const BUCKET_META_EN: Record<BucketKey, { label: string; short: string; color: string; hint: string }> = {
  needs: {
    label: 'Essentials',
    short: 'Essentials',
    color: '#476EF2',
    hint: 'Food, fuel, data, skincare, rent',
  },
  education: {
    label: 'Growth',
    short: 'Growth',
    color: '#0D9488',
    hint: 'Books, courses, tuition, work gear',
  },
  hedon: {
    label: 'Fun',
    short: 'Fun',
    color: '#D94E5A',
    hint: 'Hangouts, coffee, games, hobbies',
  },
  savings: {
    label: 'Savings',
    short: 'Savings',
    color: '#22A055',
    hint: 'Emergency fund & savings goals',
  },
}

export function getBucketMeta(lang: 'id' | 'en' = 'id') {
  return lang === 'en' ? BUCKET_META_EN : BUCKET_META
}

export const CURRENCIES = ['IDR', 'USD', 'SGD', 'EUR', 'MYR', 'JPY']

function addDotsId(intStr: string): string {
  return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

function addCommasEn(intStr: string): string {
  return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/**
 * Formats raw money numbers inside AI reply prose so users always see
 * clear thousand separators (Rp 1.160.000, USD 1,250.50).
 */
export function formatAiNumbers(text: string): string {
  if (!text) return text
  const protectedTokens: string[] = []
  const masked = text.replace(/https?:\/\/\S+|\b\d{4}-\d{2}-\d{2}\b/g, (m) => {
    const idx = protectedTokens.push(m) - 1
    return `__KASKU_PROT_${idx}__`
  })
  const out = masked
    .replace(/(-?)(Rp\.?|IDR)\s*(\d{4,})(?!\d|\.\d|,\d)/gi, (_m, sign, cur, digits) => {
      const sym = /^idr$/i.test(cur) ? 'IDR' : 'Rp'
      return `${sign}${sym} ${addDotsId(digits)}`
    })
    .replace(/(-?)(\$|USD|SGD|EUR|MYR|GBP|AUD)\s*(\d{4,})(\.\d{1,2})?(?!\d|\.\d|,\d)/gi, (_m, sign, cur, whole, dec = '') => {
      const sym = cur === '$' ? '$' : `${cur.toUpperCase()} `
      return `${sign}${sym}${addCommasEn(whole)}${dec}`
    })
    .replace(/(^|[^\w.,])(-?)(\d{5,})(?![\w]|\.\d|,\d)/g, (m, pre, sign, digits) => {
      if (pre.endsWith('#') || pre.endsWith('/')) return m
      return `${pre}${sign}${addDotsId(digits)}`
    })
  return out.replace(/__KASKU_PROT_(\d+)__/g, (_m, idx) => protectedTokens[Number(idx)] ?? '')
}
