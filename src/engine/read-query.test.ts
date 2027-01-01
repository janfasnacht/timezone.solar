import { describe, it, expect } from 'vitest'
import { geoPlaces, type GeoPlace } from '../../scripts/lib/geonames'
import { COUNTRY_ROWS } from './countries'
import { loadPlacesFor, readQuery } from './read-query'
import { resolveLocation } from './resolver'

function places(input: string) {
  const { parsed } = readQuery(input)
  return [parsed?.sourceLocation, parsed?.targetLocation]
}

describe('two places side by side', () => {
  it.each([
    ['nyc london time', 'nyc', 'london'],
    ['3pm London NYC', 'London', 'NYC'],
    ['London NYC 3pm', 'London', 'NYC'],
    ['berlin new york', 'berlin', 'new york'],
    ['Mexico City Los Angeles', 'Mexico City', 'Los Angeles'],
    ['est pst', 'est', 'pst'],
    ['germany japan', 'germany', 'japan'],
    // Singapore is a country too, but not one Berlin could be in.
    ['berlin singapore', 'berlin', 'singapore'],
    // The joined name is close enough to Ho Chi Minh City to be guessed at.
    ['Ho Chi Minh City Miami', 'Ho Chi Minh City', 'Miami'],
    ['San Fransisco Tokyo', 'San Fransisco', 'Tokyo'],
    // A slip in either name, or in both.
    ['London Zrich', 'London', 'Zrich'],
    ['3pm Zrich London', 'Zrich', 'London'],
    ['Sydeny Melborne', 'Sydeny', 'Melborne'],
    // Too far off to guess at, but the error should name only this one.
    ['London Zirch', 'London', 'Zirch'],
    ['chigaco Tokyo', 'chigaco', 'Tokyo'],
  ])('%s', (input, source, target) => {
    expect(places(input)).toEqual([source, target])
  })

  it.each([
    'New York', 'Mexico City', "St John's Newfoundland", 'paris texas',
    // A typo in one name, not two names.
    'san fransisco',
    // The second word says where the first is, and nothing is there.
    'cambridge massachusetts', 'portland texas', 'berlin japan',
    // The same with a slip in either.
    'cambridge massachusets', 'paris frnce', 'chicgo illinois', 'queens nw york',
    // Half of it is no place.
    'london xyzzy',
  ])('%s stays one name', (input) => {
    expect(places(input)).toEqual([null, input])
  })

  it('leaves places the query already separates alone', () => {
    expect(places('London NYC to Tokyo')).toEqual(['London NYC', 'Tokyo'])
  })
})

describe('names with a word the parser would drop or misread', () => {
  it.each([
    ['Caxias do Sul', null, 'Caxias do Sul'],
    ['3pm Can Tho to The Hague', 'Can Tho', 'The Hague'],
    ['Sector 3 to nyc', 'Sector 3', 'nyc'],
    ['the valley to london', 'the valley', 'london'],
    ['Lake in the Hills', null, 'Lake in the Hills'],
    ['time in in salah', null, 'in salah'],
    // `Thu` and `sat` are days, but not before a letter with an accent.
    ['3pm Buôn Ma Thuột', 'Buôn Ma Thuột', null],
    ['Bārāsat to nyc', 'Bārāsat', 'nyc'],
    ['6th of October City to nyc', '6th of October City', 'nyc'],
    // Postal codes.
    ['Belfast ME', null, 'Belfast ME'],
    ['Portland OR to Portland ME', 'Portland OR', 'Portland ME'],
    ['3pm Warsaw IN to London', 'Warsaw IN', 'London'],
  ])('%s', async (input, source, target) => {
    await loadPlacesFor(input)
    expect(places(input)).toEqual([source, target])
  })

  it.each([
    // An hour, not the arrondissement.
    ['Paris 17', 'Paris', null],
    ['WARSAW IN TOKYO', 'WARSAW', 'TOKYO'],
    ['3pm new york me', 'new york', null],
    // The Cape and Hoa An are villages.
    ['the Cape Town time', null, 'Cape Town'],
    ['Thanh Hoa an hour ahead', null, 'Thanh Hoa'],
    ['서울 to Tokyo', '서울', 'Tokyo'],
  ])('%s keeps its other meaning', async (input, source, target) => {
    await loadPlacesFor(input)
    expect(places(input)).toEqual([source, target])
  })
})

describe('a time with one place', () => {
  it.each([
    ['6pm in Tokyo', 'Tokyo', null],
    ['Tokyo at 6pm', 'Tokyo', null],
    ['9am PST', 'PST', null],
    ['6pm in Tokyo in my time', 'Tokyo', null],
    ['Tokyo 6pm in my time', 'Tokyo', null],
    ['if it is 6pm in Tokyo what time is it here', 'Tokyo', null],
    ['what is my time at 6pm in Tokyo', 'Tokyo', null],
    ['what time here is 6pm in Tokyo', 'Tokyo', null],
    // The visitor's own.
    ['6pm my time in Tokyo', null, 'Tokyo'],
    ['Tokyo at 6pm my time', null, 'Tokyo'],
    ['3pm tomorrow our local time in London', null, 'London'],
    ['here it is 3pm, what time in Tokyo', null, 'Tokyo'],
    ['what time is it in Tokyo at 6pm', null, 'Tokyo'],
    ['6pm to Tokyo', null, 'Tokyo'],
    ['what time is it in Tokyo at 6pm in my time', null, 'Tokyo'],
    // It says when, not what the clock shows there.
    ['in 2 hours in Tokyo', null, 'Tokyo'],
  ])('%s', (input, source, target) => {
    expect(places(input)).toEqual([source, target])
  })
})

describe('the place after `when` has the time', () => {
  it.each([
    ['tokyo when it is 3pm in zurich', 'zurich', 'tokyo'],
    ['tokyo when london is 3pm', 'london', 'tokyo'],
    ['when tokyo is 9am what is london', 'tokyo', 'london'],
    ['tokyo when it is 3pm here', null, 'tokyo'],
  ])('%s', (input, source, target) => {
    expect(places(input)).toEqual([source, target])
  })
})

describe('two names with a hyphen or a slash between them', () => {
  it.each([
    ['London-Tokyo', 'London', 'Tokyo'],
    ['3pm Los Angeles/New York', 'Los Angeles', 'New York'],
    ['Winston-Salem', null, 'Winston-Salem'],
    ['Port-au-Prince-Tokyo', 'Port-au-Prince', 'Tokyo'],
  ])('%s', (input, source, target) => {
    expect(places(input)).toEqual([source, target])
  })
})

describe('what belongs to the question', () => {
  it.each([
    ['give me the time in Tanzania', null, 'Tanzania'],
    ['can you change my timezone from Paris to Tokyo', 'Paris', 'Tokyo'],
    ['what timezone is Los Angeles in', null, 'Los Angeles'],
    ['in the Berlin timezone, what time is it', null, 'Berlin'],
    ['France’s timezone', null, 'France'],
    ['what time is it in eastern standard time', null, 'eastern standard time'],
    ['Same, Tanzania to Tokyo', 'Same, Tanzania', 'Tokyo'],
    // Where a place would stand, a word we do not know is named in the error.
    ['what time is it in Xyzzy when it is 3pm in Paris', 'Paris', 'Xyzzy'],
    ['Xyzzy time to Paris time', 'Xyzzy', 'Paris'],
    ['is Zermatt ahead of Tokyo time', 'Zermatt', 'Tokyo'],
  ])('%s', async (input, source, target) => {
    await loadPlacesFor(input)
    expect(places(input)).toEqual([source, target])
  })
})

describe('the small words of a question', () => {
  it.each([
    // The village of Over, and Same in Tanzania, used to answer.
    ["what's the time over in London", null, 'London'],
    ['is it the same day in Tokyo', null, 'Tokyo'],
    // But they stay where they are part of a name.
    ['City of Ligao', null, 'City of Ligao'],
    ['3pm Kirchberg am Walde to London', 'Kirchberg am Walde', 'London'],
    ['Big Bend to Tokyo', 'Big Bend', 'Tokyo'],
    // A word we do not know may be a place, so the error names it.
    ['3pm Xyzzyplugh to London', 'Xyzzyplugh', 'London'],
  ])('%s', async (input, source, target) => {
    await loadPlacesFor(input)
    expect(places(input)).toEqual([source, target])
  })

  it.each([
    ['2 hours from now in London', { type: 'relative', minutes: 120 }],
    ['London at 9am, when is that in Tokyo', { type: 'absolute', hour: 9, minute: 0 }],
    ['half past 3 in London', { type: 'absolute', hour: 3, minute: 30 }],
    ['quarter past 3pm London', { type: 'absolute', hour: 15, minute: 15 }],
    ['quarter to 1pm London', { type: 'absolute', hour: 12, minute: 45 }],
    ['8 in the evening London', { type: 'absolute', hour: 20, minute: 0 }],
    ["5 o'clock in the morning in London", { type: 'absolute', hour: 5, minute: 0 }],
    ['1 at night in London', { type: 'absolute', hour: 1, minute: 0 }],
    ['11 at night in London', { type: 'absolute', hour: 23, minute: 0 }],
    ['12 in the afternoon London', { type: 'absolute', hour: 12, minute: 0 }],
    ['12 tonight in London', { type: 'absolute', hour: 0, minute: 0 }],
    ['8:30 tonight in London', { type: 'absolute', hour: 20, minute: 30 }],
  ])('%s keeps its time', (input, time) => {
    expect(readQuery(input).parsed?.time).toEqual(time)
  })

  it('reads the day in `tomorrow’s`', () => {
    expect(readQuery('tomorrow’s 3pm London').parsed?.dateModifier).toBe('tomorrow')
  })
})

describe('places the bundled table lacks', () => {
  it.each([
    ['3pm Zermatt to Banff', 'Zermatt', 'Banff'],
    ['zermatt new york', 'zermatt', 'new york'],
    ['london zermatt', 'london', 'zermatt'],
    ['paris texas to tokyo', 'paris texas', 'tokyo'],
    ['3pm Time, Norway to London', 'Time, Norway', 'London'],
  ])('%s', async (input, source, target) => {
    await loadPlacesFor(input)
    expect(places(input)).toEqual([source, target])
  })

  it('asks for nothing when the bundled table has every name', () => {
    expect(loadPlacesFor('3pm nyc to londres')).toBeNull()
    expect(loadPlacesFor('brazil to est')).toBeNull()
    expect(loadPlacesFor('what time is it')).toBeNull()
    expect(loadPlacesFor('show me the time in london at 5')).toBeNull()
    expect(loadPlacesFor('between london and tokyo')).toBeNull()
  })
})

describe('a country behind a city', () => {
  const placeIn = async (query: string) => {
    await loadPlacesFor(query)
    const { parsed } = readQuery(query)
    return parsed?.sourceLocation ? resolveLocation(parsed.sourceLocation)?.primary.placeId : undefined
  }

  it('may go by any of its names, ours or those of GeoNames', async () => {
    const largest = new Map<string, GeoPlace>()
    for (const p of geoPlaces()) {
      if (p.pop > (largest.get(p.country.iso2)?.pop ?? -1)) largest.set(p.country.iso2, p)
    }
    const missed: string[] = []
    for (const [code, city] of largest) {
      const [name, , , aliases = []] = COUNTRY_ROWS.find((row) => row[2] === code) ?? [city.country.name]
      for (const country of new Set([name, ...aliases, city.country.name])) {
        const query = `3pm ${city.name}, ${country} to Tokyo`
        if ((await placeIn(query)) !== city.id) missed.push(country)
      }
    }
    // Its `and` joins two names, and nobody lives there.
    expect(missed).toEqual(['South Georgia and the South Sandwich Islands'])
  })

  it('is not where a city of another country is', async () => {
    expect(readQuery('Oslo, Czechia').parsed?.sourceLocation).toBeNull()
    expect(resolveLocation('Oslo, Czechia')).toBeNull()
  })

  it('may be England for any place in the United Kingdom', () => {
    expect(resolveLocation('Edinburgh, England')?.primary.displayName).toBe('Edinburgh')
  })
})
