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
