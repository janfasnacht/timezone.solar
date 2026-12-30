import Fuse from 'fuse.js'
import type { LocationRef, LocationKind, ResolveResult } from './types'
import { CITY_ALIASES, US_STATE_TIMEZONES, SUBNATIONAL_ABBREVIATIONS } from './aliases'
import { TZ_ABBREVIATIONS, TZ_ABBREVIATION_LABELS } from './constants'
import { countryLabel, lookupCountry } from './countries'
import { getAllEntities, isAt, lookupEntity, type Entity } from './entities'
import { isEverydayWord } from './noise-words'
import { normalize } from './normalize'
import {
  getHeadCities,
  getNameIndex,
  getQualifierVocabulary,
  lookupCities,
  lookupCityById,
  getCityTableVersion,
  isContestedName,
  isOwnName,
  weightOf,
  type CityRow,
} from './city-table'

export { normalize }

// --- Lazy Fuse.js ---

let fuseInstance: Fuse<CityRow> | null = null

/** Only big cities, and of two equally close the bigger: a village would hide the city meant. */
function getFuse(): Fuse<CityRow> {
  if (!fuseInstance) {
    fuseInstance = new Fuse(getHeadCities().filter((row) => row.pop >= 100_000).sort((a, b) => b.pop - a.pop), {
      keys: ['city', 'cityAscii'],
      threshold: 0.3,
      includeScore: true,
    })
  }
  return fuseInstance
}

/**
 * Damerau-Levenshtein: an adjacent swap counts as one edit, because a typed
 * transposition is one slip.
 */
function editDistance(a: string, b: string): number {
  const m = a.length
  const n = b.length
  const d: number[][] = Array.from({ length: m + 1 }, (_, i) => [i, ...new Array<number>(n).fill(0)])
  for (let j = 0; j <= n; j++) d[0][j] = j
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
      }
    }
  }
  return d[m][n]
}

/**
 * One slip from five letters, two from eight. Of misspelled big cities this finds
 * nearly all with one slip and over half with two. In a shorter word a slip more
 * often makes a city of something else: `Zulu` is one from Oulu.
 */
const slipsAllowed = (key: string) => (key.length < 5 ? 0 : key.length < 8 ? 1 : 2)

let bigCityNames: { name: string; row: CityRow }[] | null = null

/** Largest first, under both of a row's names, which can be unrelated. */
function getBigCityNames() {
  bigCityNames ??= getHeadCities()
    .filter((row) => row.pop >= 100_000)
    .sort((a, b) => b.pop - a.pop)
    .flatMap((row) => [...new Set([normalize(row.city), row.cityAscii])].map((name) => ({ name, row })))
  return bigCityNames
}

/** The big city whose name takes the fewest slips to reach, the largest of equals. */
function closestCity(key: string, allowed = slipsAllowed(key)): CityRow | null {
  let best: CityRow | null = null
  let slips = allowed + 1
  for (const { name, row } of getBigCityNames()) {
    if (Math.abs(name.length - key.length) >= slips) continue
    const distance = editDistance(key, name)
    if (distance < slips) {
      best = row
      slips = distance
    }
  }
  return best
}

// --- Cache ---

const CACHE_MAX = 500
const resolveCache = new Map<string, ResolveResult | null>()
let cachedVersion = getCityTableVersion()

/** A miss cached before a piece arrived is exactly what the piece would find. */
function dropCacheIfTableGrew(): void {
  const version = getCityTableVersion()
  if (version === cachedVersion) return
  cachedVersion = version
  resolveCache.clear()
}

function cacheGet(key: string): ResolveResult | null | undefined {
  return resolveCache.get(key)
}

function cacheSet(key: string, value: ResolveResult | null): void {
  if (resolveCache.size >= CACHE_MAX) {
    // FIFO eviction: delete the first key
    const firstKey = resolveCache.keys().next().value
    if (firstKey !== undefined) {
      resolveCache.delete(firstKey)
    }
  }
  resolveCache.set(key, value)
}

// --- Helpers ---

/** `new mexico` as it is written; `ca` as an abbreviation. */
function capitalize(name: string): string {
  return name.length === 2 ? name.toUpperCase() : name.replace(/\b[a-z]/g, (c) => c.toUpperCase())
}

function cityRowToLocationRef(entry: CityRow, resolveMethod: LocationRef['resolveMethod'], kind: LocationKind = 'city'): LocationRef {
  return {
    iana: entry.timezone,
    displayName: entry.city,
    kind,
    country: countryLabel(entry.country),
    ...(entry.id && { placeId: entry.id }),
    resolveMethod,
  }
}

/**
 * The likeliest place, and where that is in doubt the others really called that,
 * one per zone: a second city in a zone already listed gives the same time. The
 * region is told in doubt, and always for a place that is not the likeliest.
 */
function cityRowsToResolveResult(entries: readonly CityRow[], resolveMethod: LocationRef['resolveMethod'], key: string, sameNamed = entries): ResolveResult {
  const inDoubt = isContestedName(key)
  const seen = new Set<string>()
  const [primary, ...alternatives] = entries
    .filter((e, i) => (i === 0 || (inDoubt && isOwnName(key, e))) && !seen.has(e.timezone) && seen.add(e.timezone))
    .map((e) => ({
      ...cityRowToLocationRef(e, resolveMethod),
      ...((inDoubt || e !== sameNamed[0]) && { region: regionOf(e) }),
    }))
  return { primary, alternatives }
}

/** London needs no Westminster, and Dublin no Dublin. */
function regionOf(entry: CityRow): string | undefined {
  const capital = lookupCountry(entry.country)?.capital
  if (capital && normalize(capital) === normalize(entry.city)) return undefined
  return normalize(entry.province) === normalize(entry.city) ? undefined : entry.province || undefined
}

// --- UTC offsets ---

/** `utc-2`, `UTC+5:30`, `gmt+0530`, and the same with a space before the sign. */
const UTC_OFFSET_RE = /^(?:utc|gmt)([+-])(\d{1,2})(?::?([0-5]\d))?$/

/**
 * An offset names a zone outright, so it resolves to itself. Luxon reads
 * `UTC±H[:MM]` as a fixed-offset zone, which makes the canonical spelling
 * usable as the `iana` field — there is no Etc/GMT name for the half-hour and
 * quarter-hour offsets, and the Etc ones invert the sign.
 */
export function parseUtcOffset(input: string): LocationRef | null {
  const match = input.toLowerCase().replace(/\s+/g, '').match(UTC_OFFSET_RE)
  if (!match) return null

  const [, sign, hourText, minuteText] = match
  const hours = Number(hourText)
  const minutes = minuteText ? Number(minuteText) : 0
  // The real ones run from -12 to +14. Past that it is a typo, not a zone.
  const limit = sign === '-' ? 12 : 14
  if (hours > limit || (hours === limit && minutes > 0)) return null

  const label = `UTC${sign}${hours}${minutes ? `:${String(minutes).padStart(2, '0')}` : ''}`
  return { iana: label, displayName: label, kind: 'timezone', resolveMethod: 'utc-offset' }
}

// --- Qualifiers ---

const COUNTRY_ALIASES: Record<string, string> = {
  usa: 'united states',
  us: 'united states',
  america: 'united states',
  'united states of america': 'united states',
  uk: 'united kingdom',
  gb: 'united kingdom',
  britain: 'united kingdom',
  england: 'united kingdom',
  uae: 'united arab emirates',
}

/** `united arab emirates` is the longest we accept. */
const MAX_QUALIFIER_WORDS = 3

const STATE_NAMES = new Set(Object.values(SUBNATIONAL_ABBREVIATIONS))

function matchesQualifier(entry: CityRow, qualifier: string): boolean {
  // `east coast` is only a zone. A state is a place: Athens, Georgia keeps the
  // same time as Michigan and is not in it.
  const isState = STATE_NAMES.has(qualifier) || qualifier in SUBNATIONAL_ABBREVIATIONS
  if (!isState && entry.timezone === US_STATE_TIMEZONES[qualifier]) return true

  const province = SUBNATIONAL_ABBREVIATIONS[qualifier]
  if (province && normalize(entry.province) === province) return true

  const country = entry.country.toLowerCase()
  const wanted = COUNTRY_ALIASES[qualifier] ?? qualifier
  if (country === wanted) return true
  if (normalize(entry.country) === qualifier) return true

  if (entry.iso2 && entry.iso2.toLowerCase() === qualifier) return true
  if (entry.iso3 && entry.iso3.toLowerCase() === qualifier) return true
  if (entry.province && normalize(entry.province) === qualifier) return true

  return false
}

function looksLikeQualifier(qualifier: string): boolean {
  if (qualifier in US_STATE_TIMEZONES) return true
  if (qualifier in COUNTRY_ALIASES) return true
  if (qualifier in SUBNATIONAL_ABBREVIATIONS) return true
  return getQualifierVocabulary().has(qualifier)
}

/**
 * Only a long qualifier may refuse. `or`, `in`, `me`, `hi` are postal codes and
 * ordinary words; they may match, but must not rule a city out.
 */
function isStrongQualifier(qualifier: string): boolean {
  return qualifier.length > 3
}

/**
 * `portland maine`, `Delhi India`, `Toledo Spain`. Splits the tail off and, when
 * it names a country, state or province, keeps only the rows of the head city
 * that sit in it. `REFUSED` means the tail is a qualifier that matches nothing,
 * which must not fall back to the head alone.
 */
const REFUSED = Symbol('qualifier contradicted')

function matchQualified(normalizedKey: string): { matched: CityRow[]; sameNamed: readonly CityRow[]; key: string } | typeof REFUSED | null {
  const words = normalizedKey.split(' ')
  if (words.length < 2) return null

  for (let take = 1; take <= MAX_QUALIFIER_WORDS && take < words.length; take++) {
    const cut = words.length - take
    const qualifier = words.slice(cut).join(' ')
    if (!looksLikeQualifier(qualifier)) continue

    const key = words.slice(0, cut).join(' ')
    const entries = lookupCities(key)
    if (!entries) continue

    const matched = entries.filter((e) => matchesQualifier(e, qualifier))
    // `IL` is Illinois and Israel: Salem in the one, not Jerusalem, once called that, in the other.
    const state = SUBNATIONAL_ABBREVIATIONS[qualifier]
    if (state && matched.length > 0 && !isOwnName(key, matched[0])) {
      const inState = matched.filter((e) => normalize(e.province) === state && isOwnName(key, e))
      if (inState.length > 0) return { matched: inState, sameNamed: entries, key }
    }
    if (matched.length > 0) return { matched, sameNamed: entries, key }
    if (isStrongQualifier(qualifier)) return REFUSED
  }

  return null
}

// --- Main resolver ---

export function resolveLocation(input: string): ResolveResult | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  // Ahead of the cache, because `normalize` strips the sign and the colon:
  // `utc+5:30` and `utc-5:30` would otherwise share a key.
  const offset = parseUtcOffset(trimmed)
  if (offset) return { primary: offset, alternatives: [] }

  dropCacheIfTableGrew()

  const normalized = trimmed.toLowerCase()
  const normalizedKey = normalize(trimmed)

  // A non-Latin name normalizes to "", so caching would give every such query
  // the same entry.
  if (!normalizedKey) {
    return resolveLocationUncached(normalized, normalizedKey, trimmed)
  }

  // Check cache
  const cached = cacheGet(normalizedKey)
  if (cached !== undefined) return cached

  const result = resolveLocationUncached(normalized, normalizedKey, trimmed)
  cacheSet(normalizedKey, result)
  return result
}

/** A curated place, or for a name it shares, the largest place of that name. */
export function resolveEntity(entity: Entity, normalizedKey?: string): ResolveResult {
  const ownRef: LocationRef = {
    iana: entity.iana,
    displayName: entity.displayName,
    kind: 'city',
    country: countryLabel(entity.country),
    resolveMethod: 'entity',
    entitySlug: entity.slug,
  }
  const entityCityKey = normalize(entity.displayName)
  const entries = entity.kind === 'city' ? lookupCities(entityCityKey) : undefined
  // An airport, or a city GeoNames lacks.
  if (!entries) return { primary: ownRef, alternatives: [] }

  const isEntity = (row: CityRow) => isAt(entity, row)
  // `nyc` can only be the one; `Granada` is the largest of that name.
  const named = normalizedKey === entityCityKey
  const ordered = named ? entries : [...entries.filter(isEntity), ...entries.filter((row) => !isEntity(row))]
  const result = cityRowsToResolveResult(ordered, 'entity', entityCityKey)
  if (isEntity(ordered[0])) {
    result.primary.displayName = entity.displayName
    result.primary.entitySlug = entity.slug
  }
  return result
}

let curatedByPlaceId: Map<number, Entity> | null = null

/** The curated city that is the place with this GeoNames ID. */
export function getCuratedCity(placeId: number): Entity | undefined {
  curatedByPlaceId ??= new Map(getAllEntities().flatMap((entity) => {
    const place = entity.kind === 'city' ? resolveEntity(entity).primary : null
    return place?.placeId && place.entitySlug ? [[place.placeId, entity]] : []
  }))
  return curatedByPlaceId.get(placeId)
}

/** The place with this GeoNames ID, if it has loaded. */
export function resolvePlaceId(id: number): LocationRef | null {
  const row = lookupCityById(id)
  if (!row) return null
  const key = normalize(row.city)
  const sameNamed = lookupCities(key) ?? [row]
  const listed = sameNamed.find((other) => other.id === id) ?? row
  return cityRowsToResolveResult([listed], 'qualified', key, sameNamed).primary
}

/** Every layer that looks a name up rather than guessing at it. */
function lookupLocation(
  normalized: string,
  normalizedKey: string,
  originalTrimmed: string,
): ResolveResult | typeof REFUSED | null {
  // Ahead of the cities: Armenia, Liberia and Mali are also towns elsewhere, and
  // a country name must never reach the fuzzy search.
  const country = lookupCountry(originalTrimmed)
  if (country) {
    return {
      primary: { iana: country.iana, displayName: country.name, kind: 'country', resolveMethod: 'country' },
      alternatives: [],
    }
  }

  // Layer 0: Entity lookup (curated cities and airports with stable identity).
  // For airports, displayName stays bare (e.g. "JFK"). The "JFK, New York"
  // composite is built at display time in `formatEntityLabel` so the raw IATA
  // remains round-trippable through the map's name-based lookups.
  const entity = lookupEntity(originalTrimmed)
  if (entity) return resolveEntity(entity, normalizedKey)

  // Layer 1: Custom aliases → resolve via normalized map
  const alias = CITY_ALIASES[normalized]
  if (alias) {
    const aliasKey = normalize(alias)
    const entries = lookupCities(aliasKey)
    if (entries && entries.length > 0) {
      return cityRowsToResolveResult(entries, 'alias', aliasKey)
    }
    const qualified = matchQualified(aliasKey)
    if (qualified && qualified !== REFUSED) {
      return cityRowsToResolveResult(qualified.matched, 'alias', qualified.key, qualified.sameNamed)
    }
  }

  // Layer 2: US states / regions
  const stateIana = US_STATE_TIMEZONES[normalized]
  if (stateIana) {
    return {
      primary: { iana: stateIana, displayName: capitalize(normalized), kind: 'region', country: 'USA', resolveMethod: 'state' },
      alternatives: [],
    }
  }

  // Layer 3: Timezone abbreviations + interpretedAs
  const tzAbbr = TZ_ABBREVIATIONS[normalized]
  if (tzAbbr) {
    const label = TZ_ABBREVIATION_LABELS[normalized]
    return {
      primary: {
        iana: tzAbbr,
        displayName: normalized.toUpperCase(),
        kind: 'timezone',
        resolveMethod: 'abbreviation',
        interpretedAs: label,
      },
      alternatives: [],
    }
  }

  // Layer 4: Normalized city map — O(1) lookup with disambiguation
  const cityEntries = lookupCities(normalizedKey)
  if (cityEntries && cityEntries.length > 0 && !(isEverydayWord(normalizedKey) && cityEntries[0].pop < 100_000)) {
    return cityRowsToResolveResult(cityEntries, 'city-db', normalizedKey)
  }

  // Layer 4.5: a trailing country, state or province narrowing the city above.
  const qualified = matchQualified(normalizedKey)
  if (qualified === null || qualified === REFUSED) return qualified
  return cityRowsToResolveResult(qualified.matched, 'qualified', qualified.key, qualified.sameNamed)
}

/** `resolveLocation` without the fuzzy search: null unless the name is known. */
export function resolveExactly(input: string): ResolveResult | null {
  const trimmed = input.trim()
  const offset = parseUtcOffset(trimmed)
  if (offset) return { primary: offset, alternatives: [] }
  const found = lookupLocation(trimmed.toLowerCase(), normalize(trimmed), trimmed)
  return found === REFUSED ? null : found
}

function resolveLocationUncached(
  normalized: string,
  normalizedKey: string,
  originalTrimmed: string,
): ResolveResult | null {
  const found = lookupLocation(normalized, normalizedKey, originalTrimmed)
  if (found === REFUSED) return null
  if (found) return found

  // Layer 5: the closest name. An everyday word never gets a guess: one
  // edit is a typo on a long name and a different word on a short one, and no
  // distance rule tells `hello`/Bello from `Tokio`/Tokyo.
  if (isEverydayWord(normalizedKey)) return null

  const closest = closestCity(normalizedKey)
  if (closest) return { primary: cityRowToLocationRef(closest, 'fuzzy'), alternatives: [] }

  return null
}

/**
 * The big city to offer for a name nothing matched: one that starts this way, or
 * the closest with a slip more than a guess may take, since here we only ask.
 */
export function suggestCity(input: string): CityRow | null {
  const key = normalize(input)
  if (key.length < 4 || isEverydayWord(key)) return null
  return getBigCityNames().find(({ name }) => name.startsWith(key))?.row ?? closestCity(key, slipsAllowed(key) + 1)
}

/** Close enough to `name` that it could be a misspelling of it. */
export function isNearly(input: string, name: string): boolean {
  const key = normalize(input)
  return editDistance(key, normalize(name)) <= slipsAllowed(key) + 1
}

export type CitySuggestion = { id: number; city: string; country: string; iana: string }

/** Search cities for autocomplete — returns up to `limit` matches with city, country, and IANA timezone */
export function searchCities(input: string, limit = 6): CitySuggestion[] {
  const trimmed = input.trim()
  if (!trimmed) return []

  const normalizedKey = normalize(trimmed)
  const results: CitySuggestion[] = []
  const seen = new Set<string>()

  // Check entity lookup first
  const entity = lookupEntity(trimmed)
  if (entity) {
    const entries = lookupCities(normalize(entity.displayName))
    if (entries) {
      for (const e of entries) {
        const key = `${e.city}|${e.timezone}`
        if (!seen.has(key)) {
          seen.add(key)
          results.push({ id: e.id, city: e.city, country: countryLabel(e.country), iana: e.timezone })
        }
        if (results.length >= limit) return results
      }
    }
  }

  // Check aliases (legacy fallback)
  const alias = CITY_ALIASES[trimmed.toLowerCase()]
  if (alias) {
    const entries = lookupCities(normalize(alias))
    if (entries) {
      for (const e of entries) {
        const key = `${e.city}|${e.timezone}`
        if (!seen.has(key)) {
          seen.add(key)
          results.push({ id: e.id, city: e.city, country: countryLabel(e.country), iana: e.timezone })
        }
        if (results.length >= limit) return results
      }
    }
  }

  // Exact normalized match
  const exact = lookupCities(normalizedKey)
  if (exact) {
    for (const e of exact) {
      const key = `${e.city}|${e.timezone}`
      if (!seen.has(key)) {
        seen.add(key)
        results.push({ id: e.id, city: e.city, country: countryLabel(e.country), iana: e.timezone })
      }
      if (results.length >= limit) return results
    }
  }

  // Everything that starts this way, the likeliest first
  const longer = [...getNameIndex()].flatMap(([key, entries]) =>
    key.startsWith(normalizedKey) && key !== normalizedKey ? entries.map((e) => ({ e, weight: weightOf(key, e) })) : [],
  )
  for (const { e } of longer.sort((a, b) => b.weight - a.weight)) {
    const k = `${e.city}|${e.timezone}`
    if (!seen.has(k)) {
      seen.add(k)
      results.push({ id: e.id, city: e.city, country: countryLabel(e.country), iana: e.timezone })
    }
    if (results.length >= limit) return results
  }

  // Fuzzy fallback
  if (results.length < limit) {
    const fuse = getFuse()
    const fuzzy = fuse.search(trimmed.toLowerCase(), { limit: limit - results.length })
    for (const r of fuzzy) {
      const e = r.item
      const k = `${e.city}|${e.timezone}`
      if (!seen.has(k)) {
        seen.add(k)
        results.push({ id: e.id, city: e.city, country: countryLabel(e.country), iana: e.timezone })
      }
    }
  }

  return results
}
