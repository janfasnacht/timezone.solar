/**
 * Regenerates the zones of each country from the pinned sources.
 *
 * Usage: npm run countries:generate
 */

import { writeFileSync } from 'node:fs'
import { generateCountryZones, OUTPUT_FILE } from './lib/country-zones'

writeFileSync(OUTPUT_FILE, generateCountryZones().text)
console.log(`Wrote ${OUTPUT_FILE}`)
