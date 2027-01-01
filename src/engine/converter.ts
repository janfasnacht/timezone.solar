import { DateTime } from 'luxon'
import { keepsSeveralTimes, lookupCountry } from './countries'
import type { TimezoneInfo, ConversionResult, ConversionIntent, LocationRef, DateModifier, DayOfWeekModifier, DayOfWeek, AbsoluteDate, NamedDay } from './types'
import { quote } from './parser-utils'

function buildTimezoneInfo(dt: DateTime, loc: LocationRef): TimezoneInfo {
  const country = loc.kind === 'country' ? lookupCountry(loc.displayName) : null
  return {
    formattedTime12: dt.toFormat('h:mm a'),
    formattedTime24: dt.toFormat('HH:mm'),
    abbreviation: dt.toFormat('ZZZZ'),
    iana: loc.iana,
    city: loc.displayName,
    country: loc.country,
    region: loc.region,
    isDST: dt.isInDST,
    offsetFromUTC: dt.toFormat('ZZ'),
    entitySlug: loc.entitySlug,
    ...(country && {
      capital: country.capital,
      severalTimes: keepsSeveralTimes(country, dt),
    }),
  }
}

function formatOffsetDifference(sourceOffset: number, targetOffset: number): string {
  const diffMinutes = targetOffset - sourceOffset
  const sign = diffMinutes >= 0 ? '+' : '-'
  const absDiff = Math.abs(diffMinutes)
  const hours = Math.floor(absDiff / 60)
  const minutes = absDiff % 60

  if (minutes === 0) {
    return `${sign}${hours}h`
  }
  return `${sign}${hours}h ${minutes}m`
}

function getDayBoundary(sourceDt: DateTime, targetDt: DateTime): ConversionResult['dayBoundary'] {
  // Compare calendar days (ignoring timezone offsets)
  const dayOf = (dt: DateTime) => Date.UTC(dt.year, dt.month - 1, dt.day) / 86_400_000
  const diff = dayOf(targetDt) - dayOf(sourceDt)

  if (diff === 0) return 'same day'
  if (diff === 1) return 'tomorrow'
  if (diff === -1) return 'yesterday'
  if (diff > 0) return `+${diff} days`
  return `${diff} days`
}

/** Whether `dt` is on a day that was named, or within `next week`, counted from today. */
function isWithin({ day, lasts }: NamedDay, dt: DateTime, today: DateTime): boolean {
  // `14 march` is so in any year.
  if (typeof day === 'object' && day?.type === 'date' && day.year === null) return dt.month === day.month && dt.day === day.day
  const start = onDay(today, day).startOf('day')
  return dt >= start && dt < start.plus(lasts ?? { days: 1 })
}

/**
 * Set a named calendar date, keeping the time of day already resolved. Without a
 * year it is the next one, as "the 14th of March" is in September, unless another
 * day beside it tells the year: `yesterday 5 january`, `14 march next year`.
 */
function applyAbsoluteDate(dt: DateTime, date: AbsoluteDate, otherDays: NamedDay[]): DateTime {
  // A day the month does not have, `31 april`, is the last one it has.
  const inYear = (year: number) =>
    dt.set({ year, month: date.month, day: Math.min(date.day, DateTime.utc(year, date.month).daysInMonth ?? 31) })
  if (date.year !== null) return inYear(date.year)

  for (const other of otherDays) {
    const { year } = onDay(dt, other.day)
    const settled = [year, year + 1].map(inYear).find((moved) => isWithin(other, moved, dt))
    if (settled) return settled
  }

  const isLeapDay = date.month === 2 && date.day === 29
  let year = dt.year
  while (inYear(year).startOf('day') < dt.startOf('day') || (isLeapDay && inYear(year).day !== 29)) year++
  // `friday 1 january`, asked in the week after.
  const isOnWeekday = (moved: DateTime) => otherDays.some(({ day }) => isWeekday(day) && moved.weekday === WEEKDAY_MAP[day.day])
  return !isOnWeekday(inYear(year)) && isOnWeekday(inYear(year - 1)) ? inYear(year - 1) : inYear(year)
}

function getDstNote(sourceDt: DateTime, targetDt: DateTime): string | null {
  const sourceInDst = sourceDt.isInDST
  const targetInDst = targetDt.isInDST

  if (sourceInDst && targetInDst) return 'DST active in both locations'
  if (sourceInDst) return 'DST active in source location'
  if (targetInDst) return 'DST active in target location'
  return null
}

/** Between the clock times on show, so `in 5 hours` is not a second short of it. */
function relativeToNow(dt: DateTime): string | null {
  const now = DateTime.now().startOf('minute')
  const moment = dt.startOf('minute')
  const minutes = Math.abs(moment.diff(now, 'minutes').minutes)
  return minutes >= 1 && minutes < 24 * 60 ? moment.toRelative({ base: now }) : null
}

/**
 * The answer for this very instant. An intent holds only a clock time, which
 * comes twice when the clocks go back.
 */
function resultAt(intent: ConversionIntent, sourceDt: DateTime): ConversionResult {
  const targetDt = sourceDt.setZone(intent.target.iana)
  return {
    intent,
    source: buildTimezoneInfo(sourceDt, intent.source),
    target: buildTimezoneInfo(targetDt, intent.target),
    offsetDifference: formatOffsetDifference(sourceDt.offset, targetDt.offset),
    dayBoundary: getDayBoundary(sourceDt, targetDt),
    dstNote: getDstNote(sourceDt, targetDt),
    relativeTime: relativeToNow(sourceDt),
    sourceDateTime: sourceDt.toISO() ?? '',
    targetDateTime: targetDt.toISO() ?? '',
    anchoredToTomorrow: false,
    anchorNote: null,
    notes: [],
  }
}

/**
 * The question that has `sourceDt` for its moment. A bare time reads as its next
 * occurrence, so the date is left out only when the user named none and the
 * bare time already lands on the same instant.
 */
function intentAt(sourceDt: DateTime, source: LocationRef, target: LocationRef, dateWasNamed: boolean): ConversionIntent {
  const bare: ConversionIntent = {
    source,
    target,
    time: { type: 'absolute', hour: sourceDt.hour, minute: sourceDt.minute },
    dateModifier: null,
  }
  if (!dateWasNamed) {
    const landed = DateTime.fromISO(convert(bare).sourceDateTime)
    if (landed.startOf('minute').toMillis() === sourceDt.startOf('minute').toMillis()) return bare
  }
  return { ...bare, dateModifier: { type: 'date', year: sourceDt.year, month: sourceDt.month, day: sourceDt.day } }
}

function sourceMoment({ sourceDateTime, source }: ConversionResult): DateTime {
  return DateTime.fromISO(sourceDateTime, { zone: source.iana })
}

/** The same two places at another moment, or now. Their names are not read again. */
export function moveResult({ intent, source }: ConversionResult, to: DateTime | null): ConversionResult {
  if (!to) return convert({ source: intent.source, target: intent.target, time: { type: 'now' }, dateModifier: null })
  const moment = to.setZone(source.iana)
  return resultAt(intentAt(moment, intent.source, intent.target, intent.dateModifier !== null), moment)
}

/** The same moment, asked from the other side. */
export function swapResult({ intent, target, targetDateTime }: ConversionResult): ConversionResult {
  const moment = DateTime.fromISO(targetDateTime, { zone: target.iana })
  return resultAt(intentAt(moment, intent.target, intent.source, intent.dateModifier !== null), moment)
}

/** Another place on one side. A new source gives the time asked for a new meaning; a new target does not. */
export function replaceInResult(result: ConversionResult, side: 'source' | 'target', place: LocationRef): ConversionResult {
  const intent = { ...result.intent, [side]: place }
  return side === 'source' ? convert(intent) : { ...resultAt(intent, sourceMoment(result)), notes: result.notes }
}

/** The answer as it reads now: without a time it follows the clock, with one only `in 2 hours` counts down. */
export function refreshResult(result: ConversionResult): ConversionResult {
  if (result.intent.time.type === 'now') return convert(result.intent)
  return { ...result, relativeTime: relativeToNow(sourceMoment(result)) }
}

const WEEKDAY_MAP: Record<DayOfWeek, number> = {
  monday: 1, tuesday: 2, wednesday: 3, thursday: 4,
  friday: 5, saturday: 6, sunday: 7,
}

function dayOfWeekOffset(mod: DayOfWeekModifier, currentWeekday: number): number {
  const target = WEEKDAY_MAP[mod.day]
  const diff = target - currentWeekday

  switch (mod.anchor) {
    case 'next':
      // Next occurrence, skip today
      return diff <= 0 ? diff + 7 : diff
    case 'this':
    case 'bare':
      // Next occurrence, which may be today
      return (diff + 7) % 7
    case 'last':
      // Most recent past occurrence
      return diff >= 0 ? diff - 7 : diff
    case 'this-week':
      return diff
    case 'next-week':
      return diff + 7
    case 'last-week':
      return diff - 7
  }
}

const isWeekday = (day: DateModifier): day is DayOfWeekModifier => typeof day === 'object' && day?.type === 'day-of-week'

/** The same time of day on the day named, counted from the day `dt` is on. */
function onDay(dt: DateTime, day: DateModifier, otherDays: NamedDay[] = []): DateTime {
  if (day === null || day === 'today') return dt
  if (day === 'tomorrow') return dt.plus({ days: 1 })
  if (day === 'yesterday') return dt.minus({ days: 1 })
  switch (day.type) {
    case 'days': {
      const moved = dt.plus({ months: day.months ?? 0, days: day.days })
      if (!day.from) return moved
      return moved.set(day.from === 'year' ? { month: 1, day: 1 } : { day: 1 })
    }
    case 'day-of-week': return dt.plus({ days: dayOfWeekOffset(day, dt.weekday) })
    case 'date': return applyAbsoluteDate(dt, day, otherDays)
  }
}

/**
 * What to say when the answer is not on the day asked for, which only shows once
 * the place is known: `31 april`, `friday 14 march` on a Sunday, `in 9 hours
 * today` past midnight, a day the place skipped.
 */
function dayNotes({ source, time, dateModifier, otherDays = [], ignored = [] }: ConversionIntent, moment: DateTime, now: DateTime): string[] {
  const today = now.setZone(source.iana)
  const date = (dt: DateTime) => dt.toFormat(dt.year === today.year ? 'LLLL d' : 'LLLL d, yyyy')
  const notes = new Set<string>()

  if (typeof dateModifier === 'object' && dateModifier?.type === 'date' && moment.day !== dateModifier.day) {
    const { month, day } = dateModifier
    // Samoa had no 30 December 2011, although December has one.
    const where = day <= (DateTime.utc(moment.year, month).daysInMonth ?? 31) ? ` in ${source.displayName}` : ''
    notes.add(`no ${DateTime.utc(2000, month).toFormat('LLLL')} ${day}${where}, so ${date(moment)}`)
  }
  if (time.type === 'relative' && dateModifier === 'today' && !moment.hasSame(today, 'day')) {
    notes.add(`${date(moment)} in ${source.displayName}, not today`)
  }
  const left = [...ignored]
  for (const other of otherDays) {
    const { words, day, isStart } = other
    if (isWithin(other, moment, today)) continue
    if (!isWeekday(day) || isStart || isWeekday(dateModifier)) left.push(words)
    else if (moment.weekday !== WEEKDAY_MAP[day.day]) notes.add(`${date(moment)} is a ${moment.toFormat('cccc')}`)
    // People differ on which one `next friday` is, and beside it the date settles that.
    else if (day.anchor !== 'bare' && day.anchor !== 'next') notes.add(`${date(moment)}, not ${date(onDay(today, day))}`)
  }
  if (left.length > 0) notes.add(`${left.map(quote).join(' and ')} ignored`)
  return [...notes]
}

export function convert(intent: ConversionIntent): ConversionResult {
  const { source, time, dateModifier, otherDays } = intent
  const now = DateTime.now()

  let anchoredToTomorrow = false
  let anchorNote: string | null = null

  // Build source datetime based on TimeRef type
  let sourceDt: DateTime
  if (time.type === 'relative') {
    // Relative time: now + offset in source zone (no anchoring, no date modifier)
    sourceDt = now.plus({ minutes: time.minutes }).setZone(source.iana)
  } else if (time.type === 'absolute') {
    // The day first: a time today's clock change skips may exist on the day asked for.
    const at = (day: DateTime) => DateTime.fromObject(
      { year: day.year, month: day.month, day: day.day, hour: time.hour, minute: time.minute },
      { zone: source.iana },
    )
    const day = onDay(now.setZone(source.iana).startOf('day'), dateModifier, otherDays)
    sourceDt = at(day)
    if (sourceDt < now && dateModifier === null) {
      // No day named: the next time the clock shows this
      sourceDt = at(day.plus({ days: 1 }))
      anchoredToTomorrow = true
      const h12 = time.hour === 0 ? 12 : time.hour > 12 ? time.hour - 12 : time.hour
      const ampm = time.hour >= 12 ? 'pm' : 'am'
      const minStr = time.minute ? ':' + String(time.minute).padStart(2, '0') : ''
      anchorNote = `Showing tomorrow — ${h12}${minStr}${ampm} has passed in ${source.displayName}`
    } else if (sourceDt < now && typeof dateModifier === 'object' && dateModifier?.type === 'day-of-week' && dateModifier.anchor === 'bare') {
      // `friday 9am`, asked on a Friday at noon
      sourceDt = at(day.plus({ days: 7 }))
    }
  } else {
    sourceDt = onDay(now.setZone(source.iana), dateModifier, otherDays)
  }

  return { ...resultAt(intent, sourceDt), anchoredToTomorrow, anchorNote, notes: [...(intent.notes ?? []), ...dayNotes(intent, sourceDt, now)] }
}
