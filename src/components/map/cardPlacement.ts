import { intersects, type Box } from '@/engine/map-density'

/** Where the map's cards go, in screen pixels, outside the map's transform. */

/** Dot to card. Rendered as padding on the wrapper, not empty space. */
export const CARD_GAP = 12
export const CARD_MAX_WIDTH = 190
/** Between a card and the side of the screen. */
export const CARD_MARGIN = 4

/** The search bar floats over the top of the map; a card must not go under it. */
export const TOP_SAFE_PX = 104
/** Above this a dot is as good as behind the search bar: no card fits even below it. */
const DOT_TOP = TOP_SAFE_PX - CARD_GAP
/** Markers clear both rows of controls along the bottom. */
const MARKER_BOTTOM = 112
const MARKER_MARGIN = 8
/** A finger's width, and the spacing two markers need. */
export const MARKER_HEIGHT = 44

export interface Point {
  x: number
  y: number
}

/** The screen, how much of its bottom the controls cover, and how large cards are drawn on it. */
export interface Area {
  width: number
  height: number
  bottom: number
  /** See `sizeStep` in markStyle.ts. */
  step: number
}

export type Side = 'above' | 'below' | 'left' | 'right'
/** Which part of that side is at the dot: its middle, or near its left or top end, or the other. */
export type Align = 'center' | 'start' | 'end'
/** From the dot to the end of a card that hangs by one. */
export const CARD_CORNER = 14

export type Placement =
  /** `open` is the room it takes once pointed at. */
  | { kind: 'card'; side: Side; box: Box; open: Box }
  /** For a place out of view. `angle` is where it lies, in degrees clockwise from the right. */
  | { kind: 'marker'; box: Box; angle: number }

export interface Pin extends Point {
  name: string
  time: string
}

const SIDES: readonly Side[] = ['above', 'below', 'right', 'left']

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

/** Close enough to choose a side by. The browser has the last word on the width. */
function cardSize({ name, time }: Pin, { step }: Area) {
  return { w: Math.min(CARD_MAX_WIDTH, Math.max(name.length * 6.6, time.length * 8.4) + 18) * step, h: 46 * step }
}

/** A card pointed at, at its largest: an airport's has a line more than a city's. */
const openSize = ({ step }: Area) => ({ w: CARD_MAX_WIDTH * step, h: 84 * step })

function markerWidth({ name, time }: Pin, { step }: Area) {
  return Math.min(160, Math.max(name.length * 6.6, time.length * 7.4) + 48) * step
}

function isInView({ x, y }: Point, area: Area) {
  return x >= 0 && x <= area.width && y >= DOT_TOP && y <= area.height - area.bottom
}

function cardBox(pin: Point, side: Side, area: Area, { w, h }: { w: number; h: number }, align: Align = 'center'): Box {
  const before = (size: number) => (align === 'center' ? size / 2 : align === 'start' ? CARD_CORNER : size - CARD_CORNER)
  if (side === 'above' || side === 'below') {
    return {
      x: clamp(pin.x - before(w), CARD_MARGIN, area.width - w - CARD_MARGIN),
      y: side === 'above' ? pin.y - CARD_GAP - h : pin.y + CARD_GAP,
      w,
      h,
    }
  }
  return {
    x: side === 'left' ? pin.x - CARD_GAP - w : pin.x + CARD_GAP,
    y: clamp(pin.y - before(h), TOP_SAFE_PX, area.height - area.bottom - h),
    w,
    h,
  }
}

const around = ({ x, y }: Point, r: number): Box => ({ x: x - r, y: y - r, w: r * 2, h: r * 2 })
const grow = ({ x, y, w, h }: Box, by: number): Box => ({ x: x - by, y: y - by, w: w + by * 2, h: h + by * 2 })

/** The room a card takes once open, with a margin. At the edge of the screen it slides over its dot. */
function openBox(pin: Point, side: Side, area: Area, align?: Align): Box {
  const box = cardBox(pin, side, area, openSize(area), align)
  const x = clamp(box.x, CARD_MARGIN, area.width - box.w - CARD_MARGIN)
  const y = clamp(box.y, TOP_SAFE_PX, area.height - box.h - 8)
  return grow({ ...box, x, y }, CARD_MARGIN)
}

/** How bad a side is. Its place in the list settles a tie. */
function cost(box: Box, side: Side, others: readonly Point[], area: Area) {
  const fits =
    box.x >= 0 && box.x + box.w <= area.width && box.y >= TOP_SAFE_PX && box.y + box.h <= area.height - area.bottom
  return SIDES.indexOf(side) + (fits ? 0 : 100) + (others.some((o) => intersects(box, around(o, 6))) ? 20 : 0)
}

function placeInView(pins: readonly Pin[], area: Area): Extract<Placement, { kind: 'card' }>[] {
  const options = pins.map((pin) =>
    SIDES.map((side) => {
      const box = cardBox(pin, side, area, cardSize(pin, area))
      return { kind: 'card' as const, side, box, open: openBox(pin, side, area), cost: cost(box, side, pins.filter((p) => p !== pin), area) }
    })
  )
  const [first, second] = options
  if (!first) return []
  const combinations = second ? first.flatMap((a) => second.map((b) => [a, b])) : first.map((a) => [a])
  // Sides are chosen with room for either card to open, so that none has to move
  // when it does.
  const total = (set: typeof first) => {
    const sum = set.reduce((sum, { cost }) => sum + cost, 0)
    if (set.length < 2) return sum
    const [a, b] = set
    const collide = intersects(grow(a.box, CARD_MARGIN), b.box)
    const collideOpen = intersects(a.open, b.box) || intersects(a.box, b.open)
    return sum + (collide ? 200 : 0) + (collideOpen ? 50 : 0)
  }
  return combinations
    .reduce((best, set) => (total(set) < total(best) ? set : best))
    .map(({ kind, side, box, open }) => ({ kind, side, box, open }))
}

/** At the edge nearest the place, slid along it until it is clear of everything taken. */
function placeMarker(pin: Pin, taken: readonly Box[], area: Area): Extract<Placement, { kind: 'marker' }> {
  const w = markerWidth(pin, area)
  const h = MARKER_HEIGHT * area.step
  const maxX = area.width - w - MARKER_MARGIN
  const maxY = area.height - MARKER_BOTTOM - h
  const alongSide = pin.x < 0 || pin.x > area.width
  const at = (offset: number): Box => ({
    x: clamp(pin.x - w / 2 + (alongSide ? 0 : offset), MARKER_MARGIN, maxX),
    y: clamp(pin.y - h / 2 + (alongSide ? offset : 0), TOP_SAFE_PX, maxY),
    w,
    h,
  })
  const free = (box: Box) => !taken.some((t) => intersects(grow(box, CARD_MARGIN), t))

  // Slid from where it rests, which for a place far off is already a corner.
  // Where the whole edge is taken, the next row in from it.
  const rest = at(0)
  const reach = alongSide ? maxY : maxX
  const inward = rest.y > area.height / 2 ? -1 : 1
  let box = rest
  for (let row = 0; row < (alongSide ? 1 : 4) && !free(box); row++) {
    const y = clamp(rest.y + inward * row * (h + CARD_MARGIN), TOP_SAFE_PX, maxY)
    for (let step = 0; step <= reach && !free(box); step += 4) {
      const moved = [step, -step].map((by) =>
        alongSide
          ? { ...rest, y: clamp(rest.y + by, TOP_SAFE_PX, maxY) }
          : { ...rest, y, x: clamp(rest.x + by, MARKER_MARGIN, maxX) }
      )
      box = moved.find(free) ?? rest
    }
  }
  const angle = (Math.atan2(pin.y - (box.y + h / 2), pin.x - (box.x + w / 2)) * 180) / Math.PI
  return { kind: 'marker', box, angle }
}

/** Whether two markers on one edge lie the other way round than their places. */
function isSwapped([a, b]: readonly Pin[], [boxA, boxB]: readonly Box[], area: Area) {
  const edge = ({ x, y }: Point) => (x < 0 ? 'left' : x > area.width ? 'right' : y < area.height / 2 ? 'top' : 'bottom')
  if (edge(a) !== edge(b)) return false
  return a.x < 0 || a.x > area.width ? (a.y - b.y) * (boxA.y - boxB.y) < 0 : (a.x - b.x) * (boxA.x - boxB.x) < 0
}

/** The first of two to be placed gets the better spot, so the order they lie in decides who that is. */
function placeMarkers(pins: readonly Pin[], taken: readonly Box[], area: Area) {
  const inTurn = (order: readonly Pin[]) => {
    const placed = new Map<Pin, Extract<Placement, { kind: 'marker' }>>()
    for (const pin of order) placed.set(pin, placeMarker(pin, [...taken, ...[...placed.values()].map((p) => p.box)], area))
    return pins.map((pin) => placed.get(pin)!)
  }
  const markers = inTurn(pins)
  return pins.length === 2 && isSwapped(pins, markers.map((m) => m.box), area) ? inTurn([pins[1], pins[0]]) : markers
}

/**
 * A card touches its place, or it is not a card: a place out of view gets a
 * marker at the edge that points to it. Takes one place or two, in any order.
 */
export function placePins(pins: readonly Pin[], area: Area): Placement[] {
  const inView = pins.filter((pin) => isInView(pin, area))
  const outOfView = pins.filter((pin) => !inView.includes(pin))
  const cards = placeInView(inView, area)
  // A marker leaves room for the other place's card to open, and for its dot.
  const taken = cards.flatMap(({ open }, i) => [open, around(inView[i], 6)])
  const markers = placeMarkers(outOfView, taken, area)
  return pins.map((pin) => cards[inView.indexOf(pin)] ?? markers[outOfView.indexOf(pin)])
}

/** Where the open card of any other dot goes, clear of the cards and markers there are. */
export function placeOpen(dot: Point, taken: readonly Box[], area: Area): { side: Side; align: Align; open: Box } {
  const options = (['center', 'start', 'end'] as const).flatMap((align) =>
    SIDES.map((side) => {
      const open = openBox(dot, side, area, align)
      const isTaken = taken.some((t) => intersects(open, t))
      return {
        side,
        align,
        open,
        cost:
          cost(cardBox(dot, side, area, openSize(area), align), side, [], area) +
          (align === 'center' ? 0 : SIDES.length) +
          (isTaken ? 200 : 0),
      }
    })
  )
  const { side, align, open } = options.reduce((best, option) => (option.cost < best.cost ? option : best))
  return { side, align, open }
}

/** Where a place is easy to see, clear of the controls and with room for its card. */
function room(area: Area) {
  return { x0: 56, x1: area.width - 56, y0: TOP_SAFE_PX + 56, y1: area.height - MARKER_BOTTOM }
}

/** How far to move the map so that a place is in the middle. */
export function panToCenter({ x, y }: Point, area: Area): Point {
  const { x0, x1, y0, y1 } = room(area)
  return { x: (x0 + x1) / 2 - x, y: (y0 + y1) / 2 - y }
}

/**
 * How far to move the map so that both places are in view, or the target, which
 * is the answer, where they are too far apart. Nothing moves without need.
 */
export function panToShow(source: Point, target: Point, area: Area): Point {
  if (isInView(source, area) && isInView(target, area)) return { x: 0, y: 0 }
  const { x0, x1, y0, y1 } = room(area)
  const bothFit = Math.abs(source.x - target.x) <= x1 - x0 && Math.abs(source.y - target.y) <= y1 - y0
  const points = bothFit ? [source, target] : [target]
  const middle = panToCenter(
    { x: (points[0].x + points[points.length - 1].x) / 2, y: (points[0].y + points[points.length - 1].y) / 2 },
    area
  )
  return {
    x: points.every((p) => p.x >= x0 && p.x <= x1) ? 0 : middle.x,
    y: points.every((p) => p.y >= y0 && p.y <= y1) ? 0 : middle.y,
  }
}
