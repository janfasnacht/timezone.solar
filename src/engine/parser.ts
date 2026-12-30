import type { Token, ParsedQuery, TimeRef } from './types'
import { DATE_MODIFIERS } from './constants'
import {
  parseTimeToken,
  preprocess,
  mergeLocationTokens,
  removeConnectorBeforeTime,
  stripOuterConnectors,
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

function tryPatternMatch(tokens: Token[]): {
  sourceLocation: string | null
  targetLocation: string
  time: TimeValueInternal | null
} | null {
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

function greedyExtract(tokens: Token[]): {
  sourceLocation: string | null
  targetLocation: string
  time: TimeValueInternal | null
} | null {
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

export function parse(input: string, nameAt: NameAt = () => 0, isFiller: IsFiller = () => false): ParseResult {
  const raw = input.trim()
  if (!raw) return { parsed: null, matchType: 'none', noiseCount: 0 }

  // Pre-process
  const { cleaned, relativeMinutes, dayOfWeek, absoluteDate } = preprocess(raw)
  if (!cleaned) return { parsed: null, matchType: 'none', noiseCount: 0 }

  // Tokenize with extended classifier
  const allTokens = tokenize(cleaned, nameAt, isFiller)

  // Extract date modifiers — token-based (tomorrow/yesterday/today) takes priority over day-of-week
  let dateModifier: ParsedQuery['dateModifier'] = null
  const afterDateMod = allTokens.filter((t) => {
    if (t.type === 'DATE_MODIFIER') {
      dateModifier = DATE_MODIFIERS[stemOf(t.value)] ?? null
      return false
    }
    return true
  })
  // A named date is more specific than a weekday, which is more specific than
  // nothing — but an explicit today/tomorrow token still wins, as it did before.
  if (!dateModifier && absoluteDate) {
    dateModifier = absoluteDate
  }

  if (!dateModifier && dayOfWeek) {
    dateModifier = dayOfWeek
  }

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
  const patternResult = tryPatternMatch(cleanedTokens)
  if (patternResult) {
    const matchType: MatchType = noiseCount === 0 ? 'exact' : 'exact-noisy'
    return {
      parsed: buildParsedQuery(isBackwards ? backwards(patternResult) : patternResult, relativeMinutes, dateModifier),
      matchType,
      noiseCount,
    }
  }

  // Pass 2: the first and the last place, whatever stands between them
  const greedyResult = greedyExtract(cleanedTokens)
  if (greedyResult) {
    return {
      parsed: buildParsedQuery(isBackwards ? backwards(greedyResult) : greedyResult, relativeMinutes, dateModifier),
      matchType: 'greedy',
      noiseCount,
    }
  }

  return { parsed: null, matchType: 'none', noiseCount }
}

function backwards<T extends { sourceLocation: string | null; targetLocation: string }>(found: T): T {
  if (found.sourceLocation === null) return found
  return { ...found, sourceLocation: found.targetLocation, targetLocation: found.sourceLocation }
}

function buildParsedQuery(
  extracted: { sourceLocation: string | null; targetLocation: string; time: TimeValueInternal | null },
  relativeMinutes: number | null,
  dateModifier: ParsedQuery['dateModifier'],
): ParsedQuery {
  let timeRef: TimeRef
  if (relativeMinutes !== null) {
    timeRef = { type: 'relative', minutes: relativeMinutes }
  } else if (extracted.time !== null) {
    timeRef = { type: 'absolute', hour: extracted.time.hour, minute: extracted.time.minute }
  } else {
    timeRef = { type: 'now' }
  }

  // `it's 3pm in London, what time is it in Tokyo`
  const withoutComma = (name: string) => name.replace(/[,;:!]+$/, '')
  return {
    sourceLocation: extracted.sourceLocation && withoutComma(extracted.sourceLocation),
    targetLocation: withoutComma(extracted.targetLocation),
    time: timeRef,
    dateModifier,
  }
}
