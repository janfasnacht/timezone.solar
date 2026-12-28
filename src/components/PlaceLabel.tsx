import { useCallback, useState } from 'react'
import { ChevronDown, MapPin } from 'lucide-react'
import { MenuAction, MENU_SECTION } from '@/components/ui/MenuControls'
import { Popover } from '@/components/ui/Popover'
import { formatEntityLabel } from '@/engine/entities'
import type { LocationRef, TimezoneInfo } from '@/engine/types'

interface PlaceLabelProps {
  place: TimezoneInfo
  /** Other cities of this name, in other zones. */
  alternatives: LocationRef[]
  /** Called with the name that finds the chosen city, such as `Portland Maine`. */
  onChoose: (name: string) => void
}

/** Which place this is — and, when the name fits several, a way to the others. */
export function PlaceLabel({ place, alternatives, onChoose }: PlaceLabelProps) {
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])

  const where = place.region ?? place.country
  const label = `${formatEntityLabel(place.entitySlug, place.city)}${where ? `, ${where}` : ''}${place.capitalTimeNote ? ` · ${place.capitalTimeNote}` : ''}`
  const choices = alternatives.filter((ref) => ref.region)

  if (choices.length === 0) return <div className="text-[0.85rem] text-muted-foreground">{label}</div>

  return (
    <Popover
      open={open}
      onClose={close}
      anchor="top-left"
      trigger={
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className={`-my-2 flex cursor-pointer items-center gap-1 py-2 text-left text-[0.85rem] transition-colors ${
            open ? 'text-accent' : 'text-muted-foreground hover:text-foreground'
          }`}
          aria-label={`${label} — choose another ${place.city}`}
          aria-expanded={open}
        >
          {label}
          <ChevronDown size={13} className="shrink-0" aria-hidden />
        </button>
      }
    >
      <div className={MENU_SECTION}>Another {place.city}?</div>
      <div className="mt-1 max-h-[13rem] overflow-y-auto">
        {choices.map((ref) => (
          <MenuAction
            key={ref.iana}
            icon={<MapPin size={14} />}
            label={`${ref.displayName}, ${ref.region}`}
            hint={ref.region === ref.country ? undefined : ref.country}
            onClick={() => {
              close()
              onChoose(`${ref.displayName} ${ref.region}`)
            }}
          />
        ))}
      </div>
    </Popover>
  )
}
