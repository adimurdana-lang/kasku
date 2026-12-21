import type { PageRoute } from '../types'

export type DashSection = 'overview' | 'buckets' | 'analytics' | 'focus'

export const DASH_SECTIONS: DashSection[] = ['overview', 'buckets', 'analytics', 'focus']

export type UnauthRoute = 'landing' | 'login' | 'register' | 'admin-login'

const DASH_SEGMENT_BY_SECTION: Record<DashSection, string> = {
  overview: 'ringkasan',
  buckets: 'pos',
  analytics: 'analitik',
  focus: 'fokus',
}

const DASH_SECTION_BY_SEGMENT: Record<string, DashSection> = {
  ringkasan: 'overview',
  overview: 'overview',
  summary: 'overview',
  pos: 'buckets',
  dompet: 'buckets',
  bucket: 'buckets',
  buckets: 'buckets',
  amplop: 'buckets',
  analitik: 'analytics',
  analytics: 'analytics',
  simulasi: 'analytics',
  radar: 'analytics',
  fokus: 'focus',
  focus: 'focus',
  harian: 'focus',
}

const ROUTE_BY_SEGMENT: Record<string, PageRoute> = {
  overview: 'overview',
  dashboard: 'overview',
  ringkasan: 'overview',
  beranda: 'overview',
  transactions: 'transactions',
  transaksi: 'transactions',
  accounts: 'accounts',
  dompet: 'accounts',
  wallets: 'accounts',
  categories: 'categories',
  kategori: 'categories',
  reports: 'reports',
  laporan: 'reports',
  budgets: 'budgets',
  budget: 'budgets',
  anggaran: 'budgets',
  recurring: 'recurring',
  rutin: 'recurring',
  tagihan: 'recurring',
  debts: 'debts',
  utang: 'debts',
  hutang: 'debts',
  piutang: 'debts',
  paylater: 'debts',
  cooling: 'cooling',
  pending: 'cooling',
  tunda: 'cooling',
  jeda: 'cooling',
  ai: 'ai',
  asisten: 'ai',
  assistant: 'ai',
  learn: 'learn',
  lab: 'learn',
  edukasi: 'learn',
  praktik: 'learn',
  manual: 'manual',
  panduan: 'manual',
  guide: 'manual',
  handbook: 'manual',
  admin: 'admin',
  portal: 'admin',
  settings: 'settings',
  pengaturan: 'settings',
  akun: 'settings',
  account: 'settings',
  profile: 'settings',
  profil: 'settings',
}

const SEGMENT_BY_ROUTE: Record<PageRoute, string> = {
  overview: 'overview',
  transactions: 'transactions',
  accounts: 'accounts',
  categories: 'categories',
  reports: 'reports',
  budgets: 'budgets',
  recurring: 'recurring',
  debts: 'debts',
  cooling: 'cooling',
  ai: 'ai',
  learn: 'learn',
  manual: 'manual',
  settings: 'settings',
  admin: 'admin',
}

export interface ParsedAppUrl {
  unauth: UnauthRoute | null
  route: PageRoute | null
  dashSection: DashSection
  matched: boolean
}

export function normalizePathname(pathname: string): string {
  const cleaned = (pathname || '/').trim().replace(/\/+$/, '')
  return cleaned.length > 0 ? cleaned.toLowerCase() : '/'
}

export function parseAppUrl(pathname: string): ParsedAppUrl {
  const clean = normalizePathname(pathname)
  if (clean === '/') {
    return { unauth: 'landing', route: 'overview', dashSection: 'overview', matched: true }
  }
  const parts = clean.split('/').filter(Boolean)
  const first = parts[0] || ''
  const second = parts[1] || ''

  if (first === 'login' || first === 'masuk') {
    return { unauth: 'login', route: null, dashSection: 'overview', matched: true }
  }
  if (first === 'register' || first === 'daftar' || first === 'signup') {
    return { unauth: 'register', route: null, dashSection: 'overview', matched: true }
  }
  if (first === 'admin' && (second === 'login' || second === 'masuk')) {
    return { unauth: 'admin-login', route: 'admin', dashSection: 'overview', matched: true }
  }

  const route = ROUTE_BY_SEGMENT[first]
  if (!route) {
    return { unauth: null, route: null, dashSection: 'overview', matched: false }
  }

  if (route === 'overview') {
    const dashSection = second ? DASH_SECTION_BY_SEGMENT[second] || 'overview' : 'overview'
    return { unauth: null, route: 'overview', dashSection, matched: true }
  }

  if (route === 'admin') {
    return { unauth: 'admin-login', route: 'admin', dashSection: 'overview', matched: true }
  }

  return { unauth: null, route, dashSection: 'overview', matched: true }
}

export function buildAppUrl(route: PageRoute, dashSection: DashSection = 'overview'): string {
  if (route === 'overview') {
    return `/overview/${DASH_SEGMENT_BY_SECTION[dashSection] || 'ringkasan'}`
  }
  return `/${SEGMENT_BY_ROUTE[route] || 'overview'}`
}

export function buildUnauthUrl(screen: UnauthRoute): string {
  if (screen === 'login') return '/login'
  if (screen === 'register') return '/register'
  if (screen === 'admin-login') return '/admin'
  return '/'
}
