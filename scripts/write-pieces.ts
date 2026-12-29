/**
 * Writes the pieces of the city table where a build needs them: one file each
 * for browsers, and all of them in one file for the social-image function.
 *
 * Usage: part of `npm run build`
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { PIECES_VERSION } from '../src/engine/city-data.generated'
import { buildCityData, piecesVersion } from './lib/city-table'

if (piecesVersion() !== PIECES_VERSION) throw new Error('The bundled city table is out of date: npm run cities:generate')

const root = join(import.meta.dirname, '..')
const dir = join(root, 'dist', 'assets', 'places', PIECES_VERSION)
mkdirSync(dir, { recursive: true })

const at: Record<string, [offset: number, length: number]> = {}
const zipped: Buffer[] = []
let offset = 0
for (const [piece, text] of buildCityData().pieces) {
  writeFileSync(join(dir, `${piece}.txt`), text)
  const buffer = gzipSync(text)
  at[piece] = [offset, buffer.length]
  offset += buffer.length
  zipped.push(buffer)
}
writeFileSync(join(root, 'api', 'places.bin'), Buffer.concat([Buffer.from(`${JSON.stringify(at)}\n`), ...zipped]))
console.log(`✓ ${zipped.length} pieces of the city table written`)
