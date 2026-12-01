// API mode: reads everything from the FastAPI backend (VITE_API_URL).
// The backend returns the same formats as the /data files, so parsing is shared.
import type { Assessment } from './alerts'
import { featureToField } from './demoSource'
import type { Device, IrrigationEvent, Observation, RawData, Reading, Report } from './types'

/** An HTTP error answer from the backend (as opposed to no connection at all). */
export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function getJson<T>(baseUrl: string, path: string): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`)
  if (!response.ok) throw new ApiError(response.status, `${path}: HTTP ${response.status}`)
  return (await response.json()) as T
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

/** Photo paths from the API are relative ("/uploads/x.jpg"); make them absolute. */
const absolutePhoto = (baseUrl: string, report: Report): Report => ({
  ...report,
  photo: report.photo && report.photo.startsWith('/') ? `${baseUrl}${report.photo}` : report.photo,
})

export async function loadApiData(baseUrl: string): Promise<RawData> {
  const [fields, observations, readings, irrigation, devices, reports, alerts] = await Promise.all([
    getJson<{ features: Parameters<typeof featureToField>[0][] }>(baseUrl, '/api/fields'),
    getJson<Observation[]>(baseUrl, '/api/observations'),
    getJson<Reading[]>(baseUrl, '/api/readings'),
    getJson<IrrigationEvent[]>(baseUrl, '/api/irrigation'),
    getJson<Device[]>(baseUrl, '/api/devices'),
    getJson<Report[]>(baseUrl, '/api/reports'),
    getJson<Assessment[]>(baseUrl, '/api/alerts'),
  ])
  return {
    fields: fields.features.map(featureToField),
    observations,
    readings,
    irrigation,
    devices,
    reports: reports.map((r) => absolutePhoto(baseUrl, r)),
    alerts,
  }
}

export interface LiveUpdate {
  readings: Reading[]
  devices: Device[]
  irrigation: IrrigationEvent[]
  alerts: Assessment[]
}

/** The small, fast-changing part of the data: only readings newer than `since`, plus the
 *  current devices, irrigation events and alerts. Polled every few seconds in API mode. */
export async function loadLiveUpdate(baseUrl: string, since: string): Promise<LiveUpdate> {
  const [readings, devices, irrigation, alerts] = await Promise.all([
    getJson<Reading[]>(baseUrl, `/api/readings?since=${encodeURIComponent(since)}`),
    getJson<Device[]>(baseUrl, '/api/devices'),
    getJson<IrrigationEvent[]>(baseUrl, '/api/irrigation'),
    getJson<Assessment[]>(baseUrl, '/api/alerts'),
  ])
  return { readings, devices, irrigation, alerts }
}

/** Sends a report (and optional photo) as multipart/form-data. Safe to repeat: the
 *  backend ignores a report id it already has. */
export async function postReport(baseUrl: string, report: Report, photo: Blob | null): Promise<Report> {
  const form = new FormData()
  const fields = ['id', 'category', 'title', 'description', 'lat', 'lon', 'urgency', 'created_at'] as const
  for (const key of fields) form.append(key, String(report[key]))
  if (photo) form.append('photo', photo, 'photo.jpg')
  const response = await fetch(`${baseUrl}/api/reports`, { method: 'POST', body: form })
  if (!response.ok) throw new ApiError(response.status, await errorMessage(response))
  return absolutePhoto(baseUrl, (await response.json()) as Report)
}
