import { useEffect, useState, type FormEvent } from 'react'
import {
  User as UserIcon,
  ShieldCheck,
  Database,
  Download,
  Upload,
  LogOut,
  Eye,
  EyeOff,
  CheckCircle2,
  Cpu,
  Moon,
  Sun,
  Languages,
  ExternalLink,
  Trash2,
  Copy,
  Plus,
  Sparkles,
  FileJson,
  Rocket,
  KeyRound,
  BookMarked,
  HelpCircle,
  Lock,
  SlidersHorizontal,
  Compass,
  Clock,
  Fuel,
  Monitor,
} from 'lucide-react'
import type { InviteCodeItem, PageRoute, SessionInfo, User } from '../types'
import { api } from '../lib/api'
import { CURRENCIES, toMajorString, toMinor } from '../lib/format'
import {
  FUEL_REGIONS,
  TIMEZONE_OPTIONS,
  getFuelRegion,
  loadRegionalFuelPrices,
  type FuelRegionId,
  type TimeZonePref,
} from '../lib/fuelBali'
import { usePreferences, type ThemeMode } from '../lib/preferences'
import { useToast } from '../lib/toast'
import { GlidingTabs } from '../components/ui/GlidingTabs'
import { useSlideDirection } from '../lib/useSlideDirection'
import { CustomSelect } from '../components/ui/CustomSelect'
import { MoneyInput } from '../components/ui/MoneyInput'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { PasswordStrengthMeter, evaluatePassword } from '../components/ui/PasswordStrengthMeter'
import { KasKuLogo } from '../components/KasKuLogo'

interface Props {
  user: User
  geminiEnabled: boolean
  geminiSource: 'user' | 'env' | 'shared' | 'none'
  geminiKeyHint: string | null
  privacyMode: boolean
  onTogglePrivacy: () => void
  onUserUpdated: (user: User) => void
  onGeminiUpdated: () => void
  onReplayOnboarding: () => void
  onStartTour?: () => void
  onLogout: () => void
  onNavigate: (r: PageRoute) => void
}

type SettingsTab = 'profile' | 'security' | 'data' | 'roadmap'

export function SettingsPage({
  user,
  geminiEnabled,
  geminiSource,
  geminiKeyHint,
  privacyMode,
  onTogglePrivacy,
  onUserUpdated,
  onGeminiUpdated,
  onReplayOnboarding,
  onStartTour,
  onLogout,
  onNavigate,
}: Props) {
  const {
    lang,
    setLang,
    themeMode,
    setThemeMode,
    isDark,
    timeZonePref,
    resolvedTz,
    setTimeZonePref,
    fuelRegion,
    setFuelRegion,
    bi,
  } = usePreferences()
  const activeFuelRegion = getFuelRegion(fuelRegion)
  const activeFuelPrices = loadRegionalFuelPrices(fuelRegion)
  const activeTzOption = TIMEZONE_OPTIONS.find((t) => t.id === timeZonePref) || TIMEZONE_OPTIONS[0]
  const toast = useToast()
  const [tab, setTab] = useState<SettingsTab>('profile')
  const tabIdx = tab === 'profile' ? 0 : tab === 'security' ? 1 : tab === 'data' ? 2 : 3
  const tabSlideCls = useSlideDirection(tabIdx)
  const [name, setName] = useState(user.name)
  const [baseCurrency, setBaseCurrency] = useState(user.base_currency)
  const [threshold, setThreshold] = useState(toMajorString(user.cooling_threshold_minor, user.base_currency))
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [showNewPw, setShowNewPw] = useState(false)
  const [busy, setBusy] = useState(false)
  const [profileMsg, setProfileMsg] = useState('')
  const [profileErr, setProfileErr] = useState('')
  const [secMsg, setSecMsg] = useState('')
  const [secErr, setSecErr] = useState('')
  const [confirmReplay, setConfirmReplay] = useState(false)
  const [confirmLogout, setConfirmLogout] = useState(false)

  // Admin invite & sessions state
  const [sessions, setSessions] = useState<SessionInfo[]>([])
  const [regMode, setRegMode] = useState<'open' | 'invite_only' | 'closed'>('open')
  const [envLocked, setEnvLocked] = useState(false)
  const [invites, setInvites] = useState<InviteCodeItem[]>([])
  const [invLabel, setInvLabel] = useState('')
  const [invMaxUses, setInvMaxUses] = useState('1')
  const [invDays, setInvDays] = useState('7')
  const [invBusy, setInvBusy] = useState(false)

  // Gemini state
  const [geminiInput, setGeminiInput] = useState('')
  const [geminiBusy, setGeminiBusy] = useState(false)
  const [geminiMsg, setGeminiMsg] = useState('')
  const [geminiErr, setGeminiErr] = useState('')

  useEffect(() => {
    setName(user.name)
    setBaseCurrency(user.base_currency)
    setThreshold(toMajorString(user.cooling_threshold_minor, user.base_currency))
  }, [user])

  const loadSecurityData = async () => {
    try {
      const sRes = await api<{ sessions: SessionInfo[] }>('/api/auth/sessions')
      setSessions(sRes.sessions || [])
    } catch {
      /* ignore */
    }
    if (user.is_admin) {
      try {
        const iRes = await api<{
          registration_mode: 'open' | 'invite_only' | 'closed'
          env_locked: boolean
          invites: InviteCodeItem[]
        }>('/api/auth/invites')
        setRegMode(iRes.registration_mode)
        setEnvLocked(iRes.env_locked)
        setInvites(iRes.invites || [])
      } catch {
        /* ignore */
      }
    }
  }

  useEffect(() => {
    if (tab === 'security') {
      loadSecurityData()
    }
  }, [tab, user.is_admin])

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault()
    setProfileMsg('')
    setProfileErr('')
    if (!name.trim()) {
      setProfileErr(bi('Nama tampilan wajib diisi.', 'Display name is required.'))
      return
    }
    setBusy(true)
    try {
      const res = await api<{ user: User }>('/api/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({
          name: name.trim(),
          base_currency: baseCurrency,
          cooling_threshold_minor: toMinor(threshold, baseCurrency),
        }),
      })
      onUserUpdated(res.user)
      setProfileMsg(bi('Pengaturan profil tersimpan.', 'Profile settings saved.'))
      toast.success(bi('Profil & batas tunggu tersimpan.', 'Profile settings saved.'))
    } catch (err: any) {
      setProfileErr(err?.message || bi('Gagal menyimpan pengaturan', 'Failed to save settings'))
    } finally {
      setBusy(false)
    }
  }

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault()
    setSecMsg('')
    setSecErr('')
    if (!currentPassword) {
      setSecErr(bi('Masukkan password saat ini.', 'Enter your current password.'))
      return
    }
    if (!evaluatePassword(newPassword).isStrongEnough) {
      setSecErr(bi('Password baru minimal 10 karakter kombinasi 3 jenis.', 'New password needs 10+ chars across 3 classes.'))
      return
    }
    setBusy(true)
    try {
      const res = await api<{ revoked_sessions: number }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      })
      setCurrentPassword('')
      setNewPassword('')
      setSecMsg(
        bi(
          `Password diperbarui. ${res.revoked_sessions} sesi perangkat lain dikeluarkan.`,
          `Password updated. ${res.revoked_sessions} other sessions signed out.`,
        ),
      )
      toast.success(bi('Password berhasil diubah.', 'Password updated.'))
      loadSecurityData()
    } catch (err: any) {
      setSecErr(err?.message || bi('Gagal mengubah password', 'Failed to change password'))
    } finally {
      setBusy(false)
    }
  }

  const handleLogoutOthers = async () => {
    setSecMsg('')
    setSecErr('')
    setBusy(true)
    try {
      const res = await api<{ revoked_sessions: number }>('/api/auth/logout-all', { method: 'POST' })
      setSecMsg(
        bi(
          `Berhasil mengeluarkan ${res.revoked_sessions} sesi perangkat lain.`,
          `Signed out ${res.revoked_sessions} other sessions.`,
        ),
      )
      toast.success(bi(`${res.revoked_sessions} sesi lain dikeluarkan.`, `${res.revoked_sessions} other sessions signed out.`))
      loadSecurityData()
    } catch (err: any) {
      setSecErr(err?.message || bi('Gagal mengeluarkan sesi lain', 'Failed to revoke other sessions'))
    } finally {
      setBusy(false)
    }
  }

  const handleModeChange = async (mode: 'open' | 'invite_only' | 'closed') => {
    setInvBusy(true)
    setSecErr('')
    try {
      await api('/api/auth/registration-mode', {
        method: 'PATCH',
        body: JSON.stringify({ mode }),
      })
      setRegMode(mode)
      toast.success(bi('Mode registrasi diperbarui.', 'Registration mode updated.'))
    } catch (e: any) {
      setSecErr(e?.message || bi('Gagal mengubah mode registrasi.', 'Failed to update registration mode.'))
    } finally {
      setInvBusy(false)
    }
  }

  const handleCreateInvite = async (e: FormEvent) => {
    e.preventDefault()
    setInvBusy(true)
    setSecErr('')
    try {
      const res = await api<{ invite: InviteCodeItem }>('/api/auth/invites', {
        method: 'POST',
        body: JSON.stringify({
          label: invLabel.trim(),
          max_uses: Math.max(1, Math.min(50, Number(invMaxUses) || 1)),
          expires_in_days: Math.max(1, Math.min(365, Number(invDays) || 7)),
        }),
      })
      setInvLabel('')
      setInvites((prev) => [res.invite, ...prev])
      toast.success(bi(`Kode ${res.invite.code} dibuat!`, `Code ${res.invite.code} created!`))
    } catch (e: any) {
      setSecErr(e?.message || bi('Gagal membuat kode undangan.', 'Failed to create invite code.'))
    } finally {
      setInvBusy(false)
    }
  }

  const handleRevokeInvite = async (id: string) => {
    setInvBusy(true)
    try {
      await api(`/api/auth/invites/${id}`, { method: 'DELETE' })
      toast.info(bi('Kode undangan dicabut.', 'Invite code revoked.'))
      loadSecurityData()
    } catch (e: any) {
      setSecErr(e?.message || bi('Gagal mencabut kode.', 'Failed to revoke code.'))
    } finally {
      setInvBusy(false)
    }
  }

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code)
      toast.success(bi(`Disalin: ${code}`, `Copied: ${code}`))
    } catch {
      toast.info(code)
    }
  }

  const handleSaveGeminiKey = async (e: FormEvent) => {
    e.preventDefault()
    setGeminiMsg('')
    setGeminiErr('')
    if (geminiInput.trim().length < 20) {
      setGeminiErr(bi('API key Gemini minimal 20 karakter tanpa spasi.', 'Gemini API key must be at least 20 characters.'))
      return
    }
    setGeminiBusy(true)
    try {
      await api('/api/ai/config', {
        method: 'POST',
        body: JSON.stringify({ api_key: geminiInput.trim(), validate: true }),
      })
      setGeminiInput('')
      setGeminiMsg(bi('Asisten AI berhasil terhubung dan diverifikasi.', 'AI Assistant connected and verified.'))
      toast.success(bi('Asisten AI aktif!', 'AI Assistant connected!'))
      onGeminiUpdated()
    } catch (err: any) {
      setGeminiErr(err?.message || bi('Gagal menghubungkan API key Gemini', 'Failed to connect Gemini API key'))
    } finally {
      setGeminiBusy(false)
    }
  }

  const handleDeleteGeminiKey = async () => {
    setGeminiMsg('')
    setGeminiErr('')
    setGeminiBusy(true)
    try {
      await api('/api/ai/config', { method: 'DELETE' })
      setGeminiMsg(bi('API key Gemini pribadi diputuskan.', 'Personal Gemini API key disconnected.'))
      toast.info(bi('API key Gemini diputuskan.', 'Gemini API key disconnected.'))
      onGeminiUpdated()
    } catch (err: any) {
      setGeminiErr(err?.message || bi('Gagal memutuskan API key', 'Failed to disconnect API key'))
    } finally {
      setGeminiBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Brand & System Overview Card */}
      <section data-tour="settings-brand" className="surface-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <KasKuLogo size={42} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[16px] font-bold text-[var(--ink-primary)] m-0">KasKu v1.2.1</h2>
              <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                {bi('Privat & Aman', 'Private & Safe')}
              </span>
            </div>
            <p className="text-xs text-[var(--ink-secondary)] mt-0.5 m-0 leading-relaxed">
              {bi(
                'Atur anggaran, cicilan, & arus kas harian dalam satu tempat.',
                'Manage budgets, installments, and daily cashflow in one place.',
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            className="btn btn-secondary rounded-full min-h-[36px] text-xs px-3.5"
            onClick={() => onNavigate('manual')}
          >
            <BookMarked size={14} aria-hidden="true" />
            <span>{bi('Buka Manual Book', 'Open Manual Book')}</span>
          </button>
          {onStartTour && (
            <button
              type="button"
              className="btn btn-primary rounded-full min-h-[36px] text-xs px-3.5"
              onClick={onStartTour}
            >
              <HelpCircle size={14} aria-hidden="true" />
              <span>{bi('Tur Singkat', 'Quick Tour')}</span>
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary rounded-full min-h-[36px] text-xs px-3.5 text-[var(--neg-text)] border-[var(--danger-border)] hover:bg-[var(--neg-bg)]"
            onClick={() => setConfirmLogout(true)}
          >
            <LogOut size={14} aria-hidden="true" />
            <span>{bi('Keluar', 'Sign Out')}</span>
          </button>
        </div>
      </section>

      {/* Read-only demo sandbox banner */}
      {user.is_demo && (
        <div
          role="status"
          className="rounded-[14px] bg-[var(--warn-bg)] border border-[var(--accent-primary-border)]/45 px-4 py-3 flex items-start gap-2.5 text-xs text-[var(--warn-text)] leading-relaxed"
        >
          <Lock size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <strong className="font-bold">{bi('Sesi Demo Sementara: ', 'Temporary Demo Session: ')}</strong>
            {bi(
              'Transaksi, anggaran, dan utang yang kamu catat bisa disimpan selama sesi ini dan otomatis dihapus/direset ke preset awal saat logout. Profil, password, dan kunci AI tetap terkunci.',
              'Transactions, budgets, and debts can be saved during this session and automatically reset to the clean preset on logout. Profile, password, and AI keys stay locked.',
            )}
          </div>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex items-start">
        <GlidingTabs
          dataTour="settings-tabs"
          variant="finstack"
          fullWidthMobile
          enableArrowShortcut
          ariaLabel={bi('Kategori pengaturan', 'Settings categories')}
          value={tab}
          onChange={(id) => setTab(id)}
          items={[
            { id: 'profile', label: bi('Profil & Preferensi', 'Profile'), shortLabel: bi('Profil', 'Profile'), icon: <UserIcon size={15} aria-hidden="true" /> },
            { id: 'security', label: bi('Keamanan & Privat', 'Security & Private'), shortLabel: bi('Keamanan', 'Security'), icon: <ShieldCheck size={15} aria-hidden="true" /> },
            { id: 'data', label: bi('Data & Mesin AI', 'Data & AI'), shortLabel: bi('Data', 'Data'), icon: <Database size={15} aria-hidden="true" /> },
            { id: 'roadmap', label: bi('Roadmap Versi', 'Roadmap'), shortLabel: bi('Versi', 'Plan'), icon: <Rocket size={15} aria-hidden="true" /> },
          ]}
        />
      </div>

      {/* Tab 1: Profile & Preferences */}
      {tab === 'profile' && (
        <div key="profile" className={`${tabSlideCls} grid grid-cols-1 lg:grid-cols-12 gap-5`}>
          <form data-tour="settings-profile" onSubmit={handleSaveProfile} noValidate className="lg:col-span-7 surface-card p-6 flex flex-col gap-5">
            <div className="flex items-center gap-2">
              <UserIcon size={17} className="text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
              <h2 className="text-base font-bold m-0">{bi('Identitas & Mata Uang', 'Identity & Currency')}</h2>
            </div>
            <div>
              <label htmlFor="set-name" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">
                {bi('Nama Tampilan', 'Display Name')}
              </label>
              <input
                id="set-name"
                maxLength={100}
                value={name}
                disabled={Boolean(user.is_demo)}
                onChange={(e) => setName(e.target.value)}
                className="input-field disabled:opacity-60 disabled:cursor-not-allowed"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="set-currency" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">
                  {bi('Mata Uang Utama', 'Base Currency')}
                </label>
                <CustomSelect
                  id="set-currency"
                  value={baseCurrency}
                  onChange={setBaseCurrency}
                  disabled={Boolean(user.is_demo)}
                  ariaLabel={bi('Mata Uang Utama', 'Base Currency')}
                  options={[...CURRENCIES, 'GBP', 'AUD'].map((c) => ({ value: c, label: c }))}
                />
              </div>
              <div>
                <label htmlFor="set-threshold" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">
                  {bi('Ambang Tunggu 48 Jam', '48h Cooling Threshold')} ({baseCurrency})
                </label>
                <MoneyInput
                  id="set-threshold"
                  currency={baseCurrency}
                  value={threshold}
                  disabled={Boolean(user.is_demo)}
                  onChange={setThreshold}
                />
              </div>
            </div>

            <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
              {bi(
                'Pengeluaran non-wajib di atas nominal ini otomatis disarankan parkir 48 jam di form catat maupun AI bar.',
                'Non-essential buys past this amount trigger a 48-hour pause suggestion inside the form and AI bar.',
              )}
            </p>

            {profileErr && (
              <div role="alert" className="text-xs font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] px-3.5 py-2.5 rounded-[10px]">
                {profileErr}
              </div>
            )}
            {profileMsg && (
              <div role="status" className="text-xs font-medium text-[var(--pos-text)] bg-[var(--pos-bg)] px-3.5 py-2.5 rounded-[10px]">
                {profileMsg}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button type="submit" className="btn btn-primary rounded-full px-5 disabled:opacity-50" disabled={busy || Boolean(user.is_demo)}>
                {user.is_demo ? bi('Terkunci (Mode Demo)', 'Locked (Demo Mode)') : bi('Simpan Perubahan', 'Save Changes')}
              </button>
              <button
                type="button"
                className="btn btn-secondary rounded-full disabled:opacity-50"
                disabled={Boolean(user.is_demo)}
                onClick={() => setConfirmReplay(true)}
              >
                <Sparkles size={14} aria-hidden="true" />
                <span>{bi('Ulangi Setup Personalisasi', 'Re-run Setup Wizard')}</span>
              </button>
              {onStartTour && (
                <button type="button" className="btn btn-secondary rounded-full" onClick={onStartTour}>
                  <HelpCircle size={14} aria-hidden="true" />
                  <span>{bi('Mulai Ulang Tur Panduan', 'Restart Quick Tour')}</span>
                </button>
              )}
            </div>
          </form>

          <div data-tour="settings-display" className="lg:col-span-5 surface-card p-6 flex flex-col gap-4">
            <div className="flex items-center gap-2">
              <SlidersHorizontal size={17} className="text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
              <h2 className="text-base font-bold m-0">{bi('Preferensi Tampilan', 'Display Preferences')}</h2>
            </div>

            <div className="p-3 sm:p-4 rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-between gap-2.5 sm:gap-3 flex-nowrap">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-[10px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                  <Languages size={16} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="text-[13px] sm:text-sm font-semibold text-[var(--ink-primary)] leading-tight">{bi('Bahasa Aplikasi', 'Language')}</div>
                  <div className="hidden min-[420px]:block text-xs text-[var(--ink-muted)] mt-0.5 truncate">
                    {bi('Indonesia atau English.', 'Indonesian or English.')}
                  </div>
                </div>
              </div>
              <button
                type="button"
                aria-label={bi('Ganti bahasa aplikasi', 'Switch app language')}
                onClick={(e) => setLang(lang === 'id' ? 'en' : 'id', e)}
                className="btn btn-secondary rounded-full shrink-0 !min-h-[36px] h-[36px] min-w-[104px] px-3 text-xs justify-center"
              >
                <Languages size={14} aria-hidden="true" />
                <span key={lang} className="kasku-icon-swap">
                  {lang === 'id' ? 'Indonesia' : 'English'}
                </span>
              </button>
            </div>

            <div className="p-3 sm:p-4 rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-between gap-2.5 sm:gap-3 flex-nowrap">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-[10px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                  {themeMode === 'system' ? (
                    <Monitor size={16} aria-hidden="true" />
                  ) : isDark ? (
                    <Sun size={16} aria-hidden="true" />
                  ) : (
                    <Moon size={16} aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0">
                  <div className="text-[13px] sm:text-sm font-semibold text-[var(--ink-primary)] leading-tight">{bi('Tema Tampilan', 'Appearance')}</div>
                  <div className="hidden min-[420px]:block text-xs text-[var(--ink-muted)] mt-0.5 truncate">
                    {themeMode === 'system'
                      ? bi(
                          `Ikuti sistem (${isDark ? 'gelap' : 'terang'}).`,
                          `Device theme (${isDark ? 'dark' : 'light'}).`,
                        )
                      : isDark
                      ? bi('Mode gelap aktif.', 'Dark mode active.')
                      : bi('Mode terang aktif.', 'Light mode active.')}
                  </div>
                </div>
              </div>
              <button
                type="button"
                aria-label={bi('Ganti tema tampilan', 'Cycle appearance theme')}
                onClick={(e) => {
                  const nextTheme: ThemeMode =
                    themeMode === 'system' ? 'light' : themeMode === 'light' ? 'dark' : 'system'
                  setThemeMode(nextTheme, e)
                }}
                className="btn btn-secondary rounded-full shrink-0 !min-h-[36px] h-[36px] min-w-[104px] px-3 text-xs justify-center"
              >
                {themeMode === 'system' ? (
                  <Monitor size={14} aria-hidden="true" />
                ) : themeMode === 'light' ? (
                  <Sun size={14} aria-hidden="true" />
                ) : (
                  <Moon size={14} aria-hidden="true" />
                )}
                <span key={themeMode} className="kasku-icon-swap">
                  {themeMode === 'system'
                    ? bi('Sistem', 'System')
                    : themeMode === 'light'
                    ? bi('Terang', 'Light')
                    : bi('Gelap', 'Dark')}
                </span>
              </button>
            </div>

            <div className="p-3 sm:p-4 rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-between gap-2.5 sm:gap-3 flex-nowrap">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-[10px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                  {privacyMode ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                </span>
                <div className="min-w-0">
                  <div className="text-[13px] sm:text-sm font-semibold text-[var(--ink-primary)] leading-tight">{bi('Mode Privasi', 'Privacy Blur')}</div>
                  <div className="hidden min-[420px]:block text-xs text-[var(--ink-muted)] mt-0.5 truncate">
                    {bi('Samarkan angka di tempat umum.', 'Blur balances in public.')}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className={`${privacyMode ? 'btn btn-primary' : 'btn btn-secondary'} rounded-full shrink-0 !min-h-[36px] h-[36px] min-w-[104px] px-3 text-xs justify-center`}
                onClick={onTogglePrivacy}
              >
                {privacyMode ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
                <span>{privacyMode ? bi('Aktif', 'On') : bi('Mati', 'Off')}</span>
              </button>
            </div>
          </div>

          <section className="lg:col-span-12 surface-card p-6 flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Clock size={17} className="text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
                <h2 className="text-base font-bold m-0">{bi('Zona Waktu & Wilayah Harga BBM', 'Time Zone & Fuel Region')}</h2>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold font-mono-num px-3 py-1 rounded-full bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] border border-[var(--accent-primary-border)]">
                <Fuel size={12} aria-hidden="true" />
                <span>
                  Pertalite Rp{(activeFuelPrices.pertalite || 10_000).toLocaleString('id-ID')}/L · Pertamax Rp{(activeFuelPrices.pertamax || 15_950).toLocaleString('id-ID')}/L
                </span>
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex flex-col gap-2.5">
                <label htmlFor="set-timezone" className="text-xs font-semibold text-[var(--ink-secondary)]">
                  {bi('Zona Waktu Jam KasKu', 'KasKu Clock Time Zone')}
                </label>
                <CustomSelect
                  id="set-timezone"
                  value={timeZonePref}
                  onChange={(v) => setTimeZonePref(v as TimeZonePref)}
                  ariaLabel={bi('Zona waktu', 'Time zone')}
                  options={TIMEZONE_OPTIONS.map((t) => ({
                    value: t.id,
                    label: bi(t.labelId, t.labelEn),
                    meta: t.offsetLabel,
                  }))}
                />
                <div className="text-[11.5px] text-[var(--ink-muted)] leading-relaxed">
                  {bi(
                    `Aktif: ${resolvedTz.code} (${activeTzOption.coverageId}).`,
                    `Active: ${resolvedTz.code} (${activeTzOption.coverageEn}).`,
                  )}
                </div>
              </div>

              <div className="p-4 rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex flex-col gap-2.5">
                <label htmlFor="set-fuel-region" className="text-xs font-semibold text-[var(--ink-secondary)]">
                  {bi('Wilayah Referensi Harga BBM', 'Regional Fuel Price Reference')}
                </label>
                <CustomSelect
                  id="set-fuel-region"
                  value={fuelRegion}
                  onChange={(v) => setFuelRegion(v as FuelRegionId)}
                  ariaLabel={bi('Wilayah harga BBM', 'Fuel price region')}
                  options={FUEL_REGIONS.map((r) => ({
                    value: r.id,
                    label: r.zones.includes(resolvedTz.code) ? `${r.label} (${resolvedTz.code})` : r.label,
                    meta: `Pertamax Rp${r.prices.pertamax.toLocaleString('id-ID')}`,
                  }))}
                />
                <div className="text-[11.5px] text-[var(--ink-muted)] leading-relaxed">
                  {bi(
                    `Cakupan: ${activeFuelRegion.provinces}. Dipakai otomatis di kalkulator bensin Catat Transaksi & Tagihan Rutin.`,
                    `Covers: ${activeFuelRegion.provinces}. Used automatically in the fuel calculators.`,
                  )}
                </div>
              </div>
            </div>
          </section>

          <div className="lg:col-span-12 surface-card p-5 flex items-center justify-between gap-3 flex-nowrap">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <span className="w-9 h-9 rounded-[10px] bg-[var(--neg-bg)] text-[var(--neg-text)] flex items-center justify-center shrink-0">
                <LogOut size={17} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[var(--ink-primary)]">{bi('Keluar dari Akun', 'Sign Out')}</div>
                <div className="text-xs text-[var(--ink-muted)] mt-0.5 truncate">
                  {bi(`Aktif sebagai ${user.email}`, `Signed in as ${user.email}`)}
                </div>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-secondary rounded-full shrink-0 text-[var(--neg-text)] border-[var(--danger-border)] hover:bg-[var(--neg-bg)]"
              onClick={() => setConfirmLogout(true)}
            >
              <LogOut size={15} aria-hidden="true" />
              <span>{bi('Keluar', 'Sign Out')}</span>
            </button>
          </div>
        </div>
      )}

      {/* Tab 2: Security & Private Hosting */}
      {tab === 'security' && (
        <div key="security" className={`${tabSlideCls} grid grid-cols-1 lg:grid-cols-12 gap-5`}>
          <div className="lg:col-span-7 flex flex-col gap-5">
            <form onSubmit={handleChangePassword} noValidate className="surface-card p-6 flex flex-col gap-5">
              <div className="flex items-center gap-2">
                <Lock size={17} className="text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
                <h2 className="text-base font-bold m-0">{bi('Ganti Password', 'Change Password')}</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="set-cur-pw" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">
                    {bi('Password Saat Ini', 'Current Password')}
                  </label>
                  <input
                    id="set-cur-pw"
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    disabled={Boolean(user.is_demo)}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="input-field disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
                <div>
                  <label htmlFor="set-new-pw" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">
                    {bi('Password Baru', 'New Password')}
                  </label>
                  <div className="relative">
                    <input
                      id="set-new-pw"
                      type={showNewPw ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={newPassword}
                      disabled={Boolean(user.is_demo)}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="input-field pr-11 disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPw((v) => !v)}
                      aria-label={showNewPw ? bi('Sembunyikan', 'Hide') : bi('Lihat', 'Show')}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-[6px] flex items-center justify-center bg-transparent border-0 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                    >
                      {showNewPw ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
              </div>

              <PasswordStrengthMeter password={newPassword} />

              {secErr && <div role="alert" className="text-xs font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] px-3.5 py-2.5 rounded-[10px]">{secErr}</div>}
              {secMsg && <div role="status" className="text-xs font-medium text-[var(--pos-text)] bg-[var(--pos-bg)] px-3.5 py-2.5 rounded-[10px]">{secMsg}</div>}

              <div>
                <button type="submit" className="btn btn-primary rounded-full px-5 disabled:opacity-50" disabled={busy || Boolean(user.is_demo)}>
                  {user.is_demo ? bi('Terkunci (Mode Demo)', 'Locked (Demo Mode)') : bi('Perbarui Password', 'Update Password')}
                </button>
              </div>
            </form>

            {/* Admin Invite-Only Control */}
            {user.is_admin && (
              <section className="surface-card p-6 flex flex-col gap-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <KeyRound size={17} className="text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
                      <h2 className="text-base font-bold">{bi('Kontrol Pendaftaran & Kode Undangan', 'Invite-Only & Registration Mode')}</h2>
                    </div>
                    <p className="text-xs text-[var(--ink-muted)] mt-1 leading-relaxed">
                      {bi(
                        'Cocok buat hosting pribadi murah. Tutup pendaftaran publik atau bagikan kode sekali pakai cuma ke orang yang kamu percaya.',
                        'Ideal for cheap private hosting. Block strangers or share single-use invite codes.',
                      )}
                    </p>
                  </div>
                </div>

                <div className={invBusy || envLocked ? 'opacity-60 pointer-events-none self-start' : 'self-start'}>
                  <GlidingTabs
                    variant="seg"
                    roleMode="group"
                    ariaLabel={bi('Mode registrasi', 'Registration mode')}
                    value={regMode}
                    onChange={(id) => handleModeChange(id)}
                    items={[
                      { id: 'open', label: bi('Terbuka', 'Open') },
                      { id: 'invite_only', label: bi('Undangan', 'Invite Only') },
                      { id: 'closed', label: bi('Tertutup', 'Closed') },
                    ]}
                  />
                </div>

                {envLocked && (
                  <div className="text-xs text-[var(--warn-text)] bg-[var(--warn-bg)] px-3.5 py-2.5 rounded-[10px]">
                    {bi('Mode dikunci lewat environment variable server.', 'Mode is locked via server environment variable.')}
                  </div>
                )}

                <form onSubmit={handleCreateInvite} noValidate className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end pt-2 border-t border-[var(--border-hairline)]">
                  <div className="sm:col-span-2">
                    <label htmlFor="inv-label" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Label (mis. nama teman)', 'Label (e.g. friend)')}</label>
                    <input id="inv-label" value={invLabel} onChange={(e) => setInvLabel(e.target.value)} placeholder={bi('Teman dekat', 'Close friend')} className="input-field" />
                  </div>
                  <div>
                    <label htmlFor="inv-uses" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Maks pakai', 'Max uses')}</label>
                    <input id="inv-uses" type="number" min="1" max="50" value={invMaxUses} onChange={(e) => setInvMaxUses(e.target.value)} className="input-field font-mono-num" />
                  </div>
                  <div>
                    <label htmlFor="inv-days" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">{bi('Berlaku (hr)', 'Days')}</label>
                    <input id="inv-days" type="number" min="1" max="365" value={invDays} onChange={(e) => setInvDays(e.target.value)} className="input-field font-mono-num" />
                  </div>
                  <div className="sm:col-span-4 flex justify-end pt-1">
                    <button type="submit" disabled={invBusy} className="btn btn-primary rounded-full">
                      <Plus size={15} aria-hidden="true" />
                      <span>{bi('Buat Kode Undangan', 'Generate Invite Code')}</span>
                    </button>
                  </div>
                </form>

                {invites.length > 0 && (
                  <ul className="list-none p-0 flex flex-col gap-2">
                    {invites.map((inv) => {
                      const dead = Boolean(inv.revoked_at) || inv.uses_count >= inv.max_uses
                      return (
                        <li key={inv.id} className="p-3.5 rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <code className="font-mono-num font-bold text-xs text-[var(--ink-primary)]">{inv.code}</code>
                              <span className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-full ${dead ? 'bg-[var(--bg-subtle)] text-[var(--ink-muted)]' : 'bg-[var(--pos-bg)] text-[var(--pos-text)]'}`}>
                                {inv.revoked_at ? bi('Dicabut', 'Revoked') : `${inv.uses_count}/${inv.max_uses}`}
                              </span>
                            </div>
                            {inv.label && <div className="text-[11px] text-[var(--ink-muted)] mt-0.5">{inv.label}</div>}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {!dead && (
                              <button type="button" className="btn btn-secondary min-h-[32px] px-2.5 text-xs" onClick={() => copyCode(inv.code)}>
                                <Copy size={13} aria-hidden="true" /> {bi('Salin', 'Copy')}
                              </button>
                            )}
                            {!inv.revoked_at && (
                              <button type="button" className="btn btn-ghost btn-icon min-h-[32px] w-[32px]" onClick={() => handleRevokeInvite(inv.id)} aria-label={bi('Cabut kode', 'Revoke code')}>
                                <Trash2 size={14} aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </section>
            )}
          </div>

          <div className="lg:col-span-5 flex flex-col gap-5">
            <section className="surface-card p-6 flex flex-col gap-4">
              <div className="flex items-center gap-2">
                <ShieldCheck size={17} className="text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
                <h2 className="text-base font-bold m-0">{bi('Sesi Aktif & Keamanan', 'Active Sessions & Security')}</h2>
              </div>
              <div className="flex flex-col gap-2.5 text-xs text-[var(--ink-secondary)]">
                <div className="flex items-start gap-2">
                  <CheckCircle2 size={15} className="text-[var(--pos-bar)] shrink-0 mt-0.5" />
                  <span>{bi('Kata sandi terkunci satu arah sehingga tidak bisa dibaca siapa pun.', 'Passwords use one-way protection so nobody can read them.')}</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckCircle2 size={15} className="text-[var(--pos-bar)] shrink-0 mt-0.5" />
                  <span>{bi('Sesi login terproteksi otomatis tanpa perlu kode SMS yang merepotkan.', 'Login sessions stay protected automatically without SMS hassle.')}</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckCircle2 size={15} className="text-[var(--pos-bar)] shrink-0 mt-0.5" />
                  <span>{bi('Catatan keuanganmu terpisah penuh dari akun lain dan bisa dicadangkan kapan saja.', 'Your records stay isolated from other accounts and can be backed up anytime.')}</span>
                </div>
              </div>

              <div className="pt-3 border-t border-[var(--border-hairline)] flex flex-col gap-2">
                <div className="text-xs font-semibold text-[var(--ink-primary)]">
                  {bi(`Perangkat login aktif (${sessions.length})`, `Active sessions (${sessions.length})`)}
                </div>
                {sessions.map((s) => (
                  <div key={s.id} className="px-3 py-2 rounded-[10px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-between text-xs">
                    <span className="font-mono-num text-[var(--ink-secondary)]">
                      {new Date(s.created_at * 1000).toLocaleDateString(lang === 'en' ? 'en-US' : 'id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </span>
                    {s.is_current && (
                      <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-[var(--pos-bg)] text-[var(--pos-text)]">
                        {bi('Sesi ini', 'Current')}
                      </span>
                    )}
                  </div>
                ))}
              </div>

              <button type="button" className="btn btn-secondary rounded-full w-full mt-1 disabled:opacity-50" onClick={handleLogoutOthers} disabled={busy || Boolean(user.is_demo)}>
                <LogOut size={15} /> {bi('Keluar Semua Perangkat Lain', 'Sign Out Other Devices')}
              </button>
            </section>
          </div>
        </div>
      )}

      {/* Tab 3: Data & AI Engine (Generous Negative Space!) */}
      {tab === 'data' && (
        <div key="data" className={`${tabSlideCls} grid grid-cols-1 lg:grid-cols-12 gap-5`}>
          <div className="lg:col-span-7 surface-card p-6 flex flex-col gap-5">
            <div className="flex items-center gap-2">
              <Database size={17} className="text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
              <h2 className="text-base font-bold m-0">{bi('Backup & Mutasi CSV', 'Backups & Bank CSV')}</h2>
            </div>

            <div className="p-5 rounded-[14px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <span className="w-9 h-9 rounded-[10px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                  <FileJson size={17} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[var(--ink-primary)]">{bi('Backup Penuh (JSON)', 'Full Account Backup (JSON)')}</div>
                  <div className="text-xs text-[var(--ink-muted)] mt-1 leading-relaxed">
                    {bi('Arsipkan dompet, kategori, anggaran, tagihan rutin, & transaksi tanpa password/API key.', 'Download wallets, budgets, recurring rules, and entries (excludes secrets).')}
                  </div>
                </div>
              </div>
              <a href="/api/auth/backup" download="kasku-backup.json" className="btn btn-primary rounded-full no-underline shrink-0">
                <FileJson size={15} /> {bi('Unduh JSON', 'Export JSON')}
              </a>
            </div>

            <div className="p-5 rounded-[14px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <span className="w-9 h-9 rounded-[10px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                  <Download size={17} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[var(--ink-primary)]">{bi('Export Semua Transaksi (CSV)', 'Export Transactions (CSV)')}</div>
                  <div className="text-xs text-[var(--ink-muted)] mt-1 leading-relaxed">
                    {bi('Siap dibuka langsung di Excel atau Google Sheets.', 'Ready to open directly in Excel or Google Sheets.')}
                  </div>
                </div>
              </div>
              <a href="/api/transactions/export" download="kasku-transaksi.csv" className="btn btn-secondary rounded-full no-underline shrink-0">
                <Download size={15} /> Export CSV
              </a>
            </div>

            <div className="p-5 rounded-[14px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <span className="w-9 h-9 rounded-[10px] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                  <Upload size={17} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[var(--ink-primary)]">{bi('Import Mutasi Bank (CSV)', 'Import Bank Statement (CSV)')}</div>
                  <div className="text-xs text-[var(--ink-muted)] mt-1 leading-relaxed">
                    {bi('Tanpa login bank atau API eksternal. Baris duplikat otomatis ditandai.', 'No bank credentials required. Duplicates are auto-detected.')}
                  </div>
                </div>
              </div>
              <button type="button" className="btn btn-secondary rounded-full shrink-0" onClick={() => onNavigate('transactions')}>
                <Upload size={15} /> {bi('Buka Import', 'Open Import')}
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 hero-midnight rounded-[18px] p-7 flex flex-col gap-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Cpu size={19} className="text-[#8BE8D3]" aria-hidden="true" />
                <h2 className="text-base font-bold text-white">{bi('Mesin AI & Struk', 'AI & Receipt Engine')}</h2>
              </div>
              <span
                className={`text-[11px] font-semibold px-3 py-1 rounded-full shrink-0 ${
                  geminiEnabled
                    ? 'bg-[#30D086]/22 text-[#86EFAC] border border-[#30D086]/40'
                    : 'bg-white/10 text-[#B4E8DF] border border-white/20'
                }`}
              >
                {geminiEnabled ? bi('Asisten AI Aktif', 'AI Active') : bi('Mode Lokal', 'Local Mode')}
              </span>
            </div>

            <p className="text-[13px] text-[var(--ink-inverse-muted)] leading-relaxed">
              {geminiEnabled
                ? bi(
                    `Terhubung ke Asisten AI (${geminiSource === 'user' ? 'key pribadi' : geminiSource === 'shared' ? 'key server admin' : 'key server'}${geminiKeyHint ? ` · ${geminiKeyHint}` : ''}). Bar perintah cepat, ruang Chat AI penuh, dan scan foto struk sudah aktif.`,
                    `Connected to AI Assistant (${geminiSource === 'user' ? 'personal key' : geminiSource === 'shared' ? 'shared admin key' : 'server key'}${geminiKeyHint ? ` · ${geminiKeyHint}` : ''}). Quick bar, full AI Workspace, and receipt photo scanning are live.`,
                  )
                : bi(
                    'Sekarang memakai Mode Lokal offline. Pasang kunci AI pribadi gratis dari Google AI Studio untuk obrolan mendalam dan scan foto struk otomatis.',
                    'Running on offline Local Engine. Paste a free AI key from Google AI Studio for deep chat and receipt scanning.',
                  )}
            </p>

            <form onSubmit={handleSaveGeminiKey} noValidate className="flex flex-col gap-4">
              <div>
                <label htmlFor="gemini-key-input" className="block text-xs font-semibold text-[#B4E8DF] mb-2.5">
                  {geminiSource === 'user'
                    ? bi('Ganti Gemini API Key', 'Replace Gemini API Key')
                    : bi('Tempel Gemini API Key Gratis', 'Paste Free Gemini API Key')}
                </label>
                <input
                  id="gemini-key-input"
                  type="password"
                  autoComplete="off"
                  value={geminiInput}
                  disabled={Boolean(user.is_demo)}
                  onChange={(e) => setGeminiInput(e.target.value)}
                  placeholder={user.is_demo ? bi('Terkunci di mode demo', 'Locked in demo mode') : 'AIza...'}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-[10px] bg-white/10 border border-white/20 text-white text-sm font-mono-num placeholder:text-white/60 focus:outline-none focus:border-[#8BE8D3] disabled:opacity-50 disabled:cursor-not-allowed"
                />
              </div>

              {geminiErr && (
                <div role="alert" className="text-xs text-[#FCA5A5] bg-[#7F1D1D]/45 border border-[#F87171]/35 px-3.5 py-2.5 rounded-[10px]">
                  {geminiErr}
                </div>
              )}
              {geminiMsg && (
                <div role="status" className="text-xs text-[#86EFAC] bg-[#14532D]/45 border border-[#4ADE80]/35 px-3.5 py-2.5 rounded-[10px]">
                  {geminiMsg}
                </div>
              )}

              <div className="flex flex-wrap gap-2.5 pt-1">
                <button type="submit" disabled={geminiBusy || Boolean(user.is_demo) || !geminiInput.trim()} className="btn btn-primary rounded-full flex-1 min-h-[42px] disabled:opacity-50">
                  {user.is_demo ? bi('Terkunci (Mode Demo)', 'Locked (Demo Mode)') : geminiBusy ? bi('Memvalidasi...', 'Validating...') : bi('Hubungkan & Tes', 'Connect & Test')}
                </button>
                {geminiSource === 'user' && (
                  <button
                    type="button"
                    disabled={geminiBusy || Boolean(user.is_demo)}
                    onClick={handleDeleteGeminiKey}
                    className="btn rounded-full bg-white/10 hover:bg-white/20 text-white border border-white/20 min-h-[42px] px-4"
                    aria-label={bi('Putuskan API key', 'Disconnect API key')}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    <span>{bi('Putus', 'Remove')}</span>
                  </button>
                )}
              </div>
            </form>

            <div className="hero-glass rounded-[12px] p-4 flex items-center justify-between gap-3 text-[11.5px] text-[#C4D6FF] leading-relaxed">
              <span>{bi('Kunci tersimpan aman di server dan tidak pernah ditampilkan utuh.', 'Keys stay safely protected and are never shown in full.')}</span>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-white font-semibold hover:underline shrink-0"
              >
                <span>AI Studio</span>
                <ExternalLink size={12} aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Version Roadmap */}
      {tab === 'roadmap' && (
        <div key="roadmap" className={`${tabSlideCls} grid grid-cols-1 md:grid-cols-3 gap-5`}>
          {[
            {
              ver: 'v1.2.1',
              status: bi('Aktif Sekarang', 'Live Now'),
              active: true,
              Icon: CheckCircle2,
              items: [
                bi('Tampilan kaca transparan modern seragam di Light & Dark Mode', 'Modern frosted glass look harmonized across Light & Dark Mode'),
                bi('Navigasi mobile dock langsung, tab meluncur halus, & ikon seragam', 'Direct mobile dock navigation, smooth sliding tabs, & crisp uniform icons'),
                bi('Lab Praktik 8 studi kasus nyata & Manual Book interaktif', 'Practice Lab with 8 real case drills & interactive Manual Book'),
                bi('Pemuatan jauh lebih ringan & cepat saat dibuka pertama kali', 'Significantly lighter & faster initial load'),
              ],
            },
            {
              ver: 'v1.1',
              status: bi('Rilis Sebelumnya', 'Previous Release'),
              active: false,
              Icon: Rocket,
              items: [
                bi('Bunga tabungan harian otomatis (mis. 3,5% p.a.) lengkap dengan aturan pajak bunga', 'Automatic daily savings interest (e.g. 3.5% p.a.) with interest tax rules'),
                bi('Cicilan PayLater per bulan dengan nominal berbeda + peringatan saldo tidak cukup', 'Monthly PayLater installments with varying amounts + low-balance warning'),
                bi('Isi bensin per liter harga Bali + edit kategori, dompet, & frekuensi tagihan rutin', 'Per-liter Bali fuel refills + edit category, wallet & frequency of recurring bills'),
              ],
            },
            {
              ver: 'v1.3',
              status: bi('Rencana Berikutnya', 'Up Next'),
              active: false,
              Icon: Compass,
              items: [
                bi('Aplikasi Android siap Google Play Store', 'Android app ready for Google Play Store'),
                bi('Verifikasi 2 langkah opsional lewat aplikasi Authenticator', 'Optional 2-step verification via Authenticator app'),
                bi('Foto profil akun & mode anggaran keluarga / pasangan', 'Account profile picture & shared household budgets'),
              ],
            },
          ].map((col) => (
            <section
              key={col.ver}
              className={`surface-card p-6 flex flex-col gap-4 ${col.active ? 'border-[var(--accent-primary)]' : ''}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`w-8 h-8 rounded-[9px] flex items-center justify-center shrink-0 ${
                      col.active
                        ? 'bg-[var(--pos-bg)] text-[var(--pos-text)]'
                        : 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                    }`}
                  >
                    <col.Icon size={16} aria-hidden="true" />
                  </span>
                  <h2 className="text-xl font-bold font-mono-num text-[var(--ink-primary)] m-0">{col.ver}</h2>
                </div>
                <span
                  className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                    col.active ? 'bg-[var(--pos-bg)] text-[var(--pos-text)]' : 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)]'
                  }`}
                >
                  {col.status}
                </span>
              </div>
              <ul className="list-disc pl-4 flex flex-col gap-2 text-[13px] text-[var(--ink-secondary)] leading-relaxed">
                {col.items.map((it) => (
                  <li key={it}>{it}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      <ConfirmDialog
        open={confirmLogout}
        title={bi('Keluar dari KasKu?', 'Sign out of KasKu?')}
        description={bi(
          'Sesi aktifmu di perangkat ini akan diakhiri. Semua catatan, anggaran, dan pengaturan tetap aman tersimpan.',
          'Your session on this device will end. All records, budgets, and settings remain safely saved.',
        )}
        confirmLabel={bi('Ya, Keluar', 'Yes, Sign Out')}
        tone="danger"
        onConfirm={() => {
          setConfirmLogout(false)
          onLogout()
        }}
        onCancel={() => setConfirmLogout(false)}
      />
      <ConfirmDialog
        open={confirmReplay}
        title={bi('Ulangi setup personalisasi?', 'Re-run personalization setup?')}
        description={bi(
          'Target pemasukan, porsi pos anggaran, dan batas tunggu 48 jam akan diatur ulang sesuai jawaban barumu. Riwayat transaksi & dompet tetap aman.',
          'Your monthly income, budget allocations, and 48h pause threshold will be updated with your new answers. Transaction history and wallets stay intact.',
        )}
        confirmLabel={bi('Ya, Ulangi Setup', 'Yes, Re-run Setup')}
        tone="primary"
        onConfirm={() => {
          setConfirmReplay(false)
          onReplayOnboarding()
        }}
        onCancel={() => setConfirmReplay(false)}
      />
    </div>
  )
}
