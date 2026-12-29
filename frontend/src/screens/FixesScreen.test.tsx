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
  prop({ id: 'a', title: 'Auto fix', mode: 'auto', severity: 'high' }),
  prop({
    id: 'b',
    title: 'Dates',
    rule_id: 'parse_dates',
    severity: 'high',
    params: { dayfirst: false },
    editable_params: ['dayfirst'],
  }),
  prop({ id: 'c', title: 'Dedupe', severity: 'medium', is_destructive: true }),
  prop({ id: 'd', title: 'Outliers', severity: 'low', mode: 'flag' }),
  prop({
    id: 'e',
    title: 'Categories',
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
    title: 'Case merges',
    rule_id: 'standardize_categories',
    column: 'region',
    mode: 'auto',
    is_destructive: true,
    params: { tier: 1, mapping: { WEST: 'West', west: 'West' } },
    editable_params: ['mapping'],
  }),
  prop({
    id: 'k',
    title: 'Case suggestion',
    rule_id: 'standardize_categories',
    column: 'region',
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
    title: 'Ambiguous dates',
    rule_id: 'parse_dates',
    column: 'amb',
    severity: 'high',
    params: { dayfirst: false },
    editable_params: ['dayfirst'],
  }),
  prop({ id: 'g', title: 'Trim', severity: 'medium' }),
  prop({
    id: 'n',
    title: 'Name capitals',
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
const card = (title: string) =>
  screen.getByRole('heading', { name: title }).closest('[data-testid="proposal-card"]') as HTMLElement
const status = (title: string) => within(card(title)).getByTestId('status').textContent
const region = (name: string) => screen.getByRole('region', { name })
const openRow = (u: ReturnType<typeof userEvent.setup>, title: string) =>
  u.click(within(card(title)).getByRole('button', { name: 'Show details' }))
const details = (name: string) => region(name).querySelector('details') as HTMLDetailsElement
const summary = (name: string) => details(name).querySelector('summary') as HTMLElement

beforeEach(() => {
  seedRunning = false
  seedProfile = profile
  vi.mocked(startClean).mockReset()
})

describe('FixesScreen', () => {
  it('groups fixes by column', async () => {
    const u = userEvent.setup()
    setup()
    const col = (name: string) => region(`Column ${name}`)
    expect(within(col('c')).getAllByTestId('proposal-card')).toHaveLength(5)
    expect(within(col('amb')).getByRole('heading', { name: 'Ambiguous dates' })).toBeInTheDocument()
    expect(within(col('region')).getByRole('heading', { name: 'Categories' })).toBeInTheDocument()
    await openRow(u, 'Auto fix')
    expect(within(card('Auto fix')).getByText('(empty)')).toBeInTheDocument()
  })

  it('shows each suggested merge with its reason', () => {
    setup()
    const c = within(card('Categories'))
    expect(c.getByText('"Wst" is one letter away from "West"')).toBeInTheDocument()
  })

  it('a no-majority case suggestion is a normal card with its reason, not an automatic merge', async () => {
    const u = userEvent.setup()
    setup()
    const auto = within(screen.getByRole('region', { name: 'Automatic merges' }))
    expect(auto.queryByRole('button', { name: 'Undo merge of NORTH into North' })).not.toBeInTheDocument()
    const region = within(screen.getByRole('region', { name: 'Column region' }))
    expect(region.getByRole('heading', { name: 'Case suggestion' })).toBeInTheDocument()
    expect(
      within(card('Case suggestion')).getByText(
        'No spelling is used in 80% of rows, so the Title Case spelling "North" is suggested',
      ),
    ).toBeInTheDocument()
    expect(status('Case suggestion')).toBe('Undecided (will not run)')
    await u.click(screen.getByRole('button', { name: 'Approve all safe fixes' }))
    expect(status('Case suggestion')).toBe('Undecided (will not run)')
  })

  it('lists values left alone with a count and reason', () => {
    setup()
    const left = within(screen.getByRole('region', { name: 'Column region' }))
    expect(left.getByText('Zed')).toBeInTheDocument()
    expect(left.getByText('"Zed" does not look like a typo')).toBeInTheDocument()
  })

  it('automatic merges have their own section with an Undo per merge', async () => {
    const u = userEvent.setup()
    vi.mocked(startClean).mockResolvedValue({ job_id: 'j2' })
    setup()
    await u.click(summary('Automatic merges'))
    const auto = within(region('Automatic merges'))
    expect(screen.queryByRole('heading', { name: 'Case merges' })).not.toBeInTheDocument()
    await u.click(auto.getByRole('button', { name: 'Undo merge of WEST into West' }))
    expect(auto.getByRole('button', { name: 'Redo merge of WEST into West' })).toBeInTheDocument()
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
    await u.click(summary('Automatic merges'))
    const auto = within(region('Automatic merges'))
    await u.click(auto.getByRole('button', { name: 'Undo merge of WEST into West' }))
    await u.click(auto.getByRole('button', { name: 'Undo merge of west into West' }))
    await u.click(screen.getByRole('button', { name: 'Start cleaning' }))
    expect(startClean).toHaveBeenCalledWith('d1', { approved: ['a'], rejected: ['h'], edited: [] })
  })

  it('auto starts approved; approve and reject toggle', async () => {
    const u = userEvent.setup()
    setup()
    expect(status('Auto fix')).toBe('Approved')
    expect(status('Dedupe')).toBe('Undecided (will not run)')
    const reject = within(card('Dedupe')).getByRole('button', { name: 'Reject' })
    await u.click(reject)
    expect(reject).toHaveAttribute('aria-pressed', 'true')
    expect(status('Dedupe')).toBe('Rejected')
    await u.click(within(card('Dedupe')).getByRole('button', { name: 'Approve' }))
    expect(status('Dedupe')).toBe('Approved')
    expect(reject).toHaveAttribute('aria-pressed', 'false')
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
    await u.click(within(card('Dedupe')).getByRole('button', { name: 'Reject' }))
    await u.click(screen.getByRole('button', { name: 'remount' }))
    expect(status('Dedupe')).toBe('Rejected')
    expect(status('Auto fix')).toBe('Approved')
  })

  it('approve all safe skips destructive, flag-only, categories and ambiguous dates', async () => {
    const u = userEvent.setup()
    setup()
    await u.click(screen.getByRole('button', { name: 'Approve all safe fixes' }))
    expect(status('Dates')).toBe('Approved')
    expect(status('Trim')).toBe('Approved')
    expect(status('Name capitals')).toBe('Undecided (will not run)')
    expect(status('Categories')).toBe('Undecided (will not run)')
    expect(status('Ambiguous dates')).toBe('Undecided (will not run)')
    expect(status('Dedupe')).toBe('Undecided (will not run)')
    expect(status('Outliers')).toBe('Runs unless rejected')
  })

  it('ambiguous Approve is disabled until a date order is chosen', async () => {
    const u = userEvent.setup()
    setup()
    const c = within(card('Ambiguous dates'))
    expect(c.getByRole('button', { name: 'Approve' })).toBeDisabled()
    expect(c.getByText('Choose day-first or month-first first')).toBeInTheDocument()
    await u.click(c.getByRole('button', { name: 'Month first' }))
    expect(c.getByRole('button', { name: 'Approve' })).toBeEnabled()
    expect(c.queryByText('Choose day-first or month-first first')).not.toBeInTheDocument()
    expect(status('Ambiguous dates')).toBe('Approved')
  })

  it('editing dayfirst yields an edited entry', async () => {
    const u = userEvent.setup()
    vi.mocked(startClean).mockResolvedValue({ job_id: 'j9' })
    setup()
    await u.click(within(card('Dates')).getByRole('button', { name: 'Edit' }))
    await u.click(screen.getByRole('radio', { name: /Day first/ }))
    await u.click(screen.getByRole('button', { name: 'Save and approve' }))
    expect(status('Dates')).toBe('Approved')
    await u.click(screen.getByRole('button', { name: 'Start cleaning' }))
    expect(startClean).toHaveBeenCalledWith('d1', {
      approved: ['a', 'b', 'h'],
      rejected: [],
      edited: [{ id: 'b', params: { dayfirst: true } }],
    })
  })

  it('does not save an outlier sensitivity that is empty, zero or negative', async () => {
    proposals.push(prop({ id: 'o', title: 'Outlier k', params: { k: 1.5 }, editable_params: ['k'] }))
    try {
      const u = userEvent.setup()
      setup()
      await u.click(within(card('Outlier k')).getByRole('button', { name: 'Edit' }))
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
    await u.click(within(card('Dedupe')).getByRole('button', { name: 'Reject' }))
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

  describe('compact rows', () => {
    it('keeps the Destructive warning on a compact row', () => {
      seedProfile = {
        ...profile,
        proposals: [prop({ id: 'z', title: 'Drop empty rows', mode: 'auto', is_destructive: true })],
      }
      setup()
      const row = within(card('Drop empty rows'))
      expect(row.getByRole('button', { name: 'Show details' })).toBeInTheDocument()
      expect(row.getByText('Destructive')).toBeInTheDocument()
      expect(screen.getByText('No fixes need your decision. All of them are already approved.')).toBeInTheDocument()
      expect(screen.queryByText(/safe and already/)).not.toBeInTheDocument()
    })

    it('shows an approved automatic fix as a compact row after the full cards', () => {
      setup()
      const row = within(card('Auto fix'))
      expect(row.getByTestId('status')).toHaveTextContent('Approved')
      expect(row.getByText('3 rows affected')).toBeInTheDocument()
      expect(row.getByRole('button', { name: 'Show details' })).toHaveAttribute('aria-expanded', 'false')
      expect(row.queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument()
      expect(row.queryByRole('table')).not.toBeInTheDocument()
      expect(
        within(region('Column c'))
          .getAllByRole('heading', { level: 3 })
          .map((h) => h.textContent),
      ).toEqual(['Dates', 'Dedupe', 'Outliers', 'Trim', 'Auto fix'])
    })

    it('keeps a fix needing a decision as a full card', () => {
      setup()
      const c = within(card('Dedupe'))
      expect(c.getByRole('button', { name: 'Reject' })).toBeInTheDocument()
      expect(c.getByRole('table')).toBeInTheDocument()
      expect(c.queryByRole('button', { name: /details/ })).not.toBeInTheDocument()
    })

    it('opens to the full card, stays open and in place when rejected, and closes again', async () => {
      const u = userEvent.setup()
      setup()
      await openRow(u, 'Auto fix')
      const row = within(card('Auto fix'))
      const hide = row.getByRole('button', { name: 'Hide details' })
      expect(hide).toHaveAttribute('aria-expanded', 'true')
      expect(hide).toHaveFocus()
      await u.click(row.getByRole('button', { name: 'Reject' }))
      expect(status('Auto fix')).toBe('Rejected')
      expect(row.getByRole('table')).toBeInTheDocument()
      expect(within(region('Column c')).getAllByRole('heading', { level: 3 }).at(-1)).toHaveTextContent('Auto fix')
      await u.click(hide)
      expect(row.queryByRole('table')).not.toBeInTheDocument()
    })

    it('does not turn a card compact once the user approves it', async () => {
      const u = userEvent.setup()
      setup()
      await u.click(within(card('Dedupe')).getByRole('button', { name: 'Approve' }))
      expect(within(card('Dedupe')).getByRole('button', { name: 'Reject' })).toBeInTheDocument()
      expect(within(card('Dedupe')).queryByRole('button', { name: /details/ })).not.toBeInTheDocument()
    })

    it('sends the same decisions whether rows are open or not', async () => {
      const u = userEvent.setup()
      vi.mocked(startClean).mockResolvedValue({ job_id: 'j5' })
      setup()
      await openRow(u, 'Auto fix')
      await u.click(screen.getByRole('button', { name: 'Start cleaning' }))
      expect(startClean).toHaveBeenCalledWith('d1', { approved: ['a', 'h'], rejected: [], edited: [] })
    })
  })

  describe('collapsible sections', () => {
    const extra = [
      prop({ id: 'z1', title: 'Done one', mode: 'auto', column: 'done' }),
      prop({ id: 'z2', title: 'Done two', mode: 'auto', column: 'done' }),
      prop({ id: 't', title: 'Headers', mode: 'auto', column: null }),
    ]
    let original: number
    beforeEach(() => {
      original = proposals.length
      proposals.push(...extra)
    })
    afterEach(() => {
      proposals.length = original
    })

    it('opens the sections that need a decision and closes the approved ones', () => {
      setup()
      for (const name of ['Column c', 'Column region', 'Column amb', 'Column customer_name'])
        expect(details(name).open).toBe(true)
      for (const name of ['Automatic merges', 'Whole table', 'Column done'])
        expect(details(name).open).toBe(false)
      expect(within(region('Column amb')).getByText(/could be read two ways/)).toBeInTheDocument()
    })

    it('puts sections needing a decision first, keeping their order', () => {
      setup()
      expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
        'Column c',
        'Column region',
        'Column amb',
        'Column customer_name',
        'Automatic merges',
        'Whole table',
        'Column done',
      ])
    })

    it('summarises each section and the whole screen', async () => {
      const u = userEvent.setup()
      setup()
      expect(summary('Column c')).toHaveTextContent('5 fixes')
      expect(summary('Column c')).toHaveTextContent('1 approved')
      expect(summary('Column c')).toHaveTextContent('4 need your decision')
      expect(summary('Column amb')).toHaveTextContent('1 needs your decision')
      expect(summary('Column done')).toHaveTextContent('2 fixes')
      expect(summary('Column done')).toHaveTextContent('2 approved')
      expect(summary('Column done')).not.toHaveTextContent('decision')
      expect(
        screen.getByText('8 fixes need your decision. The rest are already approved.'),
      ).toBeInTheDocument()
      await u.click(screen.getByRole('button', { name: 'Approve all safe fixes' }))
      expect(summary('Column c')).toHaveTextContent('2 need your decision')
      expect(
        screen.getByText('6 fixes need your decision. The rest need nothing more from you.'),
      ).toBeInTheDocument()
    })

    it('opening and closing stays with the user when statuses change', async () => {
      const u = userEvent.setup()
      setup()
      await u.click(summary('Column done'))
      expect(details('Column done').open).toBe(true)
      await openRow(u, 'Done one')
    await u.click(within(card('Done one')).getByRole('button', { name: 'Reject' }))
      expect(details('Column done').open).toBe(true)
      await u.click(screen.getByRole('button', { name: 'Approve all safe fixes' }))
      expect(details('Column done').open).toBe(true)
      expect(details('Column customer_name').open).toBe(true)
      await u.click(within(card('Ambiguous dates')).getByRole('button', { name: 'Month first' }))
      expect(details('Column amb').open).toBe(true)
      expect(screen.getAllByRole('heading', { level: 2 })[2]).toHaveTextContent('Column amb')
    })

    it('still sends the decisions inside closed sections', async () => {
      const u = userEvent.setup()
      vi.mocked(startClean).mockResolvedValue({ job_id: 'j4' })
      setup()
      await u.click(screen.getByRole('button', { name: 'Start cleaning' }))
      expect(startClean).toHaveBeenCalledWith('d1', {
        approved: ['a', 'h', 'z1', 'z2', 't'],
        rejected: [],
        edited: [],
      })
    })
  })
})
