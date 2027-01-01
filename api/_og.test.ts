import { describe, it, expect, vi, beforeAll } from 'vitest'

// Mock fs and @vercel/og before importing the module — og.tsx reads fonts at module scope
vi.mock('node:fs', () => ({
  readFileSync: vi.fn(() => Buffer.from('mock-font-data')),
}))

vi.mock('@vercel/og', () => ({
  ImageResponse: class MockImageResponse {
    element: unknown
    options: unknown
    constructor(element: unknown, options: unknown) {
      this.element = element
      this.options = options
    }
  },
}))

let runConversion: typeof import('./_og')['runConversion']
let runCanonicalConversion: typeof import('./_og')['runCanonicalConversion']

beforeAll(async () => {
  const mod = await import('./_og')
  runConversion = mod.runConversion
  runCanonicalConversion = mod.runCanonicalConversion
})

describe('runConversion', () => {
  describe('basic queries', () => {
    it('converts "3pm NYC to London" successfully', () => {
      const result = runConversion('3pm NYC to London')
      expect(result).not.toBeNull()
      expect(result!.source.city).toMatch(/New York/i)
      expect(result!.target.city).toMatch(/London/i)
    })

    it('returns null for unparseable query', () => {
      expect(runConversion('asdfghjkl')).toBeNull()
    })

    it('returns null for unresolvable target', () => {
      expect(runConversion('3pm NYC to Xyzzyplugh')).toBeNull()
    })
  })

  it('starts from UTC when the query names no source', () => {
    expect(runConversion('in 2 hours in London')!.source.iana).toBe('UTC')
  })

  it('answers in UTC for a time in one place', () => {
    const { source, target } = runConversion('3pm in Tokyo')!
    expect([source.iana, target.iana]).toEqual(['Asia/Tokyo', 'UTC'])
  })

  it('has no answer where the page shows an error', () => {
    expect(runConversion('3pm London to Xyzzyx')).toBeNull()
    expect(runConversion('friday 14 march 2027 3pm London')).toBeNull()
  })

  describe('passthrough', () => {
    it('handles date modifiers', () => {
      const result = runConversion('tomorrow 3pm NYC to London')
      expect(result).not.toBeNull()
    })

    it('handles relative time queries', () => {
      const result = runConversion('in 2 hours in London')
      expect(result).not.toBeNull()
    })
  })
})

describe('runCanonicalConversion', () => {
  it('draws the calendar date the link names', () => {
    const result = runCanonicalConversion('london', 'new-york', '19:00', '2031-03-14')
    expect(result!.sourceDateTime).toMatch(/^2031-03-14T19:00/)
  })
})
