# Implementation roadmap

Order is by what most reduces the risk that the system is not actually useful. Dates are not promised.

## Phase 0. Foundations (11 Dec 2026) — done
Repository, research ledger, vision, architecture, decision records.

## Phase 1. Vertical slice (11 Dec 2026) — first run done
Conversation → resource discovery → opportunity discovery → evidence gathering → adversarial verification → economic
simulation → actionable report, end to end, offline and deterministic, with tests and CI.

- Kernel: core, store, econ, decision, world, genome, profile, verify, discover, research, learn, pipeline, report,
  session.
- Harness: providers (none, scripted, OpenAI-compatible, Anthropic), roles, permissions and approvals, guarded web
  access.
- Surfaces: CLI, HTTP server with streaming, workspace UI with typed blocks, MCP server and client.
- Benchmark Track A with rivals; first entries in `docs/EXPERIMENTS.md`.

## Phase 1b. What the first benchmark says to fix
The first run's own measurements come before new breadth (`docs/NEXT_ACTIONS.md`, "Now"):
follow a test through (product and benchmark), tell a person's own figure from the market's, decide and measure what
the verdict rule's caution buys, forecasts in a worse-than-usual world, the profile reader's vocabulary. Each change is
confirmed on a range of seeds never run before.

## Phase 2. Make it true with a real model and the real web
- Run the roles against a local model and a hosted one; measure schema validity, repair rate and benchmark results per
  role and model.
- Web evidence source (search providers, fetch with destination checks, citation check on real pages).
- Model arms of the benchmark (direct prompting, general research agent) at equal budget.

## Phase 3. Depth of intelligence
- Discovery: richer template library, model-proposed genomes with diversity procedures, transfer with relatedness
  density, cost-curve crossing dates.
- World model: causal queries, shock propagation into quantities, entity resolution, source reliability learned from
  outcomes.
- Decisions: staged real options valued by backward induction, portfolio choice across correlated opportunities.
- Value of information: regression-based EVPPI for groups of inputs, experiment design library.

## Phase 4. Execution and monitoring
- Execution engine: stages as tasks with dependencies, milestones, approvals and recorded outcomes.
- Monitoring: watches on claims and enablers, alerts gated by decision change, digest instead of interruptions.
- Outcome learning: forecast resolution workflow, calibration maps in use, strategy statistics.

## Phase 5. General-purpose harness breadth
Files and artifacts (documents, spreadsheets, decks), sandboxed code execution, browser use through authorised tools,
MCP client, skills and plugins, parallel and scheduled tasks, multi-agent scouts for read-only research.

## Phase 6. Evaluation that could be believed
Track B (frozen real corpus scored against later outcomes), Track C (blind practitioner grading), published protocol.
