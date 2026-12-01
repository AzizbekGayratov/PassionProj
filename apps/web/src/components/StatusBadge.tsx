import type { CSSProperties } from 'react'
import type { Level } from '../data/types'
import { useI18n } from '../i18n/i18n'
import { LEVEL_STYLE } from './status'

export function StatusBadge({ level, size = 'md' }: { level: Level; size?: 'sm' | 'md' | 'lg' }) {
  const { t } = useI18n()
  const { color, icon: Icon } = LEVEL_STYLE[level]
  return (
    <span className={`status-badge status-badge--${size}`} style={{ '--status': color } as CSSProperties}>
      <Icon aria-hidden size={size === 'lg' ? 18 : 14} strokeWidth={2.4} />
      {t(`level.${level}`)}
    </span>
  )
}
