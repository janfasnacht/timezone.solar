# The parser eval

`npm run eval` scores the parser over `src/engine/__fixtures__/parser-eval.json`
and compares the result against `parser-eval.baseline.json` next to it. No case
is asserted individually — a failing case is printed with got-vs-expected but
does not fail the run. What fails the run is a difference from the baseline, and
the message says which of four kinds it is:

- **regression** — a number went down. Fix it; do not rebaseline.
- **fixture** — the ground truth was edited, so the scores are measured against
  a different exam. Review that diff on its own terms before reading the scores.
- **shape** — a metric appeared or disappeared, usually a new difficulty tag.
- **improvement** — a number went up, or a different case now fails. Not a
  failure, but the baseline has to be updated in the same change so the diff
  shows what moved.

The eval harness typechecks under `tsconfig.eval.json`, which also covers
`scripts/`. `tsconfig.app.json` excludes `src/engine/eval`, `adapter.ts` and
every `*.test.ts`, so without that reference the code gating CI is not itself
checked — which is how `scripts/generate-eval-queries.ts` was able to stop
compiling unnoticed.

The scorecard reports two different things and leads with the second:

- **Extraction accuracy** — did the parser pull the right strings out. This is
  the number the eval measured for its first year, and it is blind to where
  those strings land.
- **Answer rate** — did the parse succeed *and* every name it produced resolve.
  This is what a user experiences; anything else is an error card. It sits well
  below extraction accuracy and the gap is the point.

A case may also carry `expectedSourceIana` / `expectedTargetIana` /
`expectedAmbiguous`. These are optional: `undefined` means nobody annotated the
case and it is not scored, `null` means the name must *not* resolve. Annotated
cases feed `resolution.*`.

The baseline gates every headline and per-tag accuracy, the resolution metrics,
answer rate, and tier safety and accuracy. Latency and complexity are printed
but not gated: latency is not reproducible across machines.

Every gated metric is a rate where **higher is better** — `compare.ts` reads any
decrease as a regression and has no notion of direction. A count of harms must
therefore be recorded as its complement (`confidentAnswerable`, not
"confidently unresolvable"), or the gate inverts and a fix reads as a break.

The baseline records the case count and **two** hashes. `expectationsHash`
covers what the parser should extract; `resolutionHash` covers where names
should land. Keeping them apart means the CI output says which kind of
ground-truth edit happened — re-annotating a resolution does not disturb the
extraction hash. Both ignore `notes`, `persona`, `difficultyTags` and
`provenance`: those describe a case, they are not the case.

Do not mark a known failure as expected. A case marked that way goes quiet when
it starts passing, and says nothing about a different case breaking. If the eval
ever reaches 100%, the set has stopped measuring anything.

## The holdout

The cases above are written by whoever changes the parser, so a rule made for one
question passes the case made from it. `holdout.eval.ts` therefore scores questions
that other people wrote (`vendor/questions-*.json`), split by a hash of their text:

- **Tuning half:** failures are printed. Read them and fix causes that repeat.
- **Sealed half:** only the counts are printed. Do not read the questions, and do not
  score each small edit against them. If the tuning half improves and this does not,
  the change fits the questions and should go.

A change to the parser belongs in only if it helps questions nobody wrote it for.
