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
