import { useEffect, useState, type FormEvent } from 'react'
import { Eye, EyeOff, ArrowLeft, ShieldCheck, Lock, Ticket, Loader2 } from 'lucide-react'
import { api } from '../lib/api'
import { usePreferences } from '../lib/preferences'
import { CustomSelect } from '../components/ui/CustomSelect'
import { PasswordStrengthMeter, evaluatePassword } from '../components/ui/PasswordStrengthMeter'
import { KasKuLogo } from '../components/KasKuLogo'
import type { AuthPolicy, User } from '../types'

interface Props {
  initialEmail?: string
  initialInviteCode?: string
  onAuth: (user: User) => void
  onGoLanding: () => void
  onGoLogin: () => void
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

export function RegisterPage({ initialEmail = '', initialInviteCode = '', onAuth, onGoLanding, onGoLogin }: Props) {
  const { lang, setLang, bi } = usePreferences()
  const [policy, setPolicy] = useState<AuthPolicy | null>(null)
  const [policyLoading, setPolicyLoading] = useState(true)

  const [name, setName] = useState('')
  const [email, setEmail] = useState(initialEmail)
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [baseCurrency, setBaseCurrency] = useState('IDR')
  const [inviteCode, setInviteCode] = useState(() => {
    try {
      const p = new URLSearchParams(window.location.search)
      return (p.get('invite') || initialInviteCode || '').trim().toUpperCase()
    } catch {
      return initialInviteCode.trim().toUpperCase()
    }
  })
  const [fromInviteLink] = useState(() => {
    try {
      const p = new URLSearchParams(window.location.search)
      return Boolean((p.get('invite') || '').trim())
    } catch {
      return false
    }
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [touchedInvite, setTouchedInvite] = useState(false)
  const [touchedEmail, setTouchedEmail] = useState(false)
  const [touchedName, setTouchedName] = useState(false)
  const [touchedPw, setTouchedPw] = useState(false)
  const [errorSeq, setErrorSeq] = useState(0)
  const emailTrim = email.trim()
  const isClosed = policy?.registration_mode === 'closed'
  const needsInvite = policy?.registration_mode === 'invite_only'
  const inviteHintError =
    needsInvite && (touchedInvite || submitted) && !inviteCode.trim()
      ? bi('Kode undangan wajib diisi.', 'Invite code is required.')
      : ''
  const emailHintError =
    ((touchedEmail && emailTrim.length > 0) || submitted) && (!emailTrim.includes('@') || !emailTrim.includes('.'))
      ? bi('Format email belum lengkap (contoh: nama@gmail.com).', 'Incomplete email format (e.g. you@gmail.com).')
      : ''
  const nameHintError =
    (touchedName || submitted) && name.trim().length === 0
      ? bi('Nama wajib diisi.', 'Name is required.')
      : ''
  const pwHintError =
    ((touchedPw && password.length > 0) || submitted) && !evaluatePassword(password).isStrongEnough
      ? bi('Minimal 10 karakter dengan kombinasi 3 jenis huruf/angka/simbol.', 'At least 10 chars combining 3 character types.')
      : ''

  useEffect(() => {
    let active = true
    api<AuthPolicy>('/api/auth/policy')
      .then((res) => {
        if (active) setPolicy(res)
      })
      .catch(() => {
        if (active) setPolicy({ registration_mode: 'open', password_min_length: 10, require_classes: 3 })
      })
      .finally(() => {
        if (active) setPolicyLoading(false)
      })
    try {
      const p = new URLSearchParams(window.location.search)
      const oauthErr = p.get('oauth_error')
      if (oauthErr) {
        const msgMap: Record<string, string> = {
          invite_required: bi('Isi kode undangan dulu sebelum klik Daftar dengan Google.', 'Enter your invite code before clicking Continue with Google.'),
          invite_invalid: bi('Kode undangan tidak valid, sudah dipakai, atau kedaluwarsa.', 'Invite code is invalid, exhausted, or expired.'),
          closed: bi('Pendaftaran sedang ditutup oleh pemilik server.', 'Registration is closed by the server owner.'),
          disabled: bi('Akun dinonaktifkan atau Login Google belum aktif.', 'Account is disabled or Google Sign-In is unavailable.'),
          cancelled: bi('Pendaftaran dengan Google dibatalkan.', 'Google sign-up was cancelled.'),
          failed: bi('Gagal mendaftar dengan Google. Silakan coba lagi.', 'Google sign-up failed. Please try again.'),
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

  const handleGoogleRegister = () => {
    setError('')
    if (needsInvite && !inviteCode.trim()) {
      setSubmitted(true)
      setTouchedInvite(true)
      setErrorSeq((n) => n + 1)
      setError(bi('Isi kode undangan dulu sebelum klik Daftar dengan Google.', 'Enter your invite code first before continuing with Google.'))
      document.getElementById('reg-invite')?.focus()
      return
    }
    const qs = new URLSearchParams({
      mode: 'register',
      currency: baseCurrency,
    })
    if (inviteCode.trim()) qs.set('invite', inviteCode.trim().toUpperCase())
    window.location.href = `/api/auth/google?${qs.toString()}`
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setSubmitted(true)
    if (needsInvite && !inviteCode.trim()) {
      setTouchedInvite(true)
      setErrorSeq((n) => n + 1)
      setError(bi('Kode undangan wajib diisi untuk server privat ini.', 'An invite code is required for this private server.'))
      document.getElementById('reg-invite')?.focus()
      return
    }
    if (!name.trim()) {
      setTouchedName(true)
      setErrorSeq((n) => n + 1)
      setError(bi('Isi nama panggilanmu dulu.', 'Please enter your name first.'))
      document.getElementById('reg-name')?.focus()
      return
    }
    const trimmedEmail = email.trim()
    if (!trimmedEmail || !trimmedEmail.includes('@') || !trimmedEmail.includes('.')) {
      setTouchedEmail(true)
      setErrorSeq((n) => n + 1)
      setError(bi('Masukkan alamat email yang valid.', 'Please enter a valid email address.'))
      document.getElementById('reg-email')?.focus()
      return
    }
    if (!evaluatePassword(password).isStrongEnough) {
      setTouchedPw(true)
      setErrorSeq((n) => n + 1)
      setError(
        bi(
          'Password minimal 10 karakter dengan kombinasi minimal 3 jenis: huruf besar, huruf kecil, angka, atau simbol.',
          'Password must be 10+ characters combining at least 3 of: uppercase, lowercase, number, or symbol.',
        ),
      )
      document.getElementById('reg-password')?.focus()
      return
    }
    setLoading(true)
    try {
      const res = await api<{ user: User }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          email: trimmedEmail,
          password,
          base_currency: baseCurrency,
          invite_code: needsInvite ? inviteCode.trim().toUpperCase() : undefined,
        }),
      })
      onAuth(res.user)
    } catch (err: any) {
      setErrorSeq((n) => n + 1)
      setError(err?.message || bi('Gagal membuat akun.', 'Failed to create account.'))
    } finally {
      setLoading(false)
    }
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

      {/* Main Centered Register Card */}
      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-10">
        <div className="kasku-page-enter w-full max-w-[460px] flex flex-col gap-5">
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
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h1 className="text-[24px] font-bold tracking-[-0.025em] text-[var(--ink-primary)]">
                  {bi('Buat akun KasKu', 'Create your account')}
                </h1>
                {needsInvite && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                    <Ticket size={12} aria-hidden="true" />
                    {bi('Khusus Undangan', 'Invite Only')}
                  </span>
                )}
              </div>
              <p className="text-[13.5px] text-[var(--ink-secondary)] leading-relaxed">
                {bi(
                  'Habis daftar, kamu akan langsung dipandu beberapa langkah singkat biar budget langsung sesuai kondisimu.',
                  'After signing up, a quick setup tailors your envelopes and bills automatically.',
                )}
              </p>
            </div>

            {policyLoading ? (
              <div className="py-6 text-center text-sm text-[var(--ink-muted)]">
                {bi('Memeriksa status pendaftaran...', 'Checking registration policy...')}
              </div>
            ) : isClosed ? (
              <div className="flex flex-col gap-4 py-2">
                <div className="rounded-[12px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-4 flex flex-col gap-1.5">
                  <div className="text-sm font-bold text-[var(--ink-primary)]">
                    {bi('Pendaftaran sedang ditutup', 'Registration is closed')}
                  </div>
                  <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                    {bi(
                      'Server KasKu ini berjalan dalam mode privat. Hubungi pemilik server kalau kamu perlu akses.',
                      'This KasKu server is running in private mode. Contact the server owner for access.',
                    )}
                  </p>
                </div>
                <button type="button" onClick={onGoLogin} className="btn btn-primary rounded-full min-h-[44px] w-full">
                  {bi('Ke Halaman Masuk', 'Go to Sign In')}
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
                {needsInvite && (
                  <div>
                    <label htmlFor="reg-invite" className="block text-xs font-semibold text-[var(--accent-primary)] mb-2">
                      {bi('Kode Undangan', 'Invite Code')}
                    </label>
                    <input
                      id="reg-invite"
                      type="text"
                      autoComplete="off"
                      value={inviteCode}
                      aria-invalid={Boolean(inviteHintError)}
                      aria-describedby={inviteHintError ? 'reg-invite-error' : undefined}
                      onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                      onBlur={() => setTouchedInvite(true)}
                      placeholder="KASKU-XXXX-XXXX"
                      className={`input-field font-mono-num uppercase tracking-wider ${inviteHintError ? '!border-[var(--neg-bar)]' : ''}`}
                    />
                    {inviteHintError && (
                      <p id="reg-invite-error" key={`inv-${inviteHintError}`} className="kasku-field-error text-[11px] font-medium text-[var(--neg-text)] mt-1 leading-snug">{inviteHintError}</p>
                    )}
                    {fromInviteLink && inviteCode && (
                      <div className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--pos-text)] bg-[var(--pos-bg)] px-2.5 py-0.5 rounded-full">
                        {bi('Kode terisi otomatis dari link undangan', 'Code prefilled from invite link')}
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="reg-name" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">
                      {bi('Nama Panggilan', 'Name')}
                    </label>
                    <input
                      id="reg-name"
                      type="text"
                      autoComplete="name"
                      autoFocus
                      value={name}
                      aria-invalid={Boolean(nameHintError)}
                      aria-describedby={nameHintError ? 'reg-name-error' : undefined}
                      onChange={(e) => setName(e.target.value)}
                      onBlur={() => setTouchedName(true)}
                      placeholder={bi('Nama tampilan', 'Display name')}
                      className={`input-field ${nameHintError ? '!border-[var(--neg-bar)]' : ''}`}
                    />
                    {nameHintError && (
                      <p id="reg-name-error" key={`name-${nameHintError}`} className="kasku-field-error text-[11px] font-medium text-[var(--neg-text)] mt-1 leading-snug">{nameHintError}</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="reg-cur" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">
                      {bi('Mata Uang Utama', 'Base Currency')}
                    </label>
                    <CustomSelect
                      id="reg-cur"
                      value={baseCurrency}
                      onChange={setBaseCurrency}
                      ariaLabel={bi('Mata Uang Utama', 'Base Currency')}
                      options={[
                        { value: 'IDR', label: 'IDR · Rupiah' },
                        { value: 'USD', label: 'USD · US Dollar' },
                        { value: 'SGD', label: 'SGD · SGD' },
                        { value: 'EUR', label: 'EUR · Euro' },
                      ]}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-email" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">
                    Email
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    aria-invalid={Boolean(emailHintError)}
                    aria-describedby={emailHintError ? 'reg-email-error' : undefined}
                    onChange={(e) => setEmail(e.target.value)}
                    onBlur={() => setTouchedEmail(true)}
                    placeholder={bi('nama@email.com', 'you@example.com')}
                    className={`input-field ${emailHintError ? '!border-[var(--neg-bar)]' : ''}`}
                  />
                  {emailHintError && (
                    <p id="reg-email-error" key={`email-${emailHintError}`} className="kasku-field-error text-[11px] font-medium text-[var(--neg-text)] mt-1 leading-snug">{emailHintError}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="reg-password" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="reg-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={password}
                      aria-invalid={Boolean(pwHintError)}
                      aria-describedby={pwHintError ? 'reg-pw-error' : undefined}
                      onChange={(e) => setPassword(e.target.value)}
                      onBlur={() => setTouchedPw(true)}
                      placeholder={bi('Minimal 10 karakter kombinasi', '10+ mixed characters')}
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
                    <p id="reg-pw-error" key={`pw-${pwHintError}`} className="kasku-field-error text-[11px] font-medium text-[var(--neg-text)] mt-1 leading-snug">{pwHintError}</p>
                  )}
                  <PasswordStrengthMeter password={password} />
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
                      <span>{bi('Membuat akun...', 'Creating account...')}</span>
                    </>
                  ) : (
                    bi('Daftar & Mulai Setup', 'Sign Up & Setup')
                  )}
                </button>

                {policy?.google_enabled && (
                  <div className="flex flex-col gap-3 pt-1">
                    <div className="flex items-center gap-3 text-[11px] font-medium text-[var(--ink-muted)]">
                      <span className="h-px flex-1 bg-[var(--border-hairline)]" />
                      <span>{bi('atau', 'or')}</span>
                      <span className="h-px flex-1 bg-[var(--border-hairline)]" />
                    </div>
                    <button
                      type="button"
                      onClick={handleGoogleRegister}
                      className="btn btn-secondary rounded-full min-h-[44px] w-full gap-2.5"
                    >
                      <GoogleIcon />
                      <span>{bi('Daftar dengan Google', 'Continue with Google')}</span>
                    </button>
                  </div>
                )}
              </form>
            )}

            <div className="text-center text-[13px] text-[var(--ink-secondary)]">
              {bi('Sudah punya akun?', 'Already have an account?')}{' '}
              <button
                type="button"
                onClick={onGoLogin}
                className="font-semibold text-[var(--accent-primary)] hover:underline bg-transparent border-0 p-0 cursor-pointer"
              >
                {bi('Masuk di sini', 'Sign in')}
              </button>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[11.5px] text-[var(--ink-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <Lock size={12} aria-hidden="true" /> {bi('Sandi Terlindungi', 'Protected Password')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck size={12} aria-hidden="true" /> {bi('Tanpa OTP Ribet', 'No SMS OTP Needed')}
            </span>
            <span>{bi('Data Privat Terpisah', 'Private Isolated Data')}</span>
          </div>
        </div>
      </main>
    </div>
  )
}
