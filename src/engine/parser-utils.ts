import type { Token, DayOfWeek, DateModifier, AbsoluteDate, DaysFromToday, NamedDay } from './types'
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

interface PreprocessResult {
  cleaned: string
  relativeMinutes: number | null
  days: NamedDay[]
  /** The whole of `3pm to 4pm`, of which `cleaned` keeps the start. */
  range: string | null
  /** Words about time that do not say when, and are not in `cleaned`: `every week`, `2 hours`. */
  unread: string[]
}

export const quote = (words: string) => `“${words.trim()}”`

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

/** `31 april` passes: the converter takes the last day of the month, and says so. */
function calendarDay(year: number | null, month: number, day: number): AbsoluteDate | null {
  return month >= 1 && month <= 12 && day >= 1 && day <= 31 ? { type: 'date', year, month, day } : null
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
const NAMED_TIME = Object.keys(NAMED_TIMES).join('|')
const RELATIVE_DAY = `(?:${Object.keys(DATE_MODIFIERS).join('|')})`
/** `sun` also begins places such as Sun City, so alone it is a day only in front of a time. */
const LONE_DAY_PATTERN = `${DAY_PATTERN.replace(/\|sun$/, '')}|sun(?=,?\\s+(?:at\\s+)?(?:\\d|${NAMED_TIME}))`

type Week = 'this' | 'next' | 'last'

const weekday = (name: string, anchor: 'next' | 'this' | 'last' | 'bare' | `${Week}-week`): DateModifier => ({
  type: 'day-of-week', day: DAY_NAMES[name.toLowerCase()], anchor,
})

/** A time that cannot be a date, nor the offset in `UTC+5:30`. `5.30pm` does not count: who writes that may write `3.30` too. */
const CLOCK = new RegExp(`(?<![\\d.+-])\\d{1,2}(?::\\d{2}|(?::\\d{2})?[ap]m\\b|\\s+(?:in the|at night|tonight))|\\b(?:${NAMED_TIME})\\b`, 'i')

const startOf = (day: DateModifier, lasts?: NamedDay['lasts']) => ({ start: day, lasts })
const TO = '[-–—]|(?:to|until|till|through)(?![\\p{L}])'
/** The rest of `14-16 march`. */
const TO_DAY = `\\s*(?:${TO}|(?:and|or)(?![\\p{L}]))\\s*(\\d{1,2})(?!\\d|[:.]\\d|[ap]m)(?:st|nd|rd|th|\\.)?`

/**
 * Every way to name a day, tried in this order. Each is taken out before the
 * tokenizer sees it, so that no month or weekday passes for a place. A reader
 * gets the groups and the rest of the query, and returns undefined when the
 * words are no day after all.
 */
const DAY_READERS: [RegExp, (groups: string[], rest: string) => DateModifier | ReturnType<typeof startOf> | undefined][] = [
  [/\b(\d{4})([-/.])(\d{1,2})\2(\d{1,2})\b/g, ([year, , month, day]) => calendarDay(Number(year), Number(month), Number(day))],
  // One number may only fit the day; otherwise the user's own locale decides.
  [/\b(\d{1,2})(?:\/(\d{1,2})(?:\/(\d{4}|\d{2})|,?\s+((?:19|20)\d{2}))?|-(\d{1,2})-(\d{4}))\b/g, ([first, slashed, slashedYear, looseYear, dashed, dashedYear]) => {
    const [second, year] = [slashed ?? dashed, slashedYear ?? looseYear ?? dashedYear]
    const [a, b] = [Number(first), Number(second)]
    const isDayFirst = a > 12 || (b <= 12 && resolvesDayFirst())
    return isDayFirst ? calendarDay(expandYear(year), b, a) : calendarDay(expandYear(year), a, b)
  }],
  // `14.03` alone is a time. It is a date with a year, with a second dot, or beside a time.
  [/(?<![\w.:+-])(\d{1,2})\.(\d{1,2})(?:\.(\d{4}|\d{2})|(\.(?=\s)))?(?![\w:]|\.\d|\s*h(?:ou)?rs?\b)/gi, ([day, month, year, dot], rest) =>
    year || (Number(month) >= 1 && Number(month) <= 12 && (dot || CLOCK.test(rest)))
      ? calendarDay(expandYear(year), Number(month), Number(day))
      : undefined,
  ],
  // Not `6th of October City`, in Egypt.
  [word(`(?<![:.])(\\d{1,2})(?:st|nd|rd|th|\\.)?${TO_DAY}\\s+(?:of\\s+)?(${MONTH_PATTERN})(?!\\s+city)(?:,?\\s*(\\d{4}))?`, 'gi'),
    ([day, last, month, year]) => firstOfDays(day, last, month, year)],
  [word(`(${MONTH_PATTERN})\\s+(?:the\\s+)?(\\d{1,2})(?![:.]\\d)(?:st|nd|rd|th)?${TO_DAY}(?:,?\\s*(\\d{4}))?`, 'gi'),
    ([month, day, last, year]) => firstOfDays(day, last, month, year)],
  // The 5 of `9-5 march 14` is a time.
  [word(`(?<![:.]|\\d\\s*(?:${TO})\\s*)(\\d{1,2})(?:st|nd|rd|th|\\.)?\\s+(?:of\\s+)?(${MONTH_PATTERN})(?!\\s+city)(?:,?\\s*(\\d{4}))?`, 'gi'),
    ([day, month, year]) => calendarDay(expandYear(year), MONTH_NAMES[month.toLowerCase()], Number(day))],
  [word(`(${MONTH_PATTERN})\\s+(?:the\\s+)?(\\d{1,2})(?![:.]\\d)(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?`, 'gi'),
    ([month, day, year]) => calendarDay(expandYear(year), MONTH_NAMES[month.toLowerCase()], Number(day))],
  [word(`(${DAY_PATTERN})\\s+(?:of\\s+)?(this|next|last)\\s+week`, 'gi'), ([day, week]) => weekday(day, `${week.toLowerCase() as Week}-week`)],
  [word(`(this|next|last)\\s+week,?\\s+(?:on\\s+)?(${DAY_PATTERN})`, 'gi'), ([week, day]) => weekday(day, `${week.toLowerCase() as Week}-week`)],
  [word(`(?:this\\s+)?coming\\s+(${DAY_PATTERN})`, 'gi'), ([day]) => weekday(day, 'next')],
  [word(`(this|next|last)\\s+(${DAY_PATTERN})`, 'gi'), ([anchor, day]) => weekday(day, anchor.toLowerCase() as Week)],
  [word(`(?:every\\s+)?(${LONE_DAY_PATTERN})`, 'gi'), ([day]) => weekday(day, 'bare')],
  [word('(?:the\\s+)?day\\s+after\\s+tomorrow', 'gi'), () => ({ type: 'days', days: 2 })],
  [word('(?:the\\s+)?day\\s+before\\s+yesterday', 'gi'), () => ({ type: 'days', days: -2 })],
  [word('(?:the\\s+)?(?:next|following)\\s+day', 'gi'), () => 'tomorrow'],
  // `last night at 10`: the part of the day is read with the hour, and says too little without one.
  [word('(next|last)(?=\\s+(?:morning|afternoon|evening|night))', 'gi'), ([side], rest) =>
    new RegExp(`\\d|\\b(?:${NAMED_TIME})\\b`, 'i').test(rest) ? (/last/i.test(side) ? 'yesterday' : 'tomorrow') : undefined],
  [word('(?<!every\\s+)(?:(this|coming|next|last)\\s+|(?:on|at|in)\\s+the\\s+)?weekend', 'gi'), ([side]) =>
    startOf(weekday('saturday', /next/i.test(side) ? 'next' : /last/i.test(side) ? 'last-week' : 'this-week'), { days: 2 })],
  [word('(next|following|coming|last)\\s+(week|month|year)', 'gi'), ([side, unit]) => {
    const isLast = /last/i.test(side)
    if (/week/i.test(unit)) return startOf(weekday('monday', isLast ? 'last-week' : 'next-week'), { days: 7 })
    const from = unit.toLowerCase() as 'month' | 'year'
    const months = from === 'year' ? 12 : 1
    return startOf({ type: 'days', days: 0, months: isLast ? -months : months, from }, { months })
  }],
]

/** `14-16 march`, but not the 9 and 5 of `9-5 march 14`. */
function firstOfDays(day: string, last: string, month: string, year: string | undefined) {
  if (Number(last) <= Number(day)) return undefined
  return startOf(calendarDay(expandYear(year), MONTH_NAMES[month.toLowerCase()], Number(day)))
}

const NUMBER_WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const AMOUNT = `\\d+(?:\\.\\d+)?|half\\s+an?|a\\s+half|an?|${NUMBER_WORDS.join('|')}`
const UNIT = 'hours?|hrs?|h|minutes?|mins?|months?|m|days?|weeks?|years?'
const QUANTITY = `(?:${AMOUNT})\\s*(?:${UNIT})`
const SPAN = `${QUANTITY}(?:(?:,|\\s+and)?\\s*${QUANTITY})*(?:(?<=\\dh)\\d{1,2})?`
const DURATION = word(`in\\s+(?:${SPAN})|(?:${SPAN})\\s+(?:ago|from\\s+(?:now|today))`, 'i')

function amountOf(words: string): number {
  if (/half/i.test(words)) return 0.5
  if (/^an?$/i.test(words)) return 1
  return NUMBER_WORDS.indexOf(words.toLowerCase()) + 1 || Number(words)
}

/**
 * `in 2 hours`, `in 1h30`, `3 days ago`, `in 2 days and 3 hours`. Whole days keep
 * the time of day, so they name a day. Anything finer is a stretch from now.
 */
function takeDuration(input: string): { cleaned: string; words: string; minutes: number | null; day: DaysFromToday | null } {
  const none = { cleaned: input, words: '', minutes: null, day: null }
  const words = input.match(DURATION)?.[0]
  if (!words) return none

  let minutes = 0
  let months = 0
  let isWholeDays = true
  for (const [, amount, unit] of words.matchAll(new RegExp(`(?<=^|\\dh|[^a-z])(${AMOUNT})\\s*(${UNIT})(?![a-z])`, 'gi'))) {
    if (/^(mo|y)/i.test(unit)) {
      months += amountOf(amount) * (/^y/i.test(unit) ? 12 : 1)
      continue
    }
    minutes += amountOf(amount) * { h: 60, m: 1, d: 24 * 60, w: 7 * 24 * 60 }[unit[0].toLowerCase() as 'h' | 'm' | 'd' | 'w']
    if (!/[dw]/i.test(unit)) isWholeDays = false
  }
  minutes += Number(words.match(/\dh(\d{1,2})$/i)?.[1] ?? 0)
  // Months differ in length, so they go with whole days only.
  if (!Number.isInteger(months) || (months && !isWholeDays)) return none
  if (/ago$/i.test(words)) [minutes, months] = [-minutes, -months]

  const cleaned = input.replace(words, ' ').trim()
  const days = minutes / (24 * 60)
  return isWholeDays && Number.isInteger(days)
    ? { cleaned, words, minutes: null, day: { type: 'days', days, ...(months && { months }) } }
    : { cleaned, words, minutes: Math.round(minutes), day: null }
}

/** What is left about time once all days and durations are out. `this week` holds today. */
const UNREAD = word(
  '(?:every\\s+)?weekends?' +
  '|(?:next|last|every|coming|following)\\s+(?:days?|weeks?|months?|years?|mornings?|afternoons?|evenings?|nights?)' +
  `|in\\s+(?:${AMOUNT})\\s+(?:months?|years?)` +
  '|\\d+(?:\\.\\d+)?\\s*(?:hours?|hrs?|minutes?|mins?|days?|weeks?|months?|years?)(?:\\s+(?:ago|later))?' +
  `|(?:${AMOUNT})\\s+(?:days?|weeks?|months?|years?)\\s+from`,
  'gi',
)

/** Holds the place of a day that was taken out. */
const MARK = 0xe000
/** `friday to sunday`, `between monday and friday`, and the `or` of `today or tomorrow`. */
const JOINED_DAYS = word(`(between\\s+)?([\uE000-\uE0FF]|${RELATIVE_DAY})(?:\\s*([-–—])\\s*|\\s+(to|until|till|through|and|or)\\s+)([\uE000-\uE0FF]|${RELATIVE_DAY})`, 'gi')

function takeDays(input: string): { cleaned: string; days: NamedDay[] } {
  const days: NamedDay[] = []
  let cleaned = input
  for (const [pattern, read] of DAY_READERS) {
    cleaned = cleaned.replace(pattern, (words: string, ...found: string[]) => {
      const query = found[found.length - 1]
      const day = read(found, query.replace(words, ' '))
      if (day === undefined) return words
      const isStart = typeof day === 'object' && day !== null && 'start' in day
      days.push({ words, ...(isStart ? { day: day.start, isStart, ...(day.lasts && { lasts: day.lasts }) } : { day }) })
      return ` ${String.fromCharCode(MARK + days.length - 1)} `
    })
  }

  const dayAt = (word: string): NamedDay => days[word.charCodeAt(0) - MARK] ?? { words: word, day: DATE_MODIFIERS[word.toLowerCase()] }
  cleaned = cleaned.replace(JOINED_DAYS, (_, between: string | undefined, first: string, dash: string | undefined, joint: string | undefined, second: string) => {
    if (!dash && !between && /^(and|or)$/i.test(joint!)) return ` ${first} ${second} `
    const words = `${between ? 'between ' : ''}${dayAt(first).words}${dash ?? ` ${joint} `}${dayAt(second).words}`
    days.push({ words, day: dayAt(first).day, isStart: true })
    return ` ${String.fromCharCode(MARK + days.length - 1)} `
  })
  // In the order they were written.
  const marks = cleaned.match(/[\uE000-\uE0FF]/g) ?? []
  return { cleaned: cleaned.replace(/[\uE000-\uE0FF]/g, ' ').replace(/\s+/g, ' ').trim(), days: marks.map(dayAt) }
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

const HOUR = "(?<![\\d:.])(\\d{1,2})([:.]\\d{2})?(?![\\d:.]|[ap]m)(?:\\s+o['’]?clock)?"
const PART_OF_DAY = '(morning|afternoon|evening|night|tonight)'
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

const RANGE_END = `(?:\\d{1,2}(?:[:.]\\d{2})?(?:[ap]m)?|${NAMED_TIME})`
const RANGE = new RegExp(
  `(?<![\\p{L}\\d:.+/-])(?:(${RANGE_END})\\s*(?:[-–—]|\\b(?:to|until|till|through|(or|and))\\b)\\s*(${RANGE_END})|between\\s+(${RANGE_END})\\s+and\\s+(${RANGE_END}))(?![\\p{L}\\d:/-]|\\.\\d)`,
  'iu',
)

/** `9-5` and `3 to 4pm` are read as their start, and `3 or 4pm` as two times. A start without am or pm is the last one before the end. */
function takeRange(input: string): { cleaned: string; range: string | null } {
  const found = input.match(RANGE)
  const [first, last] = found ? [found[1] ?? found[4], found[3] ?? found[5]] : ['', '']
  const from = parseTimeToken(first)
  const to = parseTimeToken(last)
  if (!found || !from || !to) return { cleaned: input, range: null }

  let start = first
  const isBare = /^\d/.test(first) && !/m$/i.test(first) && from.hour >= 1 && from.hour <= 12
  if (isBare && /m$/i.test(last)) {
    const halfDay = 12 * 60
    const end = to.hour * 60 + to.minute
    const before = (end - (from.hour * 60 + from.minute) + 2 * halfDay) % halfDay || halfDay
    start += (end - before + 2 * halfDay) % (2 * halfDay) < halfDay ? 'am' : 'pm'
  }
  return found[2]
    ? { cleaned: input.replace(found[0], `${start} ${last}`), range: null }
    : { cleaned: input.replace(found[0], start), range: found[0] }
}

export function preprocess(input: string): PreprocessResult {
  let cleaned = input

  // Strip trailing question mark
  cleaned = cleaned.replace(/\?+$/, '').trim()

  // Join a number to a detached meridiem before anything tries to tokenize it
  cleaned = normalizeSpokenTime(normalizeMeridiem(cleaned))

  // `UTC +5` is one offset
  cleaned = cleaned.replace(/\b(utc|gmt)\s+(?=[+-]\d)/i, '$1')

  // Before tokenization, so that `in` is no connector and a month no place
  const { cleaned: afterDuration, words: durationWords, minutes: relativeMinutes, day: dayFromNow } = takeDuration(cleaned)
  const { cleaned: afterDays, days } = takeDays(afterDuration)
  if (dayFromNow) days.push({ words: durationWords, day: dayFromNow })
  const unread = afterDays.match(UNREAD) ?? []
  const { cleaned: afterRange, range } = takeRange(normalizePartOfDay(afterDays.replace(UNREAD, ' ')))
  cleaned = afterRange

  // Strip standalone "now" (no-op — equivalent to no time specified)
  cleaned = cleaned.replace(/\bnow\b/gi, ' ').replace(/\s+/g, ' ').trim()

  return { cleaned, relativeMinutes, days, range, unread }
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
