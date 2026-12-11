# 0011. Discovery by typed strategies and a cheap archive, with repeated sampling as the baseline

Date: 2026-12-11. Status: accepted.

## Context
Ledger 04: plain repeated sampling matched an evolutionary system on most problems at equal cost; near-duplicate
rejection gave most of the gain; default prompting yields about 5% unique ideas; diversity comes from procedure.

## Decision
- Candidates come from **strategies**, each a function `(world, profile, templates) → genomes` with a stated reason:
  `unlock` (enabling conditions newly true together), `resource-first` (start from what the person has idle),
  `shock` (a recent change and what it makes cheaper or scarcer), `transfer` (a mechanism working in one domain, moved
  to another where its preconditions hold), `constraint-removal` (recombine so one option's surplus meets another's
  binding constraint), `anomaly` (price or margin dispersion), and `model` (free proposals, validated).
- An **archive** keeps the best candidate per cell of (mechanism × capital band × time-to-evidence band) and rejects
  structural near-duplicates. Coverage of cells is a reported metric.
- Fitness is the decision analysis after verification, never a model's opinion.
- Each strategy is compared against repeated sampling at equal cost before it is credited.

## Consequences
- Discovery without a model is limited to the templates and what the world model holds; that is stated in reports.
- The archive is small and inspectable; no embeddings are needed for duplicate rejection at this size.

## Revisit when
The archive grows beyond what structural distance can separate, or a strategy never beats the baseline.
