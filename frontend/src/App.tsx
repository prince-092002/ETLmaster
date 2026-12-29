import { useEffect, useState } from 'react'
import { FileSpreadsheet, ShieldCheck } from 'lucide-react'
import { Landing } from '@/landing/Landing'
import { parseUrl } from '@/lib/urlState'
import { Stepper } from '@/components/Stepper'
import { UploadScreen } from '@/screens/UploadScreen'
import { ProfileScreen } from '@/screens/ProfileScreen'
import { FixesScreen } from '@/screens/FixesScreen'
import { ProcessingScreen } from '@/screens/ProcessingScreen'
import { ResultsScreen } from '@/screens/ResultsScreen'
import { DownloadsScreen } from '@/screens/DownloadsScreen'
import { RestoreGate } from '@/screens/RestoreGate'
import { AppStateProvider, useAppState } from '@/state/AppState'

function Shell({ file, onFileUsed }: { file: File | null; onFileUsed: () => void }) {
  const { state } = useAppState()
  return (
    <div className="min-h-screen bg-background text-foreground">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-30 focus:rounded-md focus:bg-card focus:text-foreground focus:px-3 focus:py-2 focus:shadow"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-20 border-b border-white/10 bg-brand text-brand-foreground">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                <FileSpreadsheet className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-base font-semibold leading-tight tracking-tight">Mendsheet</p>
                <p className="truncate text-xs text-brand-muted">
                  Profile, clean and document messy spreadsheets
                </p>
              </div>
            </div>
            <span className="hidden items-center gap-1.5 rounded-full border border-white/10 px-3 py-1 text-xs font-medium text-brand-foreground sm:inline-flex">
              <ShieldCheck className="size-3.5 text-success-on-brand" aria-hidden="true" />
              Original file untouched
            </span>
          </div>
          <Stepper />
        </div>
      </header>
      <main id="main" className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <RestoreGate key={state.datasetId}>
          {state.step === 0 ? (
            <UploadScreen initialFile={file ?? undefined} onInitialFileUsed={onFileUsed} />
          ) : state.step === 1 ? (
            <ProfileScreen />
          ) : state.step === 2 ? (
            <FixesScreen />
          ) : state.step === 3 ? (
            <ProcessingScreen />
          ) : state.step === 4 ? (
            <ResultsScreen />
          ) : (
            <DownloadsScreen />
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
