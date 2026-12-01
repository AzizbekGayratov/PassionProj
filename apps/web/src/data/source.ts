// Where the data comes from. Pages never call this directly; they use useData().
//   - VITE_API_URL empty → demo files in /data (Phase 1)
//   - VITE_API_URL set   → the FastAPI backend (Phase 2)
import { loadDemoData } from './demoSource'
import type { RawData } from './types'

export const API_URL: string = import.meta.env.VITE_API_URL ?? ''
export const IS_DEMO = API_URL === ''

export async function loadRawData(): Promise<RawData> {
  if (!IS_DEMO) {
    throw new Error('API mode is added in Phase 2. Leave VITE_API_URL empty for now.')
  }
  return loadDemoData()
}
