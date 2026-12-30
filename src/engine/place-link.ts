import { IANAZone } from 'luxon'
import { loadCityById, loadNames, lookupCityById } from './city-table'
import { getEntityBySlug, type Entity } from './entities'
import { normalize } from './normalize'
import { wordsFor } from './place-choices'
import { getCuratedCity, parseUtcOffset, resolveEntity, resolveExactly, resolveLocation, resolvePlaceId } from './resolver'
import type { LocationRef } from './types'

/**
 * How a link names a place. A curated city or an airport goes by its slug,
 * `tokyo`; any other city by its GeoNames ID after a name for people to read,
 * `portland-4975802`; the rest as it would be typed, `brazil`, `utc+5:30`. A
 * browser can report a zone we know no place for, and that is written as itself.
 */

const PLACE_ID = /^(.*)-(\d+)$/

const slugify = (name: string) => normalize(name).replaceAll(' ', '-')
const unslug = (part: string) => part.replaceAll('-', ' ').trim()

/** However a curated city was asked for, it has one link. */
function curatedSlug(ref: LocationRef): string | undefined {
  return ref.placeId ? getCuratedCity(ref.placeId)?.slug : ref.entitySlug
}

export function linkPart(ref: LocationRef): string {
  const slug = curatedSlug(ref)
  // Vatican City is also a country, and `ist` a timezone. They are read as those.
  const read = slug ? resolveLinkPart(slug) : null
  if (slug && read?.placeId === ref.placeId && read?.iana === ref.iana) return slug
  if (ref.placeId) return `${slugify(ref.displayName)}-${ref.placeId}`
  if (ref.kind === 'city') return ref.iana
  return ref.resolveMethod === 'utc-offset' ? ref.displayName.toLowerCase() : slugify(ref.displayName)
}

/** Fetches what `resolveLinkPart` needs for these parts. Null when all is here. */
export function loadLinkParts(parts: string[]): Promise<void> | null {
  const pending = parts.flatMap((part) => {
    const [, name, id] = part.match(PLACE_ID) ?? []
    if (id) return loadCityById(Number(id), normalize(unslug(name))) ?? []
    if (part.includes('/') || resolveLinkPart(part)) return []
    return loadNames([normalize(unslug(part))]) ?? []
  })
  return pending.length > 0 ? Promise.all(pending).then(() => undefined) : null
}

/** A zone, under the place it is named after where that is known. */
export function placeOfZone(iana: string): LocationRef {
  const name = (iana.split('/').pop() ?? iana).replaceAll('_', ' ')
  const place = resolveExactly(name)?.primary
  return place?.iana === iana ? place : { iana, displayName: name, kind: 'city', resolveMethod: 'alias' }
}

/** `Valencia` typed is the one in Venezuela, so a link to Spain says so in the search box. */
function withWords(ref: LocationRef): LocationRef {
  const row = ref.placeId && lookupCityById(ref.placeId)
  return row ? { ...ref, input: wordsFor(row, ref.displayName) } : ref
}

/** The place a dot on the map stands for. Its name alone can mean another. */
export function placeOfDot(entity: Entity): LocationRef {
  if (entity.kind !== 'city' || entity.placeId === undefined) return withWords(resolveEntity(entity).primary)
  const { iana, displayName, country } = entity
  // A few places come from the timezone database and have no number.
  return withWords(resolvePlaceId(entity.placeId) ?? { iana, displayName, country, kind: 'city', resolveMethod: 'city-db' })
}

/** Null when it names nothing we know. Load first, or a small place is missed. */
export function resolveLinkPart(part: string): LocationRef | null {
  if (part.includes('/')) return IANAZone.isValidZone(part) ? placeOfZone(part) : null
  if (parseUtcOffset(part)) return parseUtcOffset(part)

  const [, name, id] = part.match(PLACE_ID) ?? []
  const place = id ? resolvePlaceId(Number(id)) : null
  if (place) return withWords(place)

  const words = unslug(name ?? part)
  const typed = resolveExactly(words)?.primary
  const entity = getEntityBySlug(part.toLowerCase())
  // A country or a timezone wins over a city or an airport called the same, as when typed.
  if (entity && (!typed || typed.kind === 'city')) return withWords(resolveEntity(entity).primary)
  if (typed) return typed
  const guess = resolveLocation(words)?.primary
  return guess ? { ...guess, input: words } : null
}
