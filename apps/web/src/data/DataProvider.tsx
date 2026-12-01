import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useI18n } from '../i18n/i18n'
import { buildDataset, type Dataset } from './dataset'
import { loadRawData, sendReport } from './source'
import type { Report } from './types'
import { DataContext, type DataState } from './useData'

export function DataProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const [dataset, setDataset] = useState<Dataset | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Reports created on this device. Phase 3 moves these into IndexedDB so they survive a reload.
  const [localReports, setLocalReports] = useState<Report[]>([])
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null)

  useEffect(() => {
    loadRawData()
      .then((raw) => setDataset(buildDataset(raw)))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
  }, [])

  // Show the report at once as "Pending sync", then try to send it.
  const addReport = useCallback(async (report: Report, photo: Blob | null) => {
    setLocalReports((list) => [report, ...list])
    try {
      const saved = await sendReport(report, photo)
      if (saved) setLocalReports((list) => list.map((r) => (r.id === report.id ? { ...saved, sync_state: 'synced' } : r)))
    } catch {
      // No connection or server error: it stays "Pending sync". Phase 3 retries automatically.
    }
  }, [])

  const value = useMemo((): DataState | null => {
    if (!dataset) return null
    const reports = [...localReports, ...dataset.raw.reports].sort((a, b) => b.created_at.localeCompare(a.created_at))
    // Default "current" field: the first one that needs attention.
    const firstAlert = dataset.fields.find((f) => f.assessment.level === 'inspect') ?? dataset.fields[0]
    return {
      dataset,
      reports,
      addReport,
      selectedFieldId: selectedFieldId ?? firstAlert?.field.id ?? null,
      setSelectedFieldId,
    }
  }, [dataset, localReports, selectedFieldId, addReport])

  if (error) return <div className="page-message" role="alert">{t('common.loadError')} {error}</div>
  if (!value) return <div className="page-message">{t('common.loading')}</div>
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}
