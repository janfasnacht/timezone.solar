import { describe, it, expect, beforeAll } from 'vitest'
import { DateTime } from 'luxon'
import { getHeadCities, getNameIndex, loadNames } from './city-table'
import { getAllEntities } from './entities'
import { countryLabel } from './countries'
import { loadPlaceChoices, placeChoices, suggestPlace } from './place-choices'
import { placeLabel } from './place-label'
import { loadPlacesFor, readQuery } from './read-query'
import { resolveLocation } from './resolver'

const JANUARY = DateTime.fromISO('2026-01-15T12:00:00Z')
const JULY = DateTime.fromISO('2026-07-15T12:00:00Z')

function menu(name: string, at = JANUARY) {
  return placeChoices(resolveLocation(name)!.primary, at).map((c) => (c.current ? `* ${c.label}` : c.label))
}

function label(name: string) {
  const ref = resolveLocation(name)!.primary
  return placeLabel({ ...ref, city: ref.displayName })
}

describe('place labels', () => {
  it.each([
    ['tokyo', 'Tokyo, Japan'],
    // The state or province only where the name is shared, and never for a capital.
    ['portland', 'Portland, Oregon, USA'],
    ['london', 'London, United Kingdom'],
    ['singapore', 'Singapore'],
    ['jfk', 'JFK, New York, USA'],
    ['lhr', 'LHR, London, United Kingdom'],
    ['nassau', 'Nassau, Bahamas'],
    ['new mexico', 'New Mexico, USA'],
  ])('%s', (input, expected) => {
    expect(label(input)).toBe(expected)
  })

  it('spells a country one way, whichever dataset it came from', () => {
    const spellings = new Map<string, Set<string>>()
    const add = (code: string, name: string) =>
      spellings.set(code, (spellings.get(code) ?? new Set()).add(countryLabel(name)))
    for (const entity of getAllEntities()) add(entity.countryCode, entity.country)
    const curated = new Set(spellings.keys())
    for (const row of getHeadCities()) if (curated.has(row.iso2)) add(row.iso2, row.country)
    expect([...spellings].filter(([, names]) => names.size > 1).map(([code, names]) => [code, ...names])).toEqual([])
  })
})

describe('place choices', () => {
  beforeAll(() => loadNames(['portland', 'maine']) ?? undefined)

  it('offers the cities a name could well mean, whichever is chosen', () => {
    expect(menu('portland')).toEqual(['* Portland, Oregon, USA', 'Portland, Maine, USA'])
    expect(menu('portland maine')).toEqual(['Portland, Oregon, USA', '* Portland, Maine, USA'])
    expect(menu('tokyo')).toEqual([])
  })

  it('leaves out a far smaller one until it is chosen itself', async () => {
    await loadNames(['paris', 'paris texas'])
    expect(menu('paris')).toEqual([])
    expect(menu('paris texas')).toEqual(['Paris, France', '* Paris, Texas, USA'])
    // Two in one zone: the menu names the one on the card.
    expect(menu('paris illinois')).toEqual(['Paris, France', '* Paris, Illinois, USA'])
  })

  it('fetches a smaller place only where it casts doubt', async () => {
    const cambridge = resolveLocation('cambridge')!.primary
    await loadPlaceChoices(cambridge)
    expect(menu('cambridge')).toContain('Cambridge, Waikato Region, New Zealand')
    expect(loadPlaceChoices(resolveLocation('naples')!.primary)).toBeNull()
  })

  it("offers a country's other times, by the day", () => {
    expect(menu('brazil')).toEqual(['Vila dos Remédios, Brazil', '* Brasília, Brazil', 'Manaus, Brazil', 'Rio Branco, Brazil'])
    expect(menu('mexico', JANUARY)).toHaveLength(4)
    expect(menu('mexico', JULY)).toHaveLength(3)
    // A time no place in GeoNames keeps is offered under the name of its zone.
    expect(menu('australia', JULY)).toContain('Lord Howe, Australia')
    expect(menu('japan')).toEqual([])
  })

  it('writes names that lead back to the place, through the parser too', () => {
    let offered = 0
    const astray: string[] = []
    for (const key of getNameIndex().keys()) {
      const ref = resolveLocation(key)?.primary
      if (!ref) continue
      for (const { name, iana } of placeChoices(ref, JANUARY)) {
        offered++
        const typed = readQuery(`3pm ${name} to Tokyo`).parsed?.sourceLocation
        if (!typed || resolveLocation(typed)?.primary.iana !== iana) astray.push(name)
      }
    }
    expect(astray).toEqual([])
    expect(offered).toBeGreaterThan(300)
  })
})

describe('the place to suggest for a name not found', () => {
  it.each([
    ['chigaco', 'Chicago, USA'],
    ['Zirch', 'Zurich, Switzerland'],
    ['chicgo illinois', 'Chicago, USA'],
    ['cambridge massachusets', 'Cambridge, Massachusetts, USA'],
    ['paris frnce', 'Paris, France'],
  ])('%s: %s', async (input, expected) => {
    await loadPlacesFor(input)
    expect(suggestPlace(input)?.label).toBe(expected)
  })

  it('suggests nothing for a city that is not where the query says', () => {
    expect(suggestPlace('berlin japan')).toBeNull()
  })

  it('writes a name that leads to the city offered, not a larger namesake', () => {
    // Bare `Birmingham` is the English one.
    const place = suggestPlace('birmingam alabama')!
    expect(resolveLocation(place.name)?.primary.iana).toBe('America/Chicago')
  })
})
