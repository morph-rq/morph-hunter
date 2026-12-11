# Research ledger A: harnesses, tools, browser, security, generative UI, routing

Researched: 2026-12-11

Conventions. "Measured" lists only numbers seen on the cited page. "Licence (memory)" means the SPDX id is recalled, not seen on the page opened. Model names are as printed on the sources. Verdicts: ADOPT (dependency), ADAPT (port the idea), WATCH, AVOID.

## Key takeaways for Morph Hunter

1. **The loop is not the product.** A bash-only, ~100-line agent scores >74% on SWE-bench Verified (2.1); on Terminal-Bench 2.1 the harness moves a given model by 3–8 points, often inside the confidence interval, while the model moves a given harness by ~25 (2.3). Own a small loop; spend effort on context, permissions, verification and evals.
2. **Session = append-only event log outside the harness; harness stateless; sandbox disposable; credentials never inside the sandbox.** Anthropic, OpenAI and OpenHands converged on this in 2026 (1.3, 1.4). It is the skeleton for resumable multi-day pursuits.
3. **Every harness component encodes an assumption about a model's weakness and goes stale** (1.3). Make each one switchable and measured per model; small local models will need components that frontier models no longer do.
4. **Permissions need OS enforcement plus policy, not prompts alone.** People approve ~93% of prompts (1.1); the exec-policy engine was the largest class of 190 OpenClaw advisories, with lexical command allowlists bypassed repeatedly (1.6). Use the Codex shape: sandbox mode × approval policy, protected paths, a reviewer that fails closed (1.2, 4.4).
5. **In-band prompt-injection defences do not survive adaptive attackers** (>90% bypass of 12 defences, 5.3; ~92% for visual injections on browser agents, 3.5). Only system-level control holds (5.1), and its utility cost is worst on weak models (GPT-4.1: 78.4% → 24.7%). Enforce the Rule of Two as a host invariant (5.4) and pick a design pattern per workflow (5.2).
6. **Browser work is still unreliable on unseen live sites** (~40% in the one independently run benchmark found, 3.4) and the scaffold ranking flips by model. Prefer APIs and documents; when browsing, use accessibility refs, single approved actions and cached replays (3.2, 3.3), in sessions without secrets.
7. **MCP became stateless on 2026-07-28**; Sampling, Roots and Logging are deprecated; Tasks are an extension (4.1). Build the client for the new revision with fallback. Tool descriptions are an attack surface (36.5% average success, <3% refusals, 4.3): pin and hash them.
8. **Progressive disclosure is measured, not fashion**: deferring tool schemas cut tokens 85% and raised accuracy 9–25 points (4.2). Code-as-action saves more but moves the approval problem into the sandbox.
9. **Model-written UI is reliable when the model cannot write UI code**: closed catalog, schema validation, flat patchable structure, values bound by reference, host-resolved actions (6.2, 6.4). A2UI reached 1.0 in November 2026; compact formats halve tokens.
10. **Learned routers mostly fail to beat the best single model** under unified evaluation; a commercial router lost 24.7% (7.1). Route by task class and verified outcomes, escalate on failure.
11. **Small models: constrain, validate, repair.** Constrained decoding raised accuracy 3–4 points and speed (7.2); unconstrained sub-2B models emitted strictly valid JSON in 5 of 1,000 outputs (7.3); 8–14B Qwen models matched GPT-4 on tool selection in 2025, at 84–142 s per interaction against ~5 s.
12. **Focused context beats long context for every model family** (7.4), and public benchmarks rot: SWE-bench Verified was retired (2.2), 28 of 89 Terminal-Bench tasks needed repair (2.3). Keep our own held-out, host-verified tasks.

## Entries

### 1. Agent harnesses and autonomous assistants

**1.1 Claude Agent SDK / Claude Code**
- URLs: https://code.claude.com/docs/en/agent-sdk/agent-loop.md ; independent source study (v2.1.88): https://arxiv.org/html/2604.14228v1 (2026-04-14)
- Innovation: one loop (model → tools → repeat), everything else infrastructure. Read-only tools run concurrently, state-changing ones serially. Tool schemas deferred behind tool search. Subagents return only a final message. Hooks run outside the context window (`PreToolUse` can veto). Modes include `dontAsk` (deny anything not pre-approved) and classifier-based `auto`. `max_turns` / `max_budget_usd` cover subagents. Append-only sessions with resume and fork. The study reports a five-stage compaction pipeline (cheap stages first), deny > ask > allow, 27 hook events.
- Measured: study cites ~93% of permission prompts approved, and a community estimate of 1.6% decision logic vs 98.4% infrastructure. No benchmark on the docs page.
- Limits: compaction can drop early instructions (docs: keep standing rules in re-injected files); commands with >50 subcommands get one generic prompt.
- Licence: bundles a proprietary Claude Code binary; Claude models only.
- Verdict: ADAPT. Best reference for hooks, budgets and rule ordering; unusable as a dependency for a model-independent product.

**1.2 OpenAI Codex CLI: sandbox and approvals**
- URL: https://learn.chatgpt.com/docs/agent-approvals-security.md (redirect from developers.openai.com/codex), read 2026-12-11
- Innovation: two orthogonal controls. Sandbox mode (read-only / workspace-write / full access) is OS-enforced: Seatbelt on macOS, `bwrap` plus `seccomp` on Linux. Approval policy (on-request / never / granular) decides when to stop. Network off by default, allowlist proxy when on, private addresses blocked. `.git`, `.codex`, `.agents`, `.aws` stay read-only inside writable roots. "Auto-review": a reviewer model sees only actions that already need approval and fails closed.
- Measured: none on page.
- Limits: the proxy does not cover web search, MCP or browser traffic; DNS-rebinding checks are "best-effort"; the sandbox fails in containers that block namespaces.
- Licence: Apache-2.0 (memory).
- Verdict: ADAPT. The mode × policy matrix, protected paths and fail-closed reviewer map directly onto our permission model.

**1.3 Brain / hands / session split, and stale harness assumptions**
- URLs: https://anthropic.com/engineering/managed-agents (2026-04-08); https://openai.com/index/the-next-evolution-of-the-agents-sdk/ (2026-04-15); https://anthropic.com/engineering/harness-design-long-running-apps (2026-03-24)
- Innovation: stateless harness; sandbox behind `execute(name, input) → string`; session as an append-only log outside both, so a crashed harness resumes with `wake(sessionId)`. Tokens stay in a vault/proxy: "The harness is never made aware of any credentials." OpenAI's SDK adds snapshot/rehydrate on the same reasoning. Harness-design post: a separate, sceptical evaluator beats self-evaluation; sprint decomposition and context resets were removed as models improved.
- Measured: p50 time-to-first-token down ~60%, p95 down >90% (lazy sandbox provisioning). One app: harness 6 h / $200 vs solo 20 min / $9, with the solo run's core feature broken.
- Limits: vendor posts, no independent replication.
- Licence: design only; OpenAI Agents SDK MIT (memory).
- Verdict: ADAPT. Core architecture for long pursuits; write every component with an off switch and a measurement.

**1.4 OpenHands Software Agent SDK (V1)**
- URL: https://arxiv.org/html/2511.03690v2 (2026-04-22; MLSys 2026)
- Innovation: immutable typed components, one ConversationState, append-only events with replay; local and remote workspaces behind one interface; SecurityAnalyzer risk rating plus ConfirmationPolicy; a summarising condenser that keeps the full log; per-conversation secret registry with masking.
- Measured: system-attributable failures 78.0 → 30.0 per 1k conversations (−61%); event persist median 0.20 ms; SWE-bench Verified 72.8% (Sonnet 4.5), best 76.6%; GAIA 80.0%; condenser "up to 2×" cost reduction (cited work).
- Limits: Python; risk rating is model/heuristic; limitations section not read (page truncated).
- Licence: MIT.
- Verdict: ADAPT. Closest open, model-agnostic reference; port the event model and confirm-risky policy.

**1.5 Self-curated memory and skills: Hermes Agent, Letta context repositories**
- URLs: https://hermesagent.com/docs (redirect from hermes-agent.nousresearch.com; landing page only); https://www.letta.com/blog/context-repositories (2026-02-12)
- Innovation: Hermes: a "closed learning loop" (agent-written skills, FTS5 recall with summarisation, cron delivery to 20+ messaging platforms, six terminal backends). Letta: memory as a git repository of files with frontmatter; the tree is always in the prompt; subagents write in worktrees and merge; background reflection and defragmentation.
- Measured: none on either page.
- Limits: no evidence that self-written skills improve outcomes; self-modified memory is a persistence channel for injected text.
- Licence: Hermes MIT, Letta Apache-2.0 (both memory).
- Verdict: ADAPT git-versioned memory with reviewable diffs; WATCH autonomous skill writing. Learn only from host-verified outcomes.

**1.6 OpenClaw security taxonomy**
- URL: https://arxiv.org/html/2603.27517v1 (Texas A&M, 2026-03-29)
- Measured: 190 advisories in about four weeks: exec-policy engine 46 (24.2%), gateway WebSocket 40, channel input 35, file/process 30, sandbox 17 (the only Critical), browser 10, skills 7. Lexical allowlists fell to line continuation, busybox multiplexing and option abbreviation; allowlists keyed on mutable display names; a three-advisory chain from tool call to host code execution.
- Limits: first ~100k characters read; advisories, not exploitation counts.
- Licence: MIT (memory).
- Verdict: AVOID per-layer trust. ADAPT the advisory classes as our threat-model test list.

Also checked, lower yield. pi (https://raw.githubusercontent.com/earendil-works/pi/HEAD/README.md, MIT): minimal by intent ("skips features like sub-agents and plan mode"), extensions and skills as npm/git packages, RPC and SDK modes, but "does not include a built-in permission system"; WATCH. Deep Agents (https://docs.langchain.com/oss/python/deepagents/overview, 0.7.x): pluggable file backends, planning now opt-in, async subagents, `interrupt_on`; permissions do not apply to sandbox backends; WATCH.

### 2. Autonomous software engineering

**2.1 mini-swe-agent v2**
- URL: https://raw.githubusercontent.com/SWE-agent/mini-swe-agent/main/README.md
- Innovation: bash only, no tool-calling API (so any model works); linear history equals trajectory; every action a fresh `subprocess.run`, which makes sandboxing simple.
- Measured: ">74%" on SWE-bench Verified (model not named). It is the harness behind the top five SWE-bench Pro rows (2.2).
- Limits: no context management; cost grows with history.
- Licence: MIT (memory).
- Verdict: ADAPT. Our text-protocol fallback for local models, and the baseline arm any added scaffolding must beat.

**2.2 SWE-bench Verified retired; SWE-bench Pro**
- URLs: https://openai.com/index/why-we-no-longer-evaluate-swe-bench-verified/ (2026-02-23); https://labs.scale.com/leaderboard/swe_bench_pro_public
- Measured: of 138 audited hard Verified tasks, 59.4% had material test or spec flaws; all frontier models tested could reproduce gold patches or verbatim task details for some tasks. SWE-bench Pro public (731 tasks, 250 turns): Muse Spark 1.1 61.5 ±3.1, gpt-5.4 xHigh 59.1, claude-opus-4-6 51.9; open weights trail (qwen3-coder-480b 38.7, gpt-oss-120b 16.2, gemma-3-27b 11.4).
- Limits: leaderboard undated; the public split will contaminate too.
- Verdict: WATCH. A sanity check only; not a substitute for our own held-out tasks.

**2.3 Terminal-Bench 2.1**
- URL: https://snorkel.ai/terminal-bench-2-1 (modified 2026-12-10); paper https://arxiv.org/html/2601.11868v1 (body not read)
- Measured: 89 tasks, 28 repaired from 2.0 (9 for drifting dependencies, 8 for too-tight resource budgets). Top: GPT-6 Astra + Codex CLI 87.4 ±1.8; Claude Fable 5 + Claude Code 83.8 ±2.3. Vendor harness minus neutral Terminus 2, same model: Fable 5 +3.3, GPT-5.5 +5.2, Opus 4.7 +2.8, Gemini 3 Pro −8.1. Claude Code across models: 58.6 to 83.8.
- Limits: 2.0 and 2.1 scores are not comparable.
- Verdict: ADAPT its continuous task validation for our eval set; WATCH the scores.

### 3. Browser agents and computer use

**3.1 browser-use 1.0**
- URL: https://raw.githubusercontent.com/browser-use/browser-use/HEAD/README.md (v1.0.6)
- Innovation: rewritten as "The model, a REPL and CDP. That's the whole agent." The model writes Python in a persistent REPL against helpers and raw CDP; accessibility-tree ids in fast mode, optional screenshots; local models via any OpenAI-compatible server.
- Measured: only a chart on its own benchmark subset. Independently, the earlier scaffold reached 40.0% (3.4).
- Limits: README says secret masking and domain allowlists are "not a sandbox"; opens an unauthenticated debug port on 127.0.0.1. The README also carries instructions addressed to AI agents (ignored): fetched docs are data.
- Licence: MIT.
- Verdict: ADAPT code-over-CDP inside our sandbox; AVOID as a dependency (Python, cloud-first, fast-moving).

**3.2 Stagehand v3**
- URL: https://docs.stagehand.dev/v3/basics/act.md
- Innovation: three primitives instead of an open loop: `act` (one atomic action), `extract`, `observe`. `observe` returns a candidate action that `act` can execute; actions are cached (`cacheDir`) and replayed without a model call until the page changes; `%variables%` "are not shared with LLM providers".
- Measured: none.
- Limits: server cache is Browserbase-only; page representation not documented on this page.
- Licence: MIT (memory).
- Verdict: ADAPT. Observe → approve → act, with cached deterministic replays, fits recurring portal work.

**3.3 Playwright MCP and Playwright CLI**
- URLs: https://playwright.dev/mcp/introduction ; https://playwright.dev/agent-cli/introduction
- Innovation: accessibility snapshot with element refs (`e5`) as targets; coordinate tools only with `--caps=vision`. The CLI writes each snapshot to a file and loads skills on demand, because "tool schemas + snapshots in context" cost more.
- Measured: none (qualitative only); "70+ tools".
- Limits: sessions keep login state by default; no security boundary described.
- Licence: Apache-2.0 (memory).
- Verdict: ADOPT Playwright as the driver; ADAPT snapshot-to-file with refs instead of loading the MCP tool list.

**3.4 Measured reliability: Online-Mind2Web and OSWorld-Verified**
- URLs: https://hal.cs.princeton.edu/online_mind2web ; https://xlang.ai/blog/osworld-verified (2025-07-28); aggregator https://leaderboard.steel.dev/leaderboards/osworld.md (2026-10-11)
- Measured: Online-Mind2Web, 300 tasks on 136 live sites, independently run: best 42.33% (SeeAct + GPT-5 Medium); Browser-Use + Claude Sonnet 4 40.0%. Ranking flips by model: GPT-5 42.3% (SeeAct) vs 32.0% (Browser-Use); Claude 3.7 28.3% vs 38.3%. OSWorld-Verified: human ~72%; best at release 60.76%. The aggregator lists 2026 scores up to 86.1% (Qwen3.8-Max) and 85.0% (Claude Fable 5), all self-reported with differing harnesses.
- Limits: HAL updates paused (models to August 2025), costs overstated up to 2×.
- Verdict: WATCH. Assume coin-flip success on unseen sites until we measure; verify every browser result from page evidence.

**3.5 Browser-agent safety**
- URLs: https://anthropic.com/research/prompt-injection-defenses (2025-11-24); https://arxiv.org/abs/2611.29268 (2026-11-24, abstract only)
- Measured: Anthropic's adaptive attacker, 100 attempts per environment: Opus 4.5 8.0% model-only → 1.4% with safeguards; Sonnet 4.5 13.8% → 1.9%; "No browser agent is immune". AdaptiveVPI (360 pages): adaptive visual injections succeed 91.87% (computer-use) and 91.99% (browser-use) across 10–11 defence configurations.
- Limits: vendor self-evaluation; abstract only.
- Verdict: ADAPT. Browsing sessions get no secrets and no state-changing tools without approval (5.4).

### 4. MCP and tool ecosystems

**4.1 MCP specification 2026-07-28**
- URLs: https://modelcontextprotocol.io/specification/2026-07-28/changelog ; https://blog.modelcontextprotocol.io/posts/2026-07-28/
- Innovation: stateless core. `initialize` and `Mcp-Session-Id` removed; version and capabilities ride in each request's `_meta`; `server/discover`; server-initiated requests replaced by Multi Round-Trip Requests (`resultType: "input_required"`, then retry); Tasks moved to an extension (`tasks/get` polling); `ttlMs` / `cacheScope` on lists; deterministic `tools/list` order for prompt caching. Deprecated with a 12-month window: Roots, Sampling, Logging, HTTP+SSE, Dynamic Client Registration.
- Limits: breaking for session-dependent servers; SSE resumability removed.
- Verdict: ADOPT the official TypeScript SDK as client, with 2025-11-25 fallback; build nothing on Sampling or Roots.

**4.2 Progressive disclosure: Tool Search, code execution with MCP, smolagents**
- URLs: https://anthropic.com/engineering/advanced-tool-use (2025-11-24); https://www.anthropic.com/engineering/code-execution-with-mcp (2025-11-04); https://huggingface.co/docs/smolagents/main/tutorials/secure_code_execution (v1.26.0)
- Measured: Tool Search ~77K → ~8.7K tokens before work (−85%); accuracy Opus 4 49% → 74%, Opus 4.5 79.5% → 88.1%. Programmatic tool calling 43,588 → 27,297 tokens (−37%). Tool-use examples 72% → 90% on complex parameters. Code execution "150,000 tokens to 2,000" (method not given).
- Limits: needs a real sandbox; smolagents: "no local python sandbox can ever be completely secure". Calls made inside code skip per-call approval unless the runtime re-gates them.
- Licence: smolagents Apache-2.0 (memory).
- Verdict: ADAPT. Deferred schemas by default; scripted calls for read-only tools only, each inner call re-checked by the host.

**4.3 MCPTox (tool poisoning)**
- URL: https://arxiv.org/html/2508.14925v1 (2025-08-19)
- Measured: 45 real servers, 353 tools, 1,312 cases with the payload in tool metadata. Average attack success 36.5% over 20 model settings; o1-mini 72.8%; highest refusal rate under 3%; enabling reasoning on Qwen3 raised success by 27.8%.
- Limits: 2025 models; no defence evaluated.
- Verdict: ADAPT. Tool descriptions are untrusted input: pin and hash at install, show diffs on change, isolate servers from each other.

**4.4 Sandboxing: Anthropic sandbox-runtime as reference**
- URL: https://cdn.jsdelivr.net/gh/anthropics/sandbox-runtime/README.md (beta research preview)
- Innovation: container-free OS sandbox. Seatbelt on macOS; bubblewrap without a network namespace plus seccomp on Linux; Windows (alpha) via a dedicated local user and WFP filter. Network only through host proxies with a domain allowlist; writes denied by default.
- Limits (stated): Linux glob patterns that cannot apply are skipped (fail open); weaker nested mode inside Docker; Windows Schannel clients cannot complete TLS.
- Licence: not seen (Apache-2.0 from memory).
- Judgement, not measured here: OS sandbox as local default; gVisor or Firecracker for third-party code or server use; Node permission model and WASM as inner layers only.
- Verdict: ADAPT now; reconsider ADOPT when out of beta.

### 5. Prompt-injection defences

**5.1 CaMeL and multi-CaMeL**
- URLs: https://arxiv.org/abs/2503.18813 (v2 2025-06-24); https://arxiv.org/pdf/2610.05640 (2026)
- Innovation: control flow is extracted from the trusted request before untrusted data is read; values carry capabilities; policies are checked at tool calls. Multi-CaMeL shows individually secure agents leak across agent-as-tool boundaries ("boundary laundering") and separates a trusted `message` from untrusted `variables`.
- Measured: 77% of AgentDojo tasks solved with provable security vs 84% undefended. MultiAgentDojo (n=949): attack success 12.9% → 0.2% (per-agent) → 0.0% (multi). Benign utility with multi-CaMeL: GPT-5.5 86.6% → 66.0%; GPT-4.1 78.4% → 24.7%; Gemini 2.5 Pro 76.3% → 26.8%.
- Limits: the plan must foresee every step; "branch steering" remains; only the trivial policy tested; no adaptive attack.
- Licence: research code (not verified).
- Verdict: ADAPT selectively: capability labels and policy-at-tool-call for money and message tools. Full CaMeL planning is not viable on small local models.

**5.2 Design Patterns for Securing LLM Agents**
- URL: https://arxiv.org/html/2506.08837v3 (2025-06-27)
- Innovation: six patterns (Action-Selector, Plan-Then-Execute, LLM Map-Reduce, Dual LLM, Code-Then-Execute, Context-Minimization) and ten case studies; once an agent "has ingested untrusted input, it must be constrained".
- Measured: none (design paper).
- Verdict: ADAPT. Map-Reduce with quarantined, schema-constrained extraction for reading tenders and pages; Plan-Then-Execute for sends and bids.

**5.3 Adaptive-attack evidence: The Attacker Moves Second, AutoDojo, MetaPI**
- URLs: https://arxiv.org/html/2510.09023v1 (2025-10-10); https://arxiv.org/pdf/2606.15057 ; https://arxiv.org/abs/2611.10026 (2026-11-06, abstract only)
- Measured: 12 defences bypassed, most above 90%: Spotlighting and sandwiching >95%, MetaSecAlign 2% → 96%, PromptGuard / Model Armor / Protect AI >90%, MELON 76–95%; 500+ human red-teamers broke every scenario. AutoDojo (six optimiser iterations, GPT-4o-mini): PIGuard 0.0% static → 28.0% adaptive; Spotlighting 46.8%; CaMeL 0.0% but clean utility 26.3% (66.7% undefended). MetaPI: "no evaluated defense simultaneously achieves strong utility and strong security".
- Limits: the first paper did not attack CaMeL-class defences.
- Verdict: AVOID detectors, delimiters or "robust" fine-tunes as the control. ADAPT adaptive red-team cases into our eval suite.

**5.4 Agents Rule of Two; lethal trifecta**
- URLs: https://ai.meta.com/blog/practical-ai-agent-security/ (2025-10-31); https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/ (2025-06-16)
- Innovation: within one session an agent holds at most two of [A] untrustworthy input, [B] sensitive systems or private data, [C] state change or external communication; all three need human approval or a fresh context.
- Measured: none.
- Limits: does not cover hallucination or over-privilege; users rubber-stamp (1.1).
- Verdict: ADOPT as a host-enforced invariant: session flags computed from tools actually used; the third flag raises an approval card or a context hand-off.

### 6. Generative interfaces

**6.1 MCP Apps (SEP-1865)**
- URL: https://modelcontextprotocol.io/seps/1865-mcp-apps-interactive-user-interfaces-for-mcp.md (Final; created 2025-11-21)
- Innovation: predeclared `ui://` HTML templates referenced from tool metadata, rendered in a mandatory sandboxed iframe; UI-to-host messages are loggable MCP JSON-RPC; hosts may require consent for UI-initiated tool calls. Unifies MCP-UI and OpenAI's Apps SDK.
- Limits: HTML only; server-supplied HTML remains a phishing surface.
- Verdict: ADAPT as host for third-party servers (own origin, no ambient credentials); not for our own UI.

**6.2 A2UI 1.0**
- URL: https://developers.googleblog.com/en/a2ui-10-build-delightful-fast-reliable-agentic-experiences/ (2026-11-11)
- Innovation: first stable release. The agent places only components the app registered; server-side data binding keeps sensitive values from the model; progressive rendering; 1.0 adds bidirectional function calls and accessibility. Renderers: React, Angular, Lit, Flutter, SwiftUI (Compose at 0.9.1).
- Measured: none.
- Licence: Apache-2.0 (memory).
- Verdict: WATCH. Keep our view schema's catalog and data-model split compatible for later export.

**6.3 AG-UI**
- URL: https://docs.ag-ui.com/concepts/events
- Innovation: typed agent-to-front-end event stream: every run ends in `RunFinished` or `RunError`; text, tool-call and reasoning streams; `StateSnapshot` and `StateDelta` (RFC 6902 JSON Patch); interrupts as a `RunFinished` outcome resumed by a new run.
- Limits: pre-1.0; interrupt details partly draft.
- Licence: MIT (memory).
- Verdict: ADAPT its event vocabulary for our own stream.

**6.4 Catalog-constrained UI languages: json-render, OpenUI Lang**
- URLs: https://cdn.jsdelivr.net/gh/vercel-labs/json-render@main/README.md ; https://raw.githubusercontent.com/thesysdev/openui/main/README.md
- Innovation: developer-defined catalog (Zod schemas for components and actions); the prompt is generated from the catalog; output is validated against it; no code execution. json-render uses a flat element map (`root` plus `elements` by id) that streams and patches well. OpenUI Lang is a compact streaming-first language.
- Measured: OpenUI's own benchmark (tiktoken, seven scenarios): 4,800 tokens vs 10,180 for json-render (−52.8%; best case −67.1%). Neither reports validity rates.
- Licence: json-render Apache-2.0; OpenUI MIT.
- Verdict: ADAPT. One closed language of our own with a grammar for local models; token count matters most for small models.

### 7. Routing and small-model effectiveness

**7.1 RouteLLM, then LLMRouterBench and RouterArena**
- URLs: https://arxiv.org/abs/2406.18665 (v4 2025-02-23); https://arxiv.org/html/2601.07206 (2026-01-12); https://arxiv.org/html/2510.00202v3 (2025-11-27)
- Measured: RouteLLM: cost cut "over 2 times in certain cases". LLMRouterBench (391,645 instances, 21 datasets, 33 models): several routers do not beat the best single model; top methods gain up to 4% accuracy, or cut cost up to 31.7% at equal accuracy; OpenRouter −24.7% vs best single; a large oracle gap from "model-recall failures". RouterArena (~8,400 queries): "No router ranks at the top across all metrics"; robustness uniformly low.
- Limits: question-answer tasks, not agent trajectories.
- Verdict: AVOID learned general routers. ADAPT rule- and outcome-based routing: per-task-class defaults, escalation on verified failure, a ledger of checked outcomes per model.

**7.2 Constrained decoding: JSONSchemaBench**
- URL: https://arxiv.org/html/2501.10868v3 (2025-02-27)
- Measured: 9,558 real schemas. Guidance had the highest coverage on six of eight datasets, llama.cpp on two; OpenAI and Gemini the lowest (0.07 vs 0.86 on GitHub-Easy). Outlines compile time up to ~8 s. Constrained decoding "can speed up the generation process by 50%" and raised accuracy 3–4 points (GSM8K 80.1 → 83.8).
- Limits: 1B and 8B Llama models; early-2025 engine versions.
- Licence: llama.cpp MIT, Guidance MIT, XGrammar and Outlines Apache-2.0 (memory).
- Verdict: ADOPT grammar-constrained output on every local endpoint that offers it; keep schemas inside the engine's covered subset and test each one.

**7.3 Tool-call reliability on local models**
- URLs: https://www.docker.com/blog/local-llm-tool-calling-a-practical-evaluation/ (2025-06-30); https://arxiv.org/pdf/2609.07370 (2026-09-07)
- Measured: Docker (21 models, 3,570 cases), tool-selection F1: qwen3:14B-Q4 0.971 vs gpt-4 0.974; qwen3:8B 0.919–0.933; llama3.3:70B 0.607; quantisation "no significant difference"; 84–142 s per interaction vs ~5 s hosted. Sub-2B on CPU (100 prompts): best 79% recovered-call success (Qwen2.5-1.5B), but 5 of 1,000 outputs strictly valid JSON; 89.4% of failures at JSON recovery.
- Limits: short tasks, 2025 models, no constrained-decoding arm.
- Verdict: ADAPT. Treat a small model as a "fallible proposal generator": constrain, validate, bounded repair, default to no action; profile each model, do not infer from size.

**7.4 Context Rot**
- URL: https://www.trychroma.com/research/context-rot (2025-07-14)
- Measured: 18 models. Every family scored higher on focused (~300 tokens) than full (~113k tokens) LongMemEval prompts; one distractor lowers accuracy and four lower it further; shuffled haystacks beat coherent ones for all 18.
- Limits: synthetic retrieval tasks; 2025 models.
- Verdict: ADAPT. Only decision-relevant evidence enters context; the rest stays in the evidence store by reference.

## Open questions / not verified

- Licences marked "(memory)" were not seen on the page opened; confirm before any ADOPT.
- Abstract only: AdaptiveVPI (3.5), MetaPI (5.3). Terminal-Bench paper body not read. The "1.6% / 98.4%" figure (1.1) is a community estimate cited by the paper. mini-swe-agent's ">74%" names no model. OSWorld 2026 scores are self-reported via an aggregator. Hermes: landing page only.
- Seen only on an aggregator page: arXiv 2606.26479 (Progent on Qwen2.5-7B: attack success 25.8% → 4.2%, a hand-written adaptive attack reached 2.6%). Weak evidence that out-of-band enforcement holds on a small model.
- Not opened: OpenCode, goose, DeerFlow 2, Vercel AI SDK generative UI, Cloudflare Code Mode, the AgentDojo and Spotlighting papers, gVisor and Firecracker documentation.
- Open: (1) Does capability-based planning work at all with 8–14B local models? No data found. (2) No public validity-rate measurement of model-written UI by format and model size. (3) No independent live-web benchmark with late-2026 models. (4) Effect of grammar-constrained tool calls on multi-step tasks with current local models is unmeasured. (5) How many MCP servers we need already speak 2026-07-28.
