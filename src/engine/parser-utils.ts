import type { Token, DayOfWeek, DateModifier, AbsoluteDate } from './types'
import { DATE_MODIFIERS, NAMED_TIMES } from './constants'

const TIME_REGEX = /^(\d{1,2})([:.](\d{2}))?\s*(am|pm)?$/i
const TIME_24H_REGEX = /^([01]?\d|2[0-3]):([0-5]\d)$/

interface TimeValueInternal {
  hour: number
  minute: number
}

export function parseTimeToken(raw: string): TimeValueInternal | null {
  // `London at 9am, when is that in Tokyo`
  const value = raw.replace(/[,;]$/, '')
  const lower = value.toLowerCase()

  // Named times
  if (NAMED_TIMES[lower]) {
    return NAMED_TIMES[lower]
  }

  // 24h format: 18:00, 09:30
  const match24 = value.match(TIME_24H_REGEX)
  if (match24) {
    return { hour: parseInt(match24[1]), minute: parseInt(match24[2]) }
  }

  // 12h format: 6pm, 3:30pm, 6am
  const match12 = value.match(TIME_REGEX)
  if (match12) {
    let hour = parseInt(match12[1])
    const minute = match12[3] ? parseInt(match12[3]) : 0
    const period = match12[4]?.toLowerCase()

    if (period === 'pm' && hour !== 12) hour += 12
    if (period === 'am' && hour === 12) hour = 0

    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      return { hour, minute }
    }
  }

  return null
}

/**
 * Join neighboring LOCATION tokens into one multi-word name, but only when they
 * were neighbors in the input — noise removal closes gaps. Tokens with no index
 * count as adjacent.
 */
export function mergeLocationTokens(tokens: Token[]): Token[] {
  const merged: Token[] = []

  for (const token of tokens) {
    const prev = merged[merged.length - 1]
    const adjacent =
      prev === undefined ||
      prev.endIndex === undefined ||
      token.index === undefined ||
      token.index === prev.endIndex + 1

    if (token.type === 'LOCATION' && prev?.type === 'LOCATION' && adjacent) {
      prev.value = `${prev.value} ${token.value}`
      prev.raw = `${prev.raw} ${token.raw}`
      prev.endIndex = token.endIndex ?? token.index
    } else {
      merged.push({ ...token })
    }
  }

  return merged
}

// --- Pre-processing: extract relative time and strip noise from raw input ---

interface RelativeTimeResult {
  cleaned: string
  relativeMinutes: number | null
  /** As typed, for an error that quotes it. */
  words: string
}

/** A day the query names. `day` is null when no calendar has it: `31 april`. */
export interface NamedDay {
  words: string
  day: DateModifier
}

interface PreprocessResult {
  cleaned: string
  relativeMinutes: number | null
  relativeWords: string
  days: NamedDay[]
  /** Words that stand for a day but do not say which: `next week`. */
  unreadDay: string | null
}

const MONTH_NAMES: Record<string, number> = {
  january: 1, jan: 1,
  february: 2, feb: 2,
  march: 3, mar: 3,
  april: 4, apr: 4,
  may: 5,
  june: 6, jun: 6,
  july: 7, jul: 7,
  august: 8, aug: 8,
  september: 9, sep: 9, sept: 9,
  october: 10, oct: 10,
  november: 11, nov: 11,
  december: 12, dec: 12,
}

const MONTH_PATTERN = Object.keys(MONTH_NAMES).sort((a, b) => b.length - a.length).join('|')

/** A whole word. `\b` takes a letter with an accent for its end, and found a Thursday in `Thuột`. */
const word = (pattern: string, flags: string) => new RegExp(`(?<![\\p{L}\\p{M}\\d_])(?:${pattern})(?![\\p{L}\\p{M}\\d_])`, `${flags}u`)

let dayFirstOverride: boolean | null = null

/** Test seam — pass null to go back to reading the environment. */
export function setDayFirstForTests(value: boolean | null): void {
  dayFirstOverride = value
}

/**
 * Does this user write 14/03 or 3/14? Ask their locale rather than guess: the
 * person typing is the one whose convention matters, and the link they share is
 * canonicalised to an unambiguous form anyway.
 */
export function resolvesDayFirst(): boolean {
  if (dayFirstOverride !== null) return dayFirstOverride
  try {
    const parts = new Intl.DateTimeFormat().formatToParts(new Date(2000, 0, 2))
    const day = parts.findIndex((p) => p.type === 'day')
    const month = parts.findIndex((p) => p.type === 'month')
    if (day === -1 || month === -1) return true
    return day < month
  } catch {
    return true
  }
}

function expandYear(raw: string | undefined): number | null {
  if (!raw) return null
  const n = Number(raw)
  return raw.length === 2 ? 2000 + n : n
}

function calendarDay(year: number | null, month: number, day: number): AbsoluteDate | null {
  // Without a year, February has 29 days: the converter picks a year that does.
  const exists = month >= 1 && month <= 12 && day >= 1 && day <= new Date(Date.UTC(year ?? 2000, month, 0)).getUTCDate()
  return exists ? { type: 'date', year, month, day } : null
}

const DAY_NAMES: Record<string, DayOfWeek> = {
  monday: 'monday', mon: 'monday',
  tuesday: 'tuesday', tue: 'tuesday', tues: 'tuesday',
  wednesday: 'wednesday', wed: 'wednesday',
  thursday: 'thursday', thu: 'thursday', thur: 'thursday', thurs: 'thursday',
  friday: 'friday', fri: 'friday',
  saturday: 'saturday', sat: 'saturday',
  sunday: 'sunday', sun: 'sunday',
}
const DAY_PATTERN = Object.keys(DAY_NAMES).join('|')
/** `sun` also begins places such as Sun City, so alone it is a day only in front of a time. */
const LONE_DAY_PATTERN = `${DAY_PATTERN.replace(/\|sun$/, '')}|sun(?=,?\\s+(?:at\\s+)?\\d)`

type Week = 'this' | 'next' | 'last'

const weekday = (name: string, anchor: 'next' | 'this' | 'last' | 'bare' | `${Week}-week`): DateModifier => ({
  type: 'day-of-week', day: DAY_NAMES[name.toLowerCase()], anchor,
})

const daysFromNow = (count: string, unit: string, sign = 1): DateModifier => ({
  type: 'days',
  days: sign * (/^an?$/i.test(count) ? 1 : Number(count)) * (/^week/i.test(unit) ? 7 : 1),
})

/** A time that cannot be a date. `5.30pm` does not count: who writes that may write `3.30` too. */
const CLOCK = /(?<![\d.])\d{1,2}(?::\d{2}|(?::\d{2})?[ap]m\b|\s+(?:in the|at night|tonight))/i

/**
 * Every way to name a day, tried in this order. Each is taken out before the
 * tokenizer sees it, so that no month or weekday passes for a place. A reader
 * gets the groups and the rest of the query, and returns undefined when the
 * words are no day after all.
 */
const DAY_READERS: [RegExp, (groups: string[], rest: string) => DateModifier | undefined][] = [
  [/\b(\d{4})([-/.])(\d{1,2})\2(\d{1,2})\b/g, ([year, , month, day]) => calendarDay(Number(year), Number(month), Number(day))],
  // One number may only fit the day; otherwise the user's own locale decides.
  [/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/g, ([first, second, year]) => {
    const [a, b] = [Number(first), Number(second)]
    const isDayFirst = a > 12 || (b <= 12 && resolvesDayFirst())
    return isDayFirst ? calendarDay(expandYear(year), b, a) : calendarDay(expandYear(year), a, b)
  }],
  // `14.03` alone is a time. It is a date with a year, with a second dot, or beside a time.
  [/(?<![\w.:+-])(\d{1,2})\.(\d{1,2})(?:\.(\d{4}|\d{2})|(\.(?=\s)))?(?![\w:]|\.\d|\s*h(?:ou)?rs?\b)/gi, ([day, month, year, dot], rest) =>
    Number(month) >= 1 && Number(month) <= 12 && (year || dot || CLOCK.test(rest))
      ? calendarDay(expandYear(year), Number(month), Number(day))
      : undefined,
  ],
  // Not `6th of October City`, in Egypt.
  [word(`(?<![:.])(\\d{1,2})(?:st|nd|rd|th|\\.)?\\s+(?:of\\s+)?(${MONTH_PATTERN})(?!\\s+city)(?:,?\\s*(\\d{4}))?`, 'gi'),
    ([day, month, year]) => calendarDay(expandYear(year), MONTH_NAMES[month.toLowerCase()], Number(day))],
  [word(`(${MONTH_PATTERN})\\s+(?:the\\s+)?(\\d{1,2})(?![:.]\\d)(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?`, 'gi'),
    ([month, day, year]) => calendarDay(expandYear(year), MONTH_NAMES[month.toLowerCase()], Number(day))],
  [word(`(${DAY_PATTERN})\\s+(?:of\\s+)?(this|next|last)\\s+week`, 'gi'), ([day, week]) => weekday(day, `${week.toLowerCase() as Week}-week`)],
  [word(`(this|next|last)\\s+week,?\\s+(?:on\\s+)?(${DAY_PATTERN})`, 'gi'), ([week, day]) => weekday(day, `${week.toLowerCase() as Week}-week`)],
  [word(`(?:this\\s+)?coming\\s+(${DAY_PATTERN})`, 'gi'), ([day]) => weekday(day, 'next')],
  [word(`(this|next|last)\\s+(${DAY_PATTERN})`, 'gi'), ([anchor, day]) => weekday(day, anchor.toLowerCase() as Week)],
  [word(`(${LONE_DAY_PATTERN})`, 'gi'), ([day]) => weekday(day, 'bare')],
  [word('(?:the\\s+)?day\\s+after\\s+tomorrow', 'gi'), () => daysFromNow('2', 'days')],
  [word('(?:the\\s+)?day\\s+before\\s+yesterday', 'gi'), () => daysFromNow('2', 'days', -1)],
  [word('(\\d+|an?)\\s+(days?|weeks?)\\s+ago', 'gi'), ([count, unit]) => daysFromNow(count, unit, -1)],
  [word('(\\d+|an?)\\s+(days?|weeks?)\\s+from\\s+(?:now|today)', 'gi'), ([count, unit]) => daysFromNow(count, unit)],
  // Not `in 2 days 3 hours`, where the 3 would be left standing as an hour.
  [word('in\\s+(\\d+|an?)\\s+(days?|weeks?)(?!(?:\\s+and)?\\s+\\d+\\s*h)', 'gi'), ([count, unit]) => daysFromNow(count, unit)],
]

/** What is left of a stretch of days once `DAY_READERS` are through. `this week` holds today. */
const UNREAD_DAY = word(
  '(?:(?:this|next|last|every|coming)\\s+|in\\s+(?:the|an?|\\d+)\\s+)?weekends?' +
  '|(?:next|last|every|coming|following)\\s+(?:days?|weeks?|months?|years?)' +
  '|in\\s+an?\\s+(?:month|year)|(?:in\\s+)?\\d+\\s+(?:days?|weeks?|months?|years?)(?:\\s+ago|(?:\\s+and)?\\s+\\d+\\s*h(?:ours?|rs?)?)?',
  'i',
)

function takeDays(input: string): { cleaned: string; days: NamedDay[] } {
  const days: NamedDay[] = []
  let cleaned = input
  for (const [pattern, read] of DAY_READERS) {
    cleaned = cleaned.replace(pattern, (words: string, ...found: string[]) => {
      const query = found[found.length - 1]
      const day = read(found, query.replace(words, ' '))
      if (day === undefined) return words
      days.push({ words, day })
      return ' '
    })
  }
  return { cleaned: cleaned.replace(/\s+/g, ' ').trim(), days }
}

export function extractRelativeTime(input: string): RelativeTimeResult {
  // Compound: "in 1h30m", "in 2h 15m", "in 1h30"
  const compoundMatch = input.match(/\bin\s+(\d+)\s*h\s*(\d+)\s*m?\b/i)
  if (compoundMatch) {
    const mins = parseInt(compoundMatch[1]) * 60 + parseInt(compoundMatch[2])
    return { cleaned: input.replace(compoundMatch[0], ' ').trim(), relativeMinutes: mins, words: compoundMatch[0] }
  }

  // "in half an hour" / "in a half hour"
  const halfHourMatch = input.match(/\bin\s+(?:half\s+an?|a\s+half)\s+hour\b/i)
  if (halfHourMatch) {
    return { cleaned: input.replace(halfHourMatch[0], ' ').trim(), relativeMinutes: 30, words: halfHourMatch[0] }
  }

  // "in an hour"
  const anHourMatch = input.match(/\bin\s+an?\s+hour\b/i)
  if (anHourMatch) {
    return { cleaned: input.replace(anHourMatch[0], ' ').trim(), relativeMinutes: 60, words: anHourMatch[0] }
  }

  // "in N hours/hrs/h"
  const hoursMatch = input.match(/\bin\s+(\d+(?:\.\d+)?)\s*(hours?|hrs?|h)\b/i)
  if (hoursMatch) {
    const mins = Math.round(parseFloat(hoursMatch[1]) * 60)
    return { cleaned: input.replace(hoursMatch[0], ' ').trim(), relativeMinutes: mins, words: hoursMatch[0] }
  }

  // "in N minutes/mins/min/m"
  const minsMatch = input.match(/\bin\s+(\d+)\s*(minutes?|mins?|min|m)\b/i)
  if (minsMatch) {
    return { cleaned: input.replace(minsMatch[0], ' ').trim(), relativeMinutes: parseInt(minsMatch[1]), words: minsMatch[0] }
  }

  return { cleaned: input, relativeMinutes: null, words: '' }
}

/**
 * "5 pm" and "5 p.m." mean the same as "5pm". Without this the tokenizer reads
 * the number alone and drops the meridiem, silently answering 5am — wrong by
 * twelve hours, with nothing on screen to suggest it.
 */
export function normalizeMeridiem(input: string): string {
  return input.replace(/(\d)\s+([ap])\.?\s?m\.?(?![a-z])/gi, (_m, digit: string, ap: string) =>
    `${digit}${ap.toLowerCase()}m`,
  )
}

/** `half past 3`, `quarter to 4pm`, as figures a token can hold. */
export function normalizeSpokenTime(input: string): string {
  return input.replace(/\b(half|quarter)\s+(past|to)\s+(\d{1,2})(?![\d:.])/gi, (whole, part: string, side: string, digits: string) => {
    const hour = Number(digits)
    const isTo = side.toLowerCase() === 'to'
    if (hour < 1 || hour > 23 || (isTo && part.toLowerCase() === 'half')) return whole
    // `quarter to 1pm` is 12:45pm. To twelve, am and pm would swap, so that is left as it is.
    if (isTo && hour === 12) return whole
    if (isTo) return `${hour === 1 ? 12 : hour - 1}:45`
    return `${hour}:${part.toLowerCase() === 'half' ? '30' : '15'}`
  })
}

function meridiemOf(hour: number, partOfDay: string): 'am' | 'pm' {
  switch (partOfDay.toLowerCase()) {
    case 'morning': return 'am'
    case 'tonight': return hour === 12 ? 'am' : 'pm'
    // One at night is after midnight, ten is before.
    case 'night': return hour < 6 || hour === 12 ? 'am' : 'pm'
    default: return 'pm'
  }
}

const HOUR = "(?<![\\d:.])(\\d{1,2})(:\\d{2})?(?![\\d:.]|[ap]m)(?:\\s+o['’]?clock)?"
const PART_OF_DAY = '(morning|afternoon|evening|night|tonight)'
const RELATIVE_DAY = `(?:${Object.keys(DATE_MODIFIERS).join('|')})`
const HOUR_THEN_PART = word(`${HOUR}((?:\\s+${RELATIVE_DAY})?)(?:\\s+(?:in\\s+the|at|this))?\\s+${PART_OF_DAY}`, 'gi')
const PART_THEN_HOUR = word(`${PART_OF_DAY},?(?:\\s+at)?\\s+${HOUR}`, 'gi')

/** `8 in the evening` and `tomorrow evening at 8` are 8pm. Dates are out by now, so a number is an hour. */
function normalizePartOfDay(input: string): string {
  const at = (whole: string, digits: string, minutes: string | undefined, part: string) => {
    const hour = Number(digits)
    return hour < 1 || hour > 12 ? whole : `${hour}${minutes ?? ''}${meridiemOf(hour, part)}`
  }
  return input
    .replace(HOUR_THEN_PART, (whole, digits: string, minutes: string | undefined, day: string, part: string) => {
      const time = at(whole, digits, minutes, part)
      return time === whole ? whole : time + day
    })
    .replace(PART_THEN_HOUR, (whole, part: string, digits: string, minutes: string | undefined) => at(whole, digits, minutes, part))
}

export function preprocess(input: string): PreprocessResult {
  let cleaned = input

  // Strip trailing question mark
  cleaned = cleaned.replace(/\?+$/, '').trim()

  // Join a number to a detached meridiem before anything tries to tokenize it
  cleaned = normalizeSpokenTime(normalizeMeridiem(cleaned))

  // `2 hours from now` is `in 2 hours`, not two o'clock
  cleaned = cleaned.replace(/\b((?:\d+(?:\.\d+)?|an?|half an?)\s*(?:hours?|hrs?|h|minutes?|mins?))\s+from\s+now\b/i, 'in $1')

  // Extract relative time expressions (before tokenization so "in" isn't eaten as connector)
  const { cleaned: afterRelative, relativeMinutes, words: relativeWords } = extractRelativeTime(cleaned)

  const { cleaned: afterDays, days } = takeDays(afterRelative)
  const unreadDay = afterDays.match(UNREAD_DAY)?.[0] ?? null
  cleaned = normalizePartOfDay(afterDays)

  // Strip standalone "now" (no-op — equivalent to no time specified)
  cleaned = cleaned.replace(/\bnow\b/gi, ' ').replace(/\s+/g, ' ').trim()

  return { cleaned, relativeMinutes, relativeWords, days, unreadDay }
}

// --- Post-tokenize cleanup ---

/** Remove CONNECTOR tokens immediately before TIME tokens (handles "at 6pm", "Boston to LA at 6pm") */
export function removeConnectorBeforeTime(tokens: Token[]): Token[] {
  const result: Token[] = []
  for (let i = 0; i < tokens.length; i++) {
    if (
      tokens[i].type === 'CONNECTOR' &&
      i + 1 < tokens.length &&
      tokens[i + 1].type === 'TIME'
    ) {
      // Skip this connector — "at 6pm" becomes just "6pm"
      continue
    }
    result.push(tokens[i])
  }
  return result
}

/** `from Boston to LA`, and `what timezone is LA in`. */
export function stripOuterConnectors(tokens: Token[]): Token[] {
  const inner = tokens.flatMap((t, i) => (t.type === 'CONNECTOR' ? [] : [i]))
  return inner.length === 0 ? [] : tokens.slice(inner[0], inner[inner.length - 1] + 1)
}
