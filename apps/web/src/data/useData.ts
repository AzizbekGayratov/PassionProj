import { createContext, useContext } from 'react'
import type { Dataset } from './dataset'
import type { Report } from './types'

export interface DataState {
  dataset: Dataset
  /** Server/demo reports plus reports created on this phone. Newest first. */
  reports: Report[]
  /** Saves a report on this phone (IndexedDB), then tries to send it. */
  addReport: (report: Report, photo: File | null) => Promise<void>
  /** The field the user last looked at (used by the mobile "Field" tab). */
  selectedFieldId: string | null
  setSelectedFieldId: (id: string | null) => void
  /** When new live sensor readings last arrived (API mode), or null. */
  lastLiveUpdate: Date | null
  /** Offline-first sync status. */
  sync: {
    online: boolean
    pending: number
    failed: number
    syncing: boolean
    lastSyncedAt: Date | null
    /** Why a report was refused, by report id. */
    errors: Record<string, string>
    syncNow: () => void
  }
}

export const DataContext = createContext<DataState | null>(null)

export function useData(): DataState {
  const state = useContext(DataContext)
  if (!state) throw new Error('useData() must be used inside <DataProvider>')
  return state
}
