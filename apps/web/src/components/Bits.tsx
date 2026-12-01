// Small shared pieces used on several pages.
import { FlaskConical, Info } from 'lucide-react'
import { useI18n } from '../i18n/i18n'

/** Shown next to any value that is not a real measurement. */
export function DemoChip({ show = true }: { show?: boolean }) {
  const { t } = useI18n()
  if (!show) return null
  return (
    <span className="demo-chip" title={t('common.demoBanner')}>
      <FlaskConical aria-hidden size={12} />
      {t('common.demoData')}
    </span>
  )
}

/** The satellite-index limitations note; required wherever indices are shown. */
export function LimitationsNote() {
  const { t } = useI18n()
  return (
    <aside className="limitations" aria-label={t('limitations.title')}>
      <Info aria-hidden size={18} />
      <div>
        <strong>{t('limitations.title')}</strong>
        <p>{t('limitations.text')}</p>
      </div>
    </aside>
  )
}

/** The project logo mark: a leaf inside a satellite orbit. */
export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="brand-mark">
      <circle cx="16" cy="16" r="15" fill="#0F5132" />
      <ellipse cx="16" cy="16" rx="13" ry="5.5" fill="none" stroke="#A5D6A7" strokeWidth="1.4" transform="rotate(-30 16 16)" />
      <path d="M11 21c0-6 4-10 11-11-1 7-5 11-11 11z" fill="#3DDC84" />
      <path d="M11 21l6-6" stroke="#0F5132" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="26.5" cy="9.5" r="2" fill="#7BB3E6" />
    </svg>
  )
}
