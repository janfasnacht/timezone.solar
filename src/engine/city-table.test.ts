import { describe, it, expect, vi } from 'vitest'
import { buildCityData } from '../../scripts/lib/city-table'
import { geoPlaces } from '../../scripts/lib/geonames'
import { getAllEntities, isAt } from './entities'
import { normalize } from './normalize'
import { getHeadCities, getQualifierVocabulary, isContestedName, loadNames, lookupAllCities, lookupCities } from './city-table'

describe('the bundled places', () => {
  it('include every city of 100,000 people or more', () => {
    const bundled = new Set(getHeadCities().map((row) => row.id))
    const missing = geoPlaces().filter((p) => p.pop >= 100_000 && !bundled.has(p.id))
    expect(missing.map((p) => p.name)).toEqual([])
  })

  it('read back as GeoNames has them, to the precision the encoding claims', () => {
    const source = new Map(geoPlaces().map((p) => [p.id, p]))
    for (const row of getHeadCities()) {
      const place = source.get(row.id)
      if (!place) continue // named by the timezone database alone
      expect([row.city, row.iso2, row.province, row.timezone, row.pop]).toEqual([
        place.name, place.country.iso2, place.region, place.zone, place.hamlet ? 0 : Math.round(place.pop / 1000) * 1000,
      ])
      expect(Math.abs(row.lat - place.lat)).toBeLessThanOrEqual(0.0051)
      expect(Math.abs(row.lng - place.lng)).toBeLessThanOrEqual(0.0051)
    }
  })

  it('know countries, ISO codes and regions', () => {
    for (const word of ['japan', 'jp', 'jpn', 'maine']) expect(getQualifierVocabulary().has(word)).toBe(true)
    expect(getQualifierVocabulary().has('')).toBe(false)
  })
})

describe('the names we give cities ourselves', () => {
  /** Names in their own right in English, though they are the local one without its marks. */
  const ENGLISH = ['Montreal', 'Samarra', 'Vung Tau', 'Zurich']

  it('carry the accents GeoNames writes', () => {
    // Punctuation may differ: Port Vila, Port-Vila.
    const letters = (name: string) => name.toLowerCase().replace(/[^\p{L}]/gu, '')
    const spellings = getAllEntities().flatMap((e) => {
      if (e.kind !== 'city' || ENGLISH.includes(e.displayName)) return []
      const key = normalize(e.displayName)
      const place = lookupCities(key)?.find((row) => normalize(row.city) === key && isAt(e, row))
      return place && !e.displayName.startsWith('St.') ? [[letters(e.displayName), letters(place.city)]] : []
    })
    expect(spellings.length).toBeGreaterThan(250)
    for (const [ours, theirs] of spellings) expect(ours).toBe(theirs)
  })
})

describe('ranking places that share a name', () => {
  it.each([
    // A translation finds the big city it is for, over a village really called that.
    ['londres', 'London'],
    ['tokio', 'Tokyo'],
    // But a city's own name beats a bigger one's translation or former name.
    ['venice', 'Venice'],
    ['cancun', 'Cancún'],
    // What we call a curated city counts as its own name, and so does a short form.
    ['odessa', 'Odesa'],
    ['sudbury', 'Greater Sudbury'],
  ])('%s is %s', (key, city) => {
    expect(lookupCities(key)?.[0].city).toBe(city)
  })

  it('is in doubt only where a namesake is of comparable size', () => {
    expect(isContestedName('portland')).toBe(true)
    // There is a Berlin in New Hampshire.
    expect(isContestedName('berlin')).toBe(false)
  })

  it('has no key for a name written in a non-Latin script', () => {
    expect(lookupCities('')).toBeUndefined()
  })
})

describe('loading the other places', () => {
  /** A table of its own, with nothing loaded yet. */
  async function fresh(read = async (piece: string) => buildCityData().pieces.get(piece)!) {
    vi.resetModules()
    const table = await import('./city-table')
    const reader = vi.fn(read)
    table.setPieceReader(reader)
    return { table, reader, resolver: await import('./resolver') }
  }

  it('answers a small place once its piece is in, and never caches the miss', async () => {
    const { table, resolver } = await fresh()
    expect(resolver.resolveLocation('Zermatt')).toBeNull()
    await table.loadNames(['zermatt'])
    expect(resolver.resolveLocation('Zermatt')?.primary.iana).toBe('Europe/Zurich')
  })

  it('fetches a piece once, also when asked twice at the same time', async () => {
    const { table, reader } = await fresh()
    await Promise.all([table.loadNames(['zermatt']), table.loadNames(['zermatt'])])
    expect(reader).toHaveBeenCalledTimes(1)
    expect(table.loadNames(['zermatt'])).toBeNull()
  })

  it('fetches again after a failure', async () => {
    let online = false
    const { table } = await fresh(async (piece) => {
      if (!online) throw new Error('offline')
      return buildCityData().pieces.get(piece)!
    })
    await expect(table.loadNames(['zermatt'])).rejects.toThrow('offline')
    online = true
    await table.loadNames(['zermatt'])
    expect(table.lookupCities('zermatt')?.[0].city).toBe('Zermatt')
  })

  it('never changes what the bundled places answer', async () => {
    const { table } = await fresh()
    const keys = [...table.getNameIndex().keys()]
    const before = keys.map((key) => [key, table.lookupCities(key)![0].id, table.isContestedName(key)])
    await table.loadNames(keys)
    expect(keys.map((key) => [key, table.lookupCities(key)![0].id, table.isContestedName(key)])).toEqual(before)
  })

  it('has a piece for every name of every place', async () => {
    const places = geoPlaces().filter((_, i) => i % 97 === 0)
    await loadNames(places.flatMap((p) => p.ownKeys))
    const lost = places.filter((p) => p.ownKeys.some((key) => !lookupAllCities(key)?.some((row) => row.id === p.id)))
    expect(lost.map((p) => p.name)).toEqual([])
  })
})
