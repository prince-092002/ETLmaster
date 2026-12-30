import { ruleName } from '@/lib/ruleNames'

export const SHEET_COLUMNS = ['order_id', 'customer_name', 'order_date', 'amount_usd', 'paid']

export interface Cell {
  value: string
  /** Set only on a mended cell: what the file said before. */
  old?: string
}

const c = (value: string, old?: string): Cell => ({ value, old })

export const SHEET_ROWS: Cell[][] = [
  [c('ORD-00001'), c("Müller O'Brien"), c('2024-01-13'), c('1239.56'), c('true', 'Y')],
  [c('ORD-00002'), c('Ava Smith', 'ava smith'), c('2024-01-14', '14/01/2024'), c('1587.10', '$1,587.10'), c('true')],
  [c('ORD-00003'), c('Lucas Tanaka', 'LUCAS TANAKA'), c('2024-01-14'), c('1219.54', '$1,219.54'), c('false', 'no')],
  [c('ORD-00004'), c('Sofía Schröder'), c('2024-01-16'), c('(empty)', 'N/A'), c('true')],
  [c('ORD-00005'), c('Anna Novak'), c('2024-01-17'), c('842.00'), c('false')],
]

/** Counted from the rows, so the label cannot drift from the table. */
export const MENDED = SHEET_ROWS.flat().filter((x) => x.old !== undefined).length

/** "Who decides" follows each rule's default_mode in engine/rules/ and CONTRACT 2.2. */
export const FIXES = [
  ['normalize_headers', '" Customer Name "', 'customer_name', 'Applied for you'],
  ['drop_empty_rows_and_columns', 'a blank row', 'removed', 'Applied for you; you can reject it'],
  ['trim_and_normalize_text', '"  North "', 'North', 'Applied for you; recapitalising names asks you'],
  ['standardize_null_tokens', 'N/A', '(empty)', 'Applied for you'],
  ['coerce_numeric', '$1,587.10', '1587.10', 'Applied when certain, otherwise asks you'],
  ['parse_dates', '14/01/2024', '2024-01-14', 'Applied when certain; asks you if the day and month order is unclear or some values are not dates'],
  ['standardize_booleans', 'Y', 'true', 'Applied for you'],
  ['remove_exact_duplicate_rows', 'the same row twice', 'one copy kept', 'Applied for you; you can reject it'],
  ['standardize_categories', 'Nrth, North', 'North', 'Asks you; clear capital, accent or space differences are applied for you'],
  ['flag_outliers', '98000.00', 'flagged, not changed', 'Adds a flag column; changes nothing'],
].map(([id, before, after, who]) => ({ id, name: ruleName(id), before, after, who }))
