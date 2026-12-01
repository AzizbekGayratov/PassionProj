import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useI18n } from '../i18n/i18n'
import { buildDataset, type Dataset } from './dataset'
import { loadRawData } from './source'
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

  const value = useMemo((): DataState | null => {
    if (!dataset) return null
    const reports = [...localReports, ...dataset.raw.reports].sort((a, b) => b.created_at.localeCompare(a.created_at))
    // Default "current" field: the first one that needs attention.
    const firstAlert = dataset.fields.find((f) => f.assessment.level === 'inspect') ?? dataset.fields[0]
    return {
      dataset,
      reports,
      addReport: (report) => setLocalReports((list) => [report, ...list]),
      selectedFieldId: selectedFieldId ?? firstAlert?.field.id ?? null,
      setSelectedFieldId,
    }
  }, [dataset, localReports, selectedFieldId])

  if (error) return <div className="page-message" role="alert">{t('common.loadError')} {error}</div>
  if (!value) return <div className="page-message">{t('common.loading')}</div>
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}
