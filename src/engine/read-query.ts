import type { LocationRef, ParsedQuery } from './types'
import { getQualifierVocabulary, loadNames, lookupCities } from './city-table'
import { lookupEntity } from './entities'
import { parse, type ParseResult } from './parser'
import { suggestPlace } from './place-choices'
import { normalize, resolveExactly, resolveLocation, suggestCity } from './resolver'

/**
 * Whether the second name says where the first is, as in `cambridge
 * massachusetts`. `berlin new york` does not, because New York is also a city.
 */
function saysWhere(source: LocationRef, target: LocationRef, second: string): boolean {
  // By its own name, not an alias: `japan` is one of Tokyo's.
  const name = normalize(second)
  const alsoCity = normalize(lookupEntity(second)?.displayName ?? '') === name
  if (source.kind !== 'city' || alsoCity) return false
  return target.kind === 'country' || (target.kind === 'region' && getQualifierVocabulary().has(name))
}

/** A village beside an unknown word is more likely one name we lack. */
function isWellKnown(ref: LocationRef): boolean {
  return ref.kind !== 'city' || (lookupCities(normalize(ref.displayName))?.[0]?.pop ?? 0) >= 100_000
}

function areBothWellKnown(first: string, second: string): boolean {
  const source = resolveExactly(first)?.primary
  const target = resolveExactly(second)?.primary
  return !!source && !!target && isWellKnown(source) && isWellKnown(target) && !saysWhere(source, target, second)
}

function areTwoPlaces(first: string, second: string): boolean {
  const source = resolveLocation(first)?.primary
  const target = resolveLocation(second)?.primary
  return !!source && !!target && !saysWhere(source, target, second)
}

/**
 * One place, and a name we could only suggest a city for: `London Zirch`. It
 * has no answer either way, but split, the error names the word that is wrong.
 */
function isPlaceAndNearMiss(first: string, second: string): boolean {
  const source = resolveLocation(first)?.primary
  const target = resolveLocation(second)?.primary
  if (source && !target) return isWellKnown(source) && suggestCity(second) !== null
  return !source && !!target && isWellKnown(target) && suggestCity(first) !== null
}

/**
 * The parser joins neighboring names so that `New York` survives, and has no
 * dictionary to tell it from `London NYC`. A joined name that is no place is read
 * as two when both halves are well known. Failing that it stays one if it is a
 * slip from a name, `san fransisco` or `paris frnce`, before the halves are guessed at.
 */
function splitAdjacentPlaces(parsed: ParsedQuery): ParsedQuery {
  const joined = parsed.targetLocation
  if (parsed.sourceLocation !== null || resolveExactly(joined)) return parsed

  const words = joined.split(' ')
  const splitWhere = (test: (first: string, second: string) => boolean): ParsedQuery | null => {
    for (let cut = 1; cut < words.length; cut++) {
      const first = words.slice(0, cut).join(' ')
      const second = words.slice(cut).join(' ')
      if (test(first, second)) return { ...parsed, sourceLocation: first, targetLocation: second }
    }
    return null
  }

  const certain = splitWhere(areBothWellKnown)
  if (certain) return certain
  if (words.length < 2 || resolveLocation(joined) || suggestPlace(joined)) return parsed
  return splitWhere(areTwoPlaces) ?? splitWhere(isPlaceAndNearMiss) ?? parsed
}

/** Parse a query, settling with the resolver what the parser cannot know alone. */
export function readQuery(input: string): ParseResult {
  const result = parse(input)
  return result.parsed ? { ...result, parsed: splitAdjacentPlaces(result.parsed) } : result
}

/** Every run of words, since any may be the place: `zermatt new york`. */
function runsOf(location: string): string[] {
  const words = normalize(location).split(' ')
  return words.flatMap((_, from) => words.slice(from).map((_, i) => words.slice(from, from + i + 1).join(' ')))
}

/**
 * Fetches the places a query names and the bundled table lacks. Null when it can
 * be answered at once, which is so for any name the bundled table has.
 */
export function loadPlacesFor(input: string): Promise<void> | null {
  const { parsed } = parse(input)
  if (!parsed) return null
  const names = [parsed.sourceLocation, parsed.targetLocation].flatMap((location) =>
    !location || resolveExactly(location) ? [] : runsOf(location),
  )
  return loadNames(names)
}
