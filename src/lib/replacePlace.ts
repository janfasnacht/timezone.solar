/**
 * Swap one place name inside a query and leave the rest as typed, so choosing
 * another Portland keeps `tomorrow` and `in 2 hours`. `written` lists the ways
 * the name may stand there. The source is its first mention, the target its last.
 */
export function replacePlace(query: string, side: 'source' | 'target', written: string[], name: string): string | null {
  for (const words of written) {
    const escaped = words.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')
    if (!escaped) continue
    const mentions = [...query.matchAll(new RegExp(`(?<=^|\\s)${escaped}(?=$|[\\s?])`, 'gi'))]
    const mention = side === 'source' ? mentions[0] : mentions[mentions.length - 1]
    if (mention) return query.slice(0, mention.index) + name + query.slice(mention.index + mention[0].length)
  }
  return null
}
