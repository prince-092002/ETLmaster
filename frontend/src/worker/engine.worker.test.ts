import { describe, expect, it, vi } from 'vitest'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { callPython, PACKAGE_URL, PIP_PACKAGES, type Py, PYODIDE_URL } from './engine.worker'

describe('callPython', () => {
  it('keeps the upload bytes out of the JSON sent to Python', () => {
    const call = vi.fn(() => '{"ok":true,"result":{}}')
    const writeFile = vi.fn()
    const py = { FS: { writeFile }, globals: { get: () => call } } as unknown as Py
    callPython(py, 'upload', { name: 'a.csv', data: new Uint8Array([1, 2, 3]) }, () => {})
    expect(writeFile).toHaveBeenCalledWith('/tmp/in.bin', new Uint8Array([1, 2, 3]))
    expect(JSON.parse((call.mock.calls[0] as unknown as string[])[1])).toEqual({ name: 'a.csv' })
  })
})

describe('Pyodide files', () => {
  it('the build copies every core file to the path the worker loads from, on this site', () => {
    execFileSync('node', ['scripts/copy-pyodide.mjs'])
    const url = new URL(PYODIDE_URL)
    expect(url.origin).toBe(self.location.origin)
    for (const f of ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json'])
      expect(existsSync(`public${url.pathname}${f}`), f).toBe(true)
  })

  it('the page policy allows no script from another host, but does allow fetching the package wheels', () => {
    const csp: string = JSON.parse(readFileSync('../vercel.json', 'utf8')).headers[0].headers[0].value
    const directive = (name: string) => csp.split('; ').find((d) => d.startsWith(name))
    expect(directive('script-src')).toBe("script-src 'self' 'wasm-unsafe-eval'")
    expect(directive('connect-src')).toContain(new URL(PACKAGE_URL).origin)
  })
})

describe('PIP_PACKAGES', () => {
  it('pins every package to an exact version', () => {
    expect(PIP_PACKAGES.length).toBeGreaterThan(0)
    for (const name of PIP_PACKAGES) expect(name).toMatch(/^[\w-]+==\d+(\.\d+)*$/)
  })
})
