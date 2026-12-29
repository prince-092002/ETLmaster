import { Component, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

/** Shows a message instead of a blank page when rendering fails. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <Card className="mx-auto mt-10 max-w-xl">
        <CardContent className="space-y-4 pt-6">
          <p role="alert" className="rounded-lg bg-neutral-soft p-3 text-neutral">
            Something went wrong. Your file has not been changed.
          </p>
          <Button onClick={() => window.location.assign(window.location.pathname)}>Start again</Button>
        </CardContent>
      </Card>
    )
  }
}
