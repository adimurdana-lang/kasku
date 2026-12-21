import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react'
import { flushSync } from 'react-dom'
import type { PageRoute } from '../types'
import {
  FUEL_REGIONS,
  getDefaultRegionForTz,
  getFuelRegion,
  resolveTimeZone,
  type FuelRegionId,
  type ResolvedTimeZone,
  type TimeZonePref,
} from './fuelBali'
import { detectLowEndDevice } from './perf'

export type Lang = 'id' | 'en'
export type Theme = 'light' | 'dark'
export type ThemeMode = 'system' | 'light' | 'dark'
type TriggerEvent = ReactMouseEvent<HTMLElement> | MouseEvent

interface PreferencesValue {
  lang: Lang
  isEn: boolean
  setLang: (lang: Lang, ev?: TriggerEvent) => void
  toggleLang: (ev?: TriggerEvent) => void
  themeMode: ThemeMode
  setThemeMode: (mode: ThemeMode, ev?: TriggerEvent) => void
  theme: Theme
  isDark: boolean
  setTheme: (theme: Theme, ev?: TriggerEvent) => void
  toggleTheme: (ev?: TriggerEvent) => void
  timeZonePref: TimeZonePref
  resolvedTz: { code: ResolvedTimeZone; iana: string }
  setTimeZonePref: (tz: TimeZonePref) => void
  fuelRegion: FuelRegionId
  setFuelRegion: (region: FuelRegionId) => void
  bi: (idText: string, enText: string) => string
}

const PreferencesContext = createContext<PreferencesValue | null>(null)

function readInitialLang(): Lang {
  try {
    const saved = localStorage.getItem('kasku_lang')
    if (saved === 'en' || saved === 'id') return saved
  } catch {
    /* ignore */
  }
  return 'id'
}

function readInitialThemeMode(): ThemeMode {
  try {
    const saved = localStorage.getItem('kasku_theme')
    if (saved === 'dark' || saved === 'light' || saved === 'system') return saved
  } catch {
    /* ignore */
  }
  return 'system'
}

function getSystemTheme(): Theme {
  try {
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

function readInitialTimeZone(): TimeZonePref {
  try {
    const saved = localStorage.getItem('kasku_tz')
    if (saved === 'auto' || saved === 'WIB' || saved === 'WITA' || saved === 'WIT') return saved
  } catch {
    /* ignore */
  }
  return 'auto'
}

function readInitialFuelRegion(tzPref: TimeZonePref): FuelRegionId {
  try {
    const saved = localStorage.getItem('kasku_fuel_region')
    if (saved && FUEL_REGIONS.some((r) => r.id === saved)) {
      return saved as FuelRegionId
    }
  } catch {
    /* ignore */
  }
  return getDefaultRegionForTz(resolveTimeZone(tzPref).code)
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  } catch {
    return false
  }
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(readInitialLang)
  const [themeMode, setThemeModeState] = useState<ThemeMode>(readInitialThemeMode)
  const [systemTheme, setSystemTheme] = useState<Theme>(getSystemTheme)
  const [timeZonePref, setTimeZonePrefState] = useState<TimeZonePref>(readInitialTimeZone)
  const [fuelRegion, setFuelRegionState] = useState<FuelRegionId>(() =>
    readInitialFuelRegion(readInitialTimeZone()),
  )
  const switchTimerRef = useRef<number | null>(null)
  const themeAnimIndexRef = useRef(0)

  const theme: Theme = themeMode === 'system' ? systemTheme : themeMode
  const resolvedTz = useMemo(() => resolveTimeZone(timeZonePref), [timeZonePref])

  // Subscribe to OS color-scheme changes so 'system' mode stays live
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (e: MediaQueryListEvent) => {
      setSystemTheme(e.matches ? 'dark' : 'light')
    }
    setSystemTheme(mq.matches ? 'dark' : 'light')
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange)
      return () => mq.removeEventListener('change', onChange)
    }
    mq.addListener(onChange)
    return () => mq.removeListener(onChange)
  }, [])

  useEffect(() => {
    document.documentElement.lang = lang
    try {
      localStorage.setItem('kasku_lang', lang)
    } catch {
      /* ignore */
    }
  }, [lang])

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    try {
      localStorage.setItem('kasku_theme', themeMode)
    } catch {
      /* ignore */
    }
  }, [theme, themeMode])

  useEffect(() => {
    try {
      localStorage.setItem('kasku_tz', timeZonePref)
    } catch {
      /* ignore */
    }
  }, [timeZonePref])

  useEffect(() => {
    try {
      localStorage.setItem('kasku_fuel_region', fuelRegion)
    } catch {
      /* ignore */
    }
  }, [fuelRegion])

  useEffect(() => {
    return () => {
      if (switchTimerRef.current !== null) window.clearTimeout(switchTimerRef.current)
    }
  }, [])

  const applyThemeTransition = useCallback((nextMode: ThemeMode, nextResolved: Theme, ev?: TriggerEvent) => {
    const root = document.documentElement
    if (switchTimerRef.current !== null) {
      window.clearTimeout(switchTimerRef.current)
      switchTimerRef.current = null
    }

    if (prefersReducedMotion()) {
      root.setAttribute('data-theme', nextResolved)
      setThemeModeState(nextMode)
      return
    }

    const lowEnd = detectLowEndDevice()
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> }
    }

    if (typeof doc.startViewTransition === 'function') {
      root.classList.remove('theme-switching')
      const styleIdx = themeAnimIndexRef.current % 3
      themeAnimIndexRef.current = (styleIdx + 1) % 3

      // Resolve click origin for the radial iris style
      let originX = window.innerWidth * 0.5
      let originY = window.innerHeight * 0.16
      if (ev) {
        if (typeof ev.clientX === 'number' && typeof ev.clientY === 'number' && (ev.clientX > 0 || ev.clientY > 0)) {
          originX = ev.clientX
          originY = ev.clientY
        } else {
          const el = (ev as ReactMouseEvent<HTMLElement>).currentTarget
          if (el && typeof el.getBoundingClientRect === 'function') {
            const rect = el.getBoundingClientRect()
            originX = rect.left + rect.width / 2
            originY = rect.top + rect.height / 2
          }
        }
      }
      const maxR = Math.hypot(
        Math.max(originX, window.innerWidth - originX),
        Math.max(originY, window.innerHeight - originY),
      )

      const useCustomClip = !lowEnd
      if (useCustomClip) {
        root.setAttribute('data-vt-theme', 'custom')
      }

      try {
        const vt = doc.startViewTransition(() => {
          flushSync(() => {
            root.setAttribute('data-theme', nextResolved)
            setThemeModeState(nextMode)
          })
        })
        if (useCustomClip) {
          vt.ready
            .then(() => {
              const goingDark = nextResolved === 'dark'
              const frames: string[] =
                styleIdx === 0
                  ? [
                      `circle(0px at ${originX}px ${originY}px)`,
                      `circle(${Math.ceil(maxR)}px at ${originX}px ${originY}px)`,
                    ]
                  : styleIdx === 1
                  ? goingDark
                    ? [
                        'polygon(0% 0%, 0% 0%, -25% 100%, 0% 100%)',
                        'polygon(0% 0%, 125% 0%, 100% 100%, 0% 100%)',
                      ]
                    : [
                        'polygon(100% 0%, 100% 0%, 100% 100%, 125% 100%)',
                        'polygon(-25% 0%, 100% 0%, 100% 100%, 0% 100%)',
                      ]
                  : goingDark
                  ? ['inset(0% 0% 100% 0%)', 'inset(0% 0% 0% 0%)']
                  : ['inset(100% 0% 0% 0%)', 'inset(0% 0% 0% 0%)']

              root.animate(
                { clipPath: frames },
                {
                  duration: 340,
                  easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                  pseudoElement: '::view-transition-new(root)',
                },
              )
            })
            .catch(() => {
              /* ignore interrupted ready */
            })
        }
        vt.finished
          .catch(() => {
            /* ignore interrupted transition */
          })
          .finally(() => {
            root.removeAttribute('data-vt-theme')
          })
        return
      } catch {
        root.removeAttribute('data-vt-theme')
        /* fall back to synchronized CSS transition */
      }
    }

    root.classList.add('theme-switching')
    root.setAttribute('data-theme', nextResolved)
    setThemeModeState(nextMode)

    switchTimerRef.current = window.setTimeout(() => {
      root.classList.remove('theme-switching')
      switchTimerRef.current = null
    }, 180)
  }, [])

  const setThemeMode = useCallback(
    (nextMode: ThemeMode, ev?: TriggerEvent) => {
      if (nextMode === themeMode) return
      const nextResolved: Theme = nextMode === 'system' ? getSystemTheme() : nextMode
      if (nextResolved === theme) {
        setThemeModeState(nextMode)
        return
      }
      applyThemeTransition(nextMode, nextResolved, ev)
    },
    [themeMode, theme, applyThemeTransition],
  )

  const setLang = useCallback((next: Lang, _ev?: TriggerEvent) => {
    if (next === lang) return
    document.documentElement.lang = next
    setLangState(next)
  }, [lang])

  const toggleLang = useCallback(
    (_ev?: TriggerEvent) => {
      const next = lang === 'id' ? 'en' : 'id'
      document.documentElement.lang = next
      setLangState(next)
    },
    [lang],
  )

  const setTheme = useCallback(
    (next: Theme, ev?: TriggerEvent) => {
      setThemeMode(next, ev)
    },
    [setThemeMode],
  )

  const toggleTheme = useCallback(
    (ev?: TriggerEvent) => {
      setThemeMode(theme === 'dark' ? 'light' : 'dark', ev)
    },
    [theme, setThemeMode],
  )

  const setTimeZonePref = useCallback(
    (nextTz: TimeZonePref) => {
      setTimeZonePrefState(nextTz)
      const nextResolved = resolveTimeZone(nextTz)
      const currentRegion = getFuelRegion(fuelRegion)
      if (!currentRegion.zones.includes(nextResolved.code)) {
        setFuelRegionState(getDefaultRegionForTz(nextResolved.code))
      }
    },
    [fuelRegion],
  )

  const setFuelRegion = useCallback((region: FuelRegionId) => {
    setFuelRegionState(region)
  }, [])

  const bi = useCallback((idText: string, enText: string) => (lang === 'en' ? enText : idText), [lang])

  const value = useMemo<PreferencesValue>(
    () => ({
      lang,
      isEn: lang === 'en',
      setLang,
      toggleLang,
      themeMode,
      setThemeMode,
      theme,
      isDark: theme === 'dark',
      setTheme,
      toggleTheme,
      timeZonePref,
      resolvedTz,
      setTimeZonePref,
      fuelRegion,
      setFuelRegion,
      bi,
    }),
    [
      lang,
      themeMode,
      theme,
      timeZonePref,
      resolvedTz,
      fuelRegion,
      setLang,
      toggleLang,
      setThemeMode,
      setTheme,
      toggleTheme,
      setTimeZonePref,
      setFuelRegion,
      bi,
    ],
  )

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>
}

export function usePreferences(): PreferencesValue {
  const ctx = useContext(PreferencesContext)
  if (!ctx) {
    throw new Error('usePreferences must be used within PreferencesProvider')
  }
  return ctx
}

export function getRouteTitles(lang: Lang): Record<PageRoute, string> {
  if (lang === 'en') {
    return {
      overview: 'Overview',
      transactions: 'Transactions',
      accounts: 'Wallets & FX',
      categories: 'Categories',
      reports: 'Reports',
      budgets: 'Budgets',
      recurring: 'Recurring',
      debts: 'Debts & Splits',
      cooling: '48h Pause',
      ai: 'AI Assistant',
      learn: 'Practice Lab',
      manual: 'Manual Book',
      admin: 'Admin Portal',
      settings: 'Settings',
    }
  }
  return {
    overview: 'Ringkasan',
    transactions: 'Transaksi',
    accounts: 'Dompet & Kurs',
    categories: 'Kategori',
    reports: 'Laporan',
    budgets: 'Anggaran',
    recurring: 'Tagihan Rutin',
    debts: 'Utang & Piutang',
    cooling: 'Tunggu 48 Jam',
    ai: 'Asisten AI',
    learn: 'Lab Praktik',
    manual: 'Manual Book',
    admin: 'Portal Admin',
    settings: 'Pengaturan',
  }
}
