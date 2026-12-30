import { useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react'
import { DateTime } from 'luxon'
import { Button, StepButton } from '@/components/ui/Button'
import { RollingTime } from '@/components/ui/RollingTime'
import { Tooltip } from '@/components/ui/Tooltip'
import { normalizeMeridiem, parseTimeToken } from '@/engine/parser-utils'
import { claimKey } from '@/lib/keyClaim'

interface TimeControlProps {
  /** True when no time was asked for, so the answer tracks the clock. */
  isLive: boolean
  onNudge: (deltaMinutes: number) => void
  /** Show this moment instead. */
  onSet: (to: DateTime) => void
  /** Drop the time from the query, returning to live. */
  onReset: () => void
  /** The instant currently shown, in the source zone. */
  anchor: DateTime | null
  use24h: boolean
  className?: string
}

const QUIET = 'text-muted-foreground hover:text-foreground'

/**
 * What was typed over `shown`, on the day shown. Read as in the search bar, but
 * a bare `4:30` typed over `3:30 PM` stays in the afternoon.
 */
function readTime(typed: string, shown: DateTime, use24h: boolean): DateTime | null {
  const text = normalizeMeridiem(typed.trim())
  const isBare = /^([1-9]|1[0-2])([:.]\d{2})?$/.test(text)
  const time = parseTimeToken(isBare && !use24h ? text + shown.toFormat('a') : text)
  return time && shown.set({ hour: time.hour, minute: time.minute, second: 0, millisecond: 0 })
}

/** The same for every time, open or not, so the arrows stay put. */
const widthOf = (use24h: boolean) => ({ width: `calc(${use24h ? 5 : 8}ch + 0.5rem)` })

interface TimeFieldProps {
  time: string
  anchor: DateTime
  use24h: boolean
  onSet: (to: DateTime) => void
  /** `byKey` when focus should go back to where the field was opened. */
  onClose: (byKey: boolean) => void
}

/** The time as text to type over. Enter or leaving sets it, Escape keeps the old one. */
function TimeField({ time, anchor, use24h, onSet, onClose }: TimeFieldProps) {
  const [initial] = useState(time)
  const [text, setText] = useState(time)
  const [isUnread, setIsUnread] = useState(false)
  const isClosed = useRef(false)

  const close = (byKey: boolean) => {
    if (isClosed.current) return
    isClosed.current = true
    onClose(byKey)
  }
  const submit = (byKey: boolean) => {
    if (isClosed.current) return
    const to = text === initial ? null : readTime(text, anchor, use24h)
    if (byKey && text !== initial && !to) return setIsUnread(true)
    close(byKey)
    if (to) onSet(to)
  }

  return (
    <input
      autoFocus
      type="text"
      aria-label="Time"
      aria-invalid={isUnread}
      autoComplete="off"
      enterKeyHint="done"
      maxLength={10}
      value={text}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => {
        setText(e.target.value)
        setIsUnread(false)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') submit(true)
        if (e.key !== 'Escape') return
        claimKey(e.nativeEvent)
        close(true)
      }}
      onBlur={() => submit(false)}
      // The line is a background because a text underline is clipped, and a border
      // runs into the pill's edge on touch. It is dashed when the time can't be read.
      style={{
        ...widthOf(use24h),
        background: `${
          isUnread ? 'repeating-linear-gradient(90deg, currentcolor 0 3px, transparent 3px 6px)' : 'linear-gradient(var(--color-accent) 0 0)'
        } 0 calc(50% + 0.8em) / 100% 1px no-repeat`,
      }}
      // iOS zooms the page into a field with smaller text than this.
      className="h-7 text-center text-foreground outline-none pointer-coarse:h-11 pointer-coarse:text-base"
    />
  )
}

/**
 * The moment, a way to move it by an hour, and to type another.
 *
 * Both move the answer and rewrite the search bar and the URL to match, so they
 * stay a complete description of what is shown. The day is the search bar's job:
 * the parser takes `next friday`, `14 march`, ISO.
 */
export function TimeControl({
  isLive,
  onNudge,
  onSet,
  onReset,
  anchor,
  use24h,
  className,
}: TimeControlProps) {
  const [isEditing, setIsEditing] = useState(false)
  const timeRef = useRef<HTMLButtonElement>(null)
  const time = anchor ? anchor.toFormat(use24h ? 'HH:mm' : 'h:mm a') : 'now'

  // Nudging crosses midnight sooner or later, and a bare "23:00" meaning
  // tomorrow is worse than no read-out at all.
  const dayLabel = (() => {
    if (!anchor) return null
    const days = anchor.startOf('day').diff(DateTime.now().setZone(anchor.zone).startOf('day'), 'days').days
    if (days === 0) return null
    if (days === 1) return 'tomorrow'
    if (days === -1) return 'yesterday'
    if (days > 0 && days < 7) return anchor.toFormat('ccc')
    return anchor.toFormat('d LLL')
  })()

  return (
    <div
      className={`flex h-10 items-center gap-0.5 pointer-coarse:h-11 rounded-full border border-border bg-surface/60 px-1.5 pointer-coarse:gap-0 pointer-coarse:px-0 backdrop-blur-sm${className ? ` ${className}` : ''}`}
    >
      {!isLive && (
        <Tooltip label="Back to now">
          <StepButton onClick={onReset} className="text-accent" aria-label="Back to now">
            <RotateCcw className="h-4 w-4" />
          </StepButton>
        </Tooltip>
      )}
      <Tooltip label="1 hour earlier">
        <StepButton onClick={() => onNudge(-60)} className={QUIET} aria-label="1 hour earlier">
          <ChevronLeft className="h-4 w-4" />
        </StepButton>
      </Tooltip>
      <div
        className={`flex items-baseline justify-center gap-1.5 font-mono text-sm leading-none font-medium ${
          isLive ? 'text-muted-foreground' : 'text-foreground'
        }`}
      >
        {isEditing && anchor ? (
          <TimeField
            time={time}
            anchor={anchor}
            use24h={use24h}
            onSet={onSet}
            onClose={(byKey) => {
              setIsEditing(false)
              if (byKey) requestAnimationFrame(() => timeRef.current?.focus())
            }}
          />
        ) : (
          <Tooltip label="Change the time">
            <Button
              ref={timeRef}
              onClick={() => setIsEditing(true)}
              disabled={!anchor}
              aria-label={`${time}, change the time`}
              style={widthOf(use24h)}
              className="flex h-7 items-center justify-center rounded-md transition-colors hover:bg-muted pointer-coarse:h-11"
            >
              {anchor ? <RollingTime key={anchor.zoneName} time={time} at={anchor.toMillis()} /> : time}
            </Button>
          </Tooltip>
        )}
        {dayLabel && <span className="font-sans text-[0.7rem] font-normal text-muted-foreground">{dayLabel}</span>}
      </div>
      <Tooltip label="1 hour later">
        <StepButton onClick={() => onNudge(60)} className={QUIET} aria-label="1 hour later">
          <ChevronRight className="h-4 w-4" />
        </StepButton>
      </Tooltip>
    </div>
  )
}
