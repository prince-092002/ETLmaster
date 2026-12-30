import { useEffect, useState } from 'react'
import { getResults } from '@/api/client'
import { CancelButton } from '@/components/CancelButton'
import { Button } from '@/components/ui/button'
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
      <div className="max-w-xl space-y-4">
        <h1 className="text-3xl font-semibold">Nothing to clean yet</h1>
        <p>There is no cleaning job to show yet. Choose your fixes first.</p>
        <Button className="min-h-11 w-full sm:w-auto" onClick={() => dispatch({ type: 'goto', step: 2 })}>
          Back to suggested fixes
        </Button>
      </div>
    )
  }

  if (failure?.code === 'expired') return <ExpiredCard />

  if (failure) {
    return (
      <div className="max-w-xl space-y-4">
        <h1 className="text-3xl font-semibold">Cleaning did not finish</h1>
        <FocusedAlert className="rounded-md border border-danger bg-danger-soft p-3 text-danger">
          {failure.message}
        </FocusedAlert>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button className="min-h-11" onClick={() => dispatch({ type: 'goto', step: 2 })}>
            Back to suggested fixes
          </Button>
          <Button variant="outline" className="min-h-11" onClick={() => dispatch({ type: 'reset' })}>
            Try another file
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-3xl font-semibold">Cleaning your file</h1>
      <p className="text-sm text-muted-foreground">
        {import.meta.env.VITE_ENGINE === 'browser'
          ? 'Your file is cleaned in this browser tab. Your original file is never modified.'
          : 'Your file is cleaned on the server. Your original file is never modified.'}
      </p>
      <div className="space-y-3 rounded-md border border-border bg-card p-5">
        {queued ? (
          <p>Waiting to start. Your file is in line.</p>
        ) : (
          <>
            <div className="flex items-baseline justify-between gap-3">
              <p className="min-w-0 break-words">{step}</p>
              <p className="font-mono">{Math.round(pct)}%</p>
            </div>
            <Progress value={pct} aria-label="Cleaning progress" />
          </>
        )}
        <p aria-live="polite" className="sr-only">
          {queued ? 'Waiting to start' : step}
        </p>
        {slow && <p className="text-sm text-muted-foreground">Large files can take a few minutes.</p>}
      </div>
      <CancelButton />
    </div>
  )
}
