import { DateTime } from 'luxon'
import { keepsSeveralTimes, lookupCountry } from './countries'
import type { TimezoneInfo, ConversionResult, ConversionIntent, LocationRef, DayOfWeekModifier, DayOfWeek, AbsoluteDate } from './types'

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
  const sourceDay = sourceDt.ordinal + (sourceDt.year * 366)
  const targetDay = targetDt.ordinal + (targetDt.year * 366)
  const diff = targetDay - sourceDay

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
  if (date.year !== null) {
    const exact = dt.set({ year: date.year, month: date.month, day: date.day })
    return exact.isValid ? exact : dt
  }

  const thisYear = dt.set({ year: dt.year, month: date.month, day: date.day })
  if (!thisYear.isValid) return dt
  if (thisYear.startOf('day') >= dt.startOf('day')) return thisYear

  const nextYear = dt.set({ year: dt.year + 1, month: date.month, day: date.day })
  return nextYear.isValid ? nextYear : thisYear
}

function getDstNote(sourceDt: DateTime, targetDt: DateTime): string | null {
  const sourceInDst = sourceDt.isInDST
  const targetInDst = targetDt.isInDST

  if (sourceInDst && targetInDst) return 'DST active in both locations'
  if (sourceInDst) return 'DST active in source location'
  if (targetInDst) return 'DST active in target location'
  return null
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

/** The same two places at another moment, or now. Their names are not read again. */
export function moveResult({ intent, source }: ConversionResult, to: DateTime | null): ConversionResult {
  if (!to) return convert({ ...intent, time: { type: 'now' }, dateModifier: null })
  return convert(intentAt(to.setZone(source.iana), intent.source, intent.target, intent.dateModifier !== null))
}

export function swapResult(original: ConversionResult): ConversionResult {
  const sourceDt = DateTime.fromISO(original.targetDateTime, { zone: original.target.iana })
  const targetDt = DateTime.fromISO(original.sourceDateTime, { zone: original.source.iana })

  if (!sourceDt.isValid || !targetDt.isValid) {
    return original
  }

  const offsetDiff = formatOffsetDifference(sourceDt.offset, targetDt.offset)
  const dayBoundary = getDayBoundary(sourceDt, targetDt)
  const dstNote = getDstNote(sourceDt, targetDt)

  const now = DateTime.now()
  let relativeTime: string | null = null
  const diffFromNow = targetDt.diff(now, 'minutes').minutes
  if (Math.abs(diffFromNow) >= 1 && Math.abs(diffFromNow) < 24 * 60) {
    relativeTime = targetDt.toRelative() ?? null
  }

  const { intent } = original
  const swappedIntent = intentAt(sourceDt, intent.target, intent.source, intent.dateModifier !== null)

  return {
    intent: swappedIntent,
    source: {
      ...original.target,
      // Recalculate from the swapped perspective
      formattedTime12: sourceDt.toFormat('h:mm a'),
      formattedTime24: sourceDt.toFormat('HH:mm'),
      abbreviation: sourceDt.toFormat('ZZZZ'),
      isDST: sourceDt.isInDST,
      offsetFromUTC: sourceDt.toFormat('ZZ'),
    },
    target: {
      ...original.source,
      formattedTime12: targetDt.toFormat('h:mm a'),
      formattedTime24: targetDt.toFormat('HH:mm'),
      abbreviation: targetDt.toFormat('ZZZZ'),
      isDST: targetDt.isInDST,
      offsetFromUTC: targetDt.toFormat('ZZ'),
    },
    offsetDifference: offsetDiff,
    dayBoundary,
    dstNote,
    relativeTime,
    sourceDateTime: sourceDt.toISO() ?? '',
    targetDateTime: targetDt.toISO() ?? '',
    anchoredToTomorrow: false,
    anchorNote: null,
  }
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
    case 'bare':
      // Next occurrence, skip today
      return diff <= 0 ? diff + 7 : diff
    case 'this':
      // This week's occurrence (can be past)
      return diff
    case 'last':
      // Most recent past occurrence
      return diff >= 0 ? diff - 7 : diff
  }
}

export function convert(intent: ConversionIntent): ConversionResult {
  const { source, target, time, dateModifier } = intent
  const now = DateTime.now()

  let anchoredToTomorrow = false
  let anchorNote: string | null = null

  // Build source datetime based on TimeRef type
  let sourceDt: DateTime
  if (time.type === 'relative') {
    // Relative time: now + offset in source zone (no anchoring, no date modifier)
    sourceDt = now.plus({ minutes: time.minutes }).setZone(source.iana)
  } else if (time.type === 'absolute') {
    sourceDt = DateTime.fromObject(
      { hour: time.hour, minute: time.minute },
      { zone: source.iana }
    )
    // If the resulting time is ambiguous, use today's date
    if (!sourceDt.isValid) {
      sourceDt = DateTime.fromObject(
        { year: now.year, month: now.month, day: now.day, hour: time.hour, minute: time.minute },
        { zone: source.iana }
      )
    }

    // Apply date modifier
    if (dateModifier === 'tomorrow') {
      sourceDt = sourceDt.plus({ days: 1 })
    } else if (dateModifier === 'yesterday') {
      sourceDt = sourceDt.minus({ days: 1 })
    } else if (dateModifier === 'today') {
      // Explicit "today" — no-op, but prevents auto-anchoring
    } else if (typeof dateModifier === 'object' && dateModifier?.type === 'day-of-week') {
      // Day-of-week modifier — resolve to concrete date offset
      const offset = dayOfWeekOffset(dateModifier, sourceDt.weekday)
      sourceDt = sourceDt.plus({ days: offset })
    } else if (typeof dateModifier === 'object' && dateModifier?.type === 'date') {
      sourceDt = applyAbsoluteDate(sourceDt, dateModifier)
    } else {
      // No explicit modifier — temporal anchoring
      const nowInSource = now.setZone(source.iana)
      if (sourceDt < nowInSource) {
        sourceDt = sourceDt.plus({ days: 1 })
        anchoredToTomorrow = true
        const h12 = time.hour === 0 ? 12 : time.hour > 12 ? time.hour - 12 : time.hour
        const ampm = time.hour >= 12 ? 'pm' : 'am'
        const minStr = time.minute ? ':' + String(time.minute).padStart(2, '0') : ''
        anchorNote = `Showing tomorrow — ${h12}${minStr}${ampm} has passed in ${source.displayName}`
      }
    }
  } else {
    // type === 'now' — use current time in source timezone
    sourceDt = now.setZone(source.iana)

    // Apply date modifier even without explicit time
    if (dateModifier === 'tomorrow') {
      sourceDt = sourceDt.plus({ days: 1 })
    } else if (dateModifier === 'yesterday') {
      sourceDt = sourceDt.minus({ days: 1 })
    } else if (typeof dateModifier === 'object' && dateModifier?.type === 'day-of-week') {
      const offset = dayOfWeekOffset(dateModifier, sourceDt.weekday)
      sourceDt = sourceDt.plus({ days: offset })
    } else if (typeof dateModifier === 'object' && dateModifier?.type === 'date') {
      sourceDt = applyAbsoluteDate(sourceDt, dateModifier)
    }
  }

  // Convert to target timezone
  const targetDt = sourceDt.setZone(target.iana)

  // Calculate offset difference
  const offsetDiff = formatOffsetDifference(sourceDt.offset, targetDt.offset)

  // Day boundary
  const dayBoundary = getDayBoundary(sourceDt, targetDt)

  // DST note
  const dstNote = getDstNote(sourceDt, targetDt)

  // Relative time from now
  let relativeTime: string | null = null
  const diffFromNow = targetDt.diff(now, 'minutes').minutes
  if (Math.abs(diffFromNow) >= 1 && Math.abs(diffFromNow) < 24 * 60) {
    relativeTime = targetDt.toRelative() ?? null
  }

  return {
    intent,
    source: buildTimezoneInfo(sourceDt, source),
    target: buildTimezoneInfo(targetDt, target),
    offsetDifference: offsetDiff,
    dayBoundary,
    dstNote,
    relativeTime,
    sourceDateTime: sourceDt.toISO() ?? '',
    targetDateTime: targetDt.toISO() ?? '',
    anchoredToTomorrow,
    anchorNote,
  }
}
