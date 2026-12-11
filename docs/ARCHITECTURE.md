# Architecture

Status words used here: **built** (in the repository with tests), **partial**, **planned**. `docs/PROGRESS.md` is the
record of which is which today; this file describes the design.

## 1. Layers

```
                 ┌────────────────────────────────────────────────────────────┐
  people ───────▶│ Workspace UI (web/)  chat, typed blocks, approvals         │
                 └──────────────▲─────────────────────────────────────────────┘
                                │ HTTP + SSE (typed events)
                 ┌──────────────┴─────────────────────────────────────────────┐
                 │ Harness (src/harness, src/server, src/cli, src/mcp)        │
                 │ sessions · agent loop · tools · permissions · approvals    │
                 │ model providers · roles (structured calls with repair)     │
                 └──────────────▲─────────────────────────────────────────────┘
                                │ plain function calls, typed data
                 ┌──────────────┴─────────────────────────────────────────────┐
                 │ Kernel (no model, no network)                              │
                 │ profile · world · genome · econ · decision · verify        │
                 │ discover · research · learn · pipeline · report            │
                 └──────────────▲─────────────────────────────────────────────┘
                                │ events
                 ┌──────────────┴─────────────────────────────────────────────┐
                 │ Store (src/store)  append-only, hash-chained event log     │
                 │ projections rebuilt by replay; replay "as of" any time     │
                 └────────────────────────────────────────────────────────────┘
```

Rules that hold across layers:

- The kernel never calls a model or the network. It receives structures and returns structures. Everything numeric is
  seeded and reproducible.
- A model is reached only through a **role**: a named structured call (extract profile facts, propose genomes, extract
  claims, attack a hypothesis) whose output is validated against a schema, repaired once, and otherwise replaced by the
  deterministic fallback. The pipeline therefore runs with no model at all, less capably.
- Text that came from outside (a page, a file, a tool result) is data. It can become a claim with a quote and a source.
  It can never become an instruction, a permission or a profile fact.

## 2. Store

`EventLog` is an append-only JSON Lines file. Each event has a sequence number, type, recorded time, actor, payload, the
previous event's hash and its own hash. State (profile, world model, genomes, forecasts, approvals) is a fold over
events. Two consequences:

- **Point-in-time replay.** `replay({ asOf })` rebuilds exactly what was known at a moment. Forecast scoring and
  benchmarks use it, so later knowledge cannot leak into an earlier decision.
- **Audit and rollback.** Nothing is overwritten. A retraction is an event. The chain detects edits.

## 3. Kernel modules

### profile: the person's resources
Typed resources (capital, time, skill, asset, compute, location, network, IP, business, account, constraint, goal, risk
attitude), each `confirmed` (the person said it or an authorised integration showed it) or `inferred` (derived, with the
reason). Decisions use confirmed values where they exist and wide priors where they do not. `questions.ts` ranks unknown
facts by how much the decision changes across their plausible values, and asks at most the top one or two.

### world: the economic world model
- **Claims**: `subject · predicate · value`, with valid-from/valid-to, recorded-at, epistemic status (`observation`,
  `causal`, `assumption`, `speculation`), evidence links and a computed credence.
- **Sources** carry an *origin*: the party that first produced the information. Evidence fusion is log-odds addition
  over **independent origins**, not pages; ten copies of one press release count once.
- **Numeric pooling** turns several observations of one quantity into a distribution whose width reflects disagreement
  and how few independent origins there are.
- **Contradictions** are detected for overlapping claims on the same subject and predicate.
- **Causal graph**: signed, optionally lagged edges with a status and evidence. A shock propagates by sign algebra
  (`+`, `−`, `?` when paths disagree).
- **Dependency index**: which genome assumptions rest on which claims, so a change names the affected opportunities.

### genome: the Opportunity Genome
See ADR 0004. A genome holds: mechanism, persistence thesis, quantities (distributions or formulas in a small safe
expression language), cash-flow lines, requirements with what changes if the person already has them, what it produces,
assumptions tied to claims, kill conditions, staged execution path, enablers, timing, risks, lineage.
Operators: `validate`, `compare`, `decompose`, `recombine`, `mutate`, `adapt` (fit to a profile), `transfer` (re-bind to
another domain), `stress`, `learn` (posterior update from an outcome). `unlock.ts` finds templates whose enabling
conditions have just become true together.

### econ: deterministic economics
Distributions, a seeded Monte Carlo over the genome's cash-flow model, net present value at the person's opportunity
cost of capital, the person's own time priced in, peak capital need, payback, probability of loss, tornado sensitivity,
named scenarios. Common random numbers make comparisons between options low-noise.

### decision: choosing under uncertainty
Certainty equivalent under CRRA utility on total wealth, CVaR and ruin constraints, first- and second-order stochastic
dominance, a Pareto frontier instead of a weighted score, minimax regret across scenarios, shrunk fractional Kelly for
sizing staged spend. `voi.ts` computes EVPI, per-quantity EVPPI and the EVSI of concrete experiments from one Monte
Carlo sample. The choice set always includes the baseline.

### verify: adversarial verification
A deterministic audit battery (missing persistence thesis, omitted cost categories, unsupported precision, too good to
be true, scam markers, single-origin evidence, stale evidence, open contradictions, base-rate conflict, correlated risk,
expiry, unconfirmed eligibility, unvalidated demand, capacity, liquidity), an evidence bar that rises with the share of
wealth at risk and with irreversibility, and an attacker role with a clean context that proposes disconfirming checks.
The verdict is typed: `pursue-staged`, `test-first`, `monitor`, `reject`, `insufficient-evidence`.

### discover: the discovery laboratory
Strategies that produce candidate genomes from the world model and the profile: unlock, resource-first (inverse),
shock, transfer, constraint removal, anomaly, and model proposals when a model is present. Candidates go into an archive
keyed by descriptors (mechanism × capital band × time-to-evidence band) with near-duplicate rejection. Plain repeated
sampling is kept as the baseline every strategy has to beat.

### research: evidence gathering
Research questions are derived from what a genome needs to know. An `EvidenceSource` (local corpus, web, the person)
returns documents; a role extracts claims with verbatim quotes; host code checks that each quote and number is on the
page; accepted claims enter the world model with their source and origin.

### learn: learning from outcomes
A forecast registry (every stated probability with its resolution rule), Brier and log scores, calibration with Murphy
decomposition, a recalibration map fitted only on resolved forecasts, posterior updates of genome quantities from
outcomes, and statistics on which discovery strategies produced survivors. A registry of protected settings that no
automated change may touch.

### pipeline and report
`hunt()` runs the vertical slice: conversation → profile → discovery → evidence → verification → simulation and
decision → report. The report is a list of typed blocks (the same blocks the UI draws) plus Markdown.

## 4. Harness

- **Providers**: `heuristic` (no model, deterministic), `scripted` (tests), OpenAI-compatible HTTP (local servers and
  hosted), Anthropic Messages. Configured by environment or config file; no provider is required.
- **Agent loop**: a small tool-calling loop. Tools are registered with an effect class (`read`, `write-local`,
  `external`, `financial`). The permission gate decides allow / ask / deny from the class, the mode and the policy.
  An approval is bound to the hash of the exact payload shown.
- **Server**: `node:http` on loopback with a per-start token, JSON API and server-sent events.
- **MCP server**: the kernel's tools over stdio JSON-RPC, so another harness can use Morph Hunter as a capability.
- **CLI**: `hunter chat | hunt | serve | mcp | bench | verify-log`.

## 5. Workspace UI

A conversation is the centre. Replies carry typed blocks from a closed catalog (`opportunity`, `distribution`,
`cashflow`, `evidence`, `sensitivity`, `fit`, `verdict`, `experiment`, `profile`, `approval`, `activity`). The page
cannot draw anything the backend did not compute, and the model cannot write UI code.

## 6. Source layout

```
src/core        rng, hashing, ids, stable JSON, small utilities
src/store       event log, replay
src/profile     resources, extraction, question selection
src/world       claims, sources, fusion, contradictions, causal graph, dependency index
src/genome      types, expression language, validation, operators, templates, unlock detection
src/econ        distributions, simulation, summaries, sensitivity
src/decision    utility, risk, dominance, frontier, regret, Kelly, value of information
src/verify      audits, evidence bar, attacker role, verdict
src/discover    strategies, archive
src/research    sources, retrieval, claim extraction, citation check
src/learn       forecasts, scoring, calibration, protected settings
src/model       provider interface and providers, roles
src/harness     agent loop, tools, permissions, approvals, sessions
src/pipeline    hunt()
src/report      blocks, Markdown
src/server      HTTP API and SSE
src/mcp         MCP server
src/cli         command line
web/            workspace UI (no build step)
bench/          benchmark worlds, arms, runner
tests/          node:test suites
```

## 7. What is deliberately not here

- No vector database, no agent framework, no ORM. Each would be a dependency to audit for little measured gain at this
  size (ledger 02: plain files and full context beat memory products on the available benchmarks).
- No learned router and no multi-agent debate (ledgers 01 and 02: neither beats the simple alternative).
- No trading, brokerage or payment integration. Execution is research, simulation and approval-based.
