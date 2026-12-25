import { useEffect, useState, type FormEvent } from 'react'
import { Eye, EyeOff, ArrowLeft, ShieldCheck, Lock, KeyRound, Loader2 } from 'lucide-react'
import { api } from '../lib/api'
import { usePreferences } from '../lib/preferences'
import { KasKuLogo } from '../components/KasKuLogo'
import type { AuthPolicy, User } from '../types'

interface Props {
  onAuth: (user: User) => void
  onGoLanding: () => void
  onGoRegister: () => void
}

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

export function LoginPage({ onAuth, onGoLanding, onGoRegister }: Props) {
  const { lang, setLang, bi } = usePreferences()
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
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
          invite_required: bi('Akun Google ini belum terdaftar di KasKu. Minta kode undangan dari admin lalu daftar dulu.', 'This Google account is not registered yet. Ask the admin for an invite code and sign up first.'),
          invite_invalid: bi('Kode undangan tidak valid, sudah dipakai, atau kedaluwarsa.', 'Invite code is invalid, exhausted, or expired.'),
          closed: bi('Pendaftaran sedang ditutup oleh pemilik server.', 'Registration is currently closed by the server owner.'),
          disabled: bi('Akun ini sedang dinonaktifkan atau Login Google belum aktif.', 'This account is disabled or Google Sign-In is unavailable.'),
          cancelled: bi('Login Google dibatalkan.', 'Google Sign-In was cancelled.'),
          state_invalid: bi('Sesi login Google kedaluwarsa. Coba lagi.', 'Google Sign-In session expired. Please try again.'),
          unverified_email: bi('Email Google belum terverifikasi.', 'Google email is not verified.'),
          account_conflict: bi('Email ini sudah terhubung dengan akun Google lain.', 'This email is linked to a different Google account.'),
          failed: bi('Gagal masuk dengan Google. Silakan coba lagi.', 'Google Sign-In failed. Please try again.'),
        }
        setError(msgMap[oauthErr] || msgMap.failed)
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

  const trimmedId = identifier.trim()
  const detectedMode = trimmedId ? (trimmedId.includes('@') ? 'email' : 'username') : null
  const [touchedId, setTouchedId] = useState(false)
  const [touchedPw, setTouchedPw] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [errorSeq, setErrorSeq] = useState(0)
  const idHintError =
    (touchedId && trimmedId.length > 0 && trimmedId.length < 2) ||
    (submitted && trimmedId.length < 2)
      ? bi('Masukkan minimal 2 karakter (username atau email).', 'Enter at least 2 characters (username or email).')
      : ''
  const pwHintError =
    (touchedPw || submitted) && password.length === 0
      ? bi('Password wajib diisi.', 'Password is required.')
      : ''

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setSubmitted(true)
    if (trimmedId.length < 2) {
      setTouchedId(true)
      setErrorSeq((n) => n + 1)
      setError(bi('Masukkan username atau alamat email yang valid.', 'Please enter a valid username or email address.'))
      document.getElementById('login-identifier')?.focus()
      return
    }
    if (!password) {
      setTouchedPw(true)
      setErrorSeq((n) => n + 1)
      setError(bi('Masukkan password akunmu.', 'Please enter your password.'))
      document.getElementById('login-password')?.focus()
      return
    }
    setLoading(true)
    try {
      const res = await api<{ user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: trimmedId, email: trimmedId, password }),
      })
      onAuth(res.user)
    } catch (err: any) {
      setErrorSeq((n) => n + 1)
      setError(err?.message || bi('Username/email atau password tidak sesuai.', 'Invalid username/email or password.'))
    } finally {
      setLoading(false)
    }
  }

  const fillDemo = () => {
    setIdentifier('demo@kasku.local')
    setPassword('kasku123')
    setSubmitted(false)
    setTouchedId(false)
    setTouchedPw(false)
    setError('')
  }

  return (
    <div
      className="min-h-dvh flex flex-col text-[var(--ink-primary)]"
      style={{ background: 'var(--bg-canvas-gradient)' }}
    >
      {/* Top Bar */}
      <header className="w-full px-4 sm:px-8 h-[68px] flex items-center justify-between max-w-[1160px] mx-auto">
        <button
          type="button"
          onClick={onGoLanding}
          className="inline-flex items-center gap-2.5 bg-transparent border-0 p-0 cursor-pointer text-[var(--ink-primary)] hover:opacity-85 transition-opacity"
        >
          <KasKuLogo size={32} />
          <span className="font-bold text-[18px] tracking-[-0.03em]">KasKu</span>
        </button>

        <div className="flex items-center gap-2">
          <div className="seg-group relative rounded-full grid grid-cols-2 p-[3px]" role="group" aria-label={bi('Pilih bahasa', 'Select language')}>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-[3px] left-[3px] w-[calc((100%-6px)/2)] rounded-full bg-[var(--seg-active-bg)] shadow-[0_2px_6px_rgba(17,18,22,0.16)] transition-transform duration-180 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ transform: `translateX(${lang === 'id' ? 0 : 100}%)` }}
            />
            <button
              type="button"
              className={`seg-btn relative z-10 rounded-full px-2.5 !bg-transparent !shadow-none ${lang === 'id' ? '!text-[var(--seg-active-text)]' : ''}`}
              aria-pressed={lang === 'id'}
              onClick={(e) => setLang('id', e)}
            >
              ID
            </button>
            <button
              type="button"
              className={`seg-btn relative z-10 rounded-full px-2.5 !bg-transparent !shadow-none ${lang === 'en' ? '!text-[var(--seg-active-text)]' : ''}`}
              aria-pressed={lang === 'en'}
              onClick={(e) => setLang('en', e)}
            >
              EN
            </button>
          </div>
        </div>
      </header>

      {/* Main Centered Login Card */}
      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className="kasku-page-enter w-full max-w-[440px] flex flex-col gap-5">
          <button
            type="button"
            onClick={onGoLanding}
            className="self-start inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] bg-transparent border-0 p-0 cursor-pointer transition-colors"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>{bi('Kembali ke beranda', 'Back to home')}</span>
          </button>

          <section className="surface-card p-7 sm:p-8 flex flex-col gap-6">
            <div className="flex flex-col gap-1.5">
              <h1 className="text-[24px] font-bold tracking-[-0.025em] text-[var(--ink-primary)]">
                {bi('Masuk ke KasKu', 'Sign in to KasKu')}
              </h1>
              <p className="text-[13.5px] text-[var(--ink-secondary)] leading-relaxed">
                {bi(
                  'Lanjutkan pantau arus kas, pos anggaran, dan asisten keuanganmu.',
                  'Pick up your cashflow, budget envelopes, and personal assistant.',
                )}
              </p>
            </div>

            <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <label htmlFor="login-identifier" className="block text-xs font-semibold text-[var(--ink-secondary)]">
                    {bi('Username / Email', 'Username / Email')}
                  </label>
                  {detectedMode && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[var(--bg-subtle)] text-[var(--ink-secondary)] leading-none">
                      {detectedMode === 'email' ? 'Email' : 'Username'}
                    </span>
                  )}
                </div>
                <input
                  id="login-identifier"
                  type="text"
                  autoComplete="username"
                  autoFocus
                  value={identifier}
                  aria-invalid={Boolean(idHintError)}
                  aria-describedby={idHintError ? 'login-id-error' : undefined}
                  onChange={(e) => setIdentifier(e.target.value)}
                  onBlur={() => setTouchedId(true)}
                  placeholder={bi('username atau nama@gmail.com', 'username or you@gmail.com')}
                  className={`input-field ${idHintError ? '!border-[var(--neg-bar)]' : ''}`}
                />
                {idHintError ? (
                  <p id="login-id-error" key={`id-${idHintError}`} className="kasku-field-error text-[11px] font-medium text-[var(--neg-text)] mt-1.5 leading-snug">{idHintError}</p>
                ) : (
                  <p className="text-[11px] text-[var(--ink-muted)] mt-1.5 leading-snug">
                    {bi(
                      'Bisa pakai username atau email (tanpa @ otomatis cek username lalu @gmail.com).',
                      'Use your username or email (without @ checks username then @gmail.com).',
                    )}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="login-password" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    aria-invalid={Boolean(pwHintError)}
                    aria-describedby={pwHintError ? 'login-pw-error' : undefined}
                    onChange={(e) => setPassword(e.target.value)}
                    onBlur={() => setTouchedPw(true)}
                    placeholder={bi('Masukkan password', 'Enter your password')}
                    className={`input-field pr-11 ${pwHintError ? '!border-[var(--neg-bar)]' : ''}`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? bi('Sembunyikan password', 'Hide password') : bi('Lihat password', 'Show password')}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-[6px] flex items-center justify-center bg-transparent border-0 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                  </button>
                </div>
                {pwHintError && (
                  <p id="login-pw-error" key={`pw-${pwHintError}`} className="kasku-field-error text-[11px] font-medium text-[var(--neg-text)] mt-1.5 leading-snug">{pwHintError}</p>
                )}
              </div>

              {error && (
                <div key={`${errorSeq}-${error}`} role="alert" className="kasku-field-error text-xs font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] border border-[var(--neg-border)] px-3.5 py-2.5 rounded-[10px]">
                  {error}
                </div>
              )}

              {loading && (
                <div className="kasku-shimmer-bar" aria-hidden="true" />
              )}

              <button
                type="submit"
                disabled={loading}
                className="btn btn-primary rounded-full min-h-[44px] w-full mt-1 gap-2"
              >
                {loading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                    <span>{bi('Memeriksa akun...', 'Signing in...')}</span>
                  </>
                ) : (
                  bi('Masuk', 'Sign In')
                )}
              </button>
            </form>

            {googleEnabled && (
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-3 text-[11px] font-medium text-[var(--ink-muted)]">
                  <span className="h-px flex-1 bg-[var(--border-hairline)]" />
                  <span>{bi('atau', 'or')}</span>
                  <span className="h-px flex-1 bg-[var(--border-hairline)]" />
                </div>
                <a
                  href="/api/auth/google?mode=login"
                  className="btn btn-secondary rounded-full min-h-[44px] w-full gap-2.5 no-underline"
                >
                  <GoogleIcon />
                  <span>{bi('Masuk dengan Google', 'Sign in with Google')}</span>
                </a>
              </div>
            )}

            <div className="pt-1 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2">
              <span className="text-[11.5px] text-[var(--ink-muted)]">
                {bi('Mau coba dulu?', 'Want to try first?')}
              </span>
              <button
                type="button"
                onClick={fillDemo}
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] text-[var(--ink-primary)] border border-[var(--border-hairline)] cursor-pointer transition-colors"
              >
                <KeyRound size={12} aria-hidden="true" />
                <span>{bi('Isi akun demo', 'Fill demo account')}</span>
              </button>
            </div>

            <div className="text-center text-[13px] text-[var(--ink-secondary)]">
              {bi('Belum punya akun?', 'New to KasKu?')}{' '}
              <button
                type="button"
                onClick={onGoRegister}
                className="font-semibold text-[var(--accent-primary)] hover:underline bg-transparent border-0 p-0 cursor-pointer"
              >
                {bi('Buat Akun', 'Create Account')}
              </button>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[11.5px] text-[var(--ink-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <Lock size={12} aria-hidden="true" /> {bi('Sandi Terlindungi', 'Protected Password')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck size={12} aria-hidden="true" /> {bi('Sesi Privat', 'Private Session')}
            </span>
            <span>{bi('Tanpa Login Bank', 'No Bank Login')}</span>
          </div>
        </div>
      </main>
    </div>
  )
}
