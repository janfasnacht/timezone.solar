import { describe, it, expect } from 'vitest'
import { getHeadCities } from './city-table'
import { readQuery } from './read-query'

const AT_THREE = { type: 'absolute', hour: 15, minute: 0 }
const NOW = { type: 'now' }

/**
 * Ordinary questions, each asked about the 1,000 largest cities. A name that
 * holds a day, a time or a filler word is the one a change to the parser breaks,
 * and nobody thinks of it when writing a case by hand.
 */
describe('an ordinary question about any large city', () => {
  const cities = [...new Set([...getHeadCities()].sort((a, b) => b.pop - a.pop).slice(0, 1000).map((row) => row.city))]

  it.each([
    ['X', null, 'X', NOW],
    ['X time', null, 'X', NOW],
    ['time in X', null, 'X', NOW],
    ['what time is it in X', null, 'X', NOW],
    ['3pm X', 'X', null, AT_THREE],
    ['X at 3pm', 'X', null, AT_THREE],
    ['friday 3pm in X', 'X', null, AT_THREE],
    ['3pm my time in X', null, 'X', AT_THREE],
    ['what time is it in X at 3pm', null, 'X', AT_THREE],
    ['X to Zurich', 'X', 'Zurich', NOW],
    ['X in Zurich', 'X', 'Zurich', NOW],
    ['3pm X to Zurich', 'X', 'Zurich', AT_THREE],
    ['3pm Zurich to X', 'Zurich', 'X', AT_THREE],
    ['3pm tomorrow X to Zurich', 'X', 'Zurich', AT_THREE],
    ['difference between X and Zurich', 'X', 'Zurich', NOW],
    ['if it is 3pm in X what time is it in Zurich', 'X', 'Zurich', AT_THREE],
    ['what time is it in Zurich when it is 3pm in X', 'X', 'Zurich', AT_THREE],
  ])('%s', (question, source, target, time) => {
    const day = /tomorrow/.exec(question)?.[0] ?? (question.startsWith('friday') ? { type: 'day-of-week', day: 'friday', anchor: 'bare' } : null)
    const misread = cities.filter((city) => {
      const name = (place: string | null) => place && place.replace('X', city)
      const { parsed } = readQuery(question.replace('X', city))
      return !parsed || parsed.sourceLocation !== name(source) || parsed.targetLocation !== name(target)
        || JSON.stringify([parsed.time, parsed.dateModifier]) !== JSON.stringify([time, day])
    })
    expect(misread).toEqual([])
  })
})
