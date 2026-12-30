import { expect, it } from 'vitest'
import { rowSummary } from './rowSummary'

it('joins the non-empty values of a removed row', () => {
  expect(rowSummary('{"id": "A1", "name": null, "n": 3, "note": ""}')).toBe('A1 · 3')
})
it('says when every cell is empty', () => {
  expect(rowSummary('{"a": null, "b": ""}')).toBe('Every cell empty')
})
it('leaves ordinary values alone', () => {
  for (const v of [null, '', 'plain', '{not json', '[1]', '"x"']) expect(rowSummary(v)).toBeNull()
})
