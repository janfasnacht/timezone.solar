import { describe, it, expect } from 'vitest'
import { arcPieces } from './arcMotion'

describe('arcPieces', () => {
  it('lays the stretches either side of the date line end to end', () => {
    // 30 long up to the edge, then 10 from the other one.
    const { pieces, midAt } = arcPieces('M970,100L985,100L1000,100M0,100L10,100', { x: 985, y: 100 })
    expect(pieces).toEqual([
      { d: 'M970,100L985,100L1000,100', start: 0, length: 0.75 },
      { d: 'M0,100L10,100', start: 0.75, length: 0.25 },
    ])
    expect(midAt).toBe(0.375)
  })

  it('finds the middle on the second stretch too', () => {
    expect(arcPieces('M990,-5L1000,-5M0,-5L20,-5L30,-5', { x: 20, y: -5 }).midAt).toBe(0.75)
  })
})
