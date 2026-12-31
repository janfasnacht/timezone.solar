/**
 * The places of GeoNames and their name index. `scripts/lib/city-table.ts`
 * writes the format: lookup tables for zone, country and region, then a line
 * per column, with a tab between places.
 *
 * The head is bundled. All other names lie in pieces by their first letters,
 * fetched by `loadNames` when the head lacks a name. What the head answers for
 * a name is final: a piece only ever adds smaller places of that name. Cache a
 * derivation of this table against `getCityTableVersion`, not a listener.
 */

import { CITY_HEAD, CONTESTED_NAMES, PIECES, PIECES_VERSION } from './city-data.generated'
import { COUNTRY_KEYS } from './countries'
import { normalize } from './normalize'

export interface CityRow {
  /** Its GeoNames ID; 0 for a place only the timezone database names. */
  id: number
  city: string
  /** The name in plain letters, where GeoNames writes it differently. */
  cityAscii: string
  country: string
  iso2: string
  iso3: string
  /** State or province. */
  province: string
  timezone: string
  lat: number
  lng: number
  /** To the nearest thousand, and 0 for a hamlet. */
  pop: number
  /** Part of a larger city. */
  district: boolean
}

const POP_UNIT = 1000
const COORD_SCALE = 100

/** How a place comes by a name: its own, a usual translation, or an old or obscure one. */
export type NameKind = 'own' | 'usual' | 'rare'

const WEIGHT: Record<NameKind, number> = { own: 1, usual: 0.1, rare: 0.02 }

/**
 * How much a place counts among all that share a name. `Londres` is London and
 * no village in Colombia, but `Venice` is not Dayton, which was once called
 * that. The weights are the ones at which neither kind of mistake was left among
 * cities of 100,000 people. Part of a larger city counts for half.
 */
export function weigh(pop: number, kind: NameKind, district: boolean): number {
  return (pop * WEIGHT[kind]) / (district ? 2 : 1)
}

/** A namesake this many times smaller leaves no doubt which one is meant. */
export const CLEARLY_LARGER = 10

// --- Name index ---

const byName = new Map<string, CityRow[]>()
/** Hamlets by a name that means something else when it stands alone. */
const byNameAndWhere = new Map<string, CityRow[]>()
const byId = new Map<number, CityRow>()
/** For each name, the places that have it other than as their own. */
const translations = new Map<string, Map<CityRow, NameKind>>()
const qualifiers = new Set<string>(COUNTRY_KEYS)

/** `*` marks a name that needs a state or country beside it, `~` a rare one. */
function file(marked: string, row: CityRow, kind: NameKind): string {
  const [, needsWhere, isRare, key] = marked.match(/^(\*?)(~?)(.*)$/)!
  if (kind !== 'own') translations.set(key, (translations.get(key) ?? new Map()).set(row, isRare ? 'rare' : kind))
  const index = needsWhere ? byNameAndWhere : byName
  const rows = index.get(key)
  if (!rows) index.set(key, [row])
  else rows.push(row)
  return key
}

/** The rank of a place among all found by this name. */
export function weightOf(key: string, row: CityRow): number {
  return weigh(row.pop, translations.get(key)?.get(row) ?? 'own', row.district)
}

function add(blob: string): CityRow[] {
  const [zones, countryFields, regions, names, ...columns] = blob.split('\n').map((line) => line.split('\t'))
  const countries = countryFields.map((c) => c.split('|'))

  for (const text of [...countries.flat(), ...regions]) qualifiers.add(normalize(text))
  qualifiers.delete('')

  const touched = new Set<string>()
  const rows = names.map((city, i) => {
    const [ownKeys, otherKeys, countryIndex, region, zone, lat, lng, pop, id, district] = columns.map((column) => column[i])
    const [country, iso2, iso3] = countries[parseInt(countryIndex, 36)]
    const own = ownKeys === '' ? [normalize(city)] : ownKeys === '-' ? [] : ownKeys.split('|')
    const row: CityRow = {
      id: parseInt(id, 36),
      city,
      cityAscii: own.at(-1)?.replace('*', '') ?? city,
      country,
      iso2,
      iso3,
      province: regions[parseInt(region, 36)],
      timezone: zones[parseInt(zone, 36)],
      lat: (parseInt(lat, 36) - 90 * COORD_SCALE) / COORD_SCALE,
      lng: (parseInt(lng, 36) - 180 * COORD_SCALE) / COORD_SCALE,
      pop: pop ? parseInt(pop, 36) * POP_UNIT : 0,
      district: district === '1',
    }
    if (row.id && !byId.has(row.id)) byId.set(row.id, row)
    for (const key of own) touched.add(file(key, row, 'own'))
    for (const key of otherKeys ? otherKeys.split('|') : []) touched.add(file(key, row, 'usual'))
    return row
  })
  for (const key of touched) {
    for (const index of [byName, byNameAndWhere]) {
      index.get(key)?.sort((a, b) => weightOf(key, b) - weightOf(key, a) || a.id - b.id)
    }
  }
  return rows
}

let head: CityRow[] | null = null

/** The bundled places: every city of 100,000 people, and those we name ourselves. */
export function getHeadCities(): readonly CityRow[] {
  if (!head) head = add(CITY_HEAD)
  return head
}

/** The places this name alone means so far, the likeliest first. */
export function lookupCities(normalizedKey: string): readonly CityRow[] | undefined {
  getHeadCities()
  return byName.get(normalizedKey)
}

/** Also those that need their state or country beside the name, which come last. */
export function lookupAllCities(normalizedKey: string): readonly CityRow[] | undefined {
  const [found, hamlets] = [lookupCities(normalizedKey), byNameAndWhere.get(normalizedKey)]
  return found && hamlets ? [...found, ...hamlets] : (found ?? hamlets)
}

/** The place with this GeoNames ID, if it has loaded. */
export function lookupCityById(id: number): CityRow | undefined {
  getHeadCities()
  return byId.get(id)
}

/** Whether a place found by this name is itself called that, rather than in translation. */
export function isOwnName(normalizedKey: string, row: CityRow): boolean {
  return !translations.get(normalizedKey)?.has(row)
}

/** The index itself, for the prefix scan autocomplete does. */
export function getNameIndex(): ReadonlyMap<string, readonly CityRow[]> {
  getHeadCities()
  return byName
}

// --- Pieces ---

/** `la paz` → `la_`. Only letters, digits and spaces survive `normalize`. */
export function pieceName(key: string, letters: number): string {
  return key.slice(0, letters).padEnd(letters, '_').replaceAll(' ', '_')
}

let pieces: Set<string> | null = null

/** The one file that holds a name, or null when no place starts that way. */
function pieceOf(key: string): string | null {
  pieces ??= new Set(PIECES.split(' '))
  for (let letters = 2; letters <= key.length + 1; letters++) {
    const piece = pieceName(key, letters)
    if (pieces.has(piece)) return piece
  }
  return null
}

let read: (piece: string) => Promise<string> = async (piece) => {
  const response = await fetch(`/assets/places/${PIECES_VERSION}/${piece}.txt`)
  if (!response.ok) throw new Error(`Places ${piece}: ${response.status}`)
  return response.text()
}

/** Where pieces come from outside a browser. */
export function setPieceReader(reader: typeof read): void {
  read = reader
}

const loaded = new Set<string>()
const loading = new Map<string, Promise<void>>()
let version = 0

/** Bumped whenever the table grows. */
export function getCityTableVersion(): number {
  return version
}

function loadPiece(piece: string): Promise<void> {
  const running = loading.get(piece)
  if (running) return running
  const started = read(piece)
    .then((text) => {
      getHeadCities()
      add(text)
      loaded.add(piece)
      version++
    })
    // Also after a failure, so that the next try fetches again.
    .finally(() => loading.delete(piece))
  loading.set(piece, started)
  return started
}

/** Null when there is nothing left to fetch for these names. */
export function loadNames(normalizedKeys: Iterable<string>): Promise<void> | null {
  const missing = new Set<string>()
  for (const key of normalizedKeys) {
    const piece = key && pieceOf(key)
    if (piece && !loaded.has(piece)) missing.add(piece)
  }
  if (missing.size === 0) return null
  return Promise.all([...missing].map(loadPiece)).then(() => undefined)
}

const ID_INDEXES = 256

/** The file that says which piece holds a place, for the IDs that share it. */
export function idIndexName(id: number): string {
  return `id-${id % ID_INDEXES}`
}

/** Whether a place is here under its own name, and so beside its namesakes. */
function isLoaded(id: number): boolean {
  const row = lookupCityById(id)
  return row !== undefined && lookupAllCities(normalize(row.city))?.some((other) => other.id === id) === true
}

/**
 * Fetches a place by its ID, or returns null when it is here. Pieces go by name,
 * so the name it is thought to have is tried first; only when that has gone
 * stale is the ID looked up.
 */
export function loadCityById(id: number, name: string): Promise<void> | null {
  return isLoaded(id) ? null : fetchCityById(id, name)
}

async function fetchCityById(id: number, name: string): Promise<void> {
  if (!lookupCityById(id)) await loadNames([name])
  if (!lookupCityById(id)) {
    const index = await read(idIndexName(id))
    const line = index.split('\n').find((line) => line.startsWith(`${id.toString(36)} `))
    if (line) await loadPiece(line.split(' ')[1])
  }
  const row = lookupCityById(id)
  if (row) await loadNames([normalize(row.city)])
}

/** Whether a place found by this name could well be the one meant: really called that, and not `CLEARLY_LARGER` times smaller than the likeliest. */
export function isLikely(normalizedKey: string, row: CityRow): boolean {
  const rows = lookupCities(normalizedKey) ?? []
  const [first] = rows
  return row === first || (rows.includes(row) && isOwnName(normalizedKey, row) && weightOf(normalizedKey, row) * CLEARLY_LARGER >= weightOf(normalizedKey, first))
}

let contested: Set<string> | null = null

/**
 * Whether the largest place of this name leaves doubt: another in a different
 * zone is likely too. The same before and after the smaller ones have loaded.
 */
export function isContestedName(normalizedKey: string): boolean {
  contested ??= new Set(CONTESTED_NAMES.split('|'))
  if (contested.has(normalizedKey)) return true
  const [first, ...others] = lookupCities(normalizedKey) ?? []
  return others.some((row) => row.timezone !== first.timezone && isLikely(normalizedKey, row))
}

/** Every name of a country, and the ISO codes and regions of the places loaded so far. */
export function getQualifierVocabulary(): ReadonlySet<string> {
  getHeadCities()
  return qualifiers
}
