/**
 * Where our places differ from the timezone sources. `vendor/known-differences.json`
 * lists what differs today; `scripts/timezones.test.ts` fails on anything else.
 */

import { AIRPORT_DATA } from '../../src/engine/airport-data.generated'
import { COUNTRY_ZONES } from '../../src/engine/country-zones.generated'
import { countryLabel } from '../../src/engine/countries'
import { getAllEntities } from '../../src/engine/entities'
import { sourceRows } from './city-table'
import { clockOf, zonesAt, type FindZones } from './timezone-source'

interface Place {
  name: string
  zone: string
  lat: number
  lng: number
  /** Who says it keeps that zone. */
  source: string
}

function allPlaces(): Place[] {
  return [
    // As the package ships them: we round to 0.01°, enough to cross a border.
    ...sourceRows().map((r) => ({
      name: `${r.city}, ${countryLabel(r.country)}`,
      zone: r.timezone,
      lat: r.lat,
      lng: r.lng,
      source: 'city-timezones',
    })),
    ...getAllEntities()
      .filter((e) => e.kind === 'city')
      .map((e) => ({ name: `${e.displayName}, ${e.country}`, zone: e.iana, lat: e.lat, lng: e.lng, source: 'entities.ts' })),
    ...AIRPORT_DATA.map((a) => ({
      name: `${a.iata} airport, ${a.country}`,
      zone: a.iana,
      lat: a.lat,
      lng: a.lng,
      source: 'OpenFlights',
    })),
  ]
}

/** Places whose clock is none of those the map gives their coordinates. */
export function wrongClocks(find: FindZones = zonesAt, places: Place[] = allPlaces()): string[] {
  return places.flatMap((p) => {
    const zones = find(p.lat, p.lng)
    if (zones.some((zone) => clockOf(zone) === clockOf(p.zone))) return []
    return [`${p.name}: ${p.zone} in ${p.source}, ${zones.join(' or ')} on the map`]
  })
}

/** Times a country keeps that none of its cities in our table has. */
export function missingTimes(): string[] {
  const covered = new Map<string, Set<string>>()
  for (const r of sourceRows()) {
    const country = countryLabel(r.country)
    if (!covered.has(country)) covered.set(country, new Set())
    covered.get(country)!.add(clockOf(r.timezone))
  }
  return Object.entries(COUNTRY_ZONES).flatMap(([country, zones]) => {
    // A country with one time answers with it, city or not.
    const [main, ...others] = zones
    const seen = new Set(covered.get(countryLabel(country))).add(clockOf(main))
    return others.flatMap((zone) => {
      if (seen.has(clockOf(zone))) return []
      seen.add(clockOf(zone))
      return [`${country}: ${zone}`]
    })
  })
}
