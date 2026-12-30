import type { Point } from './cardPlacement'

/** Longer for a longer way, though not in proportion, or Sydney would take a minute to Milan's second. */
export function drawMs(radians: number): number {
  return Math.round(300 + 600 * Math.sqrt(radians / Math.PI))
}

/** When the line has all but landed, as a share of the time. The rest is easing out. */
export const LANDED = 0.75

/** One unbroken stretch of the arc, with where it starts and its length as shares of the whole. */
export interface ArcPiece {
  d: string
  start: number
  length: number
}

/**
 * The arc's path at each cut the date line makes, so the stretches can be drawn
 * one after the other, and how far along `mid` lies.
 */
export function arcPieces(d: string, mid: Point): { pieces: ArcPiece[]; midAt: number } {
  let total = 0
  let nearest = Infinity
  let midAt = 0
  const cuts = d.split(/(?=M)/).map((piece) => {
    const start = total
    const numbers = piece.match(/-?[\d.]+/g)!.map(Number)
    for (let i = 0; i < numbers.length; i += 2) {
      const [x, y] = [numbers[i], numbers[i + 1]]
      if (i > 0) total += Math.hypot(x - numbers[i - 2], y - numbers[i - 1])
      const distance = Math.hypot(x - mid.x, y - mid.y)
      if (distance < nearest) {
        nearest = distance
        midAt = total
      }
    }
    return { d: piece, start, length: total - start }
  })
  return {
    pieces: cuts.map((cut) => ({ d: cut.d, start: cut.start / total, length: cut.length / total })),
    midAt: midAt / total,
  }
}
