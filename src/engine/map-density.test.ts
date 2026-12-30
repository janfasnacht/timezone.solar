import { getHeadCities, loadNames } from './city-table'
import { normalize } from './normalize'
import { linkPart, placeOfDot, resolveLinkPart } from './place-link'
import { describe, it, expect } from 'vitest'
import {
  getRankedMapEntities,
  selectSpaced,
  rankFloor,
  indexDots,
  MINOR_RANK,
  type Box,
} from '@/engine/map-density'
import { FAMILIAR_CITY_SLUGS } from '@/engine/familiar-cities'
import { ANCHOR_CITY_SLUGS, MAP_CITY_SLUGS, findEntityForMap } from '@/engine/map-entities'

interface Pt {
  id: string
  x: number
  y: number
}

const boxes = (size: number) => (p: Pt): Box => ({ x: p.x - size / 2, y: p.y - size / 2, w: size, h: size })

describe('selectSpaced', () => {
  it('keeps the first of two candidates whose boxes overlap', () => {
    const pts: Pt[] = [
      { id: 'a', x: 0, y: 0 },
      { id: 'b', x: 5, y: 0 },
    ]
    const kept = selectSpaced(pts, { boxFor: boxes(10), limit: 10 })
    expect(kept.map((p) => p.id)).toEqual(['a'])
  })

  it('keeps both once they clear each other', () => {
    const pts: Pt[] = [
      { id: 'a', x: 0, y: 0 },
      { id: 'b', x: 11, y: 0 },
    ]
    const kept = selectSpaced(pts, { boxFor: boxes(10), limit: 10 })
    expect(kept.map((p) => p.id)).toEqual(['a', 'b'])
  })

  it('drops candidates whose box is null, without letting them block anything', () => {
    const pts: Pt[] = [
      { id: 'hidden', x: 0, y: 0 },
      { id: 'visible', x: 0, y: 0 },
    ]
    const kept = selectSpaced(pts, {
      boxFor: (p) => (p.id === 'hidden' ? null : boxes(10)(p)),
      limit: 10,
    })
    expect(kept.map((p) => p.id)).toEqual(['visible'])
  })

  it('respects boxes claimed by an earlier pass', () => {
    const pts: Pt[] = [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 40, y: 0 }]
    const kept = selectSpaced(pts, {
      boxFor: boxes(10),
      limit: 10,
      seed: [{ x: -5, y: -5, w: 10, h: 10 }],
    })
    expect(kept.map((p) => p.id)).toEqual(['b'])
  })

  it('stops at the limit', () => {
    const pts: Pt[] = Array.from({ length: 50 }, (_, i) => ({ id: `p${i}`, x: i * 20, y: 0 }))
    expect(selectSpaced(pts, { boxFor: boxes(10), limit: 7 })).toHaveLength(7)
  })

  it('returns nothing for a non-positive limit', () => {
    expect(selectSpaced([{ id: 'a', x: 0, y: 0 }], { boxFor: boxes(10), limit: 0 })).toEqual([])
  })

  it('accepts everything when the boxes have no extent', () => {
    const pts: Pt[] = Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, x: 3, y: 4 }))
    expect(selectSpaced(pts, { boxFor: boxes(0), limit: Infinity })).toHaveLength(20)
  })

  it('is exact whatever the grid cell size, including cells far smaller than a box', () => {
    const pts: Pt[] = [
      { id: 'a', x: 0, y: 0 },
      { id: 'b', x: 90, y: 0 },
      { id: 'c', x: 95, y: 0 },
    ]
    for (const cell of [0.5, 3, 100, 10000]) {
      const kept = selectSpaced(pts, { boxFor: boxes(100), limit: 10, cell })
      expect(kept.map((p) => p.id), `cell=${cell}`).toEqual(['a'])
    }
  })

  it('thins a uniform field to a roughly constant count as the spacing grows', () => {
    const grid: Pt[] = []
    for (let x = 0; x < 40; x++) for (let y = 0; y < 40; y++) grid.push({ id: `${x},${y}`, x, y })
    const loose = selectSpaced(grid, { boxFor: boxes(8), limit: Infinity })
    const tight = selectSpaced(grid, { boxFor: boxes(4), limit: Infinity })
    expect(loose.length).toBeLessThan(tight.length)
    expect(loose.length).toBeGreaterThan(0)
  })
})

describe('getRankedMapEntities', () => {
  const ranked = getRankedMapEntities()
  const bySlug = new Map(ranked.map((r) => [r.entity.slug, r]))

  it('is sorted best-first, which selectSpaced relies on', () => {
    for (let i = 1; i < ranked.length; i++) {
      expect(ranked[i - 1].rank).toBeGreaterThanOrEqual(ranked[i].rank)
    }
  })

  it('covers the curated set and the long tail', () => {
    expect(ranked.length).toBeGreaterThan(7000)
    for (const slug of MAP_CITY_SLUGS) expect(bySlug.has(slug)).toBe(true)
  })

  it('has a dot for every city of 100,000 people, namesakes included', () => {
    const drawn = new Set(ranked.map(({ entity }) => placeOfDot(entity).placeId))
    const missing = getHeadCities().filter((row) => row.pop >= 100_000 && !drawn.has(row.id))
    expect(missing.map((row) => row.city)).toEqual([])
  })

  it('draws a city once, however its name is spelled', () => {
    const bogota = ranked.filter(({ entity }) => entity.kind === 'city' && normalize(entity.displayName) === 'bogota')
    expect(bogota.map(({ entity }) => entity.slug)).toEqual(['bogota'])
  })

  it('has no duplicate slugs', () => {
    expect(new Set(ranked.map((r) => r.entity.slug)).size).toBe(ranked.length)
  })

  it('every anchor exists in the registry and outranks a merely familiar city', () => {
    for (const slug of ANCHOR_CITY_SLUGS) expect(bySlug.has(slug), slug).toBe(true)
    // Karachi and Dhaka are more populous than Lagos; the anchor tier is what
    // keeps this a timezone map rather than a population map.
    expect(bySlug.get('lagos')!.rank).toBeGreaterThan(bySlug.get('karachi')!.rank)
    expect(bySlug.get('nairobi')!.rank).toBeGreaterThan(bySlug.get('dhaka')!.rank)
  })

  it('ranks an airport by its parent city, not by whatever shares its name', () => {
    const lhr = ranked.find((r) => r.entity.kind === 'airport' && r.entity.iata === 'LHR')!
    const san = ranked.find((r) => r.entity.kind === 'airport' && r.entity.iata === 'SAN')!
    expect(lhr.rank).toBeGreaterThan(san.rank)
  })

  it('ranks a familiar city above a curated one, and both above the tail', () => {
    const familiar = bySlug.get('tokyo')!.rank
    const curated = bySlug.get('dar-es-salaam')!.rank
    const tail = ranked.find((r) => !FAMILIAR_CITY_SLUGS.has(r.entity.slug) && !MAP_CITY_SLUGS.has(r.entity.slug) && r.entity.kind === 'city')!
    expect(familiar).toBeGreaterThan(curated)
    expect(curated).toBeGreaterThan(tail.rank)
  })

  it('orders by population inside a tier', () => {
    expect(bySlug.get('tokyo')!.rank).toBeGreaterThan(bySlug.get('reykjavik')?.rank ?? -Infinity)
  })

  it('marks only the tail as minor', () => {
    expect(bySlug.get('london')!.rank).toBeGreaterThanOrEqual(MINOR_RANK)
    const tail = ranked[ranked.length - 1]
    expect(tail.rank).toBeLessThan(MINOR_RANK)
  })

  it('is cached, so a render never rebuilds 7K entries', () => {
    expect(getRankedMapEntities()).toBe(ranked)
  })
})

describe('rankFloor', () => {
  const ranked = getRankedMapEntities()
  const eligible = (kind: 'city' | 'airport', t: number) =>
    ranked.filter((r) => (kind === 'airport' ? r.entity.kind === 'airport' : r.entity.kind !== 'airport'))
      .filter((r) => r.rank >= rankFloor(kind, t)).length

  it('admits only curated places at the resting view', () => {
    const bySlug = new Map(ranked.map((r) => [r.entity.slug, r]))
    const floor = rankFloor('city', 0)
    expect(bySlug.get('london')!.rank).toBeGreaterThanOrEqual(floor)
    expect(bySlug.get('dar-es-salaam')!.rank).toBeGreaterThanOrEqual(floor)
    // The city-timezones tail is what makes a world view read as noise.
    const tail = ranked[ranked.length - 1]
    expect(tail.rank).toBeLessThan(floor)
  })

  it('admits everything at full zoom, for both kinds', () => {
    expect(rankFloor('city', 1)).toBe(0)
    expect(rankFloor('airport', 1)).toBe(0)
    expect(eligible('city', 1)).toBe(ranked.filter((r) => r.entity.kind !== 'airport').length)
    expect(eligible('airport', 1)).toBe(ranked.filter((r) => r.entity.kind === 'airport').length)
  })

  it('never admits fewer places as you zoom in', () => {
    for (const kind of ['city', 'airport'] as const) {
      let previous = -1
      for (let t = 0; t <= 1.0001; t += 0.05) {
        const n = eligible(kind, t)
        expect(n, `${kind} at t=${t.toFixed(2)}`).toBeGreaterThanOrEqual(previous)
        previous = n
      }
    }
  })

  it('lets familiar airports through at rest, and the rest only later', () => {
    const airports = ranked.filter((r) => r.entity.kind === 'airport')
    const atRest = airports.filter((r) => r.rank >= rankFloor('airport', 0)).length
    expect(atRest).toBeGreaterThan(30)
    expect(atRest).toBeLessThan(airports.length)
  })

  it('clamps outside 0..1 rather than extrapolating', () => {
    expect(rankFloor('city', -5)).toBe(rankFloor('city', 0))
    expect(rankFloor('city', 99)).toBe(rankFloor('city', 1))
  })
})

describe('indexDots', () => {
  it('gives a dot half the distance to its nearest neighbor', () => {
    const { radii } = indexDots([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ])
    expect(radii).toEqual([5, 5])
  })

  it('clamps a crowd up and a loner down', () => {
    const crowded = indexDots([
      { x: 0, y: 0 },
      { x: 2, y: 0 },
    ])
    // Two touching dots still reach 3, so neither becomes unpointable.
    expect(crowded.radii).toEqual([3, 3])

    const spread = indexDots([
      { x: 0, y: 0 },
      { x: 400, y: 0 },
    ])
    // And an isolated one stops at 12 rather than claiming half an ocean.
    expect(spread.radii).toEqual([12, 12])
  })

  it('finds the dot under a point, and nothing beyond it', () => {
    const index = indexDots([{ x: 100, y: 100 }])
    expect(index.nearest(100, 100, 1)).toBe(0)
    expect(index.nearest(111, 100, 1)).toBe(0)
    expect(index.nearest(113, 100, 1)).toBe(-1)
  })

  it('picks the nearer of two dots whose catchments overlap', () => {
    const index = indexDots([
      { x: 0, y: 0 },
      { x: 300, y: 0 },
      { x: 306, y: 0 },
    ])
    expect(index.nearest(301, 0, 1)).toBe(1)
    expect(index.nearest(305, 0, 1)).toBe(2)
  })

  it('shrinks catchments with the zoom, so they hold one size on screen', () => {
    const index = indexDots([{ x: 100, y: 100 }])
    expect(index.nearest(111, 100, 1)).toBe(0)
    expect(index.nearest(111, 100, 4)).toBe(-1)
    expect(index.nearest(102, 100, 4)).toBe(0)
  })

  it('reaches across grid cells rather than stopping at the boundary', () => {
    // 24 units is the cell size, so these two sit in different buckets.
    const index = indexDots([
      { x: 23, y: 23 },
      { x: 400, y: 400 },
    ])
    expect(index.radii[0]).toBe(12)
    expect(index.nearest(25, 25, 1)).toBe(0)
  })
})

describe('a click on a dot', () => {
  it('answers for that place, marks it, and links back to it', () => {
    for (const { entity } of getRankedMapEntities()) {
      const place = placeOfDot(entity)
      expect(findEntityForMap(place.displayName, place.iana, place)?.slug, entity.slug).toBe(entity.slug)
      const reopened = resolveLinkPart(linkPart(place))
      expect([reopened?.iana, reopened?.placeId], entity.slug).toEqual([place.iana, place.placeId ?? reopened?.placeId])
    }
  })

  it('tells places apart that share a name', () => {
    const zones = getRankedMapEntities().filter(({ entity }) => entity.displayName === 'Tripoli').map(({ entity }) => placeOfDot(entity).iana)
    expect(zones.sort()).toEqual(['Africa/Tripoli', 'Asia/Beirut'])
  })

  it('puts a city before a part of it, whatever the source counts there', () => {
    const names = getRankedMapEntities().map(({ entity }) => entity.displayName)
    expect(names.indexOf('Memphis')).toBeLessThan(names.indexOf('New South Memphis'))
  })
})

describe('findEntityForMap', () => {
  it('takes the place in the zone the conversion named', async () => {
    await loadNames(['portland'])
    expect(findEntityForMap('San José', 'America/Costa_Rica')?.country).toBe('Costa Rica')
    expect(findEntityForMap('Portland', 'America/Los_Angeles')?.lng).toBeLessThan(-120)
    expect(findEntityForMap('Portland', 'America/New_York')?.lng).toBeGreaterThan(-80)
  })
})
