/// <reference types="node" />
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Landing } from './Landing'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

function mockMatchMedia(matches: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches, media: q, addEventListener() {}, removeEventListener() {} }))
}
function mockIO() {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      cb: (e: { isIntersecting: boolean }[]) => void
      constructor(cb: (e: { isIntersecting: boolean }[]) => void) { this.cb = cb }
      observe() { this.cb([{ isIntersecting: true }]) }
      disconnect() {}
    },
  )
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// one act per step: each step's timer is scheduled by an effect after the previous render
const run = () => { for (let i = 0; i < 10; i++) act(() => { vi.advanceTimersByTime(280) }) }

const css = readFileSync(resolve(__dirname, 'landing.css'), 'utf8')

describe('Landing', () => {
  it('shows the cleaned end state immediately under reduced motion', () => {
    mockMatchMedia(true)
    render(<Landing onFile={() => {}} />)
    expect(screen.getByText('0 issues')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Clean your file' })).toBeTruthy()
    expect(screen.queryByText('N/A')).toBeNull()
  })

  it('cleans step by step once scene 2 is in view', () => {
    mockMatchMedia(false)
    mockIO()
    render(<Landing onFile={() => {}} />)
    expect(screen.getByText('N/A')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Clean your file' })).toBeTruthy()
    run()
    expect(screen.getByText('0 issues')).toBeTruthy()
    expect(screen.queryByText('N/A')).toBeNull()
  })

  it('opens the file panel from the CTA', () => {
    mockMatchMedia(true)
    render(<Landing onFile={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Clean your file' }))
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Choose your file' }))
    expect(screen.getByRole('button', { name: 'Browse files' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Sales orders (CSV)' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Customers (Excel)' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'HR survey (CSV)' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Back to the demo' }))
    expect(screen.getByText('0 issues')).toBeTruthy()
  })

  it('passes a sample file to onFile, or shows an error', async () => {
    mockMatchMedia(true)
    vi.useRealTimers()
    const onFile = vi.fn()
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: true, blob: async () => new Blob(['a,b']) })
    vi.stubGlobal('fetch', fetchMock)
    render(<Landing onFile={onFile} />)
    fireEvent.click(screen.getByRole('button', { name: 'Clean your file' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sales orders (CSV)' }))
    await waitFor(() => expect(onFile).toHaveBeenCalledTimes(1))
    expect(onFile.mock.calls[0][0].name).toBe('sales_orders_messy.csv')
    fetchMock.mockResolvedValueOnce({ ok: false })
    fireEvent.click(screen.getByRole('button', { name: 'Customers (Excel)' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Could not load the sample file.')
    expect(onFile).toHaveBeenCalledTimes(1)
  })

  it('replays from the messy state', () => {
    mockMatchMedia(false)
    mockIO()
    render(<Landing onFile={() => {}} />)
    run()
    fireEvent.click(screen.getByRole('button', { name: 'Replay' }))
    expect(screen.getByText('N/A')).toBeTruthy()
    run()
    expect(screen.getByText('0 issues')).toBeTruthy()
    expect(screen.queryByText('N/A')).toBeNull()
  })

  it('has a CSS selector for every etl- class it renders', () => {
    const used = new Set<string>()
    const collect = (c: HTMLElement) =>
      c.querySelectorAll('[class]').forEach((el) => el.classList.forEach((k) => k.startsWith('etl-') && used.add(k)))
    mockMatchMedia(false)
    vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} })
    const messy = render(<Landing onFile={() => {}} />)
    collect(messy.container)
    messy.unmount()
    mockMatchMedia(true)
    const end = render(<Landing onFile={() => {}} />)
    collect(end.container)
    fireEvent.click(screen.getByRole('button', { name: 'Clean your file' }))
    collect(end.container)
    expect(used.size).toBeGreaterThan(10)
    for (const k of used) expect(css, k).toMatch(new RegExp(String.raw`\.${k}(?![\w-])`))
  })
})
