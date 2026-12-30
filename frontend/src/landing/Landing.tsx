import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { COLUMNS, COUNTS, ISSUES, ROWS, SCORE_AFTER, SCORE_BEFORE, TOTAL_ISSUES } from './demoData'
import { SAMPLES, loadSample } from '@/screens/UploadScreen'
import './landing.css'

const STEP_MS = 280
const LAST = ISSUES.length

const prefersReduced = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function Landing({ onFile }: { onFile: (file: File) => void }) {
  const [reduced] = useState(prefersReduced)
  const [step, setStep] = useState(reduced ? LAST : 0)
  const [started, setStarted] = useState(typeof IntersectionObserver === 'undefined')
  const scene2 = useRef<HTMLElement>(null)
  const [picking, setPicking] = useState(false)
  const [sampleError, setSampleError] = useState<'hero' | 'picker' | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    // preventScroll: an instant focus scroll would cancel the hero button's smooth scroll
    if (picking) headingRef.current?.focus({ preventScroll: true })
  }, [picking])

  const sample = async (name: string, from: 'hero' | 'picker') => {
    setSampleError(null)
    try {
      onFile(await loadSample(name))
    } catch {
      setSampleError(from)
    }
  }

  useEffect(() => {
    const el = scene2.current
    if (reduced || !el) return
    if (typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setStarted(true)
          io.disconnect()
        }
      },
      { threshold: 0.6 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [reduced])

  useEffect(() => {
    if (!started || step >= LAST) return
    const t = setTimeout(() => setStep((s) => s + 1), STEP_MS)
    return () => clearTimeout(t)
  }, [started, step])

  const fixed = new Set(ISSUES.slice(0, step).map((i) => i.id))
  const remaining = ISSUES.reduce((n, i) => n + (fixed.has(i.id) ? 0 : COUNTS[i.id]), 0)
  const score = Math.round(SCORE_BEFORE + ((SCORE_AFTER - SCORE_BEFORE) * (TOTAL_ISSUES - remaining)) / TOTAL_ISSUES)

  const replay = () => {
    if (reduced) return setStep(LAST)
    setStep(0)
    setStarted(true)
  }
  const seeIt = () => scene2.current?.scrollIntoView?.({ behavior: reduced ? 'auto' : 'smooth' })
  const cleanFromHero = () => {
    setPicking(true)
    headingRef.current?.focus({ preventScroll: true }) // already open: the effect will not run again
    seeIt()
  }
  const inBrowser = import.meta.env.VITE_ENGINE === 'browser'
  const privacyNote =
    inBrowser
      ? 'Your file stays on your computer. Cleaning runs in your browser.'
      : 'Files are deleted after 24 hours. Do not upload sensitive data.'

  return (
    <div className="etl-landing dark">
      <section className="etl-scene etl-hero" aria-labelledby="hero-title">
        <div className="etl-hero-glow" aria-hidden="true" />
        <div className="etl-hero-grid" aria-hidden="true" />
        <div className="etl-hero-copy">
          <h1 id="hero-title">Mendsheet</h1>
          <p className="etl-tagline">Fix messy spreadsheets.{inBrowser && ' Your file stays with you.'}</p>
          <div className="etl-hero-actions">
            <button type="button" className="etl-primary" onClick={cleanFromHero}>Clean your file</button>
            <button type="button" className="etl-quiet" onClick={() => void sample(SAMPLES[0].file, 'hero')}>Try a sample file</button>
          </div>
          {sampleError === 'hero' && <p role="alert" className="etl-error">Could not load the sample file.</p>}
          <p className="etl-note">{privacyNote}</p>
        </div>
        <button type="button" className="etl-cue" onClick={seeIt}>
          See it clean
          <svg width="20" height="12" viewBox="0 0 20 12" fill="none" aria-hidden="true">
            <path d="M1 1.5l9 9 9-9" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </section>

      <section ref={scene2} className="etl-scene etl-engine" aria-labelledby="engine-title">
        <div className="etl-engine-head">
          <h2 id="engine-title">Watch it clean.</h2>
          <p>Seven kinds of mess found and fixed, with your original file left untouched.</p>
        </div>
        {picking ? (
          <div className="etl-window etl-pick">
            <h3 ref={headingRef} tabIndex={-1}>Choose your file</h3>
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
              <button type="button" className="etl-primary" onClick={() => inputRef.current?.click()}>Browse files</button>
            </div>
            <div className="etl-samples" role="group" aria-label="Sample files">
              <span>Or try a sample file</span>
              {SAMPLES.map((s) => (
                <button key={s.file} type="button" className="etl-chip" onClick={() => void sample(s.file, 'picker')}>{s.label}</button>
              ))}
            </div>
            {sampleError === 'picker' && <p role="alert" className="etl-error">Could not load the sample file.</p>}
            <p className="etl-note">{privacyNote}</p>
            <button type="button" className="etl-quiet" onClick={() => setPicking(false)}>Back to the demo</button>
          </div>
        ) : (
        <div className="etl-window">
          <div className="etl-titlebar">
            <span className="etl-dots" aria-hidden="true"><i /><i /><i /></span>
            <span className="etl-fname">q3_sales_export.csv</span>
          </div>
          <div className="etl-window-body">
            <div className="etl-table-wrap" role="region" aria-label="Sample data" tabIndex={0}>
              <table>
                <thead>
                  <tr>{COLUMNS.map((h) => <th key={h} scope="col">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {ROWS.map((row, r) => {
                    const gone = row.duplicate && fixed.has('dup')
                    return (
                      <tr key={r} className={row.duplicate ? (gone ? 'etl-dup etl-gone' : 'etl-dup') : undefined} aria-hidden={gone || undefined}>
                        {row.cells.map((cell, k) => {
                          const clean = !cell.issue || fixed.has(cell.issue)
                          return (
                            <td key={k} className={!clean ? 'etl-bad' : cell.issue ? 'etl-fixed' : undefined}>
                              <div>{clean ? cell.clean : cell.messy}</div>
                            </td>
                          )
                        })}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <aside className="etl-issues" aria-label="Detected issues">
              <div className="etl-score">
                <div className="etl-ring" style={{ '--pct': score } as CSSProperties} role="img" aria-label={`Quality score ${score}`} />
                <div>
                  <div className="etl-score-label">Quality score</div>
                  <div className="etl-score-num">{score}</div>
                </div>
              </div>
              <ul>
                {ISSUES.map((i) => (
                  <li key={i.id} className={fixed.has(i.id) ? 'etl-ok' : undefined}>
                    <span>{i.label}</span>
                    <b>{fixed.has(i.id) ? 0 : COUNTS[i.id]}</b>
                  </li>
                ))}
              </ul>
              <p className="etl-status" aria-live="polite">{remaining === 1 ? '1 issue' : `${remaining} issues`}</p>
              <div className="etl-actions">
                <button type="button" className="etl-primary" onClick={() => setPicking(true)}>Clean your file</button>
                <button type="button" className="etl-quiet" onClick={replay}>Replay</button>
              </div>
            </aside>
          </div>
        </div>
        )}
      </section>
    </div>
  )
}
