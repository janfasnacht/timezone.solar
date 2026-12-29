/**
 * Where our places differ from the timezone sources. `vendor/known-differences.json`
 * lists what differs today; `scripts/timezones.test.ts` fails on anything else.
 */

import { COUNTRY_ZONES } from '../../src/engine/country-zones.generated'
import { COUNTRY_ROWS } from '../../src/engine/countries'
import { getAllEntities } from '../../src/engine/entities'
import { geoPlaces } from './geonames'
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
    ...geoPlaces().map((p) => ({ name: `${p.name}, ${p.country.name}`, zone: p.zone, lat: p.lat, lng: p.lng, source: 'our table' })),
    ...getAllEntities().map((e) => ({
      name: e.kind === 'airport' ? `${e.iata} airport, ${e.country}` : `${e.displayName}, ${e.country}`,
      zone: e.iana,
      lat: e.lat,
      lng: e.lng,
      source: e.kind === 'airport' ? 'our airports' : 'entities.ts',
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

/** Where GeoNames itself files another clock than the one we take from the map. */
export function geonamesDisagrees(): string[] {
  return geoPlaces()
    .filter((p) => clockOf(p.geonamesZone) !== clockOf(p.zone))
    .map((p) => `${p.name}, ${p.country.name}: ${p.geonamesZone} in GeoNames, ${p.zone} in our table`)
}

/** Times a country keeps that no place in GeoNames has. */
export function missingTimes(): string[] {
  const covered = new Set(geoPlaces().map((p) => p.country.iso2 + clockOf(p.zone)))
  return COUNTRY_ROWS.flatMap(([name, , code]) =>
    (code ? COUNTRY_ZONES[name] : []).flatMap((zone) => {
      if (covered.has(code + clockOf(zone))) return []
      covered.add(code + clockOf(zone))
      return [`${name}: ${zone}`]
    }),
  )
}
