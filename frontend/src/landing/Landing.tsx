import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { LogoMark } from '@/components/LogoMark'
import { SAMPLES, loadSample } from '@/screens/UploadScreen'
import { FIXES, MENDED, SHEET_COLUMNS, SHEET_ROWS } from './demoData'
import './landing.css'

const behavior = (): ScrollBehavior =>
  typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ? 'auto'
    : 'smooth'

/** Focus first without scrolling: an instant focus scroll would cancel the smooth one. */
const reveal = (el: HTMLElement | null) => {
  el?.focus({ preventScroll: true })
  el?.scrollIntoView?.({ behavior: behavior(), block: 'start' })
}

// The hash is App's routing state (#start), so in-page links scroll without changing it.
const jump = (e: MouseEvent<HTMLAnchorElement>) => {
  e.preventDefault()
  reveal(document.getElementById(e.currentTarget.hash.slice(1)))
}

export function Landing({ onFile }: { onFile: (file: File) => void }) {
  const [picking, setPicking] = useState(false)
  const [sampleError, setSampleError] = useState<'hero' | 'picker' | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (picking) reveal(headingRef.current)
  }, [picking])

  const sample = async (name: string, from: 'hero' | 'picker') => {
    setSampleError(null)
    try {
      onFile(await loadSample(name))
    } catch {
      setSampleError(from)
    }
  }

  const clean = () => {
    setPicking(true)
    reveal(headingRef.current) // already open: the effect will not run again
  }

  const inBrowser = import.meta.env.VITE_ENGINE === 'browser'
  const serverNote = 'Files are deleted after 24 hours. Do not upload sensitive data.'
  const privacyNote = inBrowser ? 'Your file stays on your computer. Cleaning runs in your browser.' : serverNote

  return (
    <div className="etl-landing">
      <header className="etl-wrap etl-header">
        <a href="#top" className="etl-logo" onClick={jump}>
          <LogoMark />
          Mendsheet
        </a>
        <nav className="etl-nav">
          <a href="#fixes" onClick={jump}>The ten fixes</a>
          <a href="#how" onClick={jump}>How it works</a>
          <a href="#privacy" onClick={jump}>Privacy</a>
        </nav>
      </header>

      <main>
        <section id="top" tabIndex={-1} className="etl-wrap etl-hero" aria-labelledby="hero-title">
          <div className="etl-hero-copy">
            <h1 id="hero-title">Fix messy spreadsheets.</h1>
            <p className="etl-lede">
              Choose a CSV or Excel file. Mendsheet fixes the safe problems, asks you about the rest, and gives back a
              clean file with a record of every change.{inBrowser && ' Your file stays on your computer.'}
            </p>
            <div className="etl-actions">
              <button type="button" className="etl-btn etl-primary" onClick={clean}>Clean your file</button>
              <button type="button" className="etl-btn" onClick={() => void sample(SAMPLES[0].file, 'hero')}>Try a sample file</button>
            </div>
            {sampleError === 'hero' && <p role="alert" className="etl-error">Could not load the sample file.</p>}
            {!inBrowser && <p className="etl-note">{serverNote}</p>}
          </div>

          {picking ? (
            <div className="etl-panel etl-pick">
              <h2 ref={headingRef} tabIndex={-1}>Choose your file</h2>
              <div
                className="etl-drop"
                data-testid="landing-dropzone"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  const f = e.dataTransfer.files?.[0]
                  if (f) onFile(f)
                }}
              >
                <p>Drag and drop a CSV or Excel file here</p>
                <input
                  ref={inputRef}
                  type="file"
                  accept=".csv,.xlsx"
                  hidden
                  aria-label="Choose a CSV or Excel file"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) onFile(f)
                    e.target.value = ''
                  }}
                />
                <button type="button" className="etl-btn" onClick={() => inputRef.current?.click()}>Browse files</button>
              </div>
              <div className="etl-samples" role="group" aria-label="Sample files">
                <span>Or try a sample file</span>
                {SAMPLES.map((s) => (
                  <button key={s.file} type="button" className="etl-btn" onClick={() => void sample(s.file, 'picker')}>{s.label}</button>
                ))}
              </div>
              {sampleError === 'picker' && <p role="alert" className="etl-error">Could not load the sample file.</p>}
              <p className="etl-note">{privacyNote}</p>
              <button type="button" className="etl-btn" onClick={() => setPicking(false)}>Back to the demo</button>
            </div>
          ) : (
            <div className="etl-panel etl-sheet">
              <div className="etl-sheet-bar">
                <span className="etl-mono">sales_orders_messy.csv</span>
                <span className="etl-count">{MENDED} cells mended</span>
              </div>
              <div className="etl-scroll" role="region" aria-label="Example of a mended sheet" tabIndex={0}>
                {/* explicit roles: the phone layout changes display, which can drop table semantics */}
                <table role="table">
                  <thead role="rowgroup">
                    <tr role="row">
                      {SHEET_COLUMNS.map((h) => <th key={h} role="columnheader" scope="col">{h}</th>)}
                    </tr>
                  </thead>
                  <tbody role="rowgroup">
                    {SHEET_ROWS.map((row, r) => (
                      <tr key={r} role="row">
                        {row.map((cell, k) => (
                          <td key={k} role="cell" data-label={SHEET_COLUMNS[k]} className={cell.old ? 'etl-mended' : undefined}>
                            {cell.old && (
                              <>
                                <span className="etl-sr">was </span>
                                <s>{cell.old}</s>
                                <span className="etl-sr">, now </span>
                              </>
                            )}
                            <span>{cell.value}</span>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        <section id="fixes" tabIndex={-1} className="etl-fixes" aria-labelledby="fixes-title">
          <div className="etl-wrap">
            <div className="etl-intro">
              <h2 id="fixes-title">The ten fixes, and who decides</h2>
              <p>Safe fixes are applied for you. You can reject any of them, and anything that needs judgement waits for your yes.</p>
            </div>
            <div className="etl-panel">
              <table role="table">
                <thead role="rowgroup">
                  <tr role="row">
                    {['Fix', 'Before', 'After', 'Who decides'].map((h) => <th key={h} role="columnheader" scope="col">{h}</th>)}
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {FIXES.map((f) => (
                    <tr key={f.id} role="row">
                      <th role="rowheader" scope="row">{f.name}</th>
                      <td role="cell" data-label="Before" className="etl-before">{f.before}</td>
                      <td role="cell" data-label="After" className="etl-after">{f.after}</td>
                      <td role="cell" data-label="Who decides" className="etl-who">{f.who}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section id="how" tabIndex={-1} className="etl-wrap etl-how" aria-labelledby="how-title">
          <h2 id="how-title">Three steps from messy to clean</h2>
          <ol>
            <li>
              <h3>1. Choose your file</h3>
              <p>A CSV or Excel file{inBrowser && ', 20 MB or smaller'}. Your original is never changed.</p>
            </li>
            <li>
              <h3>2. Review the fixes</h3>
              <p>Every problem is shown with its before and after values. Approve or reject the ones that need you.</p>
            </li>
            <li>
              <h3>3. Download the results</h3>
              <p>The clean file, a cleaning report, a log of every changed cell and a recipe to repeat the same fixes.</p>
            </li>
          </ol>
        </section>

        {inBrowser ? (
          <section id="privacy" tabIndex={-1} className="etl-band" aria-labelledby="privacy-title">
            <div className="etl-wrap">
              <div className="etl-band-copy">
                <h2 id="privacy-title">Your file is never uploaded</h2>
                <p>The cleaning engine runs inside your browser tab. There is no account, and closing the tab clears everything.</p>
                <p><a href="/privacy.html" className="underline underline-offset-4">Read the privacy page</a></p>
              </div>
              <button type="button" className="etl-btn" onClick={clean}>Clean your file</button>
            </div>
          </section>
        ) : (
          <section id="privacy" tabIndex={-1} className="etl-wrap etl-retention" aria-label="Privacy">
            <p>{serverNote}</p>
          </section>
        )}
      </main>

      <footer className="etl-wrap etl-footer">
        <span>Mendsheet</span>
        <a href="https://github.com/prince-092002/ETLmaster">Source on GitHub</a>
      </footer>
    </div>
  )
}
