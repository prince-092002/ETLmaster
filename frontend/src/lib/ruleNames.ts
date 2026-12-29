/** Plain names for the engine's rule ids, for anything the user reads. */
const NAMES: Record<string, string> = {
  normalize_headers: 'Tidy column names',
  drop_empty_rows_and_columns: 'Remove empty rows and columns',
  trim_and_normalize_text: 'Trim spaces and tidy text',
  standardize_null_tokens: 'Mark missing values as empty',
  coerce_numeric: 'Read numbers as numbers',
  parse_dates: 'Standardise dates',
  standardize_booleans: 'Standardise yes/no values',
  remove_exact_duplicate_rows: 'Remove duplicate rows',
  standardize_categories: 'Merge spelling variants',
  flag_outliers: 'Flag unusual values',
}

/** Falls back to the id with spaces, so a rule added later still reads as words. */
export const ruleName = (id: string): string => NAMES[id] ?? id.replaceAll('_', ' ')
