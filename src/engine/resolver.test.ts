import { describe, it, expect, beforeAll } from 'vitest'
import { DateTime } from 'luxon'
import { getHeadCities, loadNames } from './city-table'
import { loadPlacesFor } from './read-query'
import { normalize, resolveExactly, resolveLocation, searchCities, suggestCity } from './resolver'
import { convert } from './converter'

describe('resolver', () => {
  // --- Aliases ---

  describe('aliases', () => {
    it('resolves nyc → New York', () => {
      const result = resolveLocation('nyc')
      expect(result?.primary.displayName).toBe('New York')
      expect(result?.primary.resolveMethod).toBe('entity')
      expect(result?.primary.iana).toBe('America/New_York')
    })

    it('resolves la → Los Angeles', () => {
      const result = resolveLocation('la')
      expect(result?.primary.displayName).toBe('Los Angeles')
      expect(result?.primary.resolveMethod).toBe('entity')
    })

    it('resolves sf → San Francisco', () => {
      const result = resolveLocation('sf')
      expect(result?.primary.displayName).toBe('San Francisco')
      expect(result?.primary.resolveMethod).toBe('entity')
    })

    it('resolves hk → Hong Kong', () => {
      const result = resolveLocation('hk')
      expect(result?.primary.displayName).toBe('Hong Kong')
      expect(result?.primary.resolveMethod).toBe('entity')
    })

  })

  // --- US States ---

  describe('US states', () => {
    it('resolves california', () => {
      const result = resolveLocation('california')
      expect(result?.primary.iana).toBe('America/Los_Angeles')
      expect(result?.primary.resolveMethod).toBe('state')
      expect(result?.primary.kind).toBe('region')
    })

    it('resolves texas', () => {
      const result = resolveLocation('texas')
      expect(result?.primary.iana).toBe('America/Chicago')
      expect(result?.primary.resolveMethod).toBe('state')
      expect(result?.primary.kind).toBe('region')
    })

    it('resolves hawaii', () => {
      const result = resolveLocation('hawaii')
      expect(result?.primary.iana).toBe('Pacific/Honolulu')
      expect(result?.primary.resolveMethod).toBe('state')
    })

    it('resolves arizona (no DST)', () => {
      const result = resolveLocation('arizona')
      expect(result?.primary.iana).toBe('America/Phoenix')
      expect(result?.primary.resolveMethod).toBe('state')
    })

    it('resolves east coast', () => {
      const result = resolveLocation('east coast')
      expect(result?.primary.iana).toBe('America/New_York')
      expect(result?.primary.resolveMethod).toBe('state')
    })

    it('resolves west coast', () => {
      const result = resolveLocation('west coast')
      expect(result?.primary.iana).toBe('America/Los_Angeles')
      expect(result?.primary.resolveMethod).toBe('state')
    })
  })

  // --- TZ abbreviations ---

  describe('timezone abbreviations', () => {
    it('resolves est', () => {
      const result = resolveLocation('est')
      expect(result?.primary.iana).toBe('America/New_York')
      expect(result?.primary.resolveMethod).toBe('abbreviation')
      expect(result?.primary.interpretedAs).toBe('US Eastern Time')
      expect(result?.primary.kind).toBe('timezone')
    })

    it('resolves pst', () => {
      const result = resolveLocation('pst')
      expect(result?.primary.iana).toBe('America/Los_Angeles')
      expect(result?.primary.resolveMethod).toBe('abbreviation')
    })

    it('resolves gmt', () => {
      const result = resolveLocation('gmt')
      expect(result?.primary.iana).toBe('Europe/London')
      expect(result?.primary.resolveMethod).toBe('abbreviation')
      expect(result?.primary.interpretedAs).toBe('Greenwich Mean Time')
    })

    it('resolves utc', () => {
      const result = resolveLocation('utc')
      expect(result?.primary.iana).toBe('UTC')
      expect(result?.primary.resolveMethod).toBe('abbreviation')
    })

    it('resolves jst', () => {
      const result = resolveLocation('jst')
      expect(result?.primary.iana).toBe('Asia/Tokyo')
      expect(result?.primary.resolveMethod).toBe('abbreviation')
    })

    it('resolves ist', () => {
      const result = resolveLocation('ist')
      expect(result?.primary.iana).toBe('Asia/Kolkata')
      expect(result?.primary.resolveMethod).toBe('abbreviation')
    })

    it('resolves aest', () => {
      const result = resolveLocation('aest')
      expect(result?.primary.iana).toBe('Australia/Sydney')
      expect(result?.primary.resolveMethod).toBe('abbreviation')
    })
  })

  // --- UTC offsets ---

  describe('UTC offsets', () => {
    it('resolves utc-2 to the zone itself', () => {
      const result = resolveLocation('utc-2')
      expect(result?.primary.iana).toBe('UTC-2')
      expect(result?.primary.displayName).toBe('UTC-2')
      expect(result?.primary.kind).toBe('timezone')
      expect(result?.primary.resolveMethod).toBe('utc-offset')
    })

    it('keeps the minutes of a half-hour offset', () => {
      expect(resolveLocation('UTC+5:30')?.primary.iana).toBe('UTC+5:30')
      expect(resolveLocation('utc+0530')?.primary.iana).toBe('UTC+5:30')
      expect(resolveLocation('utc+2:45')?.primary.iana).toBe('UTC+2:45')
    })

    it('reads gmt as a synonym for utc', () => {
      expect(resolveLocation('gmt+3')?.primary.iana).toBe('UTC+3')
      expect(resolveLocation('GMT-0530')?.primary.iana).toBe('UTC-5:30')
    })

    it('tolerates a space before the sign', () => {
      expect(resolveLocation('utc +2')?.primary.iana).toBe('UTC+2')
    })

    it('tells the two signs apart', () => {
      // `normalize` drops both the sign and the colon, so these would share a
      // cache key if the offset layer ran behind it.
      expect(resolveLocation('utc+5:30')?.primary.iana).toBe('UTC+5:30')
      expect(resolveLocation('utc-5:30')?.primary.iana).toBe('UTC-5:30')
    })

    it('leaves bare utc and gmt to the abbreviation layer', () => {
      expect(resolveLocation('utc')?.primary.resolveMethod).toBe('abbreviation')
      expect(resolveLocation('gmt')?.primary.iana).toBe('Europe/London')
    })

    it('rejects offsets no zone has', () => {
      expect(resolveLocation('utc+15')).toBeNull()
      expect(resolveLocation('utc-13')).toBeNull()
      expect(resolveLocation('utc+5:99')).toBeNull()
    })

    it('converts through a fixed offset', () => {
      const source = resolveLocation('utc-2')!.primary
      const target = resolveLocation('utc+5:30')!.primary
      const result = convert({
        source,
        target,
        time: { type: 'absolute', hour: 15, minute: 0 },
        dateModifier: null,
      })
      expect(result.target.formattedTime24).toBe('22:30')
      expect(result.offsetDifference).toBe('+7h 30m')
    })
  })

  // --- City database ---

  describe('city database', () => {
    it('resolves London', () => {
      const result = resolveLocation('London')
      expect(result?.primary.iana).toBe('Europe/London')
      expect(result?.primary.resolveMethod).toBe('entity')
    })

    it('resolves Tokyo', () => {
      const result = resolveLocation('Tokyo')
      expect(result?.primary.iana).toBe('Asia/Tokyo')
      expect(result?.primary.resolveMethod).toBe('entity')
    })

    it('resolves New York', () => {
      const result = resolveLocation('New York')
      expect(result?.primary.iana).toBe('America/New_York')
      expect(result?.primary.resolveMethod).toBe('entity')
    })

    it('resolves São Paulo with diacritics', () => {
      const result = resolveLocation('São Paulo')
      expect(result?.primary.iana).toBe('America/Sao_Paulo')
      expect(result?.primary.resolveMethod).toBe('entity')
    })

    it('resolves sao paulo without diacritics', () => {
      const result = resolveLocation('sao paulo')
      expect(result?.primary.iana).toBe('America/Sao_Paulo')
      expect(result?.primary.resolveMethod).toBe('entity')
    })
  })

  // --- Fuzzy matching ---

  describe('fuzzy matching', () => {
    it('matches "Londno" (typo) to London', () => {
      const result = resolveLocation('Londno')
      expect(result?.primary.displayName).toBe('London')
      expect(result?.primary.resolveMethod).toBe('fuzzy')
    })

    it('matches "Tokyoo" (typo) to Tokyo', () => {
      const result = resolveLocation('Tokyoo')
      expect(result?.primary.displayName).toBe('Tokyo')
      expect(result?.primary.resolveMethod).toBe('fuzzy')
    })

    it('matches "Sydnee" (typo) to Sydney', () => {
      const result = resolveLocation('Sydnee')
      expect(result?.primary.displayName).toBe('Sydney')
      expect(result?.primary.resolveMethod).toBe('fuzzy')
    })
  })

  // --- Fuzzy gating ---

  describe('fuzzy matching only corrects typos', () => {
    it('still fixes a misspelling', () => {
      expect(resolveLocation('Tokoy')?.primary.iana).toBe('Asia/Tokyo')
      expect(resolveLocation('nyw york')?.primary.iana).toBe('America/New_York')
      expect(resolveLocation('San Fransisco')?.primary.iana).toBe('America/Los_Angeles')
      expect(resolveLocation('Sydeny')?.primary.iana).toBe('Australia/Sydney')
      expect(resolveLocation('Cincinatti')?.primary.iana).toBe('America/New_York')
    })

    it('leaves short words and second slips alone', () => {
      // One slip from Oulu; two from Akure.
      expect(resolveLocation('Zulu')).toBeNull()
      expect(resolveLocation('Akureyi')).toBeNull()
    })

    it('refuses a match too far from what was typed', () => {
      expect(resolveLocation('Meroe')).toBeNull()
      expect(resolveLocation('asdf')).toBeNull()
    })

    it('takes the bigger city of two equally close', () => {
      expect(resolveLocation('Londno')?.primary.iana).toBe('Europe/London')
    })

    it('offers the near miss as a suggestion instead', () => {
      expect(suggestCity('Reykjavikk')?.city).toBe('Reykjavík')
    })
  })

  // --- Both spellings of a row ---

  describe('city database', () => {
    it('finds a city under its own name, not only its transliteration', async () => {
      await loadNames(['troms'])
      expect(resolveLocation('Wien')?.primary.displayName).toBe('Vienna')
      expect(resolveLocation('Tromsø')?.primary.iana).toBe('Europe/Oslo')
    })
  })

  it.each([
    ['München', 'Germany', 'Europe/Berlin'],
    ['Köln', 'Germany', 'Europe/Berlin'],
    ['Wien', 'Austria', 'Europe/Vienna'],
    ['Praha', 'Czech Republic', 'Europe/Prague'],
    ['Warszawa', 'Poland', 'Europe/Warsaw'],
    ['Beograd', 'Serbia', 'Europe/Belgrade'],
    ['Moskva', 'Russia', 'Europe/Moscow'],
    ['Genève', 'Switzerland', 'Europe/Zurich'],
    ['Bruxelles', 'Belgium', 'Europe/Brussels'],
    ['Den Haag', 'Netherlands', 'Europe/Amsterdam'],
    ['Roma', 'Italy', 'Europe/Rome'],
    ['Firenze', 'Italy', 'Europe/Rome'],
    ['Torino', 'Italy', 'Europe/Rome'],
    ['Napoli', 'Italy', 'Europe/Rome'],
    ['Sevilla', 'Spain', 'Europe/Madrid'],
    ['Lisboa', 'Portugal', 'Europe/Lisbon'],
  ])('knows %s by its local name, without guessing', async (name, country, iana) => {
      await loadPlacesFor(name)
    expect(resolveExactly(name)?.primary).toMatchObject({ country, iana })
  })

  // --- Countries ---

  describe('countries', () => {
    it('answers with the capital, under the name of the country', () => {
      expect(resolveLocation('brazil')?.primary).toMatchObject({
        displayName: 'Brazil', kind: 'country', iana: 'America/Sao_Paulo',
      })
      expect(resolveLocation('Iceland')?.primary.iana).toBe('Atlantic/Reykjavik')
      expect(resolveLocation('USA')?.primary.displayName).toBe('United States')
      expect(resolveLocation('uk')?.primary.displayName).toBe('United Kingdom')
      expect(resolveLocation('nz')?.primary.displayName).toBe('New Zealand')
    })

    it('never answers one with a place in another', () => {
      const clocks = (iana: string) =>
        [1, 4, 7, 10].map((month) => DateTime.utc(2026, month, 15).setZone(iana).offset).join()

      const clocksOf = new Map<string, Set<string>>()
      for (const row of getHeadCities()) {
        const known = clocksOf.get(row.country) ?? new Set()
        clocksOf.set(row.country, known.add(clocks(row.timezone)))
      }

      const wrong = [...clocksOf].filter(([country, known]) => {
        const found = resolveLocation(country)?.primary
        return !(found && known.has(clocks(found.iana)))
      })
      // Georgia is the state; it needs asking, not guessing.
      expect(wrong.map(([country]) => country)).toEqual(['Georgia'])
    })
  })

  // --- Disambiguation ---

  describe('disambiguation', () => {
    it('resolves Portland with primary (OR) and alternatives', async () => {
      await loadNames(['portland'])
      const result = resolveLocation('Portland')
      expect(result?.primary.displayName).toBe('Portland')
      expect(result?.primary.iana).toBe('America/Los_Angeles')
      expect(result!.alternatives.length).toBeGreaterThan(0)
    })

    it('resolves Cambridge with alternatives', () => {
      const result = resolveLocation('Cambridge')
      expect(result).not.toBeNull()
      expect(result?.primary.displayName).toBe('Cambridge')
    })

    it('resolves Geneva with alternatives', () => {
      const result = resolveLocation('Geneva')
      expect(result).not.toBeNull()
      expect(result?.primary.displayName).toBe('Geneva')
    })
  })

  // --- Edge cases ---

  describe('edge cases', () => {
    it('returns null for empty string', () => {
      expect(resolveLocation('')).toBeNull()
    })

    it('returns null for whitespace only', () => {
      expect(resolveLocation('   ')).toBeNull()
    })

    it('returns null for garbage input', () => {
      expect(resolveLocation('xyzzy123abc')).toBeNull()
    })

    it('abbreviation displayName is uppercase', () => {
      const result = resolveLocation('est')
      expect(result?.primary.displayName).toBe('EST')
    })

    it('handles leading/trailing whitespace', () => {
      const result = resolveLocation('  London  ')
      expect(result?.primary.iana).toBe('Europe/London')
    })
  })

  // --- suggestCity ---

  describe('suggestCity', () => {
    it.each([
      ['Londno', 'London'],
      // Two slips, where a guess may take one.
      ['chigaco', 'Chicago'],
      ['Zirch', 'Zürich'],
      // Not finished yet.
      ['Toky', 'Tokyo'],
      ['san fran', 'San Francisco'],
    ])('%s: %s', (input, city) => {
      expect(suggestCity(input)?.city).toBe(city)
    })

    it.each(['xyzzy123abc', 'asdf', 'hello'])('has nothing for %s', (input) => {
      expect(suggestCity(input)).toBeNull()
    })
  })

  // --- Cache ---

  describe('cache', () => {
    it('returns identical result for same input', () => {
      const result1 = resolveLocation('London')
      const result2 = resolveLocation('London')
      expect(result1).toBe(result2) // same reference (cached)
    })
  })
})

describe('qualified place names', () => {
  beforeAll(() => loadNames(['portland', 'springfield', 'vancouver', 'newcastle', 'toledo', 'cambridge']) ?? undefined)

  it('lets a state pick between same-named cities', () => {
    expect(resolveLocation('portland maine')?.primary.iana).toBe('America/New_York')
    expect(resolveLocation('portland oregon')?.primary.iana).toBe('America/Los_Angeles')
    expect(resolveLocation('springfield illinois')?.primary.iana).toBe('America/Chicago')
  })

  it('takes a state for the place it is, not for its zone', async () => {
    await loadNames(['athens', 'columbus'])
    // Athens, Georgia is larger and keeps the same time as Michigan.
    expect(resolveLocation('athens michigan')?.primary.region).toBe('Michigan')
    expect(resolveLocation('columbus georgia')?.primary.region).toBe('Georgia')
    expect(resolveLocation('portland east coast')?.primary.region).toBe('Maine')
  })

  it('accepts postal abbreviations', () => {
    expect(resolveLocation('portland me')?.primary.iana).toBe('America/New_York')
    expect(resolveLocation('portland or')?.primary.iana).toBe('America/Los_Angeles')
    expect(resolveLocation('vancouver wa')?.primary.iana).toBe('America/Los_Angeles')
    expect(resolveLocation('newcastle nsw')?.primary.iana).toBe('Australia/Sydney')
  })

  it('puts a town of the state before a place once called that in the country with the same code', async () => {
    await loadNames(['salem', 'elsinore'])
    expect(resolveLocation('salem il')?.primary.region).toBe('Illinois')
    expect(resolveLocation('jerusalem il')?.primary.iana).toBe('Asia/Jerusalem')
    // Lake Elsinore, not the Elsinore in Canada.
    expect(resolveLocation('elsinore ca')?.primary.region).toBe('California')
  })

  it('accepts a country, a country alias and an ISO code', () => {
    expect(resolveLocation('Athens Greece')?.primary.iana).toBe('Europe/Athens')
    expect(resolveLocation('Athens Georgia')?.primary.iana).toBe('America/New_York')
    expect(resolveLocation('London UK')?.primary.iana).toBe('Europe/London')
    expect(resolveLocation('Delhi India')?.primary.iana).toBe('Asia/Kolkata')
    expect(resolveLocation('Toledo Spain')?.primary.iana).toBe('Europe/Madrid')
  })

  it('refuses rather than answering with the city the qualifier ruled out', () => {
    expect(resolveLocation('cambridge japan')).toBeNull()
    expect(resolveLocation('portland hawaii')).toBeNull()
  })

  it('does not let a two-letter English word veto a city', () => {
    // `or`, `in`, `me`, `hi` are postal codes and ordinary words. They may
    // match, but they must not refuse.
    expect(resolveLocation('london')?.primary.iana).toBe('Europe/London')
    expect(resolveLocation('tokyo')?.primary.iana).toBe('Asia/Tokyo')
  })

  it('leaves an unqualified name to the population sort', () => {
    const portland = resolveLocation('Portland')
    expect(portland?.primary.iana).toBe('America/Los_Angeles')
    expect(portland?.alternatives.length).toBeGreaterThan(0)
  })

  it('does not shadow a multi-word city name', () => {
    expect(resolveLocation('salt lake city')?.primary.iana).toBe('America/Denver')
    expect(resolveLocation('kansas city')?.primary.iana).toBe('America/Chicago')
    expect(resolveLocation('new york')?.primary.iana).toBe('America/New_York')
  })
})

describe('one name written several ways', () => {
  it.each([
    [['Rostov-on-Don', 'Rostov on Don'], 'Europe/Moscow'],
    [['Fort Myers', 'Ft. Myers', 'ft myers'], 'America/New_York'],
    [['Sault Ste. Marie Michigan', 'sault sainte marie michigan'], 'America/Detroit'],
    [['Tromsø', 'tromso'], 'Europe/Oslo'],
    [['El-Giza', 'el giza', 'Giza'], 'Africa/Cairo'],
    // The last word is not a short form: Montana, not Mount.
    [['Billings MT', 'billings montana'], 'America/Denver'],
  ])('%s', async (written, iana) => {
    for (const name of written) {
      await loadPlacesFor(name)
      expect(resolveLocation(name)?.primary.iana, name).toBe(iana)
    }
  })

  it('takes a rare short form for less than a name in full', async () => {
    await loadNames(['palmas', 'stoke'])
    expect(resolveLocation('palmas')?.primary.country).toBe('Brazil')
    expect(resolveLocation('stoke')?.primary.country).toBe('United Kingdom')
  })
})

describe('everyday words that are also villages', () => {
  it('means the village only with the country said', async () => {
    await loadNames(['best', 'time'])
    expect(resolveLocation('best')).toBeNull()
    expect(resolveLocation('best netherlands')?.primary.iana).toBe('Europe/Amsterdam')
    expect(resolveLocation('time norway')?.primary.iana).toBe('Europe/Oslo')
  })
})

describe('a state that ends like another', () => {
  it('is read whole, unless the city is not in it', async () => {
    await loadNames(['monroe', 'frankston south'])
    expect(resolveLocation('Monroe, North Carolina')?.primary.iana).toBe('America/New_York')
    expect(resolveLocation('Frankston South, Australia')?.primary.displayName).toBe('Frankston South')
  })
})

describe('places of fewer than 1,000 people', () => {
  beforeAll(() => loadNames(['giverny', 'big sur', 'gordonville', 'shangji', 'quarter', 'san isidro', 'san isidro buenos aires', 'thule']) ?? undefined)

  it('finds one that nothing else is called', () => {
    expect(resolveLocation('Giverny')?.primary.iana).toBe('Europe/Paris')
    expect(resolveLocation('Big Sur')?.primary.iana).toBe('America/Los_Angeles')
  })

  it.each([
    ['a larger place', 'Gordonville', 'Gordonville Pennsylvania', 'Hattiesburg'],
    ['a big city one slip away', 'Shangji', 'Shangji China', 'Changji'],
    ['an English word', 'Quarter', 'Quarter Scotland', undefined],
  ])('takes no name from %s, and is found with its state or country', (_, alone, inFull, meant) => {
    expect(resolveLocation(alone)?.primary.displayName).toBe(meant)
    expect(resolveLocation(inFull)?.primary.displayName).toBe(alone)
  })

  it('takes no name from a larger place with its state, nor from the timezone database', () => {
    expect(resolveLocation('San Isidro, Buenos Aires')?.primary.country).toBe('Argentina')
    expect(resolveLocation('Thule')?.primary.iana).toBe('America/Thule')
  })
})

describe('searchCities', () => {
  const offered = async (typed: string) => {
    await loadNames([normalize(typed)])
    return searchCities(typed).map(({ city, region, country }) => [city, region, country].filter(Boolean).join(', '))
  }

  it('puts large cities that start this way before villages called just that', async () => {
    expect(await offered('par')).toContain('Paris, France')
    expect((await offered('port'))[0]).toBe('Port Harcourt, Nigeria')
    expect((await offered('bath'))[0]).toBe('Bath, United Kingdom')
  })

  it('tells namesakes apart', async () => {
    expect((await offered('portland')).slice(0, 2)).toEqual(['Portland, Oregon, USA', 'Portland, Maine, USA'])
  })

  it('leaves out the districts of a city it offers', async () => {
    expect((await offered('zur')).filter((label) => label.startsWith('Zürich'))).toEqual(['Zürich, Switzerland'])
  })

  it('takes abbreviations, translations and slips', async () => {
    expect((await offered('nyc'))[0]).toBe('New York City, USA')
    expect((await offered('londr'))[0]).toBe('London, United Kingdom')
    expect(await offered('zrich')).toEqual(['Zürich, Switzerland'])
    // Also called New York van Java.
    expect(await offered('new')).not.toContain('Jakarta, Indonesia')
  })
})
