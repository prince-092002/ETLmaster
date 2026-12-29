/**
 * A whole removed row arrives as a JSON object string (CONTRACT 5). Returns its non-empty
 * values on one line, or null when the value is not such a row.
 */
export function rowSummary(value: string | null): string | null {
  if (!value?.startsWith('{')) return null
  let row: unknown
  try {
    row = JSON.parse(value)
  } catch {
    return null
  }
  if (typeof row !== 'object' || row === null) return null
  const filled = Object.values(row).filter((v) => v !== null && v !== '')
  return filled.length === 0 ? 'Every cell empty' : filled.map(String).join(' · ')
}
