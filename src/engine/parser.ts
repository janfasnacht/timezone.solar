import type { DateModifier, Token, ParsedQuery, TimeRef } from './types'
import { DATE_MODIFIERS } from './constants'
import {
  parseTimeToken,
  preprocess,
  mergeLocationTokens,
  removeConnectorBeforeTime,
  stripOuterConnectors,
  type NamedDay,
} from './parser-utils'
import { classifyToken, stemOf, type TokenTypeExtended } from './noise-words'
import { CITY_ALIASES, US_STATE_TIMEZONES } from './aliases'
import { COUNTRY_PHRASES } from './countries'
import type { MatchType } from './confidence'

export type { MatchType } from './confidence'

export interface ParseResult {
  parsed: ParsedQuery | null
  matchType: MatchType
  noiseCount: number
  /** Why there is no answer, when the words about the day are to blame. */
  problem?: string
}

interface ExtendedToken {
  type: TokenTypeExtended
  value: string
  raw: string
  index: number
  endIndex?: number
}

/**
 * Multi-word alias keys, longest first, matched ahead of classification so
 * `Eastern Time` survives it — `Time` on its own is a noise word — and so does
 * `Trinidad and Tobago`, whose `and` is a connector. Derived from
 * the alias tables, so a new phrase is only added there.
 */
const ALIAS_PHRASES: string[][] = [...Object.keys(CITY_ALIASES), ...Object.keys(US_STATE_TIMEZONES), ...COUNTRY_PHRASES]
  .filter((key) => key.includes(' '))
  .map((key) => key.split(' '))
  .sort((a, b) => b.length - a.length)

function matchAliasPhrase(parts: string[], from: number): number {
  for (const phrase of ALIAS_PHRASES) {
    if (from + phrase.length > parts.length) continue
    let hit = true
    for (let i = 0; i < phrase.length; i++) {
      if (parts[from + i].toLowerCase() !== phrase[i]) { hit = false; break }
    }
    if (hit) return phrase.length
  }
  return 0
}

/**
 * How many words from `from` on are one place name, if any of them would be
 * dropped or read as something else on its own: `Caxias do Sul`, `Belfast ME`.
 * Asked of the caller, who has the dictionary.
 */
export type NameAt = (words: string[], from: number) => number

/** Whether the word at `at` belongs to the question and names no place, also asked of the caller. */
export type IsFiller = (words: string[], at: number) => boolean

function tokenize(input: string, nameAt: NameAt, isFiller: IsFiller): ExtendedToken[] {
  const parts = input.trim().split(/\s+/).filter(Boolean)
  const tokens: ExtendedToken[] = []
  for (let i = 0; i < parts.length; i++) {
    const span = matchAliasPhrase(parts, i) || nameAt(parts, i)
    if (span > 0) {
      const value = parts.slice(i, i + span).join(' ')
      tokens.push({ type: 'LOCATION', value, raw: value, index: i, endIndex: i + span - 1 })
      i += span - 1
      continue
    }
    const type = classifyToken(parts[i])
    tokens.push({ type: type === 'LOCATION' && isFiller(parts, i) ? 'NOISE' : type, value: parts[i], raw: parts[i], index: i })
  }
  return tokens
}

function toBaseTokens(tokens: ExtendedToken[]): Token[] {
  return tokens.map((t) => ({
    type: t.type as Token['type'],
    value: t.value,
    raw: t.raw,
    index: t.index,
    endIndex: t.endIndex ?? t.index,
  }))
}

interface TimeValueInternal {
  hour: number
  minute: number
}

interface Extracted {
  sourceLocation: string | null
  targetLocation: string
  time: TimeValueInternal | null
}

function tryPatternMatch(tokens: Token[]): Extracted | null {
  const types = tokens.map((t) => t.type).join(' ')

  // Pattern 1: LOC TIME CONN LOC
  if (types === 'LOCATION TIME CONNECTOR LOCATION') {
    return { sourceLocation: tokens[0].value, time: parseTimeToken(tokens[1].value), targetLocation: tokens[3].value }
  }
  // Pattern 2: TIME LOC CONN LOC
  if (types === 'TIME LOCATION CONNECTOR LOCATION') {
    return { time: parseTimeToken(tokens[0].value), sourceLocation: tokens[1].value, targetLocation: tokens[3].value }
  }
  // Pattern 3: LOC CONN LOC TIME
  if (types === 'LOCATION CONNECTOR LOCATION TIME') {
    return { sourceLocation: tokens[0].value, targetLocation: tokens[2].value, time: parseTimeToken(tokens[3].value) }
  }
  // Pattern 4: LOC TIME LOC
  if (types === 'LOCATION TIME LOCATION') {
    return { sourceLocation: tokens[0].value, time: parseTimeToken(tokens[1].value), targetLocation: tokens[2].value }
  }
  // Pattern 5: LOC CONN LOC
  if (types === 'LOCATION CONNECTOR LOCATION') {
    return { sourceLocation: tokens[0].value, targetLocation: tokens[2].value, time: null }
  }
  // Pattern 6: TIME LOC LOC
  if (types === 'TIME LOCATION LOCATION') {
    return { time: parseTimeToken(tokens[0].value), sourceLocation: tokens[1].value, targetLocation: tokens[2].value }
  }
  // Pattern 7: LOC LOC TIME
  if (types === 'LOCATION LOCATION TIME') {
    return { sourceLocation: tokens[0].value, targetLocation: tokens[1].value, time: parseTimeToken(tokens[2].value) }
  }
  // Pattern 8: LOC LOC
  if (types === 'LOCATION LOCATION') {
    return { sourceLocation: tokens[0].value, targetLocation: tokens[1].value, time: null }
  }
  // Pattern 9: TIME CONN LOC CONN LOC
  if (types === 'TIME CONNECTOR LOCATION CONNECTOR LOCATION') {
    return { time: parseTimeToken(tokens[0].value), sourceLocation: tokens[2].value, targetLocation: tokens[4].value }
  }
  // Pattern 10: TIME CONN LOC
  if (types === 'TIME CONNECTOR LOCATION') {
    return { time: parseTimeToken(tokens[0].value), sourceLocation: null, targetLocation: tokens[2].value }
  }
  // Pattern 11: LOC TIME
  if (types === 'LOCATION TIME') {
    return { time: parseTimeToken(tokens[1].value), sourceLocation: null, targetLocation: tokens[0].value }
  }
  // Pattern 12: TIME LOC
  if (types === 'TIME LOCATION') {
    return { time: parseTimeToken(tokens[0].value), sourceLocation: null, targetLocation: tokens[1].value }
  }
  // Pattern 13: LOC
  if (types === 'LOCATION') {
    return { sourceLocation: null, targetLocation: tokens[0].value, time: null }
  }

  return null
}

function greedyExtract(tokens: Token[]): Extracted | null {
  const timeTokens = tokens.filter((t) => t.type === 'TIME')
  const locationTokens = tokens.filter((t) => t.type === 'LOCATION')

  if (locationTokens.length === 0) return null

  const time = timeTokens.length > 0 ? parseTimeToken(timeTokens[0].value) : null

  if (locationTokens.length === 1) {
    return { sourceLocation: null, targetLocation: locationTokens[0].value, time }
  }

  // 2+ locations: first = source, last = target
  return {
    sourceLocation: locationTokens[0].value,
    targetLocation: locationTokens[locationTokens.length - 1].value,
    time,
  }
}

/**
 * `tokyo when it is 3pm in zurich`: the time belongs to the place after `when`.
 * `what time is it in tokyo at 3pm zurich`: to the place right after it.
 */
function isAskedBackwards(tokens: ExtendedToken[]): boolean {
  const place = tokens.findIndex((t) => t.type === 'LOCATION')
  if (place < 0) return false
  const asksTime = tokens.slice(0, place).some((t) => t.value.toLowerCase() === 'time')
  const from = tokens.findIndex((t, i) => i > place && (
    /^(when|if)$/i.test(t.value) || (asksTime && t.type === 'TIME' && tokens[i + 1]?.type === 'LOCATION')
  ))
  const after = from < 0 ? [] : tokens.slice(from).map((t) => t.type)
  return after.includes('TIME') && after.includes('LOCATION')
}

const isWhen = (t: ExtendedToken) => /^(when|if)$/i.test(t.value)

/** The words for the visitor's own clock: `here`, `my time`, `our local time`. */
function findOwnClock(tokens: ExtendedToken[]): { start: number; end: number } | null {
  const words = tokens.map((t) => (t.type === 'NOISE' ? stemOf(t.value) : ''))
  for (let start = 0; start < words.length; start++) {
    if (words[start] === 'here') return { start, end: start + 1 }
    if (words[start] !== 'my' && words[start] !== 'our') continue
    const noun = /^(local|current)$/.test(words[start + 1]) ? start + 2 : start + 1
    if (/^(time|timezone)$/.test(words[noun])) return { start, end: noun + 1 }
  }
  return null
}

/**
 * With one place and a time, whose time it is. It belongs to the place, as in
 * `6pm in Tokyo`, unless the words beside it say it is the visitor's (`6pm my
 * time in Tokyo`), it is to be taken there (`6pm to Tokyo`), or the place's time
 * is what is asked for (`what time is it in Tokyo at 6pm`).
 */
function isVisitorsTime(tokens: ExtendedToken[]): boolean {
  const time = tokens.findIndex((t) => t.type === 'TIME')
  const place = tokens.findIndex((t) => t.type === 'LOCATION')
  const isConnector = (t: ExtendedToken) => t.type === 'CONNECTOR'
  const own = findOwnClock(tokens)

  const gap = place < time ? tokens.slice(place, time) : []
  const isAsked = (at: number) => tokens.slice(0, at).some((t) => stemOf(t.value) === 'time')
  const isPlaceAsked = gap.some(isWhen) || (isAsked(place) && gap.some(isConnector))

  if (own && own.start > time) {
    const between = tokens.slice(time + 1, own.start)
    if (between.some((t) => t.type === 'LOCATION')) return false
    // `Tokyo 6pm in my time` is to be taken home; `Tokyo when it is 6pm in my time` is not.
    return place > time || isPlaceAsked || !between.some(isConnector)
  }
  if (own && own.end <= time) {
    // `what time here is 6pm in Tokyo` asks for the visitor's.
    if (isAsked(own.start)) return false
    return !tokens.slice(own.end, time).some((t) => t.type === 'LOCATION' || isConnector(t) || isWhen(t))
  }
  if (time < place) {
    const connector = tokens.slice(time, place).filter(isConnector).pop()
    return !!connector && /^(to|→|->|=>)$/i.test(connector.value)
  }
  return isPlaceAsked
}

/** `25:00`, `9-5` or `2028`, but not `Paris 3e`. No time has five digits, and a postal code may. */
const isUnreadNumber = (t: ExtendedToken) => t.type === 'NOISE' && /^[^\p{L}]*\d[^\p{L}]*$/u.test(t.value) && !/^\d{5,}$/.test(t.value)

const quote = (words: string) => `"${words.trim()}"`

/**
 * One day out of all that were named, or what is wrong with them. Nothing about
 * time is dropped unsaid: an answer for another moment looks just as sure.
 */
function settleDay(
  named: NamedDay[],
  unread: string | null,
  relative: string | null,
  clock: string | undefined,
): { dateModifier: DateModifier; weekday?: ParsedQuery['weekday']; problem?: string } {
  const fail = (problem: string) => ({ dateModifier: null, problem })
  const missing = named.find(({ day }) => day === null)
  if (missing) return fail(`There is no ${quote(missing.words)}.`)
  if (unread) return fail(`Can't tell when ${quote(unread)} is. Try one day or one time.`)

  const isWeekday = ({ day }: NamedDay) => typeof day === 'object' && day?.type === 'day-of-week'
  const weekdays = named.filter(isWeekday)
  const dates = named.filter((n) => !isWeekday(n))
  for (const [first, ...others] of [dates, weekdays]) {
    const other = others.find(({ day }) => JSON.stringify(day) !== JSON.stringify(first.day))
    if (other) return fail(`Which day, ${quote(first.words)} or ${quote(other.words)}?`)
  }
  // `in 2 hours today` is checked against the answer.
  const other = named.find(({ day }) => day !== 'today')?.words ?? clock
  if (relative && other) return fail(`Which one, ${quote(relative)} or ${quote(other)}?`)

  const weekday = weekdays[0]?.day ?? null
  if (dates.length === 0) return { dateModifier: weekday }
  return {
    dateModifier: dates[0].day,
    ...(typeof weekday === 'object' && weekday?.type === 'day-of-week' && { weekday }),
  }
}

export function parse(input: string, nameAt: NameAt = () => 0, isFiller: IsFiller = () => false): ParseResult {
  const raw = input.trim()
  if (!raw) return { parsed: null, matchType: 'none', noiseCount: 0 }

  // Pre-process
  const { cleaned, relativeMinutes, relativeWords, days, unread } = preprocess(raw)
  if (!cleaned) return { parsed: null, matchType: 'none', noiseCount: 0 }

  // Tokenize with extended classifier
  const allTokens = tokenize(cleaned, nameAt, isFiller)

  const afterDateMod = allTokens.filter((t) => t.type !== 'DATE_MODIFIER')
  const dayTokens = allTokens.filter((t) => t.type === 'DATE_MODIFIER').map((t) => stemOf(t.value))
  const { dateModifier, weekday, problem } = settleDay(
    [...days, ...dayTokens.map((words) => ({ words, day: DATE_MODIFIERS[words] }))],
    unread ?? allTokens.find(isUnreadNumber)?.value ?? null,
    relativeMinutes === null ? null : relativeWords,
    allTokens.find((t) => t.type === 'TIME')?.value,
  )
  if (problem) return { parsed: null, matchType: 'none', noiseCount: 0, problem }

  // Separate noise from signal
  const noiseTokens = afterDateMod.filter((t) => t.type === 'NOISE')
  const signalTokens = afterDateMod.filter((t) => t.type !== 'NOISE')
  const noiseCount = noiseTokens.length

  // Convert signal tokens to base Token type for cleanup/pattern matching
  const baseTokens = toBaseTokens(signalTokens)
  const merged = mergeLocationTokens(baseTokens)
  const cleanedTokens = stripOuterConnectors(removeConnectorBeforeTime(merged))

  // Pass 1: exact pattern match on cleaned signal tokens
  const isBackwards = isAskedBackwards(allTokens)
  const build = (found: Extracted): ParsedQuery => ({
    ...buildParsedQuery(isBackwards ? backwards(found) : found, relativeMinutes, isVisitorsTime(afterDateMod)),
    dateModifier,
    ...(weekday && { weekday }),
  })
  const patternResult = tryPatternMatch(cleanedTokens)
  if (patternResult) {
    const matchType: MatchType = noiseCount === 0 ? 'exact' : 'exact-noisy'
    return {
      parsed: build(patternResult),
      matchType,
      noiseCount,
    }
  }

  // Pass 2: the first and the last place, whatever stands between them
  const greedyResult = greedyExtract(cleanedTokens)
  if (greedyResult) {
    return {
      parsed: build(greedyResult),
      matchType: 'greedy',
      noiseCount,
    }
  }

  return { parsed: null, matchType: 'none', noiseCount }
}

function backwards(found: Extracted): Extracted {
  if (found.sourceLocation === null) return found
  return { ...found, sourceLocation: found.targetLocation, targetLocation: found.sourceLocation }
}

function buildParsedQuery(
  { sourceLocation, targetLocation, time }: Extracted,
  relativeMinutes: number | null,
  isVisitors: boolean,
): Omit<ParsedQuery, 'dateModifier'> {
  // `it's 3pm in London, what time is it in Tokyo`
  const withoutComma = (name: string) => name.replace(/[,;:!]+$/, '')
  const places = {
    sourceLocation: sourceLocation && withoutComma(sourceLocation),
    targetLocation: withoutComma(targetLocation),
  }
  if (relativeMinutes !== null) return { ...places, time: { type: 'relative', minutes: relativeMinutes } }
  if (time === null) return { ...places, time: { type: 'now' } }

  const timeRef: TimeRef = { type: 'absolute', hour: time.hour, minute: time.minute }
  if (sourceLocation !== null || isVisitors) return { ...places, time: timeRef }
  return { sourceLocation: places.targetLocation, targetLocation: null, time: timeRef }
}
