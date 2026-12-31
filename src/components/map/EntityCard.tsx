import { m, useReducedMotion } from 'motion/react'
import type { Entity } from '@/engine/entities'
import { RollingTime } from '@/components/ui/RollingTime'
import { placeLabel } from '@/engine/place-label'
import { placeOfDot } from '@/engine/place-link'
import { zoneClock } from '@/lib/zoneClock'
import type { HomeCity } from '@/lib/preferences'
import { CARD_CORNER, CARD_GAP, CARD_MARGIN, CARD_MAX_WIDTH, TOP_SAFE_PX, type Align, type Side } from './cardPlacement'

interface EntityCardProps {
  entity: Entity
  /** The dot's position, in container pixels. */
  x: number
  y: number
  containerWidth: number
  containerHeight: number
  /** Which side of the dot it hangs on. See cardPlacement.ts. */
  side: Side
  align?: Align
  /** How much larger it is drawn on a large screen. See `sizeStep`. */
  step: number
  /** The source and target rest at name and time. Any card being pointed at says it all. */
  expanded: boolean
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

/** Text that a card makes room for as it grows, and gives up again. */
function Reveal({ open, axis = 'x', className = '', children }: { open: boolean; axis?: 'x' | 'xy'; className?: string; children: React.ReactNode }) {
  return (
    <span className="map-reveal" data-open={open || undefined} data-axis={axis}>
      <span className={className}>{children}</span>
    </span>
  )
}

/**
 * The card on the map. It hangs from its dot and slides along it at the edge of
 * the screen, by a transform that knows the card's real size, so it stays on its
 * dot while it grows. The gap is padding on the wrapper, so there is no dead
 * space between dot and card.
 */
export function EntityCard({
  entity,
  x,
  y,
  containerWidth,
  containerHeight,
  side,
  align = 'center',
  step,
  expanded,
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

  // The source and target are there from the start; any other card comes and goes.
  const isPinned = pinnedTime !== undefined
  // An airport's code says neither where it is nor what it serves, so in full it
  // names its city too.
  const name = entity.displayName
  const place = placeOfDot(entity)
  const where = placeLabel({ ...place, city: place.displayName }).slice(name.length)

  // Percentages in a translate are of the card itself, whatever its text made it.
  const lastX = `calc(${containerWidth - CARD_MARGIN}px - 100%)`
  const lastY = `calc(${containerHeight - 8}px - 100%)`
  const before = { center: '50%', start: `${CARD_CORNER}px`, end: `(100% - ${CARD_CORNER}px)` }[align]
  const alignedX = `clamp(${CARD_MARGIN}px, calc(${x}px - ${before}), ${lastX})`
  const alignedY = `clamp(${TOP_SAFE_PX}px, calc(${y}px - ${before}), ${lastY})`
  const shift = {
    above: { x: alignedX, y: `max(${TOP_SAFE_PX}px, calc(${y}px - 100%))`, gap: 'paddingBottom' },
    below: { x: alignedX, y: `min(${y}px, ${lastY})`, gap: 'paddingTop' },
    left: { x: `max(${CARD_MARGIN}px, calc(${x}px - 100%))`, y: alignedY, gap: 'paddingRight' },
    right: { x: `min(${x}px, ${lastX})`, y: alignedY, gap: 'paddingLeft' },
  }[side]

  return (
    <m.div
      data-keeps-hover
      className={`absolute top-0 left-0 z-30 flex justify-center ${isPinned ? 'map-fade' : ''} ${onHoverChange ? 'pointer-events-auto' : 'pointer-events-none'} ${onClick ? 'cursor-pointer' : ''}`}
      initial={isPinned ? false : { opacity: 0 }}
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
        className={`map-card rounded-lg border border-border bg-surface/90 whitespace-nowrap backdrop-blur-sm ${
          expanded ? 'px-2.5 py-1.5 shadow-lg' : 'px-2 py-1 shadow-sm'
        }`}
        style={{ maxWidth: CARD_MAX_WIDTH, zoom: step }}
      >
        <div className={`map-card flex font-serif font-medium text-accent ${expanded ? 'text-xs' : 'text-[0.7rem]'}`}>
          <span className="max-w-full shrink-0 truncate">{name}</span>
          <Reveal open={expanded} className="whitespace-pre">
            {where}
          </Reveal>
        </div>
        <div className="flex items-baseline">
          <span
            className={`map-card font-mono leading-tight font-medium text-foreground ${expanded ? 'text-base' : 'text-sm'}`}
          >
            <RollingTime time={pinnedTime ?? clock.time} at={now.getTime()} />
          </span>
          <Reveal open={expanded} className="pl-2 font-mono text-[0.65rem] text-muted-foreground">
            {clock.utc}
          </Reveal>
        </div>
        {entity.kind === 'airport' && (
          <Reveal open={expanded} axis="xy" className="text-[0.7rem] leading-snug text-foreground/70">
            {entity.airportName}
          </Reveal>
        )}
        {clock.offset && (
          <Reveal open={expanded} axis="xy" className="text-[0.7rem] text-muted-foreground">
            {clock.offset}
          </Reveal>
        )}
      </div>
    </m.div>
  )
}
