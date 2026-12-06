// The main screen: satellite map with field polygons, layers, filters, summary and the
// selected-field card. On phones it switches between a map view and a list view.
import { ArrowRight, Layers, List, Map as MapIcon, Plus, Undo2, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { DemoChip } from '../components/Bits'
import { FieldMap } from '../components/FieldMap'
import { HealthDonut } from '../components/HealthDonut'
import { legendFor, type ColorMode } from '../components/mapColors'
import { LEVEL_ORDER, LEVEL_STYLE } from '../components/status'
import { StatusBadge } from '../components/StatusBadge'
import type { FieldSummary } from '../data/dataset'
import { useAuth } from '../auth/useAuth'
import { USES_API } from '../data/source'
import type { CropKey, Level } from '../data/types'
import { useData } from '../data/useData'
import { useI18n } from '../i18n/i18n'

function SummaryTiles({ fields }: { fields: FieldSummary[] }) {
  const { t } = useI18n()
  const { dataset } = useData()
  const ok = fields.filter((f) => f.assessment.level === 'ok').length
  const atRisk = fields.filter((f) => f.assessment.level === 'inspect' || f.assessment.level === 'watch').length
  const devices = dataset.devices
  const online = devices.filter((d) => d.status !== 'offline').length
  return (
    <div className="summary-tiles">
      <div>
        <span>{t('map.summary.noAnomaly')}</span>
        <strong>{fields.length ? Math.round((ok / fields.length) * 100) : 0}%</strong>
      </div>
      <div>
        <span>{t('map.summary.atRisk')}</span>
        <strong>{atRisk}</strong>
      </div>
      <div>
        <span>{t('map.summary.sensors')}</span>
        <strong>
          {online}/{devices.length}
        </strong>
      </div>
    </div>
  )
}

function FieldList({ fields, selectedId, onSelect }: { fields: FieldSummary[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const { t, formatNumber } = useI18n()
  if (fields.length === 0) return <p className="muted">{t('map.noFields')}</p>
  return (
    <ul className="field-list">
      {fields.slice(0, 200).map((f) => (
        <li key={f.field.id}>
          <button type="button" className={f.field.id === selectedId ? 'is-selected' : ''} onClick={() => onSelect(f.field.id)}>
            <span className="field-list__swatch" style={{ background: LEVEL_STYLE[f.assessment.level].color }} aria-hidden />
            <span className="field-list__main">
              <strong>{f.field.name ?? t('common.fieldN', { n: Number(f.field.id.replace(/\D/g, '')) })}</strong>
              <small>
                {t(`crop.${f.field.crop}`)} · {t('common.ha', { n: formatNumber(f.field.area_ha, 1) })} · {f.field.id}
              </small>
            </span>
            <StatusBadge level={f.assessment.level} size="sm" />
          </button>
        </li>
      ))}
    </ul>
  )
}

function SelectedFieldCard({ summary, onClose }: { summary: FieldSummary; onClose: () => void }) {
  const { t, formatDate, formatNumber } = useI18n()
  const { dataset } = useData()
  const { field, assessment, latestClear } = summary
  const e = assessment.evidence
  return (
    <section className="selected-card glass" aria-label={field.id}>
      <header>
        <div>
          <h2>{field.name ?? t('common.fieldN', { n: Number(field.id.replace(/\D/g, '')) })}</h2>
          <p className="muted">
            {t(`crop.${field.crop}`)} · {t('common.ha', { n: formatNumber(field.area_ha, 1) })} · {field.id}
          </p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close')}>
          <X size={16} />
        </button>
      </header>
      <StatusBadge level={assessment.level} />
      <dl className="metric-grid">
        <div>
          <dt>{t('metric.ndvi')}</dt>
          <dd>{latestClear ? formatNumber(latestClear.ndvi) : '—'}</dd>
          <small>{t('metric.ndviHint')}</small>
        </div>
        <div>
          <dt>{t('metric.ndmi')}</dt>
          <dd>{latestClear ? formatNumber(latestClear.ndmi) : '—'}</dd>
          <small>{e.ndmi_pct_drop !== null ? t('metric.vsBaseline', { pct: (e.ndmi_pct_drop > 0 ? '−' : '+') + Math.abs(e.ndmi_pct_drop) }) : t('metric.ndmiHint')}</small>
        </div>
        <div>
          <dt>{t('metric.soil')}</dt>
          <dd>{e.soil_moisture !== null ? `${formatNumber(e.soil_moisture, 1)}%` : t('metric.noSensor')}</dd>
          <small>{t('metric.refill', { n: field.refill_point_pct })}</small>
        </div>
        <div>
          <dt>{t('metric.lastImage')}</dt>
          <dd className="metric-grid__date">{e.image_date ? formatDate(e.image_date) : '—'}</dd>
          <small>{e.cloud_pct !== null ? t('metric.cloud', { n: e.cloud_pct }) : ''}</small>
        </div>
      </dl>
      <footer>
        <DemoChip show={dataset.hasDemo} />
        <Link className="btn btn--primary" to={`/field/${field.id}`}>
          {t('common.viewDetails')} <ArrowRight size={16} aria-hidden />
        </Link>
      </footer>
    </section>
  )
}

const CROPS: CropKey[] = ['cotton', 'wheat', 'maize', 'vegetables', 'orchard', 'alfalfa', 'other']

/** "Add a field": tap corners on the map, then name it. Needs the server (API mode). */
function NewFieldForm({ corners, onClose }: { corners: [number, number][]; onClose: () => void }) {
  const { t } = useI18n()
  const { addField } = useData()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [crop, setCrop] = useState<CropKey>('cotton')
  const [village, setVillage] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const id = await addField({ name: name.trim(), crop, village: village.trim(), corners })
      navigate(`/field/${id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setSaving(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="modal glass" role="dialog" aria-modal="true" aria-labelledby="new-field-title" onSubmit={submit} onClick={(e) => e.stopPropagation()}>
        <header className="modal__head">
          <h2 id="new-field-title">{t('draw.formTitle')}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close')}>
            <X size={16} />
          </button>
        </header>
        <label>
          <span className="field-label-text">{t('draw.name')} *</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('draw.namePlaceholder')} maxLength={80} required autoFocus />
        </label>
        <label>
          <span className="field-label-text">{t('map.filter.crop')}</span>
          <select className="select" value={crop} onChange={(e) => setCrop(e.target.value as CropKey)}>
            {CROPS.map((c) => (
              <option key={c} value={c}>
                {t(`crop.${c}`)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="field-label-text">{t('draw.village')}</span>
          <input className="input" value={village} onChange={(e) => setVillage(e.target.value)} maxLength={80} />
        </label>
        <p className="muted small">{t('draw.note')}</p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <footer className="modal__foot">
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="btn btn--primary" disabled={saving || !name.trim()}>
            {saving ? t('draw.saving') : t('draw.save')}
          </button>
        </footer>
      </form>
    </div>
  )
}

export function MapPage() {
  const { t, formatDate } = useI18n()
  const { dataset, reports, selectedFieldId, setSelectedFieldId } = useData()

  const [colorMode, setColorMode] = useState<ColorMode>('status')
  const [showFields, setShowFields] = useState(true)
  const [showDetectors, setShowDetectors] = useState(true)
  const [showReports, setShowReports] = useState(false)
  const [crop, setCrop] = useState<CropKey | 'all'>('all')
  const [status, setStatus] = useState<Level | 'all'>('all')
  const [view, setView] = useState<'map' | 'list'>('map')
  const [controlsOpen, setControlsOpen] = useState(false)
  // The card is shown for the selected field; closing it hides the card only.
  // On phones it starts closed so the map is visible; tapping a field opens it.
  const [cardOpen, setCardOpen] = useState(() => !window.matchMedia('(max-width: 767px)').matches)
  // Drawing a new field: null = not drawing; otherwise the corners tapped so far.
  const [draft, setDraft] = useState<[number, number][] | null>(null)
  const [draftDone, setDraftDone] = useState(false)
  const [drawMessage, setDrawMessage] = useState<string | null>(null)
  const { sync } = useData()
  const { user } = useAuth()
  const navigate = useNavigate()

  const startDrawing = () => {
    if (!USES_API) return setDrawMessage(t('draw.needsServer'))
    if (!sync.online) return setDrawMessage(t('draw.offline'))
    if (!user) return navigate('/login', { state: { from: '/map' } })
    setDrawMessage(null)
    setCardOpen(false)
    setDraft([])
  }
  const finishDrawing = () => {
    if (!draft || draft.length < 3) return setDrawMessage(t('draw.tooFew'))
    setDrawMessage(null)
    setDraftDone(true)
  }
  const stopDrawing = () => {
    setDraft(null)
    setDraftDone(false)
    setDrawMessage(null)
  }

  const crops = [...new Set(dataset.fields.map((f) => f.field.crop))]
  const visible = dataset.fields.filter((f) => (crop === 'all' || f.field.crop === crop) && (status === 'all' || f.assessment.level === status))
  const selected = visible.find((f) => f.field.id === selectedFieldId) ?? null

  const select = (id: string) => {
    setSelectedFieldId(id)
    setCardOpen(true)
    setView('map')
  }

  const legend = legendFor(colorMode)

  return (
    <div className="map-page" data-view={view}>
      <div className="map-page__mobilebar">
        <div className="segmented" role="group" aria-label={t('map.title')}>
          <button type="button" aria-pressed={view === 'map'} onClick={() => setView('map')}>
            <MapIcon size={14} aria-hidden /> {t('map.view.map')}
          </button>
          <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>
            <List size={14} aria-hidden /> {t('map.view.list')}
          </button>
        </div>
        <button type="button" className="btn btn--secondary map-page__controls-btn" onClick={() => setControlsOpen(true)}>
          <Layers size={16} aria-hidden /> {t('map.controls')}
        </button>
      </div>

      <aside className="map-sidebar">
        <section className="map-panel map-panel--summary">
          <div className="map-panel__head">
            <h1 className="section-title">{t('map.summary')}</h1>
            <DemoChip show={dataset.hasDemo} />
          </div>
          <p className="muted small">{t('common.dataAsOf', { date: formatDate(dataset.asOf) })}</p>
          <SummaryTiles fields={dataset.fields} />
          <HealthDonut fields={dataset.fields} />
          <h2 className="section-title">{t('map.fieldsCount', { n: visible.length })}</h2>
          <FieldList fields={visible} selectedId={selected?.field.id ?? null} onSelect={select} />
        </section>

        <section className={`map-panel map-panel--controls${controlsOpen ? ' is-open' : ''}`} aria-label={t('map.controls')}>
          <div className="map-panel__sheet-head">
            <strong>{t('map.controls')}</strong>
            <button type="button" className="icon-btn" onClick={() => setControlsOpen(false)} aria-label={t('common.close')}>
              <X size={16} />
            </button>
          </div>

          <h2 className="section-title">{t('map.layers')}</h2>
          <label className="checkbox-row">
            <input type="checkbox" checked={showFields} onChange={(e) => setShowFields(e.target.checked)} />
            {t('map.layer.fields')}
          </label>
          <fieldset className="radio-group" disabled={!showFields}>
            <legend className="field-label-text">{t('map.colorBy')}</legend>
            {(['status', 'ndvi', 'ndmi'] as ColorMode[]).map((mode) => (
              <label key={mode} className="radio-row">
                <input type="radio" name="colorMode" checked={colorMode === mode} onChange={() => setColorMode(mode)} />
                {t(`map.colorBy.${mode}`)}
              </label>
            ))}
          </fieldset>
          <label className="checkbox-row">
            <input type="checkbox" checked={showDetectors} onChange={(e) => setShowDetectors(e.target.checked)} />
            {t('map.layer.detectors')}
          </label>
          <label className="checkbox-row">
            <input type="checkbox" checked={showReports} onChange={(e) => setShowReports(e.target.checked)} />
            {t('map.layer.reports')}
          </label>

          <h2 className="section-title">{t('map.legend')}</h2>
          <ul className="legend">
            {colorMode === 'status'
              ? LEVEL_ORDER.map((level) => {
                  const Icon = LEVEL_STYLE[level].icon
                  return (
                    <li key={level}>
                      <span className={`legend__swatch legend__swatch--${level}`} style={{ borderColor: LEVEL_STYLE[level].color, background: `${LEVEL_STYLE[level].color}55` }} />
                      <Icon aria-hidden size={14} color={LEVEL_STYLE[level].color} strokeWidth={2.4} />
                      {t(`level.${level}`)}
                    </li>
                  )
                })
              : legend.map((item) => (
                  <li key={item.color}>
                    <span className="legend__swatch" style={{ background: item.color }} />
                    {t(item.labelKey)} <small className="muted">{item.detail}</small>
                  </li>
                ))}
          </ul>
          <p className="muted small">{t('map.legend.fieldAverage')}</p>

          <h2 className="section-title">{t('map.filters')}</h2>
          <label className="filter">
            <span className="field-label-text">{t('map.filter.crop')}</span>
            <select className="select" value={crop} onChange={(e) => setCrop(e.target.value as CropKey | 'all')}>
              <option value="all">{t('common.all')}</option>
              {crops.map((c) => (
                <option key={c} value={c}>
                  {t(`crop.${c}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="filter">
            <span className="field-label-text">{t('map.filter.status')}</span>
            <select className="select" value={status} onChange={(e) => setStatus(e.target.value as Level | 'all')}>
              <option value="all">{t('common.all')}</option>
              {LEVEL_ORDER.map((level) => (
                <option key={level} value={level}>
                  {t(`level.${level}`)}
                </option>
              ))}
            </select>
          </label>
        </section>
      </aside>

      <div className="map-stage">
        <FieldMap
          fields={visible}
          fitTo={dataset.fields}
          colorMode={colorMode}
          showFields={showFields}
          devices={showDetectors ? dataset.devices : []}
          reports={showReports ? reports : []}
          selectedId={selected?.field.id ?? null}
          onSelectField={draft ? undefined : select}
          onMapClick={draft && !draftDone ? (lat, lon) => setDraft([...draft, [lat, lon]]) : undefined}
          draft={draft ?? []}
        />
        {draft ? (
          <div className="draw-bar glass" role="status">
            <span>{t('draw.hint')}</span>
            <strong>{t('draw.points', { n: draft.length })}</strong>
            <div className="draw-bar__actions">
              <button type="button" className="btn btn--ghost btn--small" onClick={() => setDraft(draft.slice(0, -1))} disabled={draft.length === 0}>
                <Undo2 size={14} aria-hidden /> {t('draw.undo')}
              </button>
              <button type="button" className="btn btn--ghost btn--small" onClick={stopDrawing}>
                {t('common.cancel')}
              </button>
              <button type="button" className="btn btn--primary btn--small" onClick={finishDrawing}>
                {t('draw.finish')}
              </button>
            </div>
            {drawMessage && <span className="form-error small">{drawMessage}</span>}
          </div>
        ) : (
          <div className="draw-start">
            <button type="button" className="btn btn--primary btn--small" onClick={startDrawing}>
              <Plus size={14} aria-hidden /> {t('draw.start')}
            </button>
            {drawMessage && <span className="draw-start__msg glass small">{drawMessage}</span>}
          </div>
        )}
        {draft && draftDone && <NewFieldForm corners={draft} onClose={() => setDraftDone(false)} />}
        {draft ? null : selected && cardOpen ? (
          <SelectedFieldCard summary={selected} onClose={() => setCardOpen(false)} />
        ) : (
          <p className="map-stage__hint glass">{t('map.selectHint')}</p>
        )}
      </div>
    </div>
  )
}
