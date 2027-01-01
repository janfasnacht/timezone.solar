import { Button } from '@/components/ui/Button'
import { useMemo } from 'react'
import { ArrowUpDown } from 'lucide-react'
import { DateTime } from 'luxon'
import { PlaceLabel } from '@/components/PlaceLabel'
import { RollingTime } from '@/components/ui/RollingTime'
import { usePreferences } from '@/hooks/usePreferences'
import { getDstWarning } from '@/lib/dstWarning'
import { shortPlaceLabel } from '@/engine/place-label'
import type { ConversionResult } from '@/engine/types'
import type { MatchType } from '@/engine/confidence'

interface ResultCardProps {
  result: ConversionResult
  matchType?: MatchType
  onSwap: () => void
  onChoosePlace: (side: 'source' | 'target', name: string) => void
}

export function ResultCard({ result, matchType, onSwap, onChoosePlace }: ResultCardProps) {
  const { use24h } = usePreferences()
  const { source, target, offsetDifference, dayBoundary } = result
  const timeKey = use24h ? 'formattedTime24' : 'formattedTime12'
  const sourceLabel = shortPlaceLabel(source)
  const targetLabel = shortPlaceLabel(target)

  const targetDate = useMemo(() => {
    const dt = DateTime.fromISO(result.targetDateTime, { setZone: true })
    return dt.isValid ? dt.toFormat('EEE, MMM d') : null
  }, [result.targetDateTime])

  const dstWarning = useMemo(() => {
    const ref = DateTime.fromISO(result.sourceDateTime)
    if (!ref.isValid) return null
    return getDstWarning(source.iana, target.iana, ref)
  }, [source.iana, target.iana, result.sourceDateTime])

  const targetHeroTime = target[timeKey]

  // Split time and period (AM/PM) for the target hero display
  const targetTimeParts = useMemo(() => {
    if (use24h) return { time: targetHeroTime, period: null }
    const match = targetHeroTime.match(/^(.+?)\s*(AM|PM)$/i)
    if (!match) return { time: targetHeroTime, period: null }
    return { time: match[1], period: ' ' + match[2] }
  }, [targetHeroTime, use24h])

  const at = Date.parse(result.sourceDateTime)

  const isNotSameDay = dayBoundary !== 'same day'

  // Highlight style for offset chip and non-same-day chip (per mockup C)
  const highlightChip = 'rounded-[6px] border border-accent-border bg-accent-soft px-[0.6rem] py-[0.3rem] font-mono text-[0.75rem] text-accent'
  const normalChip = 'rounded-[6px] border border-border bg-surface px-[0.6rem] py-[0.3rem] font-mono text-[0.75rem] text-muted-foreground'

  return (
    <div className="relative w-full rounded-2xl border border-border bg-surface">
      {/* Top accent gradient line */}
      <div className="absolute top-0 right-4 left-4 h-px bg-gradient-to-r from-surface via-accent-soft to-surface" />

      <div className="p-5 md:p-[2rem]">
        {/* Source row — two-column baseline */}
        <div className="flex items-baseline justify-between gap-4">
          <PlaceLabel
            place={source}
            location={result.intent.source}
            at={result.sourceDateTime}
            onChoose={(name) => onChoosePlace('source', name)}
          />
          <div className="shrink-0 whitespace-nowrap">
            <span className="text-[1.1rem] md:text-[1.3rem] font-semibold">
              <RollingTime key={sourceLabel} time={source[timeKey]} at={at} />
            </span>
            <span className="ml-1 text-[0.7rem] font-mono font-normal text-muted-foreground">
              {source.abbreviation}
            </span>
          </div>
        </div>

        {/* Divider + Swap — gradient lines per mockup C */}
        <div className="my-3 md:my-[1.2rem] pointer-coarse:my-[1.4rem] flex items-center gap-4">
          <div className="h-px flex-1 bg-gradient-to-r from-surface via-border to-surface" />
          <Button
            onClick={onSwap}
            className="-m-2 flex h-10 w-10 items-center justify-center text-muted-foreground transition-colors hover:text-accent"
            aria-label="Swap source and target"
            title={`Swap — show ${targetLabel} time in ${sourceLabel}`}
          >
            <ArrowUpDown size={15} />
          </Button>
          <div className="h-px flex-1 bg-gradient-to-r from-surface via-border to-surface" />
        </div>

        {/* Target */}
        <div>
          <div className="mb-1">
            <PlaceLabel
              place={target}
              location={result.intent.target}
              at={result.targetDateTime}
              onChoose={(name) => onChoosePlace('target', name)}
            />
          </div>
          <div className="flex items-baseline gap-[0.6rem]">
            <span className="font-serif text-[2.25rem] sm:text-[2.75rem] md:text-[4rem] font-semibold leading-none tracking-[-0.03em] text-accent">
              <RollingTime key={targetLabel} time={targetTimeParts.time} at={at} />
              {targetTimeParts.period && (
                <span className="text-[0.9rem] sm:text-[1rem] md:text-[1.4rem] font-light opacity-70">
                  <RollingTime key={targetLabel} time={targetTimeParts.period} at={at} />
                </span>
              )}
            </span>
          </div>
          <div className="mt-1 text-[0.75rem] font-mono text-muted-foreground">
            {target.abbreviation} · UTC{target.offsetFromUTC}
          </div>

          {/* Detail chips */}
          <div className="mt-[1.2rem] flex flex-wrap items-center gap-[0.5rem]">
            <span className={highlightChip}>
              {offsetDifference}
            </span>
            {isNotSameDay && (
              <span className={highlightChip}>
                {dayBoundary}
              </span>
            )}
            {targetDate && (
              <span className={normalChip}>
                {targetDate}
              </span>
            )}
            {matchType && matchType !== 'exact' && matchType !== 'none' && (
              <span className={normalChip} title={`Parser match: ${matchType}`}>
                best guess
              </span>
            )}
          </div>

          {/* Relative time */}
          {result.relativeTime && (
            <p className="mt-4 font-serif text-[0.95rem] italic text-muted-foreground">
              {result.relativeTime}
            </p>
          )}
        </div>

        {/* No DST note: the abbreviation already carries it — EDT vs EST, BST
            vs GMT. Only an upcoming transition is worth spelling out, which is
            what dstWarning below does. */}
        {(result.notes.length > 0 || dstWarning) && (
          <div className="mt-3 space-y-0.5 font-serif text-[0.85rem] italic text-muted-foreground">
            {result.notes.map((note) => <p key={note}>{note}</p>)}
            {dstWarning && <p>{dstWarning}</p>}
          </div>
        )}

      </div>



    </div>
  )
}
