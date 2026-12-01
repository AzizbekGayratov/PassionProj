import { createContext, useContext } from 'react'
import type { Dataset } from './dataset'
import type { Report } from './types'

export interface DataState {
  dataset: Dataset
  /** Demo reports plus any reports created on this device. Newest first. */
  reports: Report[]
  /** Adds a report (shown at once as "Pending sync") and sends it to the backend if there is one. */
  addReport: (report: Report, photo: Blob | null) => Promise<void>
  /** The field the user last looked at (used by the mobile "Field" tab). */
  selectedFieldId: string | null
  setSelectedFieldId: (id: string | null) => void
}

export const DataContext = createContext<DataState | null>(null)

export function useData(): DataState {
  const state = useContext(DataContext)
  if (!state) throw new Error('useData() must be used inside <DataProvider>')
  return state
}
