import { Button } from '@/components/ui/Button'
import { useState, useCallback, useEffect, useRef, lazy, Suspense } from 'react'
import { DateTime } from 'luxon'
import { LazyMotion, m, useReducedMotion } from 'motion/react'
import { QueryInput } from '@/components/QueryInput'
import { ResultCard } from '@/components/ResultCard'
import { ShareMenu } from '@/components/ShareMenu'
import { ErrorDisplay } from '@/components/ErrorDisplay'
import { CityVibe } from '@/components/CityVibe'
import { SettingsMenu } from '@/components/SettingsMenu'
import { AboutPage } from '@/components/AboutPage'
import { SunDialLogo } from '@/components/SunDialLogo'
import { ViewToggle } from '@/components/ViewToggle'
import { TimeControl } from '@/components/TimeControl'
import { moveResult, refreshResult, replaceInResult, swapResult } from '@/engine/converter'
import type { Entity } from '@/engine/entities'
import { placeOfDot } from '@/engine/place-link'
import { resolveExactly } from '@/engine/resolver'
import { useConversion } from '@/hooks/useConversion'
import { useRecentQueries } from '@/hooks/useRecentQueries'
import { useUrlState } from '@/hooks/useUrlState'
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts'
import { useRotatingPlaceholder } from '@/hooks/useRotatingPlaceholder'
import { usePreferences } from '@/hooks/usePreferences'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { createDebouncedCallback } from '@/lib/debounce'
import type { ConversionResult, LocationRef } from '@/engine/types'
import { buildCanonicalParams } from '@/lib/canonicalUrl'
import { replacePlace } from '@/lib/replacePlace'
import { verifiedWhenPhrase } from '@/lib/whenPhrase'

const MapView = lazy(() => import('@/components/MapView'))

function usePath() {
  const [path, setPath] = useState(window.location.pathname)
  useEffect(() => {
    const onPop = () => setPath(window.location.pathname)
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  return path
}

const loadMotionFeatures = () => import('@/lib/motionFeatures').then(mod => mod.default)

/** The words the user typed, so a swap or another time doesn't rewrite "nyc" as "New York". */
function queryWords(result: ConversionResult) {
  return {
    from: result.intent.source.input ?? result.source.city,
    to: result.intent.target.input ?? result.target.city,
  }
}

/** An answer as a search that leads back to it. */
function writeQuery(result: ConversionResult, use24h: boolean) {
  const { from, to } = queryWords(result)
  if (result.intent.time.type === 'now') return `${from} to ${to}`
  const zone = result.source.iana
  const at = DateTime.fromISO(result.sourceDateTime, { zone })
  return `${verifiedWhenPhrase(at, DateTime.now().setZone(zone), use24h, from, to, zone)} ${from} to ${to}`
}

const layerVisible = { opacity: 1, scale: 1, visibility: 'visible' } as const
const layerHidden = { opacity: 0, scale: 0.98, transitionEnd: { visibility: 'hidden' } } as const

function App() {
  const path = usePath()
  const { result, error, isUsingCurrentTime, matchType, isLoading, runConversion, runLink, runPlace, showResult, clear } = useConversion()
  const { queries: recentQueries, addQuery, removeQuery } = useRecentQueries()
  const { query: urlQuery, canonicalQuery, setQuery: setUrlQuery, replaceQuery: replaceUrlQuery, replaceWithCanonical, view, setView } = useUrlState()
  const { use24h, homeCity } = usePreferences()
  const [inputValue, setInputValue] = useState<string | undefined>(undefined)
  const [currentInputValue, setCurrentInputValue] = useState('')
  const [isDebouncing, setIsDebouncing] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const liveQueryRef = useRef('')
  const shouldCanonicalizeRef = useRef(false)
  // A query put in the URL whose answer is already on the card.
  const answeredQueryRef = useRef<string | null>(null)
  const isMobile = useMediaQuery('(max-width: 767px)')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [inputFocused, setInputFocused] = useState(false)
  const [vibeHovered, setVibeHovered] = useState(false)
  const reduceMotion = useReducedMotion()
  // The map chunk is lazy; once it has been shown we keep it mounted so pan/zoom,
  // layer toggles and the time nudge survive a trip through the card view.
  const [mapMounted, setMapMounted] = useState(view === 'map')
  useEffect(() => { if (view === 'map') setMapMounted(true) }, [view])
  useDocumentTitle(result, currentInputValue)

  const debouncedRef = useRef(createDebouncedCallback(() => {
    const q = liveQueryRef.current
    if (q.length >= 2) runConversion(q)
    setIsDebouncing(false)
  }, 350))
  useEffect(() => () => debouncedRef.current.cancel(), [])

  const handleClear = useCallback(() => {
    debouncedRef.current.cancel()
    setIsDebouncing(false)
    clear()
    setInputValue('')
    setCurrentInputValue('')
    replaceUrlQuery('')
  }, [clear, replaceUrlQuery])

  const showExamples = useCallback(() => {
    setSettingsOpen(false)
    handleClear()
    inputRef.current?.focus()
  }, [handleClear])

  const toggleView = useCallback(() => {
    setView(view === 'card' ? 'map' : 'card')
  }, [view, setView])

  useKeyboardShortcuts(inputRef, setSettingsOpen, showExamples, handleClear, toggleView)

  const hasResult = Boolean(result)
  // Landing is a screen in its own right, not the card view rendered empty. It
  // holds while there is nothing to show and the map has not been opened.
  const isLandingScreen = !result && !error && view !== 'map'
  // Examples cycle only while the landing screen is idle — not once you are
  // typing, and never in a view where a suggestion would be noise.
  const { placeholder, feelingWord, getCurrentExample, advance: advanceExample } =
    useRotatingPlaceholder(isLandingScreen && !inputFocused && !currentInputValue)
  // The header lifts once there is something to show — never merely because you
  // typed. Map counts as content in its own right: WorldMap uses
  // preserveAspectRatio="slice", so a short container crops the world rather than
  // shrinking it. Whenever a result exists both views are active, so toggling
  // never moves the input.
  const isActive = Boolean(result || error || view === 'map')

  useEffect(() => {
    const answered = answeredQueryRef.current
    answeredQueryRef.current = null
    if (urlQuery && urlQuery !== answered) {
      setInputValue(urlQuery)
      setCurrentInputValue(urlQuery)
      liveQueryRef.current = urlQuery
      shouldCanonicalizeRef.current = true
      runConversion(urlQuery)
      addQuery(urlQuery)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlQuery])

  // Load from canonical URL params (?from=&to=&t=)
  useEffect(() => {
    if (!canonicalQuery) return
    runLink(canonicalQuery, (linked) => {
      const display = writeQuery(linked, use24h)
      setInputValue(display)
      setCurrentInputValue(display)
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canonicalQuery])

  // After a submitted, swapped or moved conversion, replace URL with canonical form if possible
  useEffect(() => {
    if (!result || !shouldCanonicalizeRef.current) return
    shouldCanonicalizeRef.current = false
    const canonical = buildCanonicalParams(result)
    if (canonical) {
      replaceWithCanonical(canonical)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result])

  // Logo returns to a clean landing state, not merely a cleared query.
  const handleGoHome = useCallback(() => {
    handleClear()
    setView('card')
    if (window.location.pathname !== '/') {
      history.pushState(null, '', '/')
      window.dispatchEvent(new PopStateEvent('popstate'))
    }
  }, [handleClear, setView])

  /** Puts a query in the search bar, the URL and the recent searches. */
  const showQuery = useCallback((query: string) => {
    debouncedRef.current.cancel()
    setIsDebouncing(false)
    setUrlQuery(query)
    setInputValue(query)
    setCurrentInputValue(query)
    shouldCanonicalizeRef.current = true
    addQuery(query)
  }, [setUrlQuery, addQuery])

  const handleSubmit = useCallback((query: string) => {
    showQuery(query)
    runConversion(query)
  }, [showQuery, runConversion])

  /** Shows an answer made from the last one, and writes the search bar to match. */
  const showRewritten = useCallback((next: ConversionResult) => {
    const display = writeQuery(next, use24h)
    setInputValue(display)
    setCurrentInputValue(display)
    shouldCanonicalizeRef.current = true
    showResult(next)
    // URL update is handled by the result effect above, without a history entry.
  }, [use24h, showResult])

  const handleSwap = useCallback(() => {
    if (result) showRewritten(swapResult(refreshResult(result)))
  }, [result, showRewritten])

  /** Changes one place. The other is kept, not read back from the search bar. */
  const changePlace = useCallback((side: 'source' | 'target', place: LocationRef, name: string) => {
    if (!result) return
    const { source, target } = result.intent
    const next = replaceInResult(refreshResult(result), side, { ...place, input: name })
    const written = ({ input, displayName }: LocationRef) => [input ?? '', displayName]
    const query = replacePlace(currentInputValue, side, written(result.intent[side]), name)
      // Nobody typed the home city, so a place instead of it goes beside the other one.
      ?? (side === 'source' && !source.input
        ? replacePlace(currentInputValue, 'target', written(target), `${name} to ${queryWords(result).to}`)
        : null)
      ?? (side === 'target' && !target.input
        ? replacePlace(currentInputValue, 'source', written(source), `${queryWords(result).from} to ${name}`)
        : null)
      // Not there while the search bar is being edited.
      ?? writeQuery(next, use24h)
    answeredQueryRef.current = query
    showQuery(query)
    showResult(next)
  }, [result, currentInputValue, use24h, showQuery, showResult])

  const handleChoosePlace = useCallback((side: 'source' | 'target', name: string) => {
    const place = resolveExactly(name)?.primary
    if (place) changePlace(side, place, name)
  }, [changePlace])

  /**
   * Shows another moment, or now. The search bar is rewritten to match, but the
   * places are kept rather than read back from it: not every name survives that.
   */
  const moveTo = useCallback((to: DateTime | null) => {
    if (result) showRewritten(moveResult(result, to))
  }, [result, showRewritten])

  const nudgeTime = useCallback((deltaMinutes: number) => {
    if (!result) return
    const shown = DateTime.fromISO(refreshResult(result).sourceDateTime, { zone: result.source.iana })
    const next = shown.plus({ minutes: deltaMinutes })
    if (next.isValid) moveTo(next)
  }, [result, moveTo])

  const handleValueChange = useCallback((value: string) => {
    setCurrentInputValue(value)
    liveQueryRef.current = value
    if (!value.trim()) {
      debouncedRef.current.cancel()
      setIsDebouncing(false)
      clear()
    } else if (value.trim().length >= 2) {
      setIsDebouncing(true)
      debouncedRef.current.call()
    } else {
      debouncedRef.current.cancel()
      setIsDebouncing(false)
    }
  }, [clear])

  const handleFeelingClick = useCallback(() => {
    const example = getCurrentExample()
    setInputValue(example)
    setCurrentInputValue(example)
    handleSubmit(example)
    advanceExample()
  }, [getCurrentExample, handleSubmit, advanceExample])

  /**
   * Answers for the dot itself: as the second place of the search, or from here
   * when there is none. Its name is only shown, since it can mean another place.
   */
  const handlePlaceClick = useCallback((entity: Entity) => {
    const place = placeOfDot(entity)
    const name = place.input ?? place.displayName
    if (result) return changePlace('target', place, name)
    answeredQueryRef.current = name
    showQuery(name)
    runPlace({ ...place, input: name })
  }, [result, changePlace, showQuery, runPlace])


  const layerTransition = reduceMotion
    ? { duration: 0 }
    : { duration: 0.25, ease: [0.22, 1, 0.36, 1] as const }

  const anchorDateTime = result && DateTime.fromISO(result.sourceDateTime, { zone: result.source.iana })


  // Landing sits a little above center. A phone is tall and narrow, so the same
  // fraction that centers the stack on a desktop leaves it near the top here.
  const chromePadTop = isActive
    ? (isMobile ? '0.75rem' : '1.25rem')
    : (isMobile ? '28vh' : '22vh')

  // Card content starts below the chrome. Compact chrome is a single row; the
  // landing stack only ever coexists with an empty card layer, so one value does.
  const chromeHeight = isMobile ? '5.5rem' : '6rem'

  return (
    <LazyMotion features={loadMotionFeatures} strict>
    <div className="h-dvh flex flex-col overflow-hidden">
      {/* Main content */}
      <div className="flex-1 min-h-0">
        {path === '/about' ? (
          <div className="h-full overflow-y-auto bg-background">
            <AboutPage onRunQuery={handleSubmit} />
          </div>
        ) : (
          <div className="page-glow relative h-full w-full overflow-hidden bg-background">
            {/* Top right — where you are and what time it is there. Pinned to the
                corner rather than the search row, so it holds still between landing
                and active. */}
            {!isMobile && (
              <div className="absolute top-4 right-4 z-50">
                <SettingsMenu open={settingsOpen} onOpenChange={setSettingsOpen} />
              </div>
            )}

            {/* z-0 — map runs full bleed, continuing underneath the chrome */}
            {mapMounted && (
              <m.div
                className="absolute inset-0 z-0"
                initial={false}
                animate={view === 'map' ? layerVisible : layerHidden}
                transition={layerTransition}
                style={{ pointerEvents: view === 'map' ? 'auto' : 'none' }}
                inert={view !== 'map'}
              >
                <Suspense fallback={<div className="h-full w-full" />}>
                  <MapView
                    result={result}
                    homeCity={homeCity}
                    use24h={use24h}
                    isLive={isUsingCurrentTime}
                    onPlaceClick={handlePlaceClick}
                    isMobile={isMobile}
                  />
                </Suspense>
              </m.div>
            )}

            {/* z-10 — card, cleared of the chrome by a matching top pad */}
            <m.div
              className="absolute inset-0 z-10 overflow-y-auto px-4 pb-24 md:px-[2rem]"
              initial={false}
              animate={view === 'card' ? layerVisible : layerHidden}
              transition={layerTransition}
              style={{ pointerEvents: view === 'card' ? 'auto' : 'none', paddingTop: chromeHeight }}
              inert={view !== 'card'}
            >
              {result && (
                <div className="mx-auto w-full max-w-[520px]">
                  <ResultCard
                    result={result}
                    matchType={matchType}
                    onSwap={handleSwap}
                    onChoosePlace={handleChoosePlace}
                  />
                </div>
              )}
            </m.div>

            {/* Mobile settings — beside the switcher, not a segment in it:
                Card/Map latch when pressed, this opens a panel. */}
            {isMobile && (
              <div
                className="absolute right-4 z-50"
                style={{ bottom: 'calc(env(safe-area-inset-bottom) + 0.75rem)' }}
              >
                <SettingsMenu open={settingsOpen} onOpenChange={setSettingsOpen} asButton />
              </div>
            )}

            {/* The switcher belongs to the result, not the question, so it sits with
                the other result-level tools along the bottom edge. Above the time
                control: z-40 there caps the share popover, which opens over it. */}
            {hasResult && (
              <div
                className="pointer-events-none absolute inset-x-0 z-50 flex justify-center max-[360px]:pr-2"
                style={{ bottom: isMobile ? 'calc(env(safe-area-inset-bottom) + 0.75rem)' : '1rem' }}
              >
                {/* A peer of the switcher, not a segment in it: the two views are
                    readings of the conversion, sharing is done to it. */}
                <div className="pointer-events-auto flex items-center gap-2">
                  <ViewToggle view={view} onChange={setView} />
                  {result && (
                    <ShareMenu result={result} query={currentInputValue} use24h={use24h} />
                  )}
                </div>
              </div>
            )}

            {/* Time control — outside the fading layers, so it holds still when
                you switch views, and has room here for more than a stepper. */}
            {hasResult && (
              <div
                className="absolute right-4 z-40"
                style={{ bottom: isMobile ? 'calc(env(safe-area-inset-bottom) + 4rem)' : '1rem' }}
              >
                <TimeControl
                  isLive={isUsingCurrentTime}
                  onNudge={nudgeTime}
                  onSet={moveTo}
                  onReset={() => moveTo(null)}
                  anchor={anchorDateTime}
                  use24h={use24h}
                />
              </div>
            )}

            {/* z-20 — chrome. One grid in both states, so the center column that
                holds the input is the same 520px column the card sits in — that is
                what keeps the search bar and the result optically aligned. */}
            <div
              className={`pointer-events-none absolute inset-x-0 top-0 z-20 transition-[padding-top] duration-[350ms] ease-out motion-reduce:transition-none ${
                view === 'map' ? 'bg-gradient-to-b from-background via-background/85 to-transparent pb-10' : ''
              }`}
              style={{ paddingTop: chromePadTop }}
            >
              <div className="pointer-events-auto mx-auto grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 px-4 md:grid-cols-[minmax(2.75rem,1fr)_minmax(0,520px)_minmax(2.75rem,1fr)] md:gap-x-4 md:px-[2rem]">
                {/* Logo: beside the input once active, above it on landing */}
                <m.div
                  layout="position"
                  transition={layerTransition}
                  className={isActive ? 'col-start-1 row-start-1 justify-self-end' : 'col-start-2 row-start-1 justify-self-center'}
                >
                  <SunDialLogo onClick={handleGoHome} compact={isActive} />
                </m.div>

                {/* Always the center column, always 520px — never resized, so
                    nothing inside it is ever scaled during the morph. */}
                <div className={`col-start-2 ${isActive ? 'row-start-1' : 'row-start-2'}`}>
                  <QueryInput
                    ref={inputRef}
                    onSubmit={handleSubmit}
                    onClear={handleClear}
                    onValueChange={handleValueChange}
                    onRemoveQuery={removeQuery}
                    initialValue={inputValue}
                    placeholder={isLandingScreen ? placeholder : undefined}
                    recentQueries={recentQueries}
                    isProcessing={isDebouncing || isLoading}
                    onFocusChange={setInputFocused}
                    placeholderActive={vibeHovered}
                  />
                </div>

                {error && (
                  <div className="col-start-2 row-start-2 mt-3 max-md:col-span-full">
                    <ErrorDisplay error={error} onRunQuery={handleSubmit} />
                  </div>
                )}

                {/* Landing extras — this screen is not the card view with nothing in
                    it. Focusing the input fades these rather than unmounting them, so
                    the layout never jumps while you are typing. */}
                {isLandingScreen && (
                  <div
                    className={`col-start-2 row-start-3 mt-3 grid grid-cols-[1fr_auto_1fr] items-baseline gap-x-5 transition-opacity duration-200 ${
                      inputFocused ? 'pointer-events-none opacity-0' : 'opacity-100'
                    }`}
                  >
                    {/* "or" is pinned to the center column, so the map link holds
                        still as the adjective changes length. */}
                    <div className="justify-self-end">
                      <CityVibe
                        fallbackFeelingWord={feelingWord}
                        onClick={handleFeelingClick}
                        onHoverChange={setVibeHovered}
                      />
                    </div>
                    {/* One voice — the card's serif italic — so these read as two
                        halves of a sentence, broken by the "or" and the space. */}
                    <span className="font-serif text-[0.95rem] italic text-muted-foreground/40" aria-hidden="true">or</span>
                    <Button
                      onClick={() => setView('map')}
                      className="justify-self-start font-serif text-[0.95rem] italic text-muted-foreground transition-colors hover:text-accent"
                    >
                      explore the map
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

    </div>
    </LazyMotion>
  )
}

export default App
