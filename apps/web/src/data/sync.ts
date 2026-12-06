// Sends what was saved on the phone (community reports and irrigation reports) to the backend.
//
// When it runs: when the app opens, when the phone comes back online, when the app is
// brought to the front, every 15 s while something is pending, and on "Send now".
// Sending twice is harmless: the backend keeps one copy per report id / field + day.
import { ApiError } from './apiSource'
import { listLocalIrrigation, listLocalReports, saveLocalIrrigation, saveLocalReport } from './outbox'
import { sendIrrigation, sendReport, USES_API } from './source'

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

/** 4xx answers (except timeouts / rate limits) mean "this data is refused": retrying won't help. */
const isRefusal = (error: unknown): error is ApiError =>
  error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429

async function runSync(): Promise<SyncResult> {
  const result: SyncResult = { sent: 0, failed: 0, remaining: 0 }
  const reports = (await listLocalReports()).filter((item) => item.report.sync_state === 'pending')
  const irrigation = (await listLocalIrrigation()).filter((item) => item.sync_state === 'pending')
  if (!USES_API) return { ...result, remaining: reports.length + irrigation.length } // file mode: no server

  const jobs = [
    ...reports.map((item) => async () => {
      try {
        const saved = await sendReport(item.report, item.photo)
        // The backend has it now: keep its version (with the photo URL) and free the photo blob.
        if (saved) await saveLocalReport({ report: { ...saved, sync_state: 'synced' }, photo: null })
      } catch (error) {
        if (!isRefusal(error)) throw error
        await saveLocalReport({ ...item, report: { ...item.report, sync_state: 'failed' }, error: error.message })
        return 'failed'
      }
      return 'sent'
    }),
    ...irrigation.map((item) => async () => {
      try {
        await sendIrrigation(item.field_id, item.date)
        await saveLocalIrrigation({ ...item, sync_state: 'synced' })
      } catch (error) {
        if (!isRefusal(error)) throw error
        await saveLocalIrrigation({ ...item, sync_state: 'failed', error: error.message })
        return 'failed'
      }
      return 'sent'
    }),
  ]

  for (const [index, job] of jobs.entries()) {
    try {
      result[(await job()) as 'sent' | 'failed']++
    } catch {
      // No connection or a server hiccup: stop and try again later.
      result.remaining = jobs.length - index
      break
    }
  }
  return result
}
