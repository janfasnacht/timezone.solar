import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { DateTime, Settings } from 'luxon'
import { placeLabel } from './place-label'
import { convert, moveResult, refreshResult, replaceInResult, swapResult } from './converter'
import type { LocationRef, ConversionIntent, TimeRef } from './types'

// Helper to build a minimal LocationRef
function loc(iana: string, displayName: string): LocationRef {
  return { iana, displayName, kind: 'city', resolveMethod: 'city-db' }
}

// Helper to build a ConversionIntent
function intent(
  source: LocationRef,
  target: LocationRef,
  time: TimeRef = { type: 'now' },
  dateModifier: ConversionIntent['dateModifier'] = null,
): ConversionIntent {
  return { source, target, time, dateModifier }
}

const NYC = loc('America/New_York', 'New York')
const LA = loc('America/Los_Angeles', 'Los Angeles')
const LONDON = loc('Europe/London', 'London')
const TOKYO = loc('Asia/Tokyo', 'Tokyo')
const KOLKATA = loc('Asia/Kolkata', 'Kolkata')
const SYDNEY = loc('Australia/Sydney', 'Sydney')
const SEOUL = loc('Asia/Seoul', 'Seoul')

describe('converter', () => {
  // Default pin: 2026-03-01 10:00 EST (before US spring-forward on Mar 8)
  const DEFAULT_PIN = new Date('2026-03-01T15:00:00Z').getTime() // 10:00 AM EST

  beforeEach(() => {
    Settings.now = () => DEFAULT_PIN
  })

  afterEach(() => {
    Settings.now = () => Date.now()
  })

  // --- Basic conversions ---

  describe('basic conversions', () => {
    it('NYC to LA: 3 hours behind', () => {
      const result = convert(intent(NYC, LA, { type: 'absolute', hour: 10, minute: 0 }))
      expect(result.target.formattedTime24).toBe('07:00')
      expect(result.offsetDifference).toBe('-3h')
      expect(result.dayBoundary).toBe('same day')
    })

    it('NYC to London: 5 hours ahead (before DST)', () => {
      const result = convert(intent(NYC, LONDON, { type: 'absolute', hour: 10, minute: 0 }))
      expect(result.target.formattedTime24).toBe('15:00')
      expect(result.offsetDifference).toBe('+5h')
    })

    it('Tokyo to NYC: crosses day boundary', () => {
      const result = convert(intent(TOKYO, NYC, { type: 'absolute', hour: 2, minute: 0 }))
      // Tokyo 2:00 AM → NYC previous day (14 hours behind)
      expect(result.target.formattedTime24).toBe('12:00')
      expect(result.dayBoundary).toBe('yesterday')
    })

    it('NYC to Kolkata: half-hour offset', () => {
      const result = convert(intent(NYC, KOLKATA, { type: 'absolute', hour: 10, minute: 0 }))
      expect(result.target.formattedTime24).toBe('20:30')
      expect(result.offsetDifference).toBe('+10h 30m')
    })
  })

  // --- No time specified ---

  describe('no time specified', () => {
    it('uses current time when no time given', () => {
      const result = convert(intent(NYC, LA))
      // Pinned at 10:00 EST → 7:00 PST
      expect(result.source.formattedTime24).toBe('10:00')
      expect(result.target.formattedTime24).toBe('07:00')
    })

    it('uses current time for different zones', () => {
      const result = convert(intent(NYC, LONDON))
      expect(result.source.formattedTime24).toBe('10:00')
      expect(result.target.formattedTime24).toBe('15:00')
    })
  })

  // --- Date modifiers ---

  describe('date modifiers', () => {
    it('tomorrow shifts by +1 day', () => {
      const result = convert(intent(NYC, LONDON, { type: 'absolute', hour: 10, minute: 0 }, 'tomorrow'))
      expect(result.dayBoundary).toBe('same day')
      expect(result.source.formattedTime24).toBe('10:00')
      // The source should be March 2 (tomorrow from March 1)
      expect(result.sourceDateTime).toContain('2026-03-02')
    })

    it('yesterday shifts by -1 day', () => {
      const result = convert(intent(NYC, LONDON, { type: 'absolute', hour: 10, minute: 0 }, 'yesterday'))
      expect(result.sourceDateTime).toContain('2026-02-28')
    })

    it('today prevents temporal anchoring', () => {
      // 8am is in the past (pinned at 10am), but "today" should prevent auto-tomorrow
      const result = convert(intent(NYC, LONDON, { type: 'absolute', hour: 8, minute: 0 }, 'today'))
      expect(result.anchoredToTomorrow).toBe(false)
      expect(result.source.formattedTime24).toBe('08:00')
      expect(result.sourceDateTime).toContain('2026-03-01')
    })

    it('tomorrow without time uses current time + 1 day', () => {
      const result = convert(intent(NYC, LONDON, { type: 'now' }, 'tomorrow'))
      expect(result.sourceDateTime).toContain('2026-03-02')
      expect(result.source.formattedTime24).toBe('10:00')
    })

    it('yesterday without time uses current time - 1 day', () => {
      const result = convert(intent(NYC, LONDON, { type: 'now' }, 'yesterday'))
      expect(result.sourceDateTime).toContain('2026-02-28')
    })
  })

  // --- Temporal anchoring ---

  describe('temporal anchoring', () => {
    it('past time auto-anchors to tomorrow', () => {
      // 8am is in the past (pinned at 10am) → should anchor to tomorrow
      const result = convert(intent(NYC, LONDON, { type: 'absolute', hour: 8, minute: 0 }))
      expect(result.anchoredToTomorrow).toBe(true)
      expect(result.anchorNote).toContain('tomorrow')
      expect(result.sourceDateTime).toContain('2026-03-02')
    })

    it('future time stays on same day', () => {
      // 14:00 is in the future (pinned at 10am)
      const result = convert(intent(NYC, LONDON, { type: 'absolute', hour: 14, minute: 0 }))
      expect(result.anchoredToTomorrow).toBe(false)
      expect(result.sourceDateTime).toContain('2026-03-01')
    })

    it('explicit "today" prevents anchoring', () => {
      const result = convert(intent(NYC, LONDON, { type: 'absolute', hour: 8, minute: 0 }, 'today'))
      expect(result.anchoredToTomorrow).toBe(false)
    })
  })

  // --- Relative time ---

  describe('relative time', () => {
    it('+60 min from now', () => {
      const result = convert(intent(NYC, LONDON, { type: 'relative', minutes: 60 }))
      // 10:00 + 60m = 11:00 EST → 16:00 GMT
      expect(result.source.formattedTime24).toBe('11:00')
      expect(result.target.formattedTime24).toBe('16:00')
    })

    it('reads as many hours away as were asked for', () => {
      let reading = DEFAULT_PIN + 20_000
      Settings.now = () => reading++
      expect(convert(intent(NYC, LONDON, { type: 'relative', minutes: 300 })).relativeTime).toBe('in 5 hours')
    })

    it('+120 min from now', () => {
      const result = convert(intent(NYC, LA, { type: 'relative', minutes: 120 }))
      // 10:00 + 120m = 12:00 EST → 09:00 PST
      expect(result.source.formattedTime24).toBe('12:00')
      expect(result.target.formattedTime24).toBe('09:00')
    })

    it('+30 min across zones', () => {
      const result = convert(intent(NYC, TOKYO, { type: 'relative', minutes: 30 }))
      // 10:00 + 30m = 10:30 EST → 00:30 JST (next day)
      expect(result.source.formattedTime24).toBe('10:30')
      expect(result.target.formattedTime24).toBe('00:30')
    })
  })

  // --- Day boundaries ---

  describe('day boundaries', () => {
    it('shows "tomorrow" for next-day conversions', () => {
      const result = convert(intent(NYC, TOKYO, { type: 'absolute', hour: 15, minute: 0 }))
      // 15:00 EST → 05:00 JST (next day)
      expect(result.dayBoundary).toBe('tomorrow')
    })

    it('shows "yesterday" for previous-day conversions', () => {
      const result = convert(intent(TOKYO, NYC, { type: 'absolute', hour: 2, minute: 0 }))
      expect(result.dayBoundary).toBe('yesterday')
    })

    it('shows "same day" for same-day conversions', () => {
      const result = convert(intent(NYC, LONDON, { type: 'absolute', hour: 10, minute: 0 }))
      expect(result.dayBoundary).toBe('same day')
    })

    it.each([
      // 2026 has 365 days, 2028 has 366.
      ['December 31', 2026, LA, TOKYO, 12, 31, 'tomorrow'],
      ['January 1', 2027, TOKYO, LA, 1, 1, 'yesterday'],
      ['December 31 of a leap year', 2028, LA, TOKYO, 12, 31, 'tomorrow'],
      ['January 1 after a leap year', 2029, TOKYO, LA, 1, 1, 'yesterday'],
    ])('counts one day across New Year: %s %i', (_, year, from, to, month, day, expected) => {
      const result = convert(intent(from, to, { type: 'absolute', hour: 12, minute: 0 }, { type: 'date', year, month, day }))
      expect(result.dayBoundary).toBe(expected)
    })

    it('shows "+N days" for multi-day difference', () => {
      // Large offset + tomorrow modifier
      const result = convert(intent(NYC, TOKYO, { type: 'absolute', hour: 15, minute: 0 }, 'tomorrow'))
      // Tomorrow's 15:00 EST → day after tomorrow 05:00 JST
      expect(result.dayBoundary).toBe('tomorrow')
    })
  })

  // --- DST: US Spring Forward (Mar 8, 2026) ---

  describe('DST: US Spring Forward', () => {
    it('handles gap hour on Mar 8', () => {
      // Pin to Mar 7 22:00 EST → before spring forward
      Settings.now = () => new Date('2026-03-08T03:00:00Z').getTime()

      // 2:30 AM on Mar 8 falls in the gap — Luxon handles this gracefully
      const result = convert(intent(NYC, LONDON, { type: 'absolute', hour: 2, minute: 30 }))
      expect(result.source.formattedTime24).toBeDefined()
      expect(result.target.formattedTime24).toBeDefined()
    })

    it('EDT offset check after spring forward', () => {
      // Pin to Mar 9 (after spring forward)
      Settings.now = () => new Date('2026-03-09T14:00:00Z').getTime()

      const result = convert(intent(NYC, LONDON, { type: 'absolute', hour: 10, minute: 0 }))
      // NYC is now EDT (-4), London is GMT (+0) → +4h difference
      expect(result.offsetDifference).toBe('+4h')
    })

    it('before spring forward shows EST offset', () => {
      const result = convert(intent(NYC, LONDON, { type: 'absolute', hour: 10, minute: 0 }))
      // Pinned Mar 1 → EST (-5), London GMT (+0) → +5h
      expect(result.offsetDifference).toBe('+5h')
    })
  })

  // --- DST: US Fall Back (Nov 1, 2026) ---

  describe('DST: US Fall Back', () => {
    it('EST offset after fall back', () => {
      // Pin to Nov 2 (after fall back)
      Settings.now = () => new Date('2026-11-02T15:00:00Z').getTime()

      const result = convert(intent(NYC, LONDON, { type: 'absolute', hour: 10, minute: 0 }))
      // NYC EST (-5), London GMT (+0) → +5h
      expect(result.offsetDifference).toBe('+5h')
    })

    it('EDT→EST transition period', () => {
      // Pin to Oct 31 (still EDT)
      Settings.now = () => new Date('2026-10-31T14:00:00Z').getTime()

      const result = convert(intent(NYC, LONDON, { type: 'absolute', hour: 10, minute: 0 }))
      // NYC EDT (-4), London GMT (+0) → +4h
      expect(result.offsetDifference).toBe('+4h')
    })
  })

  // --- DST: Europe (Mar 29, 2026 spring forward) ---

  describe('DST: Europe', () => {
    it('before London spring forward', () => {
      // Pin to Mar 28 (London still GMT)
      Settings.now = () => new Date('2026-03-28T12:00:00Z').getTime()

      const result = convert(intent(LONDON, NYC, { type: 'absolute', hour: 15, minute: 0 }))
      // London GMT, NYC EDT (-4) → -4h
      expect(result.offsetDifference).toBe('-4h')
    })

    it('after London spring forward', () => {
      // Pin to Mar 30 (London now BST +1)
      Settings.now = () => new Date('2026-03-30T12:00:00Z').getTime()

      const result = convert(intent(LONDON, NYC, { type: 'absolute', hour: 15, minute: 0 }))
      // London BST (+1), NYC EDT (-4) → -5h
      expect(result.offsetDifference).toBe('-5h')
    })
  })

  // --- DST: Southern hemisphere ---

  describe('DST: Southern hemisphere', () => {
    it('Sydney before April fall-back', () => {
      // Pin to April 4 (Sydney still AEDT +11)
      Settings.now = () => new Date('2026-04-04T00:00:00Z').getTime()

      const result = convert(intent(SYDNEY, LONDON, { type: 'absolute', hour: 12, minute: 0 }))
      // Sydney AEDT (+11), London BST (+1) → -10h
      expect(result.offsetDifference).toBe('-10h')
    })

    it('Sydney after April fall-back', () => {
      // Pin to April 6 (Sydney now AEST +10)
      Settings.now = () => new Date('2026-04-06T00:00:00Z').getTime()

      const result = convert(intent(SYDNEY, LONDON, { type: 'absolute', hour: 12, minute: 0 }))
      // Sydney AEST (+10), London BST (+1) → -9h
      expect(result.offsetDifference).toBe('-9h')
    })
  })

  // --- Same timezone ---

  describe('same timezone', () => {
    it('offset +0h for same timezone', () => {
      const result = convert(intent(NYC, NYC, { type: 'absolute', hour: 10, minute: 0 }))
      expect(result.offsetDifference).toBe('+0h')
      expect(result.dayBoundary).toBe('same day')
    })
  })

  // --- offsetDifference formatting ---

  describe('offsetDifference formatting', () => {
    it('positive whole hours', () => {
      const result = convert(intent(NYC, LONDON, { type: 'absolute', hour: 10, minute: 0 }))
      expect(result.offsetDifference).toBe('+5h')
    })

    it('half-hour offset includes minutes', () => {
      const result = convert(intent(NYC, KOLKATA, { type: 'absolute', hour: 10, minute: 0 }))
      expect(result.offsetDifference).toBe('+10h 30m')
    })

    it('negative whole hours', () => {
      const result = convert(intent(LONDON, NYC, { type: 'absolute', hour: 10, minute: 0 }))
      expect(result.offsetDifference).toBe('-5h')
    })

    it('negative from LA to NYC', () => {
      const result = convert(intent(LA, NYC, { type: 'absolute', hour: 10, minute: 0 }))
      expect(result.offsetDifference).toBe('+3h')
    })
  })

  // --- DST notes ---

  describe('DST notes', () => {
    it('both DST active', () => {
      // Pin to July (both NYC and London in DST)
      Settings.now = () => new Date('2026-07-01T14:00:00Z').getTime()

      const result = convert(intent(NYC, LONDON, { type: 'absolute', hour: 10, minute: 0 }))
      expect(result.dstNote).toBe('DST active in both locations')
    })

    it('source only DST', () => {
      // NYC in EDT, Tokyo never DST
      Settings.now = () => new Date('2026-07-01T14:00:00Z').getTime()

      const result = convert(intent(NYC, TOKYO, { type: 'absolute', hour: 10, minute: 0 }))
      expect(result.dstNote).toBe('DST active in source location')
    })

    it('target only DST', () => {
      // Tokyo never DST, London in BST
      Settings.now = () => new Date('2026-07-01T14:00:00Z').getTime()

      const result = convert(intent(TOKYO, LONDON, { type: 'absolute', hour: 10, minute: 0 }))
      expect(result.dstNote).toBe('DST active in target location')
    })

    it('neither in DST', () => {
      // Winter: Tokyo and Seoul, neither has DST
      const result = convert(intent(TOKYO, SEOUL, { type: 'absolute', hour: 10, minute: 0 }))
      expect(result.dstNote).toBeNull()
    })
  })

  // --- Countries ---

  describe('countries with several times', () => {
    const country = (iana: string, displayName: string): LocationRef =>
      ({ iana, displayName, kind: 'country', resolveMethod: 'country' })
    const labelFor = (ref: LocationRef) => placeLabel(convert(intent(NYC, ref)).target)

    it('names the capital, whose time it is', () => {
      expect(labelFor(country('America/Sao_Paulo', 'Brazil'))).toBe('Brasília, Brazil')
      expect(labelFor(country('Asia/Tokyo', 'Japan'))).toBe('Japan')
    })
  })

  // --- moveResult ---

  describe('moveResult', () => {
    // Read as text, `At Taj` is another place.
    const AT_TAJ = { ...loc('Africa/Tripoli', 'At Taj'), placeId: 88562 }

    beforeEach(() => { Settings.now = () => Date.parse('2026-12-29T20:00:00Z') })
    afterEach(() => { Settings.now = () => Date.now() })

    it('keeps both places and moves the moment', () => {
      const moved = moveResult(convert(intent(AT_TAJ, TOKYO)), DateTime.fromISO('2026-12-29T21:30:00Z'))
      expect([moved.intent.source, moved.intent.target]).toEqual([AT_TAJ, TOKYO])
      expect([moved.source.formattedTime24, moved.target.formattedTime24]).toEqual(['23:30', '06:30'])
      expect(moved.intent.dateModifier).toBeNull()
    })

    it('names the day where a bare time would mean another', () => {
      // 14:00 today has passed in Tripoli, and bare would be tomorrow's.
      const earlier = moveResult(convert(intent(AT_TAJ, TOKYO)), DateTime.fromISO('2026-12-29T12:00:00Z'))
      expect(earlier.intent.dateModifier).toEqual({ type: 'date', year: 2026, month: 12, day: 29 })
      expect(convert(earlier.intent).sourceDateTime).toBe('2026-12-29T14:00:00.000+02:00')
    })

    it('goes back to now, and drops the date', () => {
      const now = moveResult(convert(intent(AT_TAJ, TOKYO, { type: 'absolute', hour: 15, minute: 0 }, 'tomorrow')), null)
      expect(now.intent).toEqual(intent(AT_TAJ, TOKYO))
      expect(now.source.formattedTime24).toBe('22:00')
    })
  })

  // --- the hour that comes twice ---

  describe('when the clocks go back', () => {
    // New York repeats 01:00 on 2026-11-01: 05:00 and 06:00 UTC.
    beforeEach(() => { Settings.now = () => Date.parse('2026-11-01T03:00:00Z') })
    afterEach(() => { Settings.now = () => Date.now() })

    const step = (from: string, hours: number, count: number) => {
      let result = moveResult(convert(intent(NYC, LONDON)), DateTime.fromISO(from))
      return Array.from({ length: count }, () => {
        result = moveResult(result, DateTime.fromISO(result.sourceDateTime).plus({ hours }))
        return `${result.source.formattedTime24} ${result.source.abbreviation} ${result.target.formattedTime24}`
      })
    }

    it('steps through both, either way', () => {
      expect(step('2026-11-01T04:00:00Z', 1, 3)).toEqual(['01:00 EDT 05:00', '01:00 EST 06:00', '02:00 EST 07:00'])
      expect(step('2026-11-01T07:00:00Z', -1, 3)).toEqual(['01:00 EST 06:00', '01:00 EDT 05:00', '00:00 EDT 04:00'])
    })

    it('stays in the second one when a place changes on the other side', () => {
      const second = moveResult(convert(intent(NYC, LONDON)), DateTime.fromISO('2026-11-01T06:00:00Z'))
      expect(swapResult(swapResult(second)).target.formattedTime24).toBe('06:00')
      expect(second.relativeTime).toBe('in 3 hours')
      expect(replaceInResult(second, 'target', TOKYO).target.formattedTime24).toBe('15:00')
    })
  })

  // --- refreshResult ---

  describe('refreshResult', () => {
    // 23:30 in London, 08:30 the next day in Tokyo.
    const ASKED = Date.parse('2026-12-29T23:30:00Z')
    // The clock moves between two readings of it, as it does in a browser.
    const twoHoursLater = (time: TimeRef, dateModifier: ConversionIntent['dateModifier'] = null) => {
      Settings.now = () => ASKED
      const asked = convert(intent(LONDON, TOKYO, time, dateModifier))
      let reading = ASKED + 2 * 3_600_000
      Settings.now = () => reading++
      return refreshResult(asked)
    }

    it('follows the clock where no time was asked for, past midnight too', () => {
      const live = twoHoursLater({ type: 'now' })
      expect(live.sourceDateTime).toContain('2026-12-30T01:30')
      expect(live.dayBoundary).toBe('same day')
      const tomorrow = twoHoursLater({ type: 'now' }, 'tomorrow')
      expect(tomorrow.sourceDateTime).toContain('2026-12-31T01:30')
      expect(tomorrow.relativeTime).toBeNull()
    })

    it('holds a time that was asked for, and counts down to it', () => {
      const fixed = twoHoursLater({ type: 'relative', minutes: 300 })
      expect(fixed.sourceDateTime).toContain('2026-12-30T04:30')
      expect(fixed.relativeTime).toBe('in 3 hours')
    })
  })

  // --- replaceInResult ---

  describe('replaceInResult', () => {
    it('keeps the other place, the time and the date', () => {
      const asked = convert(intent(NYC, TOKYO, { type: 'absolute', hour: 15, minute: 0 }, 'tomorrow'))
      const replaced = replaceInResult(asked, 'source', LA)
      expect(replaced.intent).toEqual({ ...asked.intent, source: LA })
      expect(replaced.sourceDateTime).toBe('2026-03-02T15:00:00.000-08:00')
      expect(replaceInResult(asked, 'target', LONDON).sourceDateTime).toBe(asked.sourceDateTime)
    })
  })

  // --- swapResult ---

  describe('swapResult', () => {
    it('reverses source and target', () => {
      const original = convert(intent(NYC, LONDON, { type: 'absolute', hour: 10, minute: 0 }))
      const swapped = swapResult(original)

      expect(swapped.source.iana).toBe('Europe/London')
      expect(swapped.target.iana).toBe('America/New_York')
    })

    it('swaps source/target cities and iana zones', () => {
      const original = convert(intent(NYC, LONDON, { type: 'absolute', hour: 10, minute: 0 }))
      const swapped = swapResult(original)

      // City and iana should be swapped
      expect(swapped.source.city).toBe(original.target.city)
      expect(swapped.target.city).toBe(original.source.city)
      expect(swapped.source.iana).toBe(original.target.iana)
      expect(swapped.target.iana).toBe(original.source.iana)
    })

    it('resets anchoredToTomorrow', () => {
      // Force anchoring
      const original = convert(intent(NYC, LONDON, { type: 'absolute', hour: 8, minute: 0 }))
      expect(original.anchoredToTomorrow).toBe(true)

      const swapped = swapResult(original)
      expect(swapped.anchoredToTomorrow).toBe(false)
      expect(swapped.anchorNote).toBeNull()
    })

    it('shows each time in its own zone, whatever zone the browser is in', () => {
      const zone = Settings.defaultZone
      Settings.defaultZone = 'Europe/Zurich'
      try {
        const swapped = swapResult(convert(intent(NYC, TOKYO, { type: 'absolute', hour: 15, minute: 0 })))
        expect(swapped.source.formattedTime24).toBe('05:00')
        expect(swapped.target.formattedTime24).toBe('15:00')
        expect(swapped.offsetDifference).toBe('-14h')
      } finally {
        Settings.defaultZone = zone
      }
    })

    // Pinned to Sunday 2026-03-01, 10:00 in New York.
    it.each<[string, TimeRef, ConversionIntent['dateModifier'], ConversionIntent['dateModifier']]>([
      ['a named date, on the day it is in the new source',
        { type: 'absolute', hour: 15, minute: 0 }, { type: 'date', year: null, month: 5, day: 14 },
        { type: 'date', year: 2026, month: 5, day: 15 }],
      ['tomorrow, across midnight',
        { type: 'absolute', hour: 20, minute: 0 }, 'tomorrow', { type: 'date', year: 2026, month: 3, day: 3 }],
      ['the current time, which a bare time would read as tomorrow',
        { type: 'now' }, null, { type: 'date', year: 2026, month: 3, day: 2 }],
      ['no date for a bare time still to come', { type: 'absolute', hour: 15, minute: 0 }, null, null],
      ['no date for a bare time already past', { type: 'absolute', hour: 8, minute: 0 }, null, null],
    ])('names %s, and reopens on the same instant', (_, time, dateModifier, expected) => {
      // Half a minute in, so the current minute has already started.
      Settings.now = () => DEFAULT_PIN + 30_000
      const original = convert(intent(NYC, TOKYO, time, dateModifier))
      const swapped = swapResult(original)
      expect(swapped.intent.dateModifier).toEqual(expected)

      const minute = (iso: string) => Math.floor(Date.parse(iso) / 60_000)
      const reopened = convert(swapped.intent)
      expect(minute(reopened.sourceDateTime)).toBe(minute(original.targetDateTime))
    })
  })

  // --- TimezoneInfo fields ---

  describe('TimezoneInfo fields', () => {
    it('formattedTime12 has AM/PM format', () => {
      const result = convert(intent(NYC, LONDON, { type: 'absolute', hour: 10, minute: 0 }))
      expect(result.source.formattedTime12).toMatch(/^\d{1,2}:\d{2}\s(AM|PM)$/)
    })

    it('formattedTime24 has 24h format', () => {
      const result = convert(intent(NYC, LONDON, { type: 'absolute', hour: 10, minute: 0 }))
      expect(result.source.formattedTime24).toMatch(/^\d{2}:\d{2}$/)
    })

    it('abbreviation is non-empty', () => {
      const result = convert(intent(NYC, LONDON, { type: 'absolute', hour: 10, minute: 0 }))
      expect(result.source.abbreviation.length).toBeGreaterThan(0)
      expect(result.target.abbreviation.length).toBeGreaterThan(0)
    })
  })

  // --- Day-of-week date modifiers ---

  describe('day-of-week date modifiers', () => {
    // Pinned to 2026-03-01 which is a Sunday (weekday 7 in Luxon)

    it('next Tuesday resolves to 2026-03-03', () => {
      const mod = { type: 'day-of-week' as const, day: 'tuesday' as const, anchor: 'next' as const }
      const result = convert(intent(NYC, LONDON, { type: 'absolute', hour: 15, minute: 0 }, mod))
      expect(result.sourceDateTime).toContain('2026-03-03')
      expect(result.source.formattedTime24).toBe('15:00')
    })

    it('this Friday from Sunday is the coming one, 2026-03-06', () => {
      const mod = { type: 'day-of-week' as const, day: 'friday' as const, anchor: 'this' as const }
      const result = convert(intent(NYC, LONDON, { type: 'absolute', hour: 12, minute: 0 }, mod))
      expect(result.sourceDateTime).toContain('2026-03-06')
    })

    it('last Saturday resolves to 2026-02-28', () => {
      const mod = { type: 'day-of-week' as const, day: 'saturday' as const, anchor: 'last' as const }
      const result = convert(intent(NYC, LONDON, { type: 'absolute', hour: 20, minute: 0 }, mod))
      expect(result.sourceDateTime).toContain('2026-02-28')
    })

    it('bare Monday resolves to next Monday 2026-03-02', () => {
      const mod = { type: 'day-of-week' as const, day: 'monday' as const, anchor: 'bare' as const }
      const result = convert(intent(NYC, TOKYO, { type: 'absolute', hour: 9, minute: 0 }, mod))
      expect(result.sourceDateTime).toContain('2026-03-02')
    })

    it.each([
      ['bare', 15, '2026-03-01'],
      // It is 10am in New York.
      ['bare', 9, '2026-03-08'],
      ['this', 9, '2026-03-01'],
      ['last', 15, '2026-02-22'],
      ['this-week', 15, '2026-03-01'],
      ['next-week', 15, '2026-03-08'],
      ['last-week', 15, '2026-02-22'],
    ] as const)('%s Sunday at %i:00, on a Sunday, is %s', (anchor, hour, date) => {
      const result = convert(intent(NYC, LONDON, { type: 'absolute', hour, minute: 0 }, { type: 'day-of-week', day: 'sunday', anchor }))
      expect(result.sourceDateTime).toContain(date)
    })

    it('day-of-week prevents temporal anchoring', () => {
      // 8am is in the past (pinned at 10am), but day-of-week should not auto-anchor
      const mod = { type: 'day-of-week' as const, day: 'tuesday' as const, anchor: 'next' as const }
      const result = convert(intent(NYC, LONDON, { type: 'absolute', hour: 8, minute: 0 }, mod))
      expect(result.anchoredToTomorrow).toBe(false)
      expect(result.sourceDateTime).toContain('2026-03-03')
    })

    it('day-of-week with time.type === now works', () => {
      const mod = { type: 'day-of-week' as const, day: 'wednesday' as const, anchor: 'next' as const }
      const result = convert(intent(NYC, TOKYO, { type: 'now' }, mod))
      // Sunday + next Wednesday = +3 days = 2026-03-04
      expect(result.sourceDateTime).toContain('2026-03-04')
    })

    it('this Sunday on a Sunday resolves to current day (diff = 0)', () => {
      const mod = { type: 'day-of-week' as const, day: 'sunday' as const, anchor: 'this' as const }
      const result = convert(intent(NYC, LONDON, { type: 'absolute', hour: 15, minute: 0 }, mod))
      expect(result.sourceDateTime).toContain('2026-03-01')
    })

    it('next Sunday skips current day', () => {
      const mod = { type: 'day-of-week' as const, day: 'sunday' as const, anchor: 'next' as const }
      const result = convert(intent(NYC, LONDON, { type: 'absolute', hour: 15, minute: 0 }, mod))
      expect(result.sourceDateTime).toContain('2026-03-08')
    })
  })

  // --- intent field ---

  describe('intent field', () => {
    it('result carries the intent that produced it', () => {
      const i = intent(NYC, LONDON, { type: 'absolute', hour: 10, minute: 0 }, 'tomorrow')
      const result = convert(i)
      expect(result.intent).toBe(i)
      expect(result.intent.source).toBe(NYC)
      expect(result.intent.target).toBe(LONDON)
      expect(result.intent.time).toEqual({ type: 'absolute', hour: 10, minute: 0 })
      expect(result.intent.dateModifier).toBe('tomorrow')
    })
  })
})
