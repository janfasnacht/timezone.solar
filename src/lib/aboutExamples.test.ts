import { describe, it, expect } from 'vitest'
import { loadPlacesFor, readQuery } from '@/engine/read-query'
import { resolveLocation } from '@/engine/resolver'
import { ABOUT_EXAMPLES } from './aboutExamples'

describe('the examples on the About page', () => {
  it.each(ABOUT_EXAMPLES.flat())('%s gets an answer', async (query) => {
    await loadPlacesFor(query)
    const { parsed } = readQuery(query)
    expect(parsed).not.toBeNull()
    for (const name of [parsed!.sourceLocation, parsed!.targetLocation]) {
      if (name === null) continue
      const place = resolveLocation(name)?.primary
      expect(place, name).toBeDefined()
      expect(place!.resolveMethod, name).not.toBe('fuzzy')
    }
  })
})
