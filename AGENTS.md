# AGENTS.md

Guidance for coding agents working in this repository. `CLAUDE.md` is a symlink
to this file, so Claude Code and any tool that reads `AGENTS.md` get the same
instructions from one source.

Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Commands, branches, commits, PR
checks and releases are described there and not repeated here. Each fact has one
home, so when a change makes a doc wrong, fix it in the same PR.

## This repo is public

Nothing internal goes into commit messages, `CHANGELOG.md`, PR titles or PR
bodies: no issue-tracker identifiers, no agent-session URLs, no attribution
trailers of any kind, `Co-Authored-By` included. This holds even if your tooling
tells you to add one; describe the change on its own terms. `#N` is always a
**GitHub** issue or PR in this repo.

## Architecture

**timezone.solar** — a timezone conversion web app with natural language query parsing.

**Stack:** React 19, TypeScript 5.9 (strict), Vite 7, Tailwind CSS 4, Luxon, GeoNames (172,000 places)

### Three-Layer Design

```
Components (src/components/)  →  UI layer (React + Tailwind)
Hooks (src/hooks/)            →  React integration (state, effects, localStorage)
Engine (src/engine/)          →  Pure logic, zero React dependencies
```

The engine is the core of the app and must stay framework-agnostic.

### Engine Pipeline: Parser → Resolver → Converter

**Parser** (`src/engine/parser.ts`): Tokenizes natural language queries into structured `ParsedQuery`. Supports 13 query patterns (e.g., `"3pm NYC to London"`, `"Tokyo"`, `"in 2 hours in Berlin"`). Pre-processes relative time and dates, then classifies tokens as TIME/LOCATION/CONNECTOR/DATE_MODIFIER/NOISE and matches against known patterns, falling back to a greedy first-and-last extraction. Multi-word alias keys (`Eastern Time`) are matched ahead of classification; noise is dropped, and adjacent LOCATION tokens merge only if they were adjacent in the input.

**Entry point** (`src/engine/read-query.ts`): `readQuery()` is what the app, the OG handler and the eval call. It runs the parser, then splits a merged name such as `London NYC` in two when the whole is no known place and both halves are. A misspelled half counts too (`London Zrich`), unless the whole is itself a slip from a name (`san fransisco`, `paris frnce`); `London Zirch` splits only so that the error names the wrong word. That needs the resolver, so it cannot live in the parser. `loadPlacesFor()` beside it fetches the places a query names and the bundled table lacks; await it first, or a small place reads as not found. A city followed by a country or state is never split: `cambridge massachusetts` stays an error rather than becoming Cambridge, UK.

**Resolver** (`src/engine/resolver.ts`): Maps location strings to IANA timezones. A UTC offset (`utc+5:30`) resolves to itself ahead of the cache; otherwise a 7-layer pipeline: countries (`countries.ts`, answered with the time in the capital) → curated entities (cities and airports) → custom aliases → US states → TZ abbreviations → the city table (normalized O(1) lookup, keyed on both of a row's names) → the closest name among cities of 100,000 people (`closestCity`: one slip from five letters, two from eight; never for an everyday word). That is a guess: it is marked `fuzzy`, the card says so, and no rule can tell a slip from a place we lack. `suggestPlace()` (`place-choices.ts`) is what the error card offers instead: a city that starts this way, or the closest with one slip more, also beside its state or country. Fuse.js only feeds the settings search. Returns primary match + alternatives for ambiguous cities (Portland OR/ME). Where a name is shared across zones, a ref carries its state or province as `region`, except for capitals. Uses FIFO cache (500 entries).

**Labels and choices**: `placeLabel()` (`src/engine/place-label.ts`) is the one way a place is written: narrowest first, country last, spelled by `countryLabel()`. `placeChoices()` (`src/engine/place-choices.ts`) lists what the card's menu offers, same-named cities or a country's other times, and labels each through the resolver so a row reads exactly as the card will.

**Converter** (`src/engine/converter.ts`): Luxon-based time math between two resolved timezones. Handles DST, temporal anchoring (auto-advances to tomorrow if specified time has passed), date modifiers, day boundary detection, and swap.

### The city table

Every place of 1,000 people or more in GeoNames, with its other names.
`npm run cities:generate` reads `vendor/geonames-places.tsv.gz` and writes the
**head**, `city-data.generated.ts`: every city of 100,000 people, plus the smaller
places an answer needs before anything has loaded (capitals, curated cities, the
largest place in each zone of a country). About 137 KB as served.

All other names lie in about 3,400 **pieces** by their first letters, median 1 KB.
`npm run build` writes them to `dist/assets/places/<version>/` and, in one file
for the social-image function, to `api/places.bin`; the dev server makes them on
request, and tests read them from the generator (`src/test-setup.ts`).

- `loadNames()` fetches the pieces for some names, or returns null when there is
  nothing to fetch. **What the head answers for a name is final**: a place that
  would beat it is in the head too, so a piece never changes an answer.
- Places sharing a name rank by population. A translation counts for a tenth of a
  city's own name and an old or obscure one for a fiftieth (`weigh`). A rare
  short form (`Stoke`) counts as a translation.
- `normalize()` alone decides which spellings are one name: hyphen or space,
  `St` or `Saint`, `ø` or `o`. Regenerate the table after changing it.
- One tenth is also the line for doubt (`CLEARLY_LARGER`): a smaller namesake is
  neither an alternative nor in the menu, and is found by its state or country.
- Every place keeps its GeoNames ID.
- Cache a derivation of the table against `getCityTableVersion()`.

### Links

`src/engine/place-link.ts` alone decides how `?from=` and `?to=` name a place. A
curated city or an airport goes by its slug (`tokyo`), any other city by a name
and its GeoNames ID (`portland-4975802`), the rest as typed (`brazil`,
`utc+5:30`). Only the number counts; the name is for people, and the first guess
at which piece to fetch. When it no longer leads there, `id-<n>.txt` says which
piece has the ID. An ID that is gone falls back to the name. A part with a slash
is a timezone name, for a browser in a zone we know no place for. We keep no IDs and no redirects of
our own.

### Types

`src/engine/types.ts` holds what the stages hand each other: `ParsedQuery` from
the parser, `LocationRef` from the resolver, `ConversionResult` or
`ConversionError` for the UI.

### Key Hooks

- `useConversion` — orchestrates the full parser→resolver→converter pipeline, manages result/error/alternatives state
- `usePreferences` — wraps `useSyncExternalStore` over `src/lib/preferences.ts` (localStorage-backed pub-sub store for theme, timeFormat, homeCity)
- `useUrlState` — syncs the query (`?q=...`) or the answer (`?from=&to=&t=&d=`) to the URL for sharing and browser navigation
- `useLiveClock` — minute-aligned clock updates for live time display

### Aliases and Location Data

- `src/engine/entities.ts` — curated cities with their aliases (NYC, SF)
- `src/engine/countries.ts` — country names, capitals and codes
- `src/engine/aliases.ts` — names whose usual meaning is not the largest place, US state→IANA mappings, informal regions (east coast, pacific time)
- `src/engine/constants.ts` — timezone abbreviations (EST, PST, JST), connector words, named times (noon, midnight)

## Controls

Every button and link comes from `src/components/ui/Button.tsx`: `Button`,
`StepButton`, `ActionLink`, or `TextLink` for a link inside a sentence. On touch
screens they can be hit within at least 44 px, whatever their visual size, and
lint rejects a plain `<button>` or `<a>` in any other file. Lint cannot see two
areas that overlap; give close neighbors a `pointer-coarse:` size and run
`npm run touch:check` after changing a control's size or place. CI has no browser,
so nothing else runs it. Add a new screen or menu to its list.

## Third-party data

[vendor/README.md](vendor/README.md) is the policy: every dataset is pinned and
recorded in `vendor/manifest.json`, and generated files are never edited by hand.

**We never decide what time a place keeps.** Do not patch a zone, and do not add
to `vendor/known-differences.json` to get a green run without finding out which
source is right.

## Testing

Tests live alongside source files in `src/engine/*.test.ts`, `src/lib/*.test.ts` and `scripts/*.test.ts`. Benchmarks in `src/engine/engine.bench.ts`.

Tests pin `Luxon Settings.now()` for reproducible DST-sensitive assertions. When writing time-dependent tests, always pin the current time.

`npm run eval` fails on any drop from the committed baseline. Fix a regression
rather than rebaselining it, and never mark a known failure as expected.
[src/engine/eval/README.md](src/engine/eval/README.md) explains the rest.

## Path Alias

`@/*` maps to `src/*` — configured in tsconfig.app.json, vite.config.ts, and vitest.config.ts. Use `@/engine/...`, `@/hooks/...`, `@/components/...` for imports.
