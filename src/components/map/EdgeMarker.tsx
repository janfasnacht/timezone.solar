import { Button } from '@/components/ui/Button'
import { ArrowRight } from 'lucide-react'
import { RollingTime } from '@/components/ui/RollingTime'
import type { Box } from '@/engine/map-density'

interface EdgeMarkerProps {
  name: string
  time: string
  /** The moment shown, in milliseconds. */
  at: number
  box: Box
  /** How much larger it is drawn on a large screen. The box includes it. */
  step: number
  /** Where the place lies, in degrees clockwise from the right. */
  angle: number
  onClick: () => void
}

/** Stands in for the card of a place out of view: which way it is, and a way there. */
export function EdgeMarker({ name, time, at, box, step, angle, onClick }: EdgeMarkerProps) {
  const pointsLeft = Math.abs(angle) > 90
  return (
    <Button
      onClick={onClick}
      aria-label={`Show ${name} on the map`}
      className={`map-fade absolute top-0 left-0 z-30 flex items-center justify-between gap-2 rounded-full border border-border bg-surface/90 px-3 text-left backdrop-blur-sm transition-colors hover:border-accent-border ${
        pointsLeft ? '' : 'flex-row-reverse'
      }`}
      style={{
        zoom: step,
        width: box.w / step,
        height: box.h / step,
        transform: `translate(${box.x / step}px, ${box.y / step}px)`,
      }}
    >
      <ArrowRight size={14} className="shrink-0 text-accent" style={{ transform: `rotate(${angle}deg)` }} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[0.7rem] leading-tight text-muted-foreground">{name}</span>
        <span className="block font-mono text-xs leading-tight font-medium text-foreground"><RollingTime time={time} at={at} /></span>
      </span>
    </Button>
  )
}
