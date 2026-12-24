export type BucketKey = 'needs' | 'education' | 'hedon' | 'savings'

export interface User {
  id: string
  name: string
  email: string
  base_currency: string
  cooling_threshold_minor: number
  is_admin?: boolean
  is_demo?: boolean
  ai_prompts_used?: number
  ai_prompts_limit?: number
  demo_ai_used?: number
  demo_ai_limit?: number
  is_disabled?: boolean
  must_change_password?: boolean
  onboarding_completed?: boolean
  monthly_income_minor?: number
  emergency_ratio_pct?: number
  savings_goal_name?: string
  savings_goal_target_minor?: number
  savings_emergency_minor?: number
  savings_locked_minor?: number
}

export interface DebtInstallment {
  id: string
  installment_no: number
  due_date: string
  amount_minor: number
  paid_minor: number
  remaining_minor: number
  status: 'pending' | 'partial' | 'paid'
  paid_at: string | null
}

export interface DebtCoverage {
  liquid_cash_minor: number
  due_this_month_minor: number
  total_remaining_debt_minor: number
  shortfall_this_month_minor: number
  shortfall_total_minor: number
  nearest_due_date: string | null
  nearest_due_name: string | null
  nearest_due_amount_minor: number
  days_to_nearest_due: number
  daily_needed_minor: number
  severity: 'ok' | 'warn' | 'critical'
}

export interface DebtItem {
  id: string
  name: string
  lender: string
  kind: 'paylater' | 'personal' | 'installment'
  principal_minor: number
  remaining_minor: number
  monthly_installment_minor: number
  interest_rate_pct: number
  currency: string
  base_remaining_minor: number
  base_monthly_installment_minor: number
  due_date: string | null
  note: string
  status: 'active' | 'paid'
  created_at: number
  installments?: DebtInstallment[]
  total_installments_count?: number
  paid_installments_count?: number
  next_installment?: DebtInstallment | null
}

export interface DebtSummary {
  total_remaining_base_minor: number
  total_monthly_installment_base_minor: number
  paylater_monthly_base_minor: number
  monthly_income_basis_minor: number
  paylater_ratio_pct: number
  total_debt_ratio_pct: number
  status: 'safe' | 'warn' | 'danger'
  coverage?: DebtCoverage
}

export interface DebtsResponse {
  debts: DebtItem[]
  summary: DebtSummary
}

export interface DebtAnalysisResponse {
  engine: 'gemini' | 'local'
  model?: string
  ai_prompts_used?: number
  ai_prompts_limit?: number
  demo_ai_used?: number
  demo_ai_limit?: number
  analysis: {
    summary: string
    ratio_verdict: 'safe' | 'warn' | 'danger'
    strategy_name: string
    steps: string[]
    estimated_months: number
    cuttable_tip: string
  }
}

export interface AdminUserRow {
  id: string
  name: string
  email: string
  base_currency: string
  is_admin: boolean
  is_disabled: boolean
  must_change_password: boolean
  onboarding_completed: boolean
  created_at: number
  active_sessions_count: number
}

export interface AdminAuditLog {
  id: string
  action: string
  target_user_id: string | null
  detail: string
  created_at: number
}

export interface AdminOverviewResponse {
  stats: {
    total_users: number
    active_users: number
    disabled_users: number
    active_sessions: number
    active_invites: number
  }
  registration_mode: 'open' | 'invite_only' | 'closed'
  env_locked: boolean
  share_admin_gemini_key: boolean
  admin_has_gemini_key: boolean
  users: AdminUserRow[]
  invites: InviteCodeItem[]
  audit_logs: AdminAuditLog[]
}

export interface AuthPolicy {
  registration_mode: 'open' | 'invite_only' | 'closed'
  password_min_length: number
  require_classes: number
  google_enabled?: boolean
}

export interface InviteCodeItem {
  id: string
  code: string
  label: string
  max_uses: number
  uses_count: number
  expires_at: number | null
  created_at: number
  revoked_at: number | null
}

export interface SessionInfo {
  id: string
  created_at: number
  expires_at: number
  is_current: boolean
}

export interface AiChatHighlight {
  label: string
  value: string
  tone: 'neutral' | 'pos' | 'warn' | 'neg'
}

export interface AiChatResponse {
  engine: 'gemini' | 'local'
  model?: string
  reply: string
  highlights?: AiChatHighlight[]
  actions?: AiAction[]
  suggested_followups?: string[]
  draft?: AiCommandResponse['draft'] | null
  ai_prompts_used?: number
  ai_prompts_limit?: number
  demo_ai_used?: number
  demo_ai_limit?: number
}

export interface AiChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  engine?: 'gemini' | 'local'
  model?: string
  highlights?: AiChatHighlight[]
  actions?: AiAction[]
  suggested_followups?: string[]
  draft?: AiCommandResponse['draft'] | null
  createdAt: number
}

export interface Account {
  id: string
  name: string
  type: 'cash' | 'bank' | 'ewallet' | 'savings'
  currency: string
  initial_balance_minor: number
  balance_minor: number
  base_balance_minor: number
  fx_rate_to_base: number
  is_archived: boolean
  interest_rate_pa?: number
  interest_payout?: 'none' | 'daily' | 'monthly'
  interest_tax_mode?: 'auto_id' | 'exempt' | 'tax_20'
  last_interest_date?: string | null
  est_daily_interest_minor?: number
  est_monthly_interest_minor?: number
}

export interface Category {
  id: string
  name: string
  kind: 'income' | 'expense'
  bucket: BucketKey | null
  color: string
  icon: string
  is_archived: boolean
}

export interface Transaction {
  id: string
  type: 'income' | 'expense' | 'transfer' | 'adjustment'
  account_id: string
  account_name: string
  to_account_id: string | null
  to_account_name: string | null
  category_id: string | null
  category_name: string | null
  bucket: BucketKey | null
  recurring_rule_id: string | null
  amount_minor: number
  currency: string
  to_amount_minor: number | null
  fx_rate_to_base: number
  base_amount_minor: number
  occurred_at: string
  note: string
  source: string
  receipt_path: string | null
  worth_it: 'worth' | 'neutral' | 'regret' | null
  created_at: number
}

export interface BudgetItem {
  id: string
  month: string
  bucket: BucketKey
  category_id: string | null
  category_name: string | null
  limit_minor: number
  spent_minor: number
  percent: number
  status: 'safe' | 'warn' | 'over'
  priority: number
}

export interface RecurringRule {
  id: string
  account_id: string
  account_name: string
  category_id: string
  category_name: string
  bucket: BucketKey | null
  name: string
  amount_minor: number
  previous_amount_minor?: number
  price_change_pct?: number
  currency: string
  base_amount_minor: number
  monthly_base_equivalent_minor: number
  quarterly_base_equivalent_minor?: number
  frequency: 'weekly' | 'monthly' | 'yearly'
  day_of_month: number
  next_due_date: string
  trial_ends_at?: string | null
  is_essential: boolean
  is_active: boolean
  spent_this_month_minor?: number
  payments_this_month_count?: number
}

export interface CoolingItem {
  id: string
  category_id: string | null
  category_name: string | null
  name: string
  amount_minor: number
  currency: string
  base_amount_minor: number
  reason: string
  unlock_at: number
  status: 'waiting' | 'bought' | 'skipped'
  is_unlocked: boolean
  created_at: number
}

export interface ExchangeRate {
  base_currency: string
  quote_currency: string
  rate: number
  source: string
  updated_at: number
}

export interface SummaryResponse {
  month: string
  compare_month: string
  base_currency: string
  total_assets_minor?: number
  total_debt_minor?: number
  total_receivables_minor?: number
  net_worth_minor: number
  income_minor: number
  income_delta_pct: number
  expense_minor: number
  expense_delta_pct: number
  net_savings_minor: number
  net_delta_pct: number
  safe_to_spend: {
    remaining_minor: number
    daily_minor: number
    remaining_days: number
    planned_base_minor: number
    unpaid_recurring_minor: number
    unpaid_debt_minor?: number
    savings_reserved_minor: number
  }
  debt_coverage?: DebtCoverage
  buckets: {
    bucket: BucketKey
    label: string
    limit_minor: number
    spent_minor: number
    remaining_minor: number
    percent: number
    status: 'safe' | 'warn' | 'over'
  }[]
  daily_series: {
    day: number
    date: string
    income_minor: number
    expense_minor: number
  }[]
  top_categories: {
    category_id: string
    name: string
    bucket: BucketKey | null
    color: string
    total_minor: number
    count: number
  }[]
  radar: {
    recurring_burden: {
      total_monthly_minor: number
      percent_of_plan: number
      cuttable_items: { id: string; name: string; monthly_minor: number; next_due_date: string }[]
    }
    burn_rate_alerts: { bucket: string; label: string; percent_spent: number; month_elapsed_pct: number; message: string }[]
    small_frequent_leaks: { category_name: string; count: number; total_minor: number }[]
    regret_summary: { count: number; total_minor: number }
    cooling: { waiting_count: number; saved_minor: number }
  }
}

export interface AiAction {
  label: string
  route: PageRoute
  bucket?: BucketKey
}

export interface AiCommandResponse {
  intent: 'draft_transaction' | 'pre_spend_check' | 'insight' | 'education' | 'navigate' | 'out_of_scope'
  engine?: 'gemini' | 'local'
  model?: string
  answer: string
  ai_prompts_used?: number
  ai_prompts_limit?: number
  demo_ai_used?: number
  demo_ai_limit?: number
  verdict?: 'safe' | 'caution' | 'stop'
  suggest_cooling?: boolean
  extracted_amount_minor?: number
  extracted_currency?: string
  extracted_name?: string
  target_bucket?: BucketKey
  category_id?: string | null
  remaining_bucket_minor?: number
  auto_navigate?: PageRoute | null
  actions?: AiAction[]
  draft?: {
    type: 'income' | 'expense' | 'transfer'
    amount_minor: number
    currency: string
    account_id: string | null
    account_name: string | null
    to_account_id: string | null
    to_account_name: string | null
    category_id: string | null
    category_name: string | null
    occurred_at: string
    note: string
    source: string
    wallet_explicit?: boolean
  }
  metrics?: Record<string, string | number>
}

export type PageRoute =
  | 'overview'
  | 'transactions'
  | 'accounts'
  | 'categories'
  | 'reports'
  | 'budgets'
  | 'recurring'
  | 'debts'
  | 'cooling'
  | 'ai'
  | 'learn'
  | 'manual'
  | 'admin'
  | 'settings'

export interface ReceivableItem {
  id: string
  title: string
  person_name: string
  total_bill_minor: number
  amount_minor: number
  paid_minor: number
  remaining_minor: number
  currency: string
  base_remaining_minor: number
  due_date: string | null
  note: string
  status: 'open' | 'partial' | 'settled'
  created_at: number
}

export interface ReceivableSummary {
  total_outstanding_base_minor: number
  open_count: number
  partial_count: number
  settled_count: number
  overdue_count: number
}

export interface ReceivablesResponse {
  receivables: ReceivableItem[]
  summary: ReceivableSummary
}

export interface InsightsResponse {
  year: number
  month: string
  base_currency: string
  annual: {
    income_minor: number
    expense_minor: number
    net_savings_minor: number
    savings_rate_pct: number
    months: {
      month: string
      month_num: number
      income_minor: number
      expense_minor: number
      net_minor: number
    }[]
    quarters: {
      quarter: string
      quarter_num: number
      income_minor: number
      expense_minor: number
      net_minor: number
      savings_rate_pct: number
    }[]
    top_categories: {
      category_id: string
      name: string
      color: string
      bucket: BucketKey | null
      total_minor: number
      count: number
    }[]
    worth_summary: {
      worth_count: number
      worth_minor: number
      neutral_count: number
      neutral_minor: number
      regret_count: number
      regret_minor: number
    }
  }
  inflation: {
    overall_pct: number
    baseline_months_count: number
    avg_needs_3m_minor: number
    categories: {
      category_id: string
      name: string
      color: string
      bucket: BucketKey | null
      current_minor: number
      baseline_3m_minor: number
      change_pct: number
      tx_avg_current_minor: number
      tx_avg_baseline_minor: number
    }[]
  }
  micro_leaks: {
    threshold_minor: number
    count: number
    total_minor: number
    fee_count: number
    fee_total_minor: number
    meal_equivalent_days: number
    top_categories: {
      category_name: string
      color: string
      count: number
      total_minor: number
    }[]
  }
  subscriptions: {
    monthly_recurring_minor: number
    quarterly_recurring_minor: number
    annual_recurring_minor: number
    price_hikes: {
      id: string
      name: string
      currency: string
      previous_amount_minor: number
      current_amount_minor: number
      change_pct: number
      frequency: string
    }[]
    trials: {
      id: string
      name: string
      currency: string
      amount_minor: number
      trial_ends_at: string
      next_due_date: string
    }[]
  }
}
