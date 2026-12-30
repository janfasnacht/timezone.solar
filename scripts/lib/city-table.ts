/**
 * Encodes the places of GeoNames into what the app loads. The head is bundled:
 * every city of 100,000 people or more, and the smaller places an answer may
 * need before anything else has loaded. All others lie in pieces by the first
 * letters of a name, and a visitor fetches one only for a name the head lacks.
 *
 * Decoder: `src/engine/city-table.ts`. Output must stay a pure function of the
 * pinned sources; `vendor.test.ts` regenerates the head and compares.
 */

import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import commonWords from 'wordlist-english/english-words-10.json'
import usualWords from 'wordlist-english/english-words-20.json'
import knownWords from 'wordlist-english/english-words-35.json'
import { COUNTRY_ROWS } from '../../src/engine/countries'
import { getAllEntities, isAt, type Entity } from '../../src/engine/entities'
import { normalize } from '../../src/engine/normalize'
import { CLEARLY_LARGER, idIndexName, pieceName, weigh, type NameKind } from '../../src/engine/city-table'
import { editDistance, slipsAllowed } from '../../src/engine/resolver'
import { geoPlaces, HEAD_MIN_POP, type GeoPlace } from './geonames'
import { zoneRecords } from './timezone-source'

export const OUTPUT_FILE = join(import.meta.dirname, '..', '..', 'src', 'engine', 'city-data.generated.ts')

const POP_UNIT = 1000
/** Hundredths of a degree, about 1.1 km. */
const COORD_SCALE = 100
/** A piece larger than this, compressed, is split by one more letter. */
const PIECE_LIMIT = 20_000

const COUNTRY_NAMES = new Map(COUNTRY_ROWS.flatMap(([name, , code]) => (code ? [[code, name] as const] : [])))

/** Which names of a place a file lists. */
interface Entry {
  place: GeoPlace
  own: string[]
  other: string[]
}

/** `*` marks a name that is not enough alone, `~` a rare one. */
const mark = (p: GeoPlace, key: string) => `${needsWhere(p, key) ? '*' : ''}${kindOf(p, key) === 'rare' ? '~' : ''}${key}`
const usualEntry = (place: GeoPlace): Entry => ({ place, own: place.ownKeys, other: place.otherKeys })
/** None for a hamlet, so that it ranks behind every other place. */
const thousands = (p: GeoPlace) => (p.hamlet ? 0 : Math.round(p.pop / POP_UNIT))
const kindOf = (p: GeoPlace, key: string): NameKind =>
  p.ownKeys.includes(key) ? 'own' : p.otherKeys.includes(key) ? 'usual' : 'rare'
const score = (p: GeoPlace, key: string) => weigh(thousands(p) * POP_UNIT, kindOf(p, key), p.district)

/** Column by column, and by region: like stands beside like and compresses. */
function encode(entries: Entry[], moreRegions: string[] = []): string {
  const order = ({ place }: Entry) => `${place.country.iso2}\t${place.region}\t${String(place.id).padStart(9, '0')}\t${place.name}`
  const rows = entries.map((r) => [order(r), r] as const).sort(([a], [b]) => (a < b ? -1 : 1)).map(([, r]) => r)
  const zones = index(rows.map((r) => r.place.zone))
  const countries = index(rows.map((r) => countryField(r.place)))
  const regions = index([...rows.map((r) => r.place.region), ...moreRegions])
  const columns: ((r: Entry) => string | number)[] = [
    (r) => r.place.name,
    // Empty for the usual case, that its name is its one own key.
    (r) => {
      const own = r.own.map((key) => mark(r.place, key)).join('|')
      return own === normalize(r.place.name) ? '' : own || '-'
    },
    (r) => r.other.map((key) => mark(r.place, key)).join('|'),
    (r) => countries.get(countryField(r.place))!,
    (r) => regions.get(r.place.region)!,
    (r) => zones.get(r.place.zone)!,
    (r) => Math.round(r.place.lat * COORD_SCALE) + 90 * COORD_SCALE,
    (r) => Math.round(r.place.lng * COORD_SCALE) + 180 * COORD_SCALE,
    (r) => thousands(r.place) || '',
    (r) => r.place.id,
    (r) => (r.place.district ? 1 : ''),
  ]
  return [
    ...[zones, countries, regions].map((table) => [...table.keys()]),
    ...columns.map((cell) => rows.map((r) => cell(r).toString(36))),
  ].map((line) => line.join('\t')).join('\n')
}

const placeOfZone = (zone: string) => zone.split('/').pop()!.replaceAll('_', ' ')

function countryField({ country }: GeoPlace): string {
  return [COUNTRY_NAMES.get(country.iso2) ?? country.name.trim(), country.iso2, country.iso3].join('|')
}

function index(values: string[]): Map<string, number> {
  const map = new Map<string, number>()
  for (const v of values) if (!map.has(v)) map.set(v, map.size)
  return map
}

/** The largest place in each zone of a country that has several, for its menu. */
function largestPerZone(places: GeoPlace[]): GeoPlace[] {
  const byCountry = new Map<string, Map<string, GeoPlace>>()
  for (const p of places) {
    const zones = byCountry.get(p.country.iso2) ?? new Map<string, GeoPlace>()
    byCountry.set(p.country.iso2, zones)
    const best = zones.get(p.zone)
    if (!best || p.pop > best.pop) zones.set(p.zone, p)
  }
  return [...byCountry.values()].filter((zones) => zones.size > 1).flatMap((zones) => [...zones.values()])
}

/**
 * For a zone no town in GeoNames is in, the place the timezone database names
 * it after, such as `Australia/Lord_Howe`. Not where GeoNames has that place in
 * another zone: the map records two in use in Urumqi, and it can answer once.
 */
function placesOnlyInZones(places: GeoPlace[], towns: GeoPlace[]): GeoPlace[] {
  const covered = new Set(towns.map((p) => p.zone))
  const known = new Set(places.flatMap((p) => p.ownKeys.map((key) => p.country.iso2 + key)))
  const countries = new Map(places.map((p) => [p.country.iso2, p.country]))
  return zoneRecords().flatMap(({ code, zone, lat, lng }) => {
    const country = countries.get(code)
    const name = placeOfZone(zone)
    if (!country || !COUNTRY_NAMES.has(code) || covered.has(zone) || known.has(code + normalize(name))) return []
    return [{
      id: 0, name, ownKeys: [normalize(name)], otherKeys: [], rareKeys: [], country, region: '',
      lat, lng, pop: 0, district: false, hamlet: false, zone, geonamesZone: zone,
    }]
  })
}

/** What we call a curated city is its own name, however GeoNames spells it: Odessa, not Odesa. */
function withOurNames(places: GeoPlace[]): GeoPlace[] {
  const cities = new Map<string, Entity[]>()
  for (const e of getAllEntities()) {
    if (e.kind === 'city') cities.set(normalize(e.displayName), [...(cities.get(normalize(e.displayName)) ?? []), e])
  }
  return places.map((p) => {
    const ours = (key: string) => cities.get(key)?.some((e) => isAt(e, p)) === true
    const names = [...p.otherKeys, ...p.rareKeys].filter(ours)
    if (names.length === 0) return p
    const others = (keys: string[]) => keys.filter((key) => !names.includes(key))
    return { ...p, ownKeys: [...p.ownKeys, ...names], otherKeys: others(p.otherKeys), rareKeys: others(p.rareKeys) }
  })
}

/** The places we name ourselves: curated cities, capitals, and those a zone is named after. */
function namedByUs(byKey: Map<string, GeoPlace[]>): GeoPlace[] {
  const largest = (name: string, accept: (p: GeoPlace) => boolean) =>
    (byKey.get(normalize(name)) ?? []).filter(accept).sort((a, b) => b.pop - a.pop)[0]
  return [
    ...getAllEntities().flatMap((e) =>
      e.kind === 'city'
        ? (largest(e.displayName, (p) => isAt(e, p)) ?? [])
        : [],
    ),
    ...COUNTRY_ROWS.flatMap(([, capital, code]) => largest(capital, (p) => !code || p.country.iso2 === code) ?? []),
    ...zoneRecords().flatMap(({ zone }) => largest(placeOfZone(zone), (p) => p.zone === zone) ?? []),
  ]
}

function group<T>(items: Iterable<T>, keysOf: (item: T) => Iterable<string>): Map<string, T[]> {
  const map = new Map<string, T[]>()
  for (const item of items) {
    for (const key of keysOf(item)) {
      const list = map.get(key)
      if (list) list.push(item)
      else map.set(key, [item])
    }
  }
  return map
}

/** SCOWL's small list, about 38,000 words: those that most people know. */
const ENGLISH_WORDS = new Set([...commonWords, ...usualWords, ...knownWords])

/** The names a hamlet does not get alone, only with its state or country. */
let heldBack = new Set<string>()
const needsWhere = (p: GeoPlace, key: string) => p.hamlet && heldBack.has(key)

/**
 * A hamlet fills a gap and never takes a name from anyone: not from a larger place,
 * not from a big city that is one slip away, and not from an English word.
 */
function namesNotForHamlets(byKey: Map<string, GeoPlace[]>): Set<string> {
  // Two names one slip apart are the same with a letter left out of either or both.
  const shortened = (name: string) => [name, ...Array.from(name, (_, i) => name.slice(0, i) + name.slice(i + 1))]
  const bigCities = [...byKey].filter(([key, rows]) => rows.some((p) => p.pop >= HEAD_MIN_POP && p.ownKeys.includes(key)))
  const near = group(bigCities.map(([key]) => key), shortened)
  const isSlip = (key: string) =>
    slipsAllowed(key) > 0 && shortened(key).some((short) => near.get(short)?.some((city) => editDistance(key, city) === 1))
  // `San Isidro Buenos Aires` is a hamlet in Mexico, and a city with its province.
  const saysWhere = (key: string) =>
    [...key.matchAll(/ /g)].some(({ index }) =>
      byKey.get(key.slice(0, index))?.some((p) =>
        !p.hamlet && [p.region, p.country.name].some((where) => normalize(where) === key.slice(index + 1))),
    )
  return new Set(
    [...byKey]
      .filter(([, rows]) => rows.some((p) => p.hamlet))
      .filter(([key, rows]) => rows.some((p) => !p.hamlet) || saysWhere(key) || ENGLISH_WORDS.has(key) || isSlip(key))
      .map(([key]) => key),
  )
}

interface CityData {
  head: Entry[]
  /** Names in the head that a smaller place in another zone has too, large enough to cast doubt. */
  contested: string[]
  pieces: Map<string, string>
  /** For the places outside the head, which piece has each ID. */
  idIndexes: Map<string, string>
}

let built: CityData | null = null

export function buildCityData(): CityData {
  if (built) return built
  const places = withOurNames(geoPlaces())
  const allKeys = (p: GeoPlace) => [...p.ownKeys, ...p.otherKeys, ...p.rareKeys]
  const byKey = group(places, allKeys)
  heldBack = namesNotForHamlets(byKey)

  const towns = places.filter((p) => !p.hamlet)
  const head = new Map<GeoPlace, Entry>()
  for (const p of [
    ...places.filter((p) => thousands(p) * POP_UNIT >= HEAD_MIN_POP),
    ...largestPerZone(towns),
    ...placesOnlyInZones(places, towns),
    ...namedByUs(byKey),
  ]) head.set(p, usualEntry(p))

  // What the head answers for a name must be final, so whoever would beat its
  // answer joins it under that name.
  const headByKey = group(head.keys(), (p) => [...p.ownKeys, ...p.otherKeys].filter((key) => !needsWhere(p, key)))
  const contested: string[] = []
  for (const [key, inHead] of headByKey) {
    const scoreHere = (p: GeoPlace) => score(p, key)
    const best = Math.max(...inHead.map(scoreHere))
    const absent = (byKey.get(key) ?? []).filter((p) => !inHead.includes(p) && !needsWhere(p, key))
    for (const p of absent.filter((p) => scoreHere(p) >= best && scoreHere(p) > 0)) {
      const entry = head.get(p) ?? { place: p, own: [], other: [] }
      const own = p.ownKeys.includes(key)
      head.set(p, own ? { ...entry, own: [...entry.own, key] } : { ...entry, other: [...entry.other, key] })
      inHead.push(p)
    }
    const [first] = [...inHead].sort((a, b) => scoreHere(b) - scoreHere(a))
    const namesakes = absent.filter((p) => !inHead.includes(p) && p.ownKeys.includes(key))
    if (namesakes.some((p) => p.zone !== first.zone && scoreHere(p) * CLEARLY_LARGER >= scoreHere(first))) contested.push(key)
  }

  const listed = (p: GeoPlace, key: string) => {
    const entry = head.get(p)
    return entry !== undefined && (entry.own.includes(key) || entry.other.includes(key))
  }
  const rest = [...byKey].flatMap(([key, rows]) => rows.filter((p) => !listed(p, key)).map((place) => ({ key, place })))
  const headIds = new Set([...head.keys()].map((p) => p.id))
  built = { head: [...head.values()], contested: contested.sort(), pieces: new Map(), idIndexes: new Map() }
  const pieceOfId = new Map<number, string>()
  split(rest, 2, built.pieces, pieceOfId)
  const outside = [...pieceOfId].filter(([id]) => !headIds.has(id)).sort(([a], [b]) => a - b)
  for (const [name, entries] of group(outside, ([id]) => [idIndexName(id)])) {
    built.idIndexes.set(name, entries.map(([id, piece]) => `${id.toString(36)} ${piece}`).join('\n'))
  }
  return built
}

/** Every file a visitor may fetch, by its name. */
export function cityFiles(): Map<string, string> {
  const { pieces, idIndexes } = buildCityData()
  return new Map([...pieces, ...idIndexes])
}

function split(names: { key: string; place: GeoPlace }[], letters: number, pieces: Map<string, string>, pieceOfId: Map<number, string>): void {
  for (const [piece, members] of group(names, ({ key }) => [pieceName(key, letters)])) {
    const entries = new Map<GeoPlace, Entry>()
    for (const { key, place } of members) {
      const entry = entries.get(place) ?? { place, own: [], other: [] }
      entries.set(place, entry)
      ;(place.ownKeys.includes(key) ? entry.own : entry.other).push(key)
    }
    const text = encode([...entries.values()])
    // Every name of a piece can be as short as its label, and then no letter is left to split by.
    const longer = members.some(({ key }) => key.length > letters)
    if (longer && gzipSync(text).length > PIECE_LIMIT) split(members, letters + 1, pieces, pieceOfId)
    else {
      pieces.set(piece, text)
      for (const place of entries.keys()) pieceOfId.set(place.id, piece)
    }
  }
}

/** A template literal holds the text verbatim, delimiters and all. */
function asTemplateLiteral(text: string): string {
  return '`' + text.replace(/[\\`]/g, '\\$&').replace(/\$\{/g, '\\${') + '`'
}

export function piecesVersion(): string {
  const hash = createHash('sha256')
  for (const [piece, text] of cityFiles()) hash.update(`${piece}\n${text}\n`)
  return hash.digest('hex').slice(0, 10)
}

/** All of them, so that `portland maine` reads as one place before Maine has loaded. */
function statesOfTheUs(): string[] {
  return [...new Set(geoPlaces().filter((p) => p.country.iso2 === 'US').map((p) => p.region))].sort()
}

export function generateCityData(): { text: string } {
  const { head, contested, pieces } = buildCityData()
  return {
    text: [
      '// AUTO-GENERATED by scripts/generate-city-data.ts. Do not edit by hand.',
      '// Source: GeoNames and the geo-tz boundary map, pinned in vendor/manifest.json.',
      '// Encoding: scripts/lib/city-table.ts. Decoder: src/engine/city-table.ts.',
      '// To regenerate: npm run cities:generate',
      '',
      `/** ${head.length} places, bundled. */`,
      `export const CITY_HEAD = ${asTemplateLiteral(encode(head, statesOfTheUs()))}`,
      '',
      '/** Names above that a smaller place in another zone has too, large enough to cast doubt. */',
      `export const CONTESTED_NAMES = ${asTemplateLiteral(contested.join('|'))}`,
      '',
      `/** The ${pieces.size} files that hold every other name, by its first letters. */`,
      `export const PIECES = ${asTemplateLiteral([...pieces.keys()].sort().join(' '))}`,
      '',
      '/** Changes with their content, so they can be cached for good. */',
      `export const PIECES_VERSION = '${piecesVersion()}'`,
      '',
    ].join('\n'),
  }
}
