import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useI18n } from '../i18n/i18n'
import type { NewField } from './apiSource'
import type { Dataset, FieldDetail } from './dataset'
import { withIndex } from './dataset'
import {
  listLocalIrrigation,
  listLocalReports,
  pruneSyncedReports,
  requestPersistentStorage,
  saveLocalIrrigation,
  saveLocalReport,
  type LocalIrrigation,
  type LocalReport,
} from './outbox'
import { shrinkPhoto } from './photo'
import { loadDataset, loadDetail as fetchDetail, loadUpdates, registerField, USES_API } from './source'
import { syncPending } from './sync'
import type { Report } from './types'
import { DataContext, type DataState } from './useData'

const RETRY_MS = 15_000
/** How often API mode asks the backend what changed (new readings, alerts, fields). */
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
  const [dataset, setDataset] = useState<Dataset | null>(null)
  const [lastLiveUpdate, setLastLiveUpdate] = useState<Date | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [local, setLocal] = useState<LocalReport[]>([])
  const [localIrrigation, setLocalIrrigation] = useState<LocalIrrigation[]>([])
  const [syncing, setSyncing] = useState(false)
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null)
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null)
  const cursor = useRef<string | null>(null)
  const datasetRef = useRef<Dataset | null>(null)
  useEffect(() => {
    datasetRef.current = dataset
  }, [dataset])

  useEffect(() => {
    loadDataset()
      .then((loaded) => {
        cursor.current = loaded.cursor
        setDataset(loaded.dataset)
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
    requestPersistentStorage()
  }, [])

  // Live updates (API mode): every LIVE_POLL_MS ask only for what changed since the last
  // answer (the cursor), while the page is visible and online.
  const ready = dataset !== null
  useEffect(() => {
    if (!USES_API || !ready) return
    const poll = async () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine || !cursor.current || !datasetRef.current) return
      try {
        const update = await loadUpdates(datasetRef.current, cursor.current)
        if (!update) return
        cursor.current = update.cursor
        if (update.dataset !== datasetRef.current) {
          setDataset(update.dataset)
          setLastLiveUpdate(new Date())
        }
      } catch {
        // Server not reachable right now: keep showing what we have.
      }
    }
    const timer = window.setInterval(poll, LIVE_POLL_MS)
    return () => window.clearInterval(timer)
  }, [ready])

  const reloadLocal = useCallback(async () => {
    setLocal(await listLocalReports())
    setLocalIrrigation(await listLocalIrrigation())
  }, [])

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

  // Load what this phone saved, then try to send anything pending.
  useEffect(() => {
    Promise.all([listLocalReports(), listLocalIrrigation()]).then(([reports, irrigation]) => {
      setLocal(reports)
      setLocalIrrigation(irrigation)
      syncNow()
    })
  }, [syncNow])

  // Once the server's reports are loaded, drop our copies of the ones it already has.
  const serverReports = dataset?.reports
  useEffect(() => {
    if (!serverReports || !USES_API) return
    pruneSyncedReports(new Set(serverReports.map((r) => r.id))).then(reloadLocal)
  }, [serverReports, reloadLocal])

  const pending = local.filter((i) => i.report.sync_state === 'pending').length + localIrrigation.filter((i) => i.sync_state === 'pending').length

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

  const addIrrigation = useCallback(
    async (fieldId: string, date: string) => {
      await saveLocalIrrigation({ key: `${fieldId}|${date}`, field_id: fieldId, date, sync_state: 'pending' }) // saved first
      await reloadLocal()
      syncNow()
    },
    [reloadLocal, syncNow],
  )

  const addField = useCallback(async (f: NewField) => {
    const summary = await registerField(f)
    setDataset((current) => current && withIndex({ ...current, fields: [...current.fields, summary] }))
    return summary.field.id
  }, [])

  const loadDetail = useCallback((id: string): Promise<FieldDetail> => fetchDetail(datasetRef.current!, id), [])

  // Photos that are still only on this phone are shown from their stored blob.
  const photoUrls = useMemo(() => new Map(local.filter((i) => i.photo).map((i) => [i.report.id, URL.createObjectURL(i.photo!)])), [local])
  useEffect(() => () => photoUrls.forEach((url) => URL.revokeObjectURL(url)), [photoUrls])

  const value = useMemo((): DataState | null => {
    if (!dataset) return null
    const fromServer = new Set(dataset.reports.map((r) => r.id))
    const mine = local
      .filter((item) => !fromServer.has(item.report.id)) // the server copy wins once it has it
      .map((item) => ({ ...item.report, photo: photoUrls.get(item.report.id) ?? item.report.photo }))
    const reports = [...mine, ...dataset.reports].sort((a, b) => b.created_at.localeCompare(a.created_at))
    const firstAlert = dataset.fields.find((f) => f.assessment.level === 'inspect') ?? dataset.fields[0]
    return {
      dataset,
      reports,
      addReport,
      addIrrigation,
      addField,
      loadDetail,
      localIrrigation,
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
  }, [dataset, local, localIrrigation, photoUrls, selectedFieldId, addReport, addIrrigation, addField, loadDetail, online, pending, syncing, lastSyncedAt, syncNow, lastLiveUpdate])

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
