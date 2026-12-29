import { cn } from '@/lib/utils'
import { STEPS, useAppState } from '@/state/AppState'

const CLEANING = 3

export function Stepper() {
  const { state, dispatch } = useAppState()
  const current = state.step
  // The running job's own screen: profile job -> Profile (1), clean job -> Cleaning (3).
  const jobStep = state.profile ? CLEANING : 1
  return (
    <nav aria-label="Progress">
      <p className="text-sm font-medium sm:hidden">
        Step {current + 1} of {STEPS.length}: {STEPS[current]}
      </p>
      <ol className="hidden flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-muted-foreground sm:flex">
        {STEPS.map((label, i) => {
          const isCurrent = i === current
          const done = i < current
          const locked = state.jobRunning && i !== jobStep && i !== current && (done || i === CLEANING)
          const clickable = state.jobRunning
            ? i === jobStep && !isCurrent
            : done && i !== CLEANING
          const body = (
            <>
              {done && (
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
                  <path d="M2.5 7.5l3 3 6-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
              <span>
                {i + 1}. {label}
                {done && <span className="sr-only"> (done)</span>}
              </span>
            </>
          )
          return (
            <li
              key={label}
              className={cn(
                'flex items-center gap-1.5 whitespace-nowrap',
                done && 'text-primary-text',
                isCurrent && 'border-b-2 border-foreground pb-0.5 font-semibold text-foreground',
              )}
              aria-current={isCurrent ? 'step' : undefined}
            >
              {clickable ? (
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'goto', step: i })}
                  className="flex items-center gap-1.5 underline-offset-4 hover:underline pointer-coarse:min-h-11"
                >
                  {body}
                </button>
              ) : locked ? (
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  title="A job is still running. Wait for it to finish."
                  className="flex cursor-not-allowed items-center gap-1.5 text-muted-foreground"
                >
                  {body}
                  <span className="sr-only">A job is still running. Wait for it to finish.</span>
                </button>
              ) : (
                body
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
