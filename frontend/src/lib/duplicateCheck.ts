import type {
  BudgetItem,
  Category,
  CoolingItem,
  DebtItem,
  PageRoute,
  ReceivableItem,
  RecurringRule,
  SummaryResponse,
  Transaction,
} from '../types'
import type { Lang } from './preferences'
import { formatDateFull, formatMoney, getBucketMeta, localizeAccountName, localizeCategoryName } from './format'

export interface DuplicateMatch {
  kind: 'exact_duplicate' | 'repeat_spend' | 'overspend_warning'
  titleId: string
  titleEn: string
  descriptionId: string
  descriptionEn: string
  existingTitle: string
  existingAmountText: string
  existingMeta: string
  overspendNoteId?: string
  overspendNoteEn?: string
  overspendTone?: 'warn' | 'neg'
  targetRoute: PageRoute
  searchHint?: string
  proceedLabelId?: string
  proceedLabelEn?: string
  viewLabelId?: string
  viewLabelEn?: string
}

export function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function daysApart(aIso: string, bIso: string): number {
  const a = new Date(`${aIso.slice(0, 10)}T00:00:00`).getTime()
  const b = new Date(`${bIso.slice(0, 10)}T00:00:00`).getTime()
  if (Number.isNaN(a) || Number.isNaN(b)) return 999
  return Math.abs(Math.round((a - b) / 86_400_000))
}

function sameFuzzyName(a: string, b: string): boolean {
  const na = normalizeText(a)
  const nb = normalizeText(b)
  if (!na || !nb) return false
  if (na === nb) return true
  if (na.length >= 4 && nb.length >= 4 && (na.includes(nb) || nb.includes(na))) return true
  return false
}

export function checkTransactionDuplicate(
  draft: {
    type: 'income' | 'expense' | 'transfer'
    amount_minor: number
    currency: string
    account_id?: string | null
    category_id?: string | null
    occurred_at: string
    note: string
  },
  transactions: Transaction[],
  summary: SummaryResponse | null | undefined,
  categories: Category[],
  lang: Lang,
): DuplicateMatch | null {
  if (draft.amount_minor <= 0 || transactions.length === 0) return null

  const draftNote = normalizeText(draft.note)
  const monthPrefix = draft.occurred_at.slice(0, 7)

  // 1. Strong double match (same type, amount, currency, within 1 day)
  const nearMatches = transactions.filter(
    (t) =>
      t.type === draft.type &&
      Math.abs(t.amount_minor) === draft.amount_minor &&
      t.currency === draft.currency &&
      daysApart(t.occurred_at, draft.occurred_at) <= 1,
  )
  nearMatches.sort((a, b) => {
    const score = (tx: Transaction) => {
      let s = 0
      if (draftNote && sameFuzzyName(tx.note || '', draft.note)) s += 4
      if (draft.category_id && tx.category_id === draft.category_id) s += 2
      if (draft.account_id && tx.account_id === draft.account_id) s += 2
      if (tx.occurred_at === draft.occurred_at) s += 1
      return s
    }
    return score(b) - score(a)
  })
  const exactMatch = nearMatches[0] || null

  // 2. Repeat-spend habit match (expense only)
  let repeatMatch: Transaction | null = null
  let recent7dSame: Transaction[] = []
  let monthSame: Transaction[] = []

  if (draft.type === 'expense') {
    const matchFn = (t: Transaction) => {
      if (t.type !== 'expense' || t.currency !== draft.currency) return false
      if (draftNote.length >= 3 && sameFuzzyName(t.note || '', draft.note)) return true
      if (draft.category_id && t.category_id === draft.category_id && Math.abs(t.amount_minor) === draft.amount_minor) {
        return true
      }
      return false
    }
    recent7dSame = transactions.filter((t) => matchFn(t) && daysApart(t.occurred_at, draft.occurred_at) <= 7)
    monthSame = transactions.filter((t) => matchFn(t) && t.occurred_at.startsWith(monthPrefix))

    if (!exactMatch) {
      const sameDayMatch = recent7dSame.find((t) => t.occurred_at === draft.occurred_at)
      if (sameDayMatch) {
        repeatMatch = sameDayMatch
      } else if (recent7dSame.length >= 2) {
        repeatMatch = recent7dSame[0]
      }
    }
  }

  const hit = exactMatch || repeatMatch
  if (!hit) return null

  const isExact = Boolean(exactMatch)
  const hitLabel =
    (hit.note || '').trim() ||
    (hit.category_name ? localizeCategoryName(hit.category_name, lang) : '') ||
    (hit.type === 'transfer' ? 'Transfer' : hit.type === 'income' ? (lang === 'en' ? 'Income' : 'Pemasukan') : (lang === 'en' ? 'Expense' : 'Pengeluaran'))

  const hitMetaParts = [
    formatDateFull(hit.occurred_at, lang),
    localizeAccountName(hit.account_name, lang),
    hit.category_name ? localizeCategoryName(hit.category_name, lang) : '',
  ].filter(Boolean)

  // Overspend / boros insight for expenses
  let overspendNoteId: string | undefined
  let overspendNoteEn: string | undefined
  let overspendTone: 'warn' | 'neg' | undefined

  if (draft.type === 'expense') {
    const monthSum = monthSame.reduce((acc, t) => acc + Math.abs(t.amount_minor), 0)
    const projectedSum = monthSum + draft.amount_minor
    const count7d = recent7dSame.length + 1
    const countMonth = monthSame.length + 1
    const pickedCat = categories.find((c) => c.id === (draft.category_id || hit.category_id))
    const bucketObj = pickedCat?.bucket ? summary?.buckets.find((b) => b.bucket === pickedCat.bucket) : null
    const bucketMeta = getBucketMeta(lang)

    if (bucketObj && bucketObj.limit_minor > 0) {
      const projBucketPct = Math.round(((bucketObj.spent_minor + draft.amount_minor) / bucketObj.limit_minor) * 100)
      const bLabel = bucketMeta[bucketObj.bucket]?.short || bucketObj.label
      overspendTone = projBucketPct >= 100 || count7d >= 3 ? 'neg' : 'warn'
      overspendNoteId = `Jika tetap disimpan, transaksi serupa jadi ${countMonth}x bulan ini (${count7d}x dalam 7 hari, total ${formatMoney(projectedSum, draft.currency, 'id')}) dan pos ${bLabel} naik ke ${projBucketPct}% batas.`
      overspendNoteEn = `Saving this brings similar spends to ${countMonth}x this month (${count7d}x in 7 days, ${formatMoney(projectedSum, draft.currency, 'en')} total) and pushes ${bLabel} to ${projBucketPct}% of its limit.`
    } else if (count7d >= 2 || monthSame.length >= 1) {
      overspendTone = count7d >= 3 ? 'neg' : 'warn'
      overspendNoteId = `Pengeluaran serupa akan tercatat ${countMonth}x bulan ini (${count7d}x dalam 7 hari) dengan akumulasi ${formatMoney(projectedSum, draft.currency, 'id')}. Cek apakah beneran butuh atau mulai kebocoran rutin.`
      overspendNoteEn = `This becomes ${countMonth}x similar spends this month (${count7d}x in 7 days) totaling ${formatMoney(projectedSum, draft.currency, 'en')}. Worth checking before spending again.`
    }
  }

  return {
    kind: isExact ? 'exact_duplicate' : 'repeat_spend',
    titleId: isExact ? 'Mungkin Dobel Catat Nih' : 'Pengeluaran Serupa Berulang',
    titleEn: isExact ? 'Possible Duplicate Entry' : 'Repeated Similar Spend',
    descriptionId: isExact
      ? 'Sudah ada catatan dengan nominal dan tanggal yang mirip. Yakin ini transaksi baru yang berbeda, bukan ke-input dua kali?'
      : 'Kamu sudah mencatat pengeluaran serupa baru-baru ini. Pastikan ini pembelian terpisah dan bukan dobel input.',
    descriptionEn: isExact
      ? 'A matching entry with the same amount and date already exists. Is this a separate transaction?'
      : 'You logged a similar expense recently. Make sure this is intentional and not a duplicate.',
    existingTitle: hitLabel,
    existingAmountText: formatMoney(Math.abs(hit.amount_minor), hit.currency, lang),
    existingMeta: hitMetaParts.join(' · '),
    overspendNoteId,
    overspendNoteEn,
    overspendTone,
    targetRoute: 'transactions',
    searchHint: (hit.note || '').trim() || hit.category_name || '',
    proceedLabelId: isExact ? 'Ya, Tetap Tambah Baru' : 'Ya, Pengeluaran Baru',
    proceedLabelEn: isExact ? 'Yes, Add Anyway' : 'Yes, Log Again',
    viewLabelId: 'Lihat di Transaksi',
    viewLabelEn: 'View in Transactions',
  }
}

export function checkBudgetDuplicate(
  draft:
    | { mode: 'bucket'; bucket: BudgetItem['bucket']; limit_minor: number; currency: string }
    | { mode: 'cap'; category_id: string; limit_minor: number; currency: string },
  buckets: BudgetItem[],
  categoryCaps: BudgetItem[],
  categories: Category[],
  monthlyIncomeMinor: number,
  lang: Lang,
): DuplicateMatch | null {
  const bucketMeta = getBucketMeta(lang)

  if (draft.mode === 'cap') {
    const existing = categoryCaps.find((c) => c.category_id === draft.category_id)
    if (!existing) return null
    const cat = categories.find((c) => c.id === draft.category_id)
    const catLabel = cat ? localizeCategoryName(cat.name, lang) : existing.category_name || (lang === 'en' ? 'Category' : 'Kategori')
    const sameVal = existing.limit_minor === draft.limit_minor
    return {
      kind: sameVal ? 'exact_duplicate' : 'overspend_warning',
      titleId: sameVal ? 'Batas Kategori Sudah Sama' : 'Perbarui Batas Kategori yang Ada?',
      titleEn: sameVal ? 'Category Cap Already Matches' : 'Update Existing Category Cap?',
      descriptionId: sameVal
        ? `Kategori "${catLabel}" sudah punya batas dengan nominal yang persis sama bulan ini.`
        : `Kategori "${catLabel}" sudah terpasang batas bulan ini. Menyimpan akan mengganti batas lama menjadi ${formatMoney(draft.limit_minor, draft.currency, 'id')}.`,
      descriptionEn: sameVal
        ? `"${catLabel}" already has a cap with this exact amount for the month.`
        : `"${catLabel}" already has a cap this month. Saving replaces the old limit with ${formatMoney(draft.limit_minor, draft.currency, 'en')}.`,
      existingTitle: catLabel,
      existingAmountText: formatMoney(existing.limit_minor, draft.currency, lang),
      existingMeta: `${lang === 'en' ? 'Spent' : 'Terpakai'}: ${formatMoney(existing.spent_minor, draft.currency, lang)}`,
      overspendNoteId:
        existing.spent_minor > draft.limit_minor
          ? `Perhatian: pengeluaran kategori ini sudah melewati batas baru (${formatMoney(existing.spent_minor, draft.currency, 'id')}).`
          : undefined,
      overspendNoteEn:
        existing.spent_minor > draft.limit_minor
          ? `Heads up: spending in this category already exceeds the new cap (${formatMoney(existing.spent_minor, draft.currency, 'en')}).`
          : undefined,
      overspendTone: 'warn',
      targetRoute: 'budgets',
      proceedLabelId: sameVal ? 'Tetap Simpan Ulang' : 'Ya, Ganti Batas',
      proceedLabelEn: sameVal ? 'Save Again' : 'Yes, Replace Cap',
      viewLabelId: 'Cek Batas yang Ada',
      viewLabelEn: 'Review Existing',
    }
  }

  const existing = buckets.find((b) => b.bucket === draft.bucket)
  if (!existing) return null
  const label = bucketMeta[draft.bucket]?.label || draft.bucket
  const sameVal = existing.limit_minor === draft.limit_minor

  const projectedNonSavings = buckets
    .filter((b) => b.bucket !== 'savings')
    .reduce((acc, b) => acc + (b.bucket === draft.bucket ? draft.limit_minor : b.limit_minor), 0)
  const overIncome = draft.bucket !== 'savings' && monthlyIncomeMinor > 0 && projectedNonSavings > monthlyIncomeMinor

  if (!sameVal && !overIncome) return null

  return {
    kind: sameVal ? 'exact_duplicate' : 'overspend_warning',
    titleId: sameVal ? 'Nominal Pos Tidak Berubah' : 'Total Anggaran Melebihi Pemasukan',
    titleEn: sameVal ? 'Envelope Limit Unchanged' : 'Total Budget Exceeds Income',
    descriptionId: sameVal
      ? `Pos "${label}" sudah tersimpan dengan nominal yang sama bulan ini. Tidak perlu disimpan dua kali.`
      : `Menetapkan "${label}" ke ${formatMoney(draft.limit_minor, draft.currency, 'id')} membuat total rencana belanja (${formatMoney(projectedNonSavings, draft.currency, 'id')}) lebih besar dari pemasukan bulanan.`,
    descriptionEn: sameVal
      ? `"${label}" is already saved with this exact limit for the month.`
      : `Setting "${label}" to ${formatMoney(draft.limit_minor, draft.currency, 'en')} pushes planned spending (${formatMoney(projectedNonSavings, draft.currency, 'en')}) above monthly income.`,
    existingTitle: label,
    existingAmountText: formatMoney(existing.limit_minor, draft.currency, lang),
    existingMeta: `${lang === 'en' ? 'Spent' : 'Terpakai'}: ${formatMoney(existing.spent_minor, draft.currency, lang)}`,
    overspendNoteId: overIncome
      ? `Selisih defisit rencana: ${formatMoney(projectedNonSavings - monthlyIncomeMinor, draft.currency, 'id')}. Pertimbangkan pangkas pos Hedon dulu biar tabungan tetap aman.`
      : undefined,
    overspendNoteEn: overIncome
      ? `Planned shortfall: ${formatMoney(projectedNonSavings - monthlyIncomeMinor, draft.currency, 'en')}. Consider trimming Fun first to protect savings.`
      : undefined,
    overspendTone: 'neg',
    targetRoute: 'budgets',
    proceedLabelId: sameVal ? 'Tetap Simpan' : 'Ya, Tetap Terapkan',
    proceedLabelEn: sameVal ? 'Save Anyway' : 'Apply Anyway',
    viewLabelId: 'Lihat Pos Anggaran',
    viewLabelEn: 'Review Envelopes',
  }
}

export function checkDebtDuplicate(
  draft: {
    name: string
    lender: string
    kind: 'paylater' | 'personal' | 'installment'
    principal_minor: number
    monthly_installment_minor: number
    currency: string
  },
  debts: DebtItem[],
  monthlyIncomeMinor: number,
  lang: Lang,
): DuplicateMatch | null {
  const active = debts.filter((d) => d.status === 'active')
  const match = active.find(
    (d) =>
      sameFuzzyName(d.name, draft.name) ||
      (sameFuzzyName(d.lender, draft.lender) &&
        d.currency === draft.currency &&
        (d.principal_minor === draft.principal_minor || d.monthly_installment_minor === draft.monthly_installment_minor)),
  )
  if (!match) return null

  const currentPaylaterMo = active
    .filter((d) => d.kind === 'paylater')
    .reduce((acc, d) => acc + d.base_monthly_installment_minor, 0)
  const projectedMo = currentPaylaterMo + (draft.kind === 'paylater' ? draft.monthly_installment_minor : 0)
  const projRatio = monthlyIncomeMinor > 0 ? (projectedMo / monthlyIncomeMinor) * 100 : 0

  return {
    kind: 'exact_duplicate',
    titleId: 'Catatan Utang / PayLater Mirip Ditemukan',
    titleEn: 'Similar Debt / PayLater Found',
    descriptionId:
      'Sudah ada utang aktif dengan nama atau platform + nominal yang mirip. Pastikan kamu tidak mencatat cicilan yang sama dua kali.',
    descriptionEn:
      'An active debt with a similar name or lender + amount already exists. Double-check so you do not log it twice.',
    existingTitle: `${match.name} (${match.lender})`,
    existingAmountText: formatMoney(match.remaining_minor, match.currency, lang),
    existingMeta: `${lang === 'en' ? 'Monthly installment' : 'Cicilan/bln'}: ${formatMoney(match.monthly_installment_minor, match.currency, lang)}`,
    overspendNoteId:
      draft.kind === 'paylater' && monthlyIncomeMinor > 0
        ? `Jika ditambah lagi, rasio PayLater jadi ${projRatio.toFixed(1)}% dari pemasukan bulanan${projRatio > 10 ? ' (melewati batas nyaman 10%)' : ''}.`
        : undefined,
    overspendNoteEn:
      draft.kind === 'paylater' && monthlyIncomeMinor > 0
        ? `Adding this brings your PayLater ratio to ${projRatio.toFixed(1)}% of monthly income${projRatio > 10 ? ' (past the 10% comfort cap)' : ''}.`
        : undefined,
    overspendTone: projRatio > 10 ? 'neg' : 'warn',
    targetRoute: 'debts',
    proceedLabelId: 'Ya, Utang Berbeda',
    proceedLabelEn: 'Yes, Separate Debt',
    viewLabelId: 'Lihat Daftar Utang',
    viewLabelEn: 'View Debts List',
  }
}

export function checkReceivableDuplicate(
  draftItems: { title: string; person_name: string; amount_minor: number; currency: string }[],
  receivables: ReceivableItem[],
  lang: Lang,
): DuplicateMatch | null {
  const open = receivables.filter((r) => r.status !== 'settled')
  for (const d of draftItems) {
    const hit = open.find(
      (r) =>
        sameFuzzyName(r.person_name, d.person_name) &&
        r.currency === d.currency &&
        (sameFuzzyName(r.title, d.title) || r.amount_minor === d.amount_minor),
    )
    if (hit) {
      return {
        kind: 'exact_duplicate',
        titleId: 'Piutang / Split Bill Mirip Sudah Ada',
        titleEn: 'Similar Split / Receivable Found',
        descriptionId: `Tagihan ke "${hit.person_name}" untuk "${hit.title}" masih aktif belum lunas. Pastikan kamu tidak menagih dua kali.`,
        descriptionEn: `An open receivable for "${hit.person_name}" (${hit.title}) already exists. Avoid double-counting this split.`,
        existingTitle: `${hit.person_name} · ${hit.title}`,
        existingAmountText: formatMoney(hit.remaining_minor, hit.currency, lang),
        existingMeta: hit.due_date ? `${lang === 'en' ? 'Due' : 'Jatuh tempo'}: ${formatDateFull(hit.due_date, lang)}` : (lang === 'en' ? 'Status: Unsettled' : 'Status: Belum lunas'),
        targetRoute: 'debts',
        proceedLabelId: 'Ya, Tagihan Baru',
        proceedLabelEn: 'Yes, Add New Split',
        viewLabelId: 'Lihat Daftar Piutang',
        viewLabelEn: 'View Open Splits',
      }
    }
  }
  return null
}

export function checkRecurringDuplicate(
  draft: { name: string; category_id?: string; amount_minor: number; currency: string; frequency: 'weekly' | 'monthly' | 'yearly' },
  rules: RecurringRule[],
  lang: Lang,
): DuplicateMatch | null {
  const active = rules.filter((r) => r.is_active)
  const hit = active.find(
    (r) =>
      sameFuzzyName(r.name, draft.name) ||
      (draft.category_id && r.category_id === draft.category_id && r.amount_minor === draft.amount_minor && r.frequency === draft.frequency && r.currency === draft.currency),
  )
  if (!hit) return null

  const annualAdd = draft.frequency === 'weekly' ? draft.amount_minor * 52 : draft.frequency === 'yearly' ? draft.amount_minor : draft.amount_minor * 12

  return {
    kind: 'exact_duplicate',
    titleId: 'Tagihan Rutin Mirip Sudah Aktif',
    titleEn: 'Similar Recurring Bill Active',
    descriptionId:
      'Tagihan atau langganan serupa sudah ada di daftar aktif. Cek dulu supaya tidak kepotong atau tercatat dobel setiap bulan.',
    descriptionEn:
      'A similar recurring bill or subscription is already active. Check first so you do not track it twice.',
    existingTitle: hit.name,
    existingAmountText: formatMoney(hit.amount_minor, hit.currency, lang),
    existingMeta: `${hit.frequency} · ${lang === 'en' ? 'Next due' : 'Berikutnya'}: ${formatDateFull(hit.next_due_date, lang)}`,
    overspendNoteId: `Jika tetap ditambah ganda, beban rutin bertambah sekitar ${formatMoney(annualAdd, draft.currency, 'id')}/tahun.`,
    overspendNoteEn: `Adding a second copy adds roughly ${formatMoney(annualAdd, draft.currency, 'en')}/year to your fixed load.`,
    overspendTone: 'warn',
    targetRoute: 'recurring',
    proceedLabelId: 'Ya, Langganan Berbeda',
    proceedLabelEn: 'Yes, Separate Bill',
    viewLabelId: 'Lihat Tagihan Aktif',
    viewLabelEn: 'View Active Bills',
  }
}

export function checkCoolingDuplicate(
  draft: { name: string; amount_minor: number; currency: string; category_id?: string },
  items: CoolingItem[],
  lang: Lang,
): DuplicateMatch | null {
  const waiting = items.filter((c) => c.status === 'waiting')
  const hit = waiting.find(
    (c) =>
      sameFuzzyName(c.name, draft.name) ||
      (draft.category_id && c.category_id === draft.category_id && c.amount_minor === draft.amount_minor && c.currency === draft.currency),
  )
  if (!hit) return null

  return {
    kind: 'exact_duplicate',
    titleId: 'Barang Ini Sudah di Daftar Tunggu',
    titleEn: 'Item Already on 48h Pause',
    descriptionId:
      'Barang serupa masih menunggu jeda 48 jam. Sebaiknya cek item yang ada dulu supaya tidak impulsif menambah dua kali.',
    descriptionEn:
      'A similar item is already waiting in your 48-hour pause list. Review it first before adding another copy.',
    existingTitle: hit.name,
    existingAmountText: formatMoney(hit.amount_minor, hit.currency, lang),
    existingMeta: hit.is_unlocked ? (lang === 'en' ? 'Ready to decide' : 'Siap diputuskan') : (lang === 'en' ? 'Still cooling off' : 'Masih masa tunggu'),
    targetRoute: 'cooling',
    proceedLabelId: 'Ya, Barang Berbeda',
    proceedLabelEn: 'Yes, Different Item',
    viewLabelId: 'Lihat Daftar Tunggu',
    viewLabelEn: 'View Waiting List',
  }
}
