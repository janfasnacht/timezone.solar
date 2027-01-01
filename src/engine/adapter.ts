import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ParserAdapter, ParserResult } from '@/engine/eval'
import { readQuery } from './read-query'
import { parseConfidence, resolveConfidence, combinedConfidence, assignTier } from './confidence'
import { resolveLocation } from './resolver'
import type { ResolveResult } from './types'

const __dirname = dirname(fileURLToPath(import.meta.url))

export const parserAdapter: ParserAdapter = {
  name: 'v2-noise-tolerant',
  parse(input: string): ParserResult {
    const { parsed, matchType, noiseCount } = readQuery(input)

    if (!parsed) {
      return { parsed: null, tier: 3, confidence: 0 }
    }

    const parseConf = parseConfidence({ matchType, noiseCount })

    const target = parsed.targetLocation ? resolveLocation(parsed.targetLocation) : null
    const source = parsed.sourceLocation ? resolveLocation(parsed.sourceLocation) : null

    const confidenceOf = (result: ResolveResult | null) =>
      result ? resolveConfidence(result.primary, result.alternatives) : 0
    const resolveConf = Math.min(
      parsed.targetLocation ? confidenceOf(target) : 1,
      parsed.sourceLocation ? confidenceOf(source) : 1,
    )
    const ambiguous = [source, target].some((r) => r !== null && r.alternatives.length > 0)

    const guessed = [source, target].some((r) => r?.primary.resolveMethod === 'fuzzy')

    const combined = combinedConfidence(parseConf, resolveConf)

    return {
      parsed,
      tier: assignTier(combined, ambiguous || guessed),
      confidence: combined,
      resolution: {
        sourceIana: source?.primary.iana ?? null,
        targetIana: target?.primary.iana ?? null,
        ambiguous,
      },
    }
  },
  // Rules, not records: `entities.ts` and the generated airport data are data.
  sourceFiles: [
    resolve(__dirname, 'parser.ts'),
    resolve(__dirname, 'parser-utils.ts'),
    resolve(__dirname, 'noise-words.ts'),
    resolve(__dirname, 'confidence.ts'),
    resolve(__dirname, 'resolver.ts'),
    resolve(__dirname, 'read-query.ts'),
  ],
}
