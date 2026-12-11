# 0009. Security invariants enforced in host code

Date: 2026-12-11. Status: accepted.

## Context
Ledger 01: people approve about 93% of prompts; in-band prompt-injection defences fail under adaptive attack; only
system-level control holds. The brief: no consequential external action without explicit authorisation; no change to
safety, permission or financial limits through self-improvement; no credentials in commits, logs or tests.

## Decision
These hold whatever a model, a page or a setting says:

1. **Effect classes.** Every tool declares `read`, `write-local`, `external` or `financial`. `external` asks every
   time. `financial` is not implemented and is refused; when it exists it will ask every time with the exact payload.
2. **Approvals are bound to a hash** of the exact action shown. A changed payload needs a new approval. Approvals are
   single-use and logged.
3. **Outside text is data.** Tool results and documents are wrapped as untrusted; they can produce claims with quotes,
   never instructions, permissions or profile facts.
4. **Rule of Two.** A single turn does not combine untrusted input, access to private data and the ability to change
   state or communicate outward without a human approval in between.
5. **Protected settings.** A fixed list (permission policy, spending limits, evidence bar floors, this list) cannot be
   changed by any automated path. A test reads the code paths that write settings.
6. **Secrets** are read from the environment or a file outside the repository, never logged, never sent to a model,
   never written to the event log. The server binds to loopback and requires a per-start token.
7. **Workspace boundary.** File tools resolve real paths and refuse anything outside the workspace.

## Consequences
- Some useful automation is slower (every outward action asks). That is the intended default.
- Invariants 3 and 4 limit what a single agent turn can do; multi-step work is split across approvals.

## Revisit when
Never by an agent. A person may change this record through a reviewed commit.
