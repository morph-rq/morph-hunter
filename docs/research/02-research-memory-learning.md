# Research ledger B: deep research, verification, multi-agent, knowledge and memory, self-improvement

Researched: 2026-12-11

Method: each entry's primary page was opened unless marked "(not opened)"; many were stored copies retrieved Sep–Dec 2026. Numbers are quoted only where seen on the primary page, otherwise "not verified". Vendor-authored sources are flagged.

## Key takeaways for Morph Hunter

- **Citations are the weakest part of every measured deep-research system.** Links resolve (>94%) but only 39–77% of cited claims are supported, falling about 42% as tool calls grow from 2 to 150; 3–13% of cited URLs never existed (A4). Check each claim against the fetched page in host code, and treat research depth as a risk.
- **Models do not discount copied sources.** A paraphrased cluster of one false page is credited like independent evidence (dependence discount index about 1.0); 7 of 12 models "launder" 29–96% of weak-origin claims (B3, B4). Count independent origins, not pages; shared errors are the classic copy signal (B5).
- **A typed provenance verdict must travel with every handoff.** Prose briefings lost the warning in 76 of 100 cases; a typed label cut that to 3 and a carried verdict to 0 of 400 (B4). D5 gives the same rule for memory.
- **LLMs are not Bayesian aggregators.** They weight their prior at 0.20–0.65 of rational, adopt supplied wrong candidates at 0.93–1.00, and are near chance at telling reliable sources from unreliable (B6). Credence arithmetic belongs in deterministic code.
- **Multi-agent pays only for breadth-first, read-only work.** Anthropic: +90.2% at about 15× chat tokens (A1). Controlled study: +80.8% on decomposable finance, −39% to −70% on sequential planning, saturation above about 45% single-agent accuracy, errors amplified 17.2× without central verification versus 4.4× with it (C2). Use one writer, parallel read-only scouts, a clean-context verifier (C3).
- **Debate is not verification.** Its gains are mostly voting (C4).
- **The right memory model is bi-temporal, invalidate-never-delete, with provenance (D1), but vendor memory benchmarks are unreliable**: LoCoMo's key is 6.4% wrong, its judge accepts 62.8% of wrong answers, and full-context or plain-file baselines beat memory products (D3). An explicit dependency graph more than doubles compositional accuracy (D4).
- **Belief revision must be executed by the host.** Small open-weight models lose 30 points on still-supported answers after a retraction; instructions recover 3 (D5).
- **Self-improvement is credible only with an automatic evaluator, staged evaluation and hidden test tasks** (E1–E3). For text artefacts, GEPA-style search needs only 100–500 evaluations (E3).
- **Self-written skills and lessons mostly do not help.** Curated skills add 16 points, self-generated ones about zero; raw trajectories beat distilled skills; lesson modules lose to a budget-matched plain agent (E5, E6).
- **Lessons carry luck.** After a chance failure of the better option, a written lesson raised the worse choice from 0.4% to 11.6% (E7). With noisy payoffs, grade decisions against what was knowable, not outcomes.
- **Public search benchmarks are contaminated**: 18–60% of BrowseComp questions return leaked answer pages on four of five search APIs (A7). Evaluate on a fixed corpus (A2) and private queries.

## Entries

### 1. Deep research and information retrieval

**A1. Anthropic, "How we built our multi-agent research system"**
- Source: https://www.anthropic.com/engineering/multi-agent-research-system — 13 Jun 2025 (vendor).
- Innovation: orchestrator–worker. A lead agent plans, saves the plan to memory and spawns 3–5 subagents with separate contexts; a separate CitationAgent attributes claims after synthesis. Effort scales with the query (1 agent and 3–10 calls for a fact; 10+ subagents for complex research).
- Results: +90.2% over single-agent Opus 4 on an internal eval; on BrowseComp token usage explains 80% of variance (95% with tool calls and model choice); about 4× (agent) and 15× (multi-agent) chat tokens; parallelism cut research time up to 90%. Evaluation began with about 20 real queries and one rubric-judge call.
- Limits: internal eval; poor fit for shared-context tasks; early versions spawned 50 subagents for simple queries.
- Licence: n/a.
- **Verdict: ADAPT** — parallel scouts, one synthesiser, citation as a separate pass; gate the 15× cost by value of information.

**A2. BrowseComp and BrowseComp-Plus**
- Sources: https://arxiv.org/abs/2504.12516 (Apr 2025); https://arxiv.org/abs/2508.06600, https://aclanthology.org/2026.acl-long.1023/ (ACL 2026).
- Innovation: 1,266 "inverted" questions, hard to find and easy to verify. Plus replaces the live web with a fixed corpus (about 100K pages, 830 queries, human-verified positives, mined hard negatives), separating retriever from agent.
- Results: Deep Research 51.5% (trained on targeted data) with 91% calibration error; o1 9.9%; human trainers solved 29.2% and gave up on the rest after about two hours; 64 attempts with best-of-N add 15–25%. Plus: Search-R1+BM25 3.86%; GPT-5+BM25 55.9%; GPT-5+Qwen3-Embedding-8B 70.1% with fewer searches.
- Limits: short answers only; the live-web version is contaminated (A7); Plus data licence not verified.
- **Verdict: ADAPT** — a fixed-corpus harness for our retriever and agent; never trust stated confidence; retriever quality is worth about 14 points.

**A3. DeepResearch Bench and LangChain open_deep_research**
- Sources: https://arxiv.org/abs/2506.11763, https://github.com/Ayanami0730/deep_research_bench (MIT); https://github.com/langchain-ai/open_deep_research (MIT).
- Innovation: 100 PhD-level tasks in 22 fields; RACE (reference-based report quality with adaptive criteria) and FACT (citation accuracy, effective citations). open_deep_research splits model roles: summarise results, research, compress, write.
- Results: open_deep_research RACE 0.4344 as submitted (#6 on 2 Aug 2025), 0.4309 with GPT-4.1 defaults ($45.98), 0.4943 with GPT-5 (204.6M tokens per run).
- Limits: LLM-judged, and the judge changed to GPT-5.5 in May 2026, so older scores are not comparable. **open_deep_research was archived read-only on 21 Aug 2026.**
- **Verdict: WATCH** the benchmark; **AVOID** the archived code as a dependency; keep the role split.

**A4. Citation audits: DeepTRACE, "Cited but Not Verified", urlhealth, FINDER/DEFT**
- Sources: https://arxiv.org/abs/2509.04499 (Sep 2025); https://arxiv.org/abs/2605.06635 (May 2026); https://arxiv.org/abs/2604.03173 (Apr 2026); https://arxiv.org/abs/2512.01948 (Dec 2025).
- Innovation: statement-level citation and support matrices; a parser that extracts each inline citation and scores Link Works / Relevant / Fact Check; hallucinated-versus-stale URL classification via the Wayback Machine; a 14-mode failure taxonomy from about 1,000 reports.
- Results: deep-research citation accuracy 40–80%, unsupported statements 12.5% (GPT-5 DR) to 97.5% (Perplexity DR) over 303 queries; link validity >94%, relevance >80%, fact check 39–77% across 14 models, dropping about 42% from 2 to 150 tool calls; 3–13% hallucinated and 5–18% non-resolving URLs, under 1% once the agent has a liveness tool; failures concentrate in evidence integration and verification.
- Limits: LLM judges (DeepTRACE support judge r = 0.62 with humans); urlhealth licence not verified.
- **Verdict: ADAPT** — the three-part per-citation check plus a liveness check before any claim is stored.

**A5. GPT Researcher and STORM / Co-STORM**
- Sources: https://github.com/assafelovic/gpt-researcher (Apache-2.0); https://github.com/stanford-oval/storm (MIT; knowledge-storm 1.1.0, Jan 2025).
- Innovation: planner → parallel crawlers with source tracking → publisher, a recursive breadth/depth tree, and a context filter before synthesis. STORM asks questions from several discovered perspectives; Co-STORM adds a moderator that raises retrieved-but-unused information.
- Results: self-reported only (filter keeps 73% of relevant passages versus 46% for embeddings on 28 replayed tasks).
- Limits: STORM's authors say it "cannot produce publication-ready articles"; both are Python and cloud-first, though both accept OpenAI-compatible endpoints.
- **Verdict: ADAPT** — perspective-guided questioning, the "unused evidence" moderator, replayed-source tests; no dependency.

**A6. FS-Researcher, WebThinker, LiteResearcher**
- Sources: https://arxiv.org/abs/2602.01566 (Feb 2026); https://github.com/RUC-NLPIR/WebThinker (MIT, NeurIPS 2025); https://arxiv.org/abs/2604.17931 (Apr 2026, v5 Jul).
- Innovation: a file-system workspace as external memory, where a Context Builder archives raw sources and writes notes and a Report Writer writes only from that base. WebThinker lets a reasoning model search, navigate and draft inside one thought stream. LiteResearcher trains a 4B model by RL in a simulated search world.
- Results: FS-Researcher and WebThinker numbers not verified; LiteResearcher-4B claims GAIA 71.3% and Xbench 78.0% (abstract, unreplicated).
- Licence: FS-Researcher and LiteResearcher not verified.
- **Verdict: ADAPT** the builder/writer split over files; **WATCH** small trained research models for the local tier.

**A7. Hosted research and the search layer**
- Sources: https://developers.openai.com/api/docs/guides/deep-research; https://blog.google/innovation-and-ai/models-and-research/gemini-models/next-generation-gemini-deep-research/ (21 Apr 2026); https://github.com/searxng/searxng; https://brave.com/blog/search-api-benchmarks/ (2 Dec 2026, vendor); https://parallel.ai/articles/best-ai-search-for-agents (vendor).
- Findings: OpenAI exposes background runs, citation annotations and a list of every consulted source, and advises keeping public web search and private data lookups in separate requests. Gemini Deep Research Max adds plan review and MCP sources; its benchmark figures are not verified. Brave ran 12 benchmarks over five providers: the share of BrowseComp questions returning a leaked answer page was Perplexity 60%, Keenable 41%, Exa 25%, Brave 18%, Parallel 3–4%; significant pairwise differences fell from 39 to 6 of 180 once those were removed. Parallel's own 50-question run: Parallel 74%, Exa 70%, Tavily 66%.
- Limits: both comparisons are by vendors. Exa, Tavily and Jina documentation (not opened).
- Licence: SearXNG **AGPL-3.0 (copyleft)**.
- **Verdict: AVOID** hosted deep research as a core dependency; **ADOPT** SearXNG only as a separate, unmodified service behind a provider interface.

### 2. Source verification and claim checking

**B1. FActScore → SAFE → VeriScore → FaStFact**
- Sources: https://arxiv.org/abs/2305.14251 (2023); https://arxiv.org/abs/2403.18802 (Mar 2024); https://arxiv.org/abs/2406.19276 (Jun 2024); https://arxiv.org/html/2510.12839v2 (EMNLP 2025); critique https://arxiv.org/abs/2403.11903.
- Innovation: atomic-fact precision against a source; search-augmented checking per fact; verifiable claims only, with open-weight models; FaStFact extracts claims per chunk with a confidence label (confident ones skip search) and verifies against full crawled pages ranked by BM25.
- Results: SAFE agrees with humans on 72% of about 16k facts and wins 76% of 100 disagreements at over 20× lower cost; FaStFact's score is 0.012 from ground truth (baselines 0.107–0.195) at 5,615 tokens per sample versus 49,622 (SAFE) and 22,848 (VeriScore); its verifier matches human labels 85.3%.
- Limits: scores move with the decomposition method; snippets of 20–40 tokens give inconclusive verdicts. Code licences not verified.
- **Verdict: ADAPT** — FaStFact's shape, full-page evidence, a fixed and tested decomposer.

**B2. MiniCheck**
- Source: https://arxiv.org/abs/2404.10774 (EMNLP 2024).
- Innovation: a 770M model trained on synthetic hard errors to check a claim against a grounding document.
- Results: GPT-4-level accuracy on LLM-AggreFact at about 400× lower cost (abstract).
- Limits: checks support in a given document, not truth; licence not verified.
- **Verdict: ADOPT** (subject to licence) — a small local support checker fits a model-independent verifier.

**B3. Evidence Laundering (EMNLP 2026)**
- Source: https://aclanthology.org/2026.emnlp-main.509.pdf.
- Innovation: matched corpora (one false page; a paraphrased cluster; truly independent pages) and a Dependence Discount Index; a gate between retrieval and agent that clusters pages by a structural "masked skeleton" and keeps one per cluster.
- Results: false-publish rate 0.71 → 0.83 with the cluster; DDI 1.00 (0.71–1.01 across eight settings); no dose response from 3 to 10 copies; the gate yields effective source counts of 1.03 for the cluster versus 4.94 for independent pages; on natural news precision 0.949, recall 0.359.
- Limits: synthetic claims; independently written false pages evade the gate (recall 0.0765); code licence not stated.
- **Verdict: ADAPT** — an effective-source count in front of the agent, with metadata and semantic signals added.

**B4. LaunderBench**
- Source: https://arxiv.org/pdf/2611.38579 (Nov 2026 by arXiv id).
- Innovation: fictional claims in three citation topologies with matched solid controls; separates identifying provenance from using it, and tests handoffs between agents.
- Results: seven of twelve models launder 29–96%; GPT-5.5, o3 and the Claude models 0–5% while accepting 79–100% of controls. Giving the worst model the citation graph left 22 of 30 laundered; giving it the verdict left none. GPT-4o flagged 97 of 100 itself, yet 76 of its 100 prose briefings led downstream answers to launder; a typed label cut that to 3; carried verdicts gave 0 of 400.
- Limits: synthetic. Licence: MIT code, CC-BY-4.0 data (stated as intended).
- **Verdict: ADOPT** as a regression suite; **ADAPT** the typed-verdict handoff.

**B5. Source dependence in truth discovery (Dong et al. 2009; Li et al. 2012)**
- Sources: https://lunadong.com/publication/dependence_vldb.pdf; https://arxiv.org/pdf/1503.00303.
- Innovation: Bayesian estimate that two sources are dependent from shared *false* values, which are rare under independence; copier votes are discounted; truth, source accuracy and dependence are solved together.
- Results: precision 0.89 versus 0.71 for voting on bookstore data; on stock and flight data over 70% of items had conflicting values, and removing copiers raised voting precision 0.864 → 0.927 (flights); adding low-quality sources can lower recall.
- Limits: assumes acyclic direct copying over a snapshot.
- **Verdict: ADAPT** — the deterministic core of correlated-source aggregation.

**B6. How models weigh evidence and sources**
- Sources: https://arxiv.org/pdf/2609.04290 (Sep 2026); https://arxiv.org/pdf/2607.19355; https://arxiv.org/pdf/2510.13749.
- Findings: over 10M trials on 12 open models, fitted prior weight is 0.20–0.65; constraint-violating candidates are adopted at 0.93–1.00 even after being rejected in isolation; repeated agreeing messages count sub-additively. Across 13 models source discernment is near chance (best about 0.06) and popularity matters twice as much as reliability; rating the source first helps. Chat assistants cite few low-credibility domains (0.7–2.3%) but only 74–86% of their statements are grounded.
- Limits: numeric and arithmetic tasks; preprints.
- **Verdict: ADAPT** — the model never fuses evidence; it sees one computed verdict per claim; credibility lists are priors only.

### 3. Multi-agent coordination

**C1. MAST, "Why Do Multi-Agent LLM Systems Fail?"**
- Source: https://arxiv.org/abs/2503.13657 (NeurIPS 2025).
- Innovation: 14 failure modes in three groups from 1,600+ traces of seven frameworks (annotator κ = 0.88).
- Results: step repetition 15.7%, reasoning–action mismatch 13.2%, unaware of termination 12.4%, disobeying the task 11.8%; verification failures about 23.5%. Role and verification fixes gave ChatDev +9.4% and +15.6% without removing most failures.
- Limits: 2024–25 frameworks; dataset licence not verified.
- **Verdict: ADAPT** — the modes as a trace-review checklist.

**C2. "Towards a Science of Scaling Agent Systems" (Google/MIT)**
- Sources: https://arxiv.org/abs/2512.08296 (v3 Apr 2026); also https://arxiv.org/abs/2505.18286.
- Innovation: 260 controlled configurations across five architectures and three model families.
- Results: +80.8% (centralised, finance) to −70.0% (sequential planning); saturation once single-agent accuracy passes about 45%; error amplification 17.2× independent versus 4.4× centralised; tool-heavy tasks pay more overhead; the fitted model picks the best architecture for 87% of held-out configurations (R² only 0.37–0.41). The second study finds the multi-agent advantage shrinks as models improve.
- **Verdict: ADAPT** — a written rule for when to fan out, always with central verification.

**C3. Cognition: "Don't Build Multi-Agents" and "Multi-Agents: What's Actually Working"**
- Sources: https://cognition.com/blog/dont-build-multi-agents (Jun 2025); https://cognition.com/blog/multi-agents-working (Apr 2026). Vendor.
- Innovation: share full traces, because actions carry implicit decisions that conflict. Ten months on, what works keeps a single writer: a reviewer with *no* shared context, a smaller primary calling a larger model as a tool, and manager/child delegation. Parallel-writer swarms still do not work.
- Results: review agent finds about 2 bugs per PR, 58% severe; a weak primary fails to know when to escalate.
- **Verdict: ADAPT** — single writer, clean-context adversarial reviewer; escalation needs host-side triggers for small models.

**C4. Debate versus voting**
- Sources: https://arxiv.org/abs/2508.17536 (NeurIPS 2025); https://arxiv.org/pdf/2610.04686 (Oct 2026).
- Innovation: beliefs under debate form a martingale, so debate alone does not raise expected correctness; most gains are voting. Debate helps only when a correct minority proposal exists and the readout weighs verification evidence.
- Results: about +1.5 to +2.0 points over plain debate on 4B–7B models, with some answers damaged.
- **Verdict: AVOID** debate as a verifier; use independent samples plus evidence-checked selection.

### 4. Knowledge graphs, memory and belief revision

**D1. Graphiti / Zep**
- Sources: https://arxiv.org/abs/2501.13956 (Jan 2025); https://github.com/getzep/graphiti (Apache-2.0).
- Innovation: episodes (raw, with provenance), entity edges and communities; four timestamps per fact (valid/invalid in the world, created/expired in the system); contradicted edges are invalidated, not deleted; retrieval fuses cosine, BM25 and graph traversal with no LLM call.
- Results (vendor): LongMemEval 71.2% versus 60.2% full-context (gpt-4o), latency 28.9 s → 2.58 s, context 115k → 1.6k tokens; one question type got 17.7% worse.
- Limits: new information always wins; ingestion needs reliable structured output and fails with small models (README); needs Neo4j or FalkorDB; opt-out telemetry.
- **Verdict: ADAPT** — port the bi-temporal edge and invalidation model into our own embedded store; add credences and justifications, which it lacks.

**D2. HippoRAG 2 and LazyGraphRAG**
- Sources: https://arxiv.org/abs/2502.14802 (ICML 2025), https://github.com/osu-nlp-group/hipporag (MIT); https://www.microsoft.com/en-us/research/blog/lazygraphrag-setting-a-new-standard-for-quality-and-cost/ (Nov 2024).
- Innovation: Personalized PageRank over a graph of passages and extracted phrases, seeded by query-to-triple matches. LazyGraphRAG defers all LLM work to query time.
- Results: average F1 59.8 versus 57.0 (NV-Embed-v2), 49.6 (GraphRAG), 6.6 (LightRAG); 2Wiki 71.0 versus 61.5. LazyGraphRAG indexes at 0.1% of GraphRAG's cost.
- Limits: summarising graph methods lose to plain embeddings on simple questions; GraphRAG and LightRAG repositories (not opened).
- **Verdict: ADAPT** PageRank over our claim graph for multi-hop recall; **AVOID** LLM-summarised community indexes.

**D3. Memory benchmarks and their critiques**
- Sources: https://arxiv.org/abs/2410.10813 (LongMemEval); https://penfieldlabs.substack.com/p/we-audited-locomo-64-of-the-answer (Apr 2026, anonymous); https://www.getzep.com/blog/lies-damn-lies-statistics-is-mem0-really-sota-in-agent-memory/ (vendor); https://www.letta.com/blog/benchmarking-ai-agent-memory (vendor); https://arxiv.org/abs/2511.10523 (ConvoMem).
- Findings: LoCoMo has 99 wrong keys in 1,540 and its judge passed 62.81% of deliberately wrong answers; full-context gpt-4o-mini (72.90%) beats Mem0 (68.44%); an agent with grep over one file scores 74.0%; full context gets 70–82% where Mem0 gets 30–45% below 150 conversations.
- **Verdict: ADAPT** — our memory tests must exceed the context window, include updates and abstention, use a judge validated on wrong answers, and report a full-context baseline.

**D4. RECON and "The Value of Memory in Language Agents"**
- Sources: https://arxiv.org/pdf/2607.16716; https://arxiv.org/pdf/2610.31303 (2026 preprints).
- Innovation: questions on cascade propagation, source conflict and counterfactuals over 50–100K-token case files; a decision-theoretic value of memory.
- Results: best long-context 0.287, best memory product 0.211, a ground-truth dependency graph 0.654. A 4 KB ledger plus BM25 recovery matches full history on LoCoMo at about 7% of the tokens; dependency-scoped review loss 0.056 versus 0.188 for full context; commits that check ancestors gave 0.024 loss with no damage versus 0.048 with three damaging commits for accept-all.
- **Verdict: ADAPT** — explicit dependency edges, ledger plus recovery, ancestor-checked commits.

**D5. Belief revision for agent memory**
- Sources: https://arxiv.org/pdf/2610.05732 (PACMI); https://arxiv.org/pdf/2609.02127 (artefact MIT); https://arxiv.org/abs/2603.17244; https://arxiv.org/pdf/2611.37980. JTMS, ATMS and AGM originals (not opened).
- Innovation: typed dependency edges with propagation over ACTIVE / NEEDS-VERIFICATION / HISTORICAL-ONLY / SUPERSEDED; a resolver returning Supported / Unknown / Unavailable before anything is asserted; immutable revisions satisfying AGM postulates.
- Results: PACMI 0.99 versus 0.90 accuracy, but its cascade ablation is not significant (p = 0.057) and edges were hand-supplied; typed mediation released 0 of 19 unsafe statements versus 18–19 for flat or source-tagged memory (24 hand-written cases); after a retraction ten open models lose 30.3 points on answers that stayed supported, and instructions recover 3.2.
- **Verdict: ADAPT** — a host-run justification graph with validity states; the model never decides what a retraction invalidates.

**D6. LLM-curated memory stores: Mem0, A-MEM, Hindsight**
- Sources: https://arxiv.org/abs/2504.19413; https://arxiv.org/abs/2502.12110; https://arxiv.org/abs/2512.12818.
- Innovation: LLM-extracted facts consolidated on write; notes whose earlier versions are rewritten; separate networks for world facts, experiences and beliefs.
- Results: Mem0 claims +26% over OpenAI memory (disputed, D3); Hindsight claims 39% → 83.6% with a 20B open model. All vendor or author claims on the benchmarks criticised in D3; licences not verified.
- **Verdict: AVOID** as dependencies (destructive rewrites, no provenance); **WATCH** Hindsight's facts/beliefs separation.

### 5. Continual learning and self-improving agents

**E1. Darwin Gödel Machine and HyperAgents**
- Sources: https://arxiv.org/abs/2505.22954 (v3 Mar 2026), https://github.com/jennyzzt/dgm (Apache-2.0); https://arxiv.org/pdf/2603.19461.
- Innovation: an archive of self-modified coding agents validated empirically; HyperAgents makes the meta-agent itself editable so the method leaves coding.
- Results: SWE-bench 20.0 → 50.0%, Polyglot 14.2 → 30.7%, gains transferring across models. HyperAgents: paper review 0.0 → 0.710, reward design 0.060 → 0.372 on hidden test tasks.
- Safeguards: staged evaluation, sandbox without network, hidden tests, full logs, human oversight.
- Limits: about two weeks per run; proxy gaming is not ruled out; HyperAgents licence not stated.
- **Verdict: WATCH**; copy the safeguards now.

**E2. Search over code with an evaluator: ADAS, SICA, AlphaEvolve**
- Sources: https://arxiv.org/abs/2408.08435; https://arxiv.org/abs/2504.15228; https://arxiv.org/abs/2506.13131.
- Results: SICA 17% → 53% on a SWE-bench Verified subset; AlphaEvolve found a 48-multiplication 4×4 complex matrix product.
- Limits: all need an automatic, trustworthy scorer.
- **Verdict: ADAPT** only where we own a deterministic evaluator (the economic simulator, parsers, extraction rules).

**E3. GEPA**
- Sources: https://arxiv.org/abs/2507.19457 (ICLR 2026 oral); https://github.com/gepa-ai/gepa (MIT).
- Innovation: an LLM reads full traces, proposes a text mutation, tests it on a minibatch, and keeps a Pareto front per example rather than one best prompt.
- Results: +6% average over GRPO with up to 35× fewer rollouts; over 10% above MIPROv2; 100–500 evaluations.
- Limits: needs a metric and a validation set.
- **Verdict: ADAPT** — the cheapest credible optimiser for prompts used with small local models.

**E4. ACE (Agentic Context Engineering)**
- Source: https://arxiv.org/abs/2510.04618 (ICLR 2026).
- Innovation: an itemised playbook changed by small deltas instead of rewrites, avoiding "context collapse"; learns from execution feedback without labels.
- Results: +10.6% on agent benchmarks, +8.6% finance. Official code not verified.
- **Verdict: ADAPT** — delta updates with per-item evidence counters.

**E5. Do skills help? SkillsBench, SkillLearnBench, SkillEvolBench**
- Sources: https://arxiv.org/abs/2602.12670 (v4 Jun 2026); https://arxiv.org/html/2604.20087v1; https://arxiv.org/html/2605.24117.
- Results: curated skills +16.2 points (84 tasks, 7,308 runs), 16 tasks worse, self-generated −1.3; 2–3 focused modules +18.6 versus −2.9 for comprehensive docs; a small model with skills (27.7%) beats a large one without (22.0%). Generated skills reach 27–31% against 74.5% human-written; self-feedback drifts, external feedback keeps improving. Raw trajectories are the strongest baseline; self-revised skills −2.56 points.
- **Verdict: ADAPT** — few, short, human-reviewed skills; paired evaluation; external feedback only.

**E6. Lesson memories: ExpeL, ReasoningBank, and a budget-matched test**
- Sources: https://arxiv.org/abs/2308.10144; https://arxiv.org/abs/2509.25140; https://arxiv.org/pdf/2606.15017. Reflexion and Voyager (not opened).
- Results: ReasoningBank +8.3% on WebArena and +4.6% on SWE-bench Verified. Under an equal token budget the plain agent wins: 44.78% versus 39.3–41.0% for three memory modules, with the same order on two other models; one run is unstable (any-of-3 54.0%, all-of-3 42.3%).
- **Verdict: WATCH** — admit a lesson only if it beats a budget-matched baseline over repeated runs.

**E7. "Lessons from Luck"**
- Source: https://arxiv.org/pdf/2610.33029 (Oct 2026, pre-registered, single author).
- Innovation: isolates whether a lesson written after a noisy outcome changes the next decision beyond the outcome itself.
- Results: 11 endpoints, 90,084 answers; worse-option choice 11.6% with a failure-written lesson versus 0.4% for controls (up to +0.352 on one model); an instruction with a "no change" option lowers it to 3.1%.
- Limits: synthetic two-tool worlds.
- **Verdict: ADAPT** — write lessons from decision quality given the evidence at the time, require repeated independent support, keep rollback.

## Open questions / not verified

- The shared web-search allowance ran out mid-task, so coverage is thinner for search APIs and classical belief revision. Not opened: Exa, Tavily and Jina documentation; GAIA leaderboard; Gödel Agent; Reflexion; Voyager; JTMS/ATMS/AGM originals; GraphRAG, LightRAG and Mem0 repositories.
- Licences not verified (GitHub API unavailable): BrowseComp-Plus, FS-Researcher, LiteResearcher, FActScore, SAFE, FaStFact, MiniCheck, Evidence-Laundering, MAST data, LongMemEval, Mem0, A-MEM, Hindsight, HyperAgents, ReasoningBank, ACE.
- Numbers not verified: Gemini Deep Research Max and current OpenAI deep-research benchmarks; DeepResearch Bench product leaderboard; FS-Researcher and WebThinker scores; the DGM objective-hacking case study.
- Dates of several 2026 preprints are inferred from arXiv ids; HyperAgents shows a March id and a 3 Nov 2026 page date.
- What replaced the archived open_deep_research is unknown.
- No source measured laundering or lesson-luck effects on the real web or in economic decisions; both need our own tests.
- Whether MiniCheck-class checking holds on financial and tender documents, or outside English, is untested.
- Entries B4, B6, D4, D5, E6 and E7 rest on unreviewed 2026 preprints, several single-team or single-author.
