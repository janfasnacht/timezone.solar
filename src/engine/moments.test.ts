import { afterEach, describe, expect, it } from 'vitest'
import { DateTime, Settings } from 'luxon'
import { convert, dayMismatch } from './converter'
import { loadPlacesFor, readQuery } from './read-query'
import { resolveLocation } from './resolver'

/**
 * Searches put together from parts, answered as the app does. What they check is
 * the moment, since a day or a number that was dropped leaves no other trace.
 */
async function ask(query: string, now: string): Promise<string> {
  Settings.now = () => Date.parse(now)
  await loadPlacesFor(query)
  const { parsed, problem } = readQuery(query)
  if (!parsed) return `error: ${problem ?? ''}`
  const place = (name: string | null) => resolveLocation(name ?? 'Zurich')!.primary
  const result = convert({ source: place(parsed.sourceLocation), target: place(parsed.targetLocation), time: parsed.time, dateModifier: parsed.dateModifier })
  const mismatch = dayMismatch(result, parsed.weekday)
  return mismatch ? `error: ${mismatch}` : result.sourceDateTime.slice(0, 16)
}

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

describe('what cannot be used is an error, not dropped', () => {
  const extras = [
    // No single day.
    'next week', 'this weekend', 'next month', 'in 2 months', 'last night',
    // No day at all.
    '31 april', '31.04.2027', '14.13.2027', '30-02-2027',
    // Another day than the one beside it.
    'yesterday', 'monday', '15 march', 'last friday', 'friday next week',
    // No time.
    '25:00', '12:60', '9-5', '15:00-16:00', '2028', '4 hours', '30 minutes later',
    // Another moment.
    'in 2 hours',
  ]
  it.each(extras)('%s', async (extra) => {
    for (const words of [`8 january 3pm ${extra}`, `${extra} 3pm 8 january`]) {
      for (const answer of await inFrames(words, WEDNESDAY_NOON)) expect(answer, words).toMatch(/^error: \S/)
    }
  })

  it('tells when a day and a stretch of time disagree', async () => {
    expect(await ask('in 13 hours today Oslo to Delhi', WEDNESDAY_NOON)).toBe('error: That is 7 January 2027 in Oslo, not today.')
    expect(await ask('in 2 hours today Oslo to Delhi', WEDNESDAY_NOON)).toBe('2027-01-06T14:00')
  })

  it('tells when a place skipped the day', async () => {
    expect(await ask('30 december 2011 3pm Apia', WEDNESDAY_NOON)).toBe('error: That date does not exist in Apia.')
  })

  it('leaves numbers that belong to a name or an offset', async () => {
    expect(await ask('3pm UTC +5 to London', WEDNESDAY_NOON)).toBe('2027-01-07T15:00')
    expect(await ask('9.05 UTC+5:30 to London', WEDNESDAY_NOON)).toBe('2027-01-07T09:05')
    expect(await ask('3pm Sector 3 to London', WEDNESDAY_NOON)).toBe('2027-01-06T15:00')
    expect(await ask('3pm Paris 3e', WEDNESDAY_NOON)).toBe('2027-01-06T15:00')
    expect(await ask('3pm 10115 Berlin', WEDNESDAY_NOON)).toBe('2027-01-06T15:00')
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
