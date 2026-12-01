import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useI18n } from '../i18n/i18n'
import { loadLiveUpdate } from './apiSource'
import { buildDataset } from './dataset'
import { listLocalReports, pruneSyncedReports, requestPersistentStorage, saveLocalReport, type LocalReport } from './outbox'
import { shrinkPhoto } from './photo'
import { API_URL, loadRawData, USES_API } from './source'
import { syncPending } from './sync'
import type { RawData, Report } from './types'
import { DataContext, type DataState } from './useData'

const RETRY_MS = 15_000
/** How often API mode asks for new sensor readings and alerts. */
const LIVE_POLL_MS = 5_000

/** navigator.onLine, kept up to date. ("Online" means connected to a network, not that the
 *  server is reachable; a failed send simply stays pending and is retried.) */
function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  return online
}

export function DataProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const online = useOnline()
  const [raw, setRaw] = useState<RawData | null>(null)
  const [lastLiveUpdate, setLastLiveUpdate] = useState<Date | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [local, setLocal] = useState<LocalReport[]>([])
  const [syncing, setSyncing] = useState(false)
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null)
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null)

  useEffect(() => {
    loadRawData()
      .then(setRaw)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
    requestPersistentStorage()
  }, [])

  // Everything the pages show is recomputed from the raw data (~40 ms).
  const dataset = useMemo(() => (raw ? buildDataset(raw) : null), [raw])

  // Live updates (API mode): every LIVE_POLL_MS, fetch readings newer than the newest we have,
  // plus devices, irrigation and alerts, while the page is visible.
  const newestReading = useRef('')
  useEffect(() => {
    newestReading.current = raw?.readings.reduce((max, r) => (r.timestamp > max ? r.timestamp : max), '') ?? ''
  }, [raw])
  const ready = raw !== null // start polling once the first data is in
  useEffect(() => {
    if (!USES_API || !ready) return
    const poll = async () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return
      try {
        const update = await loadLiveUpdate(API_URL, newestReading.current)
        if (update.readings.length === 0) return
        setRaw((current) => current && {
          ...current,
          readings: [...current.readings, ...update.readings],
          devices: update.devices,
          irrigation: update.irrigation,
          alerts: update.alerts,
        })
        setLastLiveUpdate(new Date())
      } catch {
        // Server not reachable right now: keep showing what we have.
      }
    }
    const timer = window.setInterval(poll, LIVE_POLL_MS)
    return () => window.clearInterval(timer)
  }, [ready])

  const reloadLocal = useCallback(async () => setLocal(await listLocalReports()), [])

  const syncNow = useCallback(async () => {
    setSyncing(true)
    try {
      const result = await syncPending()
      if (result.sent > 0 || result.failed > 0) await reloadLocal()
      if (result.sent > 0) setLastSyncedAt(new Date())
    } finally {
      setSyncing(false)
    }
  }, [reloadLocal])

  // Load this phone's reports, then try to send any that are pending.
  useEffect(() => {
    listLocalReports().then((list) => {
      setLocal(list)
      syncNow()
    })
  }, [syncNow])

  // Once the server's reports are loaded, drop our copies of the ones it already has.
  const serverReports = raw?.reports
  useEffect(() => {
    if (!serverReports || !USES_API) return
    pruneSyncedReports(new Set(serverReports.map((r) => r.id))).then(reloadLocal)
  }, [serverReports, reloadLocal])

  const pending = local.filter((item) => item.report.sync_state === 'pending').length

  // Try again when the connection comes back, when the app is brought to the front, and
  // every RETRY_MS while something is waiting.
  useEffect(() => {
    if (!USES_API || pending === 0) return
    const onVisible = () => document.visibilityState === 'visible' && syncNow()
    window.addEventListener('online', syncNow)
    document.addEventListener('visibilitychange', onVisible)
    const timer = window.setInterval(() => navigator.onLine && syncNow(), RETRY_MS)
    return () => {
      window.removeEventListener('online', syncNow)
      document.removeEventListener('visibilitychange', onVisible)
      window.clearInterval(timer)
    }
  }, [pending, syncNow])

  const addReport = useCallback(
    async (report: Report, photo: File | null) => {
      const smallPhoto = photo ? await shrinkPhoto(photo) : null
      await saveLocalReport({ report: { ...report, photo: null, sync_state: 'pending' }, photo: smallPhoto }) // saved first
      await reloadLocal()
      syncNow()
    },
    [reloadLocal, syncNow],
  )

  // Photos that are still only on this phone are shown from their stored blob.
  const photoUrls = useMemo(() => new Map(local.filter((i) => i.photo).map((i) => [i.report.id, URL.createObjectURL(i.photo!)])), [local])
  useEffect(() => () => photoUrls.forEach((url) => URL.revokeObjectURL(url)), [photoUrls])

  const value = useMemo((): DataState | null => {
    if (!dataset) return null
    const fromServer = new Set(dataset.raw.reports.map((r) => r.id))
    const mine = local
      .filter((item) => !fromServer.has(item.report.id)) // the server copy wins once it has it
      .map((item) => ({ ...item.report, photo: photoUrls.get(item.report.id) ?? item.report.photo }))
    const reports = [...mine, ...dataset.raw.reports].sort((a, b) => b.created_at.localeCompare(a.created_at))
    const firstAlert = dataset.fields.find((f) => f.assessment.level === 'inspect') ?? dataset.fields[0]
    return {
      dataset,
      reports,
      addReport,
      selectedFieldId: selectedFieldId ?? firstAlert?.field.id ?? null,
      setSelectedFieldId,
      lastLiveUpdate,
      sync: {
        online,
        pending,
        failed: local.filter((item) => item.report.sync_state === 'failed').length,
        syncing,
        lastSyncedAt,
        errors: Object.fromEntries(local.filter((i) => i.error).map((i) => [i.report.id, i.error!])),
        syncNow: () => void syncNow(),
      },
    }
  }, [dataset, local, photoUrls, selectedFieldId, addReport, online, pending, syncing, lastSyncedAt, syncNow, lastLiveUpdate])

  if (error) {
    return (
      <div className="page-message" role="alert">
        {t(online ? 'common.loadError' : 'common.loadErrorOffline')} {error}
      </div>
    )
  }
  if (!value) return <div className="page-message">{t('common.loading')}</div>
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}
