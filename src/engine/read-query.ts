import type { ParsedQuery } from './types'
import { getQualifierVocabulary, loadNames } from './city-table'
import { lookupEntity } from './entities'
import { parse, type ParseResult } from './parser'
import { normalize, resolveExactly } from './resolver'

/**
 * Two names that each stand for a place. `cambridge massachusetts` does not
 * count: the second says where the first is, and the resolver has already
 * refused the pair. `berlin new york` does, because New York is also a city.
 */
function areTwoPlaces(first: string, second: string): boolean {
  const source = resolveExactly(first)?.primary
  const target = resolveExactly(second)?.primary
  if (!source || !target) return false
  // By its own name, not an alias: `japan` is one of Tokyo's.
  const name = normalize(second)
  const alsoCity = normalize(lookupEntity(second)?.displayName ?? '') === name
  if (source.kind !== 'city' || alsoCity) return true

  const saysWhere =
    target.kind === 'country' ||
    (target.kind === 'region' && getQualifierVocabulary().has(name))
  return !saysWhere
}

/**
 * The parser joins neighboring names so that `New York` survives, and has no
 * dictionary to tell it from `London NYC`. A joined name that is no place, or
 * only a guess at one, is read as two when both halves are exact.
 */
function splitAdjacentPlaces(parsed: ParsedQuery): ParsedQuery {
  if (parsed.sourceLocation !== null || resolveExactly(parsed.targetLocation)) return parsed

  const words = parsed.targetLocation.split(' ')
  for (let cut = 1; cut < words.length; cut++) {
    const first = words.slice(0, cut).join(' ')
    const second = words.slice(cut).join(' ')
    if (areTwoPlaces(first, second)) return { ...parsed, sourceLocation: first, targetLocation: second }
  }
  return parsed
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
