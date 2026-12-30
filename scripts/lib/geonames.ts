/**
 * The places of `vendor/geonames-places.tsv.gz`, each with its zone. The extract
 * is made from GeoNames' daily dump by `scripts/extract-geonames.ts`.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { normalize } from '../../src/engine/normalize'
import { zonesAt, zonesByCountry, type FindZones } from './timezone-source'

export const EXTRACT_FILE = join(import.meta.dirname, '..', '..', 'vendor', 'geonames-places.tsv.gz')

/** Places of this many people or more are bundled, the rest load on demand. */
export const HEAD_MIN_POP = 100_000

export interface GeoCountry {
  iso2: string
  iso3: string
  name: string
}

export interface GeoPlace {
  id: number
  name: string
  /** Its own name as keys: as written, in plain letters, and any part of it that is used alone. */
  ownKeys: string[]
  /** Its other usual names, and the rarer ones, normalized. */
  otherKeys: string[]
  rareKeys: string[]
  country: GeoCountry
  /** State or province. */
  region: string
  lat: number
  lng: number
  pop: number
  /** A part of a city, which GeoNames files as a place of its own. */
  district: boolean
  /** At most 1,000 people, and no seat of a province or district. */
  hamlet: boolean
  zone: string
  /** What GeoNames says, for the comparison in `timezone-checks.ts`. */
  geonamesZone: string
}

/**
 * The map's zone, if the timezone database lists it for the country, and the
 * first listed where the map records several in use. Otherwise a border may be
 * drawn a little off: then the zone filed with the place, if that is listed.
 * Otherwise the map stands, as in Hanoi, which it puts in `Asia/Bangkok`.
 */
export function zoneOf(
  place: { lat: number; lng: number; geonamesZone: string },
  listed: readonly string[],
  find: FindZones = zonesAt,
): string {
  const found = find(place.lat, place.lng)
  return (
    listed.find((zone) => found.includes(zone)) ??
    listed.find((zone) => zone === place.geonamesZone) ??
    found[0]
  )
}

/** The capital of a country, or of one of the three levels below it. */
const SEAT = /^PPL(C|G|A[23]?)$/

let places: GeoPlace[] | null = null

export function geoPlaces(): GeoPlace[] {
  if (places) return places
  const byCountry = zonesByCountry()
  const countries = new Map<string, GeoCountry>()
  places = []
  for (const line of gunzipSync(readFileSync(EXTRACT_FILE)).toString('utf8').split('\n')) {
    if (line.startsWith('#')) {
      const [iso2, iso3, name] = line.slice(1).split('\t')
      countries.set(iso2, { iso2, iso3, name })
      continue
    }
    const [id, name, ascii, feature, iso2, region, lat, lng, pop, geonamesZone, others, rare] = line.split('\t')
    const seen = new Set<string>()
    // One letter is not a name anybody types.
    const keysOf = (names: string[]) => names.map(normalize).filter((k) => k.length > 1 && !seen.has(k) && seen.add(k))
    // `Naples Florida` is a name and where it is; the resolver takes those apart.
    const saysWhere = [region, countries.get(iso2)!.name].map((where) => ` ${normalize(where)}`)
    const isBare = (name: string) => !saysWhere.some((where) => where !== ' ' && normalize(name) === normalize(ascii) + where)
    const place = { lat: Number(lat), lng: Number(lng), geonamesZone }
    const ownKeys = keysOf([name, ascii])
    // `Sudbury` is Greater Sudbury's own name too, only shorter. A rare one counts
    // as a translation: `Stoke` is Stoke-on-Trent, but `Palmas` is not Las Palmas.
    const isPart = (key: string) => ownKeys.some((own) => ` ${own} `.includes(` ${key} `))
    const [usual, unusual] = [others, rare].map((list) => keysOf(list.split('|').filter(isBare)))
    places.push({
      ...place,
      id: Number(id),
      name,
      ownKeys: [...ownKeys, ...usual.filter(isPart)],
      otherKeys: [...usual.filter((key) => !isPart(key)), ...unusual.filter(isPart)],
      rareKeys: unusual.filter((key) => !isPart(key)),
      country: countries.get(iso2)!,
      region,
      pop: Number(pop),
      district: feature === 'PPLX',
      hamlet: Number(pop) <= 1000 && !SEAT.test(feature),
      zone: zoneOf(place, byCountry.get(iso2) ?? []),
    })
  }
  return places
}
