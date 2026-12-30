# Contributing

Please open an issue before starting on a large change.

## Making a change

1. Fork the repository and run `npm install`
2. Branch from `main`: `feat/your-feature` or `fix/your-fix`
3. Make the change, with tests next to the source files (`*.test.ts`)
4. Run what CI runs: `npm run lint && npm run build && npm run test && npm run eval`
5. Add user-visible changes under `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md),
   and update any docs the change affects
6. Open a PR to `main`

Every PR gets a preview, and merging to `main` deploys to production.

The architecture and code rules are in [AGENTS.md](AGENTS.md).

## Commands

```bash
npm run dev             # Dev server on localhost:5173
npm run build           # Type check and production build
npm run lint            # ESLint
npm run test            # All tests, once
npm run test:watch      # Tests in watch mode
npm run bench           # Engine benchmarks
npm run eval            # Parser accuracy against the baseline
npm run eval:baseline   # Rewrite the baseline
npm run cities:generate # Rewrite the bundled city table
npm run vendor:check    # Check vendored data against its manifest
npm run vendor:upstream # Check whether a pinned dataset has moved
npm run perf:map        # Map interaction cost, in Chromium
npm run touch:check     # Touch areas, in Chromium
```

To run one test file: `npx vitest run src/engine/parser.test.ts`

`perf:map` and `touch:check` need a production build and Playwright, which is not
a dependency:

```bash
npm i --no-save playwright && npx playwright install chromium
```

See also the docs on the [parser eval](src/engine/eval/README.md) and
[vendored data](vendor/README.md).

## Commits

Use [conventional commits](https://www.conventionalcommits.org/), such as
`feat: add city vibes (#12)`, with a subject of at most 72 characters. Types are
`feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `style` and `chore`. Add two or
three bullets as a body only if needed.

## Releases

There is no fixed schedule. Release when a batch of user-visible work is done,
and before starting the next large one.

- Major: shared links or queries that worked stop working
- Minor: new features
- Patch: fixes only

To release, open a PR titled `chore: release x.y.z`:

1. In `CHANGELOG.md`, move the `[Unreleased]` notes under
   `## [x.y.z] - YYYY-MM-DD` and cut them to what users would notice
2. Run `npm version x.y.z --no-git-tag-version`

After the merge, `release.yml` creates the tag and the GitHub Release. Do not tag
by hand.
