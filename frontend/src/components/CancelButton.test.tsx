import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '@/App'
import { cancel, getJob } from '@/api/client'
import type { JobStatus } from '@/api/types'

vi.mock('@/api/client', () => ({
  cancel: vi.fn(),
  getJob: vi.fn(),
  getProfile: vi.fn(),
  getResults: vi.fn(),
  getHealth: vi.fn(() => Promise.resolve({ status: 'ok', max_upload_mb: 20 })),
}))

beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(cancel).mockClear()
  vi.mocked(getJob).mockReset()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  window.history.replaceState(null, '', '/')
})

describe.each(['profile', 'processing'])('Cancel while %s', (screenName) => {
  const open = () => {
    window.history.replaceState(null, '', `/?d=d1&j=j1&s=${screenName}`)
    render(<App />)
  }

  it('is not offered in server mode', () => {
    open()
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull()
  })

  it('cancels, focuses Choose file and ignores a late reply', async () => {
    vi.stubEnv('VITE_ENGINE', 'browser')
    let reply!: (job: JobStatus) => void
    vi.mocked(getJob).mockReturnValue(new Promise((r) => (reply = r)))
    open()
    await act(() => vi.advanceTimersByTimeAsync(2000))

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    })
    expect(cancel).toHaveBeenCalledOnce()
    const heading = screen.getByRole('heading', { level: 1, name: 'Choose your file' })
    expect(document.activeElement).toBe(heading)

    await act(async () => reply({ status: 'done', progress_pct: 100 } as JobStatus))
    expect(screen.getByRole('heading', { level: 1 })).toBe(heading)
    expect(window.location.search).toBe('')
  })
})
