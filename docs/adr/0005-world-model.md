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
