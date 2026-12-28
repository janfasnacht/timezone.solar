import { describe, it, expect } from 'vitest'
import { getEntityBySlug } from '../src/engine/entities'
import { TOP_CITIES } from './lib/landing-cities'

describe('sitemap landing pages', () => {
  it('only names cities the app can serve', () => {
    expect(TOP_CITIES.filter((slug) => getEntityBySlug(slug)?.kind !== 'city')).toEqual([])
  })
})
