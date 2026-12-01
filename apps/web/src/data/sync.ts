// Sends pending reports from the outbox to the backend.
//
// When it runs: when the app opens, when the phone comes back online, when the app is
// brought to the front, every 15 s while something is pending, and on "Send now".
// Sending twice is harmless: the backend keeps one copy per report id.
import { ApiError } from './apiSource'
import { listLocalReports, saveLocalReport } from './outbox'
import { sendReport, USES_API } from './source'

export interface SyncResult {
  sent: number
  failed: number
  /** Still pending (e.g. no connection). */
  remaining: number
}

let running: Promise<SyncResult> | null = null

/** Runs one sync pass. If one is already running, returns that one instead of starting another. */
export function syncPending(): Promise<SyncResult> {
  running ??= runSync().finally(() => (running = null))
  return running
}

async function runSync(): Promise<SyncResult> {
  const result: SyncResult = { sent: 0, failed: 0, remaining: 0 }
  const pending = (await listLocalReports()).filter((item) => item.report.sync_state === 'pending')
  if (!USES_API) return { ...result, remaining: pending.length } // file mode: no server to send to

  for (const [index, item] of pending.entries()) {
    try {
      const saved = await sendReport(item.report, item.photo)
      if (!saved) continue
      // The backend has it now: keep its version (with the photo URL) and free the photo blob.
      await saveLocalReport({ report: { ...saved, sync_state: 'synced' }, photo: null })
      result.sent++
    } catch (error) {
      if (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429) {
        // The server refused this report (e.g. invalid data): retrying won't help.
        await saveLocalReport({ ...item, report: { ...item.report, sync_state: 'failed' }, error: error.message })
        result.failed++
      } else {
        // No connection or a server hiccup: stop and try again later.
        result.remaining = pending.length - index
        break
      }
    }
  }
  return result
}
