// API mode: talks to the FastAPI backend (VITE_API_URL).
// The map gets light summaries (/api/summary); a field's full data is fetched when its
// page opens (/api/fields/{id}/detail); live updates ask only for what changed.
import { authHeader } from '../auth/authApi'
import type { Assessment } from './alerts'
import { withIndex, type AlertEvent, type Dataset, type FieldDetail, type FieldSummary } from './dataset'
import { featureToField, type GeoJsonFeature } from './demoSource'
import type { CropKey, Device, IrrigationEvent, Observation, Reading, Report } from './types'

/** An HTTP error answer from the backend (as opposed to no connection at all). */
export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** FastAPI puts the reason in "detail" (a string, or a list of validation errors). */
async function errorMessage(response: Response): Promise<string> {
  try {
    const body = await response.json()
    if (typeof body.detail === 'string') return body.detail
    if (Array.isArray(body.detail)) return body.detail.map((d: { loc?: string[]; msg: string }) => `${d.loc?.at(-1) ?? ''}: ${d.msg}`).join('; ')
  } catch {
    // not JSON
  }
  return `HTTP ${response.status}`
}

async function getJson<T>(baseUrl: string, path: string): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`)
  if (!response.ok) throw new ApiError(response.status, `${path}: ${await errorMessage(response)}`)
  return (await response.json()) as T
}

async function postJson<T>(baseUrl: string, path: string, body: unknown): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeader() }, body: JSON.stringify(body) })
  if (!response.ok) throw new ApiError(response.status, await errorMessage(response))
  return (await response.json()) as T
}

/** Photo paths from the API are relative ("/api/photos/R-0009"); make them absolute. */
const absolutePhoto = (baseUrl: string, report: Report): Report => ({
  ...report,
  photo: report.photo && report.photo.startsWith('/') ? `${baseUrl}${report.photo}` : report.photo,
})

// ---------------------------------------------------------------- reading

interface ApiFieldSummary extends GeoJsonFeature {
  assessment: Assessment
  latest_clear: Observation | null
  latest_reading: Reading | null
  device: Device | null
  updated_at: string | null
}

interface ApiSummary {
  as_of: string
  cursor: string
  fields: ApiFieldSummary[]
  devices: Device[] | null
}

const toSummary = (f: ApiFieldSummary): FieldSummary => ({
  field: featureToField(f),
  assessment: f.assessment,
  device: f.device,
  latestReading: f.latest_reading,
  latestClear: f.latest_clear,
  updatedAt: f.updated_at,
})

/** First load: every field's summary, the alert history and the community reports. */
export async function loadApiDataset(baseUrl: string): Promise<{ dataset: Dataset; cursor: string }> {
  const [summary, history, reports] = await Promise.all([
    getJson<ApiSummary>(baseUrl, '/api/summary'),
    getJson<AlertEvent[]>(baseUrl, '/api/alerts/history'),
    getJson<Report[]>(baseUrl, '/api/reports'),
  ])
  const dataset = withIndex({
    asOf: summary.as_of,
    fields: summary.fields.map(toSummary),
    devices: summary.devices ?? [],
    reports: reports.map((r) => absolutePhoto(baseUrl, r)),
    history,
    alertsFrom: 'backend',
    raw: null,
  })
  return { dataset, cursor: summary.cursor }
}

/** Live update: only what changed since `cursor`, merged into the current dataset.
 *  Returns null if nothing changed. */
export async function loadChanges(baseUrl: string, current: Dataset, cursor: string): Promise<{ dataset: Dataset; cursor: string } | null> {
  const since = encodeURIComponent(cursor)
  const [summary, newEvents] = await Promise.all([
    getJson<ApiSummary>(baseUrl, `/api/summary?since=${since}`),
    getJson<AlertEvent[]>(baseUrl, `/api/alerts/history?since=${since}`),
  ])
  if (summary.fields.length === 0 && newEvents.length === 0) return { dataset: current, cursor: summary.cursor }
  const changed = new Map(summary.fields.map((f) => [f.properties.id, toSummary(f)]))
  const fields = [...current.fields.map((f) => changed.get(f.field.id) ?? f), ...[...changed.values()].filter((f) => !current.byId.has(f.field.id))]
  const dataset = withIndex({
    ...current,
    asOf: summary.as_of ?? current.asOf,
    fields,
    devices: summary.devices ?? current.devices,
    history: [...newEvents, ...current.history].sort((a, b) => b.date.localeCompare(a.date)),
  })
  return { dataset, cursor: summary.cursor }
}

interface ApiFieldDetail extends ApiFieldSummary {
  observations: Observation[]
  irrigation: IrrigationEvent[]
  soil_daily: { date: string; value: number; source: string }[]
  history: AlertEvent[]
}

export async function loadApiDetail(baseUrl: string, id: string): Promise<FieldDetail> {
  const d = await getJson<ApiFieldDetail>(baseUrl, `/api/fields/${encodeURIComponent(id)}/detail`)
  return { observations: d.observations, irrigation: d.irrigation, soilDaily: d.soil_daily, history: d.history }
}

// ---------------------------------------------------------------- writing

/** Sends a report (and optional photo) as multipart/form-data. Safe to repeat: the
 *  backend ignores a report id it already has. */
export async function postReport(baseUrl: string, report: Report, photo: Blob | null): Promise<Report> {
  const form = new FormData()
  const fields = ['id', 'category', 'title', 'description', 'lat', 'lon', 'urgency', 'created_at'] as const
  for (const key of fields) form.append(key, String(report[key]))
  if (photo) form.append('photo', photo, 'photo.jpg')
  const response = await fetch(`${baseUrl}/api/reports`, { method: 'POST', body: form, headers: authHeader() })
  if (!response.ok) throw new ApiError(response.status, await errorMessage(response))
  return absolutePhoto(baseUrl, (await response.json()) as Report)
}

/** Reports an irrigation. Safe to repeat (same field + date is stored once). */
export async function postIrrigation(baseUrl: string, fieldId: string, date: string): Promise<void> {
  await postJson(baseUrl, '/api/irrigation', { field_id: fieldId, date })
}

export interface NewField {
  name: string
  crop: CropKey
  village: string
  /** Corner points as [lat, lon] (Leaflet order). */
  corners: [number, number][]
}

/** Registers a field drawn on the map. Returns its summary (alert: no satellite data yet). */
export async function postField(baseUrl: string, f: NewField): Promise<FieldSummary> {
  const ring = f.corners.map(([lat, lon]) => [lon, lat])
  const body = { name: f.name, crop: f.crop, village: f.village, boundary: { type: 'Polygon', coordinates: [[...ring, ring[0]]] } }
  return toSummary(await postJson<ApiFieldSummary>(baseUrl, '/api/fields', body))
}

