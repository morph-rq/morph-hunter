# 0004. The Opportunity Genome is an executable object with operators

Date: 2026-12-11. Status: accepted.

## Context
A written opportunity cannot be simulated, compared structurally, or checked for what it leaves out. Ledger 04:
ideas judged on the pitch look better than they are; they must be scored after a cheap execution step. Ledger 03:
opportunity theories reduce to a few typed operations (relatedness, cost-curve crossings, recombination, affordable
loss, limits to arbitrage).

## Decision
A genome is typed data that code can run:

- **mechanism**: the kind of value creation (from an extensible list: spatial or temporal arbitrage, transformation,
  aggregation, intermediation, risk transfer, information advantage, cost collapse, capacity utilisation, regulatory
  change, bundling or unbundling, productisation) and who pays for what.
- **persistence**: why the gap exists and has not closed, as typed barriers, each tied to evidence. Unsupported means
  suspect.
- **quantities**: named uncertain values, each a distribution or a formula in a small expression language over other
  quantities, with a *basis* (`evidence`, `reference-class`, `user`, `assumption`) and an optional link to a world-model
  claim.
- **cashflow**: dated lines whose amounts are expressions; this is what the simulator runs.
- **requirements**: resources needed, with what changes if the person already has one and what it costs to acquire.
- **produces**: capabilities and assets the opportunity creates (the hook for recombination).
- **assumptions** and **killConditions**: what must be true, and observable conditions that end it.
- **stages**: the execution path as options, each with a cost, a duration, what it resolves and whether it is
  reversible.
- **enablers**: conditions on the world that make it possible now (the hook for unlock detection).
- **lineage**: parents, operator and strategy that produced it.

Operators are pure functions returning new genomes: `compare`, `decompose`, `recombine`, `mutate`, `adapt`,
`transfer`, `stress`, `learn`. Models may propose a genome as JSON; it is accepted only if it validates (references
resolve, no cycles, units and ranges sane) and never executes code.

## Consequences
- Every number in a report traces to a quantity, its basis and its evidence.
- Recombination and transfer are mechanical and testable, and can still produce nonsense; the verifier and the
  simulator are what stand between a child genome and a recommendation.
- Some opportunities (creative work, relationships) fit the cash-flow form poorly. The form forces their assumptions
  into the open, which is the point; it does not make them predictable.

## Revisit when
Real use shows a recurring opportunity shape the fields cannot express.
