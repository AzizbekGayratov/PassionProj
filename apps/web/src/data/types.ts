// Data types. They mirror docs/data-format.md: change both together.

export type CropKey = 'wheat' | 'cotton' | 'maize' | 'vegetables' | 'orchard' | 'alfalfa' | 'other'

/** Alert level of a field. See docs/data-format.md#alert-rule. */
export type Level = 'ok' | 'watch' | 'inspect' | 'no_data'

export interface Field {
  id: string
  name: string | null
  crop: CropKey
  area_ha: number
  village: string
  refill_point_pct: number
  source: string
  /** Outer ring as [lat, lon] pairs (Leaflet order). */
  boundary: [number, number][]
  /** Computed from the boundary, [lat, lon]. */
  centroid: [number, number]
}

export interface Observation {
  field_id: string
  date: string
  ndvi: number
  ndmi: number
  cloud_pct: number
  source: string
}

export interface Reading {
  device_id: string
  field_id: string
  timestamp: string
  soil_moisture: number
  soil_temp: number
  air_temp: number
  humidity: number
  battery_pct: number
  rssi: number
  source: string
}

export interface IrrigationEvent {
  field_id: string
  date: string
  source: string
}

export type DeviceStatus = 'online' | 'offline' | 'low_battery'

export interface Device {
  id: string
  field_id: string
  lat: number
  lon: number
  status: DeviceStatus
  last_seen: string
  firmware_version: string
  source: string
}

export type ReportCategory = 'crop_issue' | 'water_stress' | 'blocked_canal' | 'equipment_malfunction' | 'other'
export type Urgency = 'low' | 'medium' | 'high'
export type ReportStatus = 'reported' | 'under_review' | 'field_verified' | 'resolved'
export type SyncState = 'synced' | 'pending' | 'failed'

export interface Report {
  id: string
  category: ReportCategory
  title: string
  description: string
  lat: number
  lon: number
  urgency: Urgency
  /** URL of the photo, or null. */
  photo: string | null
  status: ReportStatus
  created_at: string
  sync_state: SyncState
  source: string
}

/** Everything the data source provides. */
export interface RawData {
  fields: Field[]
  observations: Observation[]
  readings: Reading[]
  irrigation: IrrigationEvent[]
  devices: Device[]
  reports: Report[]
  /** Current alerts computed by the backend (API mode). In file mode the app computes them. */
  alerts?: import('./alerts').Assessment[]
}
