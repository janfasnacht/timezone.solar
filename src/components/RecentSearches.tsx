import { Clock, X } from 'lucide-react'

interface RecentSearchesProps {
  queries: string[]
  onSelect: (query: string) => void
  onRemove: (query: string) => void
  activeIndex?: number | null
}

export function RecentSearches({ queries, onSelect, onRemove, activeIndex }: RecentSearchesProps) {
  if (queries.length === 0) return null

  return (
    <div className="absolute left-0 right-0 top-full z-10 mt-1 overflow-hidden rounded-lg border border-border bg-background shadow-lg">
      {queries.slice(0, 10).map((query, index) => (
        <div
          key={query}
          className={`flex items-center pr-4 ${
            index === activeIndex ? 'bg-muted' : 'hover:bg-muted'
          }`}
        >
          <button
            type="button"
            className="flex flex-1 cursor-pointer items-center gap-2.5 py-3 pl-4 text-left text-sm text-foreground"
            onMouseDown={(e) => {
              e.preventDefault()
              onSelect(query)
            }}
          >
            <Clock size={13} className="flex-shrink-0 text-muted-foreground/40" />
            {query}
          </button>
          <button
            type="button"
            className="flex-shrink-0 cursor-pointer rounded p-1.5 text-muted-foreground transition-colors hover:text-foreground"
            onMouseDown={(e) => {
              e.preventDefault()
              onRemove(query)
            }}
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  )
}
