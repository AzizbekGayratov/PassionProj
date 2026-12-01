// Colour scales for the map's "Colour fields by" modes.
import type { FieldSummary } from '../data/dataset'
import type { TranslationKey } from '../i18n/translations'
import { LEVEL_STYLE } from './status'

export type ColorMode = 'status' | 'ndvi' | 'ndmi'

export interface LegendItem {
  color: string
  labelKey: TranslationKey
  /** Extra text after the label, e.g. a value range. */
  detail?: string
}

// NDVI: sequential, one hue (green), darker = less vegetation.
const NDVI_STEPS = [
  { below: 0.25, color: '#3B5A2E' },
  { below: 0.45, color: '#5E8F3C' },
  { below: 0.65, color: '#8CC152' },
  { below: Infinity, color: '#C5E88A' },
]

// NDMI change: diverging, brown (drier than usual) ↔ grey (normal) ↔ blue (wetter).
const NDMI_STEPS = [
  { below: -2.5, color: '#A85A1C', labelKey: 'map.legend.ndmiMuchLower' as const, detail: 'z ≤ −2.5' },
  { below: -1.5, color: '#D9A15A', labelKey: 'map.legend.ndmiLower' as const, detail: '−2.5 < z ≤ −1.5' },
  { below: 1.5, color: '#9AA5AC', labelKey: 'map.legend.ndmiNormal' as const, detail: '|z| < 1.5' },
  { below: 2.5, color: '#79BFD6', labelKey: 'map.legend.ndmiHigher' as const, detail: '1.5 ≤ z < 2.5' },
  { below: Infinity, color: '#2F8FB8', labelKey: 'map.legend.ndmiMuchHigher' as const, detail: 'z ≥ 2.5' },
]
const NO_VALUE = '#5C6B75'

export function fieldColor(summary: FieldSummary, mode: ColorMode): string {
  if (mode === 'status') return LEVEL_STYLE[summary.assessment.level].color
  if (mode === 'ndvi') {
    const ndvi = summary.latestClear?.ndvi
    return ndvi === undefined ? NO_VALUE : NDVI_STEPS.find((s) => ndvi < s.below)!.color
  }
  const z = summary.assessment.evidence.ndmi_z
  // "below" boundaries are inclusive for the drier classes so z = −1.5 counts as "Lower".
  return z === null ? NO_VALUE : NDMI_STEPS.find((s, i) => (i < 2 ? z <= s.below : z < s.below))!.color
}

export function legendFor(mode: ColorMode): LegendItem[] {
  if (mode === 'ndvi') {
    return [
      { color: NDVI_STEPS[0].color, labelKey: 'map.legend.ndviLow', detail: '< 0.25' },
      { color: NDVI_STEPS[1].color, labelKey: 'metric.ndvi', detail: '0.25–0.45' },
      { color: NDVI_STEPS[2].color, labelKey: 'metric.ndvi', detail: '0.45–0.65' },
      { color: NDVI_STEPS[3].color, labelKey: 'map.legend.ndviHigh', detail: '≥ 0.65' },
    ]
  }
  if (mode === 'ndmi') return [...NDMI_STEPS.map(({ color, labelKey, detail }) => ({ color, labelKey, detail })), { color: NO_VALUE, labelKey: 'map.legend.noValue' }]
  return []
}
