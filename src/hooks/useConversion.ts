import { useState, useCallback, useRef } from 'react'
import { loadPlacesFor, readQuery } from '@/engine/read-query'
import type { MatchType } from '@/engine/confidence'
import { resolveExactly, resolveLocation } from '@/engine/resolver'
import { convert, swapResult } from '@/engine/converter'
import { suggestPlace } from '@/engine/place-choices'
import { replacePlace } from '@/lib/replacePlace'
import { getSnapshot } from '@/lib/preferences'
import type { ConversionResult, ConversionError, LocationRef, ConversionIntent, DateModifier } from '@/engine/types'

interface UseConversionReturn {
  result: ConversionResult | null
  error: ConversionError | null
  isUsingCurrentTime: boolean
  isImplicitLocal: boolean
  matchType: MatchType
  /** A place the query names is still being fetched. */
  isLoading: boolean
  runConversion: (query: string) => void
  runCanonicalConversion: (fromIana: string, toIana: string, hour: number | null, minute: number | null, dateModifier: DateModifier) => boolean
  swapConversion: () => void
  clear: () => void
}

function getLocalTimezone(): LocationRef {
  // Check if user has a home city preference
  const { homeCity } = getSnapshot()
  if (homeCity) {
    const resolved = resolveExactly(homeCity.city)
    if (resolved && resolved.primary.iana === homeCity.iana) {
      return resolved.primary
    }
    return { iana: homeCity.iana, displayName: homeCity.city, kind: 'city', country: homeCity.country, resolveMethod: 'alias' }
  }

  const iana = Intl.DateTimeFormat().resolvedOptions().timeZone
  // Extract city name from IANA string: "America/New_York" → "New York"
  const parts = iana.split('/')
  const city = (parts[parts.length - 1] ?? iana).replace(/_/g, ' ')

  // Try to resolve via city database for country info
  const resolved = resolveExactly(city)
  if (resolved && resolved.primary.iana === iana) {
    return resolved.primary
  }

  return { iana, displayName: city, kind: 'city', resolveMethod: 'alias' }
}

function resolveLocationFromIana(iana: string): LocationRef {
  const parts = iana.split('/')
  const city = (parts[parts.length - 1] ?? iana).replace(/_/g, ' ')
  const resolved = resolveExactly(city)
  if (resolved && resolved.primary.iana === iana) {
    return resolved.primary
  }
  return { iana, displayName: city, kind: 'city', resolveMethod: 'alias' }
}

/** Offers a correction only when it can be written into the query. */
function notFound(query: string, side: 'source' | 'target', name: string): ConversionError {
  const place = suggestPlace(name)
  const corrected = place && replacePlace(query, side, [name], place.name)
  return {
    type: `resolve-${side}`,
    message: `Couldn't find "${name}"`,
    ...(corrected
      ? { suggestion: { label: place.label, query: corrected } }
      : { hint: 'Try a city name, state, or timezone abbreviation' }),
  }
}

export function useConversion(): UseConversionReturn {
  const [result, setResult] = useState<ConversionResult | null>(null)
  const [error, setError] = useState<ConversionError | null>(null)
  const [isUsingCurrentTime, setIsUsingCurrentTime] = useState(false)
  const [isImplicitLocal, setIsImplicitLocal] = useState(false)
  const [matchType, setMatchType] = useState<MatchType>('none')

  const [isLoading, setIsLoading] = useState(false)
  // Whatever is asked next makes a fetch still under way irrelevant.
  const latestRun = useRef(0)
  const startRun = useCallback(() => {
    setIsLoading(false)
    return ++latestRun.current
  }, [])

  const swapConversion = useCallback(() => {
    if (!result) return
    startRun()
    const swapped = swapResult(result)
    setResult(swapped)
    setIsUsingCurrentTime(false)
  }, [result, startRun])

  const clear = useCallback(() => {
    startRun()
    setResult(null)
    setError(null)
    setIsUsingCurrentTime(false)
    setIsImplicitLocal(false)
    setMatchType('none')
  }, [startRun])

  const answer = useCallback((query: string) => {
    setError(null)
    setResult(null)
    setIsUsingCurrentTime(false)
    setIsImplicitLocal(false)
    setMatchType('none')

    // Parse
    const { parsed, matchType: mt } = readQuery(query)
    setMatchType(mt)
    if (!parsed) {
      setError({
        type: 'parse',
        message: "I didn't understand that query.",
        hint: 'Try something like "3pm London to Tokyo"',
      })
      return
    }

    // Resolve source
    let source: LocationRef
    const implicitLocal = parsed.sourceLocation === null

    if (parsed.sourceLocation === null) {
      // Use browser's local timezone
      source = getLocalTimezone()
    } else {
      const sourceResult = resolveLocation(parsed.sourceLocation)
      if (!sourceResult) {
        setError(notFound(query, 'source', parsed.sourceLocation))
        return
      }
      source = sourceResult.primary
    }

    // Resolve target
    const targetResult = resolveLocation(parsed.targetLocation)
    if (!targetResult) {
      setError(notFound(query, 'target', parsed.targetLocation))
      return
    }
    const target = targetResult.primary

    // Build intent and convert
    const intent: ConversionIntent = {
      source: { ...source, input: parsed.sourceLocation ?? undefined },
      target: { ...target, input: parsed.targetLocation },
      time: parsed.time,
      dateModifier: parsed.dateModifier,
    }
    const conversionResult = convert(intent)
    setResult(conversionResult)
    setIsUsingCurrentTime(parsed.time.type === 'now')
    setIsImplicitLocal(implicitLocal)
  }, [])

  const runConversion = useCallback((query: string) => {
    const run = startRun()
    const pending = loadPlacesFor(query)
    if (!pending) return answer(query)

    setIsLoading(true)
    pending.then(
      () => {
        if (run !== latestRun.current) return
        setIsLoading(false)
        answer(query)
      },
      () => {
        if (run !== latestRun.current) return
        clear()
        // No guess at a similar big city: the place may well exist.
        setError({
          type: 'load',
          message: "Couldn't look that place up.",
          hint: 'Check your connection, then press Enter to try again.',
        })
      },
    )
  }, [answer, clear, startRun])

  const runCanonicalConversion = useCallback((fromIana: string, toIana: string, hour: number | null, minute: number | null, dateModifier: DateModifier): boolean => {
    startRun()
    setError(null)
    setResult(null)
    setIsUsingCurrentTime(hour === null)
    setIsImplicitLocal(false)
    setMatchType('exact')

    const source = resolveLocationFromIana(fromIana)
    const target = resolveLocationFromIana(toIana)

    const intent: ConversionIntent = {
      source,
      target,
      time: hour !== null && minute !== null
        ? { type: 'absolute', hour, minute }
        : { type: 'now' },
      dateModifier,
    }

    try {
      const conversionResult = convert(intent)
      setResult(conversionResult)
      return true
    } catch {
      setError({ type: 'conversion', message: 'Failed to convert between these timezones.' })
      return false
    }
  }, [startRun])

  return {
    result,
    error,
    isUsingCurrentTime,
    isImplicitLocal,
    matchType,
    isLoading,
    runConversion,
    runCanonicalConversion,
    swapConversion,
    clear,
  }
}
