// Generates the DEMO data set in /data. Everything written here is labelled source = "demo".
//
//   node tools/demo-data/generate.mjs
//
// It is deterministic (seeded random numbers), so running it again gives identical files.
// How it works, per field, one day at a time from 1 Mar to 30 Sep 2026:
//   1. Soil moisture: jumps up on irrigation (and a little on spring rain), then dries out
//      faster in hot months.
//   2. Water stress builds up while soil moisture is below the field's refill point.
//   3. NDVI and NDMI follow a crop-specific seasonal curve. NDMI runs ~12 days ahead of
//      NDVI (the offset found in the Kashkadarya paper). Stress lowers NDMI quickly and
//      NDVI only slowly and later.
//   4. Every 5 days there is a "Sentinel-2" image with a cloud percentage. Cloudy images
//      read lower than reality, the same way real cloud contamination does.

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data')
const START = Date.UTC(2026, 2, 1) // 1 Mar 2026
const DAYS = 214 // through 30 Sep 2026
const DAY_MS = 86_400_000

// ---------- seeded random numbers ----------
let seed = 20260301
function random() {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const noise = (size) => (random() * 2 - 1) * size
const round = (value, digits) => Number(value.toFixed(digits))

// ---------- helpers ----------
const smoothstep = (from, to, t) => {
  const x = Math.min(1, Math.max(0, (t - from) / (to - from)))
  return x * x * (3 - 2 * x)
}
const dateOf = (day) => new Date(START + day * DAY_MS).toISOString().slice(0, 10)
const everyNDays = (from, to, step) => {
  const days = []
  for (let d = from; d <= to; d += step) days.push(d)
  return days
}
const day = (month, dayOfMonth) => (Date.UTC(2026, month - 1, dayOfMonth) - START) / DAY_MS

// Crop canopy curves: 0 = bare soil, 1 = full canopy, as a function of day number t.
const CANOPY = {
  // Winter wheat: already green in March, peaks late April, harvested mid-June.
  wheat: (t) => (t > day(6, 14) ? 0.04 : 0.45 + 0.55 * smoothstep(0, 50, t) - 0.75 * smoothstep(80, 105, t)),
  // Cotton: sown mid-April, peaks late July / August, matures and is defoliated from October.
  cotton: (t) => smoothstep(day(5, 5), day(7, 25), t) * (1 - 0.6 * smoothstep(day(10, 1), day(11, 15), t)),
  // Maize: sown early May, peaks mid-August, dries down from mid-September.
  maize: (t) => smoothstep(day(5, 20), day(7, 30), t) * (1 - 0.5 * smoothstep(day(9, 20), day(10, 30), t)),
  // Vegetables (tomato/pepper): planted late April, steady through September.
  vegetables: (t) => smoothstep(day(5, 1), day(6, 25), t) * (1 - 0.3 * smoothstep(day(9, 5), day(10, 30), t)),
  // Orchard: leaf-out in March–April, steady in summer.
  orchard: (t) => 0.25 + 0.75 * smoothstep(day(3, 15), day(5, 10), t),
}
const NDVI_RANGE = { wheat: [0.16, 0.8], cotton: [0.14, 0.76], maize: [0.15, 0.82], vegetables: [0.15, 0.66], orchard: [0.2, 0.66] }
const NDMI_RANGE = { wheat: [-0.06, 0.38], cotton: [-0.07, 0.36], maize: [-0.06, 0.4], vegetables: [-0.06, 0.32], orchard: [0.0, 0.3] }
const NDMI_LEAD_DAYS = 12

// ---------- the 6 demo fields ----------
// Polygons were traced on Esri World Imagery around 39.03 N, 66.89 E (east of Shahrisabz).
// [longitude, latitude] pairs, GeoJSON order.
const FIELDS = [
  {
    id: 'SHA-001', crop: 'wheat', refill: 20, device: null,
    irrigation: [day(3, 24), day(4, 14), day(5, 4), day(5, 22)],
    ring: [[66.87611, 39.03461], [66.88118, 39.03449], [66.88124, 39.03074], [66.87602, 39.0308]],
  },
  {
    id: 'SHA-002', crop: 'cotton', refill: 22, device: 'DET-01',
    irrigation: everyNDays(day(5, 28), day(9, 28), 11),
    ring: [[66.88424, 39.03521], [66.89579, 39.03389], [66.8957, 39.03272], [66.88535, 39.03374]],
  },
  {
    // The "story" field: irrigation stops after 3 Sep (a blocked canal is reported on
    // 10 Sep), soil moisture falls below the refill point and NDMI drops.
    id: 'SHA-003', crop: 'maize', refill: 22, device: 'DET-02',
    irrigation: everyNDays(day(5, 26), day(9, 3), 10),
    ring: [[66.88874, 39.03332], [66.89564, 39.03269], [66.89558, 39.03176], [66.88928, 39.03188]],
  },
  {
    id: 'SHA-004', crop: 'cotton', refill: 22, device: null,
    irrigation: everyNDays(day(5, 30), day(9, 24), 11),
    ring: [[66.8816, 39.03056], [66.88865, 39.03011], [66.887, 39.0281], [66.88205, 39.0281]],
  },
  {
    // No sensor here, so the most the alert rule can say is "Watch".
    id: 'SHA-005', crop: 'vegetables', refill: 24, device: null,
    irrigation: everyNDays(day(5, 2), day(9, 8), 8),
    ring: [[66.89135, 39.03164], [66.89591, 39.0317], [66.89591, 39.0284], [66.8909, 39.02825]],
  },
  {
    id: 'SHA-006', crop: 'orchard', refill: 20, device: 'DET-03',
    irrigation: everyNDays(day(4, 20), day(9, 25), 14),
    ring: [[66.88766, 39.03905], [66.8927, 39.03884], [66.89585, 39.03755], [66.89585, 39.03506], [66.88835, 39.03686], [66.88766, 39.03704]],
  },
]

function areaHectares(ring) {
  const lat0 = (ring[0][1] * Math.PI) / 180
  const pts = ring.map(([lon, lat]) => [lon * 111_320 * Math.cos(lat0), lat * 110_540])
  let twiceArea = 0
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i]
    const [x2, y2] = pts[(i + 1) % pts.length]
    twiceArea += x1 * y2 - x2 * y1
  }
  return round(Math.abs(twiceArea) / 2 / 10_000, 1)
}

// ---------- weather (same for all fields) ----------
const weather = []
for (let t = 0; t < DAYS; t++) {
  // 0..1 heat index: ~0.15 on 1 Mar, 1.0 in mid-July, ~0.6 at the end of September.
  const season = 0.5 + 0.5 * Math.cos(((t - day(7, 16)) / 365) * 2 * Math.PI)
  weather.push({
    airMean: 10 + 21 * season + noise(1.5),
    soilMean: 8 + 19 * season + noise(0.8),
    humidityMean: 72 - 42 * season + noise(4),
    dryingRate: 0.015 + 0.065 * season, // fraction of plant-available water lost per day
    rain: t < day(5, 10) && random() < 0.08 ? 3 + random() * 5 : 0,
  })
}

// Sentinel-2 image dates (every 5 days) and cloud cover, shared by all fields (same tile).
const imageDays = everyNDays(1, DAYS - 1, 5)
const cloudByDay = new Map(
  imageDays.map((t) => {
    const cloudChance = t < day(5, 1) ? 0.4 : t < day(6, 1) ? 0.15 : t < day(9, 1) ? 0.04 : 0.08
    const cloudy = t < DAYS - 20 && random() < cloudChance // keep the last weeks clear for the demo
    return [t, cloudy ? Math.round(30 + random() * 60) : Math.round(random() * 8)]
  }),
)

// ---------- simulate ----------
const WILTING = 10
const FULL = 34
const observations = []
const readings = []
const irrigationRows = []

for (const field of FIELDS) {
  const irrigated = new Set(field.irrigation)
  let soil = 28
  let stress = 0
  const stressHistory = []

  for (let t = 0; t < DAYS; t++) {
    const w = weather[t]
    if (irrigated.has(t)) soil = FULL - random() * 2
    soil = Math.min(FULL, soil + w.rain)
    const usesWater = 0.4 + 0.6 * CANOPY[field.crop](t)
    soil = WILTING + (soil - WILTING) * Math.exp(-w.dryingRate * usesWater)

    // Stress builds while soil is below the refill point, and fades after watering.
    stress = soil < field.refill ? stress + (field.refill - soil) / field.refill : stress * 0.6
    stressHistory.push(stress)

    if (field.device) {
      for (const hour of [0, 6, 12, 18]) {
        const diurnal = Math.sin(((hour - 9) / 24) * 2 * Math.PI)
        const battery = field.device === 'DET-03' ? 62 - (t / DAYS) * 46 : 88 + 6 * diurnal
        readings.push({
          device_id: field.device,
          field_id: field.id,
          timestamp: new Date(START + t * DAY_MS + hour * 3_600_000).toISOString().replace('.000', ''),
          soil_moisture: round(soil + noise(0.4), 1),
          soil_temp: round(w.soilMean + 2.5 * diurnal + noise(0.3), 1),
          air_temp: round(w.airMean + 7 * diurnal + noise(0.6), 1),
          humidity: Math.round(Math.min(98, Math.max(12, w.humidityMean - 15 * diurnal + noise(3)))),
          battery_pct: Math.round(Math.max(5, battery + noise(1))),
          rssi: Math.round(-72 + noise(7)),
          source: 'demo',
        })
      }
    }
  }

  for (const t of imageDays) {
    const [ndviMin, ndviMax] = NDVI_RANGE[field.crop]
    const [ndmiMin, ndmiMax] = NDMI_RANGE[field.crop]
    const canopyNow = CANOPY[field.crop](t)
    const canopyAhead = CANOPY[field.crop](Math.min(t + NDMI_LEAD_DAYS, DAYS + 40))
    const stressNow = stressHistory[t]
    const stressLagged = stressHistory[Math.max(0, t - 8)]
    const recentlyWet = field.irrigation.some((d) => t - d >= 0 && t - d <= 2) ? 0.02 : 0
    const cloud = cloudByDay.get(t)
    // Cloud and haze pull both indices towards ~0 (clouds are bright in all bands).
    const cloudMix = cloud > 20 ? (cloud / 100) * 0.85 : 0

    let ndvi = ndviMin + (ndviMax - ndviMin) * canopyNow - Math.min(0.12, 0.012 * stressLagged)
    let ndmi = ndmiMin + (ndmiMax - ndmiMin) * canopyAhead - Math.min(0.15, 0.02 * stressNow) + recentlyWet
    ndvi = (ndvi + noise(0.012)) * (1 - cloudMix) + 0.05 * cloudMix
    ndmi = (ndmi + noise(0.01)) * (1 - cloudMix) - 0.03 * cloudMix

    observations.push({ field_id: field.id, date: dateOf(t), ndvi: round(ndvi, 3), ndmi: round(ndmi, 3), cloud_pct: cloud, source: 'demo' })
  }

  for (const t of field.irrigation) irrigationRows.push({ field_id: field.id, date: dateOf(t), source: 'demo' })
}

// ---------- write files ----------
function toCsv(rows) {
  const header = Object.keys(rows[0])
  return [header.join(','), ...rows.map((row) => header.map((key) => row[key]).join(','))].join('\n') + '\n'
}

const fieldsGeoJson = {
  type: 'FeatureCollection',
  features: FIELDS.map((field) => ({
    type: 'Feature',
    properties: {
      id: field.id,
      name: null,
      crop: field.crop,
      area_ha: areaHectares(field.ring),
      village: 'Shahrisabz district',
      refill_point_pct: field.refill,
      source: 'demo',
    },
    geometry: { type: 'Polygon', coordinates: [[...field.ring, field.ring[0]]] },
  })),
}

mkdirSync(join(DATA_DIR, 'timeseries'), { recursive: true })
writeFileSync(join(DATA_DIR, 'fields.geojson'), JSON.stringify(fieldsGeoJson, null, 2) + '\n')
writeFileSync(join(DATA_DIR, 'timeseries', 'observations.csv'), toCsv(observations))
writeFileSync(join(DATA_DIR, 'timeseries', 'readings.csv'), toCsv(readings))
writeFileSync(join(DATA_DIR, 'timeseries', 'irrigation.csv'), toCsv(irrigationRows))

console.log(
  `Wrote ${FIELDS.length} fields, ${observations.length} observations, ${readings.length} readings, ` +
    `${irrigationRows.length} irrigation events to ${DATA_DIR}`,
)
