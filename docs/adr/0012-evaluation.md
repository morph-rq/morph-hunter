# 0012. Evaluation on planted-truth worlds with fixed baselines before any claim

Date: 2026-12-11. Status: accepted.

## Context
Ledger 04: economic simulations get gamed, public agent benchmarks carry large errors, and a credible opportunity
benchmark needs planted truth, a frozen corpus scored later, blind human grading and scam decoys. Ledger 02: public
search benchmarks are contaminated.

## Decision
- **Track A (built first)**: seeded synthetic worlds. A generator writes documents (true, false, copied, stale) and,
  separately, the ground-truth economics of each planted opportunity and trap. The system sees only the documents and a
  profile. Metrics: recall of real opportunities, rejection of traps, calibration of stated probabilities, realised
  value of the decisions under the ground truth, research cost. Arms at equal budget: always-pass, always-pursue,
  face-value (believes headline claims), the full system, and ablations (no audits, page-count fusion, no value of
  information). Development seeds and held-out seeds are separate.
- **Track B (planned)**: a real corpus frozen at a date, scored against outcomes months later.
- **Track C (planned)**: blind grading by practitioners.
- Model arms (direct prompting, a general research agent) run on the same tasks when a model endpoint is configured.
- No comparative claim is made in this repository without a run recorded in `docs/EXPERIMENTS.md`.

## Consequences
- Track A measures the decision and verification kernel on a world we wrote, which favours us; it is a regression
  gate and an ablation tool, not proof of real-world value. That is said wherever its numbers appear.
- The generator and the system share no code beyond types, and the system never reads the ground-truth file.

## Revisit when
Track B data exist; then Track A becomes the regression suite only.
