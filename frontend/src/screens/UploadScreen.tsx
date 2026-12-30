import { useEffect, useRef, useState, type DragEvent } from 'react'
import { ApiError, getHealth, startProfile, uploadDataset } from '@/api/client'
import type { UploadResponse } from '@/api/types'
import { FocusedAlert } from '@/components/FocusedAlert'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useAppState } from '@/state/AppState'

export const SAMPLES = [
  { file: 'sales_orders_messy.csv', label: 'Sales orders (CSV)' },
  { file: 'customers_messy.xlsx', label: 'Customers (Excel)' },
  { file: 'hr_survey_messy.csv', label: 'HR survey (CSV)' },
]

/** Friendly client-side check only; the server stays the authority. No size check until the server has told us its limit. */
export function validateFile(file: File, maxMb: number | null): string | null {
  const name = file.name.toLowerCase()
  if (!name.endsWith('.csv') && !name.endsWith('.xlsx')) {
    return 'Only .csv and .xlsx files are supported.'
  }
  if (maxMb !== null && file.size > maxMb * 1024 * 1024) {
    return `This file is larger than ${maxMb} MB. Please choose a smaller file.`
  }
  return null
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function messageOf(e: unknown, maxMb: number | null): string {
  if (e instanceof ApiError && e.code === 'file_too_large') {
    return `${e.message} Please choose a smaller file.`
  }
  // The host answers a body over its own limit with a non-JSON 413, so the code is not file_too_large.
  if (e instanceof ApiError && e.status === 413 && maxMb !== null) {
    return `Files must be ${maxMb} MB or smaller. Please choose a smaller file.`
  }
  if (e instanceof ApiError) return e.message
  return 'Something went wrong. Please try again.'
}

export async function loadSample(name: string): Promise<File> {
  const res = await fetch(`/samples/${name}`)
  if (!res.ok) throw new Error('sample')
  return new File([await res.blob()], name)
}

export function UploadScreen({ initialFile, onInitialFileUsed }: { initialFile?: File; onInitialFileUsed?: () => void }) {
  const { state, dispatch } = useAppState()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const startedRef = useRef(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const [upload, setUpload] = useState<UploadResponse | null>(null)
  const [sheetIdx, setSheetIdx] = useState(0)
  const [headerRow, setHeaderRow] = useState(0)
  const [busy, setBusy] = useState<null | 'upload' | 'profile'>(null)
  const [error, setError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [engineLoading, setEngineLoading] = useState(false)
  const [maxMb, setMaxMb] = useState<number | null>(null)

  useEffect(() => {
    if (state.cancelled) headingRef.current?.focus()
  }, [state.cancelled])

  useEffect(() => {
    let live = true
    getHealth()
      .then((h) => {
        if (live && h && h.max_upload_mb > 0) setMaxMb(h.max_upload_mb)
      })
      .catch(() => {})                // keep the default; the server still enforces its limit
    return () => {
      live = false
    }
  }, [])

  const sheet = upload?.sheets[sheetIdx] ?? null

  async function doUpload(file: File) {
    setError(null)
    const problem = validateFile(file, maxMb)
    if (problem) {
      setError(problem)
      return
    }
    setBusy('upload')
    try {
      const res = await uploadDataset(file, setEngineLoading)
      setUpload(res)
      setSheetIdx(0)
      setHeaderRow(res.sheets[0]?.detected_header_row ?? 0)
    } catch (e) {
      setUpload(null)
      setError(messageOf(e, maxMb))
    } finally {
      setEngineLoading(false)
      setBusy(null)
    }
  }

  async function trySample(name: string) {
    setError(null)
    setBusy('upload')
    let file: File
    try {
      file = await loadSample(name)
    } catch {
      setBusy(null)
      setError('Could not load the sample file.')
      return
    }
    await doUpload(file)
  }

  useEffect(() => {
    if (!initialFile || startedRef.current) return
    startedRef.current = true
    onInitialFileUsed?.()
    void doUpload(initialFile)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function onDrop(e: DragEvent) {
    e.preventDefault()
    setDragging(false)
    if (busy) return
    const f = e.dataTransfer.files?.[0]
    if (f) void doUpload(f)
  }

  function changeSheet(name: string | null) {
    if (!upload || name === null) return
    const idx = upload.sheets.findIndex((s) => s.name === name)
    if (idx < 0) return
    setSheetIdx(idx)
    setHeaderRow(upload.sheets[idx].detected_header_row)
  }

  async function onContinue() {
    if (!upload || !sheet) return
    setError(null)
    setBusy('profile')
    try {
      const job = await startProfile(upload.dataset_id, { sheet: sheet.name, header_row: headerRow })
      dispatch({ type: 'uploaded', upload })
      dispatch({ type: 'job_started', jobId: job.job_id, sheet: sheet.name, headerRow })
    } catch (e) {
      setError(messageOf(e, maxMb))
      setBusy(null)
    }
  }

  const disabled = busy !== null
  const alertClass = 'rounded-md border border-danger bg-danger-soft p-3 text-danger'

  return (
    <div className="max-w-3xl space-y-8">
      <div className="space-y-3">
        <h1 ref={headingRef} tabIndex={-1} className="text-3xl font-semibold">
          Choose your file
        </h1>
        <p className="max-w-2xl">
          Choose a CSV or Excel file. We profile it, suggest safe fixes, and hand back a clean file with a full
          change log and a reusable recipe.
        </p>
        <p className="text-sm text-muted-foreground">
          {import.meta.env.VITE_ENGINE === 'browser'
            ? 'Your file stays on your computer. Cleaning runs in your browser.'
            : 'Files are deleted after 24 hours. Do not upload sensitive data.'}
        </p>
      </div>

      <div className="space-y-3">
        <div
          data-testid="dropzone"
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`flex flex-col items-center gap-3 rounded-md border-2 border-dashed p-6 text-center sm:p-10 ${
            dragging ? 'border-primary bg-accent' : 'border-border-strong bg-card'
          }`}
        >
          <p>Drag and drop a file here, or choose one from your computer.</p>
          <input
            ref={inputRef}
            type="file"
            accept=".csv,.xlsx"
            className="sr-only"
            tabIndex={-1}
            aria-label="Choose a CSV or Excel file"
            disabled={disabled}
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void doUpload(f)
              e.target.value = ''
            }}
          />
          {/* One solid button per screen: once a file is read, "Check this file" takes over. */}
          <Button
            type="button"
            variant={upload ? 'outline' : 'default'}
            className="min-h-11 w-full sm:w-auto"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
          >
            Choose a file
          </Button>
          <p className="text-sm text-muted-foreground">
            CSV or Excel (.xlsx){maxMb !== null && `, ${maxMb} MB or smaller`}.
          </p>
        </div>

        <div aria-live="polite" className="text-sm">
          {busy === 'upload' && (
            <p className="text-muted-foreground">
              {engineLoading ? 'Loading the cleaning engine. The first time takes a few seconds…' : 'Reading your file…'}
            </p>
          )}
          {busy === 'profile' && <p className="text-muted-foreground">Starting analysis…</p>}
          {error && !(upload && sheet) && <FocusedAlert className={alertClass}>{error}</FocusedAlert>}
        </div>
      </div>

      {upload && sheet && (
        <section className="min-w-0 space-y-5" aria-label="Chosen file details">
          <div className="space-y-1">
            <h2 className="text-[1.1875rem] font-semibold">
              <span className="font-mono break-all" title={upload.filename}>
                {upload.filename}
              </span>
            </h2>
            <p className="text-sm text-muted-foreground">{formatSize(upload.size_bytes)}</p>
            <p className="text-sm text-success">File read successfully</p>
          </div>

          {upload.sheets.length > 1 && (
            <div className="flex max-w-sm flex-col gap-2">
              <Label htmlFor="sheet-select">Sheet</Label>
              <Select value={sheet.name ?? ''} onValueChange={(v) => changeSheet(v as string | null)} disabled={disabled}>
                <SelectTrigger id="sheet-select" className="min-h-11 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {upload.sheets.map((s) => (
                    <SelectItem key={s.name} value={s.name ?? ''}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <fieldset className="min-w-0">
            <legend className="font-medium">Which row holds the column names?</legend>
            <p className="mb-2 text-sm text-muted-foreground">
              We detected Row {sheet.detected_header_row + 1}. Pick a different row if that is wrong.
            </p>
            {/* Wide previews scroll sideways, so the wrapper is focusable and named. */}
            <div
              className="overflow-x-auto rounded-md border border-border bg-card"
              tabIndex={0}
              role="region"
              aria-label="File preview"
            >
              <table className="w-full text-left font-mono text-xs">
                <caption className="sr-only">
                  Preview of the first {sheet.preview.length} rows. The row marked Header holds the column names.
                </caption>
                <tbody className="divide-y divide-border">
                  {sheet.preview.map((row, i) => {
                    const selected = i === headerRow
                    return (
                      <tr
                        key={i}
                        data-selected={selected}
                        className={selected ? 'relative bg-accent font-medium' : 'relative hover:bg-muted'}
                      >
                        <th scope="row" className="h-11 border-r border-border px-3 font-sans text-sm font-normal whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <label className="flex cursor-pointer items-center gap-2 after:absolute after:inset-0">
                              <input
                                type="radio"
                                name="header-row"
                                className="size-4 accent-primary"
                                checked={selected}
                                disabled={disabled}
                                onChange={() => setHeaderRow(i)}
                              />
                              <span>Row {i + 1}</span>
                            </label>
                            {selected && <span className="font-semibold text-primary-text">Header</span>}
                          </div>
                        </th>
                        {row.map((c, j) => (
                          <td key={j} className="max-w-48 truncate border-r border-border px-3 whitespace-nowrap last:border-r-0" title={c}>
                            {c}
                          </td>
                        ))}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </fieldset>

          <div className="flex flex-col items-start gap-3">
            <Button type="button" className="min-h-11 w-full sm:w-auto" disabled={disabled} onClick={() => void onContinue()}>
              {busy === 'profile' ? 'Checking…' : 'Check this file'}
            </Button>
            {error && <FocusedAlert className={alertClass}>{error}</FocusedAlert>}
          </div>
        </section>
      )}

      <section className="space-y-3" aria-labelledby="samples-h">
        <h2 id="samples-h" className="text-[1.1875rem] font-semibold">
          Or try a sample file
        </h2>
        <ul className="divide-y divide-border rounded-md border border-border bg-card" aria-label="Sample files">
          {SAMPLES.map((s) => (
            <li key={s.file} className="flex flex-col gap-2 px-3.5 py-2.5 sm:flex-row sm:items-center sm:gap-4">
              <span className="min-w-0 font-mono text-xs break-all sm:flex-1">{s.file}</span>
              <span className="text-[0.9375rem] text-muted-foreground sm:flex-1">{s.label}</span>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                aria-label={`Try this sample: ${s.label}`}
                disabled={disabled}
                onClick={() => void trySample(s.file)}
              >
                Try this sample
              </Button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
