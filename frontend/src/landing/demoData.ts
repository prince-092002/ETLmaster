export const COLUMNS = ['order_id', 'customer', 'region', 'order_date', 'amount', 'paid'] as const

export type IssueId = 'ws' | 'null' | 'date' | 'num' | 'case' | 'bool' | 'dup'

/** Fix order of the animation; also the order of the issues panel. */
export const ISSUES: { id: IssueId; label: string }[] = [
  { id: 'ws', label: 'Extra whitespace' },
  { id: 'null', label: 'Missing-value tokens' },
  { id: 'date', label: 'Mixed date formats' },
  { id: 'num', label: 'Inconsistent numbers' },
  { id: 'case', label: 'Category casing' },
  { id: 'bool', label: 'Inconsistent booleans' },
  { id: 'dup', label: 'Duplicate rows' },
]

export interface Cell {
  messy: string
  clean: string
  issue?: IssueId
}
export interface Row {
  cells: Cell[]
  duplicate?: boolean
}

const c = (messy: string, issue: IssueId, clean: string): Cell => ({ messy, clean, issue })
const p = (v: string): Cell => ({ messy: v, clean: v })

const last: Cell[] = [
  p('1007'), p('Stark Supply'), p('West'),
  c('18 Mar 2025', 'date', '2025-03-18'), c('2300.5', 'num', '2300.50'), c('N', 'bool', 'false'),
]

export const ROWS: Row[] = [
  { cells: [p('1001'), c('  Acme Corp ', 'ws', 'Acme Corp'), c('west', 'case', 'West'), c('03/14/2025', 'date', '2025-03-14'), c('$1,200.00', 'num', '1200.00'), c('Y', 'bool', 'true')] },
  { cells: [p('1002'), p('Northwind Traders'), c('WEST', 'case', 'West'), p('2025-03-15'), c('1200', 'num', '1200.00'), c('yes', 'bool', 'true')] },
  { cells: [p('1003'), c('Globex Ltd ', 'ws', 'Globex Ltd'), p('East'), c('15 Mar 2025', 'date', '2025-03-15'), c('USD 980.5', 'num', '980.50'), c('TRUE', 'bool', 'true')] },
  { cells: [p('1004'), c('N/A', 'null', ''), c('north', 'case', 'North'), p('2025-03-16'), c('450', 'num', '450.00'), c('0', 'bool', 'false')] },
  { cells: [p('1005'), p('Initech'), c('-', 'null', ''), c('03/17/2025', 'date', '2025-03-17'), c('$75.25', 'num', '75.25'), c('no', 'bool', 'false')] },
  { cells: [p('1006'), p('Umbrella Co'), p('South'), p('2025-03-18'), c('', 'null', ''), p('true')] },
  { cells: last },
  { cells: last, duplicate: true },
]

/** Counts come from the data itself so they cannot drift from the table. */
export const COUNTS: Record<IssueId, number> = Object.fromEntries(
  ISSUES.map(({ id }) => [
    id,
    id === 'dup'
      ? ROWS.filter((r) => r.duplicate).length
      : ROWS.flatMap((r) => (r.duplicate ? [] : r.cells)).filter((x) => x.issue === id).length,
  ]),
) as Record<IssueId, number>

export const TOTAL_ISSUES = Object.values(COUNTS).reduce((a, b) => a + b, 0)
export const SCORE_BEFORE = 62
export const SCORE_AFTER = 98
