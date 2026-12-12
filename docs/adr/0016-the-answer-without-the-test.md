# 0016. The answer without the test

Date: 2026-12-12. Status: accepted as a rule; what it changes in the benchmark is experiment E16 in
`docs/EXPERIMENTS.md`.

## Context
Since E12 a test that is worth more than it costs comes before a go-ahead, whether or not the opportunity clears as
it stands. The verdict then reads "test first", names the test, and says nothing else.

That leaves a person who will not run the test with nothing to act on. In one case that is plainly wrong by the
system's own figures: the rule `test:worth` fires where the opportunity clears every check as it stands and the
test is only expected to add to it. Someone who reads "test first", does not test, and so does nothing, has been
talked out of an opportunity the system itself rates as worth starting.

Two fresh benchmark runs showed the cost (E14 and E15 in `docs/EXPERIMENTS.md`). Where the person differs from the
market, the first verdict alone, with no test run, earned £313 and £623 a world less than a plain rule that goes
ahead when the simulated average is above zero. On development seeds, read rule by rule, part of that gap sits in
`test:worth`: 26 plans the plain rule went ahead on and the system held for a test, 13 of them worth taking.

The larger part sits elsewhere, and this decision does not touch it: plans where the only figure for a price comes
from someone with something to sell. See "What it leaves alone".

## Decision
A verdict to test first also carries the answer for a person who will not run the test: what the same rules say,
in the same order, with no test on offer (`Assessment.untested`, from `withoutTest` in `src/verify/assess.ts`).

- **It is the same rules, not new ones.** `decide` is run a second time with an empty list of tests. No threshold
  was added and none was moved. By rule that asked for the test, the answer without it is:

  | Asked for by | Without the test |
  |---|---|
  | `test:worth` (clears as it stands) | go ahead on the first stage; only as far as the first stage if a doubt stands; leave it if what is left without the test is too small to matter |
  | `test:stress` (turns negative in the unfavourable case) | the first stage only, where it can be undone; otherwise leave it |
  | `test:value` (does not pay as it stands) | leave it |
  | `test:bar`, `bar:test` (too little evidence for the stake) | commit nothing yet |
  | `open-input:test`, `sales-only:test` (no figure to start from) | nothing to decide on; commit nothing |

- **It is said beside the test, never instead of it.** The verdict, its cause, its reasons and the test named are
  unchanged. The report adds one sentence under the test ("If you would rather not run the test, ..."), and the
  page a part headed "Without the test". Opportunities are ranked and chosen as before.
- **Only a verdict to test first carries it.** Every other verdict already is the answer without a test.

## What it leaves alone
- **A seller's figure is still not an estimate.** Where the only figure for an input comes from a seller, there is
  no simulation and no answer without the test beyond "commit nothing". On development seeds this is where most
  of the plain rule's lead is: two worlds in 150 where a seller's price turned out to be about right and the plan
  paid £29,832 and £46,709. The plain rule takes a seller's page at face value and lost money on 9 of the 15 such
  plans it went ahead on. Whether taking a seller's word pays on average is a property of the worlds the
  benchmark's author wrote, and the system is not being changed to act on a seller's word because those worlds
  reward it. The cheap test of that figure is the system's answer, and with tests run it takes those plans.
- **The evidence bar.** A person who would rather not test does not thereby have enough evidence. A first stage
  that can be undone is not yet counted as a test of the figures the bar is short of; that is a separate question
  (`docs/NEXT_ACTIONS.md`).
- **The first verdict in the benchmark.** The arm `hunter` still counts "test first" as not going ahead, so every
  earlier record stays comparable. A new arm, `hunter-untested`, is the person who runs no test and does what this
  answer says.

## Consequences
- A person who will not test is no longer left with nothing where the system's own figures say start.
- Without a test, more opportunities are started on figures a cheap test would have checked. Some of those lose
  money that the test would have saved. E16 measures both sides on worlds not used before.
- The answer is one more sentence in a report that is already long for an opportunity with a test to run.
