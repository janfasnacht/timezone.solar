import { afterEach, describe, expect, it } from 'vitest'
import { DateTime, Settings } from 'luxon'
import { convert, moveResult, replaceInResult, swapResult } from './converter'
import { loadPlacesFor, readQuery } from './read-query'
import { resolveLocation } from './resolver'
import { buildCanonicalParams } from '../lib/canonicalUrl'

/**
 * Searches put together from parts, answered as the app does. What they check is
 * the moment, since a day or a number that was dropped leaves no other trace.
 */
async function answer(query: string, now: string) {
  Settings.now = () => Date.parse(now)
  await loadPlacesFor(query)
  const { parsed, problem } = readQuery(query)
  if (!parsed) return { moment: `error: ${problem ?? ''}`, notes: [] }
  const place = (name: string | null) => resolveLocation(name ?? 'Zurich')!.primary
  const { sourceDateTime, notes } = convert({ ...parsed, source: place(parsed.sourceLocation), target: place(parsed.targetLocation) })
  return { moment: sourceDateTime.slice(0, 16), notes }
}

const ask = async (query: string, now: string) => (await answer(query, now)).moment

afterEach(() => { Settings.now = () => Date.now() })

const FRAMES = ['X Oslo to Delhi', 'Oslo to Delhi X', 'X Oslo', 'Oslo X']
const inFrames = (words: string, now: string) => Promise.all(FRAMES.map((frame) => ask(frame.replace('X', words), now)))
const all = (answer: string) => FRAMES.map(() => answer)

const WEDNESDAY_NOON = '2027-01-06T11:00:00Z'

describe('a weekday', () => {
  const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
  // January 2027 in calendar weeks: the 4th is a Monday.
  const date = (day: number) => DateTime.utc(2027, 1, 1).plus({ days: day - 1 }).toISODate()

  it.each(DAYS.map((_, i) => i))('asked on weekday %i of the week', async (today) => {
    const now = `${date(4 + today)}T11:00:00Z`
    for (const [i, day] of DAYS.entries()) {
      const thisWeek = 4 + i
      const nextAfterToday = i > today ? thisWeek : thisWeek + 7
      expect(await ask(`${day} 3pm Oslo to Delhi`, now)).toBe(`${date(i >= today ? thisWeek : thisWeek + 7)}T15:00`)
      expect(await ask(`${day} 9am Oslo to Delhi`, now)).toBe(`${date(nextAfterToday)}T09:00`)
      expect(await ask(`this ${day} 9am Oslo to Delhi`, now)).toBe(`${date(i >= today ? thisWeek : thisWeek + 7)}T09:00`)
      expect(await ask(`next ${day} 3pm Oslo to Delhi`, now)).toBe(`${date(nextAfterToday)}T15:00`)
      expect(await ask(`last ${day} 3pm Oslo to Delhi`, now)).toBe(`${date(i < today ? thisWeek : thisWeek - 7)}T15:00`)
      expect(await ask(`${day} next week 3pm Oslo to Delhi`, now)).toBe(`${date(thisWeek + 7)}T15:00`)
    }
  })

  it('is counted where the time is', async () => {
    // Thursday night in Zurich, Friday in Auckland.
    expect(await ask('friday 3pm Auckland to Zurich', '2027-01-07T22:30:00Z')).toBe('2027-01-08T15:00')
    expect(await ask('tomorrow 3pm Auckland', '2027-01-07T22:30:00Z')).toBe('2027-01-09T15:00')
  })
})

describe('the same moment in other words', () => {
  it.each([
    ['2027-03-14T15:00', ['14 march 3pm', 'march 14 3pm', '14th of march 15:00', '14.3. 3pm', '3pm 14.03', '14-03-2027 3pm', '14/03 2027 3pm', '2027-3-14 3pm', 'sunday 14 march 3pm']],
    ['2027-03-14T12:00', ['14.03 noon', '14 march 12pm', '14.03.2027 noon']],
    ['2027-01-07T20:30', ['tomorrow 8:30pm', 'tomorrow evening 8:30', 'tomorrow evening at 8.30', '8.30 tomorrow evening']],
    ['2027-01-10T15:00', ['sun 3pm', 'sunday 3pm', 'in 4 days 3pm', 'in four days 3pm']],
    ['2027-01-14T15:00', ['in a week and a day 3pm', 'in 8 days 3pm', 'thursday next week 3pm']],
    ['2027-01-06T14:30', ['in 2h30', 'in 2h30m', 'in 2 hours and 30 minutes', 'in 2 hours 30 minutes', 'in 2.5 hours']],
    ['2027-01-08T15:00', ['in 2 days and 3 hours', 'in 51 hours', 'day after tomorrow 3pm']],
    ['2027-01-06T10:00', ['2 hours ago', 'two hours ago']],
  ])('%s', async (moment, phrasings) => {
    for (const words of phrasings) expect(await inFrames(words, WEDNESDAY_NOON), words).toEqual(all(moment))
  })
})

describe('two names for one day', () => {
  /** Every way to name the day `days` from `now`. */
  const namesOf = (now: DateTime, days: number) => {
    const day = now.plus({ days })
    const weeks = Math.round(day.startOf('week').diff(now.startOf('week'), 'weeks').weeks)
    const week = { [-1]: 'last', 0: 'this', 1: 'next' }[weeks]
    const months = (day.year - now.year) * 12 + day.month - now.month
    return [
      day.toFormat('d LLLL'), day.toFormat('LLLL d yyyy'), day.toFormat('cccc'),
      days < 0 ? `${-days} days ago` : days > 0 ? `in ${days} days` : 'today',
      ...(days === 1 ? ['tomorrow'] : days === -1 ? ['yesterday'] : []),
      ...(week ? [`${day.toFormat('cccc')} ${week} week`] : []),
      ...(weeks === 1 ? ['next week'] : weeks === -1 ? ['last week'] : []),
      ...(months === 1 ? ['next month'] : months === -1 ? ['last month'] : []),
      ...(day.year === now.year + 1 ? ['next year'] : day.year === now.year - 1 ? ['last year'] : []),
    ]
  }
  // What says too little alone, and is settled by the other.
  const isVague = (name: string) => /^(?:\w+day|(?:next|last) (?:week|month|year))$/.test(name) && !/^(?:to|yester)day$/.test(name)

  // Two weekdays are two days: `friday or monday next week`.
  const isWeekday = (name: string) => /^\w+day\b/.test(name) && !/^(?:to|yester)day$/.test(name)

  it.each(['2027-01-06T11:00:00Z', '2026-12-30T11:00:00Z', '2028-02-28T11:00:00Z'])('agree, asked at %s', async (at) => {
    const now = DateTime.fromISO(at, { zone: 'Europe/Oslo' })
    for (let days = -20; days <= 40; days++) {
      const names = namesOf(now, days)
      for (const one of names) for (const other of names) {
        if (one === other || (isVague(one) && isVague(other)) || (isWeekday(one) && isWeekday(other))) continue
        const query = `${one} ${other} 3pm Oslo to Delhi`
        expect(await answer(query, at), query).toEqual({ moment: `${now.plus({ days }).toISODate()}T15:00`, notes: [] })
      }
    }
  }, 60_000)

  it('settle the year', async () => {
    expect(await answer('14 march next year 3pm Oslo', WEDNESDAY_NOON)).toEqual({ moment: '2028-03-14T15:00', notes: [] })
    expect(await answer('14 march last year 3pm Oslo', WEDNESDAY_NOON)).toEqual({ moment: '2026-03-14T15:00', notes: [] })
  })

  it('reach whoever opens the link later', () => {
    Settings.now = () => Date.parse(WEDNESDAY_NOON)
    const place = (name: string) => resolveLocation(name)!.primary
    const result = convert({ ...readQuery('yesterday 5 january 3pm Oslo to Delhi').parsed!, source: place('Oslo'), target: place('Delhi') })
    expect(buildCanonicalParams(result)?.get('d')).toBe('2027-01-05')
  })
})

describe('what is not used is noted, not dropped', () => {
  it.each([
    // Another day than the one beside it.
    'yesterday', 'monday', '15 march', 'last friday', 'friday next week', 'next week', 'this weekend', 'next month', 'in 2 months',
    // No time.
    '25:00', '12:60', '9-25', '2028', '4 hours', '30 minutes later', 'every week',
  ])('%s', async (extra) => {
    for (const frame of FRAMES) {
      const { moment, notes } = await answer(frame.replace('X', `8 january 3pm ${extra}`), WEDNESDAY_NOON)
      expect(moment, frame).toBe('2027-01-08T15:00')
      expect(notes, frame).toHaveLength(1)
    }
  })

  it.each([
    // A longer time is answered for its first day.
    ['next week 3pm', '2027-01-11T15:00', ['start of “next week”']],
    ['this weekend 3pm', '2027-01-09T15:00', ['start of “this weekend”']],
    ['last weekend 3pm', '2027-01-02T15:00', ['start of “last weekend”']],
    ['next month 3pm', '2027-02-01T15:00', ['start of “next month”']],
    ['last year 3pm', '2026-01-01T15:00', ['start of “last year”']],
    ['9-5 monday to friday', '2027-01-11T09:00', ['start of “9-5” and “monday to friday”']],
    ['9am mon-fri', '2027-01-11T09:00', ['start of “mon-fri”']],
    ['between monday and friday 9am', '2027-01-11T09:00', ['start of “between monday and friday”']],
    ['14-16 march 3pm', '2027-03-14T15:00', ['start of “14-16 march”']],
    ['march 14 to 16 3pm', '2027-03-14T15:00', ['start of “march 14 to 16”']],
    ['today to friday 3pm', '2027-01-06T15:00', ['start of “today to friday”']],
    // These say one day.
    ['friday 3pm next week', '2027-01-15T15:00', []],
    ['in 2 months 3pm', '2027-03-06T15:00', []],
    ['last night at 10', '2027-01-05T22:00', []],
    // An exact day counts before a vague one, and else the first.
    ['tomorrow 14 march 3pm', '2027-03-14T15:00', ['“tomorrow” ignored']],
    ['today or tomorrow 3pm', '2027-01-06T15:00', ['“tomorrow” ignored']],
    ['saturday and friday 3pm', '2027-01-09T15:00', ['“friday” ignored']],
    ['in 2 hours tomorrow 3pm', '2027-01-06T14:00', ['“3pm” and “tomorrow” ignored']],
    ['9-5 march 14', '2027-03-14T09:00', ['start of “9-5”']],
    ['14.-16. march 3pm', '2027-03-14T15:00', ['start of “14.-16. march”']],
    ['a week from friday 3pm', '2027-01-08T15:00', ['“a week from” ignored']],
    ['3pm, 4pm or 5pm', '2027-01-06T15:00', ['“4pm” and “5pm” ignored']],
    // What the calendar says.
    ['31 april 3pm', '2027-04-30T15:00', ['no April 31, so April 30']],
    ['30 february 3pm', '2027-02-28T15:00', ['no February 30, so February 28']],
    ['friday 14 march 3pm', '2027-03-14T15:00', ['March 14 is a Sunday']],
    ['last friday 15 january 3pm', '2027-01-15T15:00', ['January 15, not January 1']],
    ['last friday 8 january 2021 3pm', '2021-01-08T15:00', ['January 8, 2021, not January 1']],
    ['in 2 hours today', '2027-01-06T14:00', []],
  ])('%s', async (words, moment, notes) => {
    for (const frame of FRAMES) expect(await answer(frame.replace('X', words), WEDNESDAY_NOON), frame).toEqual({ moment, notes })
  })

  it('tells when a stretch of time leaves the day', async () => {
    expect(await answer('in 13 hours today Oslo to Delhi', WEDNESDAY_NOON)).toEqual({
      moment: '2027-01-07T01:00', notes: ['January 7 in Oslo, not today'],
    })
  })

  it('tells when a place skipped the day', async () => {
    expect(await answer('30 december 2011 3pm Apia', WEDNESDAY_NOON)).toEqual({
      moment: '2011-12-31T15:00', notes: ['no December 30 in Apia, so December 31, 2011'],
    })
  })

  it('keeps the note with another second place, and drops it with another time', () => {
    Settings.now = () => Date.parse(WEDNESDAY_NOON)
    const place = (name: string) => resolveLocation(name)!.primary
    const result = convert({ ...readQuery('31 april 3pm Oslo to Delhi').parsed!, source: place('Oslo'), target: place('Delhi') })
    expect(replaceInResult(result, 'target', place('Tokyo')).notes).toEqual(result.notes)
    expect(moveResult(result, DateTime.now()).notes).toEqual([])
    expect(moveResult(result, null).notes).toEqual([])
    expect(swapResult(result).notes).toEqual([])
  })

  it('leaves numbers that belong to a name or an offset', async () => {
    expect(await ask('3pm UTC +5 to London', WEDNESDAY_NOON)).toBe('2027-01-07T15:00')
    expect(await ask('9.05 UTC+5:30 to London', WEDNESDAY_NOON)).toBe('2027-01-07T09:05')
    expect(await ask('3pm Sector 3 to London', WEDNESDAY_NOON)).toBe('2027-01-06T15:00')
    expect(await ask('3pm Paris 3e', WEDNESDAY_NOON)).toBe('2027-01-06T15:00')
    expect(await ask('3pm 10115 Berlin', WEDNESDAY_NOON)).toBe('2027-01-06T15:00')
  })
})

describe('a second time is noted, and the first answered', () => {
  it.each([
    // The start of a range, in the half of the day the end calls for.
    ['3pm to 4pm', '15:00', ['start of “3pm to 4pm”']],
    ['3-4pm', '15:00', ['start of “3-4pm”']],
    ['3 – 4pm', '15:00', ['start of “3 – 4pm”']],
    ['3-3:30pm', '15:00', ['start of “3-3:30pm”']],
    ['9-5pm', '09:00', ['start of “9-5pm”']],
    ['11-1pm', '11:00', ['start of “11-1pm”']],
    ['12-1pm', '12:00', ['start of “12-1pm”']],
    ['10-2am', '22:00', ['start of “10-2am”']],
    ['12-1am', '00:00', ['start of “12-1am”']],
    ['9-5', '09:00', ['start of “9-5”']],
    ['15:00-16:00', '15:00', ['start of “15:00-16:00”']],
    ['between 3pm and 4pm', '15:00', ['start of “between 3pm and 4pm”']],
    ['noon to midnight', '12:00', ['start of “noon to midnight”']],
    // Two times without a range. A number alone gives way.
    ['3pm and 4pm', '15:00', ['“4pm” ignored']],
    ['3pm or 4pm', '15:00', ['“4pm” ignored']],
    ['3 or 4pm', '15:00', ['“4pm” ignored']],
    ['3pm through 5pm', '15:00', ['start of “3pm through 5pm”']],
    ['7 3pm', '15:00', ['“7” ignored']],
    ['3pm 7', '15:00', ['“7” ignored']],
    // One time, said twice.
    ['12pm noon', '12:00', []],
  ])('%s', async (words, clock, notes) => {
    for (const frame of FRAMES) {
      const { parsed } = readQuery(frame.replace('X', words))
      const [hour, minute] = clock.split(':').map(Number)
      expect(parsed?.time, frame).toEqual({ type: 'absolute', hour, minute })
      expect((await answer(frame.replace('X', words), WEDNESDAY_NOON)).notes, frame).toEqual(notes)
      // `to` in a range is no direction.
      expect(parsed?.sourceLocation, frame).toBe('Oslo')
    }
  })

  it('leaves the time of each place to its place', () => {
    expect(readQuery('3pm Oslo 4pm Delhi').parsed).toMatchObject({ sourceLocation: 'Oslo', targetLocation: 'Delhi', time: { hour: 15 } })
    expect(readQuery('3pm Paris 17 to London').parsed).toMatchObject({ sourceLocation: 'Paris', targetLocation: 'London', time: { hour: 15 } })
  })
})

describe('while the clocks change', () => {
  // New York skipped 2:30 this morning.
  const now = '2027-03-14T16:00:00Z'
  it.each([
    ['2:30am tomorrow', '2027-03-15T02:30'],
    ['2:30am monday', '2027-03-15T02:30'],
    ['2:30am', '2027-03-15T02:30'],
    ['in 3 days 2:30am', '2027-03-17T02:30'],
    ['29 february 2:30am', '2028-02-29T02:30'],
  ])('%s is not moved by the gap today', async (words, moment) => {
    expect(await ask(`${words} New York to London`, now)).toBe(moment)
  })
})
