import type { LocationRef, ParsedQuery } from './types'
import { CLEARLY_LARGER, getQualifierVocabulary, loadNames, lookupCities, weightOf } from './city-table'
import { lookupEntity } from './entities'
import { classifyToken, isUnpronounceable } from './noise-words'
import { parse, type IsFiller, type NameAt, type ParseResult } from './parser'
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
  if (parsed.sourceLocation !== null && parsed.targetLocation !== null) return parsed
  const joined = parsed.sourceLocation ?? parsed.targetLocation
  if (joined === null || resolveExactly(joined)) return parsed

  // `London-Tokyo` and `London/Tokyo` too.
  const cuts = [...joined.matchAll(/[\s,/–-]+/g)].filter(({ index }) => index > 0)
  const splitWhere = (test: (first: string, second: string) => boolean): ParsedQuery | null => {
    for (const { 0: gap, index } of cuts) {
      const first = joined.slice(0, index)
      const second = joined.slice(index + gap.length)
      if (second && test(first, second)) return { ...parsed, sourceLocation: first, targetLocation: second }
    }
    return null
  }

  const certain = splitWhere(areBothWellKnown)
  if (certain) return certain
  if (cuts.length === 0 || resolveLocation(joined) || suggestPlace(joined)) return parsed
  return splitWhere(areTwoPlaces) ?? splitWhere(isPlaceAndNearMiss) ?? parsed
}

const isName = (word: string) => classifyToken(word) === 'LOCATION'

/** A time, a day or a connector, which mean something where a filler word means nothing. */
const isMeaningful = (word: string) => !isName(word) && classifyToken(word) !== 'NOISE'

/** `Sector` of `Sector 3`: the words without the meaningful ones at either end. */
function coreOf(words: string[]): string[] {
  if (isMeaningful(words[0])) return coreOf(words.slice(1))
  if (isMeaningful(words[words.length - 1])) return coreOf(words.slice(0, -1))
  return words
}

function weightOfName(words: string[]): number {
  const key = normalize(words.join(' '))
  // Names in other scripts are filed under nothing.
  const row = key ? lookupCities(key)?.[0] : undefined
  // A place of unknown size is still one.
  return row ? weightOf(key, row) + 1 : 0
}

/** A well-known place, or two with a connector between them. */
function isWellKnownText(words: string[]): boolean {
  const joint = words.findIndex(isMeaningful)
  if (joint > 0) return isWellKnownText(words.slice(0, joint)) && isWellKnownText(words.slice(joint + 1))
  const ref = resolveExactly(words.join(' '))?.primary
  return !!ref && isWellKnown(ref)
}

/**
 * Whether the words could be one name although the parser would drop or misread
 * some. `Paris 17`, `in London` and `Zurich in Tokyo` could not: a time, a day or a
 * connector next to a well-known place is meant as one.
 */
function couldBeName(words: string[]): boolean {
  if (words.every(isName) || !words.some(isName)) return false
  // A word in another script leaves nothing to look up, so the rest would pass for the name.
  if (!words.every((word) => normalize(word))) return false
  return !words.some(isMeaningful) || !isWellKnownText(coreOf(words))
}

/** The postal codes that are also words. `me` after a place is hardly ever the pronoun. */
const isPostalCode = (word: string) => /^(IN|OK|HI|ME|me)$/.test(word)

/** `Belfast ME`, but not `WARSAW IN TOKYO`. */
function endsInPostalCode(words: string[], next: string | undefined): boolean {
  const code = words[words.length - 1]
  return isPostalCode(code) && words.slice(0, -1).every(isName) && !(classifyToken(code) === 'CONNECTOR' && next && isName(next))
}

const LONGEST_NAME = 6

function spansFrom(words: string[], from: number): string[][] {
  const longest = Math.min(LONGEST_NAME, words.length - from)
  return Array.from({ length: Math.max(longest - 1, 0) }, (_, i) => words.slice(from, from + longest - i))
}

/** The words `from` to `to`, and the names that go on at either side. */
function widen(words: string[], from: number, to: number): string[] {
  while (from > 0 && isName(words[from - 1])) from--
  while (to < words.length && isName(words[to])) to++
  return words.slice(from, to)
}

/** `the Cape` of `the Cape Town`, or `York ME` of `New York ME`: it cuts a larger name in two. */
function cutsName(words: string[], from: number, to: number): boolean {
  const weight = weightOfName(words.slice(from, to))
  const isCut = (at: number, edge: number) => {
    const name = isName(words[at]) && isName(words[edge]) ? widen(words, at, at + 1) : []
    return weightOfName(name) > weight
  }
  return (from > 0 && isCut(from - 1, from)) || (to < words.length && isCut(to, to - 1))
}

/** `Same, Tanzania`, `Over, UK`: how to ask for a place that is called like a filler word. */
function isNamedWithCountry(words: string[], from: number): boolean {
  const country = words[from + 1]
  return words[from].endsWith(',') && !isName(words[from]) && country !== undefined && getQualifierVocabulary().has(normalize(country))
}

/** The longest name we know. `The Valley` holds against Valley unless that is clearly larger. */
const knownNameAt: NameAt = (words, from) => {
  if (isNamedWithCountry(words, from) && resolveExactly(words.slice(from, from + 2).join(' '))) return 2
  const found = spansFrom(words, from).find((span) => {
    const to = from + span.length
    const isKnown = endsInPostalCode(span, words[to])
      ? resolveExactly(span.join(' ')) !== null
      : couldBeName(span) && weightOfName(span) > 0 && weightOfName(span) * CLEARLY_LARGER >= weightOfName(span.filter(isName))
    return isKnown && !cutsName(words, from, to)
  })
  return found?.length ?? 0
}

const ASKS_TIME = /^(time|timezones?|zones?)$/i
/** After one of these stands a place, also one we do not know. */
const BEFORE_PLACE = /^(is|are|does|do|of|than|and|when|if)$/i
/** And in front of one of these. */
const AFTER_PLACE = /^(to|and|is|time|timezone)$/i

/**
 * `give` of `give me the time in Paris`, `use` of `what timezone do they use in
 * Paris`: in a question about the time, beside a place we know well, a word is
 * part of the question unless it stands where a place would. `Xyzzy to Paris`
 * has no such word, so the error can name Xyzzy.
 */
const isFillerOfQuestion: IsFiller = (words, at) => {
  if (!words.some((word) => ASKS_TIME.test(word))) return false
  let from = at
  let to = at + 1
  while (from > 0 && isName(words[from - 1])) from--
  while (to < words.length && isName(words[to])) to++
  const run = words.slice(from, to)
  const holdsKnown = run.some((_, i) => run.slice(i).some((_, j) => isWellKnownText(run.slice(i, i + j + 1))))
  if (holdsKnown) return false

  const before = words[from - 1]
  const after = words[to]
  const isPlaceSlot =
    (before !== undefined && (isMeaningful(before) || BEFORE_PLACE.test(before))) ||
    (after !== undefined && AFTER_PLACE.test(after) && !(before !== undefined && after === 'to')) ||
    (before === undefined && (after === undefined || isMeaningful(after)))
  if (isPlaceSlot) return false
  // A small place counts beside a connector, but not among filler words: `can you change my timezone`.
  const nextToConnector = [before, after].some((word) => word !== undefined && isMeaningful(word))
  if (nextToConnector && resolveExactly(run.join(' '))) return false
  return words.some((word, i) => (i < from || i >= to) && isName(word) && isWellKnownText(widen(words, i, i + 1)))
}

/** `France` of `France's timezone`, although there is a place called Frances. */
function withoutPossessive(name: string): string {
  const owner = name.replace(/['’]s$/i, '')
  return owner !== name && !isWellKnownText([name]) && isWellKnownText([owner]) ? owner : name
}

/** Parse a query, settling with the resolver what the parser cannot know alone. */
export function readQuery(input: string): ParseResult {
  const result = parse(input, knownNameAt, isFillerOfQuestion)
  if (result.parsed) {
    const { sourceLocation: source, targetLocation } = result.parsed
    result.parsed = {
      ...result.parsed,
      sourceLocation: source && withoutPossessive(source),
      targetLocation: targetLocation && withoutPossessive(targetLocation),
    }
  }
  return result.parsed ? { ...result, parsed: splitAdjacentPlaces(result.parsed) } : result
}

/** Every run of words, since any may be the place: `zermatt new york`. */
function runsOf(location: string): string[] {
  const words = normalize(location).split(' ')
  return words.flatMap((_, from) => words.slice(from).map((_, i) => words.slice(from, from + i + 1).join(' ')))
}

/**
 * The filler words that occur in names, the only ones worth a fetch: `london
 * time` and `show me london` should be answered at once.
 */
const PARTICLES = new Set([
  'a', 'am', 'an', 'be', 'by', 'can', 'day', 'do', 'end', 'far', 'had', 'i', 'just', 'last', 'let', 'my', 'of', 'on',
  'over', 'so', 'start', 'than', 'the', 'why',
])

const isNamePart = (word: string) => classifyToken(word) !== 'NOISE' || PARTICLES.has(word.toLowerCase()) || isUnpronounceable(word)

/**
 * Fetches the places a query names and the bundled table lacks. Null when it can
 * be answered at once, which is so for any name the bundled table has.
 */
export function loadPlacesFor(input: string): Promise<void> | null {
  const spans: string[] = []
  const { parsed } = parse(input, (words, from) => {
    if (isNamedWithCountry(words, from)) spans.push(normalize(words[from]))
    for (const span of spansFrom(words, from)) {
      const whole = widen(words, from, from + span.length)
      if (endsInPostalCode(span, words[from + span.length])) spans.push(normalize(span.slice(0, -1).join(' ')))
      else if (span.every(isNamePart) && couldBeName(span) && couldBeName(whole)) spans.push(normalize(span.join(' ')))
    }
    return knownNameAt(words, from)
  })
  if (!parsed) return null
  const names = [parsed.sourceLocation, parsed.targetLocation].flatMap((location) =>
    !location || resolveExactly(location) ? [] : runsOf(location),
  )
  return loadNames([...names, ...spans])
}
