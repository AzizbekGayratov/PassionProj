import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { createI18n, I18nContext } from './i18n'
import type { Lang } from './translations'

const STORAGE_KEY = 'lang'

function readSavedLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'en' || saved === 'uz') return saved
  } catch {
    // Storage can be blocked (private mode); fall back to English.
  }
  return 'en'
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(readSavedLang)

  useEffect(() => {
    document.documentElement.lang = lang
    try {
      localStorage.setItem(STORAGE_KEY, lang)
    } catch {
      // Not saved; the choice still works for this visit.
    }
  }, [lang])

  const value = useMemo(() => createI18n(lang, setLang), [lang])
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}
