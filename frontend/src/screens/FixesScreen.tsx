import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AlertTriangle, Check, X } from 'lucide-react'
import { startClean, ApiError } from '@/api/client'
import type { Decisions, EditedProposal, LeftAlone, Proposal } from '@/api/types'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { FocusedAlert } from '@/components/FocusedAlert'
import { Input } from '@/components/ui/input'
import { ruleName } from '@/lib/ruleNames'
import { rowSummary } from '@/lib/rowSummary'
import { useAppState } from '@/state/AppState'

export type Status = 'approved' | 'rejected' | 'undecided'
type Params = Record<string, unknown>

type Mapping = Record<string, string>

/** Tier 1 category merges (case, accents, spaces): merged without asking, with an Undo per value. */
const isAutoMerge = (p: Proposal) =>
  p.rule_id === 'standardize_categories' && p.params.tier === 1

/** One name per rule, except where one rule offers two different fixes for the same column. */
function fixName(p: Proposal): string {
  if (isAutoMerge(p)) return 'Automatic merges'
  if (p.params.name_case === true) return p.title.replace(`: ${p.column}`, '')
  if (p.params.case_suggestion === true) return `${ruleName(p.rule_id)} (capital letters)`
  return ruleName(p.rule_id)
}

/** Header renames and removed columns carry no row id, so their count is columns, not rows. */
const unit = (p: Proposal) =>
  p.column === null && p.samples.length > 0 && p.samples.every((s) => s.row_id === null) ? 'column' : 'row'

/** What a destructive fix takes away, in plain words. */
function loss(p: Proposal): string | null {
  if (!p.is_destructive) return null
  if (p.rule_id === 'standardize_categories') return 'merges values'
  // One proposal covers both, and its samples list columns first, so they cannot say which.
  if (p.rule_id === 'drop_empty_rows_and_columns') return 'removes rows and columns'
  return `removes ${unit(p)}s`
}

const counted = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`

/** How many things a fix touches, in its own unit. */
const affected = (p: Proposal) =>
  p.rule_id === 'drop_empty_rows_and_columns'
    ? `${p.rows_affected.toLocaleString()} empty rows or columns`
    : counted(p.rows_affected, unit(p))

const WIDE = '(min-width: 900px)'
const onWidthChange = (cb: () => void) => {
  const m = window.matchMedia?.(WIDE)
  m?.addEventListener('change', cb)
  return () => m?.removeEventListener('change', cb)
}
/** True when the list and the detail sit side by side. */
const useWide = () => useSyncExternalStore(onWidthChange, () => window.matchMedia?.(WIDE).matches ?? true)

/**
 * "Safe" rule for "Approve all safe fixes": not destructive, not flag-only, not a category
 * merge or name casing (judgment calls) and not an ambiguous-date parse (needs an explicit
 * order choice).
 */
export function isSafe(p: Proposal, ambiguous = false): boolean {
  return (
    !p.is_destructive &&
    p.mode !== 'flag' &&
    p.rule_id !== 'standardize_categories' &&
    p.params.name_case !== true &&
    !(p.rule_id === 'parse_dates' && ambiguous)
  )
}

export function initialStatuses(proposals: Proposal[], d: Decisions): Record<string, Status> {
  const hasSaved = d.approved.length + d.rejected.length > 0
  const out: Record<string, Status> = {}
  for (const p of proposals) {
    if (d.approved.includes(p.id)) out[p.id] = 'approved'
    else if (d.rejected.includes(p.id)) out[p.id] = 'rejected'
    else out[p.id] = !hasSaved && p.mode === 'auto' ? 'approved' : 'undecided'
  }
  return out
}

export function buildDecisions(
  proposals: Proposal[],
  statuses: Record<string, Status>,
  edits: Record<string, Params>,
): Decisions {
  const approved = proposals.filter((p) => statuses[p.id] === 'approved').map((p) => p.id)
  const rejected = proposals.filter((p) => statuses[p.id] === 'rejected').map((p) => p.id)
  const edited: EditedProposal[] = approved
    .filter((id) => edits[id])
    .map((id) => ({ id, params: edits[id] }))
  return { approved, rejected, edited }
}

/** Keeps the short "(empty)" marker on one line while long values wrap. */
const cell = (v: string | null) =>
  v === null || v === '' ? <span className="whitespace-nowrap">(empty)</span> : (rowSummary(v) ?? v)

const TH = 'border-r border-b border-border px-3.5 py-2 text-left text-xs font-medium text-muted-foreground last:border-r-0'
const TD = 'border-r border-b border-border px-3.5 py-2.5 align-top last:border-r-0'
const VALUE = 'font-mono text-sm [overflow-wrap:anywhere] whitespace-pre-wrap'
const AFTER = 'bg-success-soft font-medium text-success'

function Samples({ p }: { p: Proposal }) {
  if (p.samples.length === 0) return null
  const shown = p.samples.slice(0, 5)
  const removes = loss(p) !== null
  return (
    <>
      <table className="w-full table-fixed border-t border-border">
        <caption className="sr-only">Sample changes for {fixName(p)}</caption>
        <thead className="bg-muted">
          <tr>
            <th scope="col" className={TH}>Before</th>
            <th scope="col" className={`${TH} ${removes ? 'w-28' : ''}`}>After</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((s, i) => (
            <tr key={`${s.row_id ?? 'x'}-${i}`}>
              <td className={`${TD} ${VALUE}`}>{cell(s.before)}</td>
              <td className={`${TD} ${VALUE} ${AFTER}`}>
                {removes && s.after === null ? '(removed)' : cell(s.after)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="px-4 pt-3 text-sm text-muted-foreground sm:px-5">
        {shown.length > p.rows_affected
          ? `Showing ${counted(shown.length, 'example')}.`
          : `Showing ${shown.length.toLocaleString()} of ${affected(p)} this fix changes.`}
      </p>
    </>
  )
}

function MergeTable({ mapping, reasons }: { mapping: Mapping; reasons: Mapping }) {
  const entries = Object.entries(mapping)
  if (entries.length === 0) return null
  return (
    <table className="w-full table-fixed border-t border-border">
      <caption className="sr-only">Values to merge</caption>
      <thead className="bg-muted">
        <tr>
          <th scope="col" className={TH}>Before</th>
          <th scope="col" className={TH}>After</th>
        </tr>
      </thead>
      <tbody>
        {entries.map(([from, to]) => (
          <tr key={from}>
            <td className={TD}>
              <span className={VALUE}>{from}</span>
              {reasons[from] && <p className="mt-1 text-sm text-muted-foreground">{reasons[from]}</p>}
            </td>
            <td className={`${TD} ${VALUE} ${AFTER}`}>{to}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function LeftAloneList({ items }: { items: LeftAlone[] }) {
  if (items.length === 0) return null
  return (
    <details className="border-t border-border px-4 py-3 text-sm sm:px-5" open={items.length <= 5}>
      <summary className="cursor-pointer py-2 font-medium text-foreground">Left alone ({items.length})</summary>
      <p className="text-muted-foreground">Values the cleaner saw in this column but did not change.</p>
      <ul className="mt-2 space-y-2">
        {items.map((x) => (
          <li key={x.value}>
            <span className="font-mono break-all">{x.value}</span>{' '}
            <span className="text-muted-foreground">({counted(x.count, 'row')})</span>
            <p className="text-muted-foreground">{x.reason}</p>
          </li>
        ))}
      </ul>
    </details>
  )
}

const plural = (n: number) => `${n} ${n === 1 ? 'fix' : 'fixes'}`

function AutoMerges({
  p,
  isUndone,
  onToggle,
}: {
  p: Proposal
  isUndone: (from: string) => boolean
  onToggle: (from: string) => void
}) {
  return (
    <>
      <p className="px-4 pb-4 text-[0.9375rem] sm:px-5">
        These spellings differ only by capital letters, accents or spaces, so they are merged
        without asking. Undo any you want to keep as written.
      </p>
      <table className="w-full table-fixed border-t border-border">
        <caption className="sr-only">Merged values</caption>
        <thead className="bg-muted">
          <tr>
            <th scope="col" className={TH}>Before</th>
            <th scope="col" className={TH}>After</th>
            <th scope="col" className={`${TH} w-24 sm:w-28`}>Undo</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(p.params.mapping as Mapping).map(([from, to]) => {
            const undone = isUndone(from)
            return (
              <tr key={from}>
                <td className={`${TD} ${VALUE}`}>{from}</td>
                <td className={`${TD} ${VALUE} ${undone ? '' : AFTER}`}>
                  {undone ? from : to}
                  {undone && <span className="block font-sans text-muted-foreground">Kept as written</span>}
                </td>
                <td className={`${TD} max-sm:px-2`}>
                  <Button
                    variant="outline"
                    className="h-11 w-full px-2"
                    aria-label={`${undone ? 'Redo' : 'Undo'} merge of ${from} into ${to}`}
                    onClick={() => onToggle(from)}
                  >
                    {undone ? 'Redo' : 'Undo'}
                  </Button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </>
  )
}

function MappingEditor({
  mapping,
  onChange,
}: {
  mapping: Record<string, string>
  onChange: (m: Record<string, string>) => void
}) {
  return (
    <div className="space-y-1">
      <p className="text-sm font-medium">Value mapping (from, to)</p>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th scope="col" className="font-medium">From</th>
            <th scope="col" className="font-medium">To</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(mapping).map(([from, to]) => (
            <tr key={from}>
              <td className="py-1 pr-2 font-mono break-all">{from}</td>
              <td className="py-1">
                <Input
                  aria-label={`Replace ${from} with`}
                  value={to}
                  onChange={(e) => onChange({ ...mapping, [from]: e.target.value })}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function EditDialog({
  proposal,
  params,
  onClose,
  onSave,
}: {
  proposal: Proposal
  params: Params
  onClose: () => void
  onSave: (params: Params) => void
}) {
  const [draft, setDraft] = useState<Params>(() => ({ ...params }))
  const set = (k: string, v: unknown) => setDraft((d) => ({ ...d, [k]: v }))
  // An empty, zero or negative k crashes the clean step.
  const badK =
    proposal.editable_params.includes('k') &&
    !(typeof draft.k === 'number' && Number.isFinite(draft.k) && draft.k > 0)
  const dayOptions: [boolean, string][] = [
    [true, 'Day first (31/12/2024)'],
    [false, 'Month first (12/31/2024)'],
  ]
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit: {proposal.title}</DialogTitle>
          <DialogDescription>Saving approves this fix with your changes.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {proposal.editable_params.includes('dayfirst') && (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Date order</legend>
              {dayOptions.map(([val, label]) => (
                <label key={String(val)} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="dayfirst"
                    className="size-4 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    checked={draft.dayfirst === val}
                    onChange={() => set('dayfirst', val)}
                  />
                  {label}
                </label>
              ))}
            </fieldset>
          )}
          {proposal.editable_params.includes('mapping') && (
            <MappingEditor
              mapping={(draft.mapping as Record<string, string>) ?? {}}
              onChange={(m) => set('mapping', m)}
            />
          )}
          {proposal.editable_params.includes('k') && (
            <div className="space-y-1">
              <label htmlFor="param-k" className="text-sm font-medium">
                Outlier sensitivity (k, lower flags more values)
              </label>
              <Input
                id="param-k"
                type="number"
                step="0.1"
                min="0"
                value={String(draft.k ?? '')}
                onChange={(e) => set('k', e.target.value === '' ? '' : Number(e.target.value))}
                aria-invalid={badK}
                aria-describedby={badK ? 'param-k-error' : undefined}
              />
              {badK && (
                <p id="param-k-error" role="alert" className="text-sm text-danger">
                  Enter a number greater than 0.
                </p>
              )}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={badK} onClick={() => onSave(draft)}>Save and approve</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** The words at the end of a list row. `onDark` is the selected row. */
function RowStatus({ p, status, needsYou, onDark }: { p: Proposal; status: Status; needsYou: boolean; onDark: boolean }) {
  const lost = status === 'rejected' ? null : loss(p)
  const word =
    status === 'approved' ? 'Approved'
    : status === 'rejected' ? 'Rejected'
    : needsYou ? 'Needs you'
    : 'Runs unless rejected'
  return (
    <span data-testid="status" className={`text-xs ${onDark ? 'text-card' : lost ? 'text-danger' : 'text-muted-foreground'}`}>
      <span className={needsYou ? `font-semibold ${onDark ? '' : 'text-warning'}` : ''}>{word}</span>
      {lost && `, ${lost}`}
    </span>
  )
}

/** Per the build_plan rules: only suggest-mode proposals need an explicit approval to run. */
const RUN_NOTE: Record<Proposal['mode'], string> = {
  suggest: 'A fix left undecided does not run.',
  auto: 'This fix runs unless you reject it.',
  flag: 'This fix only marks values. It runs unless you reject it.',
}

function FixDetail({
  p,
  heading: Heading,
  status,
  params,
  ambiguous,
  choiceMade,
  onStatus,
  onEdit,
  onChooseDayfirst,
  isUndone,
  onToggleMerge,
}: {
  p: Proposal
  heading: 'h2' | 'h3'
  status: Status
  params: Params
  ambiguous: boolean
  choiceMade: boolean
  onStatus: (s: Status) => void
  onEdit: () => void
  onChooseDayfirst: (dayfirst: boolean) => void
  isUndone: (from: string) => boolean
  onToggleMerge: (from: string) => void
}) {
  const dayfirst = params.dayfirst === true
  const needsChoice = p.rule_id === 'parse_dates' && ambiguous && !choiceMade
  const lost = loss(p)
  return (
    <section aria-label="Selected fix">
      <div className="space-y-2 px-4 pt-5 pb-4 sm:px-5">
        <Heading className="text-[1.1875rem] font-semibold sm:text-2xl">{fixName(p)}</Heading>
        <p className="text-sm text-muted-foreground">
          {p.column === null ? (
            'Whole table'
          ) : (
            <>
              Column <span className="font-mono break-all text-foreground">{p.column}</span>
            </>
          )}
          , {affected(p)} affected, {p.severity} severity
          {p.confidence !== null && `, ${Math.round(p.confidence * 100)}% confidence`}
        </p>
        {lost && (
          <p className="flex items-start gap-2 text-[0.9375rem] font-medium text-danger">
            <AlertTriangle className="mt-1 size-4 shrink-0" aria-hidden="true" />
            Destructive: this fix {lost}.
          </p>
        )}
        <p className="max-w-[40rem] text-[0.9375rem] leading-relaxed">{p.description}</p>
      </div>
      {p.rule_id === 'parse_dates' && 'dayfirst' in params && (
        <div className="space-y-2 border-t border-border px-4 py-4 text-[0.9375rem] sm:px-5">
          {ambiguous && (
            <p>
              These dates could be read two ways (for example 03/04/2024 is either 3 April or 4
              March). Please check the samples and pick the order that is right.
            </p>
          )}
          <p className="font-medium">
            Reading dates as: {dayfirst ? 'Day first (31/12/2024)' : 'Month first (12/31/2024)'}
          </p>
          <div role="group" aria-label="Date order" className="flex flex-wrap gap-2">
            {([true, false] as const).map((val) => (
              <Button
                key={String(val)}
                variant="outline"
                className={`h-11 ${dayfirst === val ? 'border-foreground bg-secondary font-semibold' : ''}`}
                aria-current={dayfirst === val ? 'true' : undefined}
                onClick={() => onChooseDayfirst(val)}
              >
                {val ? 'Day first' : 'Month first'}
              </Button>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">
            Choosing an order approves this fix. The samples below show the original suggestion.
          </p>
        </div>
      )}
      {isAutoMerge(p) ? (
        <AutoMerges p={p} isUndone={isUndone} onToggle={onToggleMerge} />
      ) : (
        <>
          {p.rule_id === 'standardize_categories' ? (
            <MergeTable
              mapping={(params.mapping as Mapping) ?? {}}
              reasons={(p.params.reasons as Mapping) ?? {}}
            />
          ) : (
            <Samples p={p} />
          )}
          <div className="flex flex-wrap items-center gap-2.5 border-t border-border bg-card px-4 py-4 min-[900px]:sticky min-[900px]:bottom-0 sm:px-5">
            <Button
              variant="outline"
              className={`h-11 border-2 border-primary font-semibold text-primary-text max-sm:w-full ${status === 'approved' ? 'bg-accent' : ''}`}
              aria-pressed={status === 'approved'}
              disabled={needsChoice}
              aria-describedby={needsChoice ? 'choose-first' : undefined}
              onClick={() => onStatus(status === 'approved' ? 'undecided' : 'approved')}
            >
              {status === 'approved' && <Check aria-hidden="true" />}
              Approve this fix
            </Button>
            <Button
              variant="outline"
              className={`h-11 font-semibold max-sm:w-full ${status === 'rejected' ? 'border-danger bg-danger-soft text-danger' : ''}`}
              aria-pressed={status === 'rejected'}
              onClick={() => onStatus(status === 'rejected' ? 'undecided' : 'rejected')}
            >
              {status === 'rejected' && <X aria-hidden="true" />}
              Reject this fix
            </Button>
            {p.editable_params.length > 0 && (
              <Button variant="outline" className="h-11 max-sm:w-full" onClick={onEdit}>
                Edit this fix
              </Button>
            )}
            <p className="text-sm text-muted-foreground sm:ml-auto">
              {needsChoice ? (
                <span id="choose-first">Choose day-first or month-first first</span>
              ) : (
                status === 'undecided' && RUN_NOTE[p.mode]
              )}
            </p>
          </div>
          <LeftAloneList items={p.left_alone ?? []} />
        </>
      )}
    </section>
  )
}

export function FixesScreen() {
  const { state, dispatch } = useAppState()
  const wide = useWide()
  const heading = useRef<HTMLHeadingElement>(null)
  const proposals = state.profile?.proposals ?? []
  const [statuses, setStatuses] = useState<Record<string, Status>>(() =>
    initialStatuses(proposals, state.decisions),
  )
  const [edits, setEdits] = useState<Record<string, Params>>(() =>
    Object.fromEntries(state.decisions.edited.map((e) => [e.id, e.params])),
  )
  const [chosen, setChosen] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(state.decisions.edited.map((e) => [e.id, true])),
  )
  const [editing, setEditing] = useState<Proposal | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Saved as they change, so browser Back then Forward does not lose unsent choices.
  const profile = state.profile
  useEffect(() => {
    if (profile) dispatch({ type: 'set_decisions', decisions: buildDecisions(profile.proposals, statuses, edits) })
  }, [profile, statuses, edits, dispatch])

  const paramsOf = (p: Proposal): Params => edits[p.id] ?? p.params
  const isAmbiguous = (p: Proposal) =>
    !!state.profile?.columns.some(
      (c) => c.name === p.column && c.issues.some((i) => i.code === 'ambiguous_dates'),
    )
  const setStatus = (id: string, s: Status) => setStatuses((m) => ({ ...m, [id]: s }))
  const saveEdit = (id: string, params: Params) => {
    setEdits((m) => ({ ...m, [id]: params }))
    setChosen((m) => ({ ...m, [id]: true }))
    setStatus(id, 'approved')
  }
  const approveAllSafe = () => {
    setStatuses((m) => {
      const next = { ...m }
      for (const p of proposals) if (isSafe(p, isAmbiguous(p)) && next[p.id] !== 'rejected') next[p.id] = 'approved'
      return next
    })
    // The button goes away with the last safe fix, so focus moves to the new count.
    heading.current?.focus({ preventScroll: true })
  }

  const count = (s: Status) => proposals.filter((p) => statuses[p.id] === s).length

  // Automatic merges: undoing removes one value from the mapping; undoing all rejects the fix.
  const currentMapping = (p: Proposal): Mapping =>
    statuses[p.id] === 'rejected' ? {} : ((paramsOf(p).mapping as Mapping) ?? {})
  const isUndone = (p: Proposal, from: string) => !(from in currentMapping(p))
  const toggleMerge = (p: Proposal, from: string) => {
    const original = p.params.mapping as Mapping
    const next = { ...currentMapping(p) }
    if (from in next) delete next[from]
    else next[from] = original[from]
    const size = Object.keys(next).length
    const full = size === Object.keys(original).length
    setEdits((m) => {
      const rest = { ...m }
      delete rest[p.id]
      return size === 0 || full ? rest : { ...rest, [p.id]: { ...p.params, mapping: next } }
    })
    setStatus(p.id, size === 0 ? 'rejected' : 'approved')
  }

  // Undecided and not safely automatic: the user has to look at it.
  const needs = (p: Proposal) =>
    statuses[p.id] === 'undecided' &&
    (p.mode !== 'auto' ||
      p.is_destructive ||
      (p.rule_id === 'parse_dates' && isAmbiguous(p) && !chosen[p.id]))

  // Fixed on arrival: rows must not move while the user works through them.
  const [groups] = useState(() => {
    const needsFirst = (a: Proposal, b: Proposal) => Number(needs(b)) - Number(needs(a))
    const names = [...new Set(proposals.map((p) => p.column))]
    return names
      .map((name) => ({ name, items: proposals.filter((p) => p.column === name).sort(needsFirst) }))
      .sort(
        (a, b) =>
          Number(b.items.some(needs)) - Number(a.items.some(needs)) ||
          Number(a.name === null) - Number(b.name === null),
      )
  })
  const [selectedId, setSelectedId] = useState<string | null>(groups[0]?.items[0].id ?? null)
  // Side by side there is always a detail; in one column the open row can be closed again.
  const selected =
    proposals.find((p) => p.id === selectedId) ?? (wide ? groups[0]?.items[0] : undefined)
  const pick = (id: string, row: HTMLElement) => {
    if (wide) return setSelectedId(id)
    setSelectedId(selected?.id === id ? null : id)
    // The detail that closes above can push the tapped row off the screen.
    requestAnimationFrame(() => row.scrollIntoView?.({ block: 'nearest' }))
  }

  const waiting = proposals.filter(needs).length
  const restSafe = proposals
    .filter((p) => !needs(p))
    .every((p) => p.mode === 'auto' && statuses[p.id] === 'approved')

  const safeLeft = proposals.some((p) => statuses[p.id] === 'undecided' && isSafe(p, isAmbiguous(p)))

  async function start() {
    if (!state.datasetId) return
    const decisions = buildDecisions(proposals, statuses, edits)
    setBusy(true)
    setError(null)
    dispatch({ type: 'set_decisions', decisions })
    try {
      const { job_id } = await startClean(state.datasetId, decisions)
      dispatch({ type: 'job_started', jobId: job_id })
      dispatch({ type: 'goto', step: 3 })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.')
      setBusy(false)
    }
  }

  const detail = selected && (
    <FixDetail
      key={selected.id}
      p={selected}
      heading={wide ? 'h2' : 'h3'}
      status={statuses[selected.id]}
      params={paramsOf(selected)}
      ambiguous={isAmbiguous(selected)}
      choiceMade={!!chosen[selected.id]}
      onStatus={(s) => setStatus(selected.id, s)}
      onEdit={() => setEditing(selected)}
      onChooseDayfirst={(dayfirst) => saveEdit(selected.id, { ...paramsOf(selected), dayfirst })}
      isUndone={(from) => isUndone(selected, from)}
      onToggleMerge={(from) => toggleMerge(selected, from)}
    />
  )

  return (
    <section aria-labelledby="fixes-heading" className="space-y-6">
      <div className="space-y-1.5">
        <h1
          id="fixes-heading"
          ref={heading}
          tabIndex={-1}
          className="text-2xl font-semibold outline-none sm:text-3xl"
        >
          {waiting === 0 ? 'No fixes need' : `${plural(waiting)} ${waiting === 1 ? 'needs' : 'need'}`} your decision
        </h1>
        <p className="text-[0.9375rem] text-muted-foreground">
          {waiting < proposals.length &&
            (restSafe
              ? waiting === 0 ? 'All of them are already approved. ' : 'The rest are already approved. '
              : 'The rest need nothing more from you. ')}
          Your original file is never changed.
        </p>
        {proposals.length > 0 && (
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {count('approved')} approved, {count('rejected')} rejected, {count('undecided')} undecided
          </p>
        )}
      </div>

      {proposals.length === 0 ? (
        <p className="rounded-md border border-border bg-card p-6 text-muted-foreground">
          No fixes were suggested for this file.
        </p>
      ) : (
        <div className="grid items-start gap-6 min-[900px]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <section
            aria-label="Fixes by column"
            className="min-w-0 overflow-hidden rounded-md border border-border bg-card [&>div:last-child>ul>li:last-child]:border-b-0"
          >
            {groups.map((g, i) => (
              <div key={g.name ?? ' table'}>
                <h2
                  id={`fix-group-${i}`}
                  className={`border-b border-border bg-muted px-3.5 py-2 text-xs break-all ${
                    g.name === null ? 'font-semibold' : 'font-mono font-medium tracking-normal'
                  }`}
                >
                  {g.name ?? 'Whole table'}
                </h2>
                <ul aria-labelledby={`fix-group-${i}`}>
                  {g.items.map((p) => {
                    const on = p.id === selected?.id
                    return (
                      <li key={p.id} className="border-b border-border">
                        <button
                          type="button"
                          aria-current={on ? 'true' : undefined}
                          aria-expanded={wide ? undefined : on}
                          onClick={(e) => pick(p.id, e.currentTarget)}
                          className={`flex min-h-12 w-full cursor-pointer flex-wrap content-center items-baseline gap-x-3 gap-y-0.5 px-3.5 py-2.5 text-left text-[0.9375rem] focus-visible:-outline-offset-4 ${
                            on ? 'bg-foreground font-semibold text-card focus-visible:outline-card' : 'hover:bg-secondary'
                          }`}
                        >
                          <span className="min-w-0 flex-1 basis-40">{fixName(p)}</span>{' '}
                          <RowStatus p={p} status={statuses[p.id]} needsYou={needs(p)} onDark={on} />
                        </button>
                        {on && !wide && detail}
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </section>
          {/* 20rem is the page header, the heading and the footer bar, so Approve and Reject stay in view. */}
          {wide && (
            <div className="sticky top-4 max-h-[max(24rem,calc(100dvh-20rem))] min-w-0 overflow-y-auto rounded-md border border-border-strong bg-card">
              {detail}
            </div>
          )}
        </div>
      )}

      <div className="app-action-bar max-sm:static">
        {error && (
          <FocusedAlert className="mb-3 rounded-lg border border-danger/30 bg-danger-soft p-3 text-sm text-danger">
            {error}
          </FocusedAlert>
        )}
        <div className="flex flex-wrap items-center gap-3 max-sm:flex-col-reverse max-sm:items-stretch">
          <Button variant="outline" className="h-11 sm:mr-auto" onClick={() => dispatch({ type: 'goto', step: 1 })}>
            Back to profile
          </Button>
          {safeLeft && (
            <>
              <p id="safe-desc" className="max-w-md text-sm text-muted-foreground min-[900px]:text-right">
                Safe leaves out category merges, name capitals, ambiguous dates, destructive and
                flag-only fixes, which need an explicit choice.
              </p>
              <Button variant="outline" className="h-11" onClick={approveAllSafe} aria-describedby="safe-desc">
                Approve all safe fixes
              </Button>
            </>
          )}
          {state.jobRunning && (
            <p className="text-sm text-muted-foreground">A job is still running. Wait for it to finish.</p>
          )}
          <Button onClick={start} disabled={busy || state.jobRunning} className="h-11 min-w-36 font-semibold">
            {busy ? 'Starting…' : 'Start cleaning'}
          </Button>
        </div>
      </div>

      {editing && (
        <EditDialog
          proposal={editing}
          params={paramsOf(editing)}
          onClose={() => setEditing(null)}
          onSave={(params) => {
            saveEdit(editing.id, params)
            setEditing(null)
          }}
        />
      )}
    </section>
  )
}
