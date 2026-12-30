import { useEffect, useState } from 'react'
import { Landing } from '@/landing/Landing'
import { parseUrl } from '@/lib/urlState'
import { LogoMark } from '@/components/LogoMark'
import { Stepper } from '@/components/Stepper'
import { UploadScreen } from '@/screens/UploadScreen'
import { ProfileScreen } from '@/screens/ProfileScreen'
import { FixesScreen } from '@/screens/FixesScreen'
import { ProcessingScreen } from '@/screens/ProcessingScreen'
import { ResultsScreen } from '@/screens/ResultsScreen'
import { RestoreGate } from '@/screens/RestoreGate'
import { AppStateProvider, useAppState } from '@/state/AppState'

function Shell({ file, onFileUsed }: { file: File | null; onFileUsed: () => void }) {
  const { state } = useAppState()
  // A new step starts at its heading, not where the last one was scrolled to.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [state.step])
  return (
    <div className="min-h-screen bg-background text-foreground">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-30 focus:rounded-md focus:bg-card focus:text-foreground focus:px-3 focus:py-2 focus:underline"
      >
        Skip to content
      </a>
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-[75rem] flex-wrap items-center gap-x-8 gap-y-2.5 px-4 py-3.5 sm:px-6">
          <p className="flex items-center gap-2.5 text-lg font-semibold">
            <LogoMark />
            Mendsheet
          </p>
          <Stepper />
          {state.upload && (
            <p className="ml-auto hidden max-w-64 truncate font-mono text-xs text-muted-foreground lg:block">
              {state.upload.filename}
            </p>
          )}
        </div>
      </header>
      <main id="main" className="mx-auto max-w-[75rem] px-4 py-8 sm:py-10 sm:px-6">
        <RestoreGate key={state.datasetId}>
          {state.step === 0 ? (
            <UploadScreen initialFile={file ?? undefined} onInitialFileUsed={onFileUsed} />
          ) : state.step === 1 ? (
            <ProfileScreen />
          ) : state.step === 2 ? (
            <FixesScreen />
          ) : state.step === 3 ? (
            <ProcessingScreen />
          ) : (
            <ResultsScreen />
          )}
        </RestoreGate>
      </main>
    </div>
  )
}

export default function App() {
  const [entered, setEntered] = useState(
    () => parseUrl(window.location.search) !== null || window.location.hash === '#start',
  )
  const [file, setFile] = useState<File | null>(null)
  useEffect(() => {
    const onHash = () => {
      if (window.location.hash === '') setEntered(false)
      else if (window.location.hash === '#start') setEntered(true)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  if (!entered) {
    return (
      <Landing
        onFile={(f) => {
          window.location.hash = 'start'
          setFile(f)
          setEntered(true)
        }}
      />
    )
  }
  return (
    <AppStateProvider>
      <Shell file={file} onFileUsed={() => setFile(null)} />
    </AppStateProvider>
  )
}
