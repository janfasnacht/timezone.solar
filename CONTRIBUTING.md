# Contributing

Thanks for your interest in contributing to timezone.solar!

Open an issue before a large change, so we can agree on the direction first.

## Making a change

1. Fork the repository and run `npm install`
2. Create a branch from `main`: `feat/your-feature` or `fix/your-fix`
3. Make the change, with tests beside the source files (`*.test.ts`)
4. Run what CI runs: `npm run lint && npm run build && npm run test && npm run eval`
5. Add user-visible changes under `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md)
6. Update any doc that describes what you changed
7. Open a PR to `main`

`main` is production: Vercel deploys every merge to
[timezone.solar](https://timezone.solar), and every PR gets a preview.

[AGENTS.md](AGENTS.md) explains how the code fits together and the rules it
follows, for people as much as for coding agents.

## Commands

```bash
npm run dev             # Vite dev server with HMR
npm run build           # TypeScript check + production build → dist/
npm run lint            # ESLint
npm run test            # Run all tests once
npm run test:watch      # Run tests as files change
npm run bench           # Engine benchmarks
npm run eval            # Parser accuracy against the committed baseline
npm run eval:baseline   # Rewrite that baseline from the current run
npm run cities:generate # Rewrite the bundled city table from the GeoNames extract
npm run vendor:check    # Vendored data matches vendor/manifest.json (offline)
npm run vendor:upstream # Ask upstream whether a pinned dataset has moved
npm run perf:map        # Map interaction cost, in Chromium
npm run touch:check     # Touch areas on phones and a tablet, in Chromium
```

Run a single test file with `npx vitest run src/engine/parser.test.ts`.

`perf:map` and `touch:check` drive the production build, so run `npm run build`
first. They need Playwright, which is not a dependency because CI does not use it:

```bash
npm i --no-save playwright && npx playwright install chromium
```

More on the [parser eval](src/engine/eval/README.md) and the
[vendored data](vendor/README.md).

## Commits

Use [conventional commits](https://www.conventionalcommits.org/), with a subject
line of at most 72 characters: `feat: add city vibes (#12)`.

- `feat:` a new feature
- `fix:` a bug fix
- `refactor:` restructuring that keeps the behavior
- `perf:` a speed-up
- `test:` tests only
- `docs:` documentation only
- `style:` formatting or wording
- `chore:` tooling, dependencies, config

Add a body of two or three bullets only when the subject is not enough.

## Releases

Merging deploys, so a release ships nothing. It gives a batch of changes a
number and notes that people can read.

**When:** once a batch of user-visible work is finished, and before the next
large one starts. There is no fixed schedule.

**Which number:**

- Major: links people have shared, or queries that worked, stop working
- Minor: new features
- Patch: fixes only

**How:** open a PR titled `chore: release x.y.z` that

1. renames `## [Unreleased]` in `CHANGELOG.md` to `## [x.y.z] - YYYY-MM-DD`, puts
   an empty `## [Unreleased]` above it, and edits the notes down to what a user
   would notice
2. sets the version with `npm version x.y.z --no-git-tag-version`

When it merges, `.github/workflows/release.yml` tags the commit and publishes that
section as the GitHub Release. Do not tag by hand.
