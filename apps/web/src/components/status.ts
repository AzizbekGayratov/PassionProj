// How each alert level looks. Status is never colour-only: colour + icon + text label,
// and on the map also a different border style.
import { CircleCheck, CloudOff, Eye, TriangleAlert, type LucideIcon } from 'lucide-react'
import type { Level } from '../data/types'

export interface LevelStyle {
  color: string
  icon: LucideIcon
  /** Leaflet dashArray for the field outline. */
  dash: string | undefined
  weight: number
}

export const LEVEL_STYLE: Record<Level, LevelStyle> = {
  ok: { color: '#3DDC84', icon: CircleCheck, dash: undefined, weight: 2 },
  watch: { color: '#F4C430', icon: Eye, dash: '8 6', weight: 3 },
  inspect: { color: '#E8590C', icon: TriangleAlert, dash: undefined, weight: 4 },
  no_data: { color: '#8A9BA8', icon: CloudOff, dash: '2 6', weight: 2 },
}

/** Order used in legends, filters and the donut chart (most urgent first). */
export const LEVEL_ORDER: Level[] = ['inspect', 'watch', 'ok', 'no_data']

/** Report urgency colours (red is reserved for high urgency). Always shown with a text label. */
export const URGENCY_COLOR = { low: '#7BB3E6', medium: '#EBDCC6', high: '#D64545' } as const
