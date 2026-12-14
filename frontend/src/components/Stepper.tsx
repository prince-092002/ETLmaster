import { cn } from '@/lib/utils'
import { STEPS, useAppState } from '@/state/AppState'

const PROCESSING = 3

export function Stepper() {
  const { state, dispatch } = useAppState()
  const current = state.step
  // The running job's own screen: profile job -> Profile (1), clean job -> Processing (3).
  const jobStep = state.profile ? PROCESSING : 1
  return (
    <nav aria-label="Progress">
      <p className="text-sm font-medium text-brand-foreground md:hidden">
        Step {current + 1} of {STEPS.length}: {STEPS[current]}
      </p>
      <ol className="hidden md:flex md:items-center md:gap-1.5">
        {STEPS.map((label, i) => {
          const isCurrent = i === current
          const done = i < current
          const locked = state.jobRunning && i !== jobStep && i !== current && (done || i === PROCESSING)
          const clickable = state.jobRunning
            ? i === jobStep && !isCurrent
            : done && i !== PROCESSING
          const body = (
            <>
              <span
                className={cn(
                  'flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold transition-colors',
                  isCurrent && 'border-primary bg-primary text-primary-foreground',
                  done && !isCurrent && 'border-success-on-brand/40 bg-success-on-brand/10 text-success-on-brand',
                  !isCurrent && !done && 'border-white/25 text-brand-muted',
                )}
                aria-hidden="true"
              >
                {done ? '✓' : i + 1}
              </span>
              <span
                className={cn(
                  'text-sm transition-colors',
                  isCurrent ? 'font-semibold text-brand-foreground' : done ? 'text-brand-foreground' : 'text-brand-muted',
                )}
              >
                {label}
              </span>
            </>
          )
          return (
            <li
              key={label}
              className="flex items-center gap-1.5"
              aria-current={isCurrent ? 'step' : undefined}
            >
              {clickable ? (
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'goto', step: i })}
                  className="flex items-center gap-2 rounded-lg px-1 py-0.5 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {body}
                </button>
              ) : locked ? (
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  title="A job is still running. Wait for it to finish."
                  className="flex cursor-not-allowed items-center gap-2 rounded-lg px-1 py-0.5 opacity-50"
                >
                  {body}
                  <span className="sr-only">A job is still running. Wait for it to finish.</span>
                </button>
              ) : (
                <span className="flex items-center gap-2 px-1 py-0.5">{body}</span>
              )}
              {i < STEPS.length - 1 && (
                <span
                  className={cn('mx-1 h-px w-6', done ? 'bg-success-on-brand/50' : 'bg-white/15')}
                  aria-hidden="true"
                />
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
