// Field details: status, metrics, the alert in plain language, charts, alert history.
import { ArrowLeft, BatteryLow, BatteryMedium, CircleCheck, CircleMinus, CloudUpload, Droplets, Radio, TriangleAlert } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { DemoChip, LimitationsNote } from '../components/Bits'
import { FieldMap } from '../components/FieldMap'
import { LEVEL_STYLE } from '../components/status'
import { StatusBadge } from '../components/StatusBadge'
import { TimeSeriesChart } from '../components/TimeSeriesChart'
import { WeatherChart } from '../components/WeatherChart'
import { ALERT_SETTINGS } from '../data/alerts'
import type { FieldDetail, FieldSummary } from '../data/dataset'
import { explainAssessment } from '../data/explain'
import { USES_API } from '../data/source'
import { useData } from '../data/useData'
import { useI18n } from '../i18n/i18n'

const DAY_MS = 86_400_000
const LEVEL_PRIORITY = { inspect: 0, watch: 1, no_data: 2, ok: 3 } as const
const shiftDate = (date: string, days: number) => new Date(Date.parse(date + 'T00:00:00Z') + days * DAY_MS).toISOString().slice(0, 10)

/** Loads one field's full data when its page opens, and again when the field changes
 *  (a live reading, an irrigation report). */
function useFieldDetail(id: string, version: string | null) {
  const { loadDetail } = useData()
  const [state, setState] = useState<{ id: string; detail: FieldDetail | null; failed: boolean }>({ id, detail: null, failed: false })
  useEffect(() => {
    let cancelled = false
    loadDetail(id)
      .then((detail) => !cancelled && setState({ id, detail, failed: false }))
      .catch(() => !cancelled && setState((s) => ({ id, detail: s.id === id ? s.detail : null, failed: true })))
    return () => {
      cancelled = true
    }
  }, [id, version, loadDetail])
  return state.id === id ? state : { id, detail: null, failed: false }
}

/** "Report irrigation": saved on the phone first, then sent (works offline too). */
function IrrigationPanel({ fieldId }: { fieldId: string }) {
  const { t, formatDate } = useI18n()
  const { dataset, addIrrigation, localIrrigation } = useData()
  const today = new Date().toISOString().slice(0, 10)
  const [date, setDate] = useState(dataset.asOf <= today ? dataset.asOf : today)
  const [saved, setSaved] = useState(false)
  const mine = localIrrigation.filter((i) => i.field_id === fieldId && i.sync_state !== 'synced')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    await addIrrigation(fieldId, date)
    setSaved(true)
  }

  return (
    <section className="glass card irrigation-panel">
      <h2 className="about-card-title">
        <Droplets aria-hidden size={20} /> {t('irrigation.title')}
      </h2>
      <p className="muted small">{t('irrigation.hint')}</p>
      <form onSubmit={submit} className="irrigation-panel__form">
        <label>
          <span className="field-label-text">{t('irrigation.date')}</span>
          <input type="date" className="input" value={date} max={today} min="2020-01-01" onChange={(e) => setDate(e.target.value)} required />
        </label>
        <button type="submit" className="btn btn--primary">
          {t('irrigation.submit')}
        </button>
      </form>
      {saved && <p className="small">{t(USES_API ? 'irrigation.saved' : 'irrigation.fileMode')}</p>}
      {mine.length > 0 && (
        <ul className="irrigation-panel__pending">
          {mine.map((i) => (
            <li key={i.key}>
              <CloudUpload aria-hidden size={14} /> {t('irrigation.pendingItem', { date: formatDate(i.date) })}{' '}
              <span className="pill pill--pending">{t(`sync.${i.sync_state}`)}</span>
              {i.error && <span className="form-error small"> {i.error}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function useFieldName() {
  const { t } = useI18n()
  return (summary: FieldSummary) => summary.field.name ?? t('common.fieldN', { n: Number(summary.field.id.replace(/\D/g, '')) })
}

function CheckRow({ active, unknown, label }: { active: boolean; unknown?: boolean; label: string }) {
  const { t } = useI18n()
  const Icon = unknown ? CircleMinus : active ? TriangleAlert : CircleCheck
  return (
    <li className={`check-row${active ? ' is-active' : ''}`}>
      <Icon aria-hidden size={18} />
      <span>{label}</span>
      <strong>{unknown ? t('field.check.noSensor') : active ? t('common.yes') : t('common.no')}</strong>
    </li>
  )
}

function AlertPanel({ summary }: { summary: FieldSummary }) {
  const i18n = useI18n()
  const { t } = i18n
  const a = summary.assessment
  const { reasons, recommendation } = explainAssessment(a, i18n)
  const style = LEVEL_STYLE[a.level]
  const Icon = style.icon
  return (
    <section className="alert-panel glass" style={{ borderColor: style.color }}>
      <header>
        <Icon aria-hidden size={26} color={style.color} />
        <h2>{t(`field.alert.${a.level}`)}</h2>
      </header>
      <h3 className="section-title">{t('field.why')}</h3>
      <ul className="alert-panel__reasons">
        {reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
      {a.level !== 'no_data' && (
        <>
          <h3 className="section-title">{t('field.checks')}</h3>
          <ul className="checks">
            <CheckRow active={a.checks.satellite_anomaly === true} label={t('field.check.satellite')} />
            <CheckRow active={a.checks.soil_low === true} unknown={a.checks.soil_low === null} label={t('field.check.soil')} />
            <CheckRow active={!a.checks.irrigated_recently} label={t('field.check.irrigation', { n: ALERT_SETTINGS.IRRIGATION_WINDOW_DAYS })} />
          </ul>
        </>
      )}
      <h3 className="section-title">{t('field.recommendation')}</h3>
      <p className="alert-panel__rec">{recommendation}</p>
    </section>
  )
}

function SensorCard({ summary }: { summary: FieldSummary }) {
  const { t, formatDate, formatNumber } = useI18n()
  const { device, latestReading: r } = summary
  if (!device || !r) return null
  const BatteryIcon = r.battery_pct < 25 ? BatteryLow : BatteryMedium
  return (
    <section className="sensor-card glass card">
      <header>
        <Radio aria-hidden size={18} />
        <h2>{t('device.sensor', { id: device.id })}</h2>
        <span className="pill">{t(`device.${device.status}`)}</span>
      </header>
      <dl>
        <div><dt>{t('device.battery')}</dt><dd><BatteryIcon aria-hidden size={16} /> {r.battery_pct}%</dd></div>
        <div><dt>{t('device.signal')}</dt><dd>{r.rssi} dBm</dd></div>
        <div><dt>{t('device.soilTemp')}</dt><dd>{formatNumber(r.soil_temp, 1)} °C</dd></div>
        <div><dt>{t('device.airTemp')}</dt><dd>{formatNumber(r.air_temp, 1)} °C</dd></div>
        <div><dt>{t('device.humidity')}</dt><dd>{r.humidity}%</dd></div>
        <div><dt>{t('device.lastSeen')}</dt><dd>{formatDate(device.last_seen, true)}</dd></div>
      </dl>
    </section>
  )
}

function AlertFeed({ currentId }: { currentId: string }) {
  const { t, formatDate } = useI18n()
  const { dataset } = useData()
  const name = useFieldName()
  const events = dataset.history.slice(0, 8)
  return (
    <section className="glass card">
      <h2 className="section-title">{t('field.recentAlerts')} · {t('field.recentAlerts.all')}</h2>
      {events.length === 0 ? (
        <p className="muted">{t('field.recentAlerts.empty')}</p>
      ) : (
        <ul className="feed">
          {events.map((e) => {
            const summary = dataset.byId.get(e.field_id)
            if (!summary) return null
            return (
              <li key={`${e.field_id}-${e.date}`} className={e.field_id === currentId ? 'is-current' : ''}>
                <time>{formatDate(e.date)}</time>
                <Link to={`/field/${e.field_id}`}>{name(summary)}</Link>
                <span className="feed__change">
                  <StatusBadge level={e.previous} size="sm" /> → <StatusBadge level={e.level} size="sm" />
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export function FieldPage() {
  const { id = '' } = useParams()
  const { dataset, setSelectedFieldId } = useData()
  const { t, formatDate, formatNumber } = useI18n()
  const name = useFieldName()
  const summary = dataset.byId.get(id)
  const { detail, failed } = useFieldDetail(id, summary?.updatedAt ?? null)

  useEffect(() => {
    if (summary) setSelectedFieldId(summary.field.id)
  }, [summary, setSelectedFieldId])

  if (!summary) {
    return (
      <div className="page-message">
        <p>{t('field.notFound')}</p>
        <Link to="/map">{t('common.backToMap')}</Link>
      </div>
    )
  }

  const { field, assessment, latestClear } = summary
  const e = assessment.evidence
  const observations = detail?.observations ?? []
  const irrigation = detail?.irrigation ?? []
  // Charts show the last 12 months (a field may have years of Sentinel-2 history).
  const chartStart = shiftDate(dataset.asOf, -365)
  const firstDate = observations.find((o) => o.date >= chartStart)?.date ?? chartStart
  const range: [string, string] = [firstDate > chartStart ? firstDate : chartStart, dataset.asOf]
  const inRange = <T extends { date: string }>(list: T[]) => list.filter((x) => x.date >= range[0])
  const realSatellite = observations.some((o) => o.source !== 'demo')
  const irrigationDates = irrigation
    .filter((i) => !(realSatellite && i.source === 'demo')) // same honesty rule as the alerts
    .map((i) => i.date)
    .filter((d) => d >= range[0])
  const isCloudy = (cloud: number) => cloud > ALERT_SETTINGS.MAX_CLOUD_PCT
  const ndvi = inRange(observations).map((o) => ({ date: o.date, value: o.ndvi, cloudy: isCloudy(o.cloud_pct) }))
  const ndmi = inRange(observations).map((o) => ({ date: o.date, value: o.ndmi, cloudy: isCloudy(o.cloud_pct) }))
  const soil = inRange(detail?.soilDaily ?? [])
  const lastIrrigation = e.days_since_irrigation === null ? null : shiftDate(assessment.as_of, -e.days_since_irrigation)
  // Each chart says where its numbers come from.
  const sourceLabel = (source: string | undefined) =>
    !source ? undefined : source === 'demo' ? t('common.demoData') : source === 'Sentinel-2' ? t('source.sentinel') : t('source.sensor')
  const satelliteSource = sourceLabel(observations[0]?.source)

  return (
    <div className="page field-page">
      <Link to="/map" className="back-link">
        <ArrowLeft size={16} aria-hidden /> {t('common.backToMap')}
      </Link>

      <header className="field-header">
        <div>
          <h1>{name(summary)}</h1>
          <p className="muted">
            {[t(`crop.${field.crop}`), t('common.ha', { n: formatNumber(field.area_ha, 1) }), field.village, field.id].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="field-header__status">
          <StatusBadge level={assessment.level} size="lg" />
          <DemoChip show={dataset.hasDemo} />
        </div>
      </header>
      <p className="muted small">{t('common.dataAsOf', { date: formatDate(dataset.asOf) })}</p>

      <dl className="metric-tiles">
        <div className="glass">
          <dt>{t('metric.ndvi')}</dt>
          <dd>{latestClear ? formatNumber(latestClear.ndvi) : '—'}</dd>
          <small>{t('metric.ndviHint')}</small>
        </div>
        <div className="glass">
          <dt>{t('metric.ndmi')}</dt>
          <dd>{latestClear ? formatNumber(latestClear.ndmi) : '—'}</dd>
          <small>{e.ndmi_pct_drop !== null ? t('metric.vsBaseline', { pct: (e.ndmi_pct_drop > 0 ? '−' : '+') + Math.abs(e.ndmi_pct_drop) }) : t('metric.ndmiHint')}</small>
        </div>
        <div className="glass">
          <dt>{t('metric.soil')}</dt>
          <dd>{e.soil_moisture !== null ? `${formatNumber(e.soil_moisture, 1)}%` : t('metric.noSensor')}</dd>
          <small>{t('metric.refill', { n: field.refill_point_pct })}</small>
        </div>
        <div className="glass">
          <dt>{t('metric.lastIrrigation')}</dt>
          <dd className="metric-tiles__date">
            <Droplets aria-hidden size={18} /> {lastIrrigation ? formatDate(lastIrrigation) : '—'}
          </dd>
          <small>{e.days_since_irrigation === null ? '' : e.days_since_irrigation === 0 ? t('common.today') : t('common.daysAgo', { n: e.days_since_irrigation })}</small>
        </div>
      </dl>

      <div className="field-grid">
        <AlertPanel summary={summary} />
        <div className="field-grid__side">
          <div className="field-mini-map glass">
            <FieldMap fields={dataset.fields} fitTo={[summary]} selectedId={field.id} devices={summary.device ? [summary.device] : []} showLabels={false} />
          </div>
          <SensorCard summary={summary} />
        </div>
      </div>

      {!detail ? (
        <p className="muted chart-loading">{failed ? t('field.detailError') : t('field.loadingDetail')}</p>
      ) : (
      <div className="charts">
        <TimeSeriesChart
          title={t('chart.ndmi.title')}
          source={satelliteSource}
          points={ndmi}
          color="#7BB3E6"
          range={range}
          irrigationDates={irrigationDates}
          band={e.image_date ? { from: shiftDate(e.image_date, -ALERT_SETTINGS.BASELINE_DAYS), to: shiftDate(e.image_date, -1), label: t('chart.baseline') } : undefined}
        />
        {soil.length > 0 ? (
          <TimeSeriesChart
            title={t('chart.soil.title')}
            source={sourceLabel(soil[0]?.source)}
            points={soil}
            color="#EBDCC6"
            unit="%"
            digits={1}
            range={range}
            irrigationDates={irrigationDates}
            threshold={{ value: field.refill_point_pct, label: t('chart.refill') }}
          />
        ) : (
          <figure className="chart glass chart--empty">
            <figcaption className="chart__title">{t('chart.soil.title')}</figcaption>
            <p className="muted">{t('chart.noSensor')}</p>
          </figure>
        )}
        <TimeSeriesChart title={t('chart.ndvi.title')} source={satelliteSource} points={ndvi} color="#A5D6A7" range={range} irrigationDates={irrigationDates} yDomain={[0, 1]} />
        <WeatherChart lat={field.centroid[0]} lon={field.centroid[1]} from={range[0]} to={range[1]} />
      </div>
      )}

      <IrrigationPanel fieldId={field.id} />

      <LimitationsNote />
      <AlertFeed currentId={field.id} />

      <nav className="other-fields" aria-label={t('field.otherFields')}>
        <h2 className="section-title">{t('field.otherFields')}</h2>
        <div>
          {dataset.fields
            .filter((f) => f.field.id !== field.id)
            .sort((a, b) => LEVEL_PRIORITY[a.assessment.level] - LEVEL_PRIORITY[b.assessment.level])
            .slice(0, 12)
            .map((f) => (
              <Link key={f.field.id} to={`/field/${f.field.id}`} className="other-fields__link">
                {name(f)} <StatusBadge level={f.assessment.level} size="sm" />
              </Link>
            ))}
        </div>
      </nav>
    </div>
  )
}
