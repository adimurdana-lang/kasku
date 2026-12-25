import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  ShieldCheck,
  Users,
  KeyRound,
  Copy,
  Check,
  RefreshCw,
  LogOut,
  Trash2,
  UserX,
  UserCheck,
  Ticket,
  Sparkles,
  ScrollText,
  Link2,
  Activity,
  Lock,
  Search,
  LayoutDashboard,
} from 'lucide-react'
import type { AdminOverviewResponse, AdminUserRow, InviteCodeItem, User } from '../types'
import { api } from '../lib/api'
import { usePreferences } from '../lib/preferences'
import { useToast } from '../lib/toast'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { ToggleSwitch } from '../components/ui/ToggleSwitch'
import { GlidingTabs } from '../components/ui/GlidingTabs'
import { AnimatedNumber } from '../components/ui/AnimatedMoney'
import { useSlideDirection } from '../lib/useSlideDirection'

interface Props {
  user: User
  onGeminiUpdated: () => void
}

type AdminSection = 'overview' | 'users' | 'invites' | 'audit'
type UserFilter = 'all' | 'active' | 'disabled'

function formatUnix(ts: number, lang: 'id' | 'en'): string {
  return new Date(ts * 1000).toLocaleString(lang === 'en' ? 'en-US' : 'id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function getAuditBadge(action: string): { label: string; cls: string } {
  const a = action.toLowerCase()
  if (a.includes('invite')) return { label: 'INVITE', cls: 'bg-[var(--accent-cobalt-soft)] text-[var(--accent-cobalt)]' }
  if (a.includes('gemini')) return { label: 'GEMINI', cls: 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]' }
  if (a.includes('reset') || a.includes('password')) return { label: 'RESET', cls: 'bg-[var(--warn-bg)] text-[var(--warn-text)]' }
  if (a.includes('delete') || a.includes('revoke') || a.includes('disable')) {
    return { label: 'SECURITY', cls: 'bg-[var(--neg-bg)] text-[var(--neg-text)]' }
  }
  return { label: 'ADMIN', cls: 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)]' }
}

function getInitials(name: string, email: string): string {
  const src = (name || email || 'U').trim()
  const parts = src.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  return src.slice(0, 2).toUpperCase()
}

export function AdminPage({ user, onGeminiUpdated }: Props) {
  const { lang, bi } = usePreferences()
  const toast = useToast()
  const [data, setData] = useState<AdminOverviewResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [tempPwInfo, setTempPwInfo] = useState<{ email: string; pw: string } | null>(null)
  const [copiedKey, setCopiedKey] = useState('')
  const [section, setSection] = useState<AdminSection>('overview')
  const sectionIdx = section === 'overview' ? 0 : section === 'users' ? 1 : section === 'invites' ? 2 : 3
  const sectionSlideCls = useSlideDirection(sectionIdx)

  // Users search & filter
  const [userSearch, setUserSearch] = useState('')
  const [userFilter, setUserFilter] = useState<UserFilter>('all')

  // Audit search
  const [auditSearch, setAuditSearch] = useState('')

  // Invite form
  const [invLabel, setInvLabel] = useState('')
  const [invMaxUses, setInvMaxUses] = useState('1')
  const [invDays, setInvDays] = useState('7')
  const [invBusy, setInvBusy] = useState(false)

  // Confirm delete & reset password
  const [confirmUser, setConfirmUser] = useState<AdminUserRow | null>(null)
  const [confirmBusy, setConfirmBusy] = useState(false)
  const [confirmResetUser, setConfirmResetUser] = useState<AdminUserRow | null>(null)
  const [resetBusy, setResetBusy] = useState(false)

  const load = useCallback(async (manual = false) => {
    setErr('')
    setLoading(true)
    try {
      const res = await api<AdminOverviewResponse>('/api/admin/overview')
      setData(res)
      if (manual) {
        toast.info(bi('Data admin diperbarui.', 'Admin data refreshed.'))
      }
    } catch (e: any) {
      setErr(e?.message || bi('Gagal memuat data Portal Admin.', 'Failed to load Admin Portal.'))
    } finally {
      setLoading(false)
    }
  }, [bi, toast])

  useEffect(() => {
    load()
  }, [load])

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      toast.success(bi('Disalin ke clipboard.', 'Copied to clipboard.'))
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? '' : prev)), 1800)
    } catch {
      toast.error(bi('Gagal menyalin otomatis.', 'Clipboard copy failed.'))
    }
  }

  const handleToggleGeminiSharing = async (enabled: boolean) => {
    try {
      await api('/api/admin/gemini-sharing', {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      })
      toast.success(
        enabled
          ? bi('Berbagi Gemini API key aktif untuk user terdaftar.', 'Gemini key sharing enabled for invited users.')
          : bi('Berbagi Gemini API key dimatikan.', 'Gemini key sharing disabled.'),
      )
      onGeminiUpdated()
      load()
    } catch (e: any) {
      toast.error(e?.message || bi('Gagal mengubah status berbagi Gemini key.', 'Failed to toggle Gemini sharing.'))
    }
  }

  const handleResetPwConfirm = async () => {
    if (!confirmResetUser) return
    setResetBusy(true)
    try {
      const res = await api<{ temporary_password: string; email: string }>(
        `/api/admin/users/${confirmResetUser.id}/reset-password`,
        { method: 'POST' },
      )
      setTempPwInfo({ email: res.email, pw: res.temporary_password })
      toast.success(bi(`Password sementara dibuat untuk ${res.email}.`, `Temp password created for ${res.email}.`))
      setConfirmResetUser(null)
      load()
    } catch (e: any) {
      toast.error(e?.message || bi('Gagal reset password.', 'Failed to reset password.'))
    } finally {
      setResetBusy(false)
    }
  }

  const handleToggleStatus = async (target: AdminUserRow) => {
    const nextDisabled = !target.is_disabled
    try {
      await api(`/api/admin/users/${target.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ is_disabled: nextDisabled }),
      })
      toast.success(
        nextDisabled
          ? bi(`Akun ${target.email} dinonaktifkan.`, `Account ${target.email} suspended.`)
          : bi(`Akun ${target.email} diaktifkan kembali.`, `Account ${target.email} reactivated.`),
      )
      load()
    } catch (e: any) {
      toast.error(e?.message || bi('Gagal mengubah status akun.', 'Failed to update status.'))
    }
  }

  const handleRevokeSessions = async (target: AdminUserRow) => {
    try {
      const res = await api<{ revoked_sessions: number }>(
        `/api/admin/users/${target.id}/revoke-sessions`,
        { method: 'POST' },
      )
      toast.success(
        bi(
          `${res.revoked_sessions} sesi milik ${target.email} dihentikan.`,
          `Revoked ${res.revoked_sessions} session(s) for ${target.email}.`,
        ),
      )
      load()
    } catch (e: any) {
      toast.error(e?.message || bi('Gagal menghentikan sesi.', 'Failed to revoke sessions.'))
    }
  }

  const handleDeleteUser = async () => {
    if (!confirmUser) return
    setConfirmBusy(true)
    try {
      await api(`/api/admin/users/${confirmUser.id}`, { method: 'DELETE' })
      toast.success(bi(`Akun ${confirmUser.email} dihapus permanen.`, `Account ${confirmUser.email} deleted.`))
      setConfirmUser(null)
      load()
    } catch (e: any) {
      toast.error(e?.message || bi('Gagal menghapus akun.', 'Failed to delete user.'))
    } finally {
      setConfirmBusy(false)
    }
  }

  const handleRegMode = async (mode: string) => {
    try {
      await api('/api/auth/registration-mode', {
        method: 'PATCH',
        body: JSON.stringify({ mode }),
      })
      toast.success(bi('Mode pendaftaran diperbarui.', 'Registration mode updated.'))
      load()
    } catch (e: any) {
      toast.error(e?.message || bi('Gagal mengubah mode pendaftaran.', 'Failed to update registration mode.'))
    }
  }

  const handleCreateInvite = async (e: FormEvent) => {
    e.preventDefault()
    setInvBusy(true)
    try {
      const res = await api<{ invite: InviteCodeItem }>('/api/auth/invites', {
        method: 'POST',
        body: JSON.stringify({
          label: invLabel.trim(),
          max_uses: Math.max(1, Number(invMaxUses) || 1),
          expires_in_days: Number(invDays) > 0 ? Number(invDays) : undefined,
        }),
      })
      setInvLabel('')
      toast.success(bi(`Kode undangan ${res.invite.code} siap dipakai.`, `Invite code ${res.invite.code} created.`))
      load()
    } catch (e: any) {
      toast.error(e?.message || bi('Gagal membuat kode undangan.', 'Failed to create invite code.'))
    } finally {
      setInvBusy(false)
    }
  }

  const handleRevokeInvite = async (id: string) => {
    try {
      await api(`/api/auth/invites/${id}`, { method: 'DELETE' })
      toast.info(bi('Kode undangan dicabut.', 'Invite code revoked.'))
      load()
    } catch (e: any) {
      toast.error(e?.message || bi('Gagal mencabut undangan.', 'Failed to revoke invite.'))
    }
  }

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase()
    return (data?.users || []).filter((u) => {
      if (userFilter === 'active' && u.is_disabled) return false
      if (userFilter === 'disabled' && !u.is_disabled) return false
      if (!q) return true
      return u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
    })
  }, [data?.users, userSearch, userFilter])

  const filteredLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase()
    return (data?.audit_logs || []).filter((l) => {
      if (!q) return true
      return l.detail.toLowerCase().includes(q) || l.action.toLowerCase().includes(q)
    })
  }, [data?.audit_logs, auditSearch])

  const totalUsers = data?.stats.total_users ?? 0
  const activeUsers = data?.stats.active_users ?? 0
  const activeRatio = totalUsers > 0 ? Math.round((activeUsers / totalUsers) * 100) : 0
  const regMode = data?.registration_mode || 'open'
  const regModeLabel =
    regMode === 'invite_only'
      ? bi('Undangan Saja', 'Invite Only')
      : regMode === 'closed'
      ? bi('Tutup', 'Closed')
      : bi('Terbuka', 'Open')

  if (!user.is_admin) {
    return (
      <div className="surface-card p-8 text-center text-sm text-[var(--neg-text)]">
        {bi('Halaman ini khusus untuk admin tunggal server KasKu.', 'This page is reserved for the KasKu server admin.')}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      {/* v3 Alif Frosted Glass Command Hero */}
      <section
        data-tour="admin-header"
        className="surface-card relative overflow-hidden p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-75"
          style={{
            background:
              'radial-gradient(ellipse 52% 90% at 95% 0%, rgba(46,195,124,0.16) 0%, transparent 65%), radial-gradient(ellipse 42% 80% at 5% 100%, rgba(14,116,144,0.12) 0%, transparent 65%)',
          }}
        />
        <div className="relative z-10 flex items-start gap-3.5 min-w-0">
          <span className="w-11 h-11 rounded-[14px] bg-[var(--accent-primary-soft)] border border-[var(--accent-primary-border)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
            <ShieldCheck size={22} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[19px] sm:text-[21px] font-bold tracking-[-0.025em] text-[var(--ink-primary)] m-0">
                {bi('Portal Admin Server', 'Admin Server Portal')}
              </h2>
              <span className="text-[10.5px] font-bold font-mono-num px-2 py-0.5 rounded-full bg-[var(--accent-cobalt-soft)] text-[var(--accent-cobalt)] border border-[var(--accent-cobalt-border)]">
                v1.2.1
              </span>
              <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--pos-bg)] text-[var(--pos-text)] border border-[var(--pos-border)]">
                <Lock size={11} aria-hidden="true" />
                <span>{bi('Zero-Knowledge Kas', 'Zero-Knowledge Ledger')}</span>
              </span>
            </div>
            <p className="text-[12.5px] text-[var(--ink-secondary)] mt-1.5 mb-0 leading-relaxed max-w-[640px]">
              {bi(
                'Pusat kontrol akun, undangan privat, reset sandi sementara, dan berbagi Gemini API. Seluruh saldo, transaksi, anggaran, dan utang pengguna terkunci penuh dari portal ini.',
                'Control hub for accounts, private invites, temp password resets, and shared Gemini AI. All user balances, transactions, budgets, and debts stay strictly isolated.',
              )}
            </p>
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[11.5px] font-semibold text-[var(--ink-primary)]">
            <Ticket size={13} className="text-[var(--accent-primary)]" aria-hidden="true" />
            <span>{regModeLabel}</span>
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-[11.5px] font-semibold ${
              data?.share_admin_gemini_key
                ? 'bg-[var(--pos-bg)] border-[var(--pos-border)] text-[var(--pos-text)]'
                : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--ink-secondary)]'
            }`}
          >
            <Sparkles size={13} aria-hidden="true" />
            <span>{data?.share_admin_gemini_key ? bi('AI Dibagikan', 'AI Shared') : bi('AI Privat', 'AI Private')}</span>
          </span>
          <button
            type="button"
            onClick={() => load(true)}
            disabled={loading}
            className="btn btn-secondary rounded-full min-h-[38px] px-4 text-xs"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
            <span>{bi('Muat Ulang', 'Reload')}</span>
          </button>
        </div>
      </section>

      {err && (
        <div role="alert" className="text-sm font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] border border-[var(--neg-border)] px-4 py-3 rounded-[14px]">
          {err}
        </div>
      )}

      {/* One-time Reset Password Display */}
      {tempPwInfo && (
        <section className="kasku-popover-enter rounded-[16px] bg-[var(--warn-bg)] border border-[var(--warn-border)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-bold text-[var(--warn-text)]">
              {bi(`Password sementara untuk ${tempPwInfo.email} (salin sekarang)`, `Temp password for ${tempPwInfo.email} (copy now)`)}
            </div>
            <div className="font-mono-num text-[17px] font-bold text-[var(--ink-primary)] mt-1 select-all">
              {tempPwInfo.pw}
            </div>
            <div className="text-[11px] text-[var(--ink-secondary)] mt-0.5">
              {bi('User otomatis diminta ganti password begitu masuk kembali.', 'User will be forced to set a new password right after signing in.')}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              className="btn btn-primary rounded-full min-h-[36px] text-xs px-4"
              onClick={() => copyText('temp-pw', tempPwInfo.pw)}
            >
              {copiedKey === 'temp-pw' ? <Check size={14} /> : <Copy size={14} />}
              <span>{copiedKey === 'temp-pw' ? bi('Disalin', 'Copied') : bi('Salin', 'Copy')}</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary rounded-full min-h-[36px] text-xs px-3.5"
              onClick={() => setTempPwInfo(null)}
            >
              {bi('Tutup', 'Dismiss')}
            </button>
          </div>
        </section>
      )}

      {/* 4 Elevated v3 KPI Bento Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        {[
          {
            label: bi('Total Akun', 'Total Accounts'),
            val: totalUsers,
            sub: bi('Terdaftar di server', 'Registered on server'),
            Icon: Users,
            tone: 'bg-[var(--accent-cobalt-soft)] text-[var(--accent-cobalt)]',
          },
          {
            label: bi('Akun Aktif', 'Active Accounts'),
            val: activeUsers,
            sub: `${activeRatio}% ${bi('beroperasi normal', 'active ratio')}`,
            Icon: UserCheck,
            tone: 'bg-[var(--pos-bg)] text-[var(--pos-text)]',
            progress: activeRatio,
          },
          {
            label: bi('Sesi Online', 'Active Sessions'),
            val: data?.stats.active_sessions ?? 0,
            sub: bi('Perangkat sedang masuk', 'Signed-in devices'),
            Icon: Activity,
            tone: 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]',
          },
          {
            label: bi('Undangan Aktif', 'Active Invites'),
            val: data?.stats.active_invites ?? 0,
            sub: regModeLabel,
            Icon: Ticket,
            tone: 'bg-[var(--warn-bg)] text-[var(--warn-text)]',
          },
        ].map((st) => (
          <div key={st.label} className="surface-card p-4 sm:p-5 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <span className="text-[12px] font-medium text-[var(--ink-secondary)]">{st.label}</span>
              <span className={`w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0 ${st.tone}`}>
                <st.Icon size={16} aria-hidden="true" />
              </span>
            </div>
            <div>
              {loading && !data ? (
                <div className="kasku-skeleton h-8 w-14 rounded-[10px]" aria-busy="true" />
              ) : (
                <div className="text-[26px] sm:text-[28px] font-bold font-mono-num text-[var(--ink-primary)] leading-none">
                  <AnimatedNumber value={st.val} />
                </div>
              )}
              {st.progress !== undefined ? (
                <div className="flex flex-col gap-1 mt-2">
                  <div className="h-[5px] rounded-full bg-[var(--bar-track-bg)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#2EC37C] transition-[width] duration-300"
                      style={{ width: `${st.progress}%` }}
                    />
                  </div>
                  <span className="text-[11px] text-[var(--ink-muted)]">{st.sub}</span>
                </div>
              ) : (
                <div className="text-[11px] text-[var(--ink-muted)] mt-1.5">{st.sub}</div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Gliding Command Center Section Switcher */}
      <div className="flex items-start">
        <GlidingTabs
          variant="finstack"
          fullWidthMobile
          enableArrowShortcut
          ariaLabel={bi('Bagian Portal Admin', 'Admin Portal sections')}
          value={section}
          onChange={(id) => setSection(id)}
          items={[
            {
              id: 'overview',
              label: bi('Ringkasan & AI', 'Overview & AI'),
              shortLabel: bi('Ringkas', 'Home'),
              icon: <LayoutDashboard size={14} aria-hidden="true" />,
            },
            {
              id: 'users',
              label: bi('Akun Terdaftar', 'Users'),
              shortLabel: bi('Akun', 'Users'),
              icon: <Users size={14} aria-hidden="true" />,
              badge: (
                <span
                  className={`text-[10.5px] font-bold font-mono-num px-1.5 py-0.5 rounded-full leading-none ${
                    section === 'users'
                      ? 'bg-[var(--nav-active-chip-bg)] text-[var(--nav-active-text)]'
                      : 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)]'
                  }`}
                >
                  {data?.users.length ?? 0}
                </span>
              ),
            },
            {
              id: 'invites',
              label: bi('Undangan Privat', 'Private Invites'),
              shortLabel: bi('Undang', 'Invites'),
              icon: <Ticket size={14} aria-hidden="true" />,
              badge: (
                <span
                  className={`text-[10.5px] font-bold font-mono-num px-1.5 py-0.5 rounded-full leading-none ${
                    section === 'invites'
                      ? 'bg-[var(--nav-active-chip-bg)] text-[var(--nav-active-text)]'
                      : 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)]'
                  }`}
                >
                  {data?.stats.active_invites ?? 0}
                </span>
              ),
            },
            {
              id: 'audit',
              label: bi('Log Audit', 'Audit Log'),
              shortLabel: bi('Audit', 'Logs'),
              icon: <ScrollText size={14} aria-hidden="true" />,
            },
          ]}
        />
      </div>

      {/* SECTION 1: Overview & AI Sharing */}
      {section === 'overview' && (
        <div key="overview" className={`${sectionSlideCls} grid grid-cols-1 lg:grid-cols-12 gap-5 items-start`}>
          <div className="lg:col-span-7 flex flex-col gap-5">
            {/* Shared Gemini Key Control */}
            <section
              data-tour="admin-gemini"
              className="surface-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3">
                <span className="w-10 h-10 rounded-[12px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                  <Sparkles size={19} aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-[15.5px] font-bold text-[var(--ink-primary)] m-0">
                    {bi('Bagikan Gemini API Key Admin', 'Share Admin Gemini API Key')}
                  </h3>
                  <p className="text-xs text-[var(--ink-secondary)] mt-1 mb-0 leading-relaxed">
                    {data?.admin_has_gemini_key
                      ? bi(
                          'User terdaftar yang belum memasang API key pribadi otomatis memakai key admin dari sisi server (key mentah tetap tersembunyi).',
                          'Invited users without their own key automatically use the server-side admin key (raw key never exposed).',
                        )
                      : bi(
                          'Simpan dulu Gemini API key di halaman Pengaturan > Asisten AI agar bisa dibagikan ke user lain.',
                          'Save your Gemini API key in Settings > AI Assistant first to enable sharing.',
                        )}
                  </p>
                </div>
              </div>
              <div className="shrink-0">
                <ToggleSwitch
                  id="admin-share-gemini"
                  checked={Boolean(data?.share_admin_gemini_key)}
                  onChange={handleToggleGeminiSharing}
                  label={data?.share_admin_gemini_key ? bi('Aktif', 'On') : bi('Nonaktif', 'Off')}
                />
              </div>
            </section>

            {/* Zero-Knowledge Isolation Matrix */}
            <section className="surface-card p-5 sm:p-6 flex flex-col gap-4">
              <div className="flex items-center gap-2">
                <ShieldCheck size={17} className="text-[var(--accent-primary)]" aria-hidden="true" />
                <h3 className="text-[15.5px] font-bold text-[var(--ink-primary)] m-0">
                  {bi('Jaminan Isolasi Privasi Admin', 'Admin Privacy Isolation Guarantee')}
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-[16px] bg-[var(--pos-bg)] border border-[var(--pos-border)] p-4 flex flex-col gap-1.5 text-xs">
                  <span className="font-bold text-[var(--pos-text)]">{bi('Diizinkan di Portal Admin', 'Allowed in Admin Portal')}</span>
                  <ul className="list-disc pl-4 m-0 space-y-1 text-[var(--ink-primary)]">
                    <li>{bi('Nama, email, status aktif/nonaktif', 'Name, email, active/suspended status')}</li>
                    <li>{bi('Jumlah sesi login aktif & cabut sesi', 'Active session count & revoke')}</li>
                    <li>{bi('Kode undangan & reset sandi sementara', 'Invite codes & temp password reset')}</li>
                    <li>{bi('Toggle berbagi Gemini API server-side', 'Server-side Gemini sharing toggle')}</li>
                  </ul>
                </div>
                <div className="rounded-[16px] bg-[var(--neg-bg)] border border-[var(--neg-border)] p-4 flex flex-col gap-1.5 text-xs">
                  <span className="font-bold text-[var(--neg-text)]">{bi('Terkunci Penuh (Tanpa Akses)', 'Strictly Isolated (No Access)')}</span>
                  <ul className="list-disc pl-4 m-0 space-y-1 text-[var(--ink-primary)]">
                    <li>{bi('Saldo dompet & total kekayaan user', 'Wallet balances & net worth')}</li>
                    <li>{bi('Riwayat transaksi & catatan belanja', 'Transaction ledger & notes')}</li>
                    <li>{bi('Batas pos anggaran & target tabungan', 'Budget limits & savings jars')}</li>
                    <li>{bi('Catatan utang, PayLater & piutang', 'Debts, PayLater & IOUs')}</li>
                  </ul>
                </div>
              </div>
            </section>
          </div>

          {/* Recent Audit Snapshot */}
          <section className="lg:col-span-5 surface-card p-5 sm:p-6 flex flex-col gap-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ScrollText size={17} className="text-[var(--accent-primary)]" aria-hidden="true" />
                <h3 className="text-[15.5px] font-bold text-[var(--ink-primary)] m-0">
                  {bi('Aktivitas Terbaru', 'Recent Activity')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSection('audit')}
                className="text-xs font-semibold text-[var(--accent-primary)] hover:underline bg-transparent border-0 p-0 cursor-pointer"
              >
                {bi('Lihat semua →', 'View all →')}
              </button>
            </div>
            <ul className="list-none p-0 m-0 space-y-2">
              {(data?.audit_logs || []).length === 0 ? (
                <li className="text-xs text-[var(--ink-muted)] py-4 text-center rounded-[12px] bg-[var(--bg-canvas)] border border-dashed border-[var(--border-hairline)]">
                  {bi('Belum ada catatan tindakan admin.', 'No admin actions logged yet.')}
                </li>
              ) : (
                (data?.audit_logs || []).slice(0, 5).map((log) => {
                  const badge = getAuditBadge(log.action)
                  return (
                    <li key={log.id} className="rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-3 text-xs flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${badge.cls}`}>{badge.label}</span>
                        <span className="text-[10.5px] font-mono-num text-[var(--ink-muted)]">{formatUnix(log.created_at, lang)}</span>
                      </div>
                      <div className="font-semibold text-[var(--ink-primary)]">{log.detail}</div>
                    </li>
                  )
                })
              )}
            </ul>
          </section>
        </div>
      )}

      {/* SECTION 2: Registered Users */}
      {section === 'users' && (
        <section key="users" data-tour="admin-users" className={`${sectionSlideCls} surface-card p-5 sm:p-6 flex flex-col gap-4`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users size={17} className="text-[var(--accent-primary)]" aria-hidden="true" />
              <h3 className="text-[15.5px] font-bold text-[var(--ink-primary)] m-0">
                {bi('Daftar Akun Terdaftar', 'Registered Users')} ({filteredUsers.length})
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
              <div className="relative flex-1 sm:flex-initial sm:w-[220px]">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] pointer-events-none" aria-hidden="true" />
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder={bi('Cari nama / email...', 'Search name / email...')}
                  className="input-field min-h-[36px] py-1.5 pl-9 pr-3 text-xs"
                />
              </div>
              <GlidingTabs
                variant="seg"
                roleMode="group"
                ariaLabel={bi('Filter status akun', 'Filter user status')}
                value={userFilter}
                onChange={(id) => setUserFilter(id)}
                items={[
                  { id: 'all', label: bi('Semua', 'All') },
                  { id: 'active', label: bi('Aktif', 'Active') },
                  { id: 'disabled', label: bi('Nonaktif', 'Off') },
                ]}
              />
            </div>
          </div>

          <div className="tx-table-wrap" tabIndex={0} role="region" aria-label={bi('Daftar akun terdaftar', 'Registered users list')}>
            <table className="tx-table">
              <thead>
                <tr>
                  <th>{bi('Nama / Email', 'Name / Email')}</th>
                  <th>{bi('Status', 'Status')}</th>
                  <th>{bi('Sesi', 'Sessions')}</th>
                  <th>{bi('Dibuat', 'Created')}</th>
                  <th className="text-right">{bi('Aksi', 'Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-xs text-[var(--ink-muted)]">
                      {bi('Tidak ada akun yang cocok dengan filter.', 'No accounts match your filter.')}
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => (
                    <tr key={u.id}>
                      <td data-label={bi('Nama / Email', 'Name / Email')}>
                        <div className="flex items-center gap-2.5">
                          <span className="w-8 h-8 rounded-[10px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] text-[11px] font-bold flex items-center justify-center shrink-0">
                            {getInitials(u.name, u.email)}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-semibold text-[var(--ink-primary)]">
                              <span className="truncate">{u.name}</span>
                              {u.is_admin && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] shrink-0">
                                  Admin
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-[var(--ink-muted)] truncate">{u.email}</div>
                          </div>
                        </div>
                      </td>
                      <td data-label="Status">
                        <div className="flex flex-wrap gap-1.5">
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                              u.is_disabled
                                ? 'bg-[var(--neg-bg)] text-[var(--neg-text)]'
                                : 'bg-[var(--pos-bg)] text-[var(--pos-text)]'
                            }`}
                          >
                            {u.is_disabled ? bi('Nonaktif', 'Suspended') : bi('Aktif', 'Active')}
                          </span>
                          {u.must_change_password && (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--warn-bg)] text-[var(--warn-text)]">
                              {bi('Wajib ganti PW', 'PW reset')}
                            </span>
                          )}
                        </div>
                      </td>
                      <td data-label={bi('Sesi', 'Sessions')} className="font-mono-num text-xs font-semibold text-[var(--ink-secondary)]">
                        {u.active_sessions_count}
                      </td>
                      <td data-label={bi('Dibuat', 'Created')} className="text-xs text-[var(--ink-muted)] whitespace-nowrap">
                        {formatUnix(u.created_at, lang)}
                      </td>
                      <td data-label={bi('Aksi', 'Actions')} className="text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          {!u.is_admin && (
                            <>
                              <button
                                type="button"
                                onClick={() => setConfirmResetUser(u)}
                                title={bi('Reset password sementara', 'Issue temp password')}
                                aria-label={bi(`Reset password ${u.email}`, `Reset password for ${u.email}`)}
                                className="btn btn-ghost btn-icon min-h-[38px] w-[38px] sm:min-h-[34px] sm:w-[34px]"
                              >
                                <KeyRound size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleStatus(u)}
                                title={u.is_disabled ? bi('Aktifkan kembali', 'Reactivate') : bi('Nonaktifkan akun', 'Suspend account')}
                                aria-label={u.is_disabled ? bi(`Aktifkan ${u.email}`, `Activate ${u.email}`) : bi(`Nonaktifkan ${u.email}`, `Suspend ${u.email}`)}
                                className="btn btn-ghost btn-icon min-h-[38px] w-[38px] sm:min-h-[34px] sm:w-[34px]"
                              >
                                {u.is_disabled ? <UserCheck size={15} className="text-[var(--pos-text)]" /> : <UserX size={15} className="text-[var(--warn-text)]" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRevokeSessions(u)}
                                title={bi('Keluarkan semua sesi', 'Revoke all sessions')}
                                aria-label={bi(`Hentikan sesi ${u.email}`, `Revoke sessions for ${u.email}`)}
                                className="btn btn-ghost btn-icon min-h-[38px] w-[38px] sm:min-h-[34px] sm:w-[34px]"
                              >
                                <LogOut size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmUser(u)}
                                title={bi('Hapus akun permanen', 'Delete account')}
                                aria-label={bi(`Hapus akun ${u.email}`, `Delete account ${u.email}`)}
                                className="btn btn-ghost btn-icon min-h-[38px] w-[38px] sm:min-h-[34px] sm:w-[34px] text-[var(--neg-text)]"
                              >
                                <Trash2 size={15} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* SECTION 3: Registration Mode & Private Invites */}
      {section === 'invites' && (
        <section key="invites" data-tour="admin-invites" className={`${sectionSlideCls} surface-card p-5 sm:p-6 flex flex-col gap-5`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Ticket size={17} className="text-[var(--accent-primary)]" aria-hidden="true" />
              <h3 className="text-[15.5px] font-bold text-[var(--ink-primary)] m-0">
                {bi('Mode Daftar & Kode Undangan', 'Signup Mode & Invites')}
              </h3>
            </div>
            <div className={data?.env_locked ? 'opacity-60 pointer-events-none' : ''}>
              <GlidingTabs
                variant="seg"
                roleMode="group"
                ariaLabel={bi('Mode pendaftaran', 'Registration mode')}
                value={regMode}
                onChange={(id) => handleRegMode(id)}
                items={[
                  { id: 'open', label: bi('Terbuka', 'Open') },
                  { id: 'invite_only', label: bi('Undangan Saja', 'Invite Only'), shortLabel: bi('Undangan', 'Invite') },
                  { id: 'closed', label: bi('Tutup', 'Closed') },
                ]}
              />
            </div>
          </div>

          {/* Connected 3-Step Flow */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            {[
              { n: '01', t: bi('Mode Undangan', 'Invite Mode'), d: bi('Orang asing otomatis ditolak daftar tanpa kode.', 'Strangers cannot self-register without a code.') },
              { n: '02', t: bi('Buat & Salin Link', 'Create & Share Link'), d: bi('Klik Salin Link biar kode otomatis terisi.', 'Copy Link prefills the signup invite code.') },
              { n: '03', t: bi('User Daftar & Pakai', 'User Joins & Uses'), d: bi('Langsung masuk setup awal dengan privasi penuh.', 'Starts 4-step setup with isolated ledger.') },
            ].map((s) => (
              <div key={s.n} className="rounded-[14px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-3.5 flex flex-col gap-1">
                <span className="text-[10.5px] font-mono-num font-bold text-[var(--accent-primary)]">{s.n}</span>
                <strong className="text-[var(--ink-primary)]">{s.t}</strong>
                <span className="text-[11px] text-[var(--ink-secondary)] leading-relaxed">{s.d}</span>
              </div>
            ))}
          </div>

          <form onSubmit={handleCreateInvite} noValidate className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              value={invLabel}
              onChange={(e) => setInvLabel(e.target.value)}
              placeholder={bi('Label (mis. teman dekat)', 'Label (e.g. close friend)')}
              className="input-field sm:col-span-5 min-h-[40px] text-xs"
            />
            <input
              type="number"
              min={1}
              max={50}
              value={invMaxUses}
              onChange={(e) => setInvMaxUses(e.target.value)}
              aria-label={bi('Maks pemakaian', 'Max uses')}
              placeholder={bi('Maks pakai', 'Max uses')}
              className="input-field sm:col-span-2 min-h-[40px] text-xs font-mono-num"
            />
            <input
              type="number"
              min={1}
              max={365}
              value={invDays}
              onChange={(e) => setInvDays(e.target.value)}
              aria-label={bi('Masa berlaku hari', 'Valid days')}
              placeholder={bi('Hari aktif', 'Days')}
              className="input-field sm:col-span-2 min-h-[40px] text-xs font-mono-num"
            />
            <button type="submit" disabled={invBusy} className="btn btn-primary rounded-full sm:col-span-3 min-h-[40px] text-xs">
              {invBusy ? '...' : bi('Buat Kode', 'Create Code')}
            </button>
          </form>

          <ul className="list-none p-0 m-0 space-y-2.5">
            {(data?.invites || []).length === 0 ? (
              <li className="py-6 text-xs text-[var(--ink-muted)] text-center rounded-[14px] bg-[var(--bg-canvas)] border border-dashed border-[var(--border-hairline)]">
                {bi('Belum ada kode undangan dibuat.', 'No invite codes yet.')}
              </li>
            ) : (
              (data?.invites || []).slice(0, 20).map((inv) => {
                const revoked = Boolean(inv.revoked_at)
                const exhausted = inv.uses_count >= inv.max_uses
                const expired = Boolean(inv.expires_at && inv.expires_at < Math.floor(Date.now() / 1000))
                const statusBadge = revoked
                  ? { label: bi('Dicabut', 'Revoked'), cls: 'bg-[var(--neg-bg)] text-[var(--neg-text)]' }
                  : expired
                  ? { label: bi('Kedaluwarsa', 'Expired'), cls: 'bg-[var(--warn-bg)] text-[var(--warn-text)]' }
                  : exhausted
                  ? { label: bi('Habis', 'Used up'), cls: 'bg-[var(--bg-subtle)] text-[var(--ink-muted)]' }
                  : { label: bi('Aktif', 'Active'), cls: 'bg-[var(--pos-bg)] text-[var(--pos-text)]' }
                const inviteUrl = `${window.location.origin}/register?invite=${encodeURIComponent(inv.code)}`
                const usePct = Math.min(100, Math.round((inv.uses_count / Math.max(1, inv.max_uses)) * 100))
                return (
                  <li key={inv.id} className="rounded-[14px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="font-mono-num font-bold text-[var(--ink-primary)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-2.5 py-0.5 rounded-[7px]">
                          {inv.code}
                        </code>
                        <span className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-full ${statusBadge.cls}`}>
                          {statusBadge.label}
                        </span>
                        <span className="text-[11px] text-[var(--ink-muted)]">
                          {inv.label || bi('Tanpa label', 'No label')}
                          {inv.expires_at ? ` · ${bi('s/d', 'exp')} ${formatUnix(inv.expires_at, lang)}` : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5 max-w-[260px]">
                        <div className="flex-1 h-[5px] rounded-full bg-[var(--bar-track-bg)] overflow-hidden">
                          <div className="h-full rounded-full bg-[var(--accent-primary)] transition-[width] duration-300" style={{ width: `${usePct}%` }} />
                        </div>
                        <span className="text-[10.5px] font-mono-num font-semibold text-[var(--ink-secondary)] shrink-0">
                          {inv.uses_count}/{inv.max_uses}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {!revoked && !exhausted && !expired && (
                        <button
                          type="button"
                          onClick={() => copyText(`link-${inv.id}`, inviteUrl)}
                          className="btn btn-secondary rounded-full min-h-[32px] px-3 text-[11px] gap-1"
                          title={bi('Salin link daftar langsung', 'Copy direct signup link')}
                          aria-label={bi('Salin link undangan', 'Copy invite link')}
                        >
                          {copiedKey === `link-${inv.id}` ? <Check size={13} /> : <Link2 size={13} />}
                          <span>{bi('Salin Link', 'Copy Link')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => copyText(inv.id, inv.code)}
                        className="btn btn-ghost btn-icon min-h-[32px] w-[32px]"
                        title={bi('Salin kode saja', 'Copy code only')}
                        aria-label={bi('Salin kode', 'Copy code')}
                      >
                        {copiedKey === inv.id ? <Check size={14} /> : <Copy size={14} />}
                      </button>
                      {!revoked && (
                        <button
                          type="button"
                          onClick={() => handleRevokeInvite(inv.id)}
                          className="btn btn-ghost btn-icon min-h-[32px] w-[32px] text-[var(--neg-text)]"
                          aria-label={bi('Cabut kode', 'Revoke code')}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </li>
                )
              })
            )}
          </ul>
        </section>
      )}

      {/* SECTION 4: Audit Log Timeline */}
      {section === 'audit' && (
        <section key="audit" className={`${sectionSlideCls} surface-card p-5 sm:p-6 flex flex-col gap-4`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ScrollText size={17} className="text-[var(--accent-primary)]" aria-hidden="true" />
              <h3 className="text-[15.5px] font-bold text-[var(--ink-primary)] m-0">
                {bi('Log Aktivitas Admin', 'Admin Audit Log')} ({filteredLogs.length})
              </h3>
            </div>
            <div className="relative w-full sm:w-[240px]">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] pointer-events-none" aria-hidden="true" />
              <input
                type="search"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder={bi('Cari aksi atau detail...', 'Search action or detail...')}
                className="input-field min-h-[36px] py-1.5 pl-9 pr-3 text-xs"
              />
            </div>
          </div>
          <ul className="list-none p-0 m-0 space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
            {filteredLogs.length === 0 ? (
              <li className="text-xs text-[var(--ink-muted)] py-6 text-center rounded-[14px] bg-[var(--bg-canvas)] border border-dashed border-[var(--border-hairline)]">
                {bi('Belum ada catatan tindakan admin.', 'No admin actions logged yet.')}
              </li>
            ) : (
              filteredLogs.map((log) => {
                const badge = getAuditBadge(log.action)
                return (
                  <li key={log.id} className="rounded-[14px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-3.5 text-xs flex flex-col gap-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${badge.cls}`}>{badge.label}</span>
                        <code className="text-[11px] font-mono-num text-[var(--ink-muted)]">{log.action}</code>
                      </div>
                      <span className="text-[11px] font-mono-num text-[var(--ink-muted)]">{formatUnix(log.created_at, lang)}</span>
                    </div>
                    <div className="font-semibold text-[var(--ink-primary)] text-[13px]">{log.detail}</div>
                  </li>
                )
              })
            )}
          </ul>
        </section>
      )}

      <ConfirmDialog
        open={Boolean(confirmResetUser)}
        title={bi('Reset password akun ini?', 'Reset this account password?')}
        description={bi(
          `Password lama ${confirmResetUser?.email || ''} akan langsung diganti dengan sandi sementara baru dan semua sesinya dikeluarkan. User wajib mengganti password saat masuk berikutnya.`,
          `The current password for ${confirmResetUser?.email || ''} will be replaced with a new temporary password and all sessions revoked. User must change password on next sign-in.`,
        )}
        confirmLabel={bi('Ya, Buat Sandi Sementara', 'Yes, Issue Temp Password')}
        busy={resetBusy}
        onConfirm={handleResetPwConfirm}
        onCancel={() => setConfirmResetUser(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmUser)}
        title={bi('Hapus akun permanen?', 'Delete account permanently?')}
        description={bi(
          `Akun ${confirmUser?.email || ''} beserta seluruh datanya akan dihapus permanen. Tindakan ini tidak bisa dibatalkan.`,
          `Account ${confirmUser?.email || ''} and all its data will be permanently deleted.`,
        )}
        confirmLabel={bi('Hapus Permanen', 'Delete Permanently')}
        busy={confirmBusy}
        onConfirm={handleDeleteUser}
        onCancel={() => setConfirmUser(null)}
      />
    </div>
  )
}
