// API mode: reads everything from the FastAPI backend (VITE_API_URL).
// The backend returns the same formats as the /data files, so parsing is shared.
import type { Assessment } from './alerts'
import { featureToField } from './demoSource'
import type { Device, IrrigationEvent, Observation, RawData, Reading, Report } from './types'

async function getJson<T>(baseUrl: string, path: string): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`)
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`)
  return (await response.json()) as T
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

/** Sends a report (and optional photo) as multipart/form-data. Safe to repeat: the
 *  backend ignores a report id it already has. */
export async function postReport(baseUrl: string, report: Report, photo: Blob | null): Promise<Report> {
  const form = new FormData()
  const fields = ['id', 'category', 'title', 'description', 'lat', 'lon', 'urgency', 'created_at'] as const
  for (const key of fields) form.append(key, String(report[key]))
  if (photo) form.append('photo', photo, 'photo.jpg')
  const response = await fetch(`${baseUrl}/api/reports`, { method: 'POST', body: form })
  if (!response.ok) throw new Error(`POST /api/reports: HTTP ${response.status}`)
  return absolutePhoto(baseUrl, (await response.json()) as Report)
}
