/// <reference types="node" />
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ruleName } from '@/lib/ruleNames'
import { Landing } from './Landing'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const css = readFileSync(resolve(__dirname, 'landing.css'), 'utf8')
const NOTE = 'Files are deleted after 24 hours. Do not upload sensitive data.'
const hero = () => within(screen.getByRole('region', { name: 'Fix messy spreadsheets.' }))
const stubSample = () => {
  const fetchMock = vi.fn().mockResolvedValueOnce({ ok: true, blob: async () => new Blob(['a,b']) })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('Landing', () => {
  it('counts exactly the mended cells it renders, each read as was / now', () => {
    render(<Landing onFile={() => {}} />)
    const sheet = hero().getByRole('table')
    const struck = sheet.querySelectorAll('s')
    expect(struck.length).toBeGreaterThan(0)
    expect(hero().getByText(`${struck.length} cells mended`)).toBeTruthy()
    for (const s of struck) expect(s.parentElement!.textContent).toMatch(/^was .+, now .+$/)
  })

  it('lists the ten fixes by their shared names, with who decides', () => {
    render(<Landing onFile={() => {}} />)
    const table = within(screen.getByRole('region', { name: 'The ten fixes, and who decides' }))
    expect(table.getAllByRole('rowheader')).toHaveLength(10)
    const row = (id: string) => table.getByRole('rowheader', { name: ruleName(id) }).parentElement!.textContent
    expect(row('standardize_categories')).toMatch(/Asks you/)
    expect(row('flag_outliers')).toMatch(/changes nothing/)
    for (const id of ['drop_empty_rows_and_columns', 'remove_exact_duplicate_rows'])
      expect(row(id)).toMatch(/Applied for you; you can reject it/)
  })

  it('opens the file panel from the CTA', () => {
    render(<Landing onFile={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Clean your file' }))
    expect(screen.getByRole('button', { name: 'Browse files' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Sales orders (CSV)' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Customers (Excel)' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'HR survey (CSV)' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Back to the demo' }))
    expect(screen.getByText(/cells mended/)).toBeTruthy()
  })

  it('passes a sample file to onFile, or shows an error', async () => {
    const onFile = vi.fn()
    const fetchMock = stubSample()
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

  it('shows the 24-hour note and makes no local-file promise in server mode', () => {
    render(<Landing onFile={() => {}} />)
    expect(hero().getByText(NOTE)).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/stays on your computer|never uploaded|inside your browser|20 MB/)
    expect(screen.queryByRole('link', { name: 'Read the privacy page' })).toBeNull()
  })

  it('promises the file stays with you only when cleaning runs in the browser', () => {
    vi.stubEnv('VITE_ENGINE', 'browser')
    render(<Landing onFile={() => {}} />)
    expect(hero().getByText(/Your file stays on your computer\./)).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Your file is never uploaded' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Read the privacy page' }).getAttribute('href')).toBe('/privacy.html')
    expect(document.body.textContent).not.toContain(NOTE)
  })

  it('opens the file picker from the hero and band buttons and focuses it, also when already open', () => {
    vi.stubEnv('VITE_ENGINE', 'browser')
    render(<Landing onFile={() => {}} />)
    const [cta, band] = screen.getAllByRole('button', { name: 'Clean your file' })
    fireEvent.click(cta)
    const heading = screen.getByRole('heading', { name: 'Choose your file' })
    expect(document.activeElement).toBe(heading)
    band.focus()
    fireEvent.click(band)
    expect(document.activeElement).toBe(heading)
  })

  it('loads the first sample from the hero, or shows the error there', async () => {
    const onFile = vi.fn()
    const fetchMock = stubSample()
    render(<Landing onFile={onFile} />)
    fireEvent.click(hero().getByRole('button', { name: 'Try a sample file' }))
    await waitFor(() => expect(onFile).toHaveBeenCalledTimes(1))
    expect(onFile.mock.calls[0][0].name).toBe('sales_orders_messy.csv')
    fetchMock.mockResolvedValueOnce({ ok: false })
    fireEvent.click(hero().getByRole('button', { name: 'Try a sample file' }))
    expect((await hero().findByRole('alert')).textContent).toBe('Could not load the sample file.')
  })

  it('follows in-page links without touching the hash that App routes on', () => {
    render(<Landing onFile={() => {}} />)
    for (const [name, id] of [['The ten fixes', 'fixes'], ['How it works', 'how'], ['Privacy', 'privacy']]) {
      expect(fireEvent.click(screen.getByRole('link', { name }))).toBe(false) // default prevented
      expect(document.activeElement?.id).toBe(id)
    }
    expect(window.location.hash).toBe('')
  })

  it('has a CSS selector for every etl- class it renders', () => {
    const used = new Set<string>()
    const collect = (c: HTMLElement) =>
      c.querySelectorAll('[class]').forEach((el) => el.classList.forEach((k) => k.startsWith('etl-') && used.add(k)))
    for (const engine of ['server', 'browser']) {
      vi.stubEnv('VITE_ENGINE', engine)
      const view = render(<Landing onFile={() => {}} />)
      collect(view.container)
      fireEvent.click(screen.getAllByRole('button', { name: 'Clean your file' })[0])
      collect(view.container)
      view.unmount()
    }
    expect(used.size).toBeGreaterThan(10)
    for (const k of used) expect(css, k).toMatch(new RegExp(String.raw`\.${k}(?![\w-])`))
  })
})
