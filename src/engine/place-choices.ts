import type { DateTime } from 'luxon'
import { getAllCities, lookupCities, type CityRow } from './city-table'
import { lookupCountry, type Country } from './countries'
import { getEntityBySlug } from './entities'
import { normalize } from './normalize'
import { placeLabel } from './place-label'
import { resolveExactly } from './resolver'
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

/** Every city of this name, largest first, one per zone. */
function sameNamed(ref: LocationRef): PlaceChoice[] {
  const zones = new Set<string>()
  return (lookupCities(normalize(ref.displayName)) ?? []).flatMap((row) => {
    if (zones.has(row.timezone)) return []
    zones.add(row.timezone)
    // Americans say the state; elsewhere the country usually settles it.
    const country = row.country === 'United States of America' ? 'USA' : row.country
    const suffixes = country === 'USA' ? [row.province, country] : [country, row.province]
    for (const suffix of suffixes) {
      const found = suffix && choice(`${row.city} ${suffix}`, row.timezone, ref.iana)
      if (found) return [found]
    }
    return []
  })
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
  for (const row of getAllCities().filter(inCountry).sort((a, b) => b.pop - a.pop)) {
    const offset = offsetOf(row.timezone)
    if (offsets.has(offset)) continue
    const found = choice(row.city, row.timezone, country.iana) ?? choice(`${row.city} ${row.province}`, row.timezone, country.iana)
    if (!found) continue
    offsets.add(offset)
    choices.push(found)
  }
  return choices.sort((a, b) => offsetOf(b.iana) - offsetOf(a.iana))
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
  } else if (ref.kind === 'city' && getEntityBySlug(ref.entitySlug ?? '')?.kind !== 'airport') {
    choices = sameNamed(ref)
  }
  return choices.length > 1 ? choices : []
}
