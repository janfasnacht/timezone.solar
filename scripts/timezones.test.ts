import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'
import { geonamesDisagrees, missingTimes, wrongClocks } from './lib/timezone-checks'

const known = JSON.parse(
  readFileSync(join(import.meta.dirname, '..', 'vendor', 'known-differences.json'), 'utf8'),
) as { wrongClocks: string[]; geonamesDisagrees: string[]; missingTimes: string[] }

/**
 * A new difference fails, and so does a listed one that is gone. Listing one
 * records that the sources disagree; it never changes a zone.
 */
describe('our places against the timezone sources', () => {
  it('gives every place the clock the boundary map gives it', () => {
    expect(wrongClocks().sort()).toEqual([...known.wrongClocks].sort())
  })

  it('differs from GeoNames only where we know it does', () => {
    expect(geonamesDisagrees().sort()).toEqual([...known.geonamesDisagrees].sort())
  })

  it('has a city on every time a country keeps', () => {
    expect(missingTimes().sort()).toEqual([...known.missingTimes].sort())
  })

  it('notices a place on its neighbor’s time', () => {
    const elPaso = { name: 'El Paso', lat: 31.78, lng: -106.51, source: 'test' }
    expect(wrongClocks(undefined, [{ ...elPaso, zone: 'America/Denver' }])).toEqual([])
    expect(wrongClocks(undefined, [{ ...elPaso, zone: 'America/Chicago' }])).toHaveLength(1)
  })
})
