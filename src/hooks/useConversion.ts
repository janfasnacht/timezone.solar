import { useState, useCallback, useMemo, useRef } from 'react'
import { loadPlacesFor, readQuery } from '@/engine/read-query'
import type { MatchType } from '@/engine/confidence'
import { resolveLocation, resolvePlaceId } from '@/engine/resolver'
import { convert, dayMismatch, refreshResult } from '@/engine/converter'
import { suggestPlace } from '@/engine/place-choices'
import { loadLinkParts, placeOfZone, resolveLinkPart } from '@/engine/place-link'
import type { CanonicalQuery } from '@/lib/canonicalUrl'
import { replacePlace } from '@/lib/replacePlace'
import { useMinuteTick } from '@/hooks/useMinuteTick'
import { getSnapshot } from '@/lib/preferences'
import type { ConversionResult, ConversionError, LocationRef } from '@/engine/types'

interface UseConversionReturn {
  /** Kept current by the minute. */
  result: ConversionResult | null
  error: ConversionError | null
  isUsingCurrentTime: boolean
  isImplicitLocal: boolean
  matchType: MatchType
  /** A place the query names is still being fetched. */
  isLoading: boolean
  runConversion: (query: string) => void
  /** Opens a shared link. `onAnswer` gets the result unless it found no place. */
  runLink: (link: CanonicalQuery, onAnswer: (result: ConversionResult) => void) => void
  /** Answers for a place that is already known, from here and now. */
  runPlace: (place: LocationRef) => void
  /** Shows an answer made from the last one, without reading a query. */
  showResult: (result: ConversionResult) => void
  clear: () => void
}

function getLocalTimezone(): LocationRef {
  // Check if user has a home city preference
  const { homeCity } = getSnapshot()
  if (homeCity) {
    const place = resolvePlaceId(homeCity.id)
    if (place) return place
    // Its piece may not have loaded, but a link needs only the number.
    return { placeId: homeCity.id || undefined, iana: homeCity.iana, displayName: homeCity.city, kind: 'city', country: homeCity.country, resolveMethod: 'alias' }
  }

  return placeOfZone(Intl.DateTimeFormat().resolvedOptions().timeZone)
}

const NOT_FOUND_HINT = 'Try a city name, state, or timezone abbreviation'

/** Offers a correction only when it can be written into the query. */
function notFound(query: string, side: 'source' | 'target', name: string): ConversionError {
  const place = suggestPlace(name)
  const corrected = place && replacePlace(query, side, [name], place.name)
  return {
    type: `resolve-${side}`,
    message: `Couldn't find "${name}"`,
    ...(corrected
      ? { suggestion: { label: place.label, query: corrected } }
      : { hint: NOT_FOUND_HINT }),
  }
}

export function useConversion(): UseConversionReturn {
  const [answered, setAnswered] = useState<ConversionResult | null>(null)
  // The page may stay open for hours, so what is shown follows the clock.
  const minute = useMinuteTick()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const result = useMemo(() => answered && refreshResult(answered), [answered, minute])
  const [error, setError] = useState<ConversionError | null>(null)
  const [isImplicitLocal, setIsImplicitLocal] = useState(false)
  const [matchType, setMatchType] = useState<MatchType>('none')

  const [isLoading, setIsLoading] = useState(false)
  // Whatever is asked next makes a fetch still under way irrelevant.
  const latestRun = useRef(0)
  const startRun = useCallback(() => {
    setIsLoading(false)
    return ++latestRun.current
  }, [])

  const showResult = useCallback((next: ConversionResult) => {
    startRun()
    setAnswered(next)
  }, [startRun])

  const clear = useCallback(() => {
    startRun()
    setAnswered(null)
    setError(null)
    setIsImplicitLocal(false)
    setMatchType('none')
  }, [startRun])

  const answer = useCallback((query: string) => {
    setError(null)
    setAnswered(null)
    setIsImplicitLocal(false)
    setMatchType('none')

    // Parse
    const { parsed, matchType: mt, problem } = readQuery(query)
    setMatchType(mt)
    if (!parsed) {
      setError(problem
        ? { type: 'parse', message: problem }
        : {
            type: 'parse',
            message: "I didn't understand that query.",
            hint: 'Try something like "3pm London to Tokyo"',
          })
      return
    }

    // A place nobody named is where the visitor is.
    const places = { source: parsed.sourceLocation, target: parsed.targetLocation }
    const resolved = { source: getLocalTimezone(), target: getLocalTimezone() }
    for (const side of ['source', 'target'] as const) {
      const name = places[side]
      if (name === null) continue
      const found = resolveLocation(name)
      if (!found) {
        setError(notFound(query, side, name))
        return
      }
      resolved[side] = { ...found.primary, input: name }
    }

    const conversionResult = convert({ ...resolved, time: parsed.time, dateModifier: parsed.dateModifier })
    const mismatch = dayMismatch(conversionResult, parsed.weekday)
    if (mismatch) {
      setError({ type: 'parse', message: mismatch })
      return
    }
    setAnswered(conversionResult)
    setIsImplicitLocal(places.source === null || places.target === null)
  }, [])

  /** Answers now, or once the places it needs have arrived. */
  const whenLoaded = useCallback((pending: Promise<void> | null, retry: string, respond: () => void) => {
    const run = startRun()
    if (!pending) return respond()

    setIsLoading(true)
    pending.then(
      () => {
        if (run !== latestRun.current) return
        setIsLoading(false)
        respond()
      },
      () => {
        if (run !== latestRun.current) return
        clear()
        // No guess at a similar big city: the place may well exist.
        setError({
          type: 'load',
          message: "Couldn't look that place up.",
          hint: `Check your connection, then ${retry} to try again.`,
        })
      },
    )
  }, [clear, startRun])

  const runConversion = useCallback((query: string) => {
    whenLoaded(loadPlacesFor(query), 'press Enter', () => answer(query))
  }, [answer, whenLoaded])

  const runLink = useCallback(({ from, to, hour, minute, dateModifier }: CanonicalQuery, onAnswer: (result: ConversionResult) => void) => {
    whenLoaded(loadLinkParts([from, to]), 'reload the page', () => {
      const source = resolveLinkPart(from)
      const target = resolveLinkPart(to)
      setAnswered(null)
      setIsImplicitLocal(false)
      setMatchType('exact')
      if (!source || !target) {
        const [type, part] = source ? (['resolve-target', to] as const) : (['resolve-source', from] as const)
        setError({ type, message: `Couldn't find "${part}"`, hint: NOT_FOUND_HINT })
        return
      }
      const linked = convert({
        source,
        target,
        time: hour !== null && minute !== null ? { type: 'absolute', hour, minute } : { type: 'now' },
        dateModifier,
      })
      const mismatch = dayMismatch(linked)
      setError(mismatch ? { type: 'parse', message: mismatch } : null)
      if (mismatch) return
      setAnswered(linked)
      onAnswer(linked)
    })
  }, [whenLoaded])

  const runPlace = useCallback((place: LocationRef) => {
    clear()
    setIsImplicitLocal(true)
    setMatchType('exact')
    setAnswered(convert({ source: getLocalTimezone(), target: place, time: { type: 'now' }, dateModifier: null }))
  }, [clear])

  return {
    result,
    error,
    isUsingCurrentTime: result?.intent.time.type === 'now',
    isImplicitLocal,
    matchType,
    isLoading,
    runConversion,
    runLink,
    runPlace,
    showResult,
    clear,
  }
}
