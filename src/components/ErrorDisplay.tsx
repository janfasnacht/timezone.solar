import { Button } from '@/components/ui/Button'
import type { ConversionError } from '@/engine/types'

interface ErrorDisplayProps {
  error: ConversionError
  onRunQuery: (query: string) => void
}

export function ErrorDisplay({ error, onRunQuery }: ErrorDisplayProps) {
  const { message, suggestion, hint } = error
  return (
    <div className="relative w-full overflow-hidden rounded-2xl border border-border bg-surface">
      <div className="absolute top-0 right-0 left-0 h-px bg-gradient-to-r from-surface via-accent-soft to-surface" />

      <div className="p-5 md:p-[2rem]">
        <p className="font-serif text-[1.1rem] italic text-muted-foreground">
          {message}
        </p>
        {suggestion && (
          <p className="mt-3 text-[0.9rem] text-muted-foreground">
            Did you mean{' '}
            <Button
              onClick={() => onRunQuery(suggestion.query)}
              className="text-foreground underline decoration-accent/50 underline-offset-4 transition-colors hover:text-accent hover:decoration-accent focus-visible:outline-offset-0"
            >
              {suggestion.label}
            </Button>
            ?
          </p>
        )}
        {hint && (
          <p className="mt-3 text-[0.8rem] text-muted-foreground/70">
            {hint}
          </p>
        )}
      </div>
    </div>
  )
}
