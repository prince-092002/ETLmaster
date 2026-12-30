import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getJob, getProfile, getResults, startProfile, uploadDataset } from '@/api/client'
import type { JobStatus, ProfileResponse, UploadResponse } from '@/api/types'
import App from './App'

vi.mock('@/api/client', () => ({
  getJob: vi.fn(),
  getProfile: vi.fn(),
  getResults: vi.fn(),
  startProfile: vi.fn(),
  uploadDataset: vi.fn(),
  getHealth: vi.fn().mockResolvedValue({ status: 'ok', max_upload_mb: 4 }),
}))

const job = (over: Partial<JobStatus> = {}): JobStatus =>
  ({ job_id: 'j1', status: 'running', progress_pct: 30, current_step: 'Cleaning columns', error: null, ...over }) as JobStatus
const notFound = () => Object.assign(new Error('Not found'), { status: 404 })

beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(getJob).mockReset()
  vi.mocked(getProfile).mockReset()
  vi.mocked(getResults).mockReset()
})
afterEach(() => vi.useRealTimers())

const wait = (ms = 2000) => act(() => vi.advanceTimersByTimeAsync(ms))

describe('resume from the URL', () => {
  it('keeps polling a running clean job after the link is reopened', async () => {
    window.history.replaceState(null, '', '/?d=d1&j=j1&s=processing')
    vi.mocked(getJob).mockResolvedValue(job())
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Cleaning your file' })).toBeTruthy()
    await wait()
    expect(getJob).toHaveBeenCalledWith('j1')
    expect(screen.getAllByText('Cleaning columns')).toBeTruthy()
    expect(screen.getByText('30%')).toBeTruthy()
  })

  it('does not lose a running job on reload', async () => {
    window.history.replaceState(null, '', '/?d=d1&j=j1&s=processing')
    vi.mocked(getJob).mockResolvedValue(job())
    const first = render(<App />)
    await wait()
    expect(window.location.search).toBe('?d=d1&j=j1&s=processing')
    first.unmount() // the reload
    render(<App />)
    await wait()
    expect(getJob).toHaveBeenCalledTimes(2)
    expect(screen.getAllByText('Cleaning columns')).toBeTruthy()
    expect(screen.getByText('30%')).toBeTruthy()
    expect(window.location.search).toBe('?d=d1&j=j1&s=processing')
  })

  it('resumes a running profile job', async () => {
    window.history.replaceState(null, '', '/?d=d1&j=j1&s=profile')
    vi.mocked(getJob).mockResolvedValue(job({ current_step: 'Scanning' }))
    render(<App />)
    await wait()
    expect(screen.getByRole('heading', { name: 'Profiling your file' })).toBeTruthy()
    expect(screen.getAllByText('Scanning')).toBeTruthy()
  })

  it('loads the finished profile for the Suggested fixes screen', async () => {
    window.history.replaceState(null, '', '/?d=d1&s=fixes')
    vi.mocked(getProfile).mockResolvedValue({ proposals: [], columns: [] } as unknown as ProfileResponse)
    render(<App />)
    expect(screen.getByText(/Loading your file/)).toBeTruthy()
    await wait(0)
    expect(getProfile).toHaveBeenCalledWith('d1')
    expect(screen.queryByText(/Loading your file/)).toBeNull()
    expect(getJob).not.toHaveBeenCalled()
  })

  it('loads finished results for the Your clean file screen', async () => {
    window.history.replaceState(null, '', '/?d=d1&j=j1&s=results')
    vi.mocked(getResults).mockRejectedValue(notFound())
    render(<App />)
    await wait(0)
    expect(getResults).toHaveBeenCalledWith('d1', { limit: 50 })
    expect(getJob).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toBe('This result has expired. Please choose the file again.')
  })

  it('opens an old Downloads link on the results step and corrects the URL', async () => {
    window.history.replaceState(null, '', '/?d=d1&j=j1&s=downloads')
    vi.mocked(getResults).mockReturnValue(new Promise(() => {}))
    render(<App />)
    await wait(0)
    expect(getResults).toHaveBeenCalledWith('d1', { limit: 50 })
    expect(screen.getByText('Step 5 of 5: Your clean file')).toBeTruthy()
    expect(window.location.search).toBe('?d=d1&j=j1&s=results')
  })

  it('shows the expired message for an unknown profile and clears the URL on Choose another file', async () => {
    window.history.replaceState(null, '', '/?d=gone&s=fixes')
    vi.mocked(getProfile).mockRejectedValue(notFound())
    render(<App />)
    await wait(0)
    expect(screen.getByRole('alert').textContent).toMatch(/has expired/)
    act(() => screen.getByRole('button', { name: 'Choose another file' }).click())
    expect(screen.getByRole('heading', { name: 'Choose your file' })).toBeTruthy()
    expect(window.location.search).toBe('')
  })

  it('starts on Upload when the URL has no ids or has junk', () => {
    window.history.replaceState(null, '', '/?d=../x&s=results#start')
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Choose your file' })).toBeTruthy()
  })

  it('focuses the expired message after a failed restore', async () => {
    window.history.replaceState(null, '', '/?d=gone&s=fixes')
    vi.mocked(getProfile).mockRejectedValue(notFound())
    render(<App />)
    await wait(0)
    expect(document.activeElement).toBe(screen.getByRole('alert'))
  })

  it('shows the landing first and enters the app with a sample from its panel', async () => {
    window.history.replaceState(null, '', '/')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(['a,b']) }))
    vi.mocked(uploadDataset).mockResolvedValue({
      dataset_id: 'd1', filename: 'sales_orders_messy.csv', size_bytes: 3,
      sheets: [{ name: null, detected_header_row: 0, preview: [['a', 'b']] }],
    } as unknown as UploadResponse)
    render(<App />)
    expect(screen.getByRole('heading', { level: 1, name: 'Fix messy spreadsheets.' })).toBeTruthy()
    act(() => screen.getAllByRole('button', { name: 'Clean your file' })[0].click())
    expect(screen.getByRole('heading', { name: 'Choose your file' })).toBeTruthy()
    act(() => screen.getByRole('button', { name: 'Sales orders (CSV)' }).click())
    await wait(0)
    expect(uploadDataset).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('heading', { name: 'Choose your file' })).toBeTruthy()
    expect(screen.getByText('File read successfully')).toBeTruthy()
    vi.unstubAllGlobals()
  })

  it('uploads the landing file only once, even after returning to Upload', async () => {
    window.history.replaceState(null, '', '/')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(['a,b']) }))
    vi.mocked(uploadDataset).mockReset().mockResolvedValue({
      dataset_id: 'd1', filename: 'sales_orders_messy.csv', size_bytes: 3,
      sheets: [{ name: null, detected_header_row: 0, preview: [['a', 'b']] }],
    } as unknown as UploadResponse)
    vi.mocked(startProfile).mockResolvedValue({ job_id: 'j1' } as never)
    vi.mocked(getJob).mockResolvedValue(job({ status: 'done' }))
    vi.mocked(getProfile).mockResolvedValue({
      dataset_id: 'd1', source: { filename: 'x.csv' }, row_count: 1, column_count: 0, columns: [], proposals: [],
      quality: { score_before: 50, score_after: 80 },
    } as unknown as ProfileResponse)
    render(<App />)
    act(() => screen.getAllByRole('button', { name: 'Clean your file' })[0].click())
    act(() => screen.getByRole('button', { name: 'Sales orders (CSV)' }).click())
    await wait(0)
    act(() => screen.getByRole('button', { name: 'Check this file' }).click())
    await wait(2000)
    await wait(2000)
    act(() => screen.getByRole('button', { name: 'Back' }).click())
    await wait(0)
    expect(screen.getByRole('heading', { name: 'Choose your file' })).toBeTruthy()
    expect(uploadDataset).toHaveBeenCalledTimes(1)
    vi.unstubAllGlobals()
  })
})

describe('browser Back and Forward', () => {
  const click = (name: string) => act(() => screen.getByRole('button', { name }).click())
  const go = async (delta: number) => {
    act(() => window.history.go(delta))
    await wait(50)
  }
  const heading = (name: string | RegExp) => screen.queryByRole('heading', { name })

  it('moves between screens, and Forward re-enters the app from the landing page', async () => {
    window.history.replaceState(null, '', '/')
    window.history.pushState(null, '', '/#start')
    vi.mocked(getProfile).mockResolvedValue({
      source: { filename: 'x.csv' }, row_count: 1, column_count: 0, columns: [], proposals: [],
      quality: { overall: 50, completeness: 50, validity: 50, consistency: 50, uniqueness: 50, conformity: 50 },
    } as unknown as ProfileResponse)
    window.history.pushState(null, '', '/?d=d1&s=profile#start')
    render(<App />)
    await wait(0)
    const push = vi.spyOn(window.history, 'pushState')
    click('Review suggested fixes')
    expect(push).toHaveBeenCalledTimes(1)

    await go(-1)
    expect(heading(/quality score/)).toBeTruthy()
    await go(1)
    expect(window.location.search).toBe('?d=d1&s=fixes')
    expect(heading(/quality score/)).toBeNull()
    expect(push).toHaveBeenCalledTimes(1)
    expect(getProfile).toHaveBeenCalledTimes(1) // in-memory state kept

    await go(-3)
    expect(screen.getByRole('heading', { level: 1, name: 'Fix messy spreadsheets.' })).toBeTruthy()
    await go(1)
    expect(heading('Choose your file')).toBeTruthy()
    push.mockRestore()
  })

  it('stays on the job screen when Back is pressed while a job runs', async () => {
    window.history.replaceState(null, '', '/?d=d1&s=fixes')
    window.history.pushState(null, '', '/?d=d1&j=j1&s=processing')
    vi.mocked(getJob).mockResolvedValue(job())
    render(<App />)
    await go(-1)
    expect(heading('Cleaning your file')).toBeTruthy()
    expect(window.location.search).toBe('?d=d1&j=j1&s=processing')
  })
})
