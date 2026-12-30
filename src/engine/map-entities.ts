import { lookupCities, lookupCityById, type CityRow } from './city-table'
import { getEntityBySlug, lookupEntity, type Entity } from './entities'
import { normalize } from './normalize'
import { getCuratedCity } from './resolver'
import type { LocationRef } from './types'

/**
 * Curated set of ~90 city slugs that carry the world map.
 * Selected for geographic spread, timezone diversity, and global recognition.
 *
 * No longer a set the map draws verbatim — it is one rank tier feeding the
 * density pass in `map-density.ts`, which decides what actually fits.
 */
export const MAP_CITY_SLUGS: ReadonlySet<string> = new Set([
  // North America
  'new-york',
  'los-angeles',
  'chicago',
  'san-francisco',
  'miami',
  'seattle',
  'denver',
  'houston',
  'honolulu',
  'anchorage',
  'toronto',
  'vancouver',
  'mexico-city',

  // Central America & Caribbean
  'panama-city',
  'havana',

  // South America
  'sao-paulo',
  'buenos-aires',
  'bogota',
  'lima',
  'santiago',
  'rio-de-janeiro',
  'caracas',

  // Western Europe
  'london',
  'paris',
  'berlin',
  'amsterdam',
  'rome',
  'madrid',
  'lisbon',
  'dublin',
  'brussels',
  'zurich',

  // Northern Europe
  'stockholm',
  'oslo',
  'copenhagen',
  'helsinki',
  'reykjavik',

  // Eastern Europe
  'moscow',
  'warsaw',
  'prague',
  'vienna',
  'budapest',
  'bucharest',
  'kyiv',
  'athens',
  'istanbul',

  // Africa
  'cairo',
  'johannesburg',
  'cape-town',
  'lagos',
  'nairobi',
  'casablanca',
  'addis-ababa',
  'dar-es-salaam',
  'accra',
  'algiers',

  // Middle East
  'dubai',
  'riyadh',
  'tel-aviv',
  'tehran',
  'baghdad',
  'doha',

  // South Asia
  'mumbai',
  'delhi',
  'bangalore',
  'karachi',
  'dhaka',
  'kathmandu',
  'colombo',

  // East Asia
  'tokyo',
  'osaka',
  'seoul',
  'shanghai',
  'beijing',
  'hong-kong',
  'taipei',

  // Southeast Asia
  'singapore',
  'bangkok',
  'ho-chi-minh-city',
  'jakarta',
  'kuala-lumpur',
  'manila',

  // Central Asia
  'almaty',
  'tashkent',

  // Oceania
  'sydney',
  'melbourne',
  'auckland',
  'perth',
  'wellington',
])


/**
 * The places that should win their space when the whole world is on screen.
 *
 * Deliberately not the most populous — this is a timezone app, so the axis is
 * "a place you would coordinate a time across". That is why Lagos, Nairobi and
 * Johannesburg are here and Dhaka and Karachi are not, and why the set is
 * spread across regions rather than concentrated where the people are.
 */
export const ANCHOR_CITY_SLUGS: ReadonlySet<string> = new Set([
  // North America
  'new-york', 'los-angeles', 'chicago', 'san-francisco', 'toronto', 'vancouver',
  'mexico-city',
  // South America
  'sao-paulo', 'buenos-aires', 'lima', 'bogota', 'santiago',
  // Europe
  'london', 'paris', 'berlin', 'madrid', 'rome', 'amsterdam', 'zurich',
  'stockholm', 'warsaw', 'moscow', 'istanbul', 'lisbon', 'dublin',
  // Africa
  'cairo', 'lagos', 'nairobi', 'johannesburg', 'cape-town', 'casablanca',
  'accra', 'addis-ababa', 'dar-es-salaam', 'algiers',
  // Middle East
  'dubai', 'riyadh', 'tel-aviv', 'tehran',
  // South Asia
  'mumbai', 'delhi',
  // East and Southeast Asia
  'tokyo', 'seoul', 'beijing', 'shanghai', 'hong-kong', 'singapore', 'bangkok',
  'jakarta', 'manila', 'taipei',
  // Oceania
  'sydney', 'melbourne', 'auckland', 'perth',
])

/** A city that is not curated, as a dot. */
export function dotOf(row: CityRow): Entity {
  return {
    kind: 'city',
    // Names repeat, numbers do not.
    slug: `${normalize(row.city).replaceAll(' ', '-')}-${row.id}`,
    placeId: row.id,
    displayName: row.city,
    country: row.country,
    countryCode: row.iso2,
    iana: row.timezone,
    lat: row.lat,
    lng: row.lng,
    aliases: [],
    wikidataId: null,
    vibes: null,
  }
}

/**
 * The dot of a conversion's source or target, drawn whatever the density pass
 * decides. A country or a timezone is no one place and goes by its capital or
 * its name; the zone then picks between places that share it.
 */
export function findEntityForMap(name: string, iana: string, place?: Pick<LocationRef, 'placeId' | 'entitySlug'>): Entity | null {
  const row = place?.placeId && lookupCityById(place.placeId)
  if (row) return getCuratedCity(row.id) ?? dotOf(row)
  const airport = getEntityBySlug(place?.entitySlug ?? '')
  if (airport) return airport

  const entity = lookupEntity(name)
  if (entity?.iana === iana) return entity
  const results = lookupCities(normalize(name)) ?? []
  const inZone = results.find((row) => row.timezone === iana)
  if (!inZone && entity) return entity
  const best = inZone ?? results[0]
  return best ? getCuratedCity(best.id) ?? dotOf(best) : null
}
