import { Button } from '@/components/ui/Button'
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { DateTime } from 'luxon'
import { MenuAction } from '@/components/ui/MenuControls'
import { Popover } from '@/components/ui/Popover'
import { loadPlaceChoices, placeChoices } from '@/engine/place-choices'
import { placeLabel } from '@/engine/place-label'
import type { LocationRef, TimezoneInfo } from '@/engine/types'

interface PlaceLabelProps {
  place: TimezoneInfo
  location: LocationRef
  /** The converted moment: a country's clocks part and meet with daylight saving. */
  at: string
  /** Called with the name that finds the chosen place, such as `Portland Maine`. */
  onChoose: (name: string) => void
}

/** Which place this is — and, when it could have been another, a way there. */
export function PlaceLabel({ place, location, at, onChoose }: PlaceLabelProps) {
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])

  const label = placeLabel(place)
  const moment = useMemo(() => DateTime.fromISO(at), [at])
  // Small places of the same name arrive after the answer, which they never change.
  const [choices, setChoices] = useState(() => placeChoices(location, moment))
  useEffect(() => {
    let current = true
    const show = () => { if (current) setChoices(placeChoices(location, moment)) }
    show()
    // Without them the menu offers fewer places, and the answer still stands.
    loadPlaceChoices(location)?.then(show, () => {})
    return () => { current = false }
  }, [location, moment])

  const parts = label.split(/(?<=,) /)

  // The name was not known. It may be a slip, or a place we lack.
  const guess = location.resolveMethod === 'fuzzy' && location.input && (
    <div className="mt-0.5 text-[0.75rem] text-muted-foreground/80 italic">closest name to “{location.input}”</div>
  )

  if (choices.length === 0) {
    return (
      <div className="text-[0.85rem] text-muted-foreground">
        {label}
        {guess}
      </div>
    )
  }

  return (
    <div>
      <Popover
        open={open}
        onClose={close}
        anchor="top-left"
        wide
        trigger={
          <Button
            onClick={() => setOpen((v) => !v)}
            className={`-mx-2 -my-2 block rounded-md px-2 py-2 text-left text-balance text-[0.85rem] transition-colors ${
              open ? 'text-accent' : 'text-muted-foreground hover:text-foreground'
            }`}
            aria-label={`${label} — change`}
            aria-expanded={open}
          >
            {/* Breaks after a comma, and the arrow stays with the last part. */}
            {parts.map((part, i) => (
              <Fragment key={i}>
                {i > 0 && ' '}
                <span className="inline-block">
                  {part}
                  {i === parts.length - 1 && <ChevronDown size={13} className="ml-1 inline align-[-0.15em]" aria-hidden />}
                </span>
              </Fragment>
            ))}
          </Button>
        }
      >
        <div className="-m-2 max-h-[13rem] overflow-y-auto">
          {choices.map((choice) => (
            <MenuAction
              key={choice.iana}
              icon={choice.current && <Check size={14} className="text-accent" aria-label="Current" />}
              label={<span className="block leading-snug whitespace-normal">{choice.label}</span>}
              hint={`UTC${moment.setZone(choice.iana).toFormat('Z')}`}
              onClick={() => {
                close()
                if (!choice.current) onChoose(choice.name)
              }}
            />
          ))}
        </div>
      </Popover>
      {guess}
    </div>
  )
}
