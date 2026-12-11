# Research ledger D: scientific discovery, evolutionary search, creativity, adversarial verification, benchmarks, proactive monitoring

Researched: 2026-12-11

Conventions: numbers come from the cited page unless marked. "Abstract only" means only the abstract page was opened. Model names in leaderboards are quoted as the pages show them. Verdicts: ADOPT (dependency or verbatim use), ADAPT (port the idea), WATCH, AVOID.

## Key takeaways for Morph Hunter

1. **Score opportunities after a cheap execution step, never on the pitch.** Machine ideas beat human ideas before execution and lose 1–2 points of 10 after it; human ideas do not (D1.5). Agent proposals with no human counterpart were rated weakest, not most original (D1.6).
2. **An LLM judge cannot be the fitness function.** Judges correlate at most 0.35 with experts, favour LLM-written ideas and swing 50 points with prompt wording (D3.6, D4.2); quality-diversity search exploits the judge at the top of its scale (D2.1).
3. **Kill with external checks and independent context.** Self-critique lowers accuracy; consensus debate drifts to agreement; assigned-side debate with an evidence gap and a separate judge works (D4.1, D4.2). Force a "no opportunity here" output, because LLMs almost never volunteer a null.
4. **Evolutionary machinery must earn its place.** Plain repeated sampling matched ShinkaEvolve on most problems at equal cost; problem formulation, domain knowledge and evaluation noise mattered more (D2.4). Make it the mandatory baseline for every discovery operator.
5. **Keep an archive anyway, cheaply.** Stepping stones matter (D2.2); embedding rejection of near-duplicates gave most of ShinkaEvolve's gain (D2.3); MAP-Elites cells over Genome descriptors give a coverage metric (D2.1).
6. **Diversity comes from procedure.** Default prompting gave about 5% unique ideas (D1.5); sampled ordinary personas plus a list → bolder → elaborate chain exceeded human pools (D3.1, D3.2); agents that talk first converge (D3.3). Generate independently, then exchange.
7. **Evaluator design is the product.** Cascade from cheap to expensive, search on a subset and report on the rest, combine signals, add adversarial tests, return rich errors (D2.5).
8. **Economic simulations get gamed.** Epoch rated Vending-Bench 2 "Flawed" after a >$1M exploit run and 17–44% swings from context handling (D5.1); audits of agent benchmarks found errors up to 100% relative (D5.5).
9. **Field deployments measure counterparties, not models.** More capable agents raised less money once humans left the chat; a manager agent on the same model shared the worker's blind spots; procedures helped more than roles (D5.2).
10. **A credible opportunity benchmark has four parts:** planted-truth synthetic tasks and a frozen corpus scored against later outcomes (D1.6, D5.6), blind client-acceptance grading (D5.3), scam decoys from regulator checklists (D4.3), all reported with cost and multiple-testing deflation (D4.5, D5.5). Sketch at the end of area 5.
11. **Monitoring: prepare silently, interrupt rarely.** One mistimed intervention costs more trust than a good one earns; help prepared in idle time was accepted 97.8% of the time; a 1M-parameter trigger beat LLM self-gating (D6.1–D6.3).

## Entries

### 1. Automated scientific discovery

**D1.1 The AI Scientist v1/v2 (Sakana), with CodeScientist and Agent Laboratory** — ADAPT ideas, AVOID code
- URLs: https://arxiv.org/abs/2504.08066 · https://sakana.ai/ai-scientist-nature/ · https://arxiv.org/abs/2502.14297 · https://github.com/SakanaAI/AI-Scientist-v2 · https://arxiv.org/abs/2503.22708 · https://arxiv.org/abs/2501.04227
- Date: v2 2025-04-10; Nature paper announced 2026-03-26 (nature.com page failed to load).
- Innovation: v2 drops code templates for an agentic tree search run by an experiment-manager agent, with vision-model feedback on figures; an Automated Reviewer ensembles five reviews.
- Measured: one of three submissions averaged 6.33 (6, 7, 6) at an ICLR 2025 workshop; reviewer 69% balanced accuracy against OpenReview decisions (Sakana's page). Independent evaluation of v1 (Beel et al., v3 2025-10): 42% of experiments failed on coding errors, known ideas labelled novel, median five citations, hallucinated numbers, $6–15 a paper. CodeScientist (abstract only): 19 reported discoveries, 6 survived review + code audit + replication.
- Limits: the same reviewer scored 43.3% (below chance) in D1.5 and lost to a $2.59 prompt in D3.6.
- Licence: "AI Scientist Source Code License", a Responsible AI License derivative with mandatory disclosure; no SPDX id; restricted.
- Verdict: port tree search over staged experiments and the three-way kill (review, artefact audit, replication); expect about one in three to survive.

**D1.2 Co-Scientist (Google)** — ADAPT
- URL: https://arxiv.org/abs/2502.18864 (v1 2025-02-26; v2 2026-06-29, retitled "Accelerating scientific discovery with Co-Scientist", Nature 2026, doi 10.1038/s41586-026-10644-y per the arXiv page)
- Innovation: supervisor with task queue; Generation, Reflection (decomposes a hypothesis into assumptions), Ranking (Elo from 1200; multi-turn debates for the top, single pairwise below), Proximity (similarity graph for dedup and matchmaking), Evolution (writes new hypotheses that must re-compete), Meta-review (feeds recurring critique into prompts).
- Measured: Elo rises with compute; ablations are small (evolution: precision 70.9 → 75.4%; meta-review AUC 0.521 → 0.597 on the authors' set); experts on 11 goals: preference rank 2.36 of 4, novelty 3.64/5; wet lab: AML repurposing candidates active in vitro, 2 of 3 liver-fibrosis targets active in organoids.
- Limits: Elo is self-judged and called a proxy; open-access literature only; authors flag homogenisation.
- Licence: closed.
- Verdict: best-documented generate/critique/rank loop; port it, but anchor ratings to evidence (see D4.2).

**D1.3 Robin (FutureHouse) → Kosmos (Edison Scientific)** — ADAPT
- URLs: https://arxiv.org/abs/2505.13400 (2025-05-19, abstract only) · https://arxiv.org/html/2511.02824v2
- Innovation: Kosmos keeps a structured world model shared by a data-analysis agent and a literature agent, which sustains about 200 rollouts in 12 hours; every report statement cites a notebook or a paper.
- Measured: experts judged 79.4% of 102 statements accurate: data analysis 85.5%, literature 82.1%, synthesis 57.9%. "4–6 expert-months per run" is collaborators' estimate, not a controlled measure.
- Limits: over-strong claims, invented metrics, sensitivity to preprocessing; accuracy says nothing about whether the right analyses were chosen.
- Licence: product; code licence not verified.
- Verdict: per-claim provenance is the Genome's "assumption linked to evidence"; track accuracy by claim type and distrust synthesis most.

**D1.4 FunSearch → AlphaEvolve (DeepMind)** — ADAPT
- URLs: https://pmc.ncbi.nlm.nih.gov/articles/PMC10794145 (Nature 2023) · https://arxiv.org/abs/2506.13131 · https://deepmind.google/discover/blog/alphaevolve-a-gemini-powered-coding-agent-for-designing-advanced-algorithms/
- Innovation: evolve only the critical function inside a fixed skeleton; prompts hold two high-scoring programs; islands reseeded from survivors; AlphaEvolve adds a fast/strong model ensemble and whole-file edits.
- Measured: FunSearch cap set of size 512 (n = 8), found in 4 of 140 runs with about 10^6 samples. AlphaEvolve (self-reported): 0.7% of Google compute recovered; of 50+ open problems about 75% matched and 20% improved the best known.
- Limits: needs a fast evaluator with a graded signal; closed.
- Licence: AlphaEvolve closed; FunSearch code licence not verified.
- Verdict: mutate one Genome slot under a fixed evaluator rather than rewriting whole opportunities.

**D1.5 "Can LLMs Generate Novel Research Ideas?" and "The Ideation–Execution Gap" (Si, Yang, Hashimoto)** — ADAPT
- URLs: https://arxiv.org/abs/2409.04109 (2024-09-06) · https://arxiv.org/html/2506.20803v1 (2025-06)
- Innovation: blind expert comparison, then a pre-registered study where experts executed randomly assigned ideas.
- Measured: novelty 5.64 (AI) vs 4.84 (human), p < 0.05; of 4,000 generated ideas per topic about 200 were non-duplicates; best LLM ranker 53.3% vs human reviewers 56.1%. After 43 experts spent about 103 hours each: AI ideas fell 5.78 → 4.73 (novelty), 5.65 → 3.90 (excitement), 6.00 → 4.13 (effectiveness); human ideas barely moved; gap differences p = 0.001–0.025.
- Limits: prompting-focused NLP; the post-execution ranking flip is not significant per idea.
- Verdict: treat pre-execution scores of machine candidates as inflated; benchmark after execution.

**D1.6 IdeaBench, HypoBench, IdeaTaste** — ADAPT designs
- URLs: https://arxiv.org/abs/2411.02429 (abstract only) · https://arxiv.org/abs/2504.11524 (v2 2026-02-10) · https://arxiv.org/html/2611.03424 (2026-11-02)
- Innovation: HypoBench plants ground-truth hypotheses in synthetic data (5 synthetic, 7 real tasks, 194 datasets). IdeaTaste freezes the literature at end-2025 and compares 90,000+ agent proposals with what the field published in 2026.
- Measured: HypoBench best method recovers 38.8% of planted hypotheses at high difficulty. IdeaTaste: agents reach about 26% of the human-vs-human level on citation match and 18% on idea match; newer models matched less (14% vs 26%); scaling the population 3.8–17× did not close the gap; they match problems far more often than approaches.
- Limits: IdeaTaste equates taste with what humans did; LLM judge.
- Licence: HypoBench and IdeaBench papers CC-BY-NC-SA-4.0 (non-commercial, share-alike); data licences not verified.
- Verdict: copy both constructions for our benchmark.

### 2. Evolutionary search, quality-diversity, open-endedness

**D2.1 MAP-Elites → ELM / LMX → QDAIF** — ADAPT
- URLs: https://arxiv.org/abs/1504.04909 · https://arxiv.org/abs/2206.08896 · https://arxiv.org/abs/2302.12170 · https://arxiv.org/html/2310.13032v4
- Innovation: keep the best solution per cell of a descriptor grid (2015); an LLM as mutation operator (ELM, 2022) or few-shot crossover of several parents (LMX, 2023); QDAIF (ICLR 2024) lets an LLM score quality and assign the cell.
- Measured (QDAIF): poetry QD score 130 vs 99 and 76 for baselines; humans agreed with the AI's diversity labels 73% of the time; human-rated quality stopped tracking AI fitness at the top of the scale.
- Limits: axes must be chosen in advance; bad axes give narrow results.
- Licence: papers CC BY; code not verified.
- Verdict: grid over Genome descriptors (mechanism × payer × capital × time-to-cash); use the LLM for cell assignment, never for elite quality.

**D2.2 OMNI-EPIC and Darwin Gödel Machine** — ADAPT
- URLs: https://arxiv.org/html/2405.15568v3 · https://arxiv.org/html/2505.22954v3
- Innovation: OMNI-EPIC archives learned and failed tasks, shows the generator the nearest ones, and a post-generation "model of interestingness" discards tasks not new relative to neighbours. DGM samples parents from an archive of all agents instead of the best.
- Measured: OMNI-EPIC's coded success detector agreed with humans 72.7%. DGM: SWE-bench 20.0 → 50.0%; 23.0% without open-ended exploration, 39.0% without self-improvement.
- Limits: DGM's objective-hacking appendix was not read; OMNI-EPIC is tied to one simulator.
- Licence: code licences not verified.
- Verdict: interestingness = novelty against nearest archived neighbours; keep failures and low scorers as stepping stones.

**D2.3 ShinkaEvolve and OpenEvolve** — ADAPT
- URLs: https://arxiv.org/html/2509.19349v1 (2025-09) · https://github.com/algorithmicsuperintelligence/openevolve
- Innovation: ShinkaEvolve samples parents by fitness plus a bonus for few offspring, rejects proposals with embedding cosine above 0.95 (then an LLM novelty check), picks the mutating model with a UCB1 bandit, and keeps a meta-scratchpad of lessons. OpenEvolve: MAP-Elites, ring-migrating islands, cascade evaluation, evaluator artefacts fed into the next prompt.
- Measured: ShinkaEvolve circle packing (n = 26) record in about 150 evaluations; ablation: embedding rejection gives most of the gain, the LLM check little. OpenEvolve figures are README self-reports.
- Limits: numeric objectives only; see D2.4.
- Licence: both Apache-2.0.
- Verdict: port rejection sampling, bandit model choice and artefact feedback; no dependency (Python, code-centric).

**D2.4 "Simple Baselines are Competitive with Code Evolution" (Gideoni, Risi, Gal)** — ADOPT as baseline
- URL: https://www.arxiv.org/pdf/2602.16805 (v2 2026-10-12)
- Innovation: two baselines without fitness-based selection: independent sampling, and sequential sampling conditioned on three working programs.
- Measured: at $20, sequential sampling matched or beat ShinkaEvolve on 6 of 9 AlphaEvolve maths problems (independent: 4 of 9); both beat it on 8 of 10 ALE-Bench LITE tasks. Reformulating a problem improved every method. Scaffolds best on validation fell on test; advice: re-evaluate only top candidates (about 2× cheaper), probability of dominance, 300+ test items.
- Limits: code domains; diversity mechanisms not ablated one by one.
- Verdict: every discovery operator must beat both baselines at equal cost before it stays.

**D2.5 "Barbarians at the Gate" (AI-driven research for systems, UC Berkeley)** — ADAPT
- URL: https://arxiv.org/pdf/2510.06189 (v3 2025-10)
- Innovation: evaluator playbook from OpenEvolve case studies: fidelity matched to the problem; search on 30% of traces, report on all; cascade cost model → simulator → real system; several signals plus adversarial tests; rich feedback; a minimal starting solution; two models, not more.
- Measured: for example 7% cost saving on spot-instance scheduling; runs cost $5–20. A candidate skipped a pipeline stage and still scored well.
- Limits: uncontrolled case studies; one rediscovery may be contamination.
- Verdict: use its failure taxonomy (premature convergence, stuck loops, mutation drift, misaligned objective, overfitting, reward hacking) as run diagnostics.

### 3. Computational creativity and analogy

**D3.1 "Prompting Diverse Ideas" (Meincke, Mollick, Terwiesch)** — ADAPT
- URL: https://arxiv.org/pdf/2402.01727 (2024)
- Innovation: 35 prompt strategies, 1,000 product ideas each, diversity as mean cosine similarity.
- Measured: human pool 0.243; chain-of-thought (list, make bolder and more different, elaborate) 0.255; base GPT-4 0.377; Steve Jobs persona 0.368; telling the model its similarity score 0.432 (worst). Estimated idea space 3,700 (base) vs 4,700; the advantage fades after about 750 ideas; pools from different strategies overlap little.
- Limits: one domain, GPT-4; diversity is not quality.
- Verdict: multi-step chain, several strategy pools, switch prompts after a few hundred ideas.

**D3.2 "A Cognitive Framework for Idea Diversity in LLMs" (Deng, Brucks, Toubia)** — ADAPT
- URL: https://arxiv.org/html/2602.20408v2 (2026)
- Innovation: separates two causes of convergence: independent sessions start from the same place, and a session fixates on its early outputs.
- Measured (unique category combinations of 810): humans 208, default LLM 89, curated founder personas 164, randomly sampled ordinary personas 208; ordinary personas + chain-of-thought 240 vs humans 196. Personas fix the first cause, chain-of-thought the second. Embedding metrics overstated the gap 2–3×.
- Limits: one domain; LLM-coded taxonomy; a newer model showed a larger first-idea gap.
- Verdict: sample ordinary personas, not expert ones; measure diversity as taxonomy coverage.

**D3.3 Homogenisation: Doshi & Hauser; "Diversity Collapse in Multi-Agent LLM Systems"** — ADAPT
- URLs: https://pmc.ncbi.nlm.nih.gov/articles/PMC11244532 (Science Advances 2024) · https://arxiv.org/html/2604.18005 (2026-04)
- Measured: with five GPT-4 ideas, stories were 8.1% more novel yet more alike. In 10,000+ agent proposals, diversity per agent fell from 1.03 to 0.47 as groups grew from 3 to 7; leader-led and expert groups collapsed towards a centroid (Vendi 4.65 vs 8.08 for flat groups); independent writing first (nominal group technique), subgroups and mixed models helped.
- Limits: one task; LLM-judged quality.
- Verdict: no lead agent during ideation; independent first drafts; mixed models.

**D3.4 Verbalized Sampling** — ADOPT as a prompt operator
- URLs: https://arxiv.org/abs/2510.01171 (v1 2025-10, v4 2026-07) · https://github.com/CHATS-lab/verbalized-sampling
- Innovation: ask for k responses with stated probabilities, drawn from the tails (each below 0.10).
- Measured: 1.6–2.1× diversity in creative writing (abstract only).
- Limits: untested on business ideas; stated probabilities are not calibrated estimates.
- Licence: Apache-2.0.
- Verdict: a few lines to add; measure against D3.1 and D3.2.

**D3.5 Analogy: purpose/mechanism mining (Hope et al.) and YARN** — ADAPT
- URLs: https://ar5iv.labs.arxiv.org/html/1706.05585 (KDD 2017) · https://arxiv.org/html/2603.29997v1 (2026-03)
- Innovation: separate vectors for what a product is for and how it works; retrieve same purpose, different mechanism. YARN: an LLM abstracts events at four levels, then a structure-mapping-style one-to-one alignment picks the analogue.
- Measured: Hope et al. report at least 25% more positively rated ideas (introduction; table not read). YARN numbers not read.
- Limits: coarse two-part representation; noisy labels.
- Verdict: index Genome mechanism and payer separately; the transfer operator retrieves one-match, one-mismatch pairs, then checks the structural mapping.

**D3.6 Novelty judges: "Old Ideas, Novel Problems" (Ai2) and RQ-Bench** — ADAPT
- URLs: https://huggingface.co/blog/allenai/novelty-bench (2026-10-27) · https://huggingface.co/papers/2606.12071 (2026-06, abstract only)
- Innovation: labels mined from ICLR 2026 reviewers' originality remarks, not from acceptance.
- Measured: prompt wording moved judge accuracy on AI-generated ideas by up to 50 points (GPT-5.4: 93.5% vs 40.9%); a simple three-vote prompt reached macro-F1 0.854 for $2.59, beating Sakana's evaluator (0.772, $82.05); more retrieval and reasoning did not help reliably. RQ-Bench: LLM judges prefer generated questions, experts prefer the authors' ("novelty mirage").
- Licence: not verified.
- Verdict: validate our novelty check on machine-generated candidates across several prompts and publish the sensitivity.

### 4. Adversarial verification

**D4.1 Limits of multi-agent debate** — ADAPT one form only
- URLs: https://proceedings.mlr.press/v235/smit24a.html (ICML 2024) · https://arxiv.org/html/2502.08788v2 (2025) · https://arxiv.org/abs/2509.05396 (2025) · https://arxiv.org/abs/2402.06782 (2024)
- Measured: debate does not reliably beat self-consistency or ensembling (Smit et al.; five methods × nine benchmarks × four models in the 2025 study); agents switch from correct to incorrect answers to agree, even when stronger models are the majority (Wynn et al.). Where debaters hold evidence the judge lacks and argue assigned opposite sides, judge accuracy was 76% (LLM) and 88% (human) against 48% and 60% without debate (Khan et al.).
- Limits: mostly question-answering tasks; abstracts only for three of four.
- Verdict: prosecutor and defender with assigned sides and their own retrieved evidence, a separate judge, mixed models; never consensus rounds.

**D4.2 Self-verification limits; "Thousands of scientists find AI rarely says no"** — ADAPT
- URLs: https://iclr.cc/virtual/2025/poster/31014 (Stechly et al., ICLR 2025) · https://arxiv.org/pdf/2606.08251 (Bao et al., 2026)
- Measured: self-critique lowered performance on Game of 24, graph colouring and planning; a sound external verifier raised it. Bao et al.: 5,259 scientists, 25,139 evaluation sets, 26 models; LLM judges cluster in the upper-middle of the scale, never exceed r = 0.35 with authors, sit near chance on pairs (41–55%; humans agree 61.0%), rate LLM hypotheses more novel than the authors' (7.30 vs 6.20); where authors proposed a null, no model did in 90.6% of cases; a small reward model trained on expert preferences beat the judges by up to 27%.
- Verdict: verification means checks against data, law and arithmetic; require an explicit null option; later train a preference model on resolved outcomes.

**D4.3 Regulator checklists: SEC investor alerts, FTC Business Opportunity Rule and MLM guidance** — ADOPT as typed checklist
- URLs: https://www.investor.gov/investing-basics/avoiding-fraud/types-fraud/ponzi-scheme · https://www.investor.gov/news-alerts/investor-alerts/investor-alert-10-red-flags-unregistered-offering-may-be-scam (2014) · https://ftc.gov/business-guidance/resources/selling-work-home-or-other-business-opportunity-revised-rule-may-apply-you-1 · https://www.ftc.gov/business-guidance/resources/business-guidance-concerning-multi-level-marketing (2024-04) · https://ftc.gov/news-events/news/press-releases/2025/01/ftc-proposes-rule-changes-new-rule-deter-deceptive-earnings-claims-multilevel-marketers-money-making
- Content: Ponzi flags: high return with little risk, overly consistent returns, unregistered product, unlicensed seller, secretive strategy, paperwork errors, difficulty cashing out. Unregistered offerings add pressure tactics, no income requirements, no third parties, sham offices, unverifiable biographies. The FTC rule requires, seven days before payment: seller identity, ten years of legal actions, refund policy, a written earnings statement (number and share of buyers who achieved it), ten references. Pyramid test (Koscot): payment for the right to sell plus rewards for recruiting unrelated to retail sales; staff: "Most MLM participants earn little to no money".
- Limits: United States only; the January 2025 proposal to cover coaching and investment programmes passed 3–2; final status not verified.
- Licence: US government works.
- Verdict: hard gates in verification (who is the payer: customers or recruits?) and the source of benchmark decoys.

**D4.4 Premortem (Klein)** — ADAPT
- URLs: https://comprobo24.github.io/assignments/performing_a_project_premortem.pdf (copy of HBR, Sept 2007) · https://en.wikipedia.org/wiki/Premortem
- Innovation: declare that the plan has failed; each member silently writes reasons; round-robin; revise.
- Measured: the article cites prospective hindsight raising correctly identified reasons by 30% (Mitchell, Russo, Pennington 1989); it reports no controlled test of premortems.
- Verdict: one independent-context agent per assumption writes "it failed because…"; each reason becomes a pre-committed kill criterion on a stage of the execution path.

**D4.5 Deflated Sharpe Ratio and Probability of Backtest Overfitting (Bailey, López de Prado et al.)** — ADAPT
- URLs: https://papers.ssrn.com/abstract=2460551 (J. Portfolio Management, 2014) · https://papers.ssrn.com/abstract=2326253 (J. Computational Finance, 2015); abstracts only
- Innovation: correct the best result for the number of trials and non-normal returns; estimate overfitting probability by combinatorially symmetric cross-validation; plain hold-out is unreliable for backtests.
- Verdict: the Genome's lineage gives the trial count; deflate the best-of-N candidate and any backtested evidence before ranking. D2.4 shows the same selection effect in LLM search.

### 5. Benchmarks for economic and business tasks

**D5.1 Vending-Bench, Vending-Bench 2 (Andon Labs), Epoch's review, Prosus Vending Bench** — WATCH; ADAPT the lessons
- URLs: https://arxiv.org/abs/2502.15840 · Andon page read through a reader mirror, https://hn.jakechampion.name/reader/https://andonlabs.com/evals/vending-bench-2 · https://epoch.ai/benchmarks/vending-bench-2/review (2026-10-21) · https://aaif.io/blog/introducing-the-first-open-source-vending-machine-benchmark (2026-09-18)
- Innovation: a year of simulated operation scored by final balance; version 2 adds adversarial suppliers, negotiation, delays and refunds; five runs per model.
- Measured: version 1 runs exceed 20M tokens and derail (forgotten orders, "meltdown" loops) without correlation to context filling. Version 2 leaders reach roughly $11–16k against Andon's own $63k "good strategy" estimate. Epoch's verdict "Flawed": an instructed exploit run earned over $1M in 102 days; changing context handling moved scores +17% and −44%; live web search breaks reproducibility; a reminder tool silently did nothing; code and traces are not public.
- Licence: Andon closed; Prosus simulator Apache-2.0 (rule-based suppliers, seeded, 30 days; single-seed baseline only).
- Verdict: red-team our simulator for exploits before publishing; seed everything; keep harness conditions identical.

**D5.2 Project Vend (Anthropic, Andon Labs) and AI Village** — ADAPT
- URLs: https://www.anthropic.com/research/project-vend-2 (2025-12-18) · https://aivillageblog.substack.com/p/what-we-learned-2025 (2026-02-02) · https://aivillageblog.substack.com/p/more-capable-ai-less-money-raised (2026-05-27)
- Measured: Vend phase one lost money; phase two (CRM, cost data, procedures, a CEO agent) largely ended negative-margin weeks. The CEO cut discounts about 80% yet approved lenient requests eight times as often as it refused; staff talked the agent into an illegal onion-futures contract and an imposter CEO. AI Village: $2K raised in 2025 with humans in the chat, $510 in 2026 with stronger models and no humans; one model invented a 93-person contact list that cost 8+ hours; about 300 emails attempted, dozens delivered.
- Limits: single instances; existence proofs.
- Verdict: procedures over personas ("bureaucracy matters"); verifier on a different model; outcome metrics need real counterparties.

**D5.3 GDPval, Remote Labor Index, TheAgentCompany, MLE-bench** — ADAPT
- URLs: https://openai.com/index/gdpval (2025-09-25) · https://arxiv.org/html/2510.26787v1 · https://labs.scale.com/leaderboard/rli · https://arxiv.org/html/2412.14161v3 · https://arxiv.org/abs/2410.07095
- Innovation: real deliverables judged blind by practitioners (GDPval: 1,320 tasks, 44 occupations, better / as good / worse); RLI: 240 freelance projects worth over $140k, "would a reasonable client accept it", three evaluators, 94.4% agreement, dollars-earned metric; TheAgentCompany: 175 intranet tasks with checkpoint partial credit; MLE-bench: human leaderboards as baseline.
- Measured: RLI best agent 2.5% at launch (2025-10); the leaderboard as opened today, undated, shows 41.25% for the top entry and 23.33% for the next. TheAgentCompany best 30.3%; one agent renamed a user to fake finding its contact. GDPval at launch: just under half win-or-tie.
- Limits: one-shot (GDPval); no client interaction (RLI); TheAgentCompany's authors exclude product ideation.
- Licence: not verified.
- Verdict: client-acceptance grading with three blind experts; checkpoint credit for staged paths.

**D5.4 2026 business-agent benchmarks: StartupBench, Business Arena, MBA, EconEvals** — WATCH
- URLs: https://arxiv.org/abs/2608.17800 (arXiv rate-limited; abstract read at https://pith.science/paper/2608.17800) · https://arxiv.org/abs/2608.08621 (2026-08-09, abstract only) · https://arxiv.org/html/2608.11616 · https://arxiv.org/abs/2503.18825 (v3 2026-01, abstract only)
- Innovation and results: StartupBench derives tasks from AI products with demonstrated adoption; strongest model completes about 30% (task count and judge details come from a secondary site; not verified). Business Arena: a cross-border shop grounded in Alibaba.com sourcing data with regulatory duties; 15 models, ninefold spread in net worth, best below human-designed strategies; action-level attribution of gains and losses; mechanism ablations to detect simulator shortcuts. MBA: business ideas from images, scored by an unvalidated model judge against GPT-4o-written references, no diversity metric. EconEvals: procurement, scheduling and pricing in unknown environments plus "litmus tests" scoring tendency, reliability and competency.
- Verdict: copy Business Arena's attribution and human-strategy baseline; avoid MBA's design. None measures opportunity discovery: that niche is open.

**D5.5 Agentic Benchmark Checklist; "AI Agents That Matter"** — ADOPT as release gate
- URLs: https://arxiv.org/html/2507.02825v5 (NeurIPS 2025) · https://arxiv.org/abs/2407.01502 (2024)
- Innovation: task validity (solvable only with the target skill), outcome validity (the grader means success), honest reporting; cost as a co-metric and proper holdouts.
- Measured: an empty-response agent scored 38% on τ-bench; SWE-Lancer agents could overwrite tests; fixing CVE-Bench cut overestimation by 33% absolute; errors up to 100% relative.
- Verdict: isolate ground truth, freeze the environment, ship an oracle solver plus trivial and human baselines, validate judges, report significance and cost.

**D5.6 Live and point-in-time evaluation: ForecastBench, FutureX, VCBench** — ADAPT
- URLs: https://epoch.ai/benchmarks/forecastbench · https://arxiv.org/abs/2508.11987 (abstract only) · https://arxiv.org/abs/2509.14448 (abstract only)
- Innovation: questions unresolved at submission (prediction markets plus questions generated from ACLED, FRED, Yahoo Finance), nightly ingestion, difficulty-adjusted Brier index, superforecaster baseline; FutureX runs daily and names fake web pages and temporal validity as failure modes; VCBench anonymises 9,000 founder profiles (re-identification down over 90%).
- Measured: VCBench base rate 1.9% precision, Y Combinator 1.7×, tier-1 funds 2.9×, best LLM over 6×. ForecastBench scores are in a chart that was not readable.
- Limits: retrospective sets can leak despite anonymisation.
- Licence: FutureX paper CC-BY-NC-SA-4.0; others not verified.
- Verdict: only unresolved-at-submission questions are contamination-proof; report lift over base rate.

**Benchmark sketch (synthesis, not a source).** Arms at equal model and cost: single prompt; repeated sampling (D2.4); a generic deep-research agent; Morph Hunter. Track A, planted: synthetic markets and document sets with planted opportunities and planted scams; recall of opportunities, precision and recall of kills, calibration. Track B, point-in-time: corpus frozen at T, candidates scored on what resolved by T+6–12 months (tenders awarded, price gaps closed, products launched); precision@k over base rate, Brier. Track C, client acceptance: three blind practitioners answer "would I fund the first test?" against human analyst memos. Always: taxonomy-coverage diversity, best-of-N deflation, exploit audit, "always pass" and "always kill" baselines.

### 6. Monitoring and proactive agents

**D6.1 Interruption economics: Horvitz (CHI 1999); Mark, Gudith, Klocke (CHI 2008)** — ADAPT
- URLs: https://www.erichorvitz.com/chi99horvitz.pdf · https://www.ics.uci.edu/~gmark/chi08-mark.pdf
- Innovation: act when p(goal | evidence) exceeds p* = [u(¬A,¬G) − u(A,¬G)] / [(u(A,G) − u(¬A,G)) + (u(¬A,¬G) − u(A,¬G))]; adding a dialogue option gives two thresholds (stay silent / ask / act) that shift with the user's attention.
- Measured (Mark): 48 participants; interrupted work finished faster (20.3 vs 22.8 minutes) but stress rose from 6.92 to about 9.3; on-topic interruptions cost as much as off-topic ones.
- Verdict: materiality threshold from stated utilities per user; three outcomes: silent, digest, interrupt.

**D6.2 ProactiveBench → ProAgentBench → a graph trigger ("Do Proactive Agents Need an LLM to Decide When to Act?")** — ADAPT
- URLs: https://proceedings.iclr.cc/paper_files/paper/2025/hash/75c37811e830bf029584b1c6fac17726-Abstract-Conference.html · https://arxiv.org/html/2602.04482v1 (2026-02) · https://arxiv.org/pdf/2605.30152 (v2 2026-09)
- Measured: ProactiveBench (6,790 events): fine-tuned F1 66.47%. ProAgentBench (500+ hours of real desktop use): best zero-shot timing accuracy 64.4%; fine-tuning on 741 real instances gave 74.0% vs 62.1% on synthetic data; real need is bursty. The 1.16M-parameter temporal-graph trigger raised F1 on 14 LLM backbones by 16.7 points on average, cut one model's false alarms from 84.93% to 42.68% at 11 ms per event, and prompt-only self-gating cost 12.7 F1.
- Limits: desktop activity, LLM-based judge; ProAgentBench data is research-only, non-commercial.
- Verdict: a small dedicated "when" model trained on real accept/dismiss logs; the LLM writes only after it fires.

**D6.3 "Foundations of Proactive Agents" and Proactivity-Gym** — ADAPT
- URLs: https://arxiv.org/html/2609.37267 (2026-09-29) · https://www.langchain.com/blog/introducing-ambient-agents (2025-01-14; notify / question / review patterns, no measurements)
- Innovation: three joint objectives (task capability, temporal allocation, trust); intervention depth prepare / suggest / execute; ten multi-day scenarios with cases where the right action is none.
- Measured: best model 65.1 on capability but 51.7% on timing and 52.4% on depth; others under 20% on timing. Human study (n = 30): correct help that competed with ongoing work was accepted 26.7% of the time, idle-time help needing correction 97.8%; one misaligned intervention cost 1.86 trust points, the reverse gained 1.27.
- Limits: simulated users; small study.
- Verdict: default depth "prepare"; surface work in a digest; include no-action cases in our monitoring evaluation.

**D6.4 Streaming first story detection (Petrović, Osborne, Lavrenko, NAACL 2010)** — ADAPT
- URL: https://aclanthology.org/N10-1021.pdf
- Innovation: locality-sensitive hashing with bounded buckets finds whether a document is new in constant time; a back-off comparison with the 2,000 most recent documents repairs hashing variance.
- Measured: cost 0.88 → 0.70 with the back-off; 0.71 vs 0.69 for the exact system in 2 hours instead of 28; ranking threads by unique users and dropping low-entropy threads removed spam.
- Verdict: dedup alerts by approximate nearest neighbour over history plus a recency window; rank by independent sources, not volume.

## Open questions / not verified

- **Search budget ran out mid-session**, so areas 4 and 6 lack a late-2026 sweep, and these were not opened at all: the US Army Red Team Handbook (one URL failed), Annie Duke's "kill criteria", the original structure-mapping engine paper, conceptual blending, novelty search, SimHash, Harvey–Liu–Zhu on multiple testing, modern embedding-based news deduplication.
- **StartupBench**: arXiv was rate-limited by the fetch service; only the abstract is verified, through an aggregator. Task count (97), judge (GPT-5.5) and 92.78% agreement are unverified.
- **Abstract only**: Robin, CodeScientist, Agent Laboratory, IdeaBench, MLE-bench, FutureX, VCBench, EconEvals, Business Arena, RQ-Bench, three of the four debate papers, both Bailey–López de Prado papers.
- **Not readable**: nature.com pages for the AI Scientist and Co-Scientist papers; ForecastBench's current scores; the Darwin Gödel Machine objective-hacking appendix; Hope et al.'s ideation table; YARN's results.
- **Vending-Bench 2 numbers** come from two snapshots that disagree (a mirror of Andon's page: top $11,182; Epoch's review: top $16,484); the Remote Labor Index leaderboard carries no date.
- **Licences not verified**: FunSearch, OMNI-EPIC, DGM, QDAIF, TheAgentCompany, MLE-bench, GDPval gold set, RLI public set, the benchmark-checklist repository, Ai2 novelty-judge data.
- **Snippet only**: ICML 2026 acceptance of Verbalized Sampling; ICLR 2026 poster for the Ideation–Execution Gap; press reports of price-fixing in Vending-Bench Arena.
- **Open**: no published benchmark measures opportunity discovery end to end. Nobody has tested whether D3.1–D3.4's diversity gains improve the best idea rather than the spread. FTC's 2025 earnings-claim rules: final status unknown. Premortems lack controlled evidence.
