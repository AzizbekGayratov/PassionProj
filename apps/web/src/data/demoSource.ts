// Demo mode: reads the files in /data (the single source of truth) at build time.
import fieldsText from '../../../../data/fields.geojson?raw'
import observationsCsv from '../../../../data/timeseries/observations.csv?raw'
import readingsCsv from '../../../../data/timeseries/readings.csv?raw'
import irrigationCsv from '../../../../data/timeseries/irrigation.csv?raw'
import detectors from '../../../../data/demo/detectors.json'
import reports from '../../../../data/demo/reports.json'
import { parseCsv } from './csv'
import type { Device, Field, IrrigationEvent, Observation, RawData, Reading, Report } from './types'

export interface GeoJsonFeature {
  properties: Omit<Field, 'boundary' | 'centroid'>
  geometry: { type: 'Polygon'; coordinates: [number, number][][] }
}

/** Converts a GeoJSON feature ([lon, lat]) into our Field ([lat, lon], with a centroid). */
export function featureToField(feature: GeoJsonFeature): Field {
  const ring = feature.geometry.coordinates[0]
  // GeoJSON repeats the first point at the end; drop it.
  const points = ring.slice(0, -1).map(([lon, lat]) => [lat, lon] as [number, number])
  // Average of the corners: good enough for the simple, convex plot shapes we use.
  const centroid: [number, number] = [
    points.reduce((sum, p) => sum + p[0], 0) / points.length,
    points.reduce((sum, p) => sum + p[1], 0) / points.length,
  ]
  return { ...feature.properties, boundary: points, centroid }
}

export function loadDemoData(): RawData {
  const geojson = JSON.parse(fieldsText) as { features: GeoJsonFeature[] }
  return {
    fields: geojson.features.map(featureToField),
    observations: parseCsv<Observation>(observationsCsv),
    readings: parseCsv<Reading>(readingsCsv),
    irrigation: parseCsv<IrrigationEvent>(irrigationCsv),
    devices: detectors as Device[],
    reports: reports as Report[],
  }
}
