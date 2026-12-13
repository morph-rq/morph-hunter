# Architecture

This file describes the design. Each module section ends with a line saying what of it is **built** (in the
repository with tests) and what is **planned**. `docs/PROGRESS.md` is the record of what was verified and how.

## 1. Layers

```
                 ┌────────────────────────────────────────────────────────────┐
  people ───────▶│ Workspace UI (web/)  chat, typed blocks, approvals         │
                 └──────────────▲─────────────────────────────────────────────┘
                                │ HTTP + SSE (typed events)
                 ┌──────────────┴─────────────────────────────────────────────┐
                 │ Harness (src/harness, src/model, src/server, src/cli,      │
                 │ src/mcp, src/net)                                          │
                 │ agent loop · tools · permissions · approvals · providers   │
                 │ roles (structured calls with repair) · guarded web access  │
                 └──────────────▲─────────────────────────────────────────────┘
                                │ plain function calls, typed data
                 ┌──────────────┴─────────────────────────────────────────────┐
                 │ Kernel (no model, no network)                              │
                 │ profile · world · genome · econ · decision · verify        │
                 │ discover · research · learn · pipeline · report · session  │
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
  A workspace file is the one thing that is overwritten, so a tool run for a model keeps a copy of what it
  replaces (`versions/`, by hash), and whatever such a run removes or replaces is logged as the agent's with what
  puts it back; "undo" reverses the latest (`src/harness/changes.ts`).

## 3. Kernel modules

### profile: the person's resources
Typed resources (capital, time, skill, asset, compute, location, network, IP, business, account, constraint, goal, risk
attitude), each `confirmed` (the person said it or an authorised integration showed it) or `inferred` (derived, with the
reason). Decisions use confirmed values where they exist and wide priors where they do not. Questions are chosen in the
pipeline: an input only the person can know that blocks a verdict, then the profile facts a decision turns on, then
inputs ranked by how much knowing them would be worth.

Built: resources from the person's own words by fixed rules (closed word lists for assets and skills), confirm,
retract, correct; decision inputs with their status. Planned: reading through a model role, authorised integrations,
environment inspection.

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

Built: claims, sources with origins and kinds, pooling of numeric observations by independent origin (a seller's
figure left out where any better source gives one), credence for
yes/no claims, contradictions, staleness, signals, conditions that hold or not, reading as of a date, and causal
links with propagation by sign. Causal links and their propagation are written and tested, but no decision uses
them yet. Planned: lags on links, shocks carried into a genome's quantities, the dependency index.

### genome: the Opportunity Genome
See ADR 0004. A genome holds: mechanism, persistence thesis, quantities (distributions or formulas in a small safe
expression language), cash-flow lines, requirements with what changes if the person already has them, what it produces,
assumptions tied to claims, kill conditions, staged execution path, enablers, timing, risks, lineage.
Operators: `validate`, `compare`, `decompose`, `recombine`, `mutate`, `adapt` (fit to a profile), `transfer` (re-bind to
another domain), `stress`, `learn` (posterior update from an outcome). Unlock detection finds templates whose enabling
conditions have just become true together.

Built: six templates (`capacity-rental`, `skill-service`, `audience-product`, `resale-arbitrage`,
`requirement-service`, `cost-collapse-service`); `validate`, `similarity` (compare), `adapt`, `ground` (take a
quantity from the world model's evidence), `setQuantity`, `leverVariants` (mutate a lever), `recombine` (join two
plans where the first produces what the second needs); stress is done in `verify`. Planned: `decompose`, `transfer`,
`learn` from an outcome, unlock detection.

### econ: deterministic economics
Distributions, a seeded Monte Carlo over the genome's cash-flow model, net present value at the person's opportunity
cost of capital, the person's own time priced in, peak capital need, payback, probability of loss, tornado sensitivity,
named scenarios. Common random numbers make comparisons between options low-noise.

Built: all of the above except named scenarios; stages with gates that stop a plan early.

### decision: choosing under uncertainty
Certainty equivalent under CRRA utility on total wealth (since E11 only the part of an outcome that is money lost
or a gain left after hours is weighed that way; hours that no money pays for are charged at their price beside it,
ADR 0006), CVaR and ruin constraints, first- and second-order stochastic
dominance, a Pareto frontier instead of a weighted score, minimax regret across scenarios, shrunk fractional Kelly for
sizing staged spend. `voi.ts` computes EVPI, per-quantity EVPPI and the EVSI of concrete experiments from one Monte
Carlo sample. The choice set always includes the baseline.

Built: the functions above, each tested against hand-worked or closed-form cases. In use by the pipeline today:
certainty equivalent, CVaR, EVPI, EVPPI and the value of a concrete test. Dominance, the Pareto frontier, regret and
Kelly sizing are written and tested but not yet used in a decision.

### verify: adversarial verification
A deterministic audit battery (missing persistence thesis, omitted cost categories, unsupported precision, too good to
be true, scam markers, single-origin evidence, stale evidence, open contradictions, base-rate conflict, correlated risk,
expiry, unconfirmed eligibility, unvalidated demand, capacity, liquidity), an evidence bar that rises with the share of
wealth at risk and with irreversibility, and an attacker role with a clean context that proposes disconfirming checks.
The verdict is typed: `pursue-staged`, `test-first`, `monitor`, `reject`, `insufficient-evidence`.

A finding is one of three things. A `block` stops the opportunity. A `warn` is something the numbers cannot allow
for, and with one standing the verdict is never a go-ahead without condition: the person has to say first, or it
is watched, or only a first stage that can be undone is advised (the table `WARNING` in `src/verify/audit.ts`). A
`note` is said and moves nothing, because the numbers already allow for it, and it says where.

Built: the audit battery, the evidence bar, stress on the inputs that swing the result most, the verdict rule.
Planned: the attacker role (it needs a model). The first benchmark found this layer too cautious for what it earns
(`docs/EXPERIMENTS.md` E1); see `docs/NEXT_ACTIONS.md`.

### discover: the discovery laboratory
Strategies that produce candidate genomes from the world model and the profile: unlock, resource-first (inverse),
shock, transfer, constraint removal, anomaly, and model proposals when a model is present. Candidates go into an archive
keyed by descriptors (mechanism × capital band × time-to-evidence band) with near-duplicate rejection. Plain repeated
sampling is kept as the baseline every strategy has to beat.

Built: four strategies (from resources, from signals in documents, from price gaps between markets, by joining two
plans), near-duplicate rejection, a record of what was dropped and why. Planned: the archive by descriptors, transfer,
constraint removal, model proposals, and the comparison against plain sampling.

### research: evidence gathering
Research questions are derived from what a genome needs to know. An `EvidenceSource` (local corpus, web, the person)
returns documents; a role extracts claims with verbatim quotes; host code checks that each quote and number is on the
page; accepted claims enter the world model with their source and origin.

Built: questions from a genome's open and claim-backed quantities, a corpus source (a folder), a live web source
(`src/net`), a rule-based reader for prices, rates and shares, the quote-and-number check, source kinds with sales
language re-labelled as promotional, a strict "as of" date. Planned: the model reader role.

### learn: learning from outcomes
A forecast registry (every stated probability with its resolution rule), Brier and log scores, calibration with Murphy
decomposition, a recalibration map fitted only on resolved forecasts, posterior updates of genome quantities from
outcomes, and statistics on which discovery strategies produced survivors. A registry of protected settings that no
automated change may touch.

Built: the forecast registry, resolution, Brier and log scores, calibration by bins, and lessons from results
(ADR 0013): three results of a kind shift where the next usual range for that figure starts, within bounds, before
evidence is read. Planned: the recalibration map in use, strategy statistics. Experiment E13 found the lessons
change almost nothing in twenty generated worlds, for want of results. Every input carries where it came from,
and "the person's own" means the person said it and nothing else (ADR 0014): a number the plan picked is a
choice, and a range swapped in because of something the person has is what is typical for such people, named so
and tested like any other unmeasured figure. A setting is not changed on a figure the person knows and has not
given: the setting is left, the figure is asked for, and the report says so (ADR 0015). A verdict to test first also carries what the same rules say with no test on offer, for a person who will not run it (ADR 0016). The protection is structural for now: `tests/protected.test.ts` checks that `src/learn` cannot import the permission code.

### pipeline and report
`hunt()` runs the vertical slice: conversation → profile → discovery → evidence → verification → simulation and
decision → report. The report is a list of typed blocks (the same blocks the UI draws) plus Markdown.

Built. `src/session` holds the conversation around it: turns, the questions asked and the answers given, confirming
and correcting what was understood, forecasts and their outcomes.

## 4. Harness

- **Providers** (`src/model`): none (the fixed rules), `scripted` (tests), OpenAI-compatible HTTP (local servers and
  hosted), Anthropic Messages; streamed, with retries, and a text fallback for servers that do not take tool calls.
  Configured by `MORPH_HUNTER_*` variables or flags; no provider is required.
- **Agent loop** (`src/harness`): a small tool-calling loop. Tools are registered with an effect class (`read`,
  `write-local`, `external`, `financial`). The permission gate decides allow / ask / deny from the class and the
  person's settings, which can only tighten the floor (`external` asks, `financial` is refused). An approval is bound
  to the hash of the exact request shown, expires and is used once. The model reads language and chooses tools; a
  figure in its reply that no tool returned is caught by the grounding check.
- **Web access** (`src/net`): one guarded fetch (public addresses only, redirects followed by hand and re-checked),
  robots rules, politeness per site, a page cache, search through a service the person set up.
- **Server** (`src/server`): `node:http` on loopback with a per-start token, JSON API and server-sent events.
- **MCP** (`src/mcp`): the kernel's tools over stdio JSON-RPC, so another harness can use Morph Hunter as a
  capability; and a client that starts the tool servers listed in the person's `mcp.json` and offers their tools to
  the model, each call asking first.
- **CLI** (`src/cli`): `hunter demo | chat | hunt | forecasts | resolve | verify-log | serve | mcp | bench`.

Built: all of the above, tested against local stand-ins. Planned: sandboxed code execution, browser and computer use
through authorised tools, files as outputs (documents, spreadsheets, decks), skills and plugins, scheduled and
parallel tasks, multi-agent scouts, context management for long tasks.

## 5. Workspace UI

A conversation is the centre. Replies carry typed blocks from a closed catalog of 14 (`opportunity`, `distribution`,
`cashflow`, `evidence`, `sensitivity`, `fit`, `verdict`, `experiment`, `portfolio`, `question`, `forecasts`,
`profile`, `approval`, `activity`). The page cannot draw anything the backend did not compute, and the model cannot
write UI code.

Built: `web/` (plain modules, no build step), tested with a fake DOM in Node. It has not been opened in a real
browser yet.

## 6. Source layout

```
src/core        rng, hashing, stable JSON, special functions, small utilities
src/store       event log, replay
src/profile     resources, extraction from the person's words, decision inputs
src/world       claims, sources, pooling, contradictions
src/genome      types, validation, operators, templates
src/econ        expression language, distributions, simulation, sensitivity
src/decision    utility, risk, dominance, frontier, regret, Kelly, value of information
src/verify      audits, evidence bar, stress, verdict
src/discover    strategies, duplicate rejection
src/research    questions, corpus source, answer extraction, citation check
src/learn       forecasts, scoring, calibration
src/pipeline    hunt(), answers the person gave
src/report      blocks, Markdown
src/session     the conversation around hunt()
src/model       provider interface and providers, roles, settings
src/harness     agent loop, tools, permissions, approvals, figure grounding, the check of a person's own model
src/net         guarded fetch, robots, politeness, cache, search services, the live web source
src/server      HTTP API and SSE
src/mcp         MCP server and client
src/cli         command line
web/            workspace UI (no build step)
demo/           the synthetic corpus behind `hunter demo`
bench/          benchmark worlds, scoring, runner, forecasts sorted by what was planted (by-source.ts) and traced to the input behind them (by-input.ts); records of runs in bench/records
tests/          node:test suites
```

## 7. What is deliberately not here

- No vector database, no agent framework, no ORM. Each would be a dependency to audit for little measured gain at this
  size (ledger 02: plain files and full context beat memory products on the available benchmarks).
- No learned router and no multi-agent debate (ledgers 01 and 02: neither beats the simple alternative).
- No trading, brokerage or payment integration. Execution is research, simulation and approval-based.
