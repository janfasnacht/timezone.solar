import { Button } from '@/components/ui/Button'
import { useState, useRef, useLayoutEffect } from 'react'
import { ArrowRight } from 'lucide-react'
import { RecentSearches } from '@/components/RecentSearches'

interface QueryInputProps {
  ref?: React.Ref<HTMLInputElement>
  className?: string
  onSubmit: (query: string) => void
  onClear: () => void
  onFocusChange?: (focused: boolean) => void
  onValueChange?: (value: string) => void
  onRemoveQuery?: (query: string) => void
  initialValue?: string
  placeholder?: string
  recentQueries?: string[]
  isProcessing?: boolean
  /** Renders the placeholder as the query that would fire, not as a hint. */
  placeholderActive?: boolean
}

/** On which sides the text runs on beyond what the field shows. */
function hiddenSides(input: HTMLInputElement): string {
  const left = input.scrollLeft > 1
  const right = input.scrollWidth - input.clientWidth - input.scrollLeft > 1
  return `${left ? 'left' : ''}${right ? 'right' : ''}`
}

/** As wide as the fade in `.query-field`, so the cursor never stands in it. */
const FADE = 24
const canvas = document.createElement('canvas').getContext('2d')

/** Scrolls to the cursor. iOS leaves it out of sight when a tap puts it behind the edge. */
function revealCursor(input: HTMLInputElement) {
  const { selectionStart: at, selectionEnd, value, scrollLeft } = input
  if (at === null || at !== selectionEnd || !canvas) return
  const style = getComputedStyle(input)
  canvas.font = style.font
  const x = canvas.measureText(value.slice(0, at)).width
  const shown = input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  if (x > scrollLeft + shown - FADE) input.scrollLeft = x - shown + FADE
  else if (x < scrollLeft + FADE) input.scrollLeft = x - FADE
}

export function QueryInput({
  ref,
  className,
  onSubmit,
  onClear,
  onFocusChange,
  onValueChange,
  onRemoveQuery,
  initialValue,
  placeholder,
  recentQueries = [],
  isProcessing = false,
  placeholderActive = false,
}: QueryInputProps) {
  const [value, setValue] = useState(initialValue ?? '')
  const [historyIndex, setHistoryIndex] = useState<number | null>(null)
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [isFocused, setIsFocused] = useState(false)
  const savedInput = useRef('')
  const fallbackRef = useRef<HTMLInputElement>(null)
  const blurTimeout = useRef<ReturnType<typeof setTimeout>>(undefined)

  const inputNode = (ref && typeof ref === 'object' && 'current' in ref)
    ? ref as React.RefObject<HTMLInputElement | null>
    : fallbackRef

  const [prevInitialValue, setPrevInitialValue] = useState(initialValue)
  if (initialValue !== prevInitialValue) {
    setPrevInitialValue(initialValue)
    if (initialValue !== undefined) {
      setValue(initialValue)
      setHistoryIndex(null)
    }
  }

  function handleFocus() {
    setIsFocused(true)
    onFocusChange?.(true)
  }

  function handleBlur() {
    blurTimeout.current = setTimeout(() => {
      setIsFocused(false)
      onFocusChange?.(false)
      setDropdownOpen(false)
      setHistoryIndex(null)
    }, 150)
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const newValue = e.target.value
    setValue(newValue)
    onValueChange?.(newValue)
    setHistoryIndex(null)
    setDropdownOpen(false)
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && value.trim()) {
      onSubmit(value.trim())
      setHistoryIndex(null)
      setDropdownOpen(false)
      return
    }
    if (e.key === 'Escape') {
      setValue('')
      onValueChange?.('')
      setHistoryIndex(null)
      setDropdownOpen(false)
      onClear()
      return
    }

    if (e.key === 'ArrowUp' && recentQueries.length > 0) {
      e.preventDefault()
      setDropdownOpen(true)
      if (historyIndex === null) {
        savedInput.current = value
        setHistoryIndex(0)
        setValue(recentQueries[0])
        onValueChange?.(recentQueries[0])
      } else if (historyIndex < recentQueries.length - 1) {
        const next = historyIndex + 1
        setHistoryIndex(next)
        setValue(recentQueries[next])
        onValueChange?.(recentQueries[next])
      }
      return
    }

    if (e.key === 'ArrowDown' && historyIndex !== null) {
      e.preventDefault()
      if (historyIndex > 0) {
        const next = historyIndex - 1
        setHistoryIndex(next)
        setValue(recentQueries[next])
        onValueChange?.(recentQueries[next])
      } else {
        setHistoryIndex(null)
        setValue(savedInput.current)
        onValueChange?.(savedInput.current)
        setDropdownOpen(false)
      }
      return
    }
  }

  function handleSelectRecent(query: string) {
    clearTimeout(blurTimeout.current)
    setValue(query)
    onValueChange?.(query)
    setDropdownOpen(false)
    setHistoryIndex(null)
    onSubmit(query)
  }

  function handleRemoveRecent(query: string) {
    clearTimeout(blurTimeout.current)
    onRemoveQuery?.(query)
    inputNode.current?.focus()
  }

  function handleSubmitClick() {
    if (value.trim()) {
      onSubmit(value.trim())
      setHistoryIndex(null)
      setDropdownOpen(false)
    }
  }

  const showPlaceholder = !value && !isFocused && placeholder
  const showArrow = isFocused && value.trim() !== ''

  const [hidden, setHidden] = useState('')
  useLayoutEffect(() => {
    const input = inputNode.current
    if (!input) return
    const update = () => setHidden(hiddenSides(input))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(input)
    return () => observer.disconnect()
  }, [inputNode, value])
  // The arrow takes some of the field's width when it appears.
  useLayoutEffect(() => {
    if (showArrow && inputNode.current) revealCursor(inputNode.current)
  }, [inputNode, showArrow])

  return (
    <div className={`relative${className ? ` ${className}` : ''}`}>
      {/* The arrow stands beside the field, not on it, or the cursor can end up under it. */}
      <div className="flex items-center rounded-full border border-border bg-surface transition-[border-color,box-shadow] has-[input:focus]:border-accent has-[input:focus]:shadow-[0_0_0_4px_var(--color-accent-soft)]">
        <input
          ref={ref ?? fallbackRef}
          type="text"
          aria-label="Time and places"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          value={value}
          data-hidden={hidden}
          onSelect={(e) => revealCursor(e.currentTarget)}
          onScroll={(e) => setHidden(hiddenSides(e.currentTarget))}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onFocus={handleFocus}
          onBlur={handleBlur}
          className={`query-field min-w-0 flex-1 rounded-full py-3 pl-4 text-base text-foreground outline-none md:py-3.5 md:pl-6 md:text-[1.05rem] ${
            showArrow ? 'pr-1' : 'pr-4 md:pr-6'
          }`}
        />
        <Button
          onClick={handleSubmitClick}
          className={`mr-2 shrink-0 rounded-full p-2.5 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground ${
            showArrow ? '' : 'hidden'
          }`}
          aria-label="Convert"
          tabIndex={-1}
        >
          {isProcessing && value.trim() ? (
            <span className="flex h-[18px] w-[18px] items-center justify-center">
              <span className="h-2 w-2 animate-pulse rounded-full bg-accent" />
            </span>
          ) : (
            <ArrowRight size={18} />
          )}
        </Button>
      </div>
      {showPlaceholder && (
        <span
          className={`pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-base transition-colors duration-200 md:left-6 md:text-[1.05rem] ${
            placeholderActive ? 'text-foreground' : 'text-muted-foreground'
          }`}
          aria-hidden="true"
        >
          {placeholder}
        </span>
      )}
      {dropdownOpen && recentQueries.length > 0 && (
        <RecentSearches
          queries={recentQueries}
          onSelect={handleSelectRecent}
          onRemove={handleRemoveRecent}
          activeIndex={historyIndex}
        />
      )}
    </div>
  )
}
