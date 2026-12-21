import { useCallback, useEffect, useState, type FormEvent } from 'react'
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
} from 'lucide-react'
import type { AdminOverviewResponse, AdminUserRow, InviteCodeItem, User } from '../types'
import { api } from '../lib/api'
import { usePreferences } from '../lib/preferences'
import { useToast } from '../lib/toast'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { CustomSelect } from '../components/ui/CustomSelect'
import { ToggleSwitch } from '../components/ui/ToggleSwitch'

interface Props {
  user: User
  onGeminiUpdated: () => void
}

function formatUnix(ts: number, lang: 'id' | 'en'): string {
  return new Date(ts * 1000).toLocaleString(lang === 'en' ? 'en-US' : 'id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function AdminPage({ user, onGeminiUpdated }: Props) {
  const { lang, bi } = usePreferences()
  const toast = useToast()
  const [data, setData] = useState<AdminOverviewResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [tempPwInfo, setTempPwInfo] = useState<{ email: string; pw: string } | null>(null)
  const [copiedKey, setCopiedKey] = useState('')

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

  if (!user.is_admin) {
    return (
      <div className="surface-card p-8 text-center text-sm text-[var(--neg-text)]">
        {bi('Halaman ini khusus untuk admin tunggal server KasKu.', 'This page is reserved for the KasKu server admin.')}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Privacy Shield Header */}
      <section data-tour="admin-header" className="card-obsidian rounded-[18px] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-[12px] hero-glass flex items-center justify-center text-[#30D086] shrink-0">
            <ShieldCheck size={20} aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[17px] font-bold text-white m-0">
                {bi('Portal Admin Server', 'Admin Server Portal')}
              </h2>
              <span className="text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full bg-[#16A34A]/25 text-[#86EFAC] border border-[#16A34A]/40">
                {bi('Privasi User Terjaga', 'User Privacy Protected')}
              </span>
            </div>
            <p className="text-xs text-[#B6C2CF] mt-1 leading-relaxed">
              {bi(
                'Kelola akun terdaftar, buat link undangan privat, reset password sementara, dan bagikan Gemini AI. Data keuangan tiap user (saldo, transaksi, anggaran, utang) terkunci penuh dan tidak bisa diintip dari sini.',
                'Manage user accounts, invite links, temp password resets, and Gemini AI sharing. Every user financial record (balances, transactions, budgets, debts) stays completely hidden.',
              )}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => load(true)}
          disabled={loading}
          title={bi(
            'Ambil ulang daftar akun, sesi aktif, kode undangan, dan log terbaru',
            'Fetch the latest accounts, active sessions, invite codes, and audit logs',
          )}
          className="h-9 px-4 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold border border-white/15 inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
          <span>{bi('Muat Ulang Data', 'Reload Data')}</span>
        </button>
      </section>

      {err && (
        <div role="alert" className="text-sm font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] px-4 py-3 rounded-[10px]">
          {err}
        </div>
      )}

      {/* One-time Reset Password Display */}
      {tempPwInfo && (
        <section className="kasku-popover-enter rounded-[14px] bg-[var(--warn-bg)] border border-[var(--warn-border)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-bold text-[var(--warn-text)]">
              {bi(`Password sementara untuk ${tempPwInfo.email} (salin sekarang)`, `Temp password for ${tempPwInfo.email} (copy now)`)}
            </div>
            <div className="font-mono-num text-[16px] font-bold text-[var(--ink-primary)] mt-1 select-all">
              {tempPwInfo.pw}
            </div>
            <div className="text-[11px] text-[var(--ink-secondary)] mt-0.5">
              {bi('User otomatis diminta ganti password begitu masuk kembali.', 'User will be forced to set a new password right after signing in.')}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              className="btn btn-primary rounded-full min-h-[36px] text-xs px-3.5"
              onClick={() => copyText('temp-pw', tempPwInfo.pw)}
            >
              {copiedKey === 'temp-pw' ? <Check size={14} /> : <Copy size={14} />}
              <span>{copiedKey === 'temp-pw' ? bi('Disalin', 'Copied') : bi('Salin', 'Copy')}</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary rounded-full min-h-[36px] text-xs px-3"
              onClick={() => setTempPwInfo(null)}
            >
              {bi('Tutup', 'Dismiss')}
            </button>
          </div>
        </section>
      )}

      {/* 4 Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: bi('Total Akun', 'Total Accounts'), val: data?.stats.total_users ?? 0, Icon: Users },
          { label: bi('Akun Aktif', 'Active Accounts'), val: data?.stats.active_users ?? 0, Icon: UserCheck },
          { label: bi('Sesi Online', 'Active Sessions'), val: data?.stats.active_sessions ?? 0, Icon: Activity },
          { label: bi('Undangan Aktif', 'Active Invites'), val: data?.stats.active_invites ?? 0, Icon: Ticket },
        ].map((st) => (
          <div key={st.label} className="surface-card p-5 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-medium text-[var(--ink-muted)]">{st.label}</div>
              <div className="text-[26px] font-semibold font-mono-num text-[var(--ink-primary)] mt-1">
                {st.val}
              </div>
            </div>
            <span className="w-8 h-8 rounded-[9px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <st.Icon size={16} aria-hidden="true" />
            </span>
          </div>
        ))}
      </div>

      {/* Shared Gemini Key Control */}
      <section data-tour="admin-gemini" className="surface-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="w-9 h-9 rounded-[10px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
            <Sparkles size={18} aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-[15px] font-bold text-[var(--ink-primary)] m-0">
              {bi('Bagikan Gemini API Key Admin', 'Share Admin Gemini API Key')}
            </h3>
            <p className="text-xs text-[var(--ink-secondary)] mt-0.5 leading-relaxed">
              {data?.admin_has_gemini_key
                ? bi(
                    'User terdaftar yang belum memasang API key pribadi akan otomatis memakai key admin dari sisi server (key mentah tetap tersembunyi).',
                    'Invited users without their own key use the admin server-side key automatically (raw key never exposed).',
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

      {/* Registered Users Table */}
      <section data-tour="admin-users" className="surface-card p-5 sm:p-6 flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <Users size={17} className="text-[var(--accent-primary)]" aria-hidden="true" />
          <h3 className="text-[15.5px] font-bold text-[var(--ink-primary)] m-0">
            {bi('Daftar Akun Terdaftar', 'Registered Users')} ({data?.users.length ?? 0})
          </h3>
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
              {(data?.users || []).map((u) => (
                <tr key={u.id}>
                  <td data-label={bi('Nama / Email', 'Name / Email')}>
                    <div className="flex items-center gap-2 font-semibold text-[var(--ink-primary)]">
                      <span>{u.name}</span>
                      {u.is_admin && (
                        <span className="text-[10.5px] px-1.5 py-0.5 rounded bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                          Admin
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[var(--ink-muted)]">{u.email}</div>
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
                  <td data-label={bi('Sesi', 'Sessions')} className="font-mono-num text-xs text-[var(--ink-secondary)]">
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
                            className="btn btn-ghost btn-icon min-h-[40px] w-[40px] sm:min-h-[34px] sm:w-[34px]"
                          >
                            <KeyRound size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(u)}
                            title={u.is_disabled ? bi('Aktifkan kembali', 'Reactivate') : bi('Nonaktifkan akun', 'Suspend account')}
                            aria-label={u.is_disabled ? bi(`Aktifkan ${u.email}`, `Activate ${u.email}`) : bi(`Nonaktifkan ${u.email}`, `Suspend ${u.email}`)}
                            className="btn btn-ghost btn-icon min-h-[40px] w-[40px] sm:min-h-[34px] sm:w-[34px]"
                          >
                            {u.is_disabled ? <UserCheck size={15} className="text-[var(--pos-text)]" /> : <UserX size={15} className="text-[var(--warn-text)]" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRevokeSessions(u)}
                            title={bi('Keluarkan semua sesi', 'Revoke all sessions')}
                            aria-label={bi(`Hentikan sesi ${u.email}`, `Revoke sessions for ${u.email}`)}
                            className="btn btn-ghost btn-icon min-h-[40px] w-[40px] sm:min-h-[34px] sm:w-[34px]"
                          >
                            <LogOut size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmUser(u)}
                            title={bi('Hapus akun permanen', 'Delete account')}
                            aria-label={bi(`Hapus akun ${u.email}`, `Delete account ${u.email}`)}
                            className="btn btn-ghost btn-icon min-h-[40px] w-[40px] sm:min-h-[34px] sm:w-[34px] text-[var(--neg-text)]"
                          >
                            <Trash2 size={15} />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Invites & Audit Log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <section data-tour="admin-invites" className="lg:col-span-7 surface-card p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Ticket size={17} className="text-[var(--accent-primary)]" aria-hidden="true" />
              <h3 className="text-[15.5px] font-bold text-[var(--ink-primary)] m-0">
                {bi('Mode Daftar & Kode Undangan', 'Signup Mode & Invites')}
              </h3>
            </div>
            <div className="w-[170px]">
              <CustomSelect
                value={data?.registration_mode || 'open'}
                onChange={handleRegMode}
                disabled={Boolean(data?.env_locked)}
                ariaLabel={bi('Mode pendaftaran', 'Registration mode')}
                options={[
                  { value: 'open', label: bi('Terbuka', 'Open') },
                  { value: 'invite_only', label: bi('Undangan Saja', 'Invite Only') },
                  { value: 'closed', label: bi('Tutup', 'Closed') },
                ]}
              />
            </div>
          </div>

          {/* 3-Step Invite Flow Guide for Admin */}
          <div className="rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-3.5 flex flex-col gap-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-[var(--ink-primary)]">
                {bi('Alur Undangan Privat (3 Langkah)', 'Private Invite Flow (3 Steps)')}
              </span>
              {data?.registration_mode !== 'invite_only' && !data?.env_locked && (
                <button
                  type="button"
                  onClick={() => handleRegMode('invite_only')}
                  className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] border-0 cursor-pointer hover:opacity-85"
                >
                  {bi('Aktifkan Undangan Saja', 'Switch to Invite Only')}
                </button>
              )}
            </div>
            <ol className="grid grid-cols-1 sm:grid-cols-3 gap-2 list-none p-0 m-0 text-[11px] text-[var(--ink-secondary)]">
              <li className="rounded-[9px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-2.5 py-2">
                <strong className="text-[var(--ink-primary)]">1. {bi('Mode Undangan', 'Invite Mode')}</strong>
                <div className="mt-0.5">{bi('Orang asing otomatis ditolak daftar.', 'Strangers cannot self-register.')}</div>
              </li>
              <li className="rounded-[9px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-2.5 py-2">
                <strong className="text-[var(--ink-primary)]">2. {bi('Buat & Salin Link', 'Create & Share Link')}</strong>
                <div className="mt-0.5">{bi('Klik ikon link biar kode langsung terisi.', 'Click link icon to prefill the code.')}</div>
              </li>
              <li className="rounded-[9px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-2.5 py-2">
                <strong className="text-[var(--ink-primary)]">3. {bi('User Daftar', 'User Joins')}</strong>
                <div className="mt-0.5">{bi('Langsung setup 4 langkah & pakai.', 'Auto 4-step setup on first login.')}</div>
              </li>
            </ol>
          </div>

          <form onSubmit={handleCreateInvite} noValidate className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              value={invLabel}
              onChange={(e) => setInvLabel(e.target.value)}
              placeholder={bi('Label (mis. teman dekat)', 'Label (e.g. close friend)')}
              className="input-field sm:col-span-5 min-h-[38px] text-xs"
            />
            <input
              type="number"
              min={1}
              max={50}
              value={invMaxUses}
              onChange={(e) => setInvMaxUses(e.target.value)}
              aria-label={bi('Maks pemakaian', 'Max uses')}
              className="input-field sm:col-span-2 min-h-[38px] text-xs font-mono-num"
            />
            <input
              type="number"
              min={1}
              max={365}
              value={invDays}
              onChange={(e) => setInvDays(e.target.value)}
              aria-label={bi('Masa berlaku hari', 'Valid days')}
              className="input-field sm:col-span-2 min-h-[38px] text-xs font-mono-num"
            />
            <button type="submit" disabled={invBusy} className="btn btn-primary sm:col-span-3 min-h-[38px] text-xs">
              {invBusy ? '...' : bi('Buat Kode', 'Create')}
            </button>
          </form>

          <ul className="list-none p-0 m-0 divide-y divide-[var(--border-hairline)]">
            {(data?.invites || []).length === 0 ? (
              <li className="py-4 text-xs text-[var(--ink-muted)] text-center">
                {bi('Belum ada kode undangan dibuat.', 'No invite codes yet.')}
              </li>
            ) : (
              (data?.invites || []).slice(0, 12).map((inv) => {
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
                return (
                  <li key={inv.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="font-mono-num font-bold text-[var(--ink-primary)] bg-[var(--bg-subtle)] px-2 py-0.5 rounded">
                          {inv.code}
                        </code>
                        <span className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-full ${statusBadge.cls}`}>
                          {statusBadge.label}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                        {inv.label || bi('Tanpa label', 'No label')} · {inv.uses_count}/{inv.max_uses}
                        {inv.expires_at ? ` · ${bi('s/d', 'exp')} ${formatUnix(inv.expires_at, lang)}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {!revoked && !exhausted && !expired && (
                        <button
                          type="button"
                          onClick={() => copyText(`link-${inv.id}`, inviteUrl)}
                          className="btn btn-secondary min-h-[30px] px-2.5 text-[11px] gap-1"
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

        <section className="lg:col-span-5 surface-card p-5 sm:p-6 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <ScrollText size={17} className="text-[var(--accent-primary)]" aria-hidden="true" />
            <h3 className="text-[15.5px] font-bold text-[var(--ink-primary)] m-0">
              {bi('Log Aktivitas Admin', 'Admin Audit Log')}
            </h3>
          </div>
          <ul className="list-none p-0 m-0 space-y-2 max-h-[320px] overflow-y-auto">
            {(data?.audit_logs || []).length === 0 ? (
              <li className="text-xs text-[var(--ink-muted)] py-3">
                {bi('Belum ada catatan tindakan admin.', 'No admin actions logged yet.')}
              </li>
            ) : (
              (data?.audit_logs || []).map((log) => (
                <li key={log.id} className="rounded-[10px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-3 text-xs">
                  <div className="font-semibold text-[var(--ink-primary)]">{log.detail}</div>
                  <div className="text-[11px] text-[var(--ink-muted)] mt-0.5 font-mono-num">
                    {log.action} · {formatUnix(log.created_at, lang)}
                  </div>
                </li>
              ))
            )}
          </ul>
        </section>
      </div>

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
