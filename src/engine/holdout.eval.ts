/**
 * Scores questions other people wrote, see `eval/README.md`. Failures of the
 * tuning half are printed; of the sealed half, only counts.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'
import { loadNames } from './city-table'
import { pinEvalEnvironment } from './eval'
import { loadPlacesFor, readQuery } from './read-query'
import { normalize, resolveLocation } from './resolver'

interface Question {
  input: string
  places: string[]
  time: { hour: number; minute: number } | null
  sealed: boolean
}

/** What the committed parser gets right. Raise them with a gain, never lower them. */
const RIGHT = { tuning: 213, sealed: 188 }

pinEvalEnvironment()

const questions = ['massive', 'clinc'].flatMap((source) =>
  JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', 'vendor', `questions-${source}.json`), 'utf8')) as Question[],
)
await Promise.all(questions.map(({ input, places }) => Promise.all([loadPlacesFor(input), loadNames(places.map(normalize))])))

const zoneOf = (name: string) => resolveLocation(name)?.primary.iana ?? null

type Outcome = 'right' | 'wrong answer' | 'error card'

function judge({ input, places, time }: Question): Outcome {
  const { parsed } = readQuery(input)
  const named = [parsed?.sourceLocation, parsed?.targetLocation].filter((name) => typeof name === 'string')
  const got = named.map(zoneOf)
  if (got.length === 0 || got.includes(null)) return 'error card'
  const clock = parsed?.time.type === 'absolute' ? { hour: parsed.time.hour, minute: parsed.time.minute } : null
  const isSame = JSON.stringify([got.sort(), clock]) === JSON.stringify([places.map(zoneOf).sort(), time])
  return isSame ? 'right' : 'wrong answer'
}

describe('questions other people wrote', () => {
  it.each(['tuning', 'sealed'] as const)('%s half', (half) => {
    const outcomes = questions.filter((q) => q.sealed === (half === 'sealed')).map((q) => [judge(q), q.input] as const)
    const count = (outcome: Outcome) => outcomes.filter(([o]) => o === outcome).length
    console.log(`Holdout, ${half}: ${count('right')} of ${outcomes.length} right, ${count('wrong answer')} wrong, ${count('error card')} errors`)
    if (half === 'tuning') for (const [outcome, input] of outcomes) if (outcome !== 'right') console.log(`  ${outcome}: ${input}`)
    expect(count('right')).toBeGreaterThanOrEqual(RIGHT[half])
  })
})
