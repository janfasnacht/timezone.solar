import { describe, it, expect } from 'vitest'
import { dotCounter, placeName, type Dot } from './namePlacement'

const VIEW = { x: 0, y: 0, w: 400, h: 300 }
const cairo: Dot = { x: 200, y: 150, r: 4 }

const place = (dot: Dot, others: Dot[] = [], blocked: { x: number; y: number; w: number; h: number }[] = []) => {
  const count = dotCounter([dot, ...others], 32)
  return placeName(dot, { width: 40, font: 12, gap: 4, view: VIEW, blocked, countTouched: (box) => count(box, dot) })
}

describe('placeName', () => {
  it('starts to the right, clear of its own dot', () => {
    expect(place(cairo)).toMatchObject({ anchor: 'start', x: 208 })
  })

  it('takes the other side when a dot is in the way, even one that only reaches in', () => {
    expect(place(cairo, [{ x: 220, y: 150, r: 4 }])).toMatchObject({ anchor: 'end', x: 192 })
    // Its center is 3 past the end of the name.
    expect(place(cairo, [{ x: 251, y: 150, r: 4 }])).toMatchObject({ anchor: 'end' })
    expect(place(cairo, [{ x: 253, y: 150, r: 4 }])).toMatchObject({ anchor: 'start' })
  })

  it('goes above, then below, when both sides are taken', () => {
    const sides = [{ x: 220, y: 150, r: 4 }, { x: 180, y: 150, r: 4 }]
    const above = place(cairo, sides)!
    expect(above.anchor).toBe('middle')
    expect(above.y).toBeLessThan(cairo.y - cairo.r)
    const below = place(cairo, [...sides, { x: 200, y: 137, r: 4 }])!
    expect(below.anchor).toBe('middle')
    expect(below.box.y).toBeGreaterThan(cairo.y + cairo.r)
  })

  it('stays inside the view and out from under cards', () => {
    expect(place({ x: 390, y: 150, r: 4 })).toMatchObject({ anchor: 'end' })
    expect(place(cairo, [], [{ x: 205, y: 100, w: 60, h: 100 }])).toMatchObject({ anchor: 'end' })
    expect(place(cairo, [], [{ x: 0, y: 0, w: 400, h: 300 }])).toBeNull()
  })

  it('keeps a name in a crowd, where it covers least', () => {
    const crowd: Dot[] = []
    for (let x = 140; x <= 260; x += 12) for (let y = 114; y <= 186; y += 12) crowd.push({ x, y, r: 4 })
    const count = dotCounter(crowd, 32)
    const name = place(cairo, crowd.filter((d) => d.x > 200 || Math.abs(d.y - 150) > 6))!
    expect(name).toMatchObject({ anchor: 'end' })
    expect(count(name.box)).toBeGreaterThan(0)
  })
})
