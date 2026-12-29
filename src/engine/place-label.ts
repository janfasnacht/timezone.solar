import { countryLabel } from './countries'
import { formatEntityLabel } from './entities'
import type { TimezoneInfo } from './types'

type Place = Pick<TimezoneInfo, 'city' | 'region' | 'country' | 'entitySlug' | 'capital' | 'severalTimes'>

/**
 * The one way a place is written out: narrowest first, the country always there
 * and always last. A state or province comes between only when the city's name
 * is shared. A country that keeps several times is written as its capital.
 */
export function placeLabel(place: Place): string {
  const parts = place.severalTimes
    ? [place.capital, countryLabel(place.city)]
    : [formatEntityLabel(place.entitySlug, place.city), place.region, place.country && countryLabel(place.country)]
  // Singapore is in Singapore.
  return [...new Set(parts.filter(Boolean))].join(', ')
}

/** For running text: the country is left out unless the name needs it. */
export function shortPlaceLabel(place: Place): string {
  if (place.severalTimes) return placeLabel(place)
  return placeLabel({ ...place, country: undefined })
}
