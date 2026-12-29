import { useEffect, useRef, useState, type DragEvent } from 'react'
import { CheckCircle2, FileSpreadsheet, Loader2, ShieldCheck, UploadCloud } from 'lucide-react'
import { ApiError, getHealth, startProfile, uploadDataset } from '@/api/client'
import type { UploadResponse } from '@/api/types'
import { FocusedAlert } from '@/components/FocusedAlert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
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
  const { dispatch } = useAppState()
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

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold sm:text-3xl">Clean up a messy spreadsheet</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">
          Upload a CSV or Excel file. We profile it, suggest safe fixes, and hand back a clean file
          with a full change log and a reusable recipe.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2 className="text-xl font-semibold">Upload your file</h2>
          </CardTitle>
          <CardDescription>
            Choose a CSV or Excel (.xlsx) file{maxMb !== null && `, ${maxMb} MB or smaller`}.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <p className="flex items-start gap-2 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground ring-1 ring-border ring-inset">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
            <span>
              {import.meta.env.VITE_ENGINE === 'browser'
                ? 'Your file stays on your computer. Cleaning runs in your browser.'
                : 'Files are deleted after 24 hours. Do not upload sensitive data.'}
            </span>
          </p>

          <div
            data-testid="dropzone"
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={`flex flex-col items-center gap-3 rounded-xl border-2 border-dashed p-6 text-center transition-colors sm:p-10 ${
              dragging
                ? 'border-primary bg-accent'
                : 'border-input bg-muted/50 hover:border-primary/50 hover:bg-accent/60'
            }`}
          >
            <span
              className={`flex size-12 items-center justify-center rounded-full transition-colors ${
                dragging ? 'bg-primary text-primary-foreground' : 'bg-card text-primary-text ring-1 ring-border'
              }`}
            >
              <UploadCloud className="size-6" aria-hidden="true" />
            </span>
            <p className="text-sm text-foreground">
              Drag and drop a file here, or choose one from your computer.
            </p>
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
            <Button type="button" disabled={disabled} onClick={() => inputRef.current?.click()}>
              Browse files
            </Button>
            <div className="mt-2 w-full border-t border-border pt-4">
              <div
                className="flex flex-wrap items-center justify-center gap-2"
                role="group"
                aria-label="Sample files"
              >
                <span className="w-full text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Or try a sample file
                </span>
                {SAMPLES.map((s) => (
                  <Button
                    key={s.file}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11"
                    disabled={disabled}
                    onClick={() => void trySample(s.file)}
                  >
                    {s.label}
                  </Button>
                ))}
              </div>
            </div>
          </div>

          <div aria-live="polite" className="text-sm">
            {busy === 'upload' && (
              <p className="text-muted-foreground">
                {engineLoading
                  ? 'Loading the cleaning engine. The first time takes a few seconds…'
                  : 'Uploading and reading your file…'}
              </p>
            )}
            {busy === 'profile' && <p className="text-muted-foreground">Starting analysis…</p>}
            {error && !(upload && sheet) && (
              <FocusedAlert className="rounded-lg border border-danger/30 bg-danger-soft p-3 text-danger">
                {error}
              </FocusedAlert>
            )}
          </div>

          {upload && sheet && (
            <section
              className="flex min-w-0 flex-col gap-5 rounded-xl border border-border bg-card p-4 sm:p-5"
              aria-label="Uploaded file details"
            >
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-success-soft text-success ring-1 ring-success/20">
                  <FileSpreadsheet className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm">
                    <span className="break-all font-medium" title={upload.filename}>
                      {upload.filename}
                    </span>{' '}
                    <span className="text-muted-foreground">({formatSize(upload.size_bytes)})</span>
                  </p>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-success">
                    <CheckCircle2 className="size-3.5" aria-hidden="true" />
                    File read successfully
                  </p>
                </div>
              </div>

              {upload.sheets.length > 1 && (
                <div className="flex max-w-sm flex-col gap-2">
                  <Label htmlFor="sheet-select">Sheet</Label>
                  <Select
                    value={sheet.name ?? ''}
                    onValueChange={(v) => changeSheet(v as string | null)}
                    disabled={disabled}
                  >
                    <SelectTrigger id="sheet-select" className="w-full">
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
                <legend className="text-sm font-medium">Which row holds the column names?</legend>
                <p className="mb-2 text-sm text-muted-foreground">
                  We detected Row {sheet.detected_header_row + 1}. Pick a different row if that is wrong.
                </p>
                <div className="overflow-x-auto rounded-lg border border-border">
                  <table className="w-full text-left text-sm">
                    <caption className="sr-only">Preview of the first {sheet.preview.length} rows. The row marked Header holds the column names.</caption>
                    <tbody className="divide-y divide-border">
                      {sheet.preview.map((row, i) => {
                        const selected = i === headerRow
                        return (
                          <tr
                            key={i}
                            data-selected={selected}
                            className={
                              selected
                                ? 'relative bg-accent font-medium'
                                : 'relative bg-card transition-colors hover:bg-muted'
                            }
                          >
                            <th scope="row" className="whitespace-nowrap p-2 font-normal pointer-coarse:h-11">
                              <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                              <label className="flex cursor-pointer items-center gap-2 after:absolute after:inset-0">
                                <input
                                  type="radio"
                                  name="header-row"
                                  className="size-4 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                                  checked={selected}
                                  disabled={disabled}
                                  onChange={() => setHeaderRow(i)}
                                />
                                <span className={selected ? 'text-accent-foreground' : 'text-muted-foreground'}>
                                  Row {i + 1}
                                </span>
                              </label>
                              {selected && <Badge variant="secondary">Header</Badge>}
                              </div>
                            </th>
                            {row.map((c, j) => (
                              <td key={j} className="max-w-48 truncate whitespace-nowrap p-2" title={c}>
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
                <Button type="button" disabled={disabled} onClick={() => void onContinue()}>
                  {busy === 'profile' && <Loader2 className="animate-spin" aria-hidden="true" />}
                  {busy === 'profile' ? 'Checking…' : 'Continue'}
                </Button>
                {error && (
                  <FocusedAlert className="rounded-lg border border-danger/30 bg-danger-soft p-3 text-danger">
                {error}
              </FocusedAlert>
                )}
              </div>
            </section>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
