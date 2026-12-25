import { useEffect, useState, type FormEvent } from 'react'
import { ShieldCheck, Lock, ArrowLeft, Eye, EyeOff, Users, KeyRound } from 'lucide-react'
import { api } from '../lib/api'
import type { AuthPolicy, User } from '../types'
import { usePreferences } from '../lib/preferences'
import { KasKuLogo } from '../components/KasKuLogo'
import { GlidingTabs } from '../components/ui/GlidingTabs'

function GoogleIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  )
}

interface Props {
  onAdminAuth: (u: User) => void
  onBackLanding: () => void
}

export function AdminLoginPage({ onAdminAuth, onBackLanding }: Props) {
  const { lang, setLang, bi } = usePreferences()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [googleEnabled, setGoogleEnabled] = useState(false)

  useEffect(() => {
    let active = true
    api<AuthPolicy>('/api/auth/policy')
      .then((res) => {
        if (active) setGoogleEnabled(Boolean(res.google_enabled))
      })
      .catch(() => {})

    try {
      const p = new URLSearchParams(window.location.search)
      const oauthErr = p.get('oauth_error')
      if (oauthErr) {
        const msgMap: Record<string, string> = {
          not_admin: bi(
            'Akun Google ini bukan admin terdaftar. Gunakan akun admin utama (ADMIN_EMAIL) atau masuk lewat halaman pengguna biasa.',
            'This Google account is not a registered admin. Use the primary admin account (ADMIN_EMAIL) or sign in via the regular login page.',
          ),
          disabled: bi(
            'Akun ini sedang dinonaktifkan atau Login Google belum aktif.',
            'This account is disabled or Google Sign-In is unavailable.',
          ),
          cancelled: bi('Login Google dibatalkan.', 'Google Sign-In was cancelled.'),
          state_invalid: bi('Sesi login Google kedaluwarsa. Coba lagi.', 'Google Sign-In session expired. Please try again.'),
          unverified_email: bi('Email Google belum terverifikasi.', 'Google email is not verified.'),
          account_conflict: bi('Email ini sudah terhubung dengan akun Google lain.', 'This email is linked to a different Google account.'),
          failed: bi('Gagal masuk dengan Google. Silakan coba lagi.', 'Google Sign-In failed. Please try again.'),
        }
        setErr(msgMap[oauthErr] || msgMap.failed)
        p.delete('oauth_error')
        const qs = p.toString()
        window.history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : ''))
      }
    } catch {
      /* ignore */
    }
    return () => {
      active = false
    }
  }, [bi])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    if (!email.trim() || !password) {
      setErr(bi('Isi email dan password admin.', 'Enter admin email and password.'))
      return
    }
    setBusy(true)
    try {
      const res = await api<{ user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password }),
      })
      if (!res.user.is_admin) {
        await api('/api/auth/logout', { method: 'POST' }).catch(() => {})
        setErr(
          bi(
            'Akun ini bukan admin. Gunakan halaman masuk biasa untuk akses kas pribadi.',
            'This account is not an admin. Use the regular sign-in page for personal finance.',
          ),
        )
        return
      }
      onAdminAuth(res.user)
    } catch (e2: any) {
      setErr(e2?.message || bi('Gagal masuk ke Portal Admin.', 'Failed to sign in to Admin Portal.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-dvh flex items-center justify-center p-4 sm:p-8" style={{ background: 'var(--bg-canvas-gradient)' }}>
      <div className="w-full max-w-[920px] grid grid-cols-1 md:grid-cols-12 rounded-[26px] overflow-hidden border border-[var(--glass-border-outer)] shadow-[var(--shadow-float),var(--glass-highlight)] bg-[var(--glass-overlay-bg)] backdrop-blur-2xl">
        {/* Obsidian Privacy-Guarantee Panel */}
        <div className="md:col-span-5 card-obsidian p-7 sm:p-8 flex flex-col justify-between gap-8">
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center gap-2.5 self-start">
              <KasKuLogo size={32} />
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-white text-[11.5px] font-semibold">
                <ShieldCheck size={14} aria-hidden="true" />
                <span>{bi('Portal Admin v1.2.1', 'Admin Portal v1.2.1')}</span>
              </span>
            </div>
            <div>
              <h1 className="text-[24px] font-bold text-white leading-tight m-0">
                {bi('Kendali Akun Tanpa Intip Kas', 'Manage Accounts, Zero Peeking')}
              </h1>
              <p className="text-[13px] text-[#B6C2CF] mt-2 leading-relaxed">
                {bi(
                  'Dirancang khusus buat satu pemilik server. Kamu bisa bantu reset password, kelola undangan, dan kontrol berbagi Gemini key.',
                  'Built for a single server owner. Reset passwords, manage invites, and toggle Gemini key sharing.',
                )}
              </p>
            </div>
            <ul className="list-none p-0 m-0 space-y-3 text-xs text-[#D5DAE3]">
              <li className="flex items-start gap-2.5">
                <Lock size={15} className="text-[#30D086] shrink-0 mt-0.5" aria-hidden="true" />
                <span>{bi('Saldo, transaksi, anggaran, dan utang user terkunci dari endpoint admin.', 'Balances, transactions, budgets, and debts are completely excluded.')}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Users size={15} className="text-[#30D086] shrink-0 mt-0.5" aria-hidden="true" />
                <span>{bi('Hanya identitas dasar, status aktif/suspend, dan jumlah sesi.', 'Basic identity, active/suspended status, and session count only.')}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <KeyRound size={15} className="text-[#30D086] shrink-0 mt-0.5" aria-hidden="true" />
                <span>{bi('Reset password menghasilkan sandi sementara wajib ganti saat login.', 'Password reset issues a temp password forcing change on next login.')}</span>
              </li>
            </ul>
          </div>

          <button
            type="button"
            onClick={onBackLanding}
            className="inline-flex items-center gap-2 self-start text-xs font-semibold text-[#B6C2CF] hover:text-white bg-transparent border-0 p-0 cursor-pointer"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>{bi('Kembali ke halaman utama', 'Back to landing page')}</span>
          </button>
        </div>

        {/* Admin Login Form */}
        <div className="md:col-span-7 p-7 sm:p-10 flex flex-col justify-center gap-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[22px] font-bold text-[var(--ink-primary)] m-0">
                {bi('Masuk sebagai Admin', 'Sign in as Admin')}
              </h2>
              <p className="text-xs text-[var(--ink-muted)] mt-1">
                {bi('Tanpa OTP. Akses dibatasi rate-limit & cookie HttpOnly.', 'No OTP. Protected with rate-limiting and HttpOnly cookies.')}
              </p>
            </div>
            <GlidingTabs
              variant="compact"
              roleMode="group"
              ariaLabel={bi('Pilih bahasa', 'Select language')}
              value={lang}
              onChange={(id) => setLang(id)}
              items={[
                { id: 'id', label: 'ID' },
                { id: 'en', label: 'EN' },
              ]}
            />
          </div>

          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
            <div>
              <label htmlFor="admin-email" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                Email Admin
              </label>
              <input
                id="admin-email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@sakawi.me"
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="admin-pw" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="admin-pw"
                  type={showPw ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••"
                  className="input-field pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? bi('Sembunyikan password', 'Hide password') : bi('Tampilkan password', 'Show password')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 bg-transparent border-0 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer p-1"
                >
                  {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {err && (
              <div role="alert" className="text-xs font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] px-3.5 py-2.5 rounded-[10px]">
                {err}
              </div>
            )}

            <button type="submit" disabled={busy} className="btn btn-primary w-full min-h-[44px] mt-1">
              {busy ? bi('Memverifikasi...', 'Verifying...') : bi('Buka Portal Admin', 'Open Admin Portal')}
            </button>
          </form>

          {googleEnabled && (
            <div className="flex flex-col gap-3 -mt-2">
              <div className="flex items-center gap-3 text-[11px] font-medium text-[var(--ink-muted)]">
                <span className="h-px flex-1 bg-[var(--border-hairline)]" />
                <span>{bi('atau', 'or')}</span>
                <span className="h-px flex-1 bg-[var(--border-hairline)]" />
              </div>
              <a
                href="/api/auth/google?mode=admin"
                className="btn btn-secondary rounded-full min-h-[44px] w-full gap-2.5 no-underline"
              >
                <GoogleIcon />
                <span>{bi('Masuk Admin dengan Google', 'Sign in as Admin with Google')}</span>
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
