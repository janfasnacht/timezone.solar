import { DateTime } from 'luxon'

/** The first minute after the difference between two zones moves, somewhere between two moments. */
function changeBetween(before: DateTime, after: DateTime, difference: (at: DateTime) => number): DateTime {
  const old = difference(before)
  let same = 0
  let changed = Math.ceil(after.diff(before, 'minutes').minutes)
  while (changed - same > 1) {
    const middle = Math.floor((same + changed) / 2)
    if (difference(before.plus({ minutes: middle })) === old) same = middle
    else changed = middle
  }
  return before.plus({ minutes: changed })
}

export function getDstWarning(
  sourceIana: string,
  targetIana: string,
  referenceDate: DateTime,
): string | null {
  const difference = (at: DateTime) => at.setZone(targetIana).offset - at.setZone(sourceIana).offset
  const currentOffset = difference(referenceDate)

  for (let day = 1; day <= 14; day++) {
    const future = referenceDate.plus({ days: day })
    const futureOffset = difference(future)

    if (futureOffset !== currentOffset) {
      // Determine which zone changed
      const sourceChanged = future.setZone(sourceIana).offset !== referenceDate.setZone(sourceIana).offset
      const targetChanged = future.setZone(targetIana).offset !== referenceDate.setZone(targetIana).offset

      // The day it is where the clocks change, not where the browser is.
      const change = changeBetween(referenceDate.plus({ days: day - 1 }), future, difference)
      const dateStr = change.setZone(sourceChanged ? sourceIana : targetIana).toFormat('MMMM d')
      const newDiffMinutes = futureOffset
      const sign = newDiffMinutes >= 0 ? '+' : '-'
      const absDiff = Math.abs(newDiffMinutes)
      const hours = Math.floor(absDiff / 60)
      const minutes = absDiff % 60
      const offsetStr = minutes === 0 ? `${sign}${hours}h` : `${sign}${hours}h ${minutes}m`

      let zone = ''
      if (sourceChanged && targetChanged) {
        zone = 'both locations'
      } else if (sourceChanged) {
        zone = referenceDate.setZone(sourceIana).toFormat('ZZZZ')
      } else if (targetChanged) {
        zone = referenceDate.setZone(targetIana).toFormat('ZZZZ')
      }

      return `Clocks change ${dateStr}${zone ? ` in ${zone}` : ''} \u2014 offset becomes ${offsetStr}`
    }
  }

  return null
}
