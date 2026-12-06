// One measure over the season. Single series (the title names it), so no legend box for
// the series itself; the small key explains the extra marks (irrigation, cloudy images...).
import { CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useI18n } from '../i18n/i18n'

export interface SeriesPoint {
  /** Date as YYYY-MM-DD. */
  date: string
  value: number
  /** Cloudy images are drawn hollow and grey, and are not connected by the line. */
  cloudy?: boolean
}

interface Props {
  title: string
  points: SeriesPoint[]
  color: string
  unit?: string
  digits?: number
  yDomain?: [number, number]
  irrigationDates?: string[]
  /** Shaded window, e.g. the alert baseline. */
  band?: { from: string; to: string; label: string }
  /** Horizontal reference, e.g. the refill point. */
  threshold?: { value: number; label: string }
  /** Season shown on the x axis. */
  range: [string, string]
  /** Where the values come from, shown next to the title (e.g. "Sentinel-2", "Demo data"). */
  source?: string
}

const ms = (date: string) => Date.parse(date + 'T00:00:00Z')

export function TimeSeriesChart({ title, points, color, unit = '', digits = 2, yDomain, irrigationDates = [], band, threshold, range, source }: Props) {
  const { t, formatDate, formatNumber, formatMonth } = useI18n()
  const data = points.map((p) => ({ x: ms(p.date), date: p.date, clear: p.cloudy ? null : p.value, cloudy: p.cloudy ? p.value : null }))
  const hasCloudy = points.some((p) => p.cloudy)

  // One tick per month across the season.
  const ticks: number[] = []
  for (let d = new Date(range[0] + 'T00:00:00Z'); d <= new Date(range[1] + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1)) ticks.push(d.getTime())

  return (
    <figure className="chart glass">
      <figcaption className="chart__title">
        {title} {source && <span className="source-chip">{source}</span>}
      </figcaption>
      <div className="chart__plot">
        <ResponsiveContainer width="100%" height={220}>
          <ComposedChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
            <XAxis
              dataKey="x"
              type="number"
              domain={[ms(range[0]), ms(range[1])]}
              ticks={ticks}
              tickFormatter={(v: number) => formatMonth(new Date(v))}
              stroke="rgba(255,255,255,0.25)"
              tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
            />
            <YAxis
              domain={yDomain ?? ['auto', 'auto']}
              tickFormatter={(v: number) => formatNumber(v, unit === '%' ? 0 : 1)}
              stroke="rgba(255,255,255,0.25)"
              tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
              width={44}
            />
            {band && <ReferenceArea x1={ms(band.from)} x2={ms(band.to)} fill="#7BB3E6" fillOpacity={0.1} stroke="none" ifOverflow="hidden" />}
            {irrigationDates.map((d) => (
              <ReferenceLine key={d} x={ms(d)} stroke="rgba(255,255,255,0.28)" strokeDasharray="2 4" ifOverflow="hidden" />
            ))}
            {threshold && <ReferenceLine y={threshold.value} stroke="var(--sand-beige)" strokeDasharray="6 4" />}
            <Tooltip
              cursor={{ stroke: 'rgba(255,255,255,0.4)' }}
              content={({ active, payload }) => {
                const row = active && payload?.[0]?.payload
                if (!row) return null
                const value = row.clear ?? row.cloudy
                return (
                  <div className="chart__tooltip">
                    <strong>{formatDate(row.date)}</strong>
                    <span>
                      {formatNumber(value, digits)}
                      {unit}
                    </span>
                    {row.cloudy !== null && <small>{t('chart.cloudy')}</small>}
                  </div>
                )
              }}
            />
            <Line
              dataKey="clear"
              stroke={color}
              strokeWidth={2}
              // Dense daily series read better as a plain line; sparse image series show each image.
              dot={points.length > 60 ? false : { r: 2.5, fill: color, stroke: color }}
              activeDot={{ r: 5 }}
              connectNulls
              isAnimationActive={false}
            />
            <Line dataKey="cloudy" stroke="none" dot={{ r: 4, fill: 'var(--navy)', stroke: '#8A9BA8', strokeWidth: 1.5 }} activeDot={{ r: 5 }} isAnimationActive={false} legendType="none" />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <ul className="chart__key">
        {irrigationDates.length > 0 && (
          <li>
            <span className="chart__key-line chart__key-line--dashed" /> {t('chart.irrigation')}
          </li>
        )}
        {band && (
          <li>
            <span className="chart__key-band" /> {band.label}
          </li>
        )}
        {threshold && (
          <li>
            <span className="chart__key-line chart__key-line--threshold" /> {threshold.label} ({formatNumber(threshold.value, 0)}
            {unit})
          </li>
        )}
        {hasCloudy && (
          <li>
            <span className="chart__key-dot" /> {t('chart.cloudy')}
          </li>
        )}
      </ul>
      <details className="chart__table">
        <summary>{t('common.showTable')}</summary>
        <table>
          <thead>
            <tr>
              <th>{t('common.date')}</th>
              <th>{t('chart.value')}</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.date}>
                <td>{formatDate(p.date)}</td>
                <td>
                  {formatNumber(p.value, digits)}
                  {unit}
                  {p.cloudy ? ` · ${t('chart.cloudy')}` : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}
