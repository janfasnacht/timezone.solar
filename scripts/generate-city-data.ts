/**
 * Regenerates the bundled city table. Encoding lives in `lib/city-table.ts` so
 * the invariant test can run it without writing.
 *
 * Usage: npm run cities:generate
 */

import { writeFileSync } from 'node:fs'
import { buildCityData, generateCityData, OUTPUT_FILE } from './lib/city-table'

writeFileSync(OUTPUT_FILE, generateCityData().text)
const { head, pieces } = buildCityData()
console.log(`Wrote ${OUTPUT_FILE}: ${head.length} places, ${pieces.size} pieces to load on demand`)
