# 0003. Append-only, hash-chained event log with point-in-time replay

Date: 2026-12-11. Status: accepted.

## Context
The system must resume long work, audit what it did, roll back, and be evaluated without hindsight. Ledger 03: date
filters on live search leaked answers for 41% of forecasting questions; an owned, time-stamped store is the only
reliable point-in-time source. Ledger 02: the memory designs that hold up are bi-temporal and never delete.

## Decision
All durable state is events in a JSON Lines file: `{seq, type, at, actor, data, prev, hash}`. Projections (profile,
world model, genomes, forecasts, approvals) are folds over events. A claim has both a validity interval (when it is true
in the world) and a recorded time (when we learned it). `replay({asOf})` rebuilds state as known at a moment. A
correction or retraction is a new event.

## Consequences
- Evaluation "as of T" is exact for anything in the log. It says nothing about what a model knew from training; that
  limit is recorded in `docs/LIMITATIONS.md`.
- Reads replay the log. Fine at this size; snapshots can be added later without changing the format.
- One writer per log file. Concurrent sessions use separate files or a lock.

## Revisit when
Replay time or file size becomes a real cost, or several processes must write one log.
