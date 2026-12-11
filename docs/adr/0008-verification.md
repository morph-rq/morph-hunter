# 0008. Verification by deterministic audits, a stake-scaled evidence bar and a clean-context attacker

Date: 2026-12-11. Status: accepted.

## Context
Ledger 04: self-critique lowers accuracy, consensus debate drifts to agreement, models almost never volunteer "no
opportunity here", and an LLM judge cannot be the fitness function. Ledger 02: debate gains are mostly voting.

## Decision
1. **Audit battery** in host code over the genome, its evidence and its simulation. Each audit returns a finding with a
   severity (`block`, `warn`, `note`) and the evidence for it.
2. **Evidence bar**: the number of independent origins and the credence required for critical assumptions rise with the
   share of wealth at risk and with irreversibility. Below the bar the verdict cannot be `pursue-staged`.
3. **Attacker**: a role with a clean context (it sees the genome and the evidence, not the reasoning that produced
   them) that proposes counter-hypotheses and the checks that would confirm them. Its output is a list of checks to
   run, not a vote.
4. The **verdict** is typed and derived by rule from findings, the bar and the decision analysis:
   `pursue-staged`, `test-first`, `monitor`, `reject`, `insufficient-evidence`.

## Consequences
- The system rejects on rules it can show. It will reject some good opportunities whose evidence is thin; the answer
  to that is the cheapest test, which the verdict names.
- Audits encode judgment (what counts as too good, which cost categories must be present). They are versioned, tested
  and measured on the benchmark's traps, including the rate at which they kill real opportunities.

## Revisit when
The benchmark shows an audit kills more good opportunities than traps.
