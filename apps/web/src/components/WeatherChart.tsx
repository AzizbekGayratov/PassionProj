// Daily rain and crop water demand (ET₀) for a field, from Open-Meteo (free, no account).
// It is MODELLED weather on a ~10 km grid, not a measurement on the field, and says so.
// Rain matters for reading the satellite: a rain shower also raises NDMI.
import { useEffect, useState } from 'react'
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useI18n } from '../i18n/i18n'

interface Day {
  date: string
  rain: number | null
  et0: number | null
}

const ms = (date: string) => Date.parse(date + 'T00:00:00Z')

async function loadWeather(lat: number, lon: number, from: string, to: string): Promise<Day[]> {
  const params = new URLSearchParams({
    latitude: lat.toFixed(3),
    longitude: lon.toFixed(3),
    start_date: from,
    end_date: to,
    daily: 'precipitation_sum,et0_fao_evapotranspiration',
    timezone: 'Asia/Tashkent',
  })
  const response = await fetch(`https://archive-api.open-meteo.com/v1/archive?${params}`)
  if (!response.ok) throw new Error(`Open-Meteo: HTTP ${response.status}`)
  const body = (await response.json()) as { daily: { time: string[]; precipitation_sum: (number | null)[]; et0_fao_evapotranspiration: (number | null)[] } }
  return body.daily.time.map((date, i) => ({ date, rain: body.daily.precipitation_sum[i], et0: body.daily.et0_fao_evapotranspiration[i] }))
}

export function WeatherChart({ lat, lon, from, to }: { lat: number; lon: number; from: string; to: string }) {
  const { t, formatDate, formatNumber, formatMonth } = useI18n()
  const [days, setDays] = useState<Day[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    loadWeather(lat, lon, from, to)
      .then((d) => !cancelled && setDays(d))
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [lat, lon, from, to])

  const ticks: number[] = []
  for (let d = new Date(from + 'T00:00:00Z'); d <= new Date(to + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1)) ticks.push(d.getTime())
  const data = (days ?? []).map((d) => ({ ...d, x: ms(d.date) }))

  return (
    <figure className="chart glass">
      <figcaption className="chart__title">
        {t('weather.title')} <span className="source-chip">{t('source.modelled')}</span>
      </figcaption>
      {failed ? (
        <p className="muted">{t('weather.error')}</p>
      ) : !days ? (
        <p className="muted">{t('weather.loading')}</p>
      ) : (
        <ResponsiveContainer width="100%" height={200}>
          <ComposedChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
            <XAxis
              dataKey="x"
              type="number"
              domain={[ms(from), ms(to)]}
              ticks={ticks}
              tickFormatter={(v: number) => formatMonth(new Date(v))}
              stroke="rgba(255,255,255,0.25)"
              tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
            />
            <YAxis unit=" mm" stroke="rgba(255,255,255,0.25)" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} width={56} />
            <Tooltip
              content={({ active, payload }) => {
                const row = active && payload?.[0]?.payload
                if (!row) return null
                return (
                  <div className="chart__tooltip">
                    <strong>{formatDate(row.date)}</strong>
                    <span>{t('weather.rain')}: {formatNumber(row.rain ?? 0, 1)} mm</span>
                    <span>{t('weather.et0')}: {formatNumber(row.et0 ?? 0, 1)} mm</span>
                  </div>
                )
              }}
            />
            <Legend wrapperStyle={{ fontSize: 12, color: 'var(--text-muted)' }} />
            <Bar dataKey="rain" name={t('weather.rain')} fill="#7BB3E6" barSize={3} isAnimationActive={false} />
            <Line dataKey="et0" name={t('weather.et0')} stroke="#EBDCC6" strokeWidth={2} dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      )}
      <p className="muted small">{t('weather.note')}</p>
    </figure>
  )
}
