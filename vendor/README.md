# Vendored data

Third-party data ships in this repo, so it is a dependency like any other and is
maintained like one. `manifest.json` is the record; everything below is how it is
kept true.

## Policy

Every external dataset — a vendored file, or an npm package whose payload is
data rather than code — has an entry in `manifest.json` carrying:

- **A pin.** A git commit SHA, or an exact npm version. Never a branch, never a
  caret range: a dataset that moves under you changes the app's answers on
  install, and that has to show up as a diff.
- **Source, license and attribution.** Recorded next to the data, not inferred
  from the URL it came from.
- **Its generated artifacts**, and the command that rebuilds them.

A generated artifact must depend only on its vendored input, not on the clock, the
environment or the network, because the check regenerates it and compares byte for
byte. Follow `scripts/lib/airport-data.ts` and `scripts/generate-airports.ts`.

## Where a zone comes from

We do not decide what time a place keeps. Two sources do, and their zones are
taken unchanged:

- **For a point on the map:** the boundaries of
  [timezone-boundary-builder](https://github.com/evansiroky/timezone-boundary-builder),
  read through `geo-tz`.
- **For a country:** the IANA time zone database, `zone.tab`. Its successor
  `zone1970.tab` merges countries, and would answer Norway with `Europe/Berlin`.

If a source is wrong, report it there and take the fix with its next release.

The boundary map was chosen over the zones GeoNames lists for its places. They
disagree on 119 of 172,632 places (2026-12-29). In the largest group, 41 places in
Mongolia, the time zone database's own description of `Asia/Hovd` agrees with the
map. GeoNames also puts Fernando de Noronha on mainland time. The map has errors
of its own within a few kilometers of a border.

A city or airport takes the map's zone if `zone.tab` lists it for the country, and
the first listed where the map records several in use, as in Xinjiang. Close to a
border the map can land in the neighbor's zone; then the zone GeoNames files
decides, if `zone.tab` lists it. Otherwise the map stands. `zoneOf()` in
`scripts/lib/geonames.ts` implements this.

`known-differences.json` lists where that differs from the map, where it differs
from GeoNames, and which times of a country no place in GeoNames keeps.
`scripts/timezones.test.ts` fails on a difference that is not listed, and on a
listed one that is gone. An entry records a disagreement; it never changes a zone.

## Checks

Two checks keep the record honest:

```sh
npm run vendor:check       # offline: does the tree match the manifest
npm run vendor:upstream    # network: has upstream moved, and would output differ
```

`vendor:check` runs in CI through `scripts/vendor.test.ts`. It fails when a
vendored file no longer hashes to what the manifest records, when a pinned npm
version drifts, and when a generated artifact does not regenerate byte-for-byte
from the input it names — so a stale artifact is a build failure, not a slow
divergence.

`vendor:upstream` runs weekly from `.github/workflows/vendor-upstream.yml`. It
compares each pin against upstream's current head and opens an issue only when
regenerating would actually change what ships. A commit that leaves the output
identical is not news. For the time zone database and the boundary map it compares
releases, and names the countries and places whose zone the new one changes.

To refresh a dataset: update the file, regenerate, then
`npm run vendor:check -- --write` and set the new commit in `manifest.json`.

## openflights-airports.dat

Source: `jpatokal/openflights`, `data/airports.dat`
Pinned at `e3bc6de` (2019-05-13) — the last commit to touch that path
License: Open Database License (ODbL) v1.0
Attribution: © OpenFlights.org

Generates `src/engine/airport-data.generated.ts` via `npm run airports:generate`.
Generation is a pure function of this file — no clock, no network — which is what
lets the test regenerate and compare.

Columns (no header in the file):

1. Airport ID
2. Name
3. City
4. Country
5. IATA (3-letter, `\N` if absent)
6. ICAO (4-letter, `\N` if absent)
7. Latitude
8. Longitude
9. Altitude (feet)
10. Timezone (UTC offset, decimal hours)
11. DST (E/A/S/O/Z/N/U)
12. Tz database time zone (IANA, `\N` if absent)
13. Type (airport / station / port / heliport / unknown)
14. Source

To refresh:

```sh
curl -fsSL -o vendor/openflights-airports.dat \
  https://raw.githubusercontent.com/jpatokal/openflights/<commit>/data/airports.dat
npm run airports:generate
npm run vendor:check -- --write
```

## geonames-places.tsv.gz

Source: [GeoNames](https://www.geonames.org) daily dump, taken 2026-12-30
License: CC BY 4.0, credited on the About page

GeoNames publishes no versions, so the pin is this file. It is a reduced extract:
every place in `cities500` with its region, population, zone and names in Latin
script, after one line per country. `scripts/extract-geonames.ts` says which names.

Generates `src/engine/city-data.generated.ts` via `npm run cities:generate`, and
in every build the pieces that load on demand.

To refresh, download the files `manifest.json` names, unpack them into one
directory, and:

```sh
npm run geonames:extract -- <directory>
npm run cities:generate && npm run countries:generate
npm run vendor:check -- --write
```

Then set the new date in `manifest.json`.

## zone.tab

Source: IANA time zone database, release 2026f. Public domain.

Generates `src/engine/country-zones.generated.ts` via `npm run countries:generate`,
together with the boundary map, which says which of a country's zones its capital
is in.

To refresh:

```sh
curl -fsSL -o vendor/zone.tab https://data.iana.org/time-zones/tzdb-<release>/zone.tab
npm run countries:generate
npm run vendor:check -- --write
```

Then set the new release in `manifest.json`.

## npm-sourced data

`world-atlas`, `geo-tz` and `wordlist-english` are pinned to exact versions in
`package.json`. The last two are development dependencies: they run when generating
and testing, and never ship. `wordlist-english` holds SCOWL's English words, which
keep a hamlet called Quarter from answering for the word. `vendor:check` fails if one grows a range or if the installed
version disagrees with the manifest; `src/engine/city-count.test.ts` separately
guards the city count the docs claim.

## questions-massive.json, questions-clinc.json

Sources: [MASSIVE](https://github.com/alexa/massive) 1.1 (CC BY 4.0) and
[CLINC150](https://github.com/clinc/oos-eval) (CC BY 3.0). Changed: only the
questions about the time in some place are kept, with labels of our own.

Questions people wrote for a voice assistant, 441 in all. A language model that had
not seen the parser labeled the places and the time in each. Left out are those that
spell a time as speech, `ten p. m.`, and those that name the assistant.

`npm run eval` reads them as a holdout, see `src/engine/eval/README.md`. **Do not
read the questions marked `sealed`.** Tests only; none of it ships.
