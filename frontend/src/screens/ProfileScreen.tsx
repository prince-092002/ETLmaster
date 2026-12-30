import { useState } from 'react'
import { getProfile } from '@/api/client'
import type { ColumnProfile, IssueCode, ProfileResponse, QualityScore, SourceInfo } from '@/api/types'
import { CancelButton } from '@/components/CancelButton'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { FocusedAlert } from '@/components/FocusedAlert'
import { ExpiredCard } from '@/components/ExpiredCard'
import { friendlyJobError, isNotFound } from '@/lib/jobErrors'
import { useJobPolling } from '@/lib/useJobPolling'
import { useAppState } from '@/state/AppState'

const ISSUE_LABELS: Record<IssueCode, string> = {
  missing_values: 'Missing values',
  null_tokens: 'Placeholder nulls',
  whitespace: 'Extra spaces',
  hidden_characters: 'Hidden characters',
  encoding_damage: 'Garbled text',
  mixed_types: 'Mixed types',
  numeric_as_text: 'Numbers stored as text',
  mixed_date_formats: 'Mixed date formats',
  ambiguous_dates: 'Ambiguous dates',
  inconsistent_booleans: 'Inconsistent yes/no',
  inconsistent_categories: 'Inconsistent categories',
  outliers: 'Outliers',
  duplicate_keys: 'Duplicate keys',
  messy_header: 'Messy header',
  empty_column: 'Empty column',
}

const DIMENSIONS: (keyof Omit<QualityScore, 'overall'>)[] = [
  'completeness',
  'validity',
  'consistency',
  'uniqueness',
  'conformity',
]

/** Bands: below 70 is danger, below 90 is warning. Issue severity: high = danger, medium = warning. */
function scoreClass(value: number): string {
  if (value >= 90) return ''
  return value >= 70 ? 'text-warning' : 'text-danger'
}

const SEVERITY_CLASS: Record<string, string> = { high: 'text-danger', medium: 'text-warning' }

const HEADINGS = ['Column', 'Type', 'Missing', 'Unique values', 'Sample values', 'Issues']

/** Stacks to label/value rows under 640px; the explicit roles keep table semantics when display changes. */
function ColumnRow({ col }: { col: ColumnProfile }) {
  const missing = Math.round(col.null_pct * 10) / 10
  const cell =
    'border-border px-3.5 py-2.5 align-top break-words max-sm:flex max-sm:justify-between max-sm:gap-4 max-sm:py-1 sm:border-r sm:last:border-r-0'
  const label = (text: string) => (
    <span aria-hidden="true" className="shrink-0 font-sans text-sm text-muted-foreground sm:hidden">
      {text}
    </span>
  )
  return (
    <tr role="row" data-testid="column-row" className="border-t border-border max-sm:block max-sm:py-2">
      <th scope="row" role="rowheader" className={`${cell} text-left font-mono text-xs font-medium max-sm:block [overflow-wrap:anywhere]`}>
        {col.name}
      </th>
      <td role="cell" className={cell}>
        {label('Type')}
        <span>{col.inferred_type}</span>
      </td>
      <td role="cell" className={`${cell} font-mono text-xs`}>
        {label('Missing')}
        <span>{missing}%</span>
      </td>
      <td role="cell" className={`${cell} font-mono text-xs`}>
        {label('Unique values')}
        <span>{col.distinct_count.toLocaleString()}</span>
      </td>
      <td role="cell" className={`${cell} font-mono text-xs [overflow-wrap:anywhere]`}>
        {label('Sample values')}
        <span className="min-w-0">{col.samples.length ? col.samples.slice(0, 5).join(', ') : 'None'}</span>
      </td>
      <td role="cell" className={cell}>
        {label('Issues')}
        {col.issues.length > 0 ? (
          <ul aria-label={`Issues in ${col.name}`} className="max-sm:text-right">
            {col.issues.map((i) => (
              <li key={i.code} title={i.code} className={SEVERITY_CLASS[i.severity] ?? 'text-muted-foreground'}>
                {ISSUE_LABELS[i.code] ?? i.code}
              </li>
            ))}
          </ul>
        ) : (
          <span className="text-muted-foreground">None</span>
        )}
      </td>
    </tr>
  )
}

export function ProfileScreen() {
  const { state, dispatch } = useAppState()
  const { profile, jobId, datasetId } = state
  const [pct, setPct] = useState(0)
  const [step, setStep] = useState('Starting')
  const [error, setError] = useState<string | null>(null)
  const [expired, setExpired] = useState(false)
  const [queued, setQueued] = useState(true)

  useJobPolling(
    profile || !datasetId ? null : jobId,
    async (job) => {
      setQueued(job.status === 'queued')
      setPct(job.progress_pct)
      setStep(job.current_step)
      if (job.status === 'failed') {
        dispatch({ type: 'job_finished' })
        setError(friendlyJobError(job.error?.code, job.error?.message, 'Profiling failed.'))
        setExpired(job.error?.code === 'expired')
      } else if (job.status === 'done') {
        dispatch({ type: 'job_finished' })
        const p = await getProfile(datasetId!)
        dispatch({ type: 'profile_loaded', profile: p })
      }
    },
    (e) => {
      dispatch({ type: 'job_finished' })
      setError(e instanceof Error ? e.message : 'Something went wrong.')
      setExpired(isNotFound(e))
    },
  )

  if (error && expired) return <ExpiredCard />

  if (error) {
    return (
      <div className="max-w-xl space-y-4">
        <h1 className="text-3xl font-semibold">Could not profile the file</h1>
        <FocusedAlert className="rounded-md border border-danger bg-danger-soft p-3 text-danger">{error}</FocusedAlert>
        <Button className="min-h-11 w-full sm:w-auto" onClick={() => dispatch({ type: 'reset' })}>
          Choose another file
        </Button>
      </div>
    )
  }

  if (!profile) {
    return (
      <div className="max-w-xl space-y-4">
        <h1 className="text-3xl font-semibold">Profiling your file</h1>
        <div className="space-y-3 rounded-md border border-border bg-card p-5">
          <Progress value={pct} aria-label="Profiling progress" />
          <p className="text-sm text-muted-foreground">
            {queued ? 'Waiting to start. Your file is in line.' : `${step} (${Math.round(pct)}%)`}
          </p>
          <p aria-live="polite" className="sr-only">
            {queued ? 'Waiting to start' : step}
          </p>
        </div>
        <CancelButton />
      </div>
    )
  }

  return <ProfileView profile={profile} />
}

const DELIMITER_NAMES: Record<string, string> = { ',': 'comma', ';': 'semicolon', '\t': 'tab', '|': 'pipe' }

function FileFacts({ source }: { source: SourceInfo }) {
  if (source.file_type === 'xlsx') {
    return <p className="text-sm text-muted-foreground">Excel file</p>
  }
  return (
    <div className="text-sm text-muted-foreground" data-testid="file-facts">
      {source.encoding && <p>Encoding: {source.encoding}</p>}
      {source.delimiter && <p>Delimiter: {DELIMITER_NAMES[source.delimiter] ?? source.delimiter}</p>}
      {source.encoding?.toLowerCase() === 'windows-1252' && (
        <p className="mt-1 max-w-2xl">
          Latin-script files are read as Windows-1252. If accented letters look wrong (for example Polish or Czech
          text), the file may use a different encoding.
        </p>
      )}
    </div>
  )
}

function ProfileView({ profile }: { profile: ProfileResponse }) {
  const { dispatch } = useAppState()
  const issueCount = profile.columns.reduce((n, c) => n + c.issues.length, 0)
  const score = Math.round(profile.quality.overall)
  const count = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <h1 className="text-3xl font-semibold">
          {count(profile.row_count, 'row')} and {count(profile.column_count, 'column')}, quality score{' '}
          <span data-testid="overall-score">{score}</span> out of 100
        </h1>
        <p>
          <span className="font-mono break-all">{profile.source.filename}</span> has {count(issueCount, 'issue')} across
          its columns.
        </p>
        <FileFacts source={profile.source} />
        {!!profile.source.warnings?.length && (
          <div role="status" className="rounded-md border border-warning/30 bg-warning-soft p-4 text-warning">
            <p className="font-semibold">Warnings</p>
            <ul className="mt-1 list-disc pl-5 text-sm [overflow-wrap:anywhere]">
              {profile.source.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <section aria-labelledby="quality-h" className="max-w-sm space-y-3">
        <h2 id="quality-h" className="text-[1.1875rem] font-semibold">
          Quality scores
        </h2>
        <div className="rounded-md border border-border bg-card">
          <table className="w-full text-[0.9375rem]">
            <tbody className="divide-y divide-border">
              {DIMENSIONS.map((d) => (
                <tr key={d}>
                  <th scope="row" className="border-r border-border px-3.5 py-2 text-left font-normal capitalize">
                    {d}
                  </th>
                  <td className={`px-3.5 py-2 text-right font-mono text-xs ${scoreClass(Math.round(profile.quality[d]))}`}>
                    {Math.round(profile.quality[d])}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="cols-h" className="space-y-3">
        <h2 id="cols-h" className="text-[1.1875rem] font-semibold">
          Columns
        </h2>
        <div className="rounded-md border border-border bg-card">
          <table role="table" aria-labelledby="cols-h" className="w-full text-sm max-sm:block">
            <thead role="rowgroup" className="max-sm:sr-only">
              <tr role="row" className="bg-muted text-muted-foreground">
                {HEADINGS.map((h) => (
                  <th key={h} scope="col" role="columnheader" className="border-r border-border px-3.5 py-2 text-left text-xs font-medium last:border-r-0">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody role="rowgroup" className="max-sm:block max-sm:[&>tr:first-child]:border-t-0">
              {profile.columns.map((c) => (
                <ColumnRow key={`${c.position}-${c.name}`} col={c} />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="app-action-bar flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
        <Button variant="outline" className="min-h-11" onClick={() => dispatch({ type: 'goto', step: 0 })}>
          Back
        </Button>
        <Button className="min-h-11" onClick={() => dispatch({ type: 'goto', step: 2 })}>
          Review suggested fixes
        </Button>
      </div>
    </div>
  )
}
