import { useState } from 'react'
import { getProfile } from '@/api/client'
import type { ColumnProfile, IssueCode, ProfileResponse, QualityScore, SourceInfo } from '@/api/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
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

/** Bands: good = success, fair = warning, poor = danger. Issue severity: high = danger, medium = warning, low = neutral. */
function tone(value: number): { bar: string; text: string; ring: string } {
  if (value >= 90) return { bar: 'bg-success', text: 'text-success', ring: 'stroke-success' }
  if (value >= 70) return { bar: 'bg-warning', text: 'text-warning', ring: 'stroke-warning' }
  return { bar: 'bg-danger', text: 'text-danger', ring: 'stroke-danger' }
}

function ScoreRing({ value }: { value: number }) {
  const v = Math.round(value)
  const radius = 54
  const circumference = 2 * Math.PI * radius
  const filled = (Math.max(0, Math.min(100, v)) / 100) * circumference
  return (
    <div className="relative size-36 shrink-0">
      <svg viewBox="0 0 128 128" className="size-full -rotate-90" aria-hidden="true">
        <circle cx="64" cy="64" r={radius} fill="none" strokeWidth="10" className="stroke-border" />
        <circle
          cx="64"
          cy="64"
          r={radius}
          fill="none"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${filled} ${circumference}`}
          className={`transition-[stroke-dasharray] duration-700 ${tone(v).ring}`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <p className="text-4xl font-bold tabular-nums" data-testid="overall-score">
          {v}
        </p>
        <p className="text-xs font-medium text-muted-foreground">out of 100</p>
      </div>
    </div>
  )
}

function ScoreBar({ label, value }: { label: string; value: number }) {
  const v = Math.round(value)
  const t = tone(v)
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="capitalize text-muted-foreground">{label}</span>
        <span className={`font-semibold tabular-nums ${t.text}`}>{v}</span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={v}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted"
      >
        <div
          className={`h-full rounded-full transition-all duration-700 ${t.bar}`}
          style={{ width: `${Math.max(0, Math.min(100, v))}%` }}
        />
      </div>
    </div>
  )
}

function ColumnCard({ col }: { col: ColumnProfile }) {
  const missing = Math.round(col.null_pct * 10) / 10
  return (
    <Card data-testid="column-card" className="transition-shadow hover:shadow-md">
      <CardHeader>
        <CardTitle className="flex items-start justify-between gap-2">
          <h3 className="break-all text-base font-semibold">{col.name}</h3>
          <Badge variant="secondary" className="font-mono text-[0.7rem]">
            {col.inferred_type}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <dl className="grid grid-cols-2 gap-3">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Missing</dt>
            <dd className="mt-0.5 font-semibold tabular-nums">{missing}%</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Unique values</dt>
            <dd className="mt-0.5 font-semibold tabular-nums">{col.distinct_count.toLocaleString()}</dd>
          </div>
        </dl>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Sample values</p>
          {col.samples.length ? (
            <p className="mt-1 break-words rounded-md bg-muted px-2 py-1.5 font-mono text-xs text-foreground">
              {col.samples.slice(0, 5).join(', ')}
            </p>
          ) : (
            <p className="mt-1 text-muted-foreground">None</p>
          )}
        </div>
        {col.issues.length > 0 && (
          <ul className="flex flex-wrap gap-1" aria-label={`Issues in ${col.name}`}>
            {col.issues.map((i) => (
              <li key={i.code}>
                <Badge
                  variant="outline"
                  title={i.code}
                  className={
                    i.severity === 'high'
                      ? 'border-danger/30 bg-danger-soft text-danger'
                      : i.severity === 'medium'
                        ? 'border-warning/30 bg-warning-soft text-warning'
                        : 'border-border bg-neutral-soft text-neutral'
                  }
                >
                  {ISSUE_LABELS[i.code] ?? i.code}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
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
      <Card>
        <CardContent className="space-y-4 pt-6">
          <h1 className="text-xl font-semibold">Could not profile the file</h1>
          <FocusedAlert className="rounded-lg border border-danger/30 bg-danger-soft p-3 text-danger">
            {error}
          </FocusedAlert>
          <Button onClick={() => dispatch({ type: 'reset' })}>Back to upload</Button>
        </CardContent>
      </Card>
    )
  }

  if (!profile) {
    return (
      <Card className="mx-auto max-w-xl">
        <CardHeader>
          <CardTitle>
            <h1 className="text-xl font-semibold">Profiling your file</h1>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Progress value={pct} aria-label="Profiling progress" />
          <p className="text-sm text-muted-foreground">
            {queued ? 'Waiting to start. Your file is in line.' : `${step} (${Math.round(pct)}%)`}
          </p>
          <p aria-live="polite" className="sr-only">
            {queued ? 'Waiting to start' : step}
          </p>
        </CardContent>
      </Card>
    )
  }

  return <ProfileView profile={profile} />
}

const DELIMITER_NAMES: Record<string, string> = { ',': 'comma', ';': 'semicolon', '\t': 'tab', '|': 'pipe' }

function FileFacts({ source }: { source: SourceInfo }) {
  if (source.file_type === 'xlsx') {
    return <p className="mt-3 text-sm text-muted-foreground">Excel file</p>
  }
  return (
    <div className="mt-3 text-sm" data-testid="file-facts">
      {source.encoding && <p>Encoding: {source.encoding}</p>}
      {source.delimiter && <p>Delimiter: {DELIMITER_NAMES[source.delimiter] ?? source.delimiter}</p>}
      {source.encoding?.toLowerCase() === 'windows-1252' && (
        <p className="mt-1 text-xs text-muted-foreground">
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
  return (
    <div className="space-y-8">
      <Card>
        <CardHeader>
          <CardTitle>
            <h1 className="text-xl font-semibold">Data quality</h1>
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-8 md:grid-cols-[auto_1fr]">
          <div className="flex flex-col items-center gap-4 border-border md:border-r md:pr-8">
            <p className="text-sm text-muted-foreground">Overall quality score</p>
            <ScoreRing value={profile.quality.overall} />
            <dl className="grid w-full grid-cols-3 gap-2 text-center text-sm">
              <div className="rounded-lg bg-muted px-2 py-2">
                <dt className="text-xs text-muted-foreground">Rows</dt>
                <dd className="font-semibold tabular-nums">{profile.row_count.toLocaleString()}</dd>
              </div>
              <div className="rounded-lg bg-muted px-2 py-2">
                <dt className="text-xs text-muted-foreground">Columns</dt>
                <dd className="font-semibold tabular-nums">{profile.column_count}</dd>
              </div>
              <div className="rounded-lg bg-muted px-2 py-2">
                <dt className="text-xs text-muted-foreground">Issues</dt>
                <dd className="font-semibold tabular-nums">{issueCount}</dd>
              </div>
            </dl>
          </div>
          <div className="min-w-0 space-y-4">
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">File</p>
              <p className="break-all font-medium">{profile.source.filename}</p>
              <FileFacts source={profile.source} />
            </div>
            <div className="space-y-3">
              {DIMENSIONS.map((d) => (
                <ScoreBar key={d} label={d} value={profile.quality[d]} />
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      <section aria-labelledby="cols-h">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 id="cols-h" className="text-xl font-semibold">
            Columns
          </h2>
          <p className="text-sm text-muted-foreground">
            {profile.column_count} {profile.column_count === 1 ? 'column' : 'columns'} profiled
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {profile.columns.map((c) => (
            <ColumnCard key={`${c.position}-${c.name}`} col={c} />
          ))}
        </div>
      </section>

      <div className="app-action-bar flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
        <Button variant="outline" onClick={() => dispatch({ type: 'goto', step: 0 })}>
          Back
        </Button>
        <Button onClick={() => dispatch({ type: 'goto', step: 2 })}>Continue to suggested fixes</Button>
      </div>
    </div>
  )
}
