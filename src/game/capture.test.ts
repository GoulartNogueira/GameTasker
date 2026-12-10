import { describe, expect, it } from 'vitest'
import { parseCapture, wordAt } from './capture.ts'

const today = '2026-12-07' // Monday

describe('parseCapture', () => {
  it('parses all shortcuts in any order', () => {
    const c = parseCapture('Pagar conta de água hoje #financeiro @casa p1 @contas grande', today)
    expect(c).toMatchObject({ title: 'Pagar conta de água', day: today, project: 'financeiro', tags: ['casa', 'contas'], priority: 1, size: 'L' })
  })

  it('is accent- and case-insensitive for words', () => {
    expect(parseCapture('Ligar Amanhã', today).day).toBe('2026-12-08')
    expect(parseCapture('x amanha P2 Pequeno', today)).toMatchObject({ day: '2026-12-08', priority: 2, size: 'S' })
  })

  it('weekdays resolve to the next occurrence, never today', () => {
    expect(parseCapture('x monday', today).day).toBe('2026-12-14')
    expect(parseCapture('x quarta-feira', today).day).toBe('2026-12-09')
    expect(parseCapture('x sábado', today).day).toBe('2026-12-12')
  })

  it('dd/mm picks the next such date; past full dates are text', () => {
    expect(parseCapture('x 24/12', today).day).toBe('2026-12-24')
    expect(parseCapture('x 01/03', today).day).toBe('2027-03-01')
    expect(parseCapture('x 31/02', today).day).toBeUndefined()
    expect(parseCapture('x 01/01/2026', today)).toMatchObject({ day: undefined, title: 'x 01/01/2026' })
  })

  it('matches whole words only', () => {
    expect(parseCapture('Hojeee e grandeza p10 email@x.com', today)).toMatchObject({ day: undefined, size: undefined, priority: undefined, tags: [], title: 'Hojeee e grandeza p10 email@x.com' })
  })

  it('last single-value match wins; earlier stays in the title', () => {
    expect(parseCapture('hoje x amanhã', today)).toMatchObject({ day: '2026-12-08', title: 'hoje x' })
    expect(parseCapture('a #one #two', today)).toMatchObject({ project: 'two', title: 'a #one' })
  })

  it('dedupes tags', () => {
    expect(parseCapture('a @x @x', today).tags).toEqual(['x'])
  })

  it('dismissed matches stay as text', () => {
    const c = parseCapture('Segunda via da conta', today, new Set(['day:segunda']))
    expect(c).toMatchObject({ day: undefined, title: 'Segunda via da conta', tokens: [] })
  })

  it('reports token spans', () => {
    const t = parseCapture('ab hoje', today).tokens
    expect(t).toEqual([{ kind: 'day', start: 3, end: 7, value: today, key: 'day:hoje' }])
  })
})

describe('wordAt', () => {
  it('finds the #/@ word under the caret', () => {
    expect(wordAt('Pagar #fin', 10)).toEqual({ kind: 'project', start: 6, end: 10, query: 'fin' })
    expect(wordAt('a @ b', 3)).toEqual({ kind: 'tag', start: 2, end: 3, query: '' })
    expect(wordAt('a @ca b', 4)).toMatchObject({ query: 'ca', end: 5 })
    expect(wordAt('Pagar conta', 5)).toBeNull()
  })
})
