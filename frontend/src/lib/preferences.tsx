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

export type Lang = 'id' | 'en'
export type Theme = 'light' | 'dark'
type TriggerEvent = ReactMouseEvent<HTMLElement> | MouseEvent

interface PreferencesValue {
  lang: Lang
  isEn: boolean
  setLang: (lang: Lang, ev?: TriggerEvent) => void
  toggleLang: (ev?: TriggerEvent) => void
  theme: Theme
  isDark: boolean
  setTheme: (theme: Theme, ev?: TriggerEvent) => void
  toggleTheme: (ev?: TriggerEvent) => void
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

function readInitialTheme(): Theme {
  try {
    const saved = localStorage.getItem('kasku_theme')
    if (saved === 'dark' || saved === 'light') return saved
  } catch {
    /* ignore */
  }
  return 'light'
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
  const [theme, setThemeState] = useState<Theme>(readInitialTheme)
  const switchTimerRef = useRef<number | null>(null)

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
      localStorage.setItem('kasku_theme', theme)
    } catch {
      /* ignore */
    }
  }, [theme])

  useEffect(() => {
    return () => {
      if (switchTimerRef.current !== null) window.clearTimeout(switchTimerRef.current)
    }
  }, [])

  const applyThemeWithRipple = useCallback((next: Theme, _ev?: TriggerEvent) => {
    const root = document.documentElement
    if (switchTimerRef.current !== null) {
      window.clearTimeout(switchTimerRef.current)
      switchTimerRef.current = null
    }

    if (prefersReducedMotion()) {
      root.setAttribute('data-theme', next)
      setThemeState(next)
      return
    }

    // Use native GPU compositor View Transitions cross-fade when supported (silky 280ms whole-page fade)
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { finished: Promise<void> }
    }
    if (typeof doc.startViewTransition === 'function') {
      root.classList.remove('theme-switching')
      try {
        const vt = doc.startViewTransition(() => {
          flushSync(() => {
            root.setAttribute('data-theme', next)
            setThemeState(next)
          })
        })
        vt.finished.catch(() => {
          /* ignore interrupted transition */
        })
        return
      } catch {
        /* fall back to synchronized CSS transition */
      }
    }

    root.classList.add('theme-switching')
    root.setAttribute('data-theme', next)
    setThemeState(next)

    switchTimerRef.current = window.setTimeout(() => {
      root.classList.remove('theme-switching')
      switchTimerRef.current = null
    }, 240)
  }, [])

  const applyLangWithTransition = useCallback((next: Lang) => {
    document.documentElement.lang = next
    setLangState(next)
  }, [])

  const setLang = useCallback(
    (next: Lang, _ev?: TriggerEvent) => {
      if (next === lang) return
      applyLangWithTransition(next)
    },
    [lang, applyLangWithTransition],
  )
  const toggleLang = useCallback(
    (_ev?: TriggerEvent) => {
      applyLangWithTransition(lang === 'id' ? 'en' : 'id')
    },
    [lang, applyLangWithTransition],
  )
  const setTheme = useCallback(
    (next: Theme, ev?: TriggerEvent) => {
      if (next === theme) return
      applyThemeWithRipple(next, ev)
    },
    [theme, applyThemeWithRipple],
  )
  const toggleTheme = useCallback(
    (ev?: TriggerEvent) => {
      applyThemeWithRipple(theme === 'dark' ? 'light' : 'dark', ev)
    },
    [theme, applyThemeWithRipple],
  )
  const bi = useCallback((idText: string, enText: string) => (lang === 'en' ? enText : idText), [lang])

  const value = useMemo<PreferencesValue>(
    () => ({
      lang,
      isEn: lang === 'en',
      setLang,
      toggleLang,
      theme,
      isDark: theme === 'dark',
      setTheme,
      toggleTheme,
      bi,
    }),
    [lang, theme, setLang, toggleLang, setTheme, toggleTheme, bi],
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
