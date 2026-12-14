import { useEffect, useState } from 'react'
import { Clock, Loader2 } from 'lucide-react'
import { getResults } from '@/api/client'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { useAppState } from '@/state/AppState'
import { PAGE_SIZE } from './ResultsScreen'
import { ExpiredCard } from '@/components/ExpiredCard'
import { friendlyJobError, isNotFound } from '@/lib/jobErrors'
import { FocusedAlert } from '@/components/FocusedAlert'
import { SLOW_AFTER_MS, useJobPolling } from '@/lib/useJobPolling'

export function ProcessingScreen() {
  const { state, dispatch } = useAppState()
  const { jobId, datasetId } = state
  const [pct, setPct] = useState(0)
  const [step, setStep] = useState('Starting')
  const [queued, setQueued] = useState(true)
  const [slow, setSlow] = useState(false)
  const [failure, setFailure] = useState<{ code: string; message: string } | null>(null)

  useEffect(() => {
    const t = setTimeout(() => setSlow(true), SLOW_AFTER_MS)
    return () => clearTimeout(t)
  }, [])

  useJobPolling(
    datasetId ? jobId : null,
    async (job) => {
      setQueued(job.status === 'queued')
      setPct(job.progress_pct)
      setStep(job.current_step)
      if (job.status === 'failed') {
        dispatch({ type: 'job_finished' })
        setFailure({
          code: job.error?.code ?? 'internal_error',
          message: friendlyJobError(job.error?.code, job.error?.message, 'Cleaning failed.'),
        })
      } else if (job.status === 'done') {
        dispatch({ type: 'job_finished' })
        const results = await getResults(datasetId!, { limit: PAGE_SIZE })
        dispatch({ type: 'results_loaded', results })
        dispatch({ type: 'goto', step: 4 })
      }
    },
    (e) => {
      dispatch({ type: 'job_finished' })
      setFailure({
        code: isNotFound(e) ? 'expired' : 'client_error',
        message:
          e instanceof Error
            ? friendlyJobError((e as { code?: string }).code, e.message, 'Something went wrong.')
            : 'Something went wrong.',
      })
    },
  )

  if (!jobId || !datasetId) {
    return (
      <Card>
        <CardContent className="space-y-4 pt-6">
          <p>There is no cleaning job to show yet. Choose your fixes first.</p>
          <Button onClick={() => dispatch({ type: 'goto', step: 2 })}>Back to suggested fixes</Button>
        </CardContent>
      </Card>
    )
  }

  if (failure?.code === 'expired') return <ExpiredCard />

  if (failure) {
    return (
      <Card className="mx-auto max-w-xl">
        <CardHeader>
          <CardTitle>
            <h1 className="text-xl font-semibold">Cleaning did not finish</h1>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <FocusedAlert className="rounded-lg border border-danger/30 bg-danger-soft p-3 text-danger">
            {failure.message}
          </FocusedAlert>
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => dispatch({ type: 'goto', step: 2 })}>Back to suggested fixes</Button>
            <Button variant="outline" onClick={() => dispatch({ type: 'reset' })}>
              Try another file
            </Button>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="mx-auto max-w-xl">
      <CardHeader>
        <CardTitle>
          <h1 className="text-xl font-semibold">Cleaning your file</h1>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {queued ? (
          <div className="flex items-center gap-4">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-neutral-soft text-neutral">
              <Clock className="size-6" aria-hidden="true" />
            </span>
            <p className="text-sm text-muted-foreground">Waiting to start. Your file is in line.</p>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-4">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-accent text-primary-text">
                <Loader2 className="size-6 animate-spin" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-2xl font-semibold tabular-nums">{Math.round(pct)}%</p>
                <Progress
                  value={pct}
                  aria-label="Cleaning progress"
                  className="[&_[data-slot=progress-track]]:h-2"
                />
              </div>
            </div>
            <p className="text-sm text-muted-foreground">{step}</p>
          </>
        )}
        <p aria-live="polite" className="sr-only">
          {queued ? 'Waiting to start' : step}
        </p>
        {slow && <p className="text-sm text-muted-foreground">Large files can take a few minutes.</p>}
        <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
          {import.meta.env.VITE_ENGINE === 'browser'
            ? 'Your file is cleaned in this browser tab. The original upload is never modified.'
            : 'Your file is cleaned on the server. The original upload is never modified.'}
        </p>
      </CardContent>
    </Card>
  )
}
