import { describe, it, expect } from 'vitest'
import { intersects, type Box } from '@/engine/map-density'
import { panToShow, placeOpen, placePins, type Area, type Pin } from './cardPlacement'

const PHONE: Area = { width: 393, height: 735, bottom: 112, step: 1 }
const pin = (x: number, y: number, name = 'Beijing'): Pin => ({ x, y, name, time: '05:06' })

/** From a dot to the nearest point of a box. */
const distance = (p: Pin, b: Box) =>
  Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.w), Math.max(b.y - p.y, 0, p.y - b.y - b.h))
const isOnScreen = (b: Box) => b.x >= 0 && b.x + b.w <= PHONE.width && b.y >= 0 && b.y + b.h <= PHONE.height

describe('placePins', () => {
  it('keeps every card in touch with its place, and marks every other place at the edge', () => {
    // Every spot on a phone and well around it, beside a place that stays put.
    const london = pin(196, 198, 'London')
    for (let x = -300; x <= 700; x += 7) {
      for (let y = -300; y <= 1000; y += 13) {
        const beijing = pin(x, y)
        const [placed, other] = placePins([beijing, london], PHONE)
        const where = `${x},${y}`
        expect(isOnScreen(placed.box), where).toBe(true)
        expect(intersects(placed.box, other.box), where).toBe(false)
        // An open card leaves the marker of the other place alone.
        if (placed.kind !== other.kind) {
          const [card, marker] = placed.kind === 'card' ? [placed, other] : [other, placed]
          expect(card.kind === 'card' && intersects(card.open, marker.box), where).toBe(false)
        }
        const isVisible = x >= 0 && x <= 393 && y >= 92 && y <= 623
        expect(placed.kind, where).toBe(isVisible ? 'card' : 'marker')
        if (isVisible) expect(distance(beijing, placed.box), where).toBeLessThanOrEqual(13)
      }
    }
  })

  it('points a marker at its place', () => {
    const angleTo = (x: number, y: number) => {
      const [placed] = placePins([pin(x, y)], PHONE)
      return placed.kind === 'marker' ? Math.round(placed.angle) : null
    }
    expect(angleTo(900, 300)).toBe(0)
    expect(angleTo(-500, 300)).toBe(180)
    expect(angleTo(200, -400)).toBe(-90)
    expect(angleTo(200, 1200)).toBe(90)
  })

  it('stacks two places off the same side in the order they lie', () => {
    const [sanFrancisco, newYork] = placePins([pin(-204, 253, 'San Francisco'), pin(-42, 240, 'New York')], PHONE)
    expect(intersects(sanFrancisco.box, newYork.box)).toBe(false)
    expect(newYork.box.y).toBeLessThan(sanFrancisco.box.y)
    expect(sanFrancisco.box.x).toBe(newYork.box.x)
  })

  it('keeps that order in a corner, where both want the same spot', () => {
    // North to south off the left edge, far below the last place for a marker.
    const [north, south] = placePins([pin(-500, 900, 'Zurich'), pin(-200, 1200, 'Sofia')], PHONE)
    expect(north.box.y).toBeLessThan(south.box.y)
    const [west, east] = placePins([pin(100, -900, 'Oslo'), pin(110, -300, 'Rome')], PHONE)
    expect(west.box.x).toBeLessThan(east.box.x)
  })

  it.each([
    ['side by side', 223, 214, 237, 194],
    ['under the search bar', 200, 110, 206, 112],
    ['above the controls', 200, 610, 206, 612],
    ['at the left edge', 3, 300, 5, 310],
  ])('keeps two close cards apart, %s', (_, ax, ay, bx, by) => {
    const pins = [pin(ax, ay, 'Zurich'), pin(bx, by, 'Berlin')]
    const [a, b] = placePins(pins, PHONE)
    expect(intersects(a.box, b.box)).toBe(false)
    expect(distance(pins[0], a.box)).toBeLessThanOrEqual(13)
    expect(distance(pins[1], b.box)).toBeLessThanOrEqual(13)
  })
})

describe('placeOpen', () => {
  const box = (x: number, y: number): Box => ({ x, y, w: 70, h: 46 })

  it('opens above its dot when nothing is there', () => {
    expect(placeOpen({ x: 200, y: 400 }, [], PHONE)).toMatchObject({ side: 'above', align: 'center' })
  })

  it.each([
    ['above', [box(165, 330)]],
    ['above and below', [box(130, 330), box(130, 420)]],
    ['above to the left', [box(130, 330)]],
  ])('opens clear of a card %s', (_, taken) => {
    const { open } = placeOpen({ x: 200, y: 400 }, taken, { ...PHONE, width: 700 })
    expect(taken.some((t) => intersects(open, t))).toBe(false)
  })
})

describe('panToShow', () => {
  it('leaves the map alone when both places are in view', () => {
    expect(panToShow({ x: 208, y: 380 }, { x: 301, y: 284 }, PHONE)).toEqual({ x: 0, y: 0 })
  })

  it('does not push one out to make more room for the other', () => {
    expect(panToShow({ x: 385, y: 380 }, { x: 5, y: 284 }, PHONE)).toEqual({ x: 0, y: 0 })
  })

  it('centers the two when they fit', () => {
    const by = panToShow({ x: -42, y: 240 }, { x: 196, y: 198 }, PHONE)
    expect(by).toEqual({ x: 119.5, y: 0 })
  })

  it('shows the target when they do not', () => {
    const by = panToShow({ x: -194, y: 274 }, { x: 573, y: 244 }, PHONE)
    expect(573 + by.x).toBe(196.5)
  })
})
