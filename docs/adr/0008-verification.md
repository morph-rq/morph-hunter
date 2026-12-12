# 0008. Verification by deterministic audits, a stake-scaled evidence bar and a clean-context attacker

Date: 2026-12-11. Status: accepted.

## Context
Ledger 04: self-critique lowers accuracy, consensus debate drifts to agreement, models almost never volunteer "no
opportunity here", and an LLM judge cannot be the fitness function. Ledger 02: debate gains are mostly voting.

## Decision
1. **Audit battery** in host code over the genome, its evidence and its simulation. Each audit returns a finding with a
   severity (`block`, `warn`, `note`) and the evidence for it.
2. **Evidence bar**: the number of independent origins and the credence required for critical assumptions rise with the
   share of wealth at risk and with irreversibility. Below the bar the verdict cannot be `pursue-staged`.
3. **Attacker**: a role with a clean context (it sees the genome and the evidence, not the reasoning that produced
   them) that proposes counter-hypotheses and the checks that would confirm them. Its output is a list of checks to
   run, not a vote.
4. The **verdict** is typed and derived by rule from findings, the bar and the decision analysis:
   `pursue-staged`, `test-first`, `monitor`, `reject`, `insufficient-evidence`.

## Consequences
- The system rejects on rules it can show. It will reject some good opportunities whose evidence is thin; the answer
  to that is the cheapest test, which the verdict names.
- Audits encode judgment (what counts as too good, which cost categories must be present). They are versioned, tested
  and measured on the benchmark's traps, including the rate at which they kill real opportunities.

## Revisit when
The benchmark shows an audit kills more good opportunities than traps.

## Amended 12 December 2026: a seller's figure alone

The revisit condition was met for one audit. Experiment E3 showed that the rule "an input whose only figure comes
from a sales page stops the opportunity" gave up more money on good opportunities than it saved on bad ones in two
settings of three, and repair 6 made a named test something a person can act on. The rule is now:

- A figure that only sources with something to sell give is **set aside**. It is no part of any estimate. The input
  keeps its usual range where the template has one and stays open where it has none.
- The seller's claim is kept beside the estimate as the most the idea is said to be. If the idea does not pay even
  with that figure taken as it stands, it is rejected. If measuring the real figure would cost more than the claim
  is worth, it is rejected.
- Otherwise the verdict is `test-first`, naming the cheapest test that measures the open input. That test is not
  given a value in money: there is no belief to start from, and a seller's figure is not one.
- The person's own result on such an input becomes the belief, with the error the test states.
- With no test to name, the verdict stays `insufficient-evidence`.

A finding that blocks still rejects. What changed is that "only a seller says so" is no longer one of them.
Tests: `tests/verify.test.ts`, `tests/tested.test.ts`, `tests/session.test.ts`, `tests/bench.test.ts`. Measured in
E6 (`docs/EXPERIMENTS.md`).

## Amended 12 December 2026: what a warning is

Decision 1 gave findings three severities and decision 4 derived the verdict "by rule from findings". As built, the
rule read a block and one warning; the rest were printed and changed nothing (critique 3.5). The severities now mean
what they do:

- `block`: the opportunity is rejected.
- `warn`: something the numbers cannot allow for. There are nine kinds, each with one effect, in the table
  `WARNING`. *Ask* (eligibility, hours, liquidity, affordable loss): the verdict is `insufficient-evidence`, the
  person has to say first, and the question is put. *Watch* (an enabler, a condition that would end it):
  `monitor`. *Doubt* (no reason the gap is open, a cost left out, too good): `pursue-staged` limited to a first
  stage that can be undone, or `insufficient-evidence` where it cannot. A warning never rescues a reject.
- `note`: said, and moves no verdict by itself, because another mechanism already counts it: the evidence bar (a
  single source), a wider range (old evidence, sources that disagree), the unfavourable case (an unmeasured
  input), the estimate (a figure far from what is typical), setting aside (a seller's only figure).

An audit cannot raise a warning that the table does not list. Tests: `tests/verify.test.ts`,
`tests/pipeline.test.ts`, `tests/world.test.ts`. Measured in E10: no verdict of the benchmark's moved, so the
revisit condition above can say nothing about these rules yet.

## Amended 12 December 2026: what is at stake

The evidence bar scaled with hours priced at the person's rate plus cash, as a share of savings. Since experiment
E11 it takes the larger of two shares, each for the first stage only (what goes in before the first chance to
stop): money that could be lost against savings, and hours against a year of the person's spare hours. From 5% a
figure the verdict rests on needs a second independent source or a test of the person's own; above 20% it needs
both kinds. The two pairs of thresholds are the same by judgement, not by measurement.

A consequence, measured: far fewer opportunities are asked for a second source (41 of 300 on development seeds,
from about 155), and tests the bar used to force are no longer run. Most of the opportunities those tests turned
down were real losers. The bar had asked for them for a wrong reason, and it is not the mechanism that should: the
worth of checking a figure from one source belongs to the value-of-information step, which at the time believed
such a figure too firmly (repaired in E12, below). The thresholds were not moved to hide this.

Where an opportunity's larger setting would raise the bar and so lower the verdict, the smaller setting is advised
and the larger one is named with what it would need.

## Amended 12 December 2026: a test worth its cost comes first (experiment E12)

Until now a test was proposed only where the opportunity did not clear as it stood: the evidence bar was not met,
the unfavourable case failed, or the value was not above nothing. An opportunity that cleared went ahead even
where a short test was expected to save more than it cost. The rule is now (`src/verify/assess.ts`, `decide`):

- Where the best test's worth less its cost is more than the standard error of that estimate, the verdict is
  `test-first` whether or not the opportunity clears. The reason is one of `test:bar`, `test:stress`,
  `test:worth` (it clears, and the test is still worth more than it costs) or `test:value`.
- Nothing else about a go-ahead changed, and no threshold of the evidence bar was moved.

Measured in E12 on development seeds: 19, 26 and 19 go-aheads became tests in the three settings, most of them
real losers; tests asked for rose by half to two thirds; money earned after tests did not move by more than
chance in any setting. The rule written before the run said it stays unless that money fell by more than chance,
and it did not. Revisit if the confirmation run or real outcomes show the tests cost more than they save.
Test: `tests/verify.test.ts` ("a test worth more than it costs comes first even where the opportunity clears").
