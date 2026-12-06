// Where the data comes from. Pages never call this directly; they use useData().
//   - VITE_API_URL empty → file mode: the bundled /data files, everything computed here
//   - VITE_API_URL set   → API mode: the FastAPI backend
import { loadApiDataset, loadApiDetail, loadChanges, postField, postIrrigation, postReport, type NewField } from './apiSource'
import { buildDataset, detailFromRaw, type Dataset, type FieldDetail, type FieldSummary } from './dataset'
import { loadDemoData } from './demoSource'
import type { Report } from './types'

/** Backend URL without a trailing slash, or '' for file mode. */
export const API_URL: string = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')
export const USES_API = API_URL !== ''

/** First load. `cursor` is used to ask the backend for changes later (API mode). */
export async function loadDataset(): Promise<{ dataset: Dataset; cursor: string | null }> {
  if (USES_API) return loadApiDataset(API_URL)
  return { dataset: buildDataset(loadDemoData()), cursor: null }
}

/** One field's full data, for its page. */
export async function loadDetail(dataset: Dataset, id: string): Promise<FieldDetail> {
  if (USES_API) return loadApiDetail(API_URL, id)
  return detailFromRaw(dataset.raw!, dataset, id)
}

/** API mode: what changed since `cursor`. */
export function loadUpdates(dataset: Dataset, cursor: string) {
  return loadChanges(API_URL, dataset, cursor)
}

/** Sends a report to the backend. In file mode there is nowhere to send it, so it stays pending. */
export async function sendReport(report: Report, photo: Blob | null): Promise<Report | null> {
  return USES_API ? postReport(API_URL, report, photo) : null
}

/** Sends an irrigation report. Returns false in file mode (stays pending on the phone). */
export async function sendIrrigation(fieldId: string, date: string): Promise<boolean> {
  if (!USES_API) return false
  await postIrrigation(API_URL, fieldId, date)
  return true
}

/** Registers a field (API mode only; a field needs the server to get satellite data). */
export async function registerField(f: NewField): Promise<FieldSummary> {
  if (!USES_API) throw new Error('Registering fields needs the server (API mode).')
  return postField(API_URL, f)
}
