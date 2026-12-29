/** Letters that are no base letter with a mark, so NFD leaves them whole. */
const PLAIN: Record<string, string> = { æ: 'ae', œ: 'oe', ø: 'o', ß: 'ss', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' }
const SHORT_FOR: Record<string, string> = { st: 'saint', ste: 'sainte', ft: 'fort', mt: 'mount' }

/**
 * The key every name lookup is made under, one for all the ways a name is
 * written: `St.-Denis`, `Saint Denis`. The last word is never written out, since
 * `billings mt` is in Montana. A non-Latin script normalizes to
 * `""`, which is not a key — never treat it as a cache slot.
 */
export function normalize(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // strip combining marks
    .replace(/[æœøßłđðþı]/g, (letter) => PLAIN[letter])
    .replace(/[\p{Pd}\s]+/gu, ' ')
    .replace(/[^a-z0-9 ]/g, '')
    .replace(/ +/g, ' ')
    .trim()
    .replace(/\b(?:ste?|ft|mt)(?= )/g, (word) => SHORT_FOR[word])
}
