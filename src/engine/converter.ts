import { DateTime } from 'luxon'
import { keepsSeveralTimes, lookupCountry } from './countries'
import type { TimezoneInfo, ConversionResult, ConversionIntent, LocationRef, DateModifier, DayOfWeekModifier, DayOfWeek, AbsoluteDate } from './types'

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

/**
 * Set a named calendar date, keeping the time of day already resolved. Without a
 * year the query means "the next one" — so a date that has already passed this
 * year rolls forward, which is what "the 14th of March" means in September.
 */
function applyAbsoluteDate(dt: DateTime, date: AbsoluteDate): DateTime {
  // A day the month does not have would be moved to the last one it has.
  const inYear = (year: number) => {
    const moved = dt.set({ year, month: date.month, day: date.day })
    return moved.isValid && moved.day === date.day ? moved : null
  }
  if (date.year !== null) return inYear(date.year) ?? dt

  // 29 February may be up to eight years away.
  for (let year = dt.year; year <= dt.year + 8; year++) {
    const moved = inYear(year)
    if (moved && moved.startOf('day') >= dt.startOf('day')) return moved
  }
  return dt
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
  if (!to) return convert({ ...intent, time: { type: 'now' }, dateModifier: null })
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
  return side === 'source' ? convert(intent) : resultAt(intent, sourceMoment(result))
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

/** The same time of day on the day named, counted from the day `dt` is on. */
function onDay(dt: DateTime, day: DateModifier): DateTime {
  if (day === null || day === 'today') return dt
  if (day === 'tomorrow') return dt.plus({ days: 1 })
  if (day === 'yesterday') return dt.minus({ days: 1 })
  switch (day.type) {
    case 'days': return dt.plus({ days: day.days })
    case 'day-of-week': return dt.plus({ days: dayOfWeekOffset(day, dt.weekday) })
    case 'date': return applyAbsoluteDate(dt, day)
  }
}

/**
 * What to say when the answer is not on the day asked for, which only shows once
 * the place is known: `friday 14 march` on a Sunday, `in 9 hours today` past
 * midnight, a date the calendar or the place skipped.
 */
export function dayMismatch(result: ConversionResult, weekday?: DayOfWeekModifier): string | null {
  const { time, dateModifier } = result.intent
  const moment = sourceMoment(result)
  const today = DateTime.now().setZone(result.source.iana)
  const date = (dt: DateTime) => dt.toFormat('d LLLL yyyy')

  if (typeof dateModifier === 'object' && dateModifier?.type === 'date' && moment.day !== dateModifier.day) {
    return `That date does not exist in ${result.source.city}.`
  }
  if (time.type === 'relative' && dateModifier === 'today' && !moment.hasSame(today, 'day')) {
    return `That is ${date(moment)} in ${result.source.city}, not today.`
  }
  if (!weekday) return null
  const name = `${weekday.day[0].toUpperCase()}${weekday.day.slice(1)}`
  if (moment.weekday !== WEEKDAY_MAP[weekday.day]) return `${moment.toFormat("d LLLL yyyy 'is a' cccc")}, not a ${name}.`
  // People differ on which one `next friday` is, and beside it the date settles that.
  if (weekday.anchor === 'bare' || weekday.anchor === 'next') return null
  const meant = onDay(today, weekday)
  return moment.hasSame(meant, 'day') ? null : `Which day, ${date(moment)} or ${name} ${date(meant)}?`
}

export function convert(intent: ConversionIntent): ConversionResult {
  const { source, time, dateModifier } = intent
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
    const day = onDay(now.setZone(source.iana).startOf('day'), dateModifier)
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
    sourceDt = onDay(now.setZone(source.iana), dateModifier)
  }

  return { ...resultAt(intent, sourceDt), anchoredToTomorrow, anchorNote }
}
