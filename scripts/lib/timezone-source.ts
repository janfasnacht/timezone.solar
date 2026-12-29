/**
 * What the pinned sources say about zones: the boundary map (`geo-tz`) for a
 * point, the timezone database's `zone.tab` for a country. We never decide what
 * time a place keeps; see "Where a zone comes from" in vendor/README.md.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DateTime } from 'luxon'
import { find } from 'geo-tz/all'

export type FindZones = (lat: number, lng: number) => string[]

/** Several where the map records that several are in use, as in Xinjiang. */
export const zonesAt: FindZones = find

export const ZONE_TAB = join(import.meta.dirname, '..', '..', 'vendor', 'zone.tab')

interface ZoneRecord {
  code: string
  zone: string
  /** Of the place the zone is named after. */
  lat: number
  lng: number
  comment: string
}

/** `+513030-0000731`, degrees and minutes with or without seconds. */
function parseCoordinate(text: string): number {
  const digits = text.slice(1)
  const degrees = digits.length % 2 === 0 ? 2 : 3
  const [d, m, s] = [digits.slice(0, degrees), digits.slice(degrees, degrees + 2), digits.slice(degrees + 2)].map(Number)
  return (text[0] === '-' ? -1 : 1) * (d + m / 60 + s / 3600)
}

export function zoneRecords(text: string = readFileSync(ZONE_TAB, 'utf8')): ZoneRecord[] {
  return text.split('\n').filter((line) => line && !line.startsWith('#')).map((line) => {
    const [code, position, zone, comment = ''] = line.split('\t')
    const [lat, lng] = position.match(/[+-]\d+/g)!.map(parseCoordinate)
    return { code, zone, lat, lng, comment }
  })
}

/** ISO country code → its zones, in the order the database lists them. */
export function zonesByCountry(text?: string): Map<string, string[]> {
  const zones = new Map<string, string[]>()
  for (const { code, zone } of zoneRecords(text)) zones.set(code, [...(zones.get(code) ?? []), zone])
  return zones
}

/** Weekly, because neighbors can change their clocks a week apart. */
const SAMPLES = Array.from({ length: 52 }, (_, week) =>
  DateTime.fromISO('2027-01-01T12:00Z').plus({ weeks: week }),
)

const clocks = new Map<string, string>()

/** Equal for two zones exactly when they agree all year. */
export function clockOf(zone: string): string {
  let clock = clocks.get(zone)
  if (clock === undefined) {
    if (!SAMPLES[0].setZone(zone).isValid) throw new Error(`This Node does not know the zone ${zone}; update Node`)
    clock = SAMPLES.map((at) => at.setZone(zone).offset).join()
    clocks.set(zone, clock)
  }
  return clock
}
