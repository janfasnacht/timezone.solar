import { m, useReducedMotion } from 'motion/react'
import type { Entity } from '@/engine/entities'
import { RollingTime } from '@/components/ui/RollingTime'
import { placeLabel } from '@/engine/place-label'
import { placeOfDot } from '@/engine/place-link'
import { zoneClock } from '@/lib/zoneClock'
import type { HomeCity } from '@/lib/preferences'
import { CARD_GAP, CARD_MARGIN, CARD_MAX_WIDTH, TOP_SAFE_PX, type Side } from './cardPlacement'

/** `compact` is the resting label on the source and target; `full` is any card being pointed at. */
export type CardSize = 'compact' | 'full'

interface EntityCardProps {
  entity: Entity
  /** The dot's position, in container pixels. */
  x: number
  y: number
  containerWidth: number
  containerHeight: number
  /** Which side of the dot it hangs on. See cardPlacement.ts. */
  side: Side
  /** How much larger it is drawn on a large screen. See `sizeStep`. */
  step: number
  size: CardSize
  now: Date
  use24h: boolean
  homeCity: HomeCity | null
  /** The conversion's time, for the source and target. Absent for any other dot. */
  pinnedTime?: string
  /** Keeps the dot lit while the cursor is on the card. */
  onHoverChange?: (hovered: boolean) => void
  /** The card lies over its dot, so it takes the dot's clicks. Absent for a place already asked about. */
  onClick?: () => void
}

/**
 * The card on the map, at both sizes. It hangs from its dot and slides along it
 * at the edge of the screen, by a transform that knows the card's real size, so
 * the `full` one covers the `compact` one of the same dot. The gap is padding on
 * the wrapper, so there is no dead space between dot and card.
 */
export function EntityCard({
  entity,
  x,
  y,
  containerWidth,
  containerHeight,
  side,
  step,
  size,
  now,
  use24h,
  homeCity,
  pinnedTime,
  onHoverChange,
  onClick,
}: EntityCardProps) {
  const reduceMotion = useReducedMotion()
  const clock = zoneClock(entity.iana, now, use24h, {
    iana: homeCity?.iana ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    name: homeCity?.city ?? 'you',
  })
  if (!clock) return null

  const isFull = size === 'full'
  const isAirport = entity.kind === 'airport'

  // An airport's code says neither where it is nor what it serves, so it names
  // its city too. Compact has room for the name and nothing else.
  const place = placeOfDot(entity)
  const title = isFull ? placeLabel({ ...place, city: place.displayName }) : entity.displayName
  const time = isFull ? clock.time : pinnedTime ?? clock.time

  // Percentages in a translate are of the card itself, whatever its text made it.
  const lastX = `calc(${containerWidth - CARD_MARGIN}px - 100%)`
  const lastY = `calc(${containerHeight - 8}px - 100%)`
  const centeredX = `clamp(${CARD_MARGIN}px, calc(${x}px - 50%), ${lastX})`
  const centeredY = `clamp(${TOP_SAFE_PX}px, calc(${y}px - 50%), ${lastY})`
  const shift = {
    above: { x: centeredX, y: `max(${TOP_SAFE_PX}px, calc(${y}px - 100%))`, gap: 'paddingBottom' },
    below: { x: centeredX, y: `min(${y}px, ${lastY})`, gap: 'paddingTop' },
    left: { x: `max(${CARD_MARGIN}px, calc(${x}px - 100%))`, y: centeredY, gap: 'paddingRight' },
    right: { x: `min(${x}px, ${lastX})`, y: centeredY, gap: 'paddingLeft' },
  }[side]

  return (
    <m.div
      data-keeps-hover
      className={`absolute top-0 left-0 z-30 flex justify-center ${isFull ? '' : 'map-fade'} ${onHoverChange ? 'pointer-events-auto' : 'pointer-events-none'} ${onClick ? 'cursor-pointer' : ''}`}
      initial={isFull ? { opacity: 0 } : false}
      animate={{ opacity: 1, pointerEvents: 'auto' }}
      // On its way out a card must not catch the pointer and open itself again.
      exit={{ opacity: 0, pointerEvents: 'none' }}
      transition={{ duration: reduceMotion ? 0 : 0.15 }}
      onMouseEnter={() => onHoverChange?.(true)}
      onMouseLeave={() => onHoverChange?.(false)}
      onClick={onClick}
      style={{
        transform: `translate(${shift.x}, ${shift.y})`,
        [shift.gap]: CARD_GAP,
      }}
    >
      <div
        className={`rounded-lg border border-border bg-surface/90 backdrop-blur-sm ${
          isFull ? 'px-2.5 py-1.5 shadow-lg' : 'px-2 py-1 shadow-sm'
        }`}
        style={{ maxWidth: CARD_MAX_WIDTH, zoom: step }}
      >
        <div
          className={`truncate font-serif font-medium text-accent ${isFull ? 'text-xs' : 'text-[0.7rem]'}`}
        >
          {title}
        </div>
        <div className="flex items-baseline gap-2">
          <span
            className={`font-mono font-medium leading-tight text-foreground ${isFull ? 'text-base' : 'text-sm'}`}
          >
            <RollingTime time={time} at={now.getTime()} />
          </span>
          {isFull && (
            <span className="font-mono text-[0.65rem] text-muted-foreground">{clock.utc}</span>
          )}
        </div>
        {isFull && isAirport && (
          <div className="truncate text-[0.7rem] leading-snug text-foreground/70">
            {entity.airportName}
          </div>
        )}
        {isFull && clock.offset && (
          <div className="truncate text-[0.7rem] text-muted-foreground">{clock.offset}</div>
        )}
      </div>
    </m.div>
  )
}
