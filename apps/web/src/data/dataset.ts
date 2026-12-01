// Turns raw data into what the pages show: per-field summaries, current alerts and a
// history of alert changes. Works the same for demo files and (Phase 2) the API.
import { ALERT_SETTINGS, assessField, type Assessment } from './alerts'
import type { Device, Field, IrrigationEvent, Level, Observation, RawData, Reading } from './types'

export interface FieldSummary {
  field: Field
  assessment: Assessment
  observations: Observation[]
  readings: Reading[]
  irrigation: IrrigationEvent[]
  device: Device | null
  latestReading: Reading | null
  /** Most recent image that passes the cloud filter. */
  latestClear: Observation | null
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
  raw: RawData
  fields: FieldSummary[]
  byId: Map<string, FieldSummary>
  /** Alert changes in the last HISTORY_DAYS, newest first. */
  history: AlertEvent[]
  /** True if any value shown is demo data; the UI then shows "Demo data" labels. */
  hasDemo: boolean
  /** Who computed the current alerts: the backend (API mode) or this app (file mode). */
  alertsFrom: 'backend' | 'app'
}

const HISTORY_DAYS = 60
const DAY_MS = 86_400_000
const addDays = (isoDate: string, days: number) => new Date(Date.parse(isoDate + 'T00:00:00Z') + days * DAY_MS).toISOString().slice(0, 10)

export function buildDataset(raw: RawData): Dataset {
  const dates = [...raw.observations.map((o) => o.date), ...raw.readings.map((r) => r.timestamp.slice(0, 10))]
  const asOf = dates.reduce((max, d) => (d > max ? d : max), '0000-00-00')

  const fields = raw.fields.map((field): FieldSummary => {
    const observations = raw.observations.filter((o) => o.field_id === field.id).sort((a, b) => a.date.localeCompare(b.date))
    const readings = raw.readings.filter((r) => r.field_id === field.id).sort((a, b) => a.timestamp.localeCompare(b.timestamp))
    const irrigation = raw.irrigation.filter((e) => e.field_id === field.id).sort((a, b) => a.date.localeCompare(b.date))
    return {
      field,
      observations,
      readings,
      irrigation,
      device: raw.devices.find((d) => d.field_id === field.id) ?? null,
      latestReading: readings.at(-1) ?? null,
      latestClear: observations.filter((o) => o.cloud_pct <= ALERT_SETTINGS.MAX_CLOUD_PCT).at(-1) ?? null,
      // API mode: use the backend's result (same rule, proven identical by alert-golden.json).
      assessment: raw.alerts?.find((a) => a.field_id === field.id) ?? assessField({ field, observations, readings, irrigation, asOf }),
    }
  })
  const isDemo = (item: { source: string }) => item.source === 'demo'
  const hasDemo = [raw.fields, raw.observations, raw.readings, raw.devices].some((list) => list.some(isDemo))

  // History: re-run the rule for every day of the last HISTORY_DAYS and keep the changes.
  const history: AlertEvent[] = []
  for (const summary of fields) {
    let previous: Level | null = null
    for (let i = HISTORY_DAYS; i >= 0; i--) {
      const date = addDays(asOf, -i)
      const assessment = assessField({ ...summary, asOf: date })
      if (previous !== null && assessment.level !== previous) {
        history.push({ field_id: summary.field.id, date, level: assessment.level, previous, assessment })
      }
      previous = assessment.level
    }
  }
  history.sort((a, b) => b.date.localeCompare(a.date))

  return {
    asOf,
    raw,
    fields,
    byId: new Map(fields.map((f) => [f.field.id, f])),
    history,
    hasDemo,
    alertsFrom: raw.alerts ? 'backend' : 'app',
  }
}
