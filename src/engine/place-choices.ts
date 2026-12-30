import type { DateTime } from 'luxon'
import { getHeadCities, isContestedName, isLikely, loadNames, lookupAllCities, lookupCities, type CityRow } from './city-table'
import { countryLabel, lookupCountry, type Country } from './countries'
import { getEntityBySlug } from './entities'
import { normalize } from './normalize'
import { placeLabel } from './place-label'
import { isNearly, resolveExactly, suggestCity } from './resolver'
import type { LocationRef } from './types'

export interface PlaceChoice {
  /** Exactly what the card will say once this is chosen. */
  label: string
  /** What to write in the query to get it. */
  name: string
  iana: string
  current: boolean
}

function choice(name: string, iana: string, currentIana: string): PlaceChoice | null {
  const ref = resolveExactly(name)?.primary
  if (ref?.iana !== iana) return null
  return { label: placeLabel({ ...ref, city: ref.displayName }), name, iana, current: iana === currentIana }
}

/** Americans say the state; elsewhere the country usually settles it. */
function namesWithWhere(name: string, row: CityRow): string[] {
  const country = countryLabel(row.country)
  const suffixes = country === 'USA' ? [row.province, country] : [country, row.province]
  return suffixes.filter(Boolean).map((suffix) => `${name} ${suffix}`)
}

/** What to type to get this very place, or as close as words come. */
export function wordsFor(row: CityRow, name: string): string {
  const names = [name, ...namesWithWhere(name, row), ...namesWithWhere(row.city, row)]
  const refs = names.map((words) => ({ words, ref: resolveExactly(words)?.primary }))
  const found = refs.find(({ ref }) => ref?.placeId === row.id) ?? refs.find(({ ref }) => ref?.iana === row.timezone)
  return found?.words ?? name
}

/** The first of these names that leads to the zone meant. */
function firstChoice(names: string[], iana: string, currentIana: string): PlaceChoice | null {
  for (const name of names) {
    const found = choice(name, iana, currentIana)
    if (found) return found
  }
  return null
}

/**
 * The place itself and the others that could well be meant, largest first, one
 * per zone. A far smaller one is left to whoever writes where it is.
 */
function sameNamed(ref: LocationRef): PlaceChoice[] {
  const zones = new Set<string>()
  const { displayName } = ref
  const key = normalize(displayName)
  return (lookupAllCities(key) ?? []).flatMap((row) => {
    const sameZone = row.timezone === ref.iana
    if (zones.has(row.timezone) || !(sameZone || isLikely(key, row))) return []
    // Two in one zone: the card names this one, so the menu must too.
    if (sameZone && ref.region && row.province !== ref.region) return []
    zones.add(row.timezone)
    const found = firstChoice(namesWithWhere(displayName, row), row.timezone, ref.iana)
    return found ? [found] : []
  })
}

/**
 * The city to offer for a name nothing matched. Its bare name can belong to a
 * larger one, so it is written in whichever way leads to the city offered.
 */
export function suggestPlace(input: string): PlaceChoice | null {
  const row = suggestCity(input)
  if (!row) return suggestWithWhere(input)
  return firstChoice([row.city, ...namesWithWhere(row.city, row)], row.timezone, row.timezone)
}

/** `chicgo illinois`, `cambridge massachusets`: a slip in the city, in where it is, or both. */
function suggestWithWhere(input: string): PlaceChoice | null {
  const words = normalize(input).split(' ')
  for (let cut = words.length - 1; cut > 0; cut--) {
    const city = words.slice(0, cut).join(' ')
    const where = words.slice(cut).join(' ')
    const rows = lookupCities(city) ?? lookupCities(normalize(suggestCity(city)?.city ?? '')) ?? []
    for (const row of rows) {
      const meant = [row.province, row.country].find((name) => name && isNearly(where, name))
      const found = meant && choice(`${row.city} ${meant}`, row.timezone, row.timezone)
      if (found) return found
    }
  }
  return null
}

/** The capital, then the largest city on each of the country's other clocks. */
function timesOf(country: Country, at: DateTime): PlaceChoice[] {
  const offsetOf = (iana: string) => at.setZone(iana).offset
  const belongs = new Map<string, boolean>()
  const inCountry = (row: CityRow) => {
    if (!belongs.has(row.country)) belongs.set(row.country, lookupCountry(row.country) === country)
    return belongs.get(row.country)
  }

  const label = placeLabel({ city: country.name, capital: country.capital, severalTimes: true })
  const choices: PlaceChoice[] = [{ label, name: country.name, iana: country.iana, current: true }]
  const offsets = new Set([offsetOf(country.iana)])
  for (const row of getHeadCities().filter(inCountry).sort((a, b) => b.pop - a.pop)) {
    const offset = offsetOf(row.timezone)
    if (offsets.has(offset)) continue
    const found = choice(row.city, row.timezone, country.iana) ?? choice(`${row.city} ${row.province}`, row.timezone, country.iana)
    if (!found) continue
    offsets.add(offset)
    choices.push(found)
  }
  return choices.sort((a, b) => offsetOf(b.iana) - offsetOf(a.iana))
}

const isCity = (ref: LocationRef) => ref.kind === 'city' && getEntityBySlug(ref.entitySlug ?? '')?.kind !== 'airport'

/** Fetches the smaller places a city could be mistaken for. Null when all are here. */
export function loadPlaceChoices(ref: LocationRef): Promise<void> | null {
  const key = normalize(ref.displayName)
  return isCity(ref) && (isContestedName(key) || !lookupCities(key)) ? loadNames([key]) : null
}

/**
 * What else a place could have meant, the current reading included: other
 * cities of its name, or a country's other times. Empty when there is no choice.
 */
export function placeChoices(ref: LocationRef, at: DateTime): PlaceChoice[] {
  let choices: PlaceChoice[] = []
  if (ref.kind === 'country') {
    const country = lookupCountry(ref.displayName)
    if (country && country.zones.length > 1) choices = timesOf(country, at)
  } else if (isCity(ref)) {
    choices = sameNamed(ref)
  }
  return choices.length > 1 ? choices : []
}
