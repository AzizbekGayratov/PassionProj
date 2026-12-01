// A tiny CSV parser for our own data files (no quoted commas inside values).
// Numbers are converted automatically; everything else stays a string.
export function parseCsv<T>(text: string): T[] {
  const lines = text.trim().split(/\r?\n/)
  const header = lines[0].split(',')
  return lines.slice(1).map((line) => {
    const values = line.split(',')
    const row: Record<string, string | number> = {}
    header.forEach((key, i) => {
      const raw = values[i] ?? ''
      const asNumber = Number(raw)
      row[key] = raw !== '' && !Number.isNaN(asNumber) ? asNumber : raw
    })
    return row as T
  })
}
