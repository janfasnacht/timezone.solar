import { useLayoutEffect, useRef } from 'react'
import { useReducedMotion } from 'motion/react'

const ROLL_MS = 180

/** Every digit, and AM or PM, which change on their own. */
const partsOf = (time: string) => time.match(/\s*[AP]M$|./gi) ?? []

/** Counted from the colon, so the 9 of `9:59` is compared with the 0 of `10:00`. */
const fromColon = (parts: string[]) => new Map(parts.map((part, i) => [i - parts.indexOf(':'), part]))

interface RollingTimeProps {
  /** As written: `14:30`, `2:30 PM`. */
  time: string
  /** The moment it stands for, in milliseconds. Tells later from earlier. */
  at: number
}

/** A time whose changed digits roll in, from below when it moved later. The first one is just there. */
export function RollingTime({ time, at }: RollingTimeProps) {
  const reduceMotion = useReducedMotion()
  const ref = useRef<HTMLSpanElement>(null)
  const shown = useRef({ time, at })

  useLayoutEffect(() => {
    const last = shown.current
    shown.current = { time, at }
    if (last.time === time || reduceMotion) return
    const before = fromColon(partsOf(last.time))
    const from = at > last.at ? '0.45em' : '-0.45em'
    ;[...fromColon(partsOf(time))].forEach(([place, part], i) => {
      if (part === before.get(place)) return
      ref.current?.children[i].animate([{ transform: `translateY(${from})`, opacity: 0.4 }, { transform: 'none', opacity: 1 }], {
        duration: ROLL_MS,
        easing: 'ease-out',
      })
    })
  }, [time, at, reduceMotion])

  return (
    <>
      {/* One piece for a screen reader, which would spell the digits out. */}
      <span className="sr-only select-none">{time}</span>
      <span ref={ref} className="whitespace-pre" aria-hidden>
        {partsOf(time).map((part, i) => (
          <span key={i} className="inline-block">
            {part}
          </span>
        ))}
      </span>
    </>
  )
}
