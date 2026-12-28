import { describe, it, expect } from 'vitest'
import { replacePlace } from './replacePlace'

describe('replacePlace', () => {
  it('keeps the rest of the query as typed', () => {
    expect(replacePlace('3pm portland to London tomorrow', 'source', ['portland'], 'Portland Maine'))
      .toBe('3pm Portland Maine to London tomorrow')
    expect(replacePlace('in 2 hours in Portland?', 'target', ['Portland'], 'Portland Maine'))
      .toBe('in 2 hours in Portland Maine?')
  })

  it('tells the two sides apart when both have the same name', () => {
    expect(replacePlace('portland to portland', 'source', ['portland'], 'Portland Maine'))
      .toBe('Portland Maine to portland')
    expect(replacePlace('portland to portland', 'target', ['portland'], 'Portland Maine'))
      .toBe('portland to Portland Maine')
  })

  it('does not match inside another word', () => {
    expect(replacePlace('yorkton to york', 'source', ['york'], 'York Pennsylvania')).toBe('yorkton to York Pennsylvania')
  })

  it('falls back to the name a swap writes', () => {
    expect(replacePlace('10:00 Portland to New York', 'source', ['pdx', 'Portland'], 'Portland Maine'))
      .toBe('10:00 Portland Maine to New York')
    expect(replacePlace('tokyo', 'target', ['portland'], 'Portland Maine')).toBeNull()
  })
})
