import type { TokenType } from './types'
import { CONNECTORS, NAMED_TIMES, DATE_MODIFIERS } from './constants'
import { parseTimeToken } from './parser-utils'

export type TokenTypeExtended = TokenType | 'NOISE'

export const NOISE_WORDS = new Set([
  // Question/filler words
  'what', 'whats', 'is', 'the', 'it', 'can', 'you', 'tell', 'me',
  'please', 'show', 'check', 'find', 'get', 'time', 'clock', 'current',
  'right', 'how', 'when', 'where', 'would', 'could', 'will', 'do',
  'does', 'difference',
  // Pronouns/articles
  'i', 'a', 'an', 'my', 'your', 'its', 'their',
  // Verbs
  'need', 'know', 'want', 'convert', 'schedule', 'have',
  // Nouns (non-location context)
  'meeting', 'call', 'colleague', 'zone',
  // Interjections / voice assistant prefixes
  'ok', 'okay', 'hey', 'hi', 'hello', 'google', 'siri', 'alexa',
  // Conjunctions
  'if', 'so', 'then', 'that',
  // Politeness
  'pls', 'plz', 'thanks', 'thx', 'thank', 'sorry',
  // The app's own vocabulary
  'timezone', 'timezones', 'converter', 'conversion', 'search', 'query',
  'help', 'random', 'test',
  // Deixis and quantity
  'there', 'here', 'about', 'many', 'much', 'hours', 'hour', 'ahead',
  'behind', 'oclock',
  // Vague times — no hour to extract, so noise rather than TIME
  'morning', 'afternoon', 'evening', 'night', 'tonight',
  // Business-hours phrasing; the range itself is not parsed
  'working', 'work', 'business', 'office', 'overlap',
  // The small words of any question: `what will the time be`, `is Tokyo ahead of London`.
  // Not `us` and `or`, which are the USA and Oregon.
  'are', 'was', 'were', 'be', 'been', 'am', 'did', 'has', 'had', 'should', 'let', 'lets', 'meet', 'say',
  'we', 'our', 'they', 'he', 'she', 'this', 'these', 'those', 'who', 'which', 'why',
  'of', 'on', 'by', 'with', 'than', 'but', 'not', 'until', 'till',
  // How late it is, and which day
  'late', 'later', 'early', 'earlier', 'far', 'still', 'already', 'just', 'exactly', 'exact',
  'currently', 'local', 'day', 'date', 'good', 'best', 'yet', 'over', 'same', 'dark', 'next', 'last',
  'week', 'weekend', 'equals', 'start', 'starts', 'end', 'ends', 'open', 'too', 'both', 'awake',
  'like', 'moment', "o'clock", 'o’clock', 'live', 'flying', 'people',
  // What is asked about, or happens at that time
  'anyone', 'question', 'offset', 'flight', 'land', 'lands', 'webinar', 'standup', 'kickoff',
  'deadline', 'interview', 'appointment', 'event', 'game',
])

/** The word itself of `what's`, `it’s`, `i'm`, `we'll` or `tomorrow's`, in lower case. */
export function stemOf(raw: string): string {
  return raw.toLowerCase().replace(/(?<=^\p{L}+)['’](?:s|m|re|ve|ll|d)$/u, '')
}

/** A bare letter, or a token with no letters. No place name takes that shape. */
export function isUnpronounceable(raw: string): boolean {
  const letters = raw.replace(/[^\p{L}]/gu, '')
  if (letters.length === 0) return true
  return letters.length < 2 && raw.length < 3
}

export const CONNECTORS_EXTENDED = new Set([
  ...CONNECTORS,
  'and', 'between', 'vs', 'vs.', 'versus', 'for',
])

/**
 * Words of a question about time that are also villages: `Home`, `Best`, `On`.
 * Kept apart from the noise words, which the parser drops wherever they stand.
 */
const ALSO_VILLAGES = new Set([
  'home', 'one', 'man', 'mon', 'sun', 'year', 'march', 'may', 'august', 'now', 'new', 'old', 'world',
])

/** Too common to mean a small place on its own; `Best, Netherlands` still does. */
export function isEverydayWord(word: string): boolean {
  return ALSO_VILLAGES.has(word) || classifyToken(word) !== 'LOCATION'
}

export function classifyToken(raw: string): TokenTypeExtended {
  const lower = raw.toLowerCase()
  const word = stemOf(raw)
  if (CONNECTORS_EXTENDED.has(lower)) return 'CONNECTOR'
  if (NAMED_TIMES[lower]) return 'TIME'
  if (parseTimeToken(raw) !== null) return 'TIME'
  if (DATE_MODIFIERS[word]) return 'DATE_MODIFIER'
  if (NOISE_WORDS.has(lower) || NOISE_WORDS.has(word)) return 'NOISE'
  if (isUnpronounceable(raw)) return 'NOISE'
  return 'LOCATION'
}
