// The alert rule. Plain-language description: docs/data-format.md#alert-rule.
//
// Each field is compared with ITS OWN recent NDMI baseline. A satellite anomaly alone is
// never enough for "Inspection recommended": the ground sensor must show low soil
// moisture, and the field must not have been irrigated recently.
//
// The backend has a Python copy of this rule. Both must pass data/demo/alert-cases.json.

import defaultSettings from '../../../../data/alert-settings.json'
import type { Level } from './types'

export type AlertSettings = Omit<typeof defaultSettings, '_comment'>
export const ALERT_SETTINGS: AlertSettings = defaultSettings

/** The minimum data the rule needs. Full Observation/Reading objects also fit. */
export interface AssessmentInput {
  field: { id: string; refill_point_pct: number }
  observations: { date: string; ndmi: number; cloud_pct: number; source?: string }[]
  readings: { timestamp: string; soil_moisture: number; source?: string }[]
  irrigation: { date: string; source?: string }[]
  /** Evaluation date, YYYY-MM-DD. Data after this date is ignored. */
  asOf: string
}

export interface Evidence {
  image_date: string | null
  cloud_pct: number | null
  ndmi_latest: number | null
  ndmi_baseline_mean: number | null
  ndmi_z: number | null
  /** Positive = NDMI is lower than the baseline, in percent. */
  ndmi_pct_drop: number | null
  baseline_count: number
  soil_moisture: number | null
  refill_point_pct: number
  days_since_irrigation: number | null
}

export interface Assessment {
  field_id: string
  as_of: string
  level: Level
  /** Why the level is no_data, if it is. */
  no_data_reason: 'off_season' | 'stale_image' | 'short_baseline' | null
  checks: {
    satellite_anomaly: boolean | null
    /** null = no ground sensor on this field. */
    soil_low: boolean | null
    irrigated_recently: boolean
  }
  evidence: Evidence
}

const DAY_MS = 86_400_000
const dayNumber = (isoDate: string) => Math.floor(Date.parse(isoDate.slice(0, 10) + 'T00:00:00Z') / DAY_MS)
const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length
const std = (values: number[]) => {
  const m = mean(values)
  return Math.sqrt(mean(values.map((v) => (v - m) ** 2)))
}
// "+ 0" turns -0 into 0, so a tiny negative value never prints as "-0".
const round = (value: number, digits: number) => Number(value.toFixed(digits)) + 0

export function assessField(input: AssessmentInput, settings: AlertSettings = ALERT_SETTINGS): Assessment {
  const today = dayNumber(input.asOf)

  // 1. Clear-sky images up to the evaluation date, oldest first.
  const clear = input.observations
    .filter((o) => o.cloud_pct <= settings.MAX_CLOUD_PCT && dayNumber(o.date) <= today)
    .sort((a, b) => a.date.localeCompare(b.date))
  const latest = clear.at(-1) ?? null

  // 2. Baseline = clear images in the BASELINE_DAYS before the latest image.
  const baseline = latest
    ? clear.filter((o) => {
        const age = dayNumber(latest.date) - dayNumber(o.date)
        return age > 0 && age <= settings.BASELINE_DAYS
      })
    : []

  // 3. Ground sensor: mean soil moisture over the last SOIL_DAYS.
  //    Honesty rule: once a field has REAL satellite data, demo sensor readings are ignored,
  //    so an alert never mixes real and invented data.
  const realSatellite = input.observations.some((o) => o.source !== undefined && o.source !== 'demo')
  const recentSoil = input.readings
    .filter((r) => !(realSatellite && r.source === 'demo'))
    .filter((r) => {
      const age = today - dayNumber(r.timestamp)
      return age >= 0 && age < settings.SOIL_DAYS
    })
    .map((r) => r.soil_moisture)
  const soilMoisture = recentSoil.length > 0 ? round(mean(recentSoil), 1) : null

  // 4. Irrigation: days since the most recent event on or before today (demo events are
  //    ignored on real-satellite fields, like demo sensor readings).
  const pastIrrigation = input.irrigation
    .filter((e) => !(realSatellite && e.source === 'demo'))
    .map((e) => dayNumber(e.date))
    .filter((d) => d <= today)
  const daysSinceIrrigation = pastIrrigation.length > 0 ? today - Math.max(...pastIrrigation) : null
  const irrigatedRecently = daysSinceIrrigation !== null && daysSinceIrrigation <= settings.IRRIGATION_WINDOW_DAYS

  const soilLow = soilMoisture === null ? null : soilMoisture < input.field.refill_point_pct

  const evidence: Evidence = {
    image_date: latest?.date ?? null,
    cloud_pct: latest?.cloud_pct ?? null,
    ndmi_latest: latest?.ndmi ?? null,
    ndmi_baseline_mean: null,
    ndmi_z: null,
    ndmi_pct_drop: null,
    baseline_count: baseline.length,
    soil_moisture: soilMoisture,
    refill_point_pct: input.field.refill_point_pct,
    days_since_irrigation: daysSinceIrrigation,
  }
  const result = (level: Level, satelliteAnomaly: boolean | null, noData: Assessment['no_data_reason'] = null): Assessment => ({
    field_id: input.field.id,
    as_of: input.asOf,
    level,
    no_data_reason: noData,
    checks: { satellite_anomaly: satelliteAnomaly, soil_low: soilLow, irrigated_recently: irrigatedRecently },
    evidence,
  })

  // Outside the growing season fields are bare, dormant or under snow: the rule doesn't apply.
  if (!settings.GROWING_SEASON_MONTHS.includes(Number(input.asOf.slice(5, 7)))) return result('no_data', null, 'off_season')
  if (!latest || today - dayNumber(latest.date) > settings.STALE_DAYS) return result('no_data', null, 'stale_image')
  if (baseline.length < settings.MIN_BASELINE_OBS) return result('no_data', null, 'short_baseline')

  // 5. How unusual is the latest NDMI compared with this field's own baseline?
  const values = baseline.map((o) => o.ndmi)
  const baselineMean = mean(values)
  const z = (latest.ndmi - baselineMean) / Math.max(std(values), settings.MIN_STD)
  evidence.ndmi_baseline_mean = round(baselineMean, 3)
  evidence.ndmi_z = round(z, 2)
  evidence.ndmi_pct_drop = baselineMean !== 0 ? Math.round(((baselineMean - latest.ndmi) / Math.abs(baselineMean)) * 100) + 0 : null

  const satelliteAnomaly = z <= settings.Z_THRESHOLD

  // 6. Combine the checks.
  if (satelliteAnomaly && soilLow === true && !irrigatedRecently) return result('inspect', true)
  if (satelliteAnomaly) return result('watch', true)
  if (soilLow === true && !irrigatedRecently) return result('watch', false)
  return result('ok', false)
}
