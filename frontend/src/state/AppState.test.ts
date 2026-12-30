import { describe, expect, it } from 'vitest'
import type { UploadResponse } from '@/api/types'
import { historyMode, initFromUrl, initialState, reducer, type AppState } from './AppState'

const upload: UploadResponse = {
  dataset_id: 'd1',
  filename: 'a.csv',
  file_type: 'csv',
  size_bytes: 10,
  expires_at: '2026-11-12T00:00:00Z',
  sheets: [],
}

describe('app reducer', () => {
  it('moves to Profile after upload', () => {
    const s = reducer(initialState, { type: 'uploaded', upload })
    expect(s.step).toBe(1)
    expect(s.datasetId).toBe('d1')
  })

  it('clamps step navigation', () => {
    expect(reducer(initialState, { type: 'goto', step: -3 }).step).toBe(0)
    expect(reducer(initialState, { type: 'goto', step: 99 }).step).toBe(4)
  })

  it('job_started sets jobRunning and job_finished clears it', () => {
    const s = reducer(initialState, { type: 'job_started', jobId: 'j1' })
    expect(s.jobRunning).toBe(true)
    expect(reducer(s, { type: 'job_finished' }).jobRunning).toBe(false)
    expect(reducer(s, { type: 'reset' }).jobRunning).toBe(false)
  })

  it('resets', () => {
    const s = reducer(reducer(initialState, { type: 'uploaded', upload }), { type: 'reset' })
    expect(s).toEqual(initialState)
})
  it('restores a running clean job from the URL', () => {
    const s = initFromUrl('?d=d1&j=j9&s=processing')
    expect(s).toMatchObject({ step: 3, datasetId: 'd1', jobId: 'j9', jobRunning: true })
  })

  it('restores a running profile job, and later screens without a running job', () => {
    expect(initFromUrl('?d=d1&j=j1&s=profile').jobRunning).toBe(true)
    expect(initFromUrl('?d=d1&j=j1&s=results')).toMatchObject({ step: 4, jobRunning: false })
  })

  it('opens an old Downloads link on the results step', () => {
    expect(initFromUrl('?d=d1&j=j1&s=downloads')).toMatchObject({ step: 4, datasetId: 'd1', jobRunning: false })
  })

  it('falls back to Suggested fixes when Cleaning has no job id', () => {
    expect(initFromUrl('?d=d1&s=processing').step).toBe(2)
  })

  it('starts fresh without usable URL ids', () => {
    expect(initFromUrl('')).toEqual(initialState)
  })
})

describe('browser Back and Forward', () => {
  const kept = {
    ...initialState,
    step: 2,
    datasetId: 'd1',
    upload,
    jobId: 'j1',
    decisions: { approved: ['a'], rejected: [], edited: [] },
  }
  const pop = (state: AppState, search: string) => reducer(state, { type: 'popstate', search })

  it('changes only the step for the same dataset', () => {
    expect(pop(kept, '?d=d1&j=j1&s=profile')).toEqual({ ...kept, step: 1 })
    expect(pop(kept, '')).toEqual({ ...kept, step: 0 })
  })

  it('does not open Cleaning without a running job', () => {
    expect(pop(kept, '?d=d1&j=j1&s=processing').step).toBe(2)
  })

  it('stays put while a job is running', () => {
    const running = { ...kept, step: 3, jobRunning: true }
    expect(pop(running, '?d=d1&s=fixes')).toBe(running)
  })

  it('restores from the URL for another dataset', () => {
    expect(pop(kept, '?d=d2&s=fixes')).toEqual(initFromUrl('?d=d2&s=fixes'))
  })

  it('pushes on a step change, except when leaving Cleaning', () => {
    expect(historyMode(1, 2)).toBe('push')
    expect(historyMode(2, 2)).toBe('replace')
    expect(historyMode(3, 4)).toBe('replace')
  })
})
