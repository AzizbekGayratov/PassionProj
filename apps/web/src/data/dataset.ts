// What the pages show, in two sizes:
//   - FieldSummary: one per field, light (outline, alert, latest image/reading, detector).
//     The map, home page and alert feed only need these, so they scale to many fields.
//   - FieldDetail: the full history of ONE field, loaded when its page opens.
// File mode builds both from the bundled files; API mode gets them from the backend.
import { ALERT_SETTINGS, assessField, type Assessment } from './alerts'
import type { Device, Field, IrrigationEvent, Level, Observation, RawData, Reading, Report } from './types'

export interface FieldSummary {
  field: Field
  assessment: Assessment
  device: Device | null
  latestReading: Reading | null
  /** Most recent image that passes the cloud filter. */
  latestClear: Observation | null
  /** When the backend last changed this field (API mode); used to refresh its page. */
  updatedAt: string | null
}

export interface FieldDetail {
  observations: Observation[]
  irrigation: IrrigationEvent[]
  /** Daily mean soil moisture from the field's sensor. */
  soilDaily: { date: string; value: number; source: string }[]
  /** This field's alert changes, newest first. */
  history: AlertEvent[]
}

/** A change in a field's alert level, e.g. ok → inspect on 18 Sep. */
export interface AlertEvent {
  field_id: string
  date: string
  level: Level
  previous: Level
  assessment: Assessment
}

export interface Dataset {
  /** The "today" of the data: the latest date that has any data. */
  asOf: string
  fields: FieldSummary[]
  byId: Map<string, FieldSummary>
  devices: Device[]
  reports: Report[]
  /** Alert changes in the last HISTORY_DAYS, newest first. */
  history: AlertEvent[]
  /** True if any value shown is demo data; the UI then shows "Demo data" labels. */
  hasDemo: boolean
  /** Who computed the alerts: the backend (API mode) or this app (file mode). */
  alertsFrom: 'backend' | 'app'
  /** File mode only: the bundled data, to build a field's detail on demand. */
  raw: RawData | null
}

const HISTORY_DAYS = 60
const DAY_MS = 86_400_000
const addDays = (isoDate: string, days: number) => new Date(Date.parse(isoDate + 'T00:00:00Z') + days * DAY_MS).toISOString().slice(0, 10)
const byDate = <T extends { date: string }>(a: T, b: T) => a.date.localeCompare(b.date)

export function withIndex(d: Omit<Dataset, 'byId' | 'hasDemo'>): Dataset {
  const isDemo = (item: { source: string }) => item.source === 'demo'
  const hasDemo = d.fields.some((f) => isDemo(f.field) || (f.latestClear && isDemo(f.latestClear)) || (f.latestReading && isDemo(f.latestReading))) || d.devices.some(isDemo)
  return { ...d, byId: new Map(d.fields.map((f) => [f.field.id, f])), hasDemo }
}

// ---------------------------------------------------------------- file mode

function fieldData(raw: RawData, id: string) {
  return {
    observations: raw.observations.filter((o) => o.field_id === id).sort(byDate),
    readings: raw.readings.filter((r) => r.field_id === id).sort((a, b) => a.timestamp.localeCompare(b.timestamp)),
    irrigation: raw.irrigation.filter((e) => e.field_id === id).sort(byDate),
  }
}

/** File mode: summaries and alert history for every field, computed in the browser. */
export function buildDataset(raw: RawData): Dataset {
  const dates = [...raw.observations.map((o) => o.date), ...raw.readings.map((r) => r.timestamp.slice(0, 10))]
  const asOf = dates.reduce((max, d) => (d > max ? d : max), '0000-00-00')

  const history: AlertEvent[] = []
  const fields = raw.fields.map((field): FieldSummary => {
    const { observations, readings, irrigation } = fieldData(raw, field.id)
    // History: re-run the rule for every day of the last HISTORY_DAYS and keep the changes.
    let previous: Level | null = null
    for (let i = HISTORY_DAYS; i >= 0; i--) {
      const date = addDays(asOf, -i)
      const assessment = assessField({ field, observations, readings, irrigation, asOf: date })
      if (previous !== null && assessment.level !== previous) history.push({ field_id: field.id, date, level: assessment.level, previous, assessment })
      previous = assessment.level
    }
    return {
      field,
      assessment: assessField({ field, observations, readings, irrigation, asOf }),
      device: raw.devices.find((d) => d.field_id === field.id) ?? null,
      latestReading: readings.at(-1) ?? null,
      latestClear: observations.filter((o) => o.cloud_pct <= ALERT_SETTINGS.MAX_CLOUD_PCT).at(-1) ?? null,
      updatedAt: null,
    }
  })
  history.sort((a, b) => b.date.localeCompare(a.date))
  return withIndex({ asOf, fields, devices: raw.devices, reports: raw.reports, history, alertsFrom: 'app', raw })
}

/** File mode: one field's full data. */
export function detailFromRaw(raw: RawData, dataset: Dataset, id: string): FieldDetail {
  const { observations, readings, irrigation } = fieldData(raw, id)
  const byDay = new Map<string, number[]>()
  for (const r of readings) byDay.set(r.timestamp.slice(0, 10), [...(byDay.get(r.timestamp.slice(0, 10)) ?? []), r.soil_moisture])
  const source = readings[0]?.source ?? 'demo'
  return {
    observations,
    irrigation,
    soilDaily: [...byDay].map(([date, values]) => ({ date, value: values.reduce((a, b) => a + b, 0) / values.length, source })),
    history: dataset.history.filter((e) => e.field_id === id),
  }
}
