# 0006. Decisions by simulation, certainty equivalent and dominance against a baseline; no weighted score

Date: 2026-12-11. Status: accepted.

## Context
A weighted score hides trade-offs and invites tuning until the favourite wins. The brief asks for comparison across
expected value, downside, uncertainty, capital efficiency, time, complexity, reversibility and the person's limits.

## Decision
1. Each option is simulated (seeded Monte Carlo over its cash-flow model, with the person's time priced in) into a
   distribution of net present value and of capital at risk.
2. The choice set always contains the **baseline**: keep doing what the person does now, with capital at their
   stated or assumed outside return.
3. Hard constraints first: capital, hours, legal eligibility, a CVaR or ruin limit set by the person's risk attitude.
4. Dominated options are removed by first- and second-order stochastic dominance, using common random numbers.
5. Survivors are ordered by **certainty equivalent** under CRRA utility on total wealth and shown with the rest of the
   frontier (downside, capital, time to first evidence, reversibility), not collapsed further.
6. Where probabilities are not credible, named scenarios with minimax regret are shown beside the main result.
7. Spend on a staged option is sized by shrunk fractional Kelly at most, and never above the person's stated limit.

## Consequences
- "Nothing clears the bar" is an ordinary outcome: the baseline is on the frontier and nothing beats it.
- Results depend on wealth and risk attitude; when unknown they are assumed, labelled, and a question may be asked if
  the answer would change the choice (ADR 0007).
- Outputs are intervals at a precision the inputs support. A point estimate from assumed inputs is an audit finding.

## Revisit when
People using it cannot follow the frontier, or outcomes show the utility model orders options badly.

## Amended 12 December 2026: hours are charged for, not risked

Point 1 priced a person's time into every outcome and point 5 weighed the result against total wealth, so hours
could ruin a person who lost no money. Since experiment E11 each outcome is split. With `cash` the money result and
`net` the result after hours at the person's price: the part weighed is `max(net, min(cash, 0))` and the part only
charged for is `net − weighed`. The worth of an option is the certainty equivalent of the weighed part against
capital plus the average of the charged part. Three properties hold and are tested: an option whose takings cover
its hours in every outcome is never worth less than nothing; the worth never falls when any outcome gets better;
only money lost counts toward ruin and CVaR. With no risk aversion nothing changes.

The first rule tried (take the allowance for risk on money before hours, then charge average hours) broke the first
property, because hours and takings rise together. It is recorded in `docs/EXPERIMENTS.md` and is not to be
brought back.

A person's price for an hour is a figure about them like any other: a rate they charge is kept as the most a spare
hour could be worth, with a range from nothing up to it, until they say what a spare hour is worth to them. Where
an option is worth taking at some price inside that range and not at the rate, the verdict waits on the question
if the answer could be worth the wait.
