import { useLayoutEffect, useRef } from 'react'
import { useReducedMotion } from 'motion/react'

const ROLL_MS = 180

/** Hour, minutes and AM or PM, which change on their own. */
const partsOf = (time: string) => time.match(/^\d+|:\d+|\s*[AP]M$/gi) ?? [time]

interface RollingTimeProps {
  /** As written: `14:30`, `2:30 PM`. */
  time: string
  /** The moment it stands for, in milliseconds. Tells later from earlier. */
  at: number
}

/** A time whose changed parts roll in, from below when it moved later. The first one is just there. */
export function RollingTime({ time, at }: RollingTimeProps) {
  const reduceMotion = useReducedMotion()
  const ref = useRef<HTMLSpanElement>(null)
  const shown = useRef({ time, at })

  useLayoutEffect(() => {
    const last = shown.current
    shown.current = { time, at }
    if (last.time === time || reduceMotion) return
    const before = partsOf(last.time)
    const from = at > last.at ? '0.45em' : '-0.45em'
    partsOf(time).forEach((part, i) => {
      if (part === before[i]) return
      ref.current?.children[i].animate([{ transform: `translateY(${from})`, opacity: 0.4 }, { transform: 'none', opacity: 1 }], {
        duration: ROLL_MS,
        easing: 'ease-out',
      })
    })
  }, [time, at, reduceMotion])

  return (
    <span ref={ref} className="whitespace-pre">
      {partsOf(time).map((part, i) => (
        <span key={i} className="inline-block">
          {part}
        </span>
      ))}
    </span>
  )
}
