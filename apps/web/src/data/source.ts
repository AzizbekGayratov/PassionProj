// Where the data comes from. Pages never call this directly; they use useData().
//   - VITE_API_URL empty → demo files in /data, bundled into the app
//   - VITE_API_URL set   → the FastAPI backend (which was seeded from the same files)
import { loadApiData, postReport } from './apiSource'
import { loadDemoData } from './demoSource'
import type { RawData, Report } from './types'

/** Backend URL without a trailing slash, or '' for file mode. */
export const API_URL: string = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')
export const USES_API = API_URL !== ''

export async function loadRawData(): Promise<RawData> {
  return USES_API ? loadApiData(API_URL) : loadDemoData()
}

/** Sends a report to the backend. In file mode there is nowhere to send it, so it stays pending. */
export async function sendReport(report: Report, photo: Blob | null): Promise<Report | null> {
  return USES_API ? postReport(API_URL, report, photo) : null
}
