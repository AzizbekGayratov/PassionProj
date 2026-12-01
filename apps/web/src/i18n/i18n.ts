// Language context: the current language, a t() function and date/number formatting.
import { createContext, useContext } from 'react'
import { brand } from '../brand'
import { translations, type Lang, type TranslationKey } from './translations'

export type Vars = Record<string, string | number>

export interface I18n {
  lang: Lang
  setLang: (lang: Lang) => void
  /** Translate a key; {name} placeholders are filled from vars ({brand} always). */
  t: (key: TranslationKey, vars?: Vars) => string
  /** "28 Sep 2026" / "28-sen, 2026", shown in Tashkent time. */
  formatDate: (iso: string, withTime?: boolean) => string
  formatNumber: (value: number, digits?: number) => string
  /** Short month name for chart axes, e.g. "Jun" / "iyun". */
  formatMonth: (date: Date) => string
}

const LOCALES: Record<Lang, string> = { en: 'en-GB', uz: 'uz-Latn-UZ' }

// Many browsers ship without Uzbek month names (they print "M08"), so we bring our own.
const UZ_MONTHS = ['yan', 'fev', 'mar', 'apr', 'may', 'iyun', 'iyul', 'avg', 'sen', 'okt', 'noy', 'dek']

/** Splits a date into parts in Tashkent time (or as-is for a plain calendar date). */
function dateParts(date: Date, isDateOnly: boolean) {
  const local = isDateOnly ? date : new Date(date.getTime() + 5 * 3_600_000) // Tashkent is UTC+5, no DST
  return {
    day: local.getUTCDate(),
    month: local.getUTCMonth(),
    year: local.getUTCFullYear(),
    time: `${String(local.getUTCHours()).padStart(2, '0')}:${String(local.getUTCMinutes()).padStart(2, '0')}`,
  }
}

export function createI18n(lang: Lang, setLang: (lang: Lang) => void): I18n {
  const locale = LOCALES[lang]
  return {
    lang,
    setLang,
    t: (key, vars = {}) => {
      const text: string = translations[lang][key] ?? translations.en[key] ?? key
      const all: Vars = { brand: brand.name, ...vars }
      return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in all ? String(all[name]) : match))
    },
    formatDate: (iso, withTime = false) => {
      // A plain date (YYYY-MM-DD) is a calendar day; don't shift it by time zone.
      const isDateOnly = iso.length === 10
      const date = new Date(isDateOnly ? iso + 'T12:00:00Z' : iso)
      if (lang === 'uz') {
        const p = dateParts(date, isDateOnly)
        return `${p.day}-${UZ_MONTHS[p.month]}, ${p.year}${withTime && !isDateOnly ? `, ${p.time}` : ''}`
      }
      return new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        ...(withTime && !isDateOnly ? { hour: '2-digit', minute: '2-digit' } : {}),
        timeZone: isDateOnly ? 'UTC' : 'Asia/Tashkent',
      }).format(date)
    },
    formatNumber: (value, digits = 2) =>
      new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value),
    formatMonth: (date) =>
      lang === 'uz' ? UZ_MONTHS[date.getUTCMonth()] : new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' }).format(date),
  }
}

export const I18nContext = createContext<I18n>(createI18n('en', () => {}))

export const useI18n = () => useContext(I18nContext)
