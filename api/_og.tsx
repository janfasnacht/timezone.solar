/** @jsxImportSource react */
import { ImageResponse } from '@vercel/og'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { loadPlacesFor, readQuery } from '../src/engine/read-query'
import { resolveLocation } from '../src/engine/resolver'
import { setPieceReader } from '../src/engine/city-table'
import { convert, dayMismatch } from '../src/engine/converter'
import { loadLinkParts, resolveLinkPart } from '../src/engine/place-link'
import { placeLabel } from '../src/engine/place-label'
import { parseDateModifier } from '../src/lib/canonicalUrl'
import type { ConversionResult, ConversionIntent, LocationRef } from '../src/engine/types'

export const config = { runtime: 'nodejs', maxDuration: 10 }

const fraunces = readFileSync(join(process.cwd(), 'api/fonts/Fraunces-SemiBold.woff'))
const instrumentSans = readFileSync(join(process.cwd(), 'api/fonts/InstrumentSans-Regular.woff'))
const instrumentSansSB = readFileSync(join(process.cwd(), 'api/fonts/InstrumentSans-SemiBold.woff'))

/**
 * Every piece of the city table in one file: a line of JSON that says where each
 * one lies, then the pieces. Written by `scripts/write-pieces.ts`.
 */
let pieces: { file: Buffer; start: number; at: Record<string, [offset: number, length: number]> } | null = null

setPieceReader(async (piece) => {
  if (!pieces) {
    const file = readFileSync(join(process.cwd(), 'api/places.bin'))
    const start = file.indexOf('\n') + 1
    pieces = { file, start, at: JSON.parse(file.subarray(0, start).toString()) }
  }
  const [offset, length] = pieces.at[piece]
  return gunzipSync(pieces.file.subarray(pieces.start + offset, pieces.start + offset + length)).toString()
})

export function runCanonicalConversion(from: string, to: string, t: string, d?: string): ConversionResult | null {
  const timeMatch = t.match(/^(\d{1,2}):(\d{2})$/)
  if (!timeMatch) return null
  const hour = parseInt(timeMatch[1], 10)
  const minute = parseInt(timeMatch[2], 10)
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null

  const source = resolveLinkPart(from)
  const target = resolveLinkPart(to)
  if (!source || !target) return null
  const dateModifier = d ? parseDateModifier(d) : null

  const intent: ConversionIntent = {
    source,
    target,
    time: { type: 'absolute', hour, minute },
    dateModifier,
  }
  const result = convert(intent)
  return dayMismatch(result) ? null : result
}

export function runConversion(q: string): ConversionResult | null {
  const { parsed } = readQuery(q)
  if (!parsed) return null

  // Nobody knows where the reader of a preview is.
  const utc: LocationRef = { iana: 'UTC', displayName: 'UTC', kind: 'timezone', resolveMethod: 'abbreviation' }
  const placeOf = (name: string | null) => (name === null ? utc : resolveLocation(name)?.primary)
  const source = placeOf(parsed.sourceLocation)
  const target = placeOf(parsed.targetLocation)
  if (!source || !target) return null

  const result = convert({ source, target, time: parsed.time, dateModifier: parsed.dateModifier })
  return dayMismatch(result, parsed.weekday) ? null : result
}

function BrandedCard() {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        width: '100%',
        height: '100%',
        backgroundColor: '#110f0c',
        padding: '60px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '24px' }}>
        <div
          style={{
            width: '20px',
            height: '20px',
            borderRadius: '50%',
            backgroundColor: '#f4a636',
          }}
        />
        <span
          style={{
            fontFamily: 'Fraunces',
            fontSize: '48px',
            color: '#f4a636',
          }}
        >
          timezone.solar
        </span>
      </div>
      <span
        style={{
          fontFamily: 'Instrument Sans',
          fontSize: '28px',
          color: '#8a7f6f',
        }}
      >
        Convert times between cities instantly
      </span>
    </div>
  )
}

function ResultCard({ result }: { result: ConversionResult }) {
  const { source, target, offsetDifference, dayBoundary } = result
  const isNotSameDay = dayBoundary !== 'same day'

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        width: '100%',
        height: '100%',
        backgroundColor: '#110f0c',
        padding: '60px',
      }}
    >
      {/* Source row */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <span
          style={{
            fontFamily: 'Instrument Sans',
            fontSize: '26px',
            color: '#8a7f6f',
          }}
        >
          {placeLabel(source)}
        </span>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
          <span
            style={{
              fontFamily: 'Instrument Sans SB',
              fontSize: '36px',
              color: '#e8e0d4',
            }}
          >
            {source.formattedTime12}
          </span>
          <span
            style={{
              fontFamily: 'Instrument Sans',
              fontSize: '18px',
              color: '#8a7f6f',
            }}
          >
            {source.abbreviation}
          </span>
        </div>
      </div>

      {/* Gradient divider */}
      <div
        style={{
          display: 'flex',
          width: '100%',
          height: '1px',
          background: 'linear-gradient(to right, transparent, #3a342a, transparent)',
          margin: '10px 0',
        }}
      />

      {/* Target section */}
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <span
          style={{
            fontFamily: 'Instrument Sans',
            fontSize: '26px',
            color: '#8a7f6f',
            marginBottom: '8px',
          }}
        >
          {placeLabel(target)}
        </span>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '12px' }}>
          <span
            style={{
              fontFamily: 'Fraunces',
              fontSize: '120px',
              color: '#f4a636',
              lineHeight: '1',
              letterSpacing: '-0.03em',
            }}
          >
            {target.formattedTime12}
          </span>
        </div>
        <span
          style={{
            fontFamily: 'Instrument Sans',
            fontSize: '20px',
            color: '#8a7f6f',
            marginTop: '8px',
          }}
        >
          {target.abbreviation} · UTC{target.offsetFromUTC}
        </span>

        {/* Chips */}
        <div style={{ display: 'flex', gap: '12px', marginTop: '24px' }}>
          <span
            style={{
              fontFamily: 'Instrument Sans',
              fontSize: '18px',
              color: '#f4a636',
              border: '1px solid rgba(244, 166, 54, 0.3)',
              backgroundColor: 'rgba(244, 166, 54, 0.08)',
              borderRadius: '6px',
              padding: '6px 14px',
            }}
          >
            {offsetDifference}
          </span>
          {isNotSameDay && (
            <span
              style={{
                fontFamily: 'Instrument Sans',
                fontSize: '18px',
                color: '#f4a636',
                border: '1px solid rgba(244, 166, 54, 0.3)',
                backgroundColor: 'rgba(244, 166, 54, 0.08)',
                borderRadius: '6px',
                padding: '6px 14px',
              }}
            >
              {dayBoundary}
            </span>
          )}
        </div>
      </div>

      {/* Branding */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '10px' }}>
        <div
          style={{
            width: '12px',
            height: '12px',
            borderRadius: '50%',
            backgroundColor: '#f4a636',
          }}
        />
        <span
          style={{
            fontFamily: 'Instrument Sans',
            fontSize: '20px',
            color: '#8a7f6f',
          }}
        >
          timezone.solar
        </span>
      </div>
    </div>
  )
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default async function handler(req: any, res: any) {
  const from = req.query?.from as string | undefined
  const to = req.query?.to as string | undefined
  const t = req.query?.t as string | undefined
  const d = req.query?.d as string | undefined
  const q = (req.query?.q as string) ?? ''

  let result: ConversionResult | null = null
  if (from && to && t) {
    await loadLinkParts([from, to])
    result = runCanonicalConversion(from, to, t, d)
  } else if (q) {
    // The card must name the place the page does.
    await loadPlacesFor(q)
    result = runConversion(q)
  }

  const element = result ? <ResultCard result={result} /> : <BrandedCard />

  const imageResponse = new ImageResponse(element, {
    width: 1200,
    height: 630,
    fonts: [
      { name: 'Fraunces', data: fraunces, style: 'normal' as const, weight: 600 as const },
      { name: 'Instrument Sans', data: instrumentSans, style: 'normal' as const, weight: 400 as const },
      { name: 'Instrument Sans SB', data: instrumentSansSB, style: 'normal' as const, weight: 600 as const },
    ],
  })

  const buffer = Buffer.from(await imageResponse.arrayBuffer())
  res.setHeader('Content-Type', 'image/png')
  res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800')
  res.end(buffer)
}
