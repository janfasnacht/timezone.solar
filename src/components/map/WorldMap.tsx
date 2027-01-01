import { useMemo, useState, useRef, useCallback, useEffect, useLayoutEffect } from 'react'
import { AnimatePresence } from 'motion/react'
import { geoNaturalEarth1, geoPath, geoDistance, geoGraticule10, geoInterpolate } from 'd3-geo'
import { feature } from 'topojson-client'
import type { Topology, GeometryCollection } from 'topojson-specification'
import type { Feature, LineString } from 'geojson'
import land110m from 'world-atlas/land-110m.json'
import countries110m from 'world-atlas/countries-110m.json'
import { getSolarTerminator } from '@/engine/solar'
import { findEntityForMap } from '@/engine/map-entities'
import {
  getRankedMapEntities,
  selectSpaced,
  rankFloor,
  indexDots,
  intersects,
  MINOR_RANK,
  type Box,
} from '@/engine/map-density'
import type { Entity } from '@/engine/entities'
import type { LocationRef } from '@/engine/types'
import type { HomeCity } from '@/lib/preferences'
import { type EntityRole } from './EntityDot'
import { EntityLayer, LabelLayer, type PlacedLabel, type ProjectedEntity } from './EntityLayer'
import { BaseLayers, TerminatorLayer } from './BaseLayers'
import { EntityCard } from './EntityCard'
import { EdgeMarker } from './EdgeMarker'
import { arcPieces, drawMs, LANDED } from './arcMotion'
import { panToCenter, panToShow, placeOpen, placePins, TOP_SAFE_PX, type Area, type Point } from './cardPlacement'
import { airportMarkSize, ARC_PX, cityDotRadius, NAME_GAP_PX, NAME_PX, OFFSET_PX, sizeStep } from './markStyle'
import { dotCounter, placeName, type PlacedName } from './namePlacement'
import { TimezoneOverlay, type HighlightedZone } from './TimezoneOverlay'
import { MapZoomControl } from './MapZoomControl'
import { useTimezoneData } from '@/hooks/useTimezoneData'
import { useDetailedGeography } from '@/hooks/useDetailedGeography'

const WIDTH = 960
const HEIGHT = 500

/** Space kept above the map so northern land clears the search bar, in px. */
const NORTH_HEADROOM_PX = 88

export const MIN_ZOOM = 1
export const MAX_ZOOM = 8

/**
 * Per-layer budgets, interpolated across the zoom range. Each pair is
 * [resting view, full zoom].
 *
 * Spacing runs to zero and the cap runs high, so at full zoom a layer stops
 * thinning altogether and simply draws everything in view. Labels do not
 * interpolate — twenty names is the most that stays readable at any zoom, so
 * coming in swaps which twenty rather than adding more.
 */
const BUDGET = {
  city: {
    few: { spacingPx: [46, 14], limit: [38, 500] },
    auto: { spacingPx: [24, 0], limit: [130, 2500] },
  },
  airport: {
    few: { spacingPx: [46, 14], limit: [16, 250] },
    auto: { spacingPx: [24, 0], limit: [60, 1200] },
  },
  label: {
    few: { padPx: 96, limit: 10 },
    auto: { padPx: 64, limit: 20 },
    all: { padPx: 6, limit: Infinity },
  },
} as const

const lerp = (range: readonly [number, number], t: number) => range[0] + (range[1] - range[0]) * t

/**
 * Pan and zoom run at two speeds: the transform follows the gesture frame by
 * frame, the density pass waits for the map to hold still. Its picks are
 * briefly stale, so they reach past the viewport edge and a gesture that
 * travels further than the overscan pays for a re-layout mid-flight.
 */
const COMMIT_IDLE_MS = 110
/** Longest a continuous gesture may run on stale picks. */
const COMMIT_MAX_STALE_MS = 200
/** Fraction of the viewport a gesture may travel before forcing the pass. */
const COMMIT_DRIFT = 0.12
/** How far past the viewport edge the picks reach, as a fraction of the view. */
const OVERSCAN = 0.15

/** How long the map takes to bring a place into view. */
const GLIDE_MS = 400

/** The most marks the 'all' scale will draw at once, whatever the pool holds. */
const ALL_CEILING = 20000

const IDENTITY = { x: 0, y: 0, scale: 1 }
type Transform = typeof IDENTITY

/**
 * Where 110m stops being good enough. Below this the coarse coastline is
 * indistinguishable from the fine one; above it the steps along a shoreline
 * start to read, so that is when the finer copy is worth fetching.
 */
const DETAIL_ZOOM = 1.25

export interface MapConversion {
  sourceCity: string
  targetCity: string
  source: LocationRef
  target: LocationRef
  sourceIana: string
  targetIana: string
  sourceTime: string
  targetTime: string
  offsetDifference: string
  isPreview?: boolean
}

/**
 * One scale for every place layer. `auto` is the zoom-driven default; `few` and
 * `all` are the same machinery with a different budget, not a different mode.
 */
export type Density = 'none' | 'few' | 'auto' | 'all'

interface WorldMapProps {
  now: Date
  use24h: boolean
  homeCity: HomeCity | null
  conversion?: MapConversion | null
  onPlaceClick: (entity: Entity) => void
  showTimezones?: boolean
  showBorders?: boolean
  showGrid?: boolean
  cityDensity?: Density
  airportDensity?: Density
  labelDensity?: Density
  /** Zones the query named outright rather than by place, lit on the map. */
  highlightZones?: readonly HighlightedZone[]
  /** Touch already has pinch and pan; the zoom buttons are for the desktop. */
  isMobile?: boolean
}

const NO_HIGHLIGHT: readonly HighlightedZone[] = []

/**
 * Matches preserveAspectRatio="slice": the map fills the container and is
 * cropped, so a portrait screen has most of the world off to either side.
 */
function coverOf(vpW: number, vpH: number, f: { w: number; h: number }) {
  return Math.max(vpW / f.w, vpH / f.h)
}

export function WorldMap({
  now,
  use24h,
  homeCity,
  conversion,
  onPlaceClick,
  showTimezones = false,
  showBorders = false,
  showGrid = true,
  cityDensity = 'auto',
  airportDensity = 'none',
  labelDensity = 'auto',
  highlightZones = NO_HIGHLIGHT,
  isMobile = false,
}: WorldMapProps) {
  // Only the gesture handlers read the frame outside render, so only they need
  // the ref; everything during render uses `frame` itself.
  const frameRef = useRef({ w: WIDTH, h: HEIGHT })
  const containerRef = useRef<HTMLDivElement>(null)
  const [hoveredEntity, setHoveredEntity] = useState<Entity | null>(null)
  const rankedEntities = getRankedMapEntities()
  const [containerRect, setContainerRect] = useState<DOMRect | null>(null)
  const vpH = containerRect?.height ?? 0

  /**
   * Only publishes a rect that differs. `getBoundingClientRect` returns a fresh
   * object every call, and this one is upstream of the density pass.
   */
  const syncRect = useCallback(() => {
    const el = containerRef.current
    if (!el) return
    const next = el.getBoundingClientRect()
    setContainerRect((prev) =>
      prev && prev.width === next.width && prev.height === next.height &&
      prev.left === next.left && prev.top === next.top
        ? prev
        : next
    )
  }, [])

  // Pan/zoom state for touch gestures. `live` is what the map is drawn at;
  // `committed` is the last view the density pass ran for. They are equal
  // whenever the map is at rest.
  const [live, setLive] = useState<Transform>(IDENTITY)
  const [committed, setCommitted] = useState<Transform>(IDENTITY)
  const transformRef = useRef<Transform>(IDENTITY)
  const committedRef = useRef<Transform>(IDENTITY)
  const committedAtRef = useRef(0)
  const liveFrameRef = useRef(0)
  const commitTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined)
  const gestureRef = useRef<{
    type: 'none' | 'pan' | 'pinch'
    moved: boolean
    startX: number
    startY: number
    startTx: number
    startTy: number
    startDist: number
    startScale: number
  }>({ type: 'none', moved: false, startX: 0, startY: 0, startTx: 0, startTy: 0, startDist: 0, startScale: 1 })

  const projection = useMemo(
    () =>
      geoNaturalEarth1()
        .translate([WIDTH / 2, HEIGHT / 2])
        .scale(153),
    []
  )

  const pathGenerator = useMemo(() => geoPath(projection), [projection])

  const landGeoJson = useMemo(() => {
    const topo = land110m as unknown as Topology<{
      land: GeometryCollection
    }>
    return feature(topo, topo.objects.land)
  }, [])

  // Once fetched the finer geometry stays, so zooming back out doesn't undo it.
  const [wantsDetail, setWantsDetail] = useState(false)
  const detailedLand = useDetailedGeography('land', wantsDetail)
  const detailedCountries = useDetailedGeography('countries', wantsDetail && showBorders)

  const landPath = useMemo(
    () => pathGenerator(detailedLand ?? landGeoJson) || '',
    [pathGenerator, landGeoJson, detailedLand]
  )

  /**
   * The projection leaves empty margin inside the 960x500 frame, which showed as
   * background above and below the map. Framing on the land's own bounds instead
   * means the map reaches every edge of the screen.
   *
   * Except at the top, which gets a fixed strip back. The far south is empty
   * ocean, so a flush bottom edge costs nothing — but Scandinavia, Greenland and
   * Alaska sit right at the northern bound and would otherwise tuck under the
   * search bar. The frame grows upward only, so the bottom stays flush.
   *
   * Always measured on the 110m land, never on the finer copy: the two disagree
   * by a couple of units at the antimeridian, and reframing on arrival would
   * shift the whole map under whatever you were looking at.
   */
  const frame = useMemo(() => {
    const [[x0, y0], [x1, y1]] = pathGenerator.bounds(landGeoJson)
    const w = x1 - x0
    const h = y1 - y0
    // Headroom is a fixed number of screen pixels, so it clears the chrome at
    // any viewport height rather than scaling with the map.
    const pad = vpH > NORTH_HEADROOM_PX * 2 ? (h * NORTH_HEADROOM_PX) / (vpH - NORTH_HEADROOM_PX) : 0
    return { x: x0, y: y0 - pad, w, h: h + pad }
  }, [pathGenerator, landGeoJson, vpH])
  useLayoutEffect(() => {
    frameRef.current = frame
  }, [frame])

  // The SVG is sized to the covered area rather than to the container, and
  // centered with offsets. Rendering is identical at rest, but the element now
  // genuinely extends past the viewport, so panning reveals map instead of
  // sliding an already-clipped box off its own background.
  const cover = containerRect ? coverOf(containerRect.width, containerRect.height, frame) : null
  const step = sizeStep(containerRect?.width ?? 0)
  const svgBox = cover && containerRect
    ? {
        width: frame.w * cover,
        height: frame.h * cover,
        left: (containerRect.width - frame.w * cover) / 2,
        top: (containerRect.height - frame.h * cover) / 2,
      }
    : null

  const countriesGeoJson = useMemo(() => {
    const topo = countries110m as unknown as Topology<{
      countries: GeometryCollection
    }>
    return feature(topo, topo.objects.countries)
  }, [])

  const countriesPath = useMemo(
    () => pathGenerator(detailedCountries ?? countriesGeoJson) || '',
    [pathGenerator, countriesGeoJson, detailedCountries]
  )

  const graticulePath = useMemo(
    () => pathGenerator(geoGraticule10()) || '',
    [pathGenerator]
  )

  const terminatorPath = useMemo(() => {
    const terminator = getSolarTerminator(now)
    return pathGenerator(terminator) || ''
  }, [pathGenerator, now])

  const { data: tzData } = useTimezoneData(showTimezones)

  // Deliberately not keyed on the transform: pan/zoom only change which points
  // are picked, so re-projecting thousands of coordinates per wheel tick buys nothing.
  // Split by kind because each layer draws from its own budget — folded into one
  // pool the cities exhaust the cap before the walk ever reaches an airport.
  const { cityPool, airportPool } = useMemo(() => {
    const project = (r: { entity: Entity; rank: number }): ProjectedEntity | null => {
      const point = projection([r.entity.lng, r.entity.lat])
      return point ? { entity: r.entity, rank: r.rank, x: point[0], y: point[1] } : null
    }
    const isProjected = (p: ProjectedEntity | null): p is ProjectedEntity => p !== null
    return {
      cityPool: rankedEntities.filter((r) => r.entity.kind !== 'airport').map(project).filter(isProjected),
      airportPool: rankedEntities.filter((r) => r.entity.kind === 'airport').map(project).filter(isProjected),
    }
  }, [projection, rankedEntities])

  /** Visible slice in frame units, plus screen pixels per frame unit. Density and
   *  label sizes are picked in screen px and divided through `ppu`.
   *
   *  Keyed on the committed transform, not the live one: this is the input to
   *  the density pass, and that pass runs once the map has settled. */
  const view = useMemo(() => {
    if (!containerRect || !cover) return null
    const { x: tx, y: ty, scale } = committed
    const left = (containerRect.width - frame.w * cover) / 2
    const top = (containerRect.height - frame.h * cover) / 2
    const toFrameX = (px: number) => frame.x + ((px - tx) / scale - left) / cover
    const toFrameY = (py: number) => frame.y + ((py - ty) / scale - top) / cover
    const x0 = toFrameX(0)
    const x1 = toFrameX(containerRect.width)
    const y0 = toFrameY(0)
    const y1 = toFrameY(containerRect.height)
    return {
      ppu: cover * scale,
      /** 0 at the resting view, 1 at full zoom — drives every budget below. */
      t: (scale - MIN_ZOOM) / (MAX_ZOOM - MIN_ZOOM),
      x0,
      x1,
      y0,
      y1,
      /** Dots are picked past the edge so a pan has something to reveal while
       *  the next pass is still pending. Labels are not: their budget is a
       *  count, and spending it off-screen would empty the visible map. */
      cull: {
        x0: x0 - (x1 - x0) * OVERSCAN,
        x1: x1 + (x1 - x0) * OVERSCAN,
        y0: y0 - (y1 - y0) * OVERSCAN,
        y1: y1 + (y1 - y0) * OVERSCAN,
      },
    }
  }, [containerRect, cover, frame, committed])

  // Drawn whatever the density pass decides.
  const { sourceProjected, targetProjected, isSameCity, pinnedProjected } = useMemo(() => {
    const pin = (name: string, iana: string, place: LocationRef): ProjectedEntity | null => {
      const entity = findEntityForMap(name, iana, place)
      const point = entity && projection([entity.lng, entity.lat])
      return point ? { entity, rank: Infinity, x: point[0], y: point[1] } : null
    }
    const source = conversion ? pin(conversion.sourceCity, conversion.sourceIana, conversion.source) : null
    const target = conversion ? pin(conversion.targetCity, conversion.targetIana, conversion.target) : null
    // Asking about the city you are in is a valid query. Only the arc is
    // meaningless there, so the pin and label still render.
    const isSameCity = source !== null && source.entity.slug === target?.entity.slug
    const both = isSameCity ? [source] : [source, target]
    return {
      sourceProjected: source,
      targetProjected: target,
      isSameCity,
      pinnedProjected: both.filter((p): p is ProjectedEntity => p !== null),
    }
  }, [conversion, projection])

  /**
   * Frame units to container pixels, transform included — the exact inverse of
   * `view`. Every HTML overlay is positioned through this and rendered outside
   * the transformed wrapper, so its size and its gap from the dot are plain
   * screen pixels at any zoom.
   */
  const toScreenAt = useCallback(
    (p: Point, { x: tx, y: ty, scale }: Transform): Point | null => {
      if (!containerRect || !cover) return null
      const left = (containerRect.width - frame.w * cover) / 2
      const top = (containerRect.height - frame.h * cover) / 2
      return {
        x: ((p.x - frame.x) * cover + left) * scale + tx,
        y: ((p.y - frame.y) * cover + top) * scale + ty,
      }
    },
    [containerRect, cover, frame]
  )
  const toScreen = useCallback((p: Point) => toScreenAt(p, live), [toScreenAt, live])

  const area = useMemo<Area | null>(
    () =>
      containerRect && { width: containerRect.width, height: containerRect.height, bottom: isMobile ? 112 : 64, step },
    [containerRect, isMobile, step]
  )

  /** The query's places, each with a card on it or a marker toward it. */
  const placedAt = useCallback(
    (transform: Transform) => {
      if (!conversion || !area) return []
      const pins = pinnedProjected.flatMap((projected) => {
        const at = toScreenAt(projected, transform)
        const time = projected === sourceProjected ? conversion.sourceTime : conversion.targetTime
        return at ? [{ ...at, projected, name: projected.entity.displayName, time }] : []
      })
      const placements = placePins(pins, area)
      return pins.map((pin, i) => ({ ...pin, placement: placements[i] }))
    },
    [conversion, area, pinnedProjected, sourceProjected, toScreenAt]
  )
  const placed = useMemo(() => placedAt(live), [placedAt, live])

  const projectedEntities = useMemo(() => {
    if (!view) return pinnedProjected

    const pinned = new Set(pinnedProjected.map((p) => p.entity.slug))
    const { cull } = view
    const inView = (p: ProjectedEntity) =>
      !pinned.has(p.entity.slug) &&
      p.x >= cull.x0 && p.x <= cull.x1 && p.y >= cull.y0 && p.y <= cull.y1

    /** One layer's pass. Returns the picks and the space they claimed. */
    const pick = (pool: readonly ProjectedEntity[], kind: 'city' | 'airport', density: Density) => {
      if (density === 'none') return { picks: [] as ProjectedEntity[] }

      // 'all' is the end state the other tiers reach at full zoom: no floor and
      // no spacing. The ceiling is a stop, not a budget — the pool is
      // rank-sorted, so hitting it drops the least important places.
      if (density === 'all') {
        const picks: ProjectedEntity[] = []
        for (const p of pool) {
          if (!inView(p)) continue
          picks.push(p)
          if (picks.length >= ALL_CEILING) break
        }
        return { picks }
      }

      const budgets = BUDGET[kind][density]
      const spacingPx = lerp(budgets.spacingPx, view.t)
      const half = spacingPx / view.ppu / 2
      const boxOf = (p: ProjectedEntity): Box =>
        ({ x: p.x - half, y: p.y - half, w: half * 2, h: half * 2 })

      return {
        picks: selectSpaced(pool, {
          limit: Math.round(lerp(budgets.limit, view.t)),
          cell: Math.max(spacingPx, 8) / view.ppu,
          boxFor: (p) => (inView(p) ? boxOf(p) : null),
        }),
      }
    }

    // The two layers space among themselves and not against each other. An
    // airport sits on its city — JFK is sub-pixel from New York at world zoom —
    // so any mutual clearance empties the airport layer entirely. The plane is a
    // different mark drawn on top; letting it share the dot is the honest way to
    // make the toggle mean what it says.
    const cities = pick(cityPool, 'city', cityDensity)
    const airports = pick(airportPool, 'airport', airportDensity)

    return [...pinnedProjected, ...cities.picks, ...airports.picks]
  }, [cityDensity, airportDensity, view, cityPool, airportPool, pinnedProjected])

  // Great-circle path between source and target. We oversample the geodesic
  // explicitly because d3-geo's default adaptive resampling is too coarse at
  // this scale (visibly polygonal). geoPath still handles antimeridian
  // splitting during projection so transpacific routes don't wrap across.
  const arcData = useMemo(() => {
    if (!sourceProjected || !targetProjected || isSameCity) return null
    const a: [number, number] = [sourceProjected.entity.lng, sourceProjected.entity.lat]
    const b: [number, number] = [targetProjected.entity.lng, targetProjected.entity.lat]
    const interp = geoInterpolate(a, b)
    const N = 512
    const coordinates: [number, number][] = []
    for (let i = 0; i <= N; i++) {
      coordinates.push(interp(i / N) as [number, number])
    }
    const lineString: Feature<LineString> = {
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates },
    }
    const d = pathGenerator(lineString)
    if (!d) return null
    const midProjected = projection(interp(0.5))
    if (!midProjected) return null
    const points = coordinates.flatMap((c) => {
      const at = projection(c)
      return at ? [{ x: at[0], y: at[1] }] : []
    })
    const [midX, midY] = midProjected
    return { ...arcPieces(d, { x: midX, y: midY }), ms: drawMs(geoDistance(a, b)), points, midX, midY }
  }, [sourceProjected, targetProjected, isSameCity, pathGenerator, projection])

  /**
   * Same greedy pass on the text's own box, so two labels can never collide.
   *
   * The box is padded well beyond the glyphs. Without it the megacities clump —
   * Mumbai, Delhi, Karachi and Dhaka all fit inside a few hundred kilometres and
   * would take four of the slots, leaving Europe and Africa bare.
   */
  const cityLabels = useMemo<PlacedLabel[]>(() => {
    if (labelDensity === 'none' || !view || !area) return []

    const { padPx, limit } = BUDGET.label[labelDensity]
    const px = step / view.ppu
    const font = NAME_PX * px
    const padX = padPx / view.ppu
    // Deliberately not square. Labels are wide and short, so horizontal crowding
    // is what makes them unreadable; matching padY to padX costs whole cities —
    // at 0.45 Istanbul's box swallows Cairo.
    const padY = (padPx * 0.32) / view.ppu
    const pinned = new Set(pinnedProjected.map((p) => p.entity.slug))
    // Rough advance width for the label font; only the collision test reads it.
    const widthOf = (text: string) => (text.length * 0.53 + 0.6) * font

    // The cards and the controls go first; a name under one could not be read.
    const { width, height, bottom } = area
    const controls: Box[] = [
      { x: 0, y: 0, w: width, h: TOP_SAFE_PX },
      { x: 0, y: height - bottom, w: width, h: bottom },
      // The zoom control, above the row along the bottom.
      ...(isMobile ? [] : [{ x: 0, y: height - 112, w: 144, h: 112 }]),
    ]
    const cards = placedAt(committed).map(({ placement: { box } }) => ({
      x: box.x - NAME_GAP_PX,
      y: box.y - NAME_GAP_PX,
      w: box.w + NAME_GAP_PX * 2,
      h: box.h + NAME_GAP_PX * 2,
    }))
    const blocked = [...controls, ...cards].map((box) => ({
      x: view.x0 + box.x / view.ppu,
      y: view.y0 + box.y / view.ppu,
      w: box.w / view.ppu,
      h: box.h / view.ppu,
    }))
    if (arcData) {
      const em = OFFSET_PX * px
      blocked.push({ x: arcData.midX - em * 1.5, y: arcData.midY - em * 2, w: em * 3, h: em * 2 })
    }

    const dots = new Map(
      projectedEntities.map((p) => {
        const role = pinned.has(p.entity.slug) ? 'source' : 'none'
        const minor = cityDensity === 'all' && p.rank < MINOR_RANK
        const r =
          p.entity.kind === 'airport' ? airportMarkSize(role, minor, false) / 2 : cityDotRadius(role, minor, false)
        return [p, { x: p.x, y: p.y, r: r * px }]
      })
    )
    const cell = 32 / view.ppu
    const countDots = dotCounter([...dots.values()], cell)
    // The arc is as bad to lie on as one dot, however much of it a name covers.
    const countArc = dotCounter((arcData?.points ?? []).map((p) => ({ ...p, r: ARC_PX.line * px })), cell)
    const inView = { x: view.x0, y: view.y0, w: view.x1 - view.x0, h: view.y1 - view.y0 }

    const spots = new Map<string, PlacedName & { text: string }>()

    const chosen = selectSpaced(projectedEntities, {
      limit,
      cell: Math.max(padX, font * 8),
      boxFor: (p) => {
        // The pinned pair already carries a card with its name and time.
        if (pinned.has(p.entity.slug)) return null
        // An unnamed dot is never "a city nobody has heard of" — only a named
        // one is. So the eligibility floor lands here rather than on the dots,
        // and the resting view names curated places only.
        if (p.rank < rankFloor(p.entity.kind === 'airport' ? 'airport' : 'city', view.t)) return null
        if (p.x < view.x0 || p.x > view.x1 || p.y < view.y0 || p.y > view.y1) return null
        const text = p.entity.kind === 'airport' ? p.entity.iata : p.entity.displayName
        const dot = dots.get(p)!
        const name = placeName(dot, {
          width: widthOf(text),
          font,
          gap: NAME_GAP_PX * px,
          view: inView,
          blocked,
          countTouched: (box) => countDots(box, dot) + Math.min(1, countArc(box)),
        })
        if (!name) return null
        spots.set(p.entity.slug, { ...name, text })
        // The dot claims its space too, or another name could cover it.
        const { box } = name
        const x0 = Math.min(box.x, dot.x - dot.r)
        const x1 = Math.max(box.x + box.w, dot.x + dot.r)
        const y0 = Math.min(box.y, dot.y - dot.r)
        const y1 = Math.max(box.y + box.h, dot.y + dot.r)
        return { x: x0 - padX / 2, y: y0 - padY, w: x1 - x0 + padX, h: y1 - y0 + padY * 2 }
      },
    })

    return chosen.map((p) => ({ slug: p.entity.slug, ...spots.get(p.entity.slug)! }))
  }, [labelDensity, cityDensity, view, area, step, isMobile, projectedEntities, pinnedProjected, arcData, placedAt, committed])
  const namedSlugs = useMemo(() => new Set(cityLabels.map((label) => label.slug)), [cityLabels])

  // How much room each dot may claim, and which one a pointer is on — the dots
  // are drawn a few thousand to a path, so the browser cannot answer the second.
  const dotIndex = useMemo(() => indexDots(projectedEntities), [projectedEntities])

  const svgRef = useRef<SVGSVGElement>(null)

  // Hover intent both ways: opening waits so sweeping the map doesn't strobe
  // cards, closing waits so the cursor can reach the card it opened. The wait is
  // short where a card is there already, to grow or to take over from.
  const OPEN_DELAY = 220
  const QUICK_DELAY = 80
  const CLOSE_DELAY = 160
  const [settledEntity, setSettledEntity] = useState<Entity | null>(null)
  const hoverTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(hoverTimer.current), [])

  const handleHover = useCallback(
    (entity: Entity | null) => {
      clearTimeout(hoverTimer.current)
      if (entity) {
        setHoveredEntity(entity)
        const isQuick = settledEntity || pinnedProjected.some((p) => p.entity.slug === entity.slug)
        hoverTimer.current = setTimeout(() => setSettledEntity(entity), isQuick ? QUICK_DELAY : OPEN_DELAY)
        syncRect()
      } else {
        hoverTimer.current = setTimeout(() => {
          setHoveredEntity(null)
          setSettledEntity(null)
        }, CLOSE_DELAY)
      }
    },
    [syncRect, settledEntity, pinnedProjected]
  )

  // Derived rather than captured on hover, so the card tracks its dot while the
  // map is panned or zoomed underneath it.
  const cardPos = useMemo(() => {
    if (!settledEntity) return null
    const projected = projectedEntities.find((c) => c.entity.slug === settledEntity.slug)
    return projected ? toScreen(projected) : null
  }, [settledEntity, projectedEntities, toScreen])

  useEffect(() => {
    window.addEventListener('resize', syncRect)
    syncRect()
    return () => window.removeEventListener('resize', syncRect)
  }, [syncRect])

  // Touch gesture handlers for pan/zoom
  /**
   * Keep the map covering the viewport. `preserveAspectRatio="slice"` already
   * crops it, so at scale 1 a portrait screen has real content off both sides —
   * panning there is meaningful, it just must not drag past the edge.
   */
  const clampTransform = useCallback((t: { x: number; y: number; scale: number }) => {
    const el = containerRef.current
    if (!el) return t
    const vpW = el.offsetWidth
    const vpH = el.offsetHeight
    const cover = coverOf(vpW, vpH, frameRef.current)
    // transformOrigin is 0 0, so scaling alone drags content down and right.
    // This is the translation that undoes that — the center of the allowed range.
    const midX = ((1 - t.scale) * vpW) / 2
    const midY = ((1 - t.scale) * vpH) / 2
    const { w, h } = frameRef.current
    const rangeX = Math.max(0, (w * cover * t.scale - vpW) / 2)
    const rangeY = Math.max(0, (h * cover * t.scale - vpH) / 2)
    return {
      scale: t.scale,
      x: Math.max(midX - rangeX, Math.min(midX + rangeX, t.x)),
      y: Math.max(midY - rangeY, Math.min(midY + rangeY, t.y)),
    }
  }, [])

  /** Runs the density pass for wherever the map is now. */
  const commit = useCallback(() => {
    clearTimeout(commitTimerRef.current)
    committedRef.current = transformRef.current
    committedAtRef.current = performance.now()
    setCommitted(transformRef.current)
  }, [])

  const updateTransform = useCallback((raw: Transform) => {
    const t = clampTransform(raw)
    transformRef.current = t

    // First time in past the threshold, start fetching the finer coastline.
    if (t.scale > DETAIL_ZOOM) setWantsDetail(true)

    // One repaint per frame however fast the wheel or the finger reports.
    if (!liveFrameRef.current) {
      liveFrameRef.current = requestAnimationFrame(() => {
        liveFrameRef.current = 0
        setLive(transformRef.current)
      })
    }

    // The density pass waits for the map to hold still, unless the gesture has
    // traveled past the overscan or has been running on stale picks too long.
    const el = containerRef.current
    const c = committedRef.current
    const driftX = el ? el.offsetWidth * COMMIT_DRIFT : Infinity
    const driftY = el ? el.offsetHeight * COMMIT_DRIFT : Infinity
    if (
      Math.abs(t.x - c.x) > driftX ||
      Math.abs(t.y - c.y) > driftY ||
      performance.now() - committedAtRef.current > COMMIT_MAX_STALE_MS
    ) {
      commit()
      return
    }
    clearTimeout(commitTimerRef.current)
    commitTimerRef.current = setTimeout(commit, COMMIT_IDLE_MS)
  }, [clampTransform, commit])

  useEffect(
    () => () => {
      clearTimeout(commitTimerRef.current)
      if (liveFrameRef.current) cancelAnimationFrame(liveFrameRef.current)
    },
    []
  )

  /** The glide under way, if any, and where it ends. */
  const glideRef = useRef<{ raf: number; to: Transform } | null>(null)
  const stopGlide = useCallback(() => {
    if (glideRef.current) cancelAnimationFrame(glideRef.current.raf)
    glideRef.current = null
  }, [])
  useEffect(() => stopGlide, [stopGlide])

  /** Moves the map by itself, until a hand takes over. */
  const moveTo = useCallback(
    (target: Transform, glide: boolean) => {
      stopGlide()
      const from = transformRef.current
      const to = clampTransform(target)
      if (!glide || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        transformRef.current = to
        setLive(to)
        commit()
        return
      }
      const start = performance.now()
      const step = (now: number) => {
        const t = Math.max(0, Math.min(1, (now - start) / GLIDE_MS))
        const eased = 1 - (1 - t) ** 3
        // Zoom is a ratio, so it moves by equal ratios. The offsets follow the
        // scale itself, which holds still the point being zoomed about.
        const scale = from.scale * (to.scale / from.scale) ** eased
        const along = to.scale === from.scale ? eased : (scale - from.scale) / (to.scale - from.scale)
        updateTransform(t === 1 ? to : { scale, x: lerp([from.x, to.x], along), y: lerp([from.y, to.y], along) })
        glideRef.current = t < 1 ? { raf: requestAnimationFrame(step), to } : null
      }
      glideRef.current = { raf: requestAnimationFrame(step), to }
    },
    [clampTransform, commit, stopGlide, updateTransform]
  )

  const panBy = useCallback(
    ({ x, y }: Point, glide: boolean) => {
      const from = transformRef.current
      moveTo({ ...from, x: from.x + x, y: from.y + y }, glide)
    },
    [moveTo]
  )

  // A phone shows a third of the world, so a new pair of places brings itself
  // into view. The same pair a minute later leaves the map where it was put.
  const pair = pinnedProjected.map((p) => p.entity.slug).join(' ')
  const shownPair = useRef('')
  useLayoutEffect(() => {
    if (!area || pair === shownPair.current) return
    const isFirst = shownPair.current === ''
    shownPair.current = pair
    const at = pinnedProjected.map((p) => toScreenAt(p, transformRef.current))
    const source = at[0]
    const target = at[at.length - 1]
    if (!source || !target) return
    const by = panToShow(source, target, area)
    if (by.x || by.y) panBy(by, !isFirst)
  }, [area, pair, pinnedProjected, toScreenAt, panBy])

  const handleMapTouchStart = useCallback((e: React.TouchEvent) => {
    stopGlide()
    const t = transformRef.current
    if (e.touches.length === 2) {
      const dist = Math.hypot(
        e.touches[1].clientX - e.touches[0].clientX,
        e.touches[1].clientY - e.touches[0].clientY
      )
      gestureRef.current = {
        type: 'pinch', moved: false,
        startX: (e.touches[0].clientX + e.touches[1].clientX) / 2,
        startY: (e.touches[0].clientY + e.touches[1].clientY) / 2,
        startTx: t.x, startTy: t.y,
        startDist: dist, startScale: t.scale,
      }
    } else if (e.touches.length === 1) {
      gestureRef.current = {
        type: 'pan', moved: false,
        startX: e.touches[0].clientX,
        startY: e.touches[0].clientY,
        startTx: t.x, startTy: t.y,
        startDist: 0, startScale: t.scale,
      }
    }
  }, [stopGlide])

  const handleMapTouchMove = useCallback((e: React.TouchEvent) => {
    const g = gestureRef.current
    if (g.type === 'pan' && e.touches.length === 1) {
      const dx = e.touches[0].clientX - g.startX
      const dy = e.touches[0].clientY - g.startY
      if (!g.moved && Math.abs(dx) < 8 && Math.abs(dy) < 8) return
      g.moved = true
      updateTransform({ x: g.startTx + dx, y: g.startTy + dy, scale: g.startScale })
    } else if (g.type === 'pinch' && e.touches.length === 2) {
      g.moved = true
      const dist = Math.hypot(
        e.touches[1].clientX - e.touches[0].clientX,
        e.touches[1].clientY - e.touches[0].clientY
      )
      const newScale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, g.startScale * (dist / g.startDist)))
      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2
      const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2
      const rect = containerRef.current?.getBoundingClientRect()
      if (!rect) return
      const cx = g.startX - rect.left
      const cy = g.startY - rect.top
      const scaleRatio = newScale / g.startScale
      const panDx = midX - g.startX
      const panDy = midY - g.startY
      updateTransform({
        scale: newScale,
        x: cx - (cx - g.startTx) * scaleRatio + panDx,
        y: cy - (cy - g.startTy) * scaleRatio + panDy,
      })
    }
  }, [updateTransform])

  const handleMapTouchEnd = useCallback((e: React.TouchEvent) => {
    if (e.touches.length === 0) {
      const t = transformRef.current
      // Settle the scale back to 1 but keep where the map was panned to: the
      // pan is clamped to the crop, so it can never leave the viewport empty.
      // Settle the scale back to 1 but keep where the map was panned to: the
      // pan is clamped to the crop, so it can never leave the viewport empty.
      if (t.scale <= 1.05 && t.scale !== 1) {
        updateTransform({ x: t.x, y: t.y, scale: 1 })
      }
      gestureRef.current = { ...gestureRef.current, type: 'none', moved: false }
    } else if (e.touches.length === 1 && gestureRef.current.type === 'pinch') {
      const t = transformRef.current
      gestureRef.current = {
        type: 'pan', moved: false,
        startX: e.touches[0].clientX,
        startY: e.touches[0].clientY,
        startTx: t.x, startTy: t.y,
        startDist: 0, startScale: t.scale,
      }
    }
  }, [updateTransform])

  /** Scale about a point in container coords, so what you point at stays put. */
  const zoomAt = useCallback(
    (factor: number, cx: number, cy: number, glide: boolean) => {
      // A second click during a glide adds to where the first one was going.
      const t = (glide && glideRef.current?.to) || transformRef.current
      stopGlide()
      const scale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, t.scale * factor))
      if (scale === transformRef.current.scale) return
      const ratio = scale / t.scale
      const to = { scale, x: cx - (cx - t.x) * ratio, y: cy - (cy - t.y) * ratio }
      if (glide) moveTo(to, true)
      else updateTransform(to)
    },
    [moveTo, stopGlide, updateTransform]
  )

  const resetZoom = useCallback(() => moveTo({ x: 0, y: 0, scale: MIN_ZOOM }, true), [moveTo])

  const stepZoom = useCallback(
    (direction: number) => {
      const el = containerRef.current
      if (!el) return
      zoomAt(direction > 0 ? 1.5 : 1 / 1.5, el.offsetWidth / 2, el.offsetHeight / 2, true)
    },
    [zoomAt]
  )

  // Native, not React: React's synthetic wheel listener is passive, so
  // `preventDefault` there is a no-op and the page scrolls behind the map.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      // Trackpad pinch arrives as ctrl+wheel with small deltas; line-mode is rows, not px.
      const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
      const factor = Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.002))
      zoomAt(factor, e.clientX - rect.left, e.clientY - rect.top, false)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAt])

  const [dragging, setDragging] = useState(false)
  // A drag that started on a dot must not also open that dot on release.
  const draggedRef = useRef(false)

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (e.button !== 0) return
      stopGlide()
      draggedRef.current = false
      const startX = e.clientX
      const startY = e.clientY
      const { x: startTx, y: startTy } = transformRef.current

      const onMove = (ev: MouseEvent) => {
        const dx = ev.clientX - startX
        const dy = ev.clientY - startY
        if (!draggedRef.current && Math.abs(dx) < 4 && Math.abs(dy) < 4) return
        if (!draggedRef.current) {
          draggedRef.current = true
          setDragging(true)
        }
        updateTransform({ x: startTx + dx, y: startTy + dy, scale: transformRef.current.scale })
      }
      const onUp = () => {
        setDragging(false)
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
      }
      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
    },
    [stopGlide, updateTransform]
  )

  const handleDoubleClick = useCallback(
    (e: React.MouseEvent) => {
      const el = containerRef.current
      if (!el) return
      // At the ceiling the same gesture is the way back out.
      if (transformRef.current.scale >= MAX_ZOOM - 0.001) {
        resetZoom()
        return
      }
      const rect = el.getBoundingClientRect()
      zoomAt(1.8, e.clientX - rect.left, e.clientY - rect.top, true)
    },
    [zoomAt, resetZoom]
  )

  const [clickedSlug, setClickedSlug] = useState<string | null>(null)
  const choose = useCallback(
    (entity: Entity) => {
      setClickedSlug(entity.slug)
      onPlaceClick(entity)
    },
    [onPlaceClick]
  )
  const handleClick = useCallback(
    (entity: Entity) => {
      const isInQuery = pinnedProjected.some((p) => p.entity.slug === entity.slug)
      if (!draggedRef.current && !isInQuery) choose(entity)
    },
    [choose, pinnedProjected]
  )

  // Two entries, looked up by slug — cheaper than normalizing a name per dot.
  const roles = useMemo(() => {
    const bySlug = new Map<string, EntityRole>()
    if (sourceProjected) bySlug.set(sourceProjected.entity.slug, 'source')
    if (targetProjected) bySlug.set(targetProjected.entity.slug, 'target')
    return bySlug
  }, [sourceProjected, targetProjected])

  /**
   * One screen pixel in map units, times the size step. Anything *sized* rather
   * than *placed* is a multiple of this: the map is scaled to cover the screen
   * and again by the zoom, and neither may turn a coastline into a band.
   *
   * Only the marks that can be counted follow the live scale — the coastline,
   * the graticule, the arc, twenty labels, one tooltip. The dots take the
   * settled scale, since there are thousands of them.
   */
  const px = step / ((cover ?? 1) * live.scale)
  const settledPx = step / ((cover ?? 1) * committed.scale)

  const arcOpacity = 0.45

  // The open card says the name already.
  const cardSlug = settledEntity?.slug
  const shownLabels = useMemo(() => cityLabels.filter((label) => label.slug !== cardSlug), [cityLabels, cardSlug])

  // Source and target have a card or a marker already. Any other dot gets a card,
  // for as long as it is on screen.
  const openPin = placed.find(({ projected }) => projected.entity.slug === cardSlug)
  const isOnScreen =
    cardPos && area && cardPos.x >= 0 && cardPos.x <= area.width && cardPos.y >= 0 && cardPos.y <= area.height
  const openCard = isOnScreen && !openPin ? settledEntity : null
  const openAt = openCard && placeOpen(cardPos!, placed.map(({ placement }) => placement.box), area!)
  // Where there is no room beside the other cards, those under the open one make way.
  const openBox = openAt?.open ?? (openPin?.placement.kind === 'card' ? openPin.placement.open : null)

  /**
   * A zoom takes hit areas out from under the pointer, and the browser never
   * says it left one that is gone. It does say what the pointer is over now.
   */
  const handleOver = (e: React.MouseEvent) => {
    if (hoveredEntity && !(e.target as Element).closest('[data-keeps-hover]')) handleHover(null)
  }

  // The label on the arc sits at its middle, which for two close places is under a card.
  const arcLabelAt = arcData && toScreen({ x: arcData.midX, y: arcData.midY })
  const arcFont = OFFSET_PX * step
  const arcLabelIsClear =
    arcLabelAt &&
    !placed.some(({ placement }) =>
      intersects(placement.box, { x: arcLabelAt.x - arcFont * 1.5, y: arcLabelAt.y - arcFont * 2, w: arcFont * 3, h: arcFont * 2 })
    )

  return (
    <div ref={containerRef} className="relative w-full h-full overflow-hidden" onMouseOver={handleOver}>
      <div
        className={`relative h-full w-full select-none ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        style={{
          transform: live.scale === 1 && live.x === 0 && live.y === 0
            ? undefined
            : `translate(${live.x}px, ${live.y}px) scale(${live.scale})`,
          transformOrigin: '0 0',
          touchAction: 'none',
        }}
        onTouchStart={handleMapTouchStart}
        onTouchMove={handleMapTouchMove}
        onTouchEnd={handleMapTouchEnd}
        onMouseDown={handleMouseDown}
        onDoubleClick={handleDoubleClick}
      >
      <svg
        ref={svgRef}
        viewBox={`${frame.x} ${frame.y} ${frame.w} ${frame.h}`}
        preserveAspectRatio="xMidYMid meet"
        className={svgBox ? 'absolute' : 'w-full h-full'}
        style={svgBox ?? undefined}
      >
        <BaseLayers
          frame={frame}
          px={px}
          landPath={landPath}
          countriesPath={countriesPath}
          graticulePath={graticulePath}
          showGrid={showGrid}
          showBorders={showBorders}
        />

        <AnimatePresence>
          {tzData && (
            <TimezoneOverlay
              key="timezones"
              data={tzData}
              pathGenerator={pathGenerator}
              px={px}
              highlight={highlightZones}
            />
          )}
        </AnimatePresence>

        <TerminatorLayer d={terminatorPath} />

        {/* Great-circle connection arc. A new pair draws it, from source to target. */}
        {arcData && (
          <g key={pair} className="map-draw" style={{ '--draw-ms': `${arcData.ms}ms` } as React.CSSProperties}>
            {arcData.pieces.flatMap(({ d, start, length }) =>
              [
                { width: ARC_PX.glow, opacity: arcOpacity * 0.3 },
                { width: ARC_PX.line, opacity: arcOpacity },
              ].map(({ width, opacity }) => (
                <path
                  key={`${start} ${width}`}
                  className="map-arc"
                  // A length of 1 is the whole arc, whichever stretch this is.
                  pathLength={length}
                  style={{ '--start': start } as React.CSSProperties}
                  d={d}
                  fill="none"
                  stroke="var(--color-accent)"
                  strokeWidth={width * px}
                  strokeOpacity={opacity}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))
            )}
            {/* Offset label — sits on the geodesic midpoint, and comes as the line passes */}
            {arcLabelIsClear && conversion?.offsetDifference && (
              <text
                className="map-fade map-arc-label"
                style={{ '--start': arcData.midAt } as React.CSSProperties}
                x={arcData.midX}
                y={arcData.midY - 8 * px}
                textAnchor="middle"
                fill="var(--color-accent)"
                stroke="var(--color-background)"
                strokeOpacity={0.5}
                strokeWidth={OFFSET_PX * 0.2 * px}
                paintOrder="stroke"
                fontSize={OFFSET_PX * px}
                fontFamily="var(--font-mono)"
              >
                {conversion.offsetDifference}
              </text>
            )}
          </g>
        )}

        {/* Entity markers (cities and airports) */}
        <EntityLayer
          entities={projectedEntities}
          index={dotIndex}
          roles={roles}
          named={namedSlugs}
          hoveredSlug={hoveredEntity?.slug ?? null}
          minorBelow={cityDensity === 'all' ? MINOR_RANK : null}
          px={settledPx}
          zoom={committed.scale}
          onHover={handleHover}
          onClick={handleClick}
        />

        <LabelLayer labels={shownLabels} font={NAME_PX * px} />
      </svg>

      </div>

      {/* Source and target keep their card on screen; it grows when pointed at. */}
      {placed.map(({ projected: { entity, ...point }, x, y, name, time, placement }) => (
        // The target's arrives with the line, also when the map moves meanwhile
        // and a marker makes way for the card. That of a dot just clicked was open
        // and stays.
        <div
          key={entity.slug}
          className={`map-fade ${entity.slug !== cardSlug && openBox && intersects(openBox, placement.box) ? 'map-yields' : ''}`}
          style={
            entity.slug === clickedSlug
              ? ({ '--fade-ms': '0ms' } as React.CSSProperties)
              : { animationDelay: `${arcData && entity.slug === targetProjected?.entity.slug ? arcData.ms * LANDED : 0}ms` }
          }
        >
          {placement.kind === 'marker' ? (
            <EdgeMarker
              name={name}
              time={time}
              at={now.getTime()}
              box={placement.box}
              step={step}
              angle={placement.angle}
              onClick={() => {
                const at = toScreenAt(point, transformRef.current)
                if (at && area) panBy(panToCenter(at, area), true)
              }}
            />
          ) : (
            <EntityCard
              entity={entity}
              x={x}
              y={y}
              containerWidth={area!.width}
              containerHeight={area!.height}
              side={placement.side}
              step={step}
              expanded={entity.slug === cardSlug}
              pinnedTime={time}
              onHoverChange={(over) => handleHover(over ? entity : null)}
              now={now}
              use24h={use24h}
              homeCity={homeCity}
            />
          )}
        </div>
      ))}

      {/* Above the layers button; bottom-right belongs to the time control. */}
      {!isMobile && (
        <div className="absolute bottom-16 left-4 z-40">
          <MapZoomControl
            zoom={live.scale}
            min={MIN_ZOOM}
            onZoom={stepZoom}
            onReset={resetZoom}
          />
        </div>
      )}

      {/* The card of the dot under the cursor. Each place has its own, so one fades
          into the next. The wait to open keeps a sweep from leaving a trail. */}
      <AnimatePresence>
        {openCard && (
          <EntityCard
            key={openCard.slug}
            entity={openCard}
            x={cardPos!.x}
            y={cardPos!.y}
            containerWidth={area!.width}
            containerHeight={area!.height}
            side={openAt!.side}
            align={openAt!.align}
            step={step}
            expanded
            onHoverChange={(over) => handleHover(over ? openCard : null)}
            onClick={() => choose(openCard)}
            now={now}
            use24h={use24h}
            homeCity={homeCity}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
