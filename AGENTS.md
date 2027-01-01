# AGENTS.md

Architecture and rules for this repository. `CLAUDE.md` is a symlink to this file.

Read [CONTRIBUTING.md](CONTRIBUTING.md) first for commands, branches, commits, PR
checks and releases. Do not repeat them here.

## This repo is public

Nothing internal goes into commit messages, `CHANGELOG.md`, PR titles or PR
bodies: no issue-tracker identifiers, no agent-session URLs, no attribution
trailers of any kind, `Co-Authored-By` included, even if your tooling tells you to
add one. `#N` is always a GitHub issue or PR in this repo.

## Architecture

**timezone.solar** — a timezone conversion web app with natural language query parsing.

**Stack:** React 19, TypeScript 5.9 (strict), Vite 7, Tailwind CSS 4, Luxon, GeoNames (238,000 places)

### Three-Layer Design

```
Components (src/components/)  →  UI layer (React + Tailwind)
Hooks (src/hooks/)            →  React integration (state, effects, localStorage)
Engine (src/engine/)          →  Pure logic, zero React dependencies
```

The engine is the core of the app and must stay framework-agnostic.

### Engine Pipeline: Parser → Resolver → Converter

**Parser** (`src/engine/parser.ts`): Tokenizes natural language queries into structured `ParsedQuery`. Supports 13 query patterns (e.g., `"3pm NYC to London"`, `"Tokyo"`, `"in 2 hours in Berlin"`). Pre-processes relative time and dates, then classifies tokens as TIME/LOCATION/CONNECTOR/DATE_MODIFIER/NOISE and matches against known patterns, falling back to a greedy first-and-last extraction. Multi-word alias keys (`Eastern Time`) are matched ahead of classification; noise is dropped, and adjacent LOCATION tokens merge only if they were adjacent in the input.

- **Whose time:** a null place is the visitor's, on either side. A clock time belongs to the one place named (`6pm in Tokyo`: source Tokyo, target null) unless the words beside it say otherwise (`isVisitorsTime`): `my time`, `here`, `6pm to Tokyo`, `what time is it in Tokyo at 6pm`. Without a clock time the visitor is the source.
- **Days:** `DAY_READERS` (`parser-utils.ts`) is the one list of ways to name a day. `takeDuration` reads `in 2 hours` and `3 days ago`. `next week`, `this weekend` and `friday to sunday` mean their first day.
- **More than one answer can hold:** it is for one moment. `takeRange` keeps the start of `3-4pm`, `pickTime` the first of two others, and `pickDay` the most exact day. `convert` checks the other days against the answer: one that agrees is no news, and it can settle the year (`yesterday 5 january`, `14 march next year`). No day, duration or number is dropped unsaid: `notes` tells the card what was assumed or left out. What needs the place, such as `31 april` or a weekday beside a date, is noted in `convert`. Only a search with no time or day to go on (`25:00`, `45 march`) gives `problem`, which the error card shows.

**Entry point** (`src/engine/read-query.ts`): `readQuery()` is what the app, the OG handler and the eval call. It runs the parser, then splits a merged name such as `London NYC` in two when the whole is no known place and both halves are. A misspelled half counts too (`London Zrich`), unless the whole is itself a slip from a name (`san fransisco`, `paris frnce`); `London Zirch` splits only so that the error names the wrong word. That needs the resolver, so it cannot live in the parser. `loadPlacesFor()` beside it fetches the places a query names and the bundled table lacks; await it first, or a small place reads as not found. The parser drops filler words without a dictionary, so `readQuery()` tells it which words are one name (`Caxias do Sul`, `Belfast ME`): a time, a day or a connector beside a well-known place is never part of one (`Paris 17`). A city followed by a country or state is never split: `cambridge massachusetts` stays an error rather than becoming Cambridge, UK.

**Resolver** (`src/engine/resolver.ts`): Maps location strings to IANA timezones. A UTC offset (`utc+5:30`) resolves to itself ahead of the cache; otherwise a 7-layer pipeline: countries (`countries.ts`, answered with the time in the capital) → curated entities (cities and airports) → custom aliases → US states → TZ abbreviations → the city table (normalized O(1) lookup, keyed on both of a row's names) → the closest name among cities of 100,000 people (`closestCity`: one slip from five letters, two from eight; never for an everyday word). That is a guess: it is marked `fuzzy`, the card says so, and no rule can tell a slip from a place we lack. `suggestPlace()` (`place-choices.ts`) is what the error card offers instead: a city that starts this way, or the closest with one slip more, also beside its state or country. `searchCities()` feeds the settings. Returns primary match + alternatives for ambiguous cities (Portland OR/ME). Where a name is shared across zones, a ref carries its state or province as `region`, except for capitals. Uses FIFO cache (500 entries).

**Labels and choices**: `placeLabel()` (`src/engine/place-label.ts`) is the one way a place is written: narrowest first, country last, spelled by `countryLabel()`. `placeChoices()` (`src/engine/place-choices.ts`) lists what the card's menu offers, same-named cities or a country's other times, and labels each through the resolver so a row reads exactly as the card will.

**Converter** (`src/engine/converter.ts`): Luxon-based time math between two resolved timezones. Handles DST, temporal anchoring (auto-advances to tomorrow if specified time has passed), date modifiers, day boundary detection, and swap.

### The city table

Every place in GeoNames' `cities500`, with its other names.
`npm run cities:generate` reads `vendor/geonames-places.tsv.gz` and writes the
**head**, `city-data.generated.ts`: every city of 100,000 people, plus the smaller
places an answer needs before anything has loaded (capitals, curated cities, the
largest place in each zone of a country). About 137 KB as served.

All other names lie in about 4,000 **pieces** by their first letters, median 1 KB.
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
- A **hamlet** (at most 1,000 people, no seat of a district) fills a gap and never
  takes a name: not from a larger place, not from a big city one slip away, not
  from an English word. By such a name it is found only with its state or country.
  The generator marks these (`namesNotForHamlets`); `lookupCities` leaves them out
  and `lookupAllCities` has them.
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

### Key Hooks

- `useConversion` — orchestrates the full parser→resolver→converter pipeline, manages result/error/alternatives state
- `usePreferences` — wraps `useSyncExternalStore` over `src/lib/preferences.ts` (localStorage-backed pub-sub store for theme, timeFormat, homeCity)
- `useUrlState` — syncs the query (`?q=...`) or the answer (`?from=&to=&t=&d=`) to the URL for sharing and browser navigation
- `useLiveClock` — minute-aligned clock updates for live time display

### Aliases and Location Data

- `src/engine/entities.ts` — curated cities with their aliases (NYC, SF)
- `src/engine/countries.ts` — country names, capitals and codes; the one list of a country's other names, alone or behind a city (`Brno, Czechia`)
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

See [vendor/README.md](vendor/README.md). Never edit a generated file or a zone by
hand, and do not list a new difference in `vendor/known-differences.json` without
finding out which source is right.

## Testing

Tests live alongside source files in `src/engine/*.test.ts`, `src/lib/*.test.ts` and `scripts/*.test.ts`. Benchmarks in `src/engine/engine.bench.ts`.

Tests pin `Luxon Settings.now()` for reproducible DST-sensitive assertions. When writing time-dependent tests, always pin the current time.

`npm run eval` fails when a score drops below the baseline. Fix the regression, do
not rebaseline it. Do not write a rule for one question: a parser change has to help
the holdout, and its sealed questions are not to be read. See [src/engine/eval/README.md](src/engine/eval/README.md).

## Path Alias

`@/*` maps to `src/*` — configured in tsconfig.app.json, vite.config.ts, and vitest.config.ts. Use `@/engine/...`, `@/hooks/...`, `@/components/...` for imports.
