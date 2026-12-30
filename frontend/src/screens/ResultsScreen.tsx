import { useEffect, useRef, useState, type ComponentProps } from 'react'
import { Download } from 'lucide-react'
import { ApiError, downloadUrl, getResults, prepareExcel, startDownload } from '@/api/client'
import type {
  ChangeAction,
  ChangesPage,
  ChangeType,
  ColumnQuality,
  DownloadName,
  QualityScore,
  ResultsQuery,
  ResultsResponse,
  UploadResponse,
} from '@/api/types'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ruleName } from '@/lib/ruleNames'
import { rowSummary } from '@/lib/rowSummary'
import { useAppState } from '@/state/AppState'

export const PAGE_SIZE = 50

const SCORE_ROWS: { key: keyof QualityScore; label: string; hint: string }[] = [
  { key: 'overall', label: 'Overall', hint: 'Combined score across all dimensions' },
  { key: 'completeness', label: 'Completeness', hint: 'Share of cells that are filled' },
  { key: 'validity', label: 'Validity', hint: 'Values that fit their column type' },
  { key: 'consistency', label: 'Consistency', hint: 'Same thing written the same way' },
  { key: 'uniqueness', label: 'Uniqueness', hint: 'Rows that are not duplicates' },
  { key: 'conformity', label: 'Conformity', hint: 'Values that follow expected formats' },
]
/** The change filter, in the order shown. The empty value is "no filter". */
const CHANGE_TYPES: [ChangeType | '', string][] = [
  ['', 'All changes'],
  ['cell', 'Cells'],
  ['row_removed', 'Rows removed'],
  ['column_removed', 'Columns removed'],
  ['header_renamed', 'Column names'],
  ['column_added', 'Columns added'],
]
const SELECT_CLASS =
  'h-10 w-full rounded-md border border-input bg-card px-3 text-[0.9375rem] hover:border-foreground max-sm:min-h-11 pointer-coarse:min-h-11'
const FRAME = 'overflow-hidden rounded-md border border-border bg-card'
const AFTER = 'bg-success-soft font-medium text-success'

/** Display text for raw enum values. Option values and API values stay raw. */
const ENUM_LABEL: Record<string, string> = {
  auto: 'Automatic',
  approved: 'Approved by you',
  row_removed: 'Row removed',
  column_removed: 'Column removed',
  header_renamed: 'Header renamed',
  column_added: 'Column added',
}
const label = (v: string) => ENUM_LABEL[v] ?? v

const r = (n: number) => Math.round(n * 10) / 10
const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`
/** A score with one decimal, or words when the server sent none. */
const score = (n: number | null | undefined) =>
  typeof n === 'number' && Number.isFinite(n) ? n.toFixed(1) : 'not available'

/** A table cell that becomes a "label above value" block under 640px. */
function StackCell({ label, className = '', ...props }: ComponentProps<'td'> & { label: string }) {
  return (
    <TableCell
      data-label={label}
      className={`align-top whitespace-normal max-sm:block max-sm:border-r-0 max-sm:py-1.5 max-sm:before:block max-sm:before:font-sans max-sm:before:text-xs max-sm:before:font-medium max-sm:before:text-muted-foreground max-sm:before:content-[attr(data-label)] ${className}`}
      {...props}
    />
  )
}
/** Goes with StackCell: the header row is replaced by the labels, rows and body become blocks. */
const STACK_TABLE = 'max-sm:block max-sm:[&>tbody]:block max-sm:[&>tbody>tr]:block max-sm:[&>tbody>tr]:py-1.5'
const STACK_HEAD = 'bg-muted max-sm:hidden'

function Trunc({ value }: { value: string | null }) {
  if (value === null) return <span className="whitespace-nowrap text-muted-foreground">(empty)</span>
  return (
    <span title={value} className="block max-w-[20rem] whitespace-pre-wrap [overflow-wrap:anywhere]">
      {value}
    </span>
  )
}

/** A removed row arrives as a JSON object string (CONTRACT 5); anything else is shown as it is. */
function RemovedRow({ value }: { value: string | null }) {
  let row: unknown
  try {
    row = JSON.parse(value ?? '')
  } catch {
    row = null
  }
  if (typeof row !== 'object' || row === null) return <Trunc value={value} />
  return (
    <details>
      <summary className="cursor-pointer [overflow-wrap:anywhere]">{rowSummary(value)}</summary>
    <Table data-testid="removed-row">
      <TableHeader>
        <TableRow>
          <TableHead>Column</TableHead>
          <TableHead>Value</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {Object.entries(row).map(([column, v]) => (
          <TableRow key={column}>
            <TableCell className="whitespace-normal [overflow-wrap:anywhere]">{column}</TableCell>
            <TableCell className="whitespace-normal">
              <Trunc value={v === null || v === '' ? null : String(v)} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
    </details>
  )
}

function ChangeLog({
  datasetId,
  initial,
  rules,
  columns,
}: {
  datasetId: string
  initial: ChangesPage
  rules: string[]
  columns: string[]
}) {
  const [page, setPage] = useState<ChangesPage>(initial)
  const [offset, setOffset] = useState(0)
  const [ruleId, setRuleId] = useState('')
  const [column, setColumn] = useState('')
  const [columnQ, setColumnQ] = useState('')   // the column text the server is asked about, 300 ms after typing stops
  const [action, setAction] = useState<ChangeAction | ''>('')
  const [changeType, setChangeType] = useState<ChangeType | ''>('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const first = useRef(true)
  const pageSize = initial.limit > 0 ? initial.limit : PAGE_SIZE
  const reqId = useRef(0)

  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const id = ++reqId.current
    const q: ResultsQuery = { limit: pageSize, offset }
    if (ruleId) q.rule_id = ruleId
    if (columnQ) q.column = columnQ
    if (action) q.action = action
    if (changeType) q.change_type = changeType
    setLoading(true)
    setError(null)
    void (async () => {
      try {
        const res = await getResults(datasetId, q)
        if (id === reqId.current) setPage(res.changes)
      } catch (e) {
        if (id === reqId.current) setError(e instanceof Error ? e.message : 'Could not load changes.')
      } finally {
        if (id === reqId.current) setLoading(false)
      }
    })()
  }, [datasetId, offset, pageSize, ruleId, columnQ, action, changeType])

  useEffect(() => {
    if (column === columnQ) return
    const t = setTimeout(() => {
      setColumnQ(column)
      setOffset(0)
    }, 300)
    return () => clearTimeout(t)
  }, [column, columnQ])

  const onFilter = (set: (v: string) => void) => (v: string) => {
    set(v)
    setOffset(0)
  }
  const from = page.total === 0 ? 0 : page.offset + 1
  const to = Math.min(page.offset + page.items.length, page.total)

  return (
    <section aria-labelledby="changes-heading" className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="changes-heading" className="text-[1.1875rem] font-semibold">
          What changed
        </h2>
        <div role="group" aria-label="Filter changes" className="flex flex-wrap gap-2 sm:ml-auto">
          {CHANGE_TYPES.map(([value, text]) => (
            <Button
              key={value}
              variant="outline"
              className={`h-11 px-3.5 text-sm ${
                changeType === value
                  ? 'border-foreground bg-foreground text-card hover:bg-foreground'
                  : ''
              }`}
              aria-current={changeType === value ? 'true' : undefined}
              onClick={() => onFilter((v) => setChangeType(v as ChangeType | ''))(value)}
            >
              {text}
            </Button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="f-rule">Fix</Label>
          <select id="f-rule" className={SELECT_CLASS} value={ruleId} onChange={(e) => onFilter(setRuleId)(e.target.value)}>
            <option value="">All fixes</option>
            {rules.map((x) => (
              <option key={x} value={x}>
                {ruleName(x)}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="f-column">Column</Label>
          <Input
            id="f-column"
            list="f-column-list"
            value={column}
            onChange={(e) => setColumn(e.target.value)}
            placeholder="Any column"
          />
          <datalist id="f-column-list">
            {columns.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="f-action">How</Label>
          <select
            id="f-action"
            className={SELECT_CLASS}
            value={action}
            onChange={(e) => onFilter((v) => setAction(v as ChangeAction | ''))(e.target.value)}
          >
            <option value="">Automatic or approved</option>
            <option value="auto">{label('auto')}</option>
            <option value="approved">{label('approved')}</option>
          </select>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-md border border-danger/30 bg-danger-soft p-3 text-sm text-danger">
          {error}
        </p>
      )}
      {loading && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading changes...
        </p>
      )}

      {page.total === 0 && !loading && !error ? (
        <p className={`${FRAME} px-4 py-6 text-center text-muted-foreground`}>
          No changes match these filters.
        </p>
      ) : (
        <>
          <div aria-busy={loading} className={`${FRAME} ${loading ? 'opacity-60' : ''}`}>
            <Table className={STACK_TABLE}>
              <TableHeader className={STACK_HEAD}>
                <TableRow>
                  <TableHead>Row</TableHead>
                  <TableHead>Fix</TableHead>
                  <TableHead>Column</TableHead>
                  <TableHead>Before</TableHead>
                  <TableHead>After</TableHead>
                  <TableHead>How</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {page.items.map((c, i) => {
                  const removed = c.change_type === 'row_removed' || c.change_type === 'column_removed'
                  return (
                    <TableRow key={`${c.rule_id}-${c.row_id}-${c.column}-${i}`} data-testid="change-row">
                      <StackCell label="Row" className="font-mono text-xs">{c.row_id ?? '-'}</StackCell>
                      <StackCell label="Fix">
                        {ruleName(c.rule_id)}
                        {c.change_type !== 'cell' && (
                          <span className="block text-xs text-muted-foreground">{label(c.change_type)}</span>
                        )}
                      </StackCell>
                      <StackCell label="Column" className="font-mono text-xs [overflow-wrap:anywhere]">
                        {c.column ?? '-'}
                      </StackCell>
                      <StackCell label="Before" className="font-mono text-xs">
                        {c.change_type === 'row_removed' ? (
                          <RemovedRow value={c.old_value} />
                        ) : (
                          <Trunc value={c.old_value} />
                        )}
                      </StackCell>
                      <StackCell label="After" className={`font-mono text-xs ${removed ? '' : AFTER}`}>
                        {removed ? '(removed)' : <Trunc value={c.new_value} />}
                      </StackCell>
                      <StackCell label="How" className="text-muted-foreground">{label(c.action)}</StackCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground" aria-live="polite">
              Showing {from.toLocaleString()}-{to.toLocaleString()} of {page.total.toLocaleString()} logged changes. The
              full list is in the change log.
            </p>
            <div className="flex gap-2">
              <Button variant="outline" className="h-11" disabled={loading || offset === 0} onClick={() => setOffset(Math.max(0, offset - pageSize))}>
                Previous
              </Button>
              <Button variant="outline" className="h-11" disabled={loading || offset + pageSize >= page.total} onClick={() => setOffset(offset + pageSize)}>
                Next
              </Button>
            </div>
          </div>
        </>
      )}
    </section>
  )
}

const OTHER_FILES: { name: DownloadName; title: string; description: string }[] = [
  {
    name: 'clean.xlsx',
    title: 'Excel workbook',
    description:
      'The same clean data as an Excel workbook. It is made when you first ask for it, which can take a moment for big files.',
  },
  {
    name: 'report.html',
    title: 'Cleaning report',
    description: 'Quality scores and a summary of what changed, ready to share.',
  },
  {
    name: 'changelog.csv',
    title: 'Change log',
    description: 'Every changed cell, with its old and new value, the fix used and whether it was automatic or approved.',
  },
  {
    name: 'recipe.yaml',
    title: 'Recipe',
    description: 'The cleaning steps, so the same fixes can be repeated on similar files.',
  },
]

const FILE_LINK =
  'inline-flex min-h-11 items-center text-left font-mono text-xs text-primary underline underline-offset-4 [overflow-wrap:anywhere] hover:text-primary-text'

/** Same names the server sends: the upload's name without its extension, then _clean.csv, _report.html and so on. */
const fileStem = (filename: string | undefined) => (filename ?? '').replace(/\.[^.]*$/, '') || 'data'

function OtherFiles({ datasetId, stem, upload }: { datasetId: string; stem: string; upload: UploadResponse | null }) {
  const [preparing, setPreparing] = useState(false)
  const [excelError, setExcelError] = useState<string | null>(null)

  async function downloadExcel() {
    setPreparing(true)
    setExcelError(null)
    try {
      await prepareExcel(datasetId)
      startDownload(downloadUrl(datasetId, 'clean.xlsx'))
    } catch (e) {
      setExcelError(
        e instanceof ApiError
          ? e.message
          : 'The Excel file could not be built. The other files are still available.',
      )
    } finally {
      setPreparing(false)
    }
  }

  const expires = upload?.expires_at ? new Date(upload.expires_at) : null
  const expiresText = expires && !isNaN(expires.getTime()) ? expires.toLocaleString() : null

  return (
    <section aria-labelledby="files-heading" className="space-y-3">
      <div className="space-y-1">
        <h2 id="files-heading" className="text-[1.1875rem] font-semibold">
          Other files from this run
        </h2>
        <p className="text-sm text-muted-foreground">
          {import.meta.env.VITE_ENGINE === 'browser'
            ? 'These files exist only in this browser tab. Download what you need before you close or reload it.'
            : `Files are deleted 24 hours after upload${expiresText ? ` (expires ${expiresText})` : ''}.`}
        </p>
      </div>
      <div className={FRAME}>
        <Table className={`text-[0.9375rem] ${STACK_TABLE}`}>
          <TableHeader className={STACK_HEAD}>
            <TableRow>
              <TableHead>File</TableHead>
              <TableHead>What it is</TableHead>
              <TableHead className="md:w-[24rem]">Download</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {OTHER_FILES.map((f) => {
              const fileName = `${stem}_${f.name}`
              return (
                <TableRow key={f.name} data-testid="other-file">
                  <th
                    scope="row"
                    className="border-r px-3.5 py-2.5 text-left align-middle font-semibold max-sm:block max-sm:border-r-0 max-sm:pb-0"
                  >
                    {f.title}
                  </th>
                  <StackCell label="What it is" className="align-middle text-muted-foreground">
                    {f.description}
                    {f.name === 'clean.xlsx' && preparing && (
                      <p role="status" className="mt-1 text-foreground">
                        Preparing your Excel file… The download starts by itself when it is ready.
                      </p>
                    )}
                    {f.name === 'clean.xlsx' && excelError && (
                      <p role="alert" className="mt-1 text-danger">
                        {excelError}
                      </p>
                    )}
                  </StackCell>
                  <StackCell label="Download" className="align-middle">
                    {f.name === 'clean.xlsx' ? (
                      <button
                        type="button"
                        onClick={downloadExcel}
                        disabled={preparing}
                        className={`${FILE_LINK} cursor-pointer disabled:cursor-default disabled:text-muted-foreground disabled:no-underline`}
                        aria-label={`${preparing ? 'Preparing' : 'Download'} ${fileName}`}
                      >
                        {fileName}
                      </button>
                    ) : (
                      <a
                        href={downloadUrl(datasetId, f.name)}
                        download={fileName}
                        className={FILE_LINK}
                        aria-label={`Download ${fileName}`}
                      >
                        {fileName}
                      </a>
                    )}
                    {f.name === 'report.html' && (
                      <a
                        href={downloadUrl(datasetId, f.name)}
                        target="_blank"
                        rel="noopener"
                        className="flex min-h-11 w-fit items-center text-sm text-primary underline underline-offset-4 hover:text-primary-text"
                      >
                        Open in new tab
                      </a>
                    )}
                  </StackCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
    </section>
  )
}

function qualityCell(q: ColumnQuality | null, missing: string) {
  return q ? score(q.score) : missing
}

/** The outcome in one sentence each: the score clause is left out when either score is missing. */
function Outcome({ before, after, summary }: Pick<ResultsResponse, 'before' | 'after' | 'summary'>) {
  const scored = Number.isFinite(before.overall) && Number.isFinite(after.overall)
  const points = r(after.overall - before.overall)
  return (
    <p className="max-w-[34rem] leading-relaxed" data-testid="outcome">
      {scored && (
        <>
          {points === 0 ? (
            <>The quality score did not change: <span className="font-mono">{score(after.overall)}</span>. </>
          ) : (
            <>
              The quality score went from <span className="font-mono">{score(before.overall)}</span> to{' '}
              <span className={`px-1.5 py-px font-mono font-medium ${points > 0 ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'}`}>
                {score(after.overall)}
              </span>
              , {points > 0 ? 'up' : 'down'} {plural(Math.abs(points), 'point')}.{' '}
            </>
          )}
        </>
      )}
      {plural(summary.cells_changed, 'cell')} {summary.cells_changed === 1 ? 'was' : 'were'} changed and{' '}
      {plural(summary.rows_removed, 'row')} removed.
    </p>
  )
}

function ScoreDetails({ results }: { results: ResultsResponse }) {
  const { before, after, summary } = results
  return (
    <details className={FRAME}>
      <summary className="min-h-11 cursor-pointer px-4 py-3 hover:bg-secondary focus-visible:-outline-offset-4">
        <h2 className="inline text-[1.1875rem] font-semibold">Scores and totals</h2>
      </summary>
      <div className="space-y-6 border-t border-border p-4">
        <p data-testid="totals">
          {plural(summary.rows_before, 'row')} before, {summary.rows_after.toLocaleString()} after.{' '}
          {plural(summary.columns_removed, 'column')} removed, {summary.columns_added.toLocaleString()} added.
        </p>
        <div className="space-y-2">
          <h3 className="font-semibold">Quality score</h3>
          <div className={FRAME}>
            <Table className={STACK_TABLE}>
              <TableHeader className={STACK_HEAD}>
                <TableRow>
                  <TableHead>Dimension</TableHead>
                  <TableHead>Before</TableHead>
                  <TableHead>After</TableHead>
                  <TableHead>Change</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {SCORE_ROWS.map(({ key, label, hint }) => {
                  const known = Number.isFinite(before[key]) && Number.isFinite(after[key])
                  const d = r(after[key] - before[key])
                  const word = d === 0 ? 'unchanged' : `${d > 0 ? 'up' : 'down'} ${Math.abs(d).toFixed(1)}`
                  const color = d > 0 ? 'text-success' : d < 0 ? 'text-danger' : 'text-muted-foreground'
                  return (
                    <TableRow key={key} data-testid="dimension-row">
                      <StackCell label="Dimension">
                        <span className="font-medium">{label}</span>
                        <span className="block text-xs text-muted-foreground">{hint}</span>
                      </StackCell>
                      <StackCell label="Before" className="font-mono">{score(before[key])}</StackCell>
                      <StackCell label="After" className={`font-mono ${AFTER}`}>{score(after[key])}</StackCell>
                      <StackCell label="Change" className={known ? color : 'text-muted-foreground'}>
                        {known ? word : 'not available'}
                      </StackCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        </div>
        <div className="grid items-start gap-6 min-[900px]:grid-cols-2">
          <div className="min-w-0 space-y-2">
            <h3 className="font-semibold">Changes by fix</h3>
            <div className={FRAME}>
              <Table className={STACK_TABLE}>
                <TableHeader className={STACK_HEAD}>
                  <TableRow>
                    <TableHead>Fix</TableHead>
                    <TableHead>How</TableHead>
                    <TableHead>Changes</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {summary.by_rule.map((b) => (
                    <TableRow key={`${b.rule_id}-${b.action}`}>
                      <StackCell label="Fix">{ruleName(b.rule_id)}</StackCell>
                      <StackCell label="How">{label(b.action)}</StackCell>
                      <StackCell label="Changes" className="font-mono">{b.changes.toLocaleString()}</StackCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
          <div className="min-w-0 space-y-2">
            <h3 className="font-semibold">Score by column</h3>
            <div className={FRAME}>
              <Table className={STACK_TABLE}>
                <TableHeader className={STACK_HEAD}>
                  <TableRow>
                    <TableHead>Column</TableHead>
                    <TableHead>Before</TableHead>
                    <TableHead>After</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {results.columns.map((c) => (
                    <TableRow key={c.name} data-testid="column-row">
                      <StackCell label="Column" className="font-mono text-xs [overflow-wrap:anywhere]">{c.name}</StackCell>
                      <StackCell label="Before" className="font-mono">{qualityCell(c.before, 'new')}</StackCell>
                      <StackCell label="After" className={`font-mono ${AFTER}`}>{qualityCell(c.after, 'removed')}</StackCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        </div>
      </div>
    </details>
  )
}

export function ResultsScreen() {
  const { state, dispatch } = useAppState()
  const { results, datasetId, upload } = state

  if (!results || !datasetId) {
    return (
      <Card>
        <CardContent className="space-y-4">
          <h1 className="text-2xl font-semibold sm:text-3xl">No clean file yet</h1>
          <p className="text-base">No results are available yet. Go back and apply your fixes first.</p>
          <Button className="h-11 max-sm:w-full" onClick={() => dispatch({ type: 'goto', step: 2 })}>
            Back to suggested fixes
          </Button>
        </CardContent>
      </Card>
    )
  }

  const { before, after, summary } = results
  // After a reload the upload is gone, but the profile may still know the name.
  const stem = fileStem(upload?.filename ?? state.profile?.source?.filename)

  return (
    <div className="space-y-10">
      <section aria-labelledby="results-heading" className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-6">
          <div className="min-w-0 space-y-3 sm:flex-[1_1_24rem]">
            <h1 id="results-heading" className="text-2xl font-semibold sm:text-3xl">
              Your clean file is ready
            </h1>
            <Outcome before={before} after={after} summary={summary} />
          </div>
          <div className="min-w-0 space-y-2 max-sm:w-full sm:max-w-80">
            <Button
              size="lg"
              className="w-full font-semibold"
              onClick={() => startDownload(downloadUrl(datasetId, 'clean.csv'))}
            >
              <Download aria-hidden="true" />
              Download clean file
            </Button>
            <p className="font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]">
              {stem}_clean.csv, {plural(summary.rows_after, 'row')}
            </p>
          </div>
        </div>
        {results.warnings.length > 0 && (
          <div role="status" className="rounded-md border border-warning/30 bg-warning-soft p-4 text-warning">
            <p className="font-semibold">Warnings</p>
            <ul className="mt-1 list-disc pl-5 text-sm [overflow-wrap:anywhere]">
              {results.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <OtherFiles datasetId={datasetId} stem={stem} upload={upload} />

      <ChangeLog
        datasetId={datasetId}
        initial={results.changes}
        rules={[...new Set(summary.by_rule.map((b) => b.rule_id))]}
        columns={results.columns.map((c) => c.name)}
      />

      <ScoreDetails results={results} />

      <div className="flex flex-col gap-3 sm:flex-row sm:justify-between">
        <Button variant="outline" className="h-11" onClick={() => dispatch({ type: 'goto', step: 2 })}>
          Back to suggested fixes
        </Button>
        <Button variant="outline" className="h-11" onClick={() => dispatch({ type: 'reset' })}>
          Clean another file
        </Button>
      </div>
    </div>
  )
}
