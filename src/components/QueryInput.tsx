import { Button } from '@/components/ui/Button'
import { useState, useRef } from 'react'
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

  return (
    <div className={`relative${className ? ` ${className}` : ''}`}>
      <input
        ref={ref ?? fallbackRef}
        type="text"
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onFocus={handleFocus}
        onBlur={handleBlur}
        className="w-full rounded-full border border-border bg-surface px-4 md:px-6 py-3 md:py-3.5 pr-12 md:pr-14 text-base md:text-[1.05rem] text-foreground transition-colors focus:border-accent focus:outline-none"
        onFocusCapture={(e) => {
          e.currentTarget.style.boxShadow = '0 0 0 4px var(--color-accent-soft)'
        }}
        onBlurCapture={(e) => {
          e.currentTarget.style.boxShadow = ''
        }}
      />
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
      <Button
        onClick={handleSubmitClick}
        className={`absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-2.5 text-muted-foreground transition-all duration-200 hover:bg-accent hover:text-accent-foreground ${
          isFocused && value.trim() ? 'opacity-100' : 'pointer-events-none opacity-0'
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
