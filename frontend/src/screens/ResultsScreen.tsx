import { useEffect, useRef, useState } from 'react'
import { Download, Minus, TrendingDown, TrendingUp } from 'lucide-react'
import { downloadUrl, getResults, startDownload } from '@/api/client'
import type {
  ChangeAction,
  ChangesPage,
  ChangeType,
  ColumnQuality,
  QualityScore,
  ResultsQuery,
} from '@/api/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ruleName } from '@/lib/ruleNames'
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
const CHANGE_TYPES: ChangeType[] = ['cell', 'row_removed', 'column_removed', 'header_renamed', 'column_added']
const SELECT_CLASS =
  'h-9 w-full rounded-lg border border-input bg-card px-2 text-sm pointer-coarse:min-h-11'

/** Display text for raw enum values. Option values and API values stay raw. */
const ENUM_LABEL: Record<string, string> = {
  auto: 'Automatic',
  approved: 'Approved',
  cell: 'Cell',
  row_removed: 'Row removed',
  column_removed: 'Column removed',
  header_renamed: 'Header renamed',
  column_added: 'Column added',
}
const label = (v: string) => ENUM_LABEL[v] ?? v

const r = (n: number) => Math.round(n * 10) / 10
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm" data-testid="tile">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{value}</p>
    </div>
  )
}

function Trunc({ value }: { value: string | null }) {
  if (value === null) return <span className="whitespace-nowrap text-muted-foreground">(empty)</span>
  return (
    <span title={value} className="block max-w-[14rem] whitespace-normal [overflow-wrap:anywhere]">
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
            <TableCell>{column}</TableCell>
            <TableCell className="whitespace-normal">
              <Trunc value={v === null || v === '' ? null : String(v)} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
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
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">
          <h2>Change log</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-3 rounded-lg bg-muted p-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <Label htmlFor="f-rule">Rule</Label>
            <select id="f-rule" className={SELECT_CLASS} value={ruleId} onChange={(e) => onFilter(setRuleId)(e.target.value)}>
              <option value="">All rules</option>
              {rules.map((x) => (
                <option key={x} value={x}>
                  {ruleName(x)}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="f-column">Column</Label>
            <Input
              id="f-column"
              list="f-column-list"
              value={column}
              onChange={(e) => setColumn(e.target.value)}
              placeholder="Any column"
              className="bg-card"
            />
            <datalist id="f-column-list">
              {columns.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
          <div className="space-y-1">
            <Label htmlFor="f-action">Action</Label>
            <select
              id="f-action"
              className={SELECT_CLASS}
              value={action}
              onChange={(e) => onFilter((v) => setAction(v as ChangeAction | ''))(e.target.value)}
            >
              <option value="">All actions</option>
              <option value="auto">{label('auto')}</option>
              <option value="approved">{label('approved')}</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="f-type">Change type</Label>
            <select
              id="f-type"
              className={SELECT_CLASS}
              value={changeType}
              onChange={(e) => onFilter((v) => setChangeType(v as ChangeType | ''))(e.target.value)}
            >
              <option value="">All types</option>
              {CHANGE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {label(t)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-danger/30 bg-danger-soft p-3 text-sm text-danger">
            {error}
          </p>
        )}
        {loading && (
          <p role="status" className="text-sm text-muted-foreground">
            Loading changes...
          </p>
        )}

        {page.total === 0 && !loading && !error ? (
          <p className="rounded-lg border border-border py-6 text-center text-muted-foreground">
            No changes match these filters.
          </p>
        ) : (
          <>
            <div
              aria-busy={loading}
              className={`overflow-hidden rounded-lg border border-border transition-opacity ${loading ? 'opacity-60' : ''}`}
            >
              <Table>
                <TableHeader className="bg-muted">
                  <TableRow>
                    <TableHead className="sticky left-0 bg-muted">Row</TableHead>
                    <TableHead>Column</TableHead>
                    <TableHead>Rule</TableHead>
                    <TableHead>Old value</TableHead>
                    <TableHead>New value</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Type</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {page.items.map((c, i) => (
                    <TableRow key={`${c.rule_id}-${c.row_id}-${c.column}-${i}`} data-testid="change-row">
                      <TableCell className="sticky left-0 bg-card">{c.row_id ?? ''}</TableCell>
                      <TableCell>{c.column ?? ''}</TableCell>
                      <TableCell>{ruleName(c.rule_id)}</TableCell>
                      <TableCell className="whitespace-normal">
                        {c.change_type === 'row_removed' ? (
                          <RemovedRow value={c.old_value} />
                        ) : (
                          <Trunc value={c.old_value} />
                        )}
                      </TableCell>
                      <TableCell className="whitespace-normal">
                        <Trunc value={c.new_value} />
                      </TableCell>
                      <TableCell>{label(c.action)}</TableCell>
                      <TableCell>{label(c.change_type)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground" aria-live="polite">
                Showing {from}-{to} of {page.total}
              </p>
              <div className="flex gap-2">
                <Button variant="outline" disabled={loading || offset === 0} onClick={() => setOffset(Math.max(0, offset - pageSize))}>
                  Previous
                </Button>
                <Button variant="outline" disabled={loading || offset + pageSize >= page.total} onClick={() => setOffset(offset + pageSize)}>
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

function qualityCell(q: ColumnQuality | null, missing: string) {
  return q ? String(r(q.score)) : missing
}

export function ResultsScreen() {
  const { state, dispatch } = useAppState()
  const { results, datasetId } = state

  if (!results || !datasetId) {
    return (
      <Card>
        <CardContent className="space-y-4 pt-6">
          <p>No results are available yet. Go back and apply your fixes first.</p>
          <Button onClick={() => dispatch({ type: 'goto', step: 2 })}>Back to suggested fixes</Button>
        </CardContent>
      </Card>
    )
  }

  const { before, after, summary } = results
  const delta = after.overall - before.overall
  const improved = delta >= 0
  const scored = Number.isFinite(delta)
  const change =
    r(delta) === 0 ? 'No change' : `${improved ? 'Up' : 'Down'} ${plural(Math.abs(r(delta)), 'point')}`

  return (
    <div className="space-y-6">
      <Card className="overflow-hidden">
        <CardHeader>
          <CardTitle className="text-xl">
            <h1>Results</h1>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex flex-col gap-4 rounded-xl bg-accent p-5 ring-1 ring-border sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-3" data-testid="headline">
                {scored ? (
                  <>
                    <p className="text-3xl font-bold text-accent-foreground tabular-nums">
                      Quality score {r(before.overall)} {'→'} {r(after.overall)}
                    </p>
                    <Badge
                      variant="outline"
                      className={`h-auto border-transparent px-3 py-1 text-sm font-semibold ${
                        r(delta) === 0
                          ? 'bg-neutral-soft text-neutral'
                          : improved
                            ? 'bg-success-soft text-success'
                            : 'bg-danger-soft text-danger'
                      }`}
                    >
                      {r(delta) === 0 ? (
                        <Minus aria-hidden="true" />
                      ) : improved ? (
                        <TrendingUp aria-hidden="true" />
                      ) : (
                        <TrendingDown aria-hidden="true" />
                      )}
                      {change}
                    </Badge>
                  </>
                ) : (
                  <p className="text-xl font-semibold">Quality score not available</p>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                {plural(summary.cells_changed, 'cell')} changed and {plural(summary.rows_removed, 'row')} removed.
              </p>
            </div>
            <Button onClick={() => startDownload(downloadUrl(datasetId, 'clean.csv'))}>
              <Download aria-hidden="true" />
              Download clean file
            </Button>
          </div>
          {results.warnings.length > 0 && (
            <div role="status" className="rounded-xl border border-warning/30 bg-warning-soft p-4 text-warning">
              <p className="font-semibold">Warnings</p>
              <ul className="mt-1 list-disc pl-5 text-sm">
                {results.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="overflow-x-auto rounded-lg border border-border">
            <Table className="min-w-[20rem]">
              <TableHeader className="bg-muted">
                <TableRow>
                  <TableHead>Dimension</TableHead>
                  <TableHead>Before</TableHead>
                  <TableHead>After</TableHead>
                  <TableHead>Change</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {SCORE_ROWS.map(({ key, label, hint }) => {
                  const d = r(after[key] - before[key])
                  const word = d === 0 ? 'unchanged' : `${d > 0 ? 'up' : 'down'} ${Math.abs(d).toFixed(1)}`
                  const color = d > 0 ? 'text-success' : d < 0 ? 'text-danger' : 'text-muted-foreground'
                  return (
                    <TableRow key={key} data-testid="dimension-row">
                      <TableCell className="whitespace-normal">
                        <span className="font-medium">{label}</span>
                        <span className="block text-xs font-normal text-muted-foreground">{hint}</span>
                      </TableCell>
                      <TableCell className="tabular-nums text-muted-foreground">{before[key].toFixed(1)}</TableCell>
                      <TableCell className="font-semibold tabular-nums">{after[key].toFixed(1)}</TableCell>
                      <TableCell className={`font-medium tabular-nums ${color}`}>
                        <span aria-hidden="true">{d > 0 ? '+' : ''}{d.toFixed(1)}</span>
                        <span className="sr-only">{word}</span>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Cells changed" value={String(summary.cells_changed)} />
        <Tile label="Rows" value={`${summary.rows_before} → ${summary.rows_after} (${summary.rows_removed} removed)`} />
        <Tile label="Columns removed" value={String(summary.columns_removed)} />
        <Tile label="Columns added" value={String(summary.columns_added)} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">
              <h2>Changes by rule</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted">
                <TableRow>
                  <TableHead>Rule</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Changes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {summary.by_rule.map((b) => (
                  <TableRow key={`${b.rule_id}-${b.action}`}>
                    <TableCell>{ruleName(b.rule_id)}</TableCell>
                    <TableCell>{label(b.action)}</TableCell>
                    <TableCell className="tabular-nums">{b.changes}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">
              <h2>Score by column</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted">
                <TableRow>
                  <TableHead>Column</TableHead>
                  <TableHead>Before</TableHead>
                  <TableHead>After</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {results.columns.map((c) => (
                  <TableRow key={c.name} data-testid="column-row">
                    <TableCell className="break-all">{c.name}</TableCell>
                    <TableCell className="tabular-nums text-muted-foreground">{qualityCell(c.before, 'new')}</TableCell>
                    <TableCell className="font-semibold tabular-nums">{qualityCell(c.after, 'removed')}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <ChangeLog
        datasetId={datasetId}
        initial={results.changes}
        rules={[...new Set(summary.by_rule.map((b) => b.rule_id))]}
        columns={results.columns.map((c) => c.name)}
      />

      <div className="app-action-bar flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
        <Button variant="outline" onClick={() => dispatch({ type: 'goto', step: 2 })}>
          Back to suggested fixes
        </Button>
        <Button onClick={() => dispatch({ type: 'goto', step: 5 })}>Continue to report, change log and recipe</Button>
      </div>
    </div>
  )
}
