import { createContext, useContext, useEffect, useReducer, useRef, type Dispatch, type ReactNode } from 'react'
import { buildSearch, parseUrl } from '@/lib/urlState'
import type { Decisions, ProfileResponse, ResultsResponse, UploadResponse } from '@/api/types'

export const STEPS = [
  'Choose file',
  'Profile',
  'Suggested fixes',
  'Cleaning',
  'Your clean file',
] as const

export interface AppState {
  step: number // 0-based index into STEPS
  datasetId: string | null
  upload: UploadResponse | null
  profile: ProfileResponse | null
  decisions: Decisions
  jobId: string | null
  jobRunning: boolean
  sheet: string | null
  headerRow: number
  results: ResultsResponse | null
  cancelled: boolean // Choose file takes focus after Cancel
}

export type Action =
  | { type: 'goto'; step: number }
  | { type: 'uploaded'; upload: UploadResponse }
  | { type: 'profile_loaded'; profile: ProfileResponse }
  | { type: 'set_decisions'; decisions: Decisions }
  | { type: 'job_started'; jobId: string; sheet?: string | null; headerRow?: number }
  | { type: 'job_finished' }
  | { type: 'results_loaded'; results: ResultsResponse }
  | { type: 'reset' }
  | { type: 'cancel' }
  | { type: 'popstate'; search: string }

export const emptyDecisions: Decisions = { approved: [], rejected: [], edited: [] }

export const initialState: AppState = {
  step: 0,
  datasetId: null,
  upload: null,
  profile: null,
  decisions: emptyDecisions,
  jobId: null,
  jobRunning: false,
  sheet: null,
  headerRow: 0,
  results: null,
  cancelled: false,
}

export function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'goto':
      return { ...state, step: Math.max(0, Math.min(STEPS.length - 1, action.step)) }
    case 'uploaded':
      return { ...initialState, step: 1, datasetId: action.upload.dataset_id, upload: action.upload }
    case 'profile_loaded':
      return { ...state, profile: action.profile, decisions: emptyDecisions, results: null }
    case 'set_decisions':
      return { ...state, decisions: action.decisions }
    case 'job_started':
      return {
        ...state,
        jobId: action.jobId,
        jobRunning: true,
        sheet: action.sheet === undefined ? state.sheet : action.sheet,
        headerRow: action.headerRow ?? state.headerRow,
      }
    case 'job_finished':
      return { ...state, jobRunning: false }
    case 'results_loaded':
      return { ...state, results: action.results }
    case 'reset':
      return initialState
    case 'cancel':
      return { ...initialState, cancelled: true }
    case 'popstate': {
      // A running job keeps its own screen; the listener puts its URL back.
      if (state.jobRunning) return state
      const u = parseUrl(action.search)
      if (!u) return { ...state, step: 0 }
      if (u.datasetId !== state.datasetId) return initFromUrl(action.search)
      return { ...state, step: u.step === 3 ? 2 : u.step }
    }
  }
}

/** Screen changes get a history entry. Cleaning is replaced so Back never lands on a finished job. */
export function historyMode(from: number, to: number): 'push' | 'replace' {
  return from !== to && from !== 3 ? 'push' : 'replace'
}

function writeUrl(state: AppState, mode: 'push' | 'replace') {
  const search = buildSearch(state)
  if (search === window.location.search) return
  const { pathname, hash } = window.location
  window.history[`${mode}State`](null, '', `${pathname}${search}${hash}`)
}

/** Rebuilds the state from `?d=&j=&s=` so a reload or reopened link picks up where it was. */
export function initFromUrl(search: string): AppState {
  const u = parseUrl(search)
  if (!u) return initialState
  const step = u.step === 3 && !u.jobId ? 2 : u.step
  const jobRunning = !!u.jobId && (step === 1 || step === 3)
  return { ...initialState, step, datasetId: u.datasetId, jobId: u.jobId, jobRunning }
}

const Ctx = createContext<{ state: AppState; dispatch: Dispatch<Action> } | null>(null)

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, window.location.search, initFromUrl)
  const shownStep = useRef(state.step)
  const { step, datasetId, jobId } = state
  useEffect(() => {
    writeUrl(state, historyMode(shownStep.current, step))
    shownStep.current = step
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only these three make up the URL
  }, [step, datasetId, jobId])
  useEffect(() => {
    const onPop = () => {
      const { search } = window.location
      // Hash-only changes (the skip link) also fire popstate.
      if (search === buildSearch(state)) return
      const next = reducer(state, { type: 'popstate', search })
      // Written here so the effect above sees no change and never pushes on Back or Forward.
      // A refused Back (running job) pushes the job's entry again: replacing would overwrite the
      // screen the user went back to, and the only Forward entry lost is that same job entry.
      writeUrl(next, next === state ? 'push' : 'replace')
      shownStep.current = next.step
      dispatch({ type: 'popstate', search })
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [state])
  return <Ctx.Provider value={{ state, dispatch }}>{children}</Ctx.Provider>
}

export function useAppState() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useAppState must be used inside AppStateProvider')
  return ctx
}

