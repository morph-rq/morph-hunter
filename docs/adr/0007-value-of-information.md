# 0007. Value of information is the one currency for research, questions, experiments and alerts

Date: 2026-12-11. Status: accepted.

## Context
An agent can always research more, ask more and notify more. Ledger 02: research depth is a risk (supported citations
fall as tool calls grow). Ledger 04: a mistimed interruption costs more trust than a good one earns. Ledger 03: EVPI,
EVPPI and EVSI are computable from one Monte Carlo sample.

## Decision
Every choice about attention is put to the same test: expected improvement in the decision from knowing something,
minus the cost of finding out.

- **Which assumption matters**: per-quantity EVPPI from the existing draws.
- **Which experiment next**: EVSI of concrete experiment types (their cost, duration and precision) net of cost;
  prefer small reversible ones.
- **Whether to keep researching**: stop when the best net value is not positive.
- **Whether to ask the person a question**: the decision's sensitivity to the unknown fact, against the nuisance of
  asking.
- **Whether a change deserves an alert**: only if it moves a held decision or opens one.

## Consequences
- Research budgets adapt to the stake: a small reversible opportunity gets little, a large irreversible one gets more.
- The estimates are only as good as the model of the decision; a missing option or quantity has no measured value.
  The attacker role (ADR 0008) exists partly to add what the model left out.
- Binning-based EVPPI is noisy for small effects; thresholds must allow for Monte Carlo error.

## Revisit when
Measured research cost and outcome data allow the nuisance and cost parameters to be fitted instead of assumed.
