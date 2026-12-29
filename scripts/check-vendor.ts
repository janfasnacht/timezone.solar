/**
 * Checks every third-party dataset against `vendor/manifest.json`.
 *
 *   npm run vendor:check            disk matches the recorded hashes
 *   npm run vendor:check -- --write rewrite those hashes from disk
 *   npm run vendor:upstream         has upstream moved, would output differ
 *
 * Only `--upstream` and `--write` touch the network.
 */

import {
  checkOffline,
  describeUpstreamChange,
  latestCommit,
  newRelease,
  readManifest,
  writeRecordedHashes,
} from './lib/vendor'

async function main() {
  const manifest = readManifest()

  if (process.argv.includes('--write')) {
    writeRecordedHashes(manifest)
    console.log('Wrote vendor/manifest.json')
    return
  }

  if (process.argv.includes('--upstream')) {
    const stale: string[] = []
    for (const d of manifest.datasets) {
      if (d.source.kind !== 'github') {
        if (d.source.kind === 'download') {
          console.log(`${d.id}: taken ${d.source.date}, published daily — refresh by hand, see vendor/README.md`)
          continue
        }
        const pin = d.source.kind === 'iana' ? d.source.release : d.source.version
        const news = await newRelease(d)
        if (news === undefined) console.log(`${d.id}: npm ${pin} — refresh with Dependabot or by hand`)
        else if (news === null) console.log(`${d.id}: up to date at ${pin}`)
        else {
          const line = [
            `${d.id}: pinned ${pin}, upstream ${news.release} — ${news.affected.length} of our entries would change`,
            ...news.affected.map((entry) => `  ${entry}`),
          ].join('\n')
          console.log(line)
          if (news.affected.length > 0) stale.push(line)
        }
        continue
      }
      const head = await latestCommit(d.source.repo, d.source.path)
      if (head.sha === d.source.commit) {
        console.log(`${d.id}: up to date at ${d.source.commit.slice(0, 8)}`)
        continue
      }
      const change = await describeUpstreamChange(d, head.sha)
      const line =
        `${d.id}: pinned ${d.source.commit.slice(0, 8)} (${d.source.commitDate}), ` +
        `upstream ${head.sha.slice(0, 8)} (${head.date}) — ${change.summary}. ` +
        `Refresh: ${d.regenerate}`
      console.log(line)
      if (change.differs) stale.push(line)
    }
    if (stale.length > 0) process.exitCode = 1
    return
  }

  const problems = checkOffline(manifest)
  if (problems.length === 0) {
    console.log(`${manifest.datasets.length} datasets verified against vendor/manifest.json`)
    return
  }
  console.error(`${problems.length} problem(s):`)
  for (const p of problems) console.error(`  ${p}`)
  process.exitCode = 1
}

main()
