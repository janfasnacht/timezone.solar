import { Minus, Plus } from 'lucide-react'
import { Button, StepButton } from '@/components/ui/Button'
import { Tooltip } from '@/components/ui/Tooltip'

interface MapZoomControlProps {
  zoom: number
  /** Resting zoom, the level the readout returns to. */
  min: number
  onZoom: (delta: number) => void
  onReset: () => void
}

const QUIET = 'text-muted-foreground hover:text-foreground'

/** At rest the read-out only reads out; zoomed in, it is also the way back. */
function ResetOrReadout({ active, children }: { active: boolean; children: React.ReactNode }) {
  return active ? <Tooltip label="Back to the whole world">{children}</Tooltip> : <>{children}</>
}

/**
 * The zoom, and a way to move it a step at a time — the same shape as the time
 * control it sits opposite.
 *
 * The readout is the way back: no separate reset button to appear and shove the
 * stepper sideways mid-click, and nothing dims at the limits, so the pill holds
 * one width and one weight the whole time.
 */
export function MapZoomControl({ zoom, min, onZoom, onReset }: MapZoomControlProps) {
  const atRest = zoom <= min + 0.001

  return (
    <div className="flex h-10 items-center gap-0.5 pointer-coarse:h-11 rounded-full border border-border bg-surface/60 px-1.5 pointer-coarse:gap-0 pointer-coarse:px-0 backdrop-blur-sm">
      <StepButton onClick={() => onZoom(-1)} className={QUIET} aria-label="Zoom out">
        <Minus className="h-4 w-4" />
      </StepButton>
      <ResetOrReadout active={!atRest}>
        <Button
          onClick={onReset}
          aria-label={atRest ? 'Zoom level' : 'Reset zoom'}
          className={`flex h-7 min-w-[2.9rem] pointer-coarse:h-11 items-center justify-center rounded-full px-1 font-mono text-sm leading-none font-medium transition-colors ${
            atRest ? 'text-muted-foreground' : 'text-foreground hover:bg-muted'
          }`}
        >
          {zoom.toFixed(1)}×
        </Button>
      </ResetOrReadout>
      <StepButton onClick={() => onZoom(1)} className={QUIET} aria-label="Zoom in">
        <Plus className="h-4 w-4" />
      </StepButton>
    </div>
  )
}
