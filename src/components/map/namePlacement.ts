import { cellKey, intersects, type Box } from '@/engine/map-density'

/** Where a city's name goes beside its dot. Any unit, as long as it is one. */

export interface Dot {
  x: number
  y: number
  r: number
}

export interface PlacedName {
  /** Where the text is anchored, on its baseline. */
  x: number
  y: number
  anchor: 'start' | 'middle' | 'end'
  /** The letters, for telling what they touch. */
  box: Box
}

/** Letters above and below the baseline, as a share of the font size. */
const ASCENT = 0.74
const DESCENT = 0.2

function touches(box: Box, dot: Dot): boolean {
  const dx = Math.max(box.x - dot.x, 0, dot.x - (box.x + box.w))
  const dy = Math.max(box.y - dot.y, 0, dot.y - (box.y + box.h))
  return dx * dx + dy * dy < dot.r * dot.r
}

/** Counts the dots a box touches, without walking all of them. */
export function dotCounter(dots: readonly Dot[], cell: number): (box: Box, except?: Dot) => number {
  const cells = new Map<number, Dot[]>()
  let maxR = 0
  for (const dot of dots) {
    maxR = Math.max(maxR, dot.r)
    const key = cellKey(Math.floor(dot.x / cell), Math.floor(dot.y / cell))
    const bucket = cells.get(key)
    if (bucket) bucket.push(dot)
    else cells.set(key, [dot])
  }
  return (box, except) => {
    let count = 0
    for (let gx = Math.floor((box.x - maxR) / cell); gx <= Math.floor((box.x + box.w + maxR) / cell); gx++) {
      for (let gy = Math.floor((box.y - maxR) / cell); gy <= Math.floor((box.y + box.h + maxR) / cell); gy++) {
        for (const dot of cells.get(cellKey(gx, gy)) ?? []) if (dot !== except && touches(box, dot)) count++
      }
    }
    return count
  }
}

interface NameOptions {
  width: number
  font: number
  /** From the edge of the dot to the letters. */
  gap: number
  /** The part of the map in view; a name must fit inside. */
  view: Box
  /** Cards and controls. A name under one could not be read. */
  blocked: readonly Box[]
  /** How many other marks a name in this box would touch. */
  countTouched: (box: Box) => number
}

/**
 * Right of the dot, else left, above, below or at a corner: the first spot that
 * touches no other dot, or the one that touches fewest. Null when none can be
 * read at all.
 */
export function placeName(dot: Dot, { width, font, gap, view, blocked, countTouched }: NameOptions): PlacedName | null {
  const off = dot.r + gap
  const level = dot.y + font * 0.36
  const under = font * ASCENT
  // At a corner the same distance splits over both axes.
  const slant = off * Math.SQRT1_2
  const spots = [
    { x: dot.x + off, y: level, anchor: 'start' },
    { x: dot.x - off, y: level, anchor: 'end' },
    { x: dot.x, y: dot.y - off, anchor: 'middle' },
    { x: dot.x, y: dot.y + off + under, anchor: 'middle' },
    { x: dot.x + slant, y: dot.y - slant, anchor: 'start' },
    { x: dot.x + slant, y: dot.y + slant + under, anchor: 'start' },
    { x: dot.x - slant, y: dot.y - slant, anchor: 'end' },
    { x: dot.x - slant, y: dot.y + slant + under, anchor: 'end' },
  ] as const

  let best: PlacedName | null = null
  let fewest = Infinity
  for (const { x, y, anchor } of spots) {
    const left = anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2
    const box = { x: left, y: y - font * ASCENT, w: width, h: font * (ASCENT + DESCENT) }
    const fits =
      box.x >= view.x && box.x + box.w <= view.x + view.w && box.y >= view.y && box.y + box.h <= view.y + view.h
    if (!fits || blocked.some((b) => intersects(b, box))) continue
    const count = countTouched(box)
    if (count < fewest) {
      best = { x, y, anchor, box }
      fewest = count
    }
    if (count === 0) break
  }
  return best
}
