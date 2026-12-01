// Reports created on this phone, stored in IndexedDB (the browser's on-device database).
// A report is written here BEFORE any network request, so closing the page or losing the
// connection can never lose it. sync.ts later sends the pending ones to the backend.
import { openDB, type DBSchema } from 'idb'
import type { Report } from './types'

export interface LocalReport {
  /** The report itself; sync_state says whether the backend has it yet. */
  report: Report
  /** The photo, kept on the phone until the report is sent. */
  photo: Blob | null
  /** Why the backend refused it (only when sync_state is "failed"). */
  error?: string
}

interface OutboxSchema extends DBSchema {
  reports: { key: string; value: LocalReport }
}

const dbPromise = openDB<OutboxSchema>('agrimon', 1, {
  upgrade(db) {
    db.createObjectStore('reports', { keyPath: 'report.id' })
  },
})

export async function saveLocalReport(item: LocalReport): Promise<void> {
  await (await dbPromise).put('reports', item)
}

export async function listLocalReports(): Promise<LocalReport[]> {
  return (await dbPromise).getAll('reports')
}

/** Asks the browser not to clear this site's storage when the phone is low on space. */
export function requestPersistentStorage(): void {
  navigator.storage?.persist?.().catch(() => {})
}

/** Deletes our copies of sent reports that the server's list already contains, so the
 *  server is the single source of truth and the phone's storage stays small. (A sent report
 *  that is missing from the list, e.g. an older offline copy of it, is kept and still shown.) */
export async function pruneSyncedReports(serverIds: Set<string>): Promise<void> {
  const db = await dbPromise
  for (const item of await db.getAll('reports')) {
    if (item.report.sync_state === 'synced' && serverIds.has(item.report.id)) await db.delete('reports', item.report.id)
  }
}
