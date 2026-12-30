import { memo } from 'react'

interface BaseLayersProps {
  frame: { x: number; y: number; w: number; h: number }
  /** One screen pixel in map units, so a coastline stays a line. */
  px: number
  landPath: string
  countriesPath: string
  graticulePath: string
  showGrid: boolean
  showBorders: boolean
}

/**
 * Everything whose geometry is fixed by the projection rather than by the view;
 * only the stroke weights follow the gesture. The timezone bands go between
 * this and the terminator, so the night side is its own component.
 */
export const BaseLayers = memo(function BaseLayers({
  frame,
  px,
  landPath,
  countriesPath,
  graticulePath,
  showGrid,
  showBorders,
}: BaseLayersProps) {
  return (
    <>
      <rect x={frame.x} y={frame.y} width={frame.w} height={frame.h} fill="var(--color-background)" />

      {showGrid && (
        <path
          d={graticulePath}
          fill="none"
          stroke="var(--color-border)"
          strokeWidth={0.65 * px}
          strokeOpacity={0.7}
        />
      )}

      <path
        d={landPath}
        fill="var(--color-muted)"
        stroke="var(--color-border)"
        strokeWidth={0.8 * px}
      />

      {showBorders && (
        <path
          d={countriesPath}
          fill="none"
          stroke="var(--color-muted-foreground)"
          strokeOpacity={0.5}
          strokeWidth={0.5 * px}
          style={{ pointerEvents: 'none' }}
        />
      )}
    </>
  )
})

export const TerminatorLayer = memo(function TerminatorLayer({ d }: { d: string }) {
  return (
    <path
      d={d}
      fill="rgba(0, 0, 0, 0.25)"
      className="dark:fill-[rgba(0,0,0,0.4)]"
      style={{ pointerEvents: 'none' }}
    />
  )
})
