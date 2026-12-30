import { cancel } from '@/api/client'
import { Button } from '@/components/ui/button'
import { useAppState } from '@/state/AppState'

/** Live site only: stops the browser engine and goes back to Choose file. */
export function CancelButton() {
  const { dispatch } = useAppState()
  if (import.meta.env.VITE_ENGINE !== 'browser') return null
  return (
    <Button
      type="button"
      variant="outline"
      className="min-h-11 w-full sm:w-auto"
      onClick={() => {
        cancel()
        dispatch({ type: 'cancel' })
      }}
    >
      Cancel
    </Button>
  )
}
