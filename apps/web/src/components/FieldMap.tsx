// The satellite map used on the Map, Field and Reports pages.
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect } from 'react'
import { CircleMarker, MapContainer, Marker, Polygon, Polyline, Popup, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import { Link } from 'react-router-dom'
import type { FieldSummary } from '../data/dataset'
import type { Device, Report } from '../data/types'
import { useI18n } from '../i18n/i18n'
import { fieldColor, type ColorMode } from './mapColors'
import { LEVEL_STYLE, URGENCY_COLOR } from './status'

const ESRI_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
const ESRI_ATTRIBUTION = 'Imagery &copy; Esri, Maxar, Earthstar Geographics, and the GIS User Community'


const fieldNumber = (id: string) => Number(id.split('-')[1])

// Detector marker: a small "radio" glyph in a round chip. Built as plain HTML for Leaflet.
function detectorIcon(device: Device) {
  const ring = device.status === 'online' ? '#3DDC84' : device.status === 'low_battery' ? '#F4C430' : '#8A9BA8'
  return L.divIcon({
    className: 'map-marker',
    iconSize: [30, 30],
    html: `<span class="map-marker__detector" style="--ring:${ring}">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
        <path d="M4.9 16.1a10 10 0 0 1 0-8.2M19.1 7.9a10 10 0 0 1 0 8.2M7.8 13.4a4 4 0 0 1 0-2.8M16.2 10.6a4 4 0 0 1 0 2.8"/>
        <circle cx="12" cy="12" r="1.6" fill="currentColor"/></svg></span>`,
  })
}

function reportIcon(report: Report) {
  const pending = report.sync_state !== 'synced'
  return L.divIcon({
    className: 'map-marker',
    iconSize: [26, 26],
    html: `<span class="map-marker__report${pending ? ' is-pending' : ''}" style="--urgency:${URGENCY_COLOR[report.urgency]}">!</span>`,
  })
}

/**
 * Keeps Leaflet's size in sync when its container changes size (layout settling, tabs,
 * rotation), and re-fits the fields into view until the user moves the map themselves.
 */
function AutoResize({ bounds }: { bounds: L.LatLngBounds }) {
  const map = useMap()
  useEffect(() => {
    let userMoved = false
    const container = map.getContainer()
    const markMoved = () => (userMoved = true)
    container.addEventListener('pointerdown', markMoved)
    container.addEventListener('wheel', markMoved)
    const observer = new ResizeObserver(() => {
      map.invalidateSize()
      if (!userMoved) map.fitBounds(bounds, { animate: false })
    })
    observer.observe(container)
    return () => {
      observer.disconnect()
      container.removeEventListener('pointerdown', markMoved)
      container.removeEventListener('wheel', markMoved)
    }
    // Only on mount: later bound changes (filters) should not move the user's view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map])
  return null
}

function ClickHandler({ onClick }: { onClick: (lat: number, lon: number) => void }) {
  useMapEvents({ click: (e) => onClick(e.latlng.lat, e.latlng.lng) })
  return null
}

/** Pans to the selected field when the selection changes from outside the map (e.g. the list). */
function FlyToSelected({ target }: { target: [number, number] | null }) {
  const map = useMap()
  useEffect(() => {
    if (target && !map.getBounds().pad(-0.15).contains(target)) map.panTo(target)
  }, [map, target])
  return null
}

export interface FieldMapProps {
  fields: FieldSummary[]
  colorMode?: ColorMode
  showFields?: boolean
  devices?: Device[]
  reports?: Report[]
  selectedId?: string | null
  onSelectField?: (id: string) => void
  onMapClick?: (lat: number, lon: number) => void
  /** A single pin, e.g. the location chosen in the report form. */
  pin?: [number, number] | null
  /** A field being drawn: its corners so far, [lat, lon]. */
  draft?: [number, number][]
  /** Fit the view to these fields on first render (defaults to all fields). */
  fitTo?: FieldSummary[]
  showLabels?: boolean
  className?: string
}

export function FieldMap({
  fields,
  colorMode = 'status',
  showFields = true,
  devices = [],
  reports = [],
  selectedId = null,
  onSelectField,
  onMapClick,
  pin = null,
  draft = [],
  fitTo,
  showLabels = true,
  className = '',
}: FieldMapProps) {
  const { t, formatDate } = useI18n()
  const bounds = L.latLngBounds((fitTo ?? fields).flatMap((f) => f.field.boundary)).pad(0.15)
  const selected = fields.find((f) => f.field.id === selectedId) ?? null

  return (
    <MapContainer bounds={bounds} className={`field-map ${className}`} maxZoom={18} zoomSnap={0.5} scrollWheelZoom>
      <TileLayer url={ESRI_URL} attribution={ESRI_ATTRIBUTION} maxNativeZoom={17} maxZoom={18} />
      <AutoResize bounds={bounds} />
      <FlyToSelected target={selected?.field.centroid ?? null} />
      {onMapClick && <ClickHandler onClick={onMapClick} />}

      {showFields &&
        fields.map((summary) => {
          const { level } = summary.assessment
          const style = LEVEL_STYLE[level]
          const color = fieldColor(summary, colorMode)
          const isSelected = summary.field.id === selectedId
          const Icon = style.icon
          return (
            <Polygon
              key={`${summary.field.id}-${colorMode}-${isSelected}`}
              positions={summary.field.boundary}
              pathOptions={{
                color: isSelected ? '#FFFFFF' : colorMode === 'status' ? color : 'rgba(255,255,255,0.85)',
                weight: isSelected ? style.weight + 2 : colorMode === 'status' ? style.weight : 1.5,
                dashArray: colorMode === 'status' && !isSelected ? style.dash : undefined,
                fillColor: color,
                fillOpacity: isSelected ? 0.5 : 0.38,
              }}
              eventHandlers={onSelectField ? { click: (e) => { L.DomEvent.stopPropagation(e); onSelectField(summary.field.id) } } : undefined}
            >
              {showLabels && (
                <Tooltip permanent direction="center" className="field-label" interactive={false}>
                  <Icon aria-hidden size={13} strokeWidth={2.6} color={style.color} />
                  <span>{fieldNumber(summary.field.id)}</span>
                  <span className="sr-only">{t(`level.${level}`)}</span>
                </Tooltip>
              )}
            </Polygon>
          )
        })}

      {devices.map((device) => (
        <Marker key={device.id} position={[device.lat, device.lon]} icon={detectorIcon(device)}>
          <Popup>
            <strong>{t('device.sensor', { id: device.id })}</strong>
            <br />
            {t(`device.${device.status}`)} · {t('device.lastSeen')}: {formatDate(device.last_seen, true)}
          </Popup>
        </Marker>
      ))}

      {reports.map((report) => (
        <Marker key={report.id} position={[report.lat, report.lon]} icon={reportIcon(report)}>
          <Popup>
            <strong>{report.title}</strong>
            <br />
            {t(`category.${report.category}`)} · {t(`urgency.${report.urgency}`)} · {t(`reportStatus.${report.status}`)}
            <br />
            <Link to="/reports">{t('nav.reports')}</Link>
          </Popup>
        </Marker>
      ))}

      {pin && <CircleMarker center={pin} radius={9} pathOptions={{ color: '#FFFFFF', weight: 3, fillColor: '#3DDC84', fillOpacity: 1 }} />}

      {draft.length >= 3 && <Polygon positions={draft} pathOptions={{ color: '#3DDC84', weight: 2, dashArray: '6 4', fillColor: '#3DDC84', fillOpacity: 0.2 }} />}
      {draft.length === 2 && <Polyline positions={draft} pathOptions={{ color: '#3DDC84', weight: 2, dashArray: '6 4' }} />}
      {draft.map((p, i) => (
        <CircleMarker key={i} center={p} radius={6} pathOptions={{ color: '#FFFFFF', weight: 2, fillColor: '#3DDC84', fillOpacity: 1 }} />
      ))}
    </MapContainer>
  )
}
