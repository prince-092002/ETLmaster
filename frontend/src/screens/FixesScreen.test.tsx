import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startClean } from '@/api/client'
import type { Proposal, ProfileResponse, UploadResponse } from '@/api/types'
import { AppStateProvider, useAppState } from '@/state/AppState'
import { FixesScreen } from './FixesScreen'

vi.mock('@/api/client', () => {
  class ApiError extends Error {}
  return { startClean: vi.fn(), ApiError }
})

const prop = (over: Partial<Proposal>): Proposal => ({
  id: 'x',
  rule_id: 'trim_and_normalize_text',
  rule_version: '1',
  column: 'c',
  mode: 'suggest',
  severity: 'medium',
  is_destructive: false,
  confidence: 0.9,
  title: 'T',
  description: 'D',
  rows_affected: 3,
  params: {},
  editable_params: [],
  samples: [{ row_id: 1, before: null, after: 'a' }],
  left_alone: [],
  ...over,
})
const proposals = [
  prop({ id: 'a', mode: 'auto', severity: 'high' }),
  prop({
    id: 'b',
    rule_id: 'parse_dates',
    severity: 'high',
    params: { dayfirst: false },
    editable_params: ['dayfirst'],
  }),
  prop({ id: 'c', rule_id: 'remove_exact_duplicate_rows', column: null, is_destructive: true, rows_affected: 1200 }),
  prop({ id: 'd', rule_id: 'flag_outliers', severity: 'low', mode: 'flag' }),
  prop({
    id: 'e',
    severity: 'low',
    rule_id: 'standardize_categories',
    column: 'region',
    is_destructive: true,
    params: { tier: 2, mapping: { Wst: 'West' }, reasons: { Wst: '"Wst" is one letter away from "West"' } },
    editable_params: ['mapping'],
    left_alone: [{ value: 'Zed', count: 2, reason: '"Zed" does not look like a typo' }],
  }),
  prop({
    id: 'h',
    rule_id: 'standardize_categories',
    column: 'region',
    mode: 'auto',
    is_destructive: true,
    params: { tier: 1, mapping: { WEST: 'West', west: 'West' } },
    editable_params: ['mapping'],
  }),
  prop({
    id: 'k',
    rule_id: 'standardize_categories',
    column: 'state',
    is_destructive: true,
    params: {
      case_suggestion: true,
      mapping: { NORTH: 'North' },
      reasons: { NORTH: 'No spelling is used in 80% of rows, so the Title Case spelling "North" is suggested' },
    },
    editable_params: ['mapping'],
  }),
  prop({
    id: 'f',
    rule_id: 'parse_dates',
    column: 'amb',
    severity: 'high',
    params: { dayfirst: false },
    editable_params: ['dayfirst'],
  }),
  prop({ id: 'g', rule_id: 'standardize_booleans' }),
  prop({
    id: 'n',
    title: 'Give names normal capital letters: customer_name',
    column: 'customer_name',
    params: { name_case: true, mapping: { 'JOHN SMITH': 'John Smith' } },
  }),
]
const profile = {
  proposals,
  columns: [{ name: 'amb', issues: [{ code: 'ambiguous_dates' }] }],
} as unknown as ProfileResponse

function Probe() {
  const { state } = useAppState()
  return (
    <output data-testid="step">
      {state.step}:{state.jobId}
    </output>
  )
}
let seedRunning = false
let seedProfile = profile
function Seed() {
  const { dispatch } = useAppState()
  const [ready, setReady] = useState(false)
  useEffect(() => {
    dispatch({ type: 'uploaded', upload: { dataset_id: 'd1' } as UploadResponse })
    dispatch({ type: 'profile_loaded', profile: seedProfile })
    dispatch({ type: 'goto', step: 2 })
    if (seedRunning) dispatch({ type: 'job_started', jobId: 'j0' })
    setReady(true)
  }, [dispatch])
  return ready ? (
    <>
      <FixesScreen />
      <Probe />
    </>
  ) : null
}
const setup = () =>
  render(
    <AppStateProvider>
      <Seed />
    </AppStateProvider>,
  )
const TRIM = 'Trim spaces and tidy text'
const DATES = 'Standardise dates'
const DEDUPE = 'Remove duplicate rows'
const OUTLIERS = 'Flag unusual values'
const MERGE = 'Merge spelling variants'
const NAMES = 'Give names normal capital letters'

type User = ReturnType<typeof userEvent.setup>
const list = () => screen.getByRole('region', { name: 'Fixes by column' })
const group = (name: string) => within(list()).getByRole('list', { name })
const row = (g: string, name: string) =>
  within(group(g)).getByText(name, { selector: 'button > span' }).closest('button') as HTMLElement
const status = (g: string, name: string) => within(row(g, name)).getByTestId('status').textContent
const detail = () => within(screen.getByRole('region', { name: 'Selected fix' }))
const open = (u: User, g: string, name: string) => u.click(row(g, name))
const approve = () => detail().getByRole('button', { name: 'Approve this fix' })
const reject = () => detail().getByRole('button', { name: 'Reject this fix' })
const setWidth = (wide: boolean) =>
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: wide, media: q, addEventListener() {}, removeEventListener() {} }))
afterEach(() => vi.unstubAllGlobals())

beforeEach(() => {
  seedRunning = false
  seedProfile = profile
  vi.mocked(startClean).mockReset()
})

describe('FixesScreen', () => {
  it('groups fixes by column, those needing a decision first and the whole table last among them', () => {
    setup()
    expect(within(list()).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'c', 'region', 'state', 'amb', 'customer_name', 'Whole table',
    ])
    // Inside a column the approved fix comes after the ones that need the user.
    expect(within(group('c')).getAllByRole('button').map((b) => b.firstChild?.textContent)).toEqual([
      DATES, OUTLIERS, 'Standardise yes/no values', TRIM,
    ])
    expect(within(list()).getAllByRole('button')).toHaveLength(proposals.length)
  })

  it('selecting a fix switches the detail and marks the row', async () => {
    const u = userEvent.setup()
    setup()
    expect(row('c', DATES)).toHaveAttribute('aria-current', 'true')
    expect(detail().getByRole('heading', { name: DATES })).toBeInTheDocument()
    await open(u, 'Whole table', DEDUPE)
    expect(detail().getByRole('heading', { name: DEDUPE })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: DATES })).not.toBeInTheDocument()
    expect(row('Whole table', DEDUPE)).toHaveAttribute('aria-current', 'true')
    expect(row('c', DATES)).not.toHaveAttribute('aria-current')
    expect(document.querySelectorAll('[aria-current="true"]')).toHaveLength(1)
  })

  it('selects a row with the keyboard', async () => {
    const u = userEvent.setup()
    setup()
    row('c', OUTLIERS).focus()
    await u.keyboard('{Enter}')
    expect(detail().getByRole('heading', { name: OUTLIERS })).toBeInTheDocument()
    await u.tab()
    await u.keyboard(' ')
    expect(detail().getByRole('heading', { name: 'Standardise yes/no values' })).toBeInTheDocument()
  })

  it('shows the facts, the samples and how many rows they stand for', async () => {
    const u = userEvent.setup()
    setup()
    await open(u, 'c', TRIM)
    expect(detail().getByText(/^Column/)).toHaveTextContent('Column c, 3 rows affected, high severity, 90% confidence')
    expect(detail().getByText('D')).toBeInTheDocument()
    expect(detail().getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Before', 'After'])
    expect(detail().getAllByRole('cell').map((c) => c.textContent)).toEqual(['(empty)', 'a'])
    expect(detail().getByText('Showing 1 of 3 rows this fix changes.')).toBeInTheDocument()
  })

  it('counts columns, not rows, for a header fix', () => {
    seedProfile = {
      ...profile,
      proposals: [
        prop({ rule_id: 'normalize_headers', column: null, mode: 'auto', samples: [{ row_id: null, before: 'Order ID', after: 'order_id' }] }),
      ],
    }
    setup()
    expect(detail().getByText('Showing 1 of 3 columns this fix changes.')).toBeInTheDocument()
  })

  it('shows the destructive warning in the list row and in the detail', async () => {
    const u = userEvent.setup()
    setup()
    expect(status('Whole table', DEDUPE)).toBe('Needs you, removes rows')
    expect(status('region', MERGE)).toBe('Needs you, merges values')
    expect(detail().queryByText(/Destructive/)).not.toBeInTheDocument()
    await open(u, 'Whole table', DEDUPE)
    expect(detail().getByText('Destructive: this fix removes rows.')).toBeInTheDocument()
    await u.click(approve())
    expect(status('Whole table', DEDUPE)).toBe('Approved, removes rows')
    expect(detail().getByText('Destructive: this fix removes rows.')).toBeInTheDocument()
  })

  it('shows each suggested merge with its reason', async () => {
    const u = userEvent.setup()
    setup()
    await open(u, 'region', MERGE)
    expect(detail().getByText('"Wst" is one letter away from "West"')).toBeInTheDocument()
  })

  it('a no-majority case suggestion is a normal fix with its reason, not an automatic merge', async () => {
    const u = userEvent.setup()
    setup()
    await open(u, 'state', `${MERGE} (capital letters)`)
    expect(detail().queryByRole('button', { name: /Undo merge/ })).not.toBeInTheDocument()
    expect(
      detail().getByText('No spelling is used in 80% of rows, so the Title Case spelling "North" is suggested'),
    ).toBeInTheDocument()
    expect(detail().getByText('A fix left undecided does not run.')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Approve all safe fixes' }))
    expect(status('state', `${MERGE} (capital letters)`)).toBe('Needs you, merges values')
  })

  it('lists values left alone with a count and reason', async () => {
    const u = userEvent.setup()
    setup()
    await open(u, 'region', MERGE)
    expect(detail().getByText('Zed')).toBeInTheDocument()
    expect(detail().getByText('(2 rows)')).toBeInTheDocument()
    expect(detail().getByText('"Zed" does not look like a typo')).toBeInTheDocument()
  })

  it('automatic merges have an Undo per merge', async () => {
    const u = userEvent.setup()
    vi.mocked(startClean).mockResolvedValue({ job_id: 'j2' })
    setup()
    await open(u, 'region', 'Automatic merges')
    await u.click(detail().getByRole('button', { name: 'Undo merge of WEST into West' }))
    expect(detail().getByRole('button', { name: 'Redo merge of WEST into West' })).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Start cleaning' }))
    expect(startClean).toHaveBeenCalledWith('d1', {
      approved: ['a', 'h'],
      rejected: [],
      edited: [{ id: 'h', params: { tier: 1, mapping: { west: 'West' } } }],
    })
  })

  it('undoing every automatic merge rejects that fix', async () => {
    const u = userEvent.setup()
    vi.mocked(startClean).mockResolvedValue({ job_id: 'j3' })
    setup()
    await open(u, 'region', 'Automatic merges')
    await u.click(detail().getByRole('button', { name: 'Undo merge of WEST into West' }))
    await u.click(detail().getByRole('button', { name: 'Undo merge of west into West' }))
    expect(status('region', 'Automatic merges')).toBe('Rejected')
    await u.click(screen.getByRole('button', { name: 'Start cleaning' }))
    expect(startClean).toHaveBeenCalledWith('d1', { approved: ['a'], rejected: ['h'], edited: [] })
  })

  it('auto starts approved; approve and reject toggle', async () => {
    const u = userEvent.setup()
    setup()
    expect(status('c', TRIM)).toBe('Approved')
    await open(u, 'Whole table', DEDUPE)
    await u.click(reject())
    expect(reject()).toHaveAttribute('aria-pressed', 'true')
    expect(status('Whole table', DEDUPE)).toBe('Rejected')
    await u.click(approve())
    expect(status('Whole table', DEDUPE)).toBe('Approved, removes rows')
    expect(reject()).toHaveAttribute('aria-pressed', 'false')
    await u.click(approve())
    expect(status('Whole table', DEDUPE)).toBe('Needs you, removes rows')
  })

  it('an automatic fix set back to undecided says it still runs', async () => {
    const u = userEvent.setup()
    setup()
    await open(u, 'c', TRIM)
    await u.click(approve())
    expect(status('c', TRIM)).toBe('Runs unless rejected')
    expect(detail().getByText('This fix runs unless you reject it.')).toBeInTheDocument()
  })

  it('keeps choices when the screen is left and shown again (browser Back, then Forward)', async () => {
    const u = userEvent.setup()
    function Remount() {
      const [n, setN] = useState(0)
      return (
        <>
          <button onClick={() => setN(n + 1)}>remount</button>
          <Seeded key={n} />
        </>
      )
    }
    // Seeds once, then shows a fresh FixesScreen each time the key changes.
    let seeded = false
    function Seeded() {
      const { dispatch } = useAppState()
      const [ready, setReady] = useState(seeded)
      useEffect(() => {
        if (seeded) return
        seeded = true
        dispatch({ type: 'uploaded', upload: { dataset_id: 'd1' } as UploadResponse })
        dispatch({ type: 'profile_loaded', profile })
        setReady(true)
      }, [dispatch])
      return ready ? <FixesScreen /> : null
    }
    render(
      <AppStateProvider>
        <Remount />
      </AppStateProvider>,
    )
    await open(u, 'Whole table', DEDUPE)
    await u.click(reject())
    await u.click(screen.getByRole('button', { name: 'remount' }))
    expect(status('Whole table', DEDUPE)).toBe('Rejected')
    expect(status('c', TRIM)).toBe('Approved')
  })

  it('approve all safe skips destructive, flag-only, categories and ambiguous dates, then goes away', async () => {
    const u = userEvent.setup()
    setup()
    await u.click(screen.getByRole('button', { name: 'Approve all safe fixes' }))
    expect(status('c', DATES)).toBe('Approved')
    expect(status('c', 'Standardise yes/no values')).toBe('Approved')
    expect(status('customer_name', NAMES)).toBe('Needs you')
    expect(status('region', MERGE)).toBe('Needs you, merges values')
    expect(status('amb', DATES)).toBe('Needs you')
    expect(status('Whole table', DEDUPE)).toBe('Needs you, removes rows')
    expect(status('c', OUTLIERS)).toBe('Needs you')
    expect(screen.queryByRole('button', { name: 'Approve all safe fixes' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
  })

  it('ambiguous Approve is disabled until a date order is chosen', async () => {
    const u = userEvent.setup()
    setup()
    await open(u, 'amb', DATES)
    expect(detail().getByText(/could be read two ways/)).toBeInTheDocument()
    expect(approve()).toBeDisabled()
    expect(approve()).toHaveAccessibleDescription('Choose day-first or month-first first')
    await u.click(detail().getByRole('button', { name: 'Month first' }))
    expect(approve()).toBeEnabled()
    expect(detail().queryByText('Choose day-first or month-first first')).not.toBeInTheDocument()
    expect(status('amb', DATES)).toBe('Approved')
  })

  it('editing dayfirst yields an edited entry', async () => {
    const u = userEvent.setup()
    vi.mocked(startClean).mockResolvedValue({ job_id: 'j9' })
    setup()
    await open(u, 'c', DATES)
    await u.click(detail().getByRole('button', { name: 'Edit this fix' }))
    await u.click(screen.getByRole('radio', { name: /Day first/ }))
    await u.click(screen.getByRole('button', { name: 'Save and approve' }))
    expect(status('c', DATES)).toBe('Approved')
    await u.click(screen.getByRole('button', { name: 'Start cleaning' }))
    expect(startClean).toHaveBeenCalledWith('d1', {
      approved: ['a', 'b', 'h'],
      rejected: [],
      edited: [{ id: 'b', params: { dayfirst: true } }],
    })
  })

  it('does not save an outlier sensitivity that is empty, zero or negative', async () => {
    proposals.push(prop({ id: 'o', rule_id: 'flag_outliers', column: 'k', params: { k: 1.5 }, editable_params: ['k'] }))
    try {
      const u = userEvent.setup()
      setup()
      await open(u, 'k', OUTLIERS)
      await u.click(detail().getByRole('button', { name: 'Edit this fix' }))
      const k = screen.getByLabelText(/Outlier sensitivity/)
      const save = screen.getByRole('button', { name: 'Save and approve' })
      for (const bad of ['', '0', '-2']) {
        await u.clear(k)
        if (bad) await u.type(k, bad)
        expect(save).toBeDisabled()
        expect(k).toHaveAttribute('aria-invalid', 'true')
        expect(k).toHaveAccessibleDescription('Enter a number greater than 0.')
      }
      await u.clear(k)
      await u.type(k, '3')
      expect(save).toBeEnabled()
      expect(k).toHaveAttribute('aria-invalid', 'false')
      expect(screen.queryByText('Enter a number greater than 0.')).not.toBeInTheDocument()
    } finally {
      proposals.pop()
    }
  })

  it('Start cleaning sends decisions and moves to processing', async () => {
    const u = userEvent.setup()
    vi.mocked(startClean).mockResolvedValue({ job_id: 'j1' })
    setup()
    await open(u, 'Whole table', DEDUPE)
    await u.click(reject())
    await u.click(screen.getByRole('button', { name: 'Start cleaning' }))
    expect(startClean).toHaveBeenCalledWith('d1', { approved: ['a', 'h'], rejected: ['c'], edited: [] })
    expect(await screen.findByText('3:j1')).toBeInTheDocument()
  })

  it('disables Start cleaning while a job is running', () => {
    seedRunning = true
    setup()
    expect(screen.getByRole('button', { name: 'Start cleaning' })).toBeDisabled()
    expect(screen.getByText('A job is still running. Wait for it to finish.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Approve all safe fixes' })).toBeEnabled()
  })

  it('heads the screen with the live count and one of the three follow-on sentences', async () => {
    const u = userEvent.setup()
    setup()
    const h1 = () => screen.getByRole('heading', { level: 1 }).textContent
    expect(h1()).toBe('8 fixes need your decision')
    expect(screen.getByText('The rest are already approved. Your original file is never changed.')).toBeInTheDocument()
    expect(screen.getByText('2 approved, 0 rejected, 8 undecided')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Approve all safe fixes' }))
    expect(h1()).toBe('6 fixes need your decision')
    expect(screen.getByText('The rest need nothing more from you. Your original file is never changed.')).toBeInTheDocument()
  })

  it('says so when everything is already approved', () => {
    seedProfile = { ...profile, proposals: [prop({ rule_id: 'drop_empty_rows_and_columns', column: null, mode: 'auto', is_destructive: true })] }
    setup()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('No fixes need your decision')
    expect(screen.getByText('All of them are already approved. Your original file is never changed.')).toBeInTheDocument()
    expect(status('Whole table', 'Remove empty rows and columns')).toBe('Approved, removes rows and columns')
    expect(screen.queryByRole('button', { name: 'Approve all safe fixes' })).not.toBeInTheDocument()
  })

  it('leaves a rejected fix rejected when approving all safe fixes', async () => {
    const u = userEvent.setup()
    seedProfile = { ...profile, proposals: [prop({ id: 'r', column: 'one' }), prop({ id: 'u', column: 'two' })] }
    setup()
    await open(u, 'one', TRIM)
    await u.click(reject())
    await u.click(screen.getByRole('button', { name: 'Approve all safe fixes' }))
    expect(status('one', TRIM)).toBe('Rejected')
    expect(status('two', TRIM)).toBe('Approved')
  })

  it('never guesses rows or columns for the empty rows and columns fix', () => {
    const column = { row_id: null, before: 'unnamed', after: null }
    const row = { row_id: 7, before: '{"a": null}', after: null }
    for (const samples of [[column, column], [row]]) {
      seedProfile = { ...profile, proposals: [prop({ rule_id: 'drop_empty_rows_and_columns', column: null, mode: 'auto', is_destructive: true, rows_affected: 10, samples })] }
      const { unmount } = setup()
      expect(status('Whole table', 'Remove empty rows and columns')).toBe('Approved, removes rows and columns')
      expect(screen.getAllByText(/10 empty rows or columns/).length).toBeGreaterThan(0)
      unmount()
    }
  })

  it('has an empty state that still lets the user go on', () => {
    seedProfile = { ...profile, proposals: [] }
    setup()
    expect(screen.getByText('No fixes were suggested for this file.')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Selected fix' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start cleaning' })).toBeEnabled()
  })

  it('keeps rows and the selection in place while the user decides', async () => {
    const u = userEvent.setup()
    setup()
    const order = () => within(list()).getAllByRole('button').map((b) => b.firstChild?.textContent)
    const before = order()
    await open(u, 'c', TRIM)
    await u.click(reject())
    await u.click(screen.getByRole('button', { name: 'Approve all safe fixes' }))
    expect(order()).toEqual(before)
    expect(row('c', TRIM)).toHaveAttribute('aria-current', 'true')
  })

  it.each([true, false])('has one solid button whatever is decided (wide: %s)', async (wide) => {
    setWidth(wide)
    const u = userEvent.setup()
    setup()
    const solid = () =>
      screen.getAllByRole('button').filter((b) => b.classList.contains('bg-primary')).map((b) => b.textContent)
    expect(solid()).toEqual(['Start cleaning'])
    await u.click(approve())
    expect(solid()).toEqual(['Start cleaning'])
  })

  describe('under 900px', () => {
    beforeEach(() => setWidth(false))

    it('opens the detail directly under its row, before the next row', async () => {
      const u = userEvent.setup()
      setup()
      await open(u, 'region', MERGE)
      const chosen = row('region', MERGE)
      const next = row('region', 'Automatic merges')
      const follows = (a: HTMLElement, b: HTMLElement) =>
        !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
      for (const action of [approve(), reject()]) {
        expect(follows(chosen, action)).toBe(true)
        expect(follows(action, next)).toBe(true)
      }
      expect(screen.getAllByRole('region', { name: 'Selected fix' })).toHaveLength(1)
      expect(chosen).toHaveAttribute('aria-expanded', 'true')
      expect(next).toHaveAttribute('aria-expanded', 'false')
    })

    it('closes the open row again without losing its decision', async () => {
      const u = userEvent.setup()
      setup()
      await open(u, 'c', TRIM)
      await u.click(reject())
      await open(u, 'c', TRIM)
      expect(screen.queryByRole('region', { name: 'Selected fix' })).not.toBeInTheDocument()
      expect(status('c', TRIM)).toBe('Rejected')
    })
  })
})
