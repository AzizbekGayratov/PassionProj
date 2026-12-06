import { createContext, useContext } from 'react'
import type { NewField } from './apiSource'
import type { Dataset, FieldDetail } from './dataset'
import type { LocalIrrigation } from './outbox'
import type { Report } from './types'

export interface DataState {
  dataset: Dataset
  /** Server/demo reports plus reports created on this phone. Newest first. */
  reports: Report[]
  /** Saves a report on this phone (IndexedDB), then tries to send it. */
  addReport: (report: Report, photo: File | null) => Promise<void>
  /** Saves an irrigation report on this phone, then tries to send it. */
  addIrrigation: (fieldId: string, date: string) => Promise<void>
  /** Irrigation reports saved on this phone (pending, sent or refused). */
  localIrrigation: LocalIrrigation[]
  /** Registers a field drawn on the map (API mode). Returns its new id. */
  addField: (f: NewField) => Promise<string>
  /** One field's full data, for its page. */
  loadDetail: (id: string) => Promise<FieldDetail>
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
