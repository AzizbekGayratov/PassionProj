// Community reports: list + filters + map, and the "New report" form.
// New reports are saved on the phone first (IndexedDB, see data/outbox.ts) and sent by
// data/sync.ts, so a report survives closing the page or losing the connection.
import { Camera, CircleHelp, CloudUpload, Droplets, LocateFixed, Plus, RefreshCw, Sprout, Trash2, Waves, WifiOff, Wrench, X, type LucideIcon } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { DemoChip } from '../components/Bits'
import { FieldMap } from '../components/FieldMap'
import { URGENCY_COLOR } from '../components/status'
import type { Report, ReportCategory, ReportStatus, Urgency } from '../data/types'
import { USES_API } from '../data/source'
import { useData } from '../data/useData'
import { useI18n } from '../i18n/i18n'

const CATEGORIES: ReportCategory[] = ['water_stress', 'blocked_canal', 'crop_issue', 'equipment_malfunction', 'other']
const STATUSES: ReportStatus[] = ['reported', 'under_review', 'field_verified', 'resolved']
const URGENCIES: Urgency[] = ['low', 'medium', 'high']
const CATEGORY_ICON: Record<ReportCategory, LucideIcon> = {
  crop_issue: Sprout,
  water_stress: Droplets,
  blocked_canal: Waves,
  equipment_malfunction: Wrench,
  other: CircleHelp,
}

function UrgencyPill({ urgency }: { urgency: Urgency }) {
  const { t } = useI18n()
  return (
    <span className="pill">
      <span className="urgency-dot" style={{ background: URGENCY_COLOR[urgency] }} aria-hidden />
      {t('urgency.label')}: {t(`urgency.${urgency}`)}
    </span>
  )
}

/** Offline banner + "waiting to be sent" line with a Send now button. */
function SyncPanel() {
  const { t, formatDate } = useI18n()
  const { sync } = useData()
  if (!USES_API) {
    return sync.pending > 0 ? <p className="sync-panel muted">{t('reports.fileMode')}</p> : null
  }
  return (
    <>
      {!sync.online && (
        <p className="sync-panel sync-panel--offline" role="status">
          <WifiOff aria-hidden size={18} /> {t('reports.offline')}
        </p>
      )}
      {(sync.pending > 0 || sync.lastSyncedAt) && (
        <div className="sync-panel" role="status">
          <CloudUpload aria-hidden size={18} />
          <span>
            {sync.pending > 0 ? t('reports.waiting', { n: sync.pending }) : t('reports.allSent')}
            {sync.lastSyncedAt && (
              <small className="muted"> · {t('reports.lastSync', { time: formatDate(sync.lastSyncedAt.toISOString(), true) })}</small>
            )}
          </span>
          {sync.pending > 0 && (
            <button type="button" className="btn btn--secondary btn--small" onClick={sync.syncNow} disabled={sync.syncing}>
              <RefreshCw aria-hidden size={14} className={sync.syncing ? 'spin' : ''} /> {sync.syncing ? t('reports.sending') : t('reports.sendNow')}
            </button>
          )}
        </div>
      )}
    </>
  )
}

function ReportCard({ report }: { report: Report }) {
  const { t, formatDate } = useI18n()
  const { sync } = useData()
  const Icon = CATEGORY_ICON[report.category]
  const refusal = sync.errors[report.id]
  return (
    <article className="report-card glass">
      <div className="report-card__thumb">
        {report.photo ? <img src={report.photo} alt="" /> : <Icon aria-hidden size={26} />}
      </div>
      <div className="report-card__body">
        <div className="report-card__top">
          <h3>{report.title}</h3>
          {report.sync_state !== 'synced' && <span className="pill pill--pending">{t(`sync.${report.sync_state}`)}</span>}
        </div>
        <p className="report-card__desc">{report.description}</p>
        {refusal && <p className="form-error small">{t('reports.failedReason', { reason: refusal })}</p>}
        <div className="report-card__meta">
          <span className="pill">
            <Icon aria-hidden size={13} /> {t(`category.${report.category}`)}
          </span>
          <UrgencyPill urgency={report.urgency} />
          <span className="pill">{t(`reportStatus.${report.status}`)}</span>
          <small className="muted">{t('reports.created', { date: formatDate(report.created_at, true) })}</small>
          {report.source === 'demo' && <DemoChip />}
        </div>
      </div>
    </article>
  )
}

function NewReportForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { t, formatNumber } = useI18n()
  const { dataset, addReport } = useData()
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<ReportCategory>('water_stress')
  const [description, setDescription] = useState('')
  const [urgency, setUrgency] = useState<Urgency>('medium')
  const [location, setLocation] = useState<[number, number] | null>(null)
  // The file is kept for uploading; the object URL is only for the preview.
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Close with Escape.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const useGps = () => {
    if (!navigator.geolocation) return setError(t('form.gpsError'))
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocation([pos.coords.latitude, pos.coords.longitude])
        setError(null)
      },
      () => setError(t('form.gpsError')),
      { enableHighAccuracy: true, timeout: 10_000 },
    )
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !location) return setError(t('form.missing'))
    addReport({
      // Unique enough across phones: time + random part. (crypto.randomUUID needs HTTPS.)
      id: `R-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      category,
      title: title.trim(),
      description: description.trim(),
      lat: Number(location[0].toFixed(5)),
      lon: Number(location[1].toFixed(5)),
      urgency,
      photo: photo?.url ?? null,
      status: 'reported',
      created_at: new Date().toISOString(),
      sync_state: 'pending',
      source: 'device',
    }, photo?.file ?? null)
    onSaved()
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="modal glass" role="dialog" aria-modal="true" aria-labelledby="new-report-title" onSubmit={submit} onClick={(e) => e.stopPropagation()} noValidate>
        <header className="modal__head">
          <h2 id="new-report-title">{t('form.title')}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close')}>
            <X size={16} />
          </button>
        </header>

        <label>
          <span className="field-label-text">{t('form.titleLabel')} *</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('form.titlePlaceholder')} maxLength={120} autoFocus />
        </label>

        <div className="form-row">
          <label>
            <span className="field-label-text">{t('form.category')}</span>
            <select className="select" value={category} onChange={(e) => setCategory(e.target.value as ReportCategory)}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`category.${c}`)}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="urgency-picker">
            <legend className="field-label-text">{t('form.urgency')}</legend>
            <div className="segmented">
              {URGENCIES.map((u) => (
                <button key={u} type="button" aria-pressed={urgency === u} onClick={() => setUrgency(u)}>
                  {t(`urgency.${u}`)}
                </button>
              ))}
            </div>
          </fieldset>
        </div>

        <div>
          <span className="field-label-text">{t('form.location')} *</span>
          <div className="form-map">
            <FieldMap fields={dataset.fields} onMapClick={(lat, lon) => setLocation([lat, lon])} pin={location} showLabels={false} />
          </div>
          <div className="form-map__bar">
            <small className="muted">
              {location ? t('form.locationSet', { lat: formatNumber(location[0], 5), lon: formatNumber(location[1], 5) }) : t('form.locationHint')}
            </small>
            <button type="button" className="btn btn--secondary" onClick={useGps}>
              <LocateFixed size={16} aria-hidden /> {t('form.useGps')}
            </button>
          </div>
        </div>

        <label>
          <span className="field-label-text">{t('form.description')}</span>
          <textarea className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t('form.descriptionPlaceholder')} maxLength={1000} />
        </label>

        <div>
          <span className="field-label-text">{t('form.photo')}</span>
          {photo ? (
            <div className="photo-preview">
              <img src={photo.url} alt="" />
              <button type="button" className="btn btn--ghost" onClick={() => setPhoto(null)}>
                <Trash2 size={16} aria-hidden /> {t('form.removePhoto')}
              </button>
            </div>
          ) : (
            <label className="photo-input">
              <Camera size={18} aria-hidden /> {t('form.photo')}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) setPhoto({ file, url: URL.createObjectURL(file) })
                }}
              />
            </label>
          )}
        </div>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <footer className="modal__foot">
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="btn btn--primary">
            {t('form.submit')}
          </button>
        </footer>
      </form>
    </div>
  )
}

export function ReportsPage() {
  const { t } = useI18n()
  const { dataset, reports } = useData()
  const [category, setCategory] = useState<ReportCategory | 'all'>('all')
  const [status, setStatus] = useState<ReportStatus | 'all'>('all')
  const [formOpen, setFormOpen] = useState(false)
  const [savedMessage, setSavedMessage] = useState(false)

  const visible = reports.filter((r) => (category === 'all' || r.category === category) && (status === 'all' || r.status === status))

  return (
    <div className="page reports-page">
      <header className="reports-header">
        <div>
          <h1>{t('reports.title')}</h1>
          <p className="muted">{t('reports.lead')}</p>
        </div>
        <button type="button" className="btn btn--primary" onClick={() => setFormOpen(true)}>
          <Plus size={18} aria-hidden /> {t('reports.new')}
        </button>
      </header>

      <SyncPanel />

      {savedMessage && (
        <p className="toast" role="status">
          {t(USES_API ? 'form.savedApi' : 'form.saved')}
          <button type="button" className="icon-btn" onClick={() => setSavedMessage(false)} aria-label={t('common.close')}>
            <X size={14} />
          </button>
        </p>
      )}

      <div className="reports-filters">
        <label>
          <span className="field-label-text">{t('reports.filter.category')}</span>
          <select className="select" value={category} onChange={(e) => setCategory(e.target.value as ReportCategory | 'all')}>
            <option value="all">{t('common.all')}</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {t(`category.${c}`)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="field-label-text">{t('reports.filter.status')}</span>
          <select className="select" value={status} onChange={(e) => setStatus(e.target.value as ReportStatus | 'all')}>
            <option value="all">{t('common.all')}</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`reportStatus.${s}`)}
              </option>
            ))}
          </select>
        </label>
        <span className="muted reports-filters__count">{t('reports.count', { n: visible.length })}</span>
        <DemoChip show={dataset.hasDemo} />
      </div>

      <div className="reports-layout">
        <div className="reports-list">
          {visible.length === 0 ? <p className="muted">{t('reports.empty')}</p> : visible.map((r) => <ReportCard key={r.id} report={r} />)}
        </div>
        <div className="reports-map glass">
          <FieldMap fields={dataset.fields} reports={visible} showLabels={false} />
        </div>
      </div>

      {formOpen && (
        <NewReportForm
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false)
            setSavedMessage(true)
          }}
        />
      )}
    </div>
  )
}
