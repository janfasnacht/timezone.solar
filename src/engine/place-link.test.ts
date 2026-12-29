import { describe, it, expect } from 'vitest'
import { loadPlacesFor } from './read-query'
import { placeLabel } from './place-label'
import { linkPart, loadLinkParts, resolveLinkPart } from './place-link'
import { resolveLocation } from './resolver'
import type { LocationRef } from './types'

const label = (ref: LocationRef) => placeLabel({ ...ref, city: ref.displayName })

async function typed(name: string) {
  await loadPlacesFor(name)
  return resolveLocation(name)!.primary
}

async function open(part: string) {
  await loadLinkParts([part])
  return resolveLinkPart(part)
}

describe('what a link calls a place', () => {
  it.each([
    ['portland maine', 'portland-4975802'],
    ['Zermatt', 'zermatt-2657928'],
    ['tokyo', 'tokyo'],
    // However it was asked for, a curated city has one link.
    ['nyc', 'new-york'],
    ['tokyo japan', 'tokyo'],
    // The larger Valencia is in Venezuela, and the slug is Spain's.
    ['valencia spain', 'valencia'],
    ['brazil', 'brazil'],
    ['new mexico', 'new-mexico'],
    ['jfk', 'jfk'],
    ['utc+5:30', 'utc+5:30'],
    // Not Istanbul's airport.
    ['ist', 'ist'],
    // Only the timezone database names it.
    ['Lord Howe', 'Australia/Lord_Howe'],
  ])('%s: %s, and back', async (name, part) => {
    const ref = await typed(name)
    expect(linkPart(ref)).toBe(part)
    const opened = (await open(part))!
    expect([opened.iana, label(opened)]).toEqual([ref.iana, label(ref)])
  })
})

describe('opening a link', () => {
  it('goes by the number, whatever the name in front', async () => {
    expect(label((await open('old-name-2657928'))!)).toBe('Zermatt, Switzerland')
  })

  it('searches for the name when the number is gone', async () => {
    expect((await open('zermatt-999999999'))?.displayName).toBe('Zermatt')
  })

  it('says which place in words that lead back to it', async () => {
    for (const part of ['portland-4975802', 'valencia', 'zermatt-2657928']) {
      const place = (await open(part))!
      expect(resolveLocation(place.input!)?.primary.placeId).toBe(place.placeId)
    }
  })

  it('still reads the timezone names older links carry', async () => {
    expect(label((await open('America/New_York'))!)).toBe('New York, USA')
    expect((await open('America/Indiana/Knox'))?.iana).toBe('America/Indiana/Knox')
  })

  it.each(['America/Nowhere', 'xyzzyq', 'xyzzyq-999999999'])('knows no place for %s', async (part) => {
    expect(await open(part)).toBeNull()
  })
})
