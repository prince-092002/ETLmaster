import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useEffect, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as client from '@/api/client'

const getResults = (client as unknown as { __spy: ReturnType<typeof vi.fn> }).__spy
import type { ChangesPage, QualityScore, ResultsResponse, UploadResponse } from '@/api/types'
import { AppStateProvider, useAppState } from '@/state/AppState'
import { ResultsScreen } from './ResultsScreen'

// vitest flags rejections that pass through a vi.fn as unhandled, so the failing case bypasses the spy.
const hoisted = vi.hoisted(() => ({ fail: false, startDownload: vi.fn(), prepareExcel: vi.fn() }))
vi.mock('@/api/client', async (original) => {
  const { ApiError } = await original<typeof import('@/api/client')>()
  const spy = vi.fn()
  return {
    getResults: (...args: unknown[]) =>
      hoisted.fail ? Promise.reject(new Error('boom')) : (spy as (...a: unknown[]) => unknown)(...args),
    downloadUrl: (d: string, n: string) => `/api/datasets/${d}/downloads/${n}`,
    startDownload: hoisted.startDownload,
    prepareExcel: hoisted.prepareExcel,
    ApiError,
    __spy: spy,
  }
})

const q = (n: number): QualityScore => ({ overall: n, completeness: n, validity: n, consistency: n, uniqueness: n, conformity: n })
const page = (total: number, offset = 0): ChangesPage => ({
  total,
  limit: 50,
  offset,
  items: [
    { run_id: 'r', rule_id: 'coerce_numeric', rule_version: '1', row_id: 3, column: 'price', change_type: 'cell', old_value: '1,5', new_value: '1.5', action: 'auto', timestamp: 't' },
  ],
})
const results = (over: Partial<ResultsResponse> = {}): ResultsResponse => ({
  dataset_id: 'd1',
  run_id: 'r',
  before: q(60),
  after: q(90.5),
  columns: [
    { name: 'price', before: { score: 50 } as never, after: { score: 95 } as never },
    { name: 'new_col', before: null, after: { score: 100 } as never },
    { name: 'old_col', before: { score: 10 } as never, after: null },
  ],
  summary: {
    total_changes: 120, cells_changed: 100, rows_removed: 5, columns_removed: 1, columns_added: 2,
    rows_before: 200, rows_after: 195, columns_before: 5, columns_after: 6,
    by_rule: [{ rule_id: 'coerce_numeric', action: 'auto', changes: 100, columns: ['price'] }],
  },
  changes: page(120),
  downloads: [],
  warnings: [],
  ...over,
})

function Seed({ res }: { res: ResultsResponse | null }) {
  const { dispatch } = useAppState()
  const [ready, setReady] = useState(false)
  useEffect(() => {
    dispatch({ type: 'uploaded', upload: { dataset_id: 'd1', filename: 'sales_orders_messy.csv', expires_at: '2030-01-02T03:04:05Z' } as UploadResponse })
    if (res) dispatch({ type: 'results_loaded', results: res })
    dispatch({ type: 'goto', step: 4 })
    setReady(true)
  }, [dispatch, res])
  return ready ? <ResultsScreen /> : null
}
const setup = (res: ResultsResponse | null = results()) =>
  render(
    <AppStateProvider>
      <Seed res={res} />
    </AppStateProvider>,
  )

beforeEach(() => {
  hoisted.fail = false
  getResults.mockReset()
  hoisted.startDownload.mockReset()
  hoisted.prepareExcel.mockReset()
})
afterEach(() => vi.unstubAllEnvs())

describe('ResultsScreen', () => {
  it('renders scores, totals, warnings and column new/removed', () => {
    setup(results({ warnings: ['Careful'] }))
    expect(screen.getByTestId('outcome').textContent).toMatch(/from 60\.0 to 90\.5, up 30\.5 points\./)
    expect(screen.getByTestId('totals').textContent).toBe('200 rows before, 195 after. 1 column removed, 2 added.')
    expect(screen.getByRole('status').textContent).toMatch(/Careful/)
    const rows = screen.getAllByTestId('column-row')
    expect(rows[1].textContent).toMatch(/new/)
    expect(rows[2].textContent).toMatch(/removed/)
    expect(screen.getByText(/^Showing 1-1 of 120 logged changes/)).toBeTruthy()
  })

  it('shows before, after and change for overall and five dimensions', () => {
    setup(results({ before: { ...q(60), validity: 70 }, after: { ...q(90.5), validity: 68.96, uniqueness: 60 } }))
    const rows = screen.getAllByTestId('dimension-row')
    expect(rows).toHaveLength(6)
    expect(rows[0].textContent).toMatch(/Overall/)
    expect(rows[0].textContent).toMatch(/60\.090\.5up 30\.5/)
    expect(rows[2].textContent).toMatch(/Validity.*70\.069\.0down 1\.0/)
    expect(rows[4].textContent).toMatch(/unchanged/)
    expect(rows[5].textContent).toMatch(/up 30\.5/)
  })

  it('shows a message when there are no results', () => {
    setup(null)
    expect(screen.getByText(/No results are available/)).toBeTruthy()
  })

  it('filter change calls getResults with offset 0', async () => {
    getResults.mockResolvedValue(results({ changes: page(120) }))
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(getResults).toHaveBeenLastCalledWith('d1', { limit: 50, offset: 50 }))
    fireEvent.change(screen.getByLabelText('How'), { target: { value: 'approved' } })
    await waitFor(() =>
      expect(getResults).toHaveBeenLastCalledWith('d1', { limit: 50, offset: 0, action: 'approved' }),
    )
  })

  it('waits 300 ms after the last keystroke before filtering by column', () => {
    vi.useFakeTimers()
    try {
      getResults.mockResolvedValue(results({ changes: page(120) }))
      setup()
      const input = screen.getByLabelText('Column')
      for (const v of ['p', 'pr', 'pri']) {
        fireEvent.change(input, { target: { value: v } })
        act(() => void vi.advanceTimersByTime(200))
      }
      expect(getResults).not.toHaveBeenCalled()
      act(() => void vi.advanceTimersByTime(100))
      expect(getResults).toHaveBeenCalledTimes(1)
      expect(getResults).toHaveBeenCalledWith('d1', { limit: 50, offset: 0, column: 'pri' })
    } finally {
      vi.useRealTimers()
    }
  })

  it('pages by the initial page limit so page 2 does not repeat rows', async () => {
    getResults.mockResolvedValue(results({ changes: page(250, 100) }))
    setup(results({ changes: { ...page(250), limit: 100 } }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(getResults).toHaveBeenCalledWith('d1', { limit: 100, offset: 100 }))
  })

  it('next page uses offset 50', async () => {
    getResults.mockResolvedValue(results({ changes: page(120, 50) }))
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(getResults).toHaveBeenCalledWith('d1', { limit: 50, offset: 50 }))
    await waitFor(() => expect(screen.getByText(/^Showing 51-51 of 120 logged changes/)).toBeTruthy())
  })

  it('shows 11-column change records (with reason) from the server', async () => {
    const withReason: ChangesPage = {
      total: 2,
      limit: 50,
      offset: 0,
      items: [
        { run_id: 'r', rule_id: 'standardize_categories', rule_version: '1.2.0', row_id: 7, column: 'city', change_type: 'cell', old_value: 'Chicago', new_value: 'CHICAGO', action: 'auto', timestamp: 't', reason: 'majority spelling' },
        { run_id: 'r', rule_id: 'parse_dates', rule_version: '1', row_id: 8, column: 'day', change_type: 'cell', old_value: '1/2/24', new_value: '2024-01-02', action: 'approved', timestamp: 't', reason: null },
      ],
    }
    getResults.mockResolvedValue(results({ changes: withReason }))
    setup()
    fireEvent.change(screen.getByLabelText('Fix'), { target: { value: 'coerce_numeric' } })
    await waitFor(() => expect(screen.getByText(/^Showing 1-2 of 2 logged changes/)).toBeTruthy())
    const rows = screen.getAllByTestId('change-row')
    expect(rows).toHaveLength(2)
    expect(rows[0].textContent).toMatch(/Merge spelling variants.*city.*Chicago.*CHICAGO.*Automatic/)
    expect(rows[1].textContent).toMatch(/Standardise dates.*day.*1\/2\/24.*2024-01-02.*Approved by you/)
  })

  it.each([
    [q(80), q(70), 'The quality score went from 80.0 to 70.0, down 10 points. 100 cells were changed and 5 rows removed.'],
    [q(80), q(80), 'The quality score did not change: 80.0. 100 cells were changed and 5 rows removed.'],
    [q(NaN), q(80), '100 cells were changed and 5 rows removed.'],
    // null survives JSON where NaN does not; null minus a number is a number, so it needs its own guard.
    [q(null as never), q(80), '100 cells were changed and 5 rows removed.'],
    [q(80), q(null as never), '100 cells were changed and 5 rows removed.'],
  ])('states a score that did not improve, and leaves the clause out when a score is missing', (before, after, text) => {
    setup(results({ before, after }))
    expect(screen.getByTestId('outcome').textContent).toBe(text)
    expect(document.body.textContent).not.toMatch(/NaN|null/)
  })

  it('has one h1, one solid button, and the clean file name with its row count', () => {
    setup()
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Your clean file is ready'])
    expect(
      screen.getAllByRole('button').filter((b) => b.classList.contains('bg-primary')).map((b) => b.textContent),
    ).toEqual(['Download clean file'])
    expect(screen.getByText('sales_orders_messy_clean.csv, 195 rows')).toBeTruthy()
  })

  it('filters by kind of change and marks the current filter', async () => {
    getResults.mockResolvedValue(results({ changes: page(5) }))
    setup()
    const filters = within(screen.getByRole('group', { name: 'Filter changes' }))
    expect(filters.getByRole('button', { name: 'All changes' })).toHaveAttribute('aria-current', 'true')
    fireEvent.click(filters.getByRole('button', { name: 'Rows removed' }))
    await waitFor(() =>
      expect(getResults).toHaveBeenLastCalledWith('d1', { limit: 50, offset: 0, change_type: 'row_removed' }),
    )
    expect(filters.getByRole('button', { name: 'Rows removed' })).toHaveAttribute('aria-current', 'true')
    expect(filters.getByRole('button', { name: 'All changes' })).not.toHaveAttribute('aria-current')
    await screen.findByText(/of 5 logged changes/)
  })

  it('downloads the clean CSV from the headline', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Download clean file' }))
    expect(hoisted.startDownload).toHaveBeenCalledWith('/api/datasets/d1/downloads/clean.csv')
  })

  it('shows plain rule names while filtering by the rule id', async () => {
    getResults.mockResolvedValue(results())
    setup()
    expect(screen.getByRole('option', { name: 'Read numbers as numbers' }).getAttribute('value')).toBe('coerce_numeric')
    expect(screen.queryByText('coerce_numeric')).toBeNull()
    fireEvent.change(screen.getByLabelText('Fix'), { target: { value: 'coerce_numeric' } })
    await waitFor(() => expect(getResults).toHaveBeenCalledWith('d1', { limit: 50, offset: 0, rule_id: 'coerce_numeric' }))
  })

  it('shows a removed row as a column and value table, not JSON', () => {
    const removed = { ...page(1).items[0], change_type: 'row_removed' as const, column: null, new_value: null, old_value: '{"name": "Ann", "city": null, "note": ""}' }
    setup(results({ changes: { ...page(1), items: [removed] } }))
    const table = screen.getByTestId('removed-row')
    expect(table.textContent).toBe('ColumnValuenameAnncity(empty)note(empty)')
    expect(screen.getByTestId('change-row').textContent).not.toMatch(/[{}]/)
  })

  it('shows an error state', async () => {
    hoisted.fail = true
    setup()
    fireEvent.change(screen.getByLabelText('Fix'), { target: { value: 'coerce_numeric' } })
    expect(await screen.findByText('boom')).toBeTruthy()
  })
})

describe('ResultsScreen other files', () => {
  const excelButton = () => screen.getByRole('button', { name: 'Download sales_orders_messy_clean.xlsx' })

  it('offers Excel, report, change log and recipe, and when they expire', () => {
    setup()
    expect(screen.getAllByTestId('other-file')).toHaveLength(4)
    for (const n of ['report.html', 'recipe.yaml', 'changelog.csv']) {
      const a = screen.getByRole('link', { name: `Download sales_orders_messy_${n}` })
      expect(a.getAttribute('href')).toBe(`/api/datasets/d1/downloads/${n}`)
      expect(a.getAttribute('download')).toBe(`sales_orders_messy_${n}`)
    }
    expect(excelButton()).toBeEnabled()
    const open = screen.getByRole('link', { name: 'Open in new tab' })
    expect(open.getAttribute('href')).toBe('/api/datasets/d1/downloads/report.html')
    expect(open.getAttribute('target')).toBe('_blank')
    expect(open.getAttribute('rel')).toBe('noopener')
    expect(screen.getByText(/24 hours after upload \(expires/)).toBeTruthy()
  })

  it('says the files only live in this tab in browser mode', () => {
    vi.stubEnv('VITE_ENGINE', 'browser')
    setup()
    expect(
      screen.getByText('These files exist only in this browser tab. Download what you need before you close or reload it.'),
    ).toBeTruthy()
    expect(screen.queryByText(/24 hours/)).toBeNull()
  })

  it('shows "Preparing your Excel file" and then starts the download', async () => {
    let finish: (v: { ready: boolean }) => void = () => {}
    hoisted.prepareExcel.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    setup()
    fireEvent.click(excelButton())
    expect(screen.getByRole('status')).toHaveTextContent('Preparing your Excel file')
    expect(screen.getByRole('button', { name: 'Preparing sales_orders_messy_clean.xlsx' })).toBeDisabled()
    expect(hoisted.startDownload).not.toHaveBeenCalled()
    finish({ ready: true })
    await waitFor(() => expect(hoisted.startDownload).toHaveBeenCalledWith('/api/datasets/d1/downloads/clean.xlsx'))
    await waitFor(() => expect(excelButton()).toBeEnabled())
    expect(screen.queryByText(/Preparing your Excel file/)).not.toBeInTheDocument()
  })

  it('an Excel failure shows a message and leaves the other downloads usable', async () => {
    hoisted.prepareExcel.mockRejectedValue(new client.ApiError(500, 'excel_failed', 'The Excel file could not be built.'))
    setup()
    fireEvent.click(excelButton())
    expect(await screen.findByRole('alert')).toHaveTextContent('The Excel file could not be built.')
    expect(hoisted.startDownload).not.toHaveBeenCalled()
    expect(excelButton()).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Download clean file' })).toBeEnabled()
    expect(screen.getByRole('link', { name: 'Download sales_orders_messy_report.html' })).toBeInTheDocument()
  })

  it('Clean another file starts over', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Clean another file' }))
    expect(screen.getByText(/No results are available/)).toBeTruthy()
  })
})
