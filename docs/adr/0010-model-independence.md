# 0010. Model independence through roles with validation, repair and a deterministic fallback

Date: 2026-12-11. Status: accepted.

## Context
Ledger 01: small models need constraint, validation and repair; unconstrained small models rarely emit valid JSON;
learned routers mostly lose to the best single model; focused context beats long context for every family.

## Decision
- One provider interface (`complete` with optional JSON schema), with providers for OpenAI-compatible servers (local
  and hosted), Anthropic Messages, a scripted provider for tests and a deterministic `heuristic` provider.
- Models are used through **roles** with a small fixed prompt, a schema, host validation, one repair attempt and a
  fallback to the heuristic implementation. Each role call is logged with tokens and outcome.
- Routing is by role and configured, not learned: a cheap model for extraction, a stronger one for proposing and
  attacking, escalation on validation failure.
- Everything a model could get wrong numerically is done by tools.

## Consequences
- The system degrades in steps, not all at once: no model → heuristic roles; small model → validated structures; large
  model → richer proposals.
- Role prompts are short and can be evaluated one by one on the benchmark.

## Revisit when
Per-role measurements show a different split of work between model and code is better.
