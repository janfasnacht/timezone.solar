/**
 * Reduces GeoNames' daily dump to what we use: every place in `cities1000` and
 * its names. Usual names are those in the languages of its country and in six
 * languages many people search in. Rare ones are the names filed under no
 * language and, for a big city, former names and those in any other language.
 *
 * Usage: npm run geonames:extract -- <directory with the unpacked dump files>
 */

import { createReadStream, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { gzipSync } from 'node:zlib'
import { EXTRACT_FILE, HEAD_MIN_POP } from './lib/geonames'

const WIDELY_SEARCHED = ['en', 'es', 'fr', 'de', 'pt', 'it']
/** Where the language belongs, GeoNames also files codes and links. */
const NOT_A_LANGUAGE = new Set(['link', 'post', 'wkdt', 'iata', 'icao', 'faac', 'unlc', 'abbr', 'phon', 'tcid'])

const dir = process.argv[2]
if (!dir) throw new Error('Name the directory that holds the unpacked GeoNames files')

const records = (file: string) =>
  readFileSync(join(dir, file), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t'))

const countries = records('countryInfo.txt')
const languages = new Map(
  countries.map((f) => [f[0], new Set([...WIDELY_SEARCHED, ...f[15].split(',').map((code) => code.split('-')[0])])]),
)
const regions = new Map(records('admin1CodesASCII.txt').map((f) => [f[0], f[1]]))
const cities = records('cities1000.txt').sort((a, b) => Number(a[0]) - Number(b[0]))

const usual = new Map(cities.map((f) => [f[0], new Set<string>()]))
const rare = new Map(cities.map((f) => [f[0], new Set<string>()]))
const cityOf = new Map(cities.map((f) => [f[0], f]))
for await (const line of createInterface({ input: createReadStream(join(dir, 'alternateNamesV2.txt')) })) {
  const [, id, language, name, , , , historic] = line.split('\t')
  const city = cityOf.get(id)
  // Lookups drop every other script, see `normalize`.
  if (!city || NOT_A_LANGUAGE.has(language) || !/\p{Script=Latin}/u.test(name)) continue
  const isUsual = historic !== '1' && languages.get(city[8])?.has(language)
  if (isUsual || (!language && historic !== '1') || Number(city[14]) >= HEAD_MIN_POP) {
    (isUsual ? usual : rare).get(id)!.add(name.replaceAll('|', ' '))
  }
}

const text = [
  ...countries.map((f) => `#${f[0]}\t${f[1]}\t${f[4]}`),
  ...cities.map((f) => {
    const [id, name, ascii, , lat, lng, , feature, country, , region] = f
    const others = [...usual.get(id)!].filter((n) => n !== name && n !== ascii).sort()
    const more = [...rare.get(id)!].filter((n) => n !== name && n !== ascii && !usual.get(id)!.has(n)).sort()
    return [id, name, ascii, feature, country, regions.get(`${country}.${region}`) ?? '', lat, lng, f[14], f[17], others.join('|'), more.join('|')].join('\t')
  }),
].join('\n')

writeFileSync(EXTRACT_FILE, gzipSync(text, { level: 9 }))
console.log(`${cities.length} places → ${EXTRACT_FILE}`)
