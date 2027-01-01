export type TokenType = 'TIME' | 'CONNECTOR' | 'LOCATION' | 'DATE_MODIFIER'

export interface Token {
  type: TokenType
  value: string
  raw: string
  /** Position in the input, before noise was dropped — see mergeLocationTokens. */
  index?: number
  /** Last position covered, once a merge has widened the token. */
  endIndex?: number
}

// --- TimeRef: discriminated union replacing TimeValue + relativeMinutes ---

export type TimeRef =
  | { type: 'now' }
  | { type: 'absolute'; hour: number; minute: number }
  | { type: 'relative'; minutes: number }

// --- LocationRef: replaces ResolvedTimezone ---

export type LocationKind = 'city' | 'country' | 'region' | 'timezone'

export interface LocationRef {
  iana: string
  displayName: string
  kind: LocationKind
  country?: string
  /**
   * State or province, never the country. Set only when cities in other zones
   * share the name, and left off a capital, which nobody needs it for.
   */
  region?: string
  entitySlug?: string
  /** A city's GeoNames ID, which a link carries. See place-link.ts. */
  placeId?: number
  resolveMethod: 'entity' | 'alias' | 'state' | 'abbreviation' | 'utc-offset' | 'city-db' | 'qualified' | 'country' | 'fuzzy'
  interpretedAs?: string
  /**
   * The words the user actually typed for this location ("nyc"), or for a place
   * a link gave by number, words that lead to it. Write-backs prefer this over
   * displayName so editing a query doesn't quietly rewrite the user's own words.
   */
  input?: string
}

// --- ParsedQuery ---

export type DayOfWeek = 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday'

export type DayOfWeekModifier = {
  type: 'day-of-week'
  day: DayOfWeek
  /** `next` is the first one after today; `next-week` is the one in the week after this. */
  anchor: 'next' | 'this' | 'last' | 'bare' | 'this-week' | 'next-week' | 'last-week'
}

/** `in 3 days`, `a week ago`, `in 2 months`. */
export type DaysFromToday = {
  type: 'days'
  days: number
  months?: number
  /** Counted from the first of the month or year: `next month`. */
  from?: 'month' | 'year'
}

/**
 * A calendar date named outright. `year` is null when the query didn't say one
 * ("14 march"), in which case the converter picks the next occurrence.
 */
export type AbsoluteDate = {
  type: 'date'
  year: number | null
  /** 1-12 */
  month: number
  /** 1-31 */
  day: number
}

export type DateModifier =
  | 'tomorrow'
  | 'yesterday'
  | 'today'
  | DayOfWeekModifier
  | DaysFromToday
  | AbsoluteDate
  | null

/** A day the query names. `day` is null when no calendar has it: `45 march`. */
export interface NamedDay {
  words: string
  day: DateModifier
  /** The first day of what the words say: `next week`, `friday to sunday`. */
  isStart?: boolean
  /** How long `next week` lasts. Anything else is one day. */
  lasts?: { days: number } | { months: number }
}

/** Null is the place of whoever asks. At least one of the two is named. */
export interface ParsedQuery {
  sourceLocation: string | null
  targetLocation: string | null
  time: TimeRef
  dateModifier: DateModifier
  /** Named on top of `dateModifier`, which should fall on them: `friday 12 march`. */
  otherDays?: NamedDay[]
  /** Words with no part in the answer, such as a second time. */
  ignored?: string[]
  /** What was assumed: `start of “3pm to 4pm”`. */
  notes?: string[]
}

// --- ResolveResult ---

export interface ResolveResult {
  primary: LocationRef
  alternatives: LocationRef[]
}

// --- TimezoneInfo (display type, unchanged for components) ---

export interface TimezoneInfo {
  formattedTime12: string
  formattedTime24: string
  abbreviation: string
  iana: string
  city: string
  country?: string
  /** State or province, when the city's name is shared. See LocationRef. */
  region?: string
  /** Set when `city` holds a country: where on the map its time is kept. */
  capital?: string
  /** Set when `city` holds a country whose clocks differ on the day. */
  severalTimes?: boolean
  isDST: boolean
  offsetFromUTC: string
  entitySlug?: string
}

// --- ConversionIntent ---

export interface ConversionIntent {
  source: LocationRef
  target: LocationRef
  time: TimeRef
  dateModifier: DateModifier
  otherDays?: NamedDay[]
  ignored?: string[]
  notes?: string[]
}

// --- ConversionResult ---

export interface ConversionResult {
  intent: ConversionIntent
  source: TimezoneInfo
  target: TimezoneInfo
  offsetDifference: string
  dayBoundary: 'same day' | 'tomorrow' | 'yesterday' | string
  dstNote: string | null
  relativeTime: string | null
  sourceDateTime: string
  targetDateTime: string
  anchoredToTomorrow: boolean
  anchorNote: string | null
  /** What the answer assumes about the search. They go when the time changes. */
  notes: string[]
}

export interface ConversionError {
  type: 'parse' | 'resolve-source' | 'resolve-target' | 'conversion' | 'load'
  message: string
  /** The place probably meant, and the whole query with it written in. */
  suggestion?: { label: string; query: string }
  /** What to try when there is no place to suggest. */
  hint?: string
}
