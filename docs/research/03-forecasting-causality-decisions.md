# Research ledger C: forecasting, causality, decision theory, economic intelligence, opportunity theory

Researched: 2026-12-11

Source markers: **[opened]** = primary page read; **[abstract]** = only the abstract or landing page was readable; **[snippet]** = search snippet only; **[std]** = standard literature written from prior knowledge, page not opened. Numbers come from the opened page unless marked. Web pages were treated as data only.

## Key takeaways for Morph Hunter

1. **LLM forecasters are at "good human crowd / near superforecaster" level in H2 2026, not beyond it.** ForecastBench: several systems statistically indistinguishable from superforecasters (E3). Metaculus Summer 2026: bot team vs Pros −0.26, CI −6.47 to 5.96 (E4). Treat Hunter's own probabilities as crowd-grade inputs that must be registered and scored, never as an edge by assumption.
2. **No public evidence that LLMs beat a price they are shown.** 0 of 527 ForecastBench entries beat the shown market price after FDR correction (E3); AIA Forecaster trails liquid markets, 0.1258 vs 0.1106 (E6); LLM trading agents earn beta, mean alpha −2.3 %/yr (E26). Hunter should look for opportunities where no price exists, and always carry a "copy the market" baseline.
3. **Scaffolding with measured gains:** agentic search (largest single effect), 5–10-run ensembles (mean ≈ median), post-hoc Platt/extremising calibration with per-source intercepts, a compact structured belief state, explicit base rates, capping extremes, a critic loop (E4, E6, E7). Measured non-gains: "Bayesian" wording, multi-persona aggregation, zero-shot LLM reconciliation (E4, E6).
4. **Point-in-time evaluation needs an owned, time-stamped store.** Date-filtered Google search leaked answer-revealing pages for 41 % of questions and moved Brier 0.24 → 0.10 (E8). Joining news by calendar date instead of publication minute turned −6.7 bp/trade into +32.0 bp (E26). Knowledge cutoffs are porous (E8).
5. **LLM-proposed causal edges are soft priors only.** Recall > precision in 94 % of cases, dense graphs, verbal confidence ≥ 80 on ~80 % of false positives, F1 collapses on novel graphs; cross-prompt agreement is the usable confidence signal; LLM prior + data beats either (E10). Formal causal queries belong in an engine, not in prose (E11).
6. **Value of information is computable from one Monte Carlo sample of ~10⁴ draws:** EVPI directly, EVPPI by regression (GAM/GP), EVSI by regression on a simulated summary statistic or moment matching; nested loops are unnecessary and biased upward (E13, E14). Bounds 0 ≤ EVSI ≤ EVPPI ≤ EVPI are free unit tests.
7. **Decision stack to implement:** certainty equivalent under CRRA + CVaR constraint (E21), stochastic-dominance screening (E19), smooth-ambiguity/α-maxmin across named model scenarios (E18), regret and scenario discovery when probabilities are not credible (E17), staged options with private-risk certainty equivalents (E16), shrunk fractional Kelly for sizing (E20).
8. **Base rates to seed the world model (US):** new establishments survive 1 yr 76–81 %, 5 yr 47–51 %, 10 yr ≈ 35 %; annual hazard falls from ~21 % to ~6–7 % (E23). Cost overruns: mean +20 % to +45 % with fat tails; rail demand −51 % vs forecast (E22). Large-success base rate for funded founders 1.9 %; YC 3.2 % (E27).
9. **LLM idea generation: higher mean quality, lower diversity.** 47–49 % vs 40 % purchase intent, 7× more likely top-decile, but less novel and less diverse; chain-of-thought + ordinary personas + cross-vendor pooling close the gap (E29). Synthetic respondents are an auxiliary signal that needs human calibration (E30).
10. **Open-source "financial agent" frameworks publish no verified performance** (E25). Adapt their role structure at most; do not inherit claims.
11. **Opportunity theories reduce to a few typed operators:** relatedness density (E31), cost-curve crossing dates (E32), pattern recombination (E33), affordable-loss constraint (E34), and a "why does this gap persist" limits-to-arbitrage check (E35).

## Entries

### 1. LLM forecasting and calibration

**E1. Halawi, Zhang, Chen, Steinhardt — "Approaching Human-Level Forecasting with Language Models"; Schoenegger et al. — "Wisdom of the Silicon Crowd"** [opened]
- URLs: https://arxiv.org/abs/2402.18563 ; https://pmc.ncbi.nlm.nih.gov/articles/PMC11800985/
- Dates: 28 Feb 2024 (NeurIPS 2024); Science Advances 8 Nov 2024.
- Core: (Halawi) LLM-generated queries → news retrieval → relevance filter and summaries → scratchpad reasoning (rephrase, for/against, base rates) → trimmed mean of 6 forecasts; fine-tuned on reasonings that beat the crowd. Retrieval dates on a geometric schedule between open and close. (Schoenegger) median of 12 LLMs.
- Results: Halawi test set (914 questions): system Brier 0.179, crowd 0.149, system+crowd 0.146, zero-shot GPT-4 0.208. Beats crowd only when crowd is uncertain (0.238 vs 0.240). Silicon crowd: 0.20 vs human 0.19 (31 questions); acquiescence bias (median forecast 60 %, 14/31 resolved yes); showing the human median improved GPT-4 0.17 → 0.14; plain average of model and human 0.12.
- Limits: ≥ 3.8 % of Halawi questions needed no forecasting (E8); n = 31 is underpowered.
- Licence: papers CC-BY-4.0; code/data licence not verified.
- Verdict: **ADAPT** — the pipeline shape and "average with an available crowd" are the durable parts.

**E2. Prophet Arena and FutureX (live benchmarks)** [abstract]
- URLs: https://arxiv.org/abs/2510.17638 ; https://arxiv.org/abs/2508.11987
- Dates: 20 Oct 2025 (v2 21 Dec 2025, ICLR 2026); 16 Aug 2025 (v3 5 Sep 2025, ICLR 2026).
- Core: Prophet Arena collects live prediction-market events and decomposes forecasting into stages; reports calibration and market returns. FutureX: daily-updated questions with automated answer collection, 25 models/agents including deep-research agents; failure analysis covers fake web pages and temporal validity.
- Results: not verified (abstracts give no numbers). Named bottlenecks: inaccurate event recall, misread sources, slower aggregation than markets near resolution.
- Licence: FutureX article CC-BY-NC-SA-4.0; code/data licences not verified.
- Verdict: **WATCH** — useful failure taxonomies; no numbers to rely on yet.

**E3. ForecastBench (Forecasting Research Institute) and the "copier line" critique** [opened]
- URLs: https://arxiv.org/abs/2409.19839 [snippet] ; https://forecastingresearch.substack.com/p/ai-models-have-likely-reached-parity ; https://forum.effectivealtruism.org/posts/8YuG9EuhyYqaNBt7F/the-copier-line-what-forecastbench-s-market-scores-actually
- Dates: parity post 16 Jul 2026; critique 21 Aug (figures as of 11 Aug 2026).
- Core: dynamic benchmark of market and dataset questions, difficulty-adjusted Brier; tournament leaderboard (~50 days after submission).
- Results: FRI: "several models are statistically indistinguishable from superforecaster-level accuracy" (bootstrap p: Cassi 0.41, xAI 0.16/0.15, Google DeepMind 0.14); scores are in images, not verified. Earlier state (via E4's source): GPT-4.5 0.101 vs superforecasters 0.081. Critique: 442 of 527 entries significantly worse than the price they were shown, none better after 5 % FDR; copying the price scores 70.93 on the Brier Index; baseline models went 51.5 → 68.1 when given the price.
- Limits: superforecaster forecasts were last elicited in 2024 (extrapolated); question mix skewed (E8).
- Licence: not verified.
- Verdict: **ADAPT** — copy the difficulty-adjusted scoring idea and always include the price-copier baseline.

**E4. Metaculus FutureEval / AI Benchmark tournaments** [opened]
- URLs: https://www.lesswrong.com/posts/aE2tGcQ3gxgWRjkvf/futureeval-summer-2026-results-pros-beat-bots-gap-remains ; https://www.lesswrong.com/posts/a82q6yd8zKpYk56cF/ai-forecasting-in-2026-what-11-analyses-say
- Dates: 1 Dec 2026; 8 Jul 2026 (Ben Wilson, Metaculus).
- Results: bot team vs Pros head-to-head peer score: Q3 2024 −11.3, Q4 2024 −8.9, Q1 2025 −17.7, Q2 2025 −20.03, Spring 2026 −1.25, Summer 2026 −0.26 (CI −6.47 to 5.96; 97 shared questions; Pros better on 62 %). Top bot used a forecaster–critic debate loop (≤ 5 rounds). Fall 2025 survey: number of research sources r = 0.42; capping r = +0.48; explicit base rates r = +0.38; winners ~28 LLM calls/question vs 7; scaffolding worth 5–11 peer points ≈ 9 months of model progress. Platt scaling on bot forecasts: −0.016 Brier on binary (p = 0.0005).
- Pitfalls listed: optimising toward the community prediction underperformed live; "Bayesian" in prompts underperformed; unit bugs and missed questions cost more than model choice.
- Verdict: **ADAPT** — most decision-relevant engineering checklist found.

**E5. Mantic × Thinking Machines — RL-trained forecasting agent** [opened]
- URL: https://thinkingmachines.ai/news/training-a-scalable-forecasting-agent/ ; placement news https://www.newsbytesapp.com/news/science/ai-takes-1st-2nd-and-5th-places-at-metaculus-cup/tldr [opened, secondary]
- Date: 24 Nov 2026.
- Core: small model post-trained by RL in a point-in-time environment (search, Python, submit a distribution). Reward r = λ·log p(y) + (1−λ)·E_{v∼R}[log p(v)], R = reference forecast from a frontier ensemble (equivalently outcome score minus (1−λ)·KL(R‖p)). Own point-in-time Wikipedia revision store (1.32 TB) and continuously ingested APIs.
- Results: "roughly as accurate as" a frontier model at ~15× lower cost (figures only, not verified numerically); Summer 2026 Metaculus Cup: two AI systems, one Mantic, beat all 600+ humans (vendor statement; Metaculus page not opened).
- Limits: reward biases toward frontier-model errors; 200 held-out questions, no CIs; no weights or code.
- Verdict: **WATCH** — the reward form and the point-in-time store design are worth copying later.

**E6. AIA Forecaster and "Logically Consistent Accurate Forecasts" (Bridgewater AIA Labs)** [opened]
- URLs: https://arxiv.org/abs/2511.07678 ; https://arxiv.org/abs/2611.17735
- Dates: 10 Nov 2025; arXiv id 2611 (Nov 2026; the page shows no date).
- Core: M agents with adaptive search → supervisor reconciles disagreements (may search again) → Platt/extremising step (LLMs hedge toward 0.5). Second paper: build clusters of related questions (complement, partition, nested chain) and train a small model to repair forecasts with loss = Brier + proximity + consistency penalty.
- Results: ForecastBench FB-7-21 0.1076 vs superforecaster median 0.1110; liquid markets 0.1258 vs market 0.1106, simplex blend with market 0.106; no search 0.1230 vs agentic 0.1140; live closed markets with search 0.1002 vs without 0.3609; single run 0.1182 → mean of 10 0.1140. Foreknowledge in ~1.65 % of search results. Consistency paper: Brier 0.1517 → 0.1375 (−9.3 %); exact projection onto the consistent set −2.8 %; zero-shot LLM reconciliation +4.0 % (worse); 10-run ensemble −6.6 %.
- Verdict: **ADAPT** — implement the cheap parts first: ensemble mean, extremising calibration, deterministic projection onto consistency constraints.

**E7. Murphy — BLF, sequential updating of a linguistic belief state** [opened]
- URL: https://arxiv.org/abs/2604.18576 ; Date: 21 Apr 2026 (v2).
- Core: each step outputs an action plus a JSON belief {probability, confidence, evidence for/against, open questions} instead of an ever-growing context; ≤ 10 steps; K = 5 trials combined by a shrunken logit mean (α by leave-one-out); Platt scaling with per-source intercepts.
- Results (ForecastBench backtest, 400 questions, Brier Index = 100·(1 − √Brier)): BLF 73.8 vs crowd baseline 69.9, GPT-5 zero-shot+crowd 70.2. Ablations: −3.0 without the belief state, −4.6 without search, −3.8 batch search-then-reason. Residual leakage ~1.5 % after a four-layer defence.
- Limits: backtest; single author; code not found.
- Verdict: **ADAPT** — the belief-state record is exactly an evidence-aware world-model row.

**E8. Evaluation pitfalls: Paleka et al.; El Lahib et al.** [opened]
- URLs: https://arxiv.org/abs/2506.00723 ; https://arxiv.org/abs/2602.00758
- Dates: 31 May 2025 (ICLR 2026); 31 Jan 2026.
- Core and results: (a) logical leakage — the evaluation date itself reveals answers; ≥ 3.8 % of Halawi's and ≥ 10 % of another set's questions were trivial; (b) news-generated questions skew to things that happened (a weak classifier got 80 %); (c) date-restricted search leaks through misdated pages and ranking; (d) stated cutoffs are porous; (e) benchmarks drawn from markets let models copy humans; (f) correlated bets win leaderboards; (g) Brier over mixed base rates misleads; label noise 1–5 %. El Lahib: 393 Metaculus questions, 38,879 URLs with Google `before:` — 71.0 % of questions had major leakage, 41.0 % a page revealing the answer; Brier 0.242 leak-free vs 0.108 with leaks.
- Verdict: **ADOPT as rules** — frozen snapshots, publication-time joins, report Brier + log score + calibration + advantage over a reference forecast across disjoint periods.

### 2. Causal inference tooling and LLM causal reasoning

**E9. DoWhy / PyWhy and causal-learn** [opened]
- URLs: https://github.com/py-why/dowhy ; https://pypi.org/project/dowhy ; https://github.com/py-why/causal-learn
- Version: dowhy 0.14 (8 Nov 2025), Python ≥ 3.9, < 3.14. causal-learn: version not shown.
- Core: model → identify → estimate → refute; refuters (the page names random common cause; placebo and data-subset refuters [std]); GCM module for interventional samples, anomaly attribution, point-wise counterfactuals. causal-learn: constraint-based (PC/FCI), score-based (GES), functional models (LiNGAM family), Granger, permutation methods, independence tests.
- Limits: Python-only; estimates are only as good as the graph; the refuters are the valuable part.
- Licence: MIT (both).
- Verdict: **ADAPT** (ADOPT only if Hunter has a Python worker) — port identification plus the refutation tests.

**E10. pywhyllm; measured accuracy of LLM graph construction** [opened]
- URLs: https://github.com/py-why/pywhyllm ; https://arxiv.org/abs/2510.16530 ; https://arxiv.org/abs/2608.23660
- Core: pywhyllm (MIT, "experimental"): suggesters for pairwise edges, confounders, back-door/mediator/IV sets, edge critique, negative controls; no accuracy stated.
- Results: Srivastava et al. (Microsoft Research and others): LLM-BFS F1 0.93 on the memorised Asia graph but at most 0.60 on four novel graphs (COVID-respiratory 0.60, Alzheimer's 0.56, Sweden transport 0.31, COVID-complications below 0.3); PC + LLM prior 0.66–0.73 on Alzheimer's (PC alone 0.27–0.51), 0.71 on COVID-respiratory (PC 0.07). Kumar et al. (12 open-weight models, 6 graphs): F1 0.03–0.68; recall > precision in 68/72; direct edge predicted for 40 % of indirect and 36 % of reversed non-edges; verbal confidence ECE 0.205–0.229 vs cross-prompt agreement 0.016–0.038; thresholding agreement at 0.8 cut density 44.7 % and raised precision 0.250 → 0.331 with F1 unchanged.
- Verdict: **ADAPT** — ask each edge under several prompts, store agreement as the prior weight, require directness/orientation checks, and never let an LLM edge count as evidence.

**E11. CLadder and Corr2Cause** [opened]
- URLs: https://arxiv.org/abs/2312.04350 ; https://arxiv.org/abs/2306.05836
- Results: CLadder (10,112 questions, three rungs, binary variables, 3–4 node graphs): GPT-4 62.03 %, GPT-4 + CausalCoT 70.40 % (rung 1 83.35, rung 3 62.05). Corr2Cause (207,972 samples): GPT-4 F1 29.08; fine-tuned RoBERTa 94.74 falling to 55.45 on paraphrase and 67.87 on renamed variables. 2026 frontier-model scores: not verified.
- Limits: tiny graphs; fine-tuning learns surface form.
- Licence: papers CC-BY-4.0; dataset licences not verified.
- Verdict: **ADAPT** — use as regression tests for a symbolic causal engine; the LLM's job is to formalise, the engine's to compute.

**E12. Qualitative causal graphs: fuzzy cognitive maps, qualitative probabilistic networks, causal loop diagrams** [FCMpy opened; QPN/CLD std]
- URL: https://pmc.ncbi.nlm.nih.gov/articles/PMC9575875/ (FCMpy, PeerJ CS 2022).
- Core: FCM state update A_i(t+1) = f(Σ_j A_j(t)·w_ji) (Kosko), with A_i(t) added inside f (modified), or (2A−1) rescaling; f sigmoid 1/(1+e^{−λx}) or tanh; weights in [−1, 1] from linguistic terms via fuzzy aggregation; expert disagreement per edge as entropy −Σ p·log₂p. Interventions: clamp a concept and compare the fixed point with baseline. QPN (Wellman 1990): edge sign means first-order stochastic dominance; chains multiply signs, parallel paths add, "+ ⊕ −" = "?".
- Limits: FCMs can saturate to 0/1; fixed points depend on λ; outputs are ordinal, not probabilities; no native lags (add delay edges explicitly).
- Licence: FCMpy software licence not verified.
- Verdict: **ADAPT** — signed, lagged edges with QPN sign algebra as the default; FCM simulation only for ranking interventions.

### 3. Decision theory under uncertainty

**E13. EVPI/EVPPI from one Monte Carlo sample — Strong, Oakley, Brennan (2014); bias — Oakley et al. (2010)** [opened]
- URLs: https://pmc.ncbi.nlm.nih.gov/articles/PMC4819801 ; https://eprints.whiterose.ac.uk/id/eprint/10962/1/Oakley_10962.pdf
- Core: regress net benefit of each option on the parameters of interest; EVPPI from fitted values (formula F2). GAM for ≤ ~6 interacting parameters, Gaussian process beyond (N³ cost).
- Results: with N = 10⁴ draws, GAM ≈ 1 s, GP ≈ 170 s; nested Monte Carlo needed ~10⁷ runs for the same bias/variance. Nested inner-loop bias is upward: indexed bias 15.61 at J = 10, 1.58 at J = 100, 0.25 at J = 500 on a true value of 15.1.
- Verdict: **ADAPT** — implement regression EVPPI (spline/GAM first), never nested loops.

**E14. EVSI — regression on a summary statistic (Strong et al.) and moment matching (Heath, Manolopoulou, Baio)** [Strong abstract; Heath opened]
- URLs: https://www.ncbi.nlm.nih.gov/pmc/articles/PMC3980703/ ; https://arxiv.org/abs/1611.01373 ; R package `voi` https://github.com/chjackson/voi (methods: regression, moment matching, importance sampling; EVPPI by GAM, GP, INLA, earth, BART; licence not shown on page).
- Core: see F3. Moment matching: Q > 20 (≈ 30) nested posterior updates instead of ≥ 600; rescale the net-benefit sample by a = σ/√Var(INB).
- Limits: moment matching is weak for future sample sizes below ~20; regression needs a low-dimensional sufficient-ish statistic.
- Verdict: **ADAPT** — regression EVSI is the default "which experiment" calculator; `voi` is the reference to test against.

**E15. Knowledge gradient — Frazier, Powell, Dayanik (2009)** [opened]
- URL: https://people.orie.cornell.edu/pfrazier/pub/CorrelatedKG.pdf
- Core: measure the alternative with the largest expected one-step gain in the best posterior mean (F4). O(M) independent, O(M² log M) correlated.
- Limits: myopic (optimal only for one remaining measurement), risk-neutral, normal beliefs, known noise variance, fixed budget.
- Verdict: **ADAPT** — use for ordering research actions across many candidate opportunities; use EVSI when the action changes a structured model.

**E16. Real options and staged investment — Smith & Nau (1995)** [abstract]
- URL: https://people.duke.edu/~rnau/sn95.htm (Management Science 41(5): 795–816).
- Core: option pricing and decision analysis give consistent values when applied correctly; hedgeable risks priced risk-neutrally, private risks by subjective probabilities and certainty equivalents [mechanics std]. Staged tree: V_t = max(abandon value, −I_t + discounted E[V_{t+1}]).
- Verdict: **ADAPT** — decision-tree roll-back over the Monte Carlo model; option value = value with decision points − value of the committed plan.

**E17. Robust Decision Making (Lempert 2019) and info-gap (Ben-Haim)** [opened]
- URLs: https://link.springer.com/chapter/10.1007/978-3-030-05252-2_2 (CC-BY-4.0) ; https://info-gap.technion.ac.il/files/2015/02/faqs01.pdf
- Core: XLRM framing → run strategies over many futures → scenario discovery (PRIM, CART) for the conditions where a strategy fails → trade-offs → adaptive strategy with signposts. Regret_ij = max_i′ u_i′j − u_ij; domain criterion: share of futures with regret below a threshold. Info-gap: nested uncertainty sets U(α, ũ); robustness = largest α for which the worst case still meets the requirement (F10).
- Limits: no single robustness criterion is best; info-gap is centred on the nominal estimate (local) — its author disputes the "maximin in disguise" critique.
- Verdict: **ADAPT** RDM regret + scenario discovery; **WATCH** info-gap (one cheap extra number).

**E18. Ambiguity models — Klibanoff, Marinacci, Mukerji (2005); maxmin; α-maxmin** [KMM opened; others std]
- URL: https://econometricsociety.org/publications/econometrica/browse/2005/11/01/smooth-model-decision-making-under-ambiguity
- Core: V(f) = E_μ[ φ( E_π[u(f)] ) ]; φ concave = ambiguity averse; maxmin is the limit of infinite aversion (F9).
- Verdict: **ADAPT** — scenarios = competing models in the world model; report CE under smooth ambiguity and the α-maxmin range.

**E19. Stochastic dominance tests — PySDTest (Lee & Whang)** [opened]
- URL: https://arxiv.org/abs/2307.10694 (7 Aug 2024).
- Core: Barrett–Donald sup test, Linton–Maasoumi–Whang subsampling, Linton–Song–Whang contact set, Donald–Hsu recentring; statistic √N·sup_x[D̂ˢ_A(x) − D̂ˢ_B(x)], D^s(x) = E[(x − X)₊^{s−1}]/(s−1)!.
- Licence: not stated.
- Verdict: **ADAPT** — implement the sample checks (F7) and one bootstrap test; do not depend on the package.

**E20. Kelly sizing under estimation error — Baker & McHale (2013); Metel (2017)** [abstract; opened]
- URLs: https://pubsonline.informs.org/doi/fpi/10.1287/deca.2013.0271 ; https://arxiv.org/abs/1701.02814
- Core: bets must shrink when the win probability is estimated; a back-of-envelope correction exists (formula not visible on the page; F6 gives our second-order derivation). Metel: replace probabilities by a variance-penalised lower bound, or a chance-constrained robust problem.
- Results (Metel, Tokyo racecourse, start 500): raw Kelly 1038.50, half Kelly 743.48, robust 1087–1244.
- Verdict: **ADAPT** — shrinkage factor from forecast variance; cap at half Kelly.

**E21. CVaR — Rockafellar & Uryasev (1999/2000); CRRA certainty equivalents** [RU opened; CRRA std]
- URL: https://sites.math.washington.edu/~rtr/papers/rtr179-CVaR1.pdf
- Core: CVaR_β = min_α { α + (1−β)⁻¹ E[(L − α)⁺] }, convex, LP-representable; the minimiser is VaR_β. Experiments used 1,000–20,000 scenarios.
- Verdict: **ADAPT** — F5 and F8.

### 4. Reference classes and base rates

**E22. Reference class forecasting — Flyvbjerg (2006); IT overruns (Flyvbjerg et al. 2022)** [opened; abstract]
- URLs: https://arxiv.org/abs/1302.3642 ; https://arxiv.org/abs/2210.01573
- Core: pick a reference class → take its outcome distribution → place the project in it; uplift = class quantile at the acceptable overrun risk.
- Numbers: cost overrun mean (SD, N): rail 44.7 % (38.4, 46), fixed links 33.8 % (62.4, 34), roads 20.4 % (29.9, 172). Uplift P50 / P80: roads 15 % / 32 %, rail 40 % / 57 %, fixed links 23 % / 55 %. Demand: rail −51.4 % (SD 28.1), 84 % off by more than ±20 %; roads +9.5 % (SD 44.3). IT (5,392 projects): power-law tail; exponent not verified.
- Limits: transport megaprojects; class choice is the main judgement; means understate fat tails.
- Verdict: **ADAPT** — every cost/time/demand input gets an outside-view prior with a quantile uplift.

**E23. US establishment survival — BLS Business Employment Dynamics, Table 7** [opened]
- URLs: https://www.bls.gov/bdm/us_age_naics_00_table7.txt ; https://www.bls.gov/opub/ted/2024/34-7-percent-of-business-establishments-born-in-2013-were-still-operating-in-2023.htm ; https://www.bls.gov/opub/ted/2026/outlast-state-establishment-survival-rates-from-2000-to-2026.htm
- Numbers (March-to-March, private sector): 2015 cohort survival 79.6, 69.1, 61.4, 55.4, 50.2 (yr 5), 46.4, 43.6, 40.3, 37.4, 34.6 (yr 10), 32.6 (yr 11). One-year survival by cohort: 2020 80.9, 2021 79.1, 2022 76.3, 2023 78.2, 2024 77.7, 2025 78.9. Five-year: 2015 cohort 50.2, 2020 cohort 51.3, 2021 cohort 47.2. Conditional survival of the 2015 cohort: 79.6, 86.8, 88.9, 90.2, 90.5, 92.5, 93.9 … 94.2. 2013 cohort at 10 yr by industry: agriculture 50.5, manufacturing 43.6, retail 41.7, accommodation/food 38.2, professional services 30.9, information 29.1, mining 24.5; total 34.7. 2000 cohort alive in 2026: 15.7 % (Washington 10.3 – South Dakota 24.7).
- Limits: establishments, not firms; closure ≠ failure (sales and voluntary exits count); employers only.
- Licence: US government statistics; public-domain status not verified on the page.
- Verdict: **ADOPT** — ingest the 20 industry and state tables as hazard priors.

**E24. Venture, startup and product base rates** [mixed]
- VCBench (E27, opened): large success (IPO or raise > $500M, or acquisition) 1.9 % of funded founders; YC 3.2 %; tier-1 VC 5.6 %.
- Correlation Ventures return distribution (~65 % of financings below 1×, ~4 % ≥ 10×) [snippet, not verified]. New-product failure "about 40 %, not 80 %" (Castellion & Markham 2013) [snippet, not verified]. Census Business Dynamics Statistics and Business Formation Statistics as firm-level datasets [snippet].
- Conversion-rate ranges: no trustworthy primary source found; not verified.
- Verdict: **WATCH** — keep unverified numbers out of priors until their primary tables are read.

### 5. Economic and quantitative intelligence systems

**E25. TradingAgents, FinRobot, R&D-Agent(Q)** [opened]
- URLs: https://github.com/TauricResearch/TradingAgents (v0.7.1, Oct 2026, Apache-2.0) ; https://github.com/ai4finance-foundation/finrobot (Desktop v0.1.0, Apache-2.0) ; https://arxiv.org/abs/2505.15155 (v2 25 Sep 2025).
- What they do: TradingAgents — parallel analysts (fundamentals, sentiment, news, technical) → bull/bear debate → trader → risk team → portfolio manager, filings dated by filing date. FinRobot — data/analysis/modelling/synthesis/report agents plus bull/bear/judge for equity research. R&D-Agent(Q) — hypothesis → code → backtest → analysis loop with a Thompson-sampling scheduler choosing factor vs model work.
- Results: TradingAgents and FinRobot state none. R&D-Agent(Q) on CSI 300, test 2017–Aug 2020: ARR 14.21 %, IC 0.0532, MDD −7.42 % vs Alpha158 5.70 %; cost < $10. The LLM never sees raw data or split dates.
- Limits: test window predates every model's cutoff (memorisation risk, E26); FinGPT and Qlib not opened.
- Licence: R&D-Agent code licence not verified.
- Verdict: **ADAPT** the propose–implement–validate loop and the bandit scheduler; **AVOID** as dependencies or evidence of alpha.

**E26. Look-ahead and memorisation in LLM finance** [mixed]
- URLs: https://arxiv.org/abs/2611.19530 [opened] ; https://arxiv.org/abs/2510.07920 [abstract] ; https://arxiv.org/abs/2605.24564 [abstract]
- Results: "LLM Trading Agents Earn Beta, Not Alpha" (56 US stocks, three windows, 6 models, 91 runs): no significant four-factor alpha (largest |t| 1.79), mean −2.3 %/yr (CI −4.7 to 0.1); decisions at the 54th percentile of random same-sector picks; news score rank correlation 0.004 with 5-day excess return; calendar-date join +32.0 bp vs publication-time −6.7 bp; memorised period rank correlation 0.69 vs 0.25 after cutoff; seed-to-seed spread 5.2 points. FinCAD: largest in-sample return correction −67.1 %. Profit Mirage: backtest returns vanish after the knowledge window (numbers not verified).
- Verdict: **ADOPT as test design** — blind (aliased) vs named runs, decision-day leak checks, factor attribution, several seeds.

**E27. VCBench** [opened]
- URL: https://arxiv.org/abs/2509.14448 ; leaderboard vcbench.com.
- Core: 9,000 anonymised founder profiles (9 % positive by construction); half kept private.
- Results: precision/recall/F0.5: GPT-4o 29.1/16.2/25.1; o3 42.4/7.0/20.9; GPT-5 53.7/4.3/16.2; DeepSeek-V3 59.1/3.0/11.8.
- Limits: prevalence 9 % vs real 1.9 %; right-censoring; US tech 2010–2018; residual re-identification (web search identified a founder).
- Licence: not stated.
- Verdict: **WATCH** — a profile screen, not an opportunity finder.

**E28. AI Economist; Vending-Bench 2** [opened]
- URLs: https://pmc.ncbi.nlm.nih.gov/articles/PMC9067926 ; https://epoch.ai/benchmarks/vending-bench-2
- Results: AI Economist (two-level RL, Science Advances 2022): equality × productivity +12 % (4 agents) and +8.6 % (10 agents) over the Saez tax in a toy economy not grounded in data. Vending-Bench 2: agents run a simulated vending business for a year; a strong human strategy is estimated at ~$63,000 and top models capture a small fraction (leaderboard values not verified).
- Verdict: **WATCH** — Vending-Bench is the closest public test of "execute an economic opportunity over a long horizon".

**E29. LLM idea generation quality and diversity** [opened; 2026 paper abstract]
- URLs: https://arxiv.org/abs/2607.27553 ; https://arxiv.org/abs/2402.01727 ; https://arxiv.org/abs/2602.20408 ; https://knowledge.wharton.upenn.edu/article/is-chatgpt-a-better-entrepreneur-than-most/
- Results: purchase intent 47 % (ChatGPT), 49 % (seeded) vs 40 % (MBA students); LLM ideas 7× more likely in the top 10 %, less novel, less diverse; newer models more diverse but below humans; vendor pooling + prompts + personas approach human diversity. Pairwise cosine similarity: humans 0.243, chain-of-thought 0.255, baseline GPT-4 0.377–0.415; ~4,700 vs ~3,700 reachable unique ideas. Deng et al.: unique categories 26.3 (humans) vs 18.5 (LLM); the cause is uniform starting points, not fixation; ordinary personas + chain-of-thought gave 248 combinations vs humans' 197; "creative entrepreneur" personas and temperature did not help.
- Limits: purchase intent is stated, not revealed; consumer products under $50.
- Verdict: **ADAPT** — generation recipe: bold-revise chain-of-thought × sampled ordinary personas × several vendors, then dedupe by embedding (threshold 0.8).

**E30. Synthetic respondents for demand** [opened]
- URLs: https://arxiv.org/abs/2510.08338 ; https://arxiv.org/abs/2609.13148
- Results: semantic-similarity rating reached ~90 % of human test–retest correlation and KS similarity 0.88 (GPT-4o) on 57 personal-care surveys, 9,300 respondents; direct Likert elicitation KS 0.26. Diagnostics paper: pricing ρ = 0.86 but conjunction-fallacy ρ ≈ 0.39; cites 3× willingness-to-pay overstatement and 48 % of coefficients differing from real survey data elsewhere; gates: ESS/N > 0.10, subgroup slopes in [0.5, 1.5], cross-model rank correlation > 0.80; otherwise walk away.
- Verdict: **ADAPT** — a cheap first experiment whose EVSI must reflect its measured reliability.

### 6. Opportunity theory as machine-readable structure

**E31. Economic complexity and product space — Hidalgo & Hausmann (2009)** [opened; product-space formulas std]
- URL: https://pmc.ncbi.nlm.nih.gov/articles/PMC2705545
- Core: F12. Deviations of complexity from income predict later growth (coefficients not verified).
- Verdict: **ADAPT** — "adjacent possible" = high density of capabilities the user already has around an activity they do not yet do; works with any capability × activity matrix (skills × products, firm × market).

**E32. Wright's law — Nagy, Farmer, Bui, Trancik (2013)** [opened]
- URL: https://pmc.ncbi.nlm.nih.gov/articles/PMC3585312 (CC-BY).
- Core: cost y = B·x^{−w} in cumulative production x; Moore y = B·e^{−mt}; with exponential production growth g, m = w·g (Sahal). 62 technologies hindcast: Wright best, Moore close; root log error grows ~2.5 %/yr.
- Verdict: **ADAPT** — a "technology shock" generator: forecast the date a cost curve crosses a threshold that makes a product viable, with the paper's error model as the uncertainty.

**E33. Recombination operators: Business Model Navigator; TRIZ; morphological analysis; structure mapping** [BMN opened; others std]
- URL: https://static1.squarespace.com/static/57ff482fd2b857f1d9b06442/t/5891aa916b8f5b501dd374be/1485941398924/The_St.Gallen_Business_Model_Navigator.pdf
- Core: business model = (Who, What, How, Value); ~90 % of 250 analysed innovations recombined 55 known patterns; ideation by confronting the current model with each pattern. TRIZ: contradiction (improve A, worsen B) → inventive principles. Zwicky: Cartesian product of parameter values minus inconsistent pairs. Gentner: map relations, not attributes, preferring systematic relational structure.
- Verdict: **ADAPT** — pattern library as typed transformations of the opportunity record; morphological box plus pairwise consistency matrix as the enumerator.

**E34. Effectuation (Sarasvathy; Chandler et al. 2011), Kirzner alertness, Shane prior-knowledge corridor, jobs-to-be-done / disruption, Thiel "secrets", Wardley evolution** [Chandler opened; others std]
- URL: https://effectuation.org/hubfs/Journal%20Articles/2017/05/Causation-and-effectuation-processes.pdf
- Core: validated effectuation dimensions: experimentation, affordable loss (α = .85), flexibility, pre-commitments; uncertainty correlates with experimentation (r = .305) and against planning (r = −.245). Formal cores: affordable loss = a hard constraint on maximum loss rather than a return target; bird-in-hand = generate from the user's means (who I am, what I know, whom I know); Kirzner = unexploited price discrepancy net of costs; Shane = discovery probability rises with prior knowledge of markets, ways to serve them, and customer problems; JTBD = (actor, job, circumstance, current solution, unmet outcome); disruption = a cheaper, worse entrant whose improvement rate exceeds the demanded rate; "secret" = a belief where the user's evidence-backed probability differs from consensus; Wardley = component stage (genesis → custom → product → commodity) as a state variable.
- Verdict: **ADAPT** — fields and constraints in the opportunity schema; none is predictive by itself.

**E35. Limits to arbitrage — Shleifer & Vishny (1997)** [opened]
- URL: https://ms.mcmaster.ca/%7Egrasselli/ShleiferVishny97.pdf (J. Finance 52(1): 35–55).
- Core: arbitrageurs with outside capital that follows performance, F₂ = F₁ − a·D₁·(1 − p₂/p₁), a ≥ 1; when fully invested and the mispricing deepens they must liquidate, so prices move more than one-for-one with the shock. Arbitrage concentrates where value is easy to compute and convergence is fast; idiosyncratic volatility and long horizons deter it.
- Verdict: **ADAPT** — every claimed gap needs a persistence explanation from a fixed list: capital limits, horizon, idiosyncratic risk, access/regulation, search cost, small size. No explanation ⇒ raise the probability that the gap is not real.

## Formulas and estimators to implement

Notation: N draws θ_n; options d; NB_dn = net benefit (or utility) of d on draw n.

- **F1 EVPI.** EVPI = E[max_d NB(d,θ)] − max_d E[NB(d,θ)]. Estimator: mean_n max_d NB_dn − max_d mean_n NB_dn. Always ≥ 0. The second term is a maximum of noisy means, so the estimator is biased slightly downward when options are close (our derivation). SE by bootstrap over draws. N ≈ 10⁴.
- **F2 EVPPI (regression).** For parameters φ, fit ĝ_d(φ) ≈ E[NB_d | φ] by spline/GAM (≤ ~6 interacting inputs) or GP. EVPPI = mean_n max_d ĝ_d(φ_n) − max_d mean_n ĝ_d(φ_n). Fit increments against a reference option to cut noise. Overfitting biases upward. Single input alternative [std]: sort by φ, K = 20–50 bins of ≥ 200 draws, Σ_k (n_k/N)·max_d mean_{n∈k} NB_dn − max_d mean NB_d.
- **F3 EVSI.** EVSI = E_X[max_d E_{θ|X} NB] − max_d E NB. Regression: for each n simulate data x_n ∼ p(x|θ_n), compute a low-dimensional statistic T_n, fit ĝ_d(T), apply F2's form. Moment matching (two options, INB): σ² = Var(INB) − mean of posterior variances over Q ≈ 30 simulated datasets; a = σ/√Var(INB); b = mean(INB)·(1−a); EVSI = mean max(0, a·INB_n + b) − max(0, mean INB). Net value of a study = EVSI × (uses/horizon scale) − cost; stop researching when the best is ≤ 0. Tests: 0 ≤ EVSI ≤ EVPPI(φ) ≤ EVPI; EVSI rises with sample size toward EVPPI.
- **F4 Knowledge gradient.** Independent normal beliefs (μ_x, Σ_xx), noise λ_x: σ̃_x = Σ_xx/√(λ_x + Σ_xx); KG_x = σ̃_x·f(−|μ_x − max_{i≠x} μ_i|/σ̃_x), f(z) = φ(z) + zΦ(z). Correlated: σ̃(x) = Σe_x/√(λ_x + Σ_xx); h(a,b) = Σ_i (b_{i+1} − b_i)·f(−|c_i|), c_i = (a_i − a_{i+1})/(b_{i+1} − b_i) over undominated lines sorted by b. Update: μ′ = μ + σ̃Z, Σ′ = Σ − σ̃σ̃ᵀ.
- **F5 CRRA.** u(w) = w^{1−γ}/(1−γ), γ ≠ 1; ln w at γ = 1. CE = ((1−γ)·mean u)^{1/(1−γ)}; exp(mean ln w) at γ = 1. Requires w > 0: evaluate on total wealth, floor explicitly. Small-risk check: CE ≈ μ − γσ²/(2w).
- **F6 Kelly.** Binary bet at net odds b: f* = p − (1−p)/b; growth g(f) = p·ln(1+bf) + (1−p)·ln(1−f). Continuous: f* = (μ−r)/σ²; g(c·f*) = (2c − c²)·g(f*) above r (half Kelly keeps 75 %; 2× Kelly gives zero). Shrinkage with Var(p̂) = σ_p²: k = s²/(s² + ((b+1)/b)²·σ_p²), s = raw Kelly bet (second-order derivation; matches the direction of Baker–McHale, their exact formula not verified). Kelly equals CRRA with γ = 1; fraction ≈ 1/γ.
- **F7 Stochastic dominance (equal-N sorted samples a_(i), b_(i)).** First order A ≽ B iff a_(i) ≥ b_(i) ∀i. Second order iff Σ_{i≤k} a_(i) ≥ Σ_{i≤k} b_(i) ∀k. Use common random numbers and a tolerance; test by bootstrap of sup_x[D̂ˢ_A − D̂ˢ_B], D̂¹ = empirical CDF, D̂²(x) = mean (x − X_i)₊.
- **F8 CVaR (losses sorted ascending, k = ⌈βN⌉).** VaR_β = L_(k); CVaR_β = [Σ_{i>k} L_(i) + (k − βN)·L_(k)] / ((1−β)N). Equals min_α {α + mean (L − α)⁺/(1−β)}. Sample CVaR is biased low (minimum of a sample average); the tail holds only (1−β)N points, so β = 0.95 needs N ≥ 10⁴.
- **F9 Ambiguity (scenarios m with weights μ_m, U_m = E_m[u]).** Maxmin: min_m U_m. α-maxmin: α·min + (1−α)·max. Smooth: V = Σ_m μ_m·φ(U_m), φ(x) = −e^{−λx}/λ; CE-equivalent φ⁻¹(V). Applying concave φ to noisy inner means biases V downward by O(1/N_inner).
- **F10 Regret and info-gap.** Regret_ij = max_i′ u_i′j − u_ij; minimax regret; domain criterion = share of futures with regret ≤ τ. Info-gap robustness (standard form; formula not on the opened page): α̂(q, r_c) = max{α : min_{u∈U(α,ũ)} R(q,u) ≥ r_c}.
- **F11 Scoring and calibration.** Brier = mean (p − y)²; log score = mean ln p(outcome); Brier Index = 100·(1 − √Brier). Murphy decomposition: reliability − resolution + uncertainty over probability bins. Recalibration: p′ = σ(a·logit p + b_source), a > 1 extremises, fitted on resolved forecasts only. Ensemble: σ(α·mean_k logit p_k), α ∈ [0, 1] by leave-one-out. Always report against (i) base-rate, (ii) reference price/crowd.
- **F12 Relatedness.** RCA_cp = (X_cp/Σ_p X_cp)/(Σ_c X_cp/Σ_cp X_cp); M_cp = 1[RCA ≥ 1]; diversity k_c,0 = Σ_p M_cp; ubiquity k_p,0 = Σ_c M_cp; k_c,N = (1/k_c,0)·Σ_p M_cp·k_p,N−1 and symmetrically. Proximity φ_pq = min{P(M_p | M_q), P(M_q | M_p)}; density ω_cp = Σ_q M_cq·φ_pq / Σ_q φ_pq [std].
- **F13 Cost curves.** y = B·x^{−w}; learning rate per doubling 1 − 2^{−w}; m = w·g.
- **F14 Outside view.** Budget = estimate × (1 + Q_q), Q_q = q-quantile of the reference-class overrun distribution; survival prior S(t) = Π_{j≤t} s_j with s_j from E23 for the industry and state.
- **F15 FCM / QPN.** A(t+1) = f(A(t)·W) with sigmoid or tanh; sign algebra: (+)(−) = −, (+)⊕(−) = ?.
- **F16 Consistency repair.** Project forecast vectors onto {p_A + p_¬A = 1; Σ partition = 1; p_nested ≤ p_containing} by least squares in probability space before scoring or deciding.

## Open questions / not verified

- ForecastBench difficulty-adjusted scores and CIs for mid/late 2026 (tables are images); the Metaculus Cup Summer 2026 placements on Metaculus's own page.
- Numeric results for Prophet Arena, FutureX, Profit Mirage, and Mantic's log scores.
- 2026 frontier-model accuracy on CLadder and Corr2Cause.
- Baker–McHale's exact shrinkage formula; the Strong et al. EVSI paper beyond its abstract; `voi` licence and current version; binning-EVPPI primary source; product-space formulas (2007 paper not opened); Wellman's QPN paper; FCMpy, PySDTest, VCBench and R&D-Agent code licences.
- Venture return distribution, new-product failure rate and every conversion-rate range: no primary table read. Census BDS/BFS not opened. BLS public-domain statement not read.
- IT overrun tail exponent; Hidalgo–Hausmann growth-regression coefficients.
- FinGPT, Qlib, EconAgent-style LLM market simulators and commercial "idea validator" products: not opened; searches returned only vendor blogs with no measured accuracy.
- Effectuation, Kirzner, Shane, JTBD, disruption, Thiel, Wardley, TRIZ, Zwicky, Gentner: formal cores written from standard literature; no evidence found that any of them predicts opportunity quality.
- Overlap with the strategy, causal and Monte Carlo tools that the sibling Morph project already has was not examined.
