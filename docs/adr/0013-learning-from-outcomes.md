# 0013. Learning from outcomes: results move where the next forecast starts, and nothing else

Date: 2026-12-12. Status: accepted as a mechanism; whether it helps is experiment E13 in `docs/EXPERIMENTS.md`.

## Context
The brief (§14) asks that the system learn from economic reality, evaluated point in time, and that it "never modify
core safety, permission or financial constraints through autonomous self-improvement". Until now forecasts were
written down and scored, and nothing was learned from a score (`docs/CRITIQUE.md`, §6). The confirmation run C1
found the forecasts too hopeful wherever the world is harsher than the usual ranges the templates start from. A
person whose results keep coming in below what is usual was told the same usual range every time.

## Decision
One thing is learned: **for an input of a kind of venture, how far this person's results have come in from the usual
range.** `src/learn/experience.ts`.

- **Nothing is stored.** Lessons are worked out each time from the two records that already exist: the forecasts
  with their outcomes, and the person's own test results. A result taken back takes what it taught with it. A hunt
  dated in the past sees only the results that were on record by then.
- **Each forecast of an input keeps its footing** (`Footing` in `src/learn/forecasts.ts`): the middle and spread of
  the forecast on the scale the input is held on, the spread of the usual range, how far the forecast rested on the
  usual range (1 where nothing else was known, near 0 where sources settled it; measured by moving the usual range
  and seeing how far the forecast follows), and how far an earlier lesson had already moved it.
- **A result is a miss against the forecast, not against the usual range.** Ventures get results because their
  forecasts looked good, so results set against the usual range would flatter it. A miss counts for as much as its
  forecast rested on the usual range.
- **The update is Bayes' rule for normal figures.** The belief about the shift starts at none, with a spread of half
  a usual spread. Each venture's input gives one result: its outcome if it has one, else the person's own tests of
  it read as one figure with its own inexactness.
- **Limits, fixed in the source and frozen at run time** (`LEARNING`): nothing moves before three separate results;
  no range is ever moved by more than two of its own spreads; the moved range is made wider by how unsure the lesson
  is, placed so that being less sure does not raise the mean.
- **An input is never taught by its own result.** A person's test of an input is applied to that input directly
  (`src/genome/tested.ts`). If it also moved the range the test is applied to, it would count twice.
- **Applied before the sources are weighed in**, and only to an input that rests on a usual range. A figure the
  person stated, a tested figure and a figure with no usual range are untouched. The report says beside the input
  that its starting point was moved, which way and from how many results.
- **It can be switched off** (`learn: false` on a session, `--no-learn` on the command line), and asked about
  ("what have you learned", `hunter lessons`).

## What it cannot do
`src/learn/experience.ts` imports arithmetic and types only; a test pins the list. It reads and writes no
permission, approval, bar of evidence or rule for going ahead. The constants above are not learned and no code path
writes them. Learning changes one kind of number, a starting range, inside declared bounds, visibly.

## Consequences
- The numbers in `LEARNING` are declared judgement, like those in `POOLING`. E13 tests the mechanism with them as
  written; it does not tune them.
- Lessons are per person: the record is one workspace's. Nothing is learned across people, and the kinds of venture
  are the templates', so a lesson about one rental is carried to every rental. That is the model's main assumption
  and its main risk: three bad rentals in one town lower the start for a rental in another.
- An outcome recorded for a venture does not yet act as a test of that same venture's input. It teaches the others.
- Only inputs with a usual range can be taught. Prices that rest on sources alone have none.
- Binary forecasts ("the first stage passes") are scored as before and teach nothing here.

## Amended before E13 ran (12 December 2026)
Three faults were found by reading the code against the plan for E13, and repaired before any run of it.

- **One result per input.** An input that stands in a plan and in a plan joined to another is kept under one key,
  and one test of it gave two results. `observationsOf` now keeps one result per input: its outcome if it has one,
  else its test.
- **A counted share's outcome is a count.** "None rented in twelve days" was read as a share of exactly zero, which
  lies at the far end of the log-odds scale and came with no doubt at all. A forecast of a share the first stage
  counts now keeps over how many goes it counts it (`Footing.goes`), and the outcome is read as that count, with
  the half-success-half-failure allowance and the doubt a count of that size has.
- **No one result swings a lesson.** A result's miss counts for at most `LEARNING.maxMiss` (3) spreads of its own
  forecast. A mistyped figure, or one freak stage, cannot move a usual range far.

## Revisit when
E13 shows it hurts where the usual ranges are right; or real outcomes exist, which would let the prior spread and the
three-result rule be measured instead of declared.
