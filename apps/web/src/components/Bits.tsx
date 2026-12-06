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

/** The project logo: a green globe with an orbiting satellite (public/images/logo-mark.png,
 *  made from logo.jpg by tools/icons/make_icons.py). Decorative: the name is always next to it. */
export function BrandMark({ size = 32 }: { size?: number }) {
  return <img src="/images/logo-mark.png" width={size} height={size} alt="" className="brand-mark" decoding="async" />
}
