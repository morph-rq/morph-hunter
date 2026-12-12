# 0005. World model: claims with epistemic status, fusion over independent origins

Date: 2026-12-11. Status: accepted.

## Context
Ledger 02: models credit a paraphrased cluster of one false page like independent evidence, launder weak-origin claims,
and are near chance at telling reliable from unreliable sources; prose handoffs lose provenance warnings. Ledger 03:
model-proposed causal edges have high recall and poor precision.

## Decision
- Knowledge is **claims** (`subject`, `predicate`, `value`, validity interval, recorded time) with a status:
  `observation`, `causal`, `assumption` or `speculation`. Status is set by host rules from where the claim came from,
  never by a model's say-so.
- Each supporting or contradicting source has an **origin**. Credence is computed in log-odds over independent origins;
  several sources of one origin count once.
- Numeric observations are pooled into a distribution whose spread grows with disagreement and shrinks only with
  independent origins.
- Causal edges proposed by a model enter as `causal` hypotheses with low weight until evidence supports them.
- A dependency index links genome assumptions to claims.

## Consequences
- Credence is reproducible and explainable ("two independent origins for, one against").
- Origin assignment is itself fallible: syndicated or lightly rewritten content can look independent. The default when
  unsure is to merge origins (fewer, not more).
- The model is not a probabilistic graphical model; it is deliberately simple arithmetic that can be audited.

## Revisit when
Outcome data show the fused credences are miscalibrated in a way a better dependence model would fix.

## Amended 12 December 2026: pages describe a market, and a usual range can be wrong too

The line "numeric observations are pooled into a distribution" stands. What is done with that distribution when an
opportunity is assessed changed, because the critique reproduced three faults in it (`docs/CRITIQUE.md` 3.3): one
forum post moved a usual range of 2% to 13% with no conflict shown, a result described as "widened to cover both"
contained neither, and a range that describes a market was used as one person's own figure. The rule is now
(`src/genome/pool.ts`):

- **Pages estimate the market's figure. The person's own figure differs from it by a spread no page can settle.**
  Where the template gives a usual range, half of its variance is taken to lie between one person and the next in
  the same market. Where it gives none, a declared default is used (about 30% either way for an amount). A template
  can say a quantity is the same for everyone: a posted price is. The wider range keeps the market's mean, so the
  allowance by itself makes nothing look better or worse on average.
- **A usual range and a set of pages can each be wrong.** Three cases are weighed: both are right; the pages are
  right and the usual range is not about this market; the pages are wrong. How far the pages are believed
  beforehand comes from what kind of sources they are and how many independent ones agree (`World.backing`), not
  from which of the two ranges happens to be the narrower. How well each case explains the gap between the two
  settles the rest, by Bayes' rule.
- **The range kept is that of the belief "one of these cases".** When the pages and the usual range cannot both be
  right, the range does reach both, the input is marked as a conflict, and the report says in a sentence what each
  side says and what chance the pages were given.
- A figure only sellers give is still set aside (ADR 0008, amendment).
- **A seller's figure beside anyone else's is left out** (added 12 December 2026, experiment E9). A numeric figure
  from a source whose kind is less reliable than a coin flip, which today means a page recognised as a seller's,
  has no part in the pooled estimate or in how far the pages are believed when any better source gives the
  figure. Before this it was pooled with a wide spread and pulled the estimate towards it, while the same source's
  word on a yes-or-no claim counted for nothing; the two rules now agree. The person is shown the figure and told
  it was left out, and it is still listed as contradicting the rest when it is far enough from them. No direction
  is assumed: the rule does not say a seller's figure is too high. The left-out figure has no say in the scale the
  others are read on either. What it costs: where the seller is right and
  the other source is wrong, the estimate rests on the weaker of the two (`docs/LIMITATIONS.md`).

What this costs, and what is not known:

- The numbers are declared, not measured: an 80% chance that a usual range applies to the market in front of us,
  half of its spread between people, the default spreads, how wide "wrong" is. The benchmark that checks coverage
  was written by the same author, who knows how far its people are made to differ from its markets. The defaults
  were not set from the generator's values and were left alone after the first look at coverage; E7 reports what
  coverage they give, including where it is too wide.
- A belief with three cases is kept as one range of one shape, with the mixture's mean and variance. Two humps
  become one wide one.
- A wider range for the person's own figure raises the simulated value of any plan that can be stopped after a
  cheap first stage. Where the person's figure is in truth the market's, that extra value is not there.

Tests: `tests/pool.test.ts`, `tests/genome.test.ts`, `tests/world.test.ts`, `tests/report.test.ts`,
`tests/web.test.ts`, `tests/pipeline.test.ts`. Measured in E7 (`docs/EXPERIMENTS.md`).

## Amended 12 December 2026: with nothing usual, the sources can still be wrong (experiment E12)

Where a template gives a usual range, the three cases above already allow for wrong pages. Where it gives none,
which is every price and most amounts, the pooled figure was believed as it stood: one forum post gave a range
as firm as two reports that agree. E11 showed what that costs, a check on such a figure looked worthless. The
rule is now (`src/genome/pool.ts`, `POOLING.wrongSpread`):

- The belief is two cases. With the chance that the sources are right (their backing, held between 2% and 98%)
  it is the range as before. With the rest it is the same average with a declared extra spread: 1 on the log
  scale for an amount, 1.5 on the logit scale for a share, 3 for a plain number.
- It is kept and drawn from as two cases (`Dist` of kind `mixture`, `src/econ/dist.ts`), not flattened into one
  shape. The earlier note that a belief with cases is kept as one range still holds where a usual range exists.
- No direction is assumed: the wrong case does not say the source is too high.
- The report says what chance the range allows that the one source is wrong.

What this costs, measured in E12: ranges for a weak single source hold the truth more often (34 of 39 from 28),
and the long upper end of the wrong case raises the average payoff of opportunities that earn much more at a high
figure than they lose at a low one. Doubt about a source then reads as a reason to act, which is wrong and is not
repaired (`docs/LIMITATIONS.md`). The spreads are declared, not measured, and were not moved after the run.
