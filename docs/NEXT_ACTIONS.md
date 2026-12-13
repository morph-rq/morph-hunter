# Outstanding work and highest-value next actions

Kept current so that a new session can start here cold. Read `docs/PROGRESS.md` first, then `docs/EXPERIMENTS.md`.

Working rules for whoever picks this up:

- Work on a branch with a pull request; `npm run check` and `npm test` before every push; CI must stay green.
- Change the system on development seeds only (`--split dev`). A held-out range is run once; every confirmation run
  takes a range of seeds that was never run before (`--from <first seed>`), and says which in `docs/EXPERIMENTS.md`.
- Never weaken a test or the benchmark to make a number look better. A result that goes against the system is
  recorded as it came out.
- `npm test` prints only dots: read the exit code, or use `npm run test:verbose`. Before a push run
  `npm run test:counted`, which CI runs: it also fails when fewer tests were reported than are declared. A test
  that replaces `process.stdout.write` hides the tests of its file that ran before it, and the plain run still
  ends without a failure; nine went unreported that way on 12 December before this guard. Code that prints takes
  a function to print with, so that a test never has to take the process's output.

## Now: what E13 to E17 left open (13 December 2026)

Learning from results is built and did nothing measurable in careers of twenty worlds (E13). The mislabelled
figure it turned up is fixed (ADR 0014) and priced (E14). The system asks before changing a setting on a figure
the person knows (ADR 0015; one world in 450 moved, E15). A verdict to test first now says what to do without
the test (ADR 0016; nothing gained, a little lost in the harsh setting, E16). A figure on one report no longer
counts as measured in the unfavourable case (ADR 0017; labels moved, no money, E17). Five changes in a row have
earned nothing measurable. In this benchmark the tests earn the money: the plain rule given the same tests does
as well as the system in two settings of three. In order:

1. **A first stage as the test of a figure nobody independent confirms.** Two findings point here. Most of the
   first verdict's deficit where the person differs is plans whose only price comes from a seller (E16: £534 of
   £729 a world on development seeds, two worlds). And a sales post dressed up as a forum post is forecast
   £5,600 to £9,500 too high, with half of such plans passing the unfavourable case (E17). The system should not
   believe either figure. What it could say, where the first stage can be undone and costs less than the test:
   that the stage, at its smallest size, is the way to get the figure, and what result would stop it. Two things
   come first. The benchmark has to pay a staged go-ahead differently from a plain one; today they are paid the
   same, which is why E17's relabelling could show nothing. And the plan and predictions are written before any
   run on seeds from 80,001. It must not become "believe the seller". The same question stands for plans short
   of the evidence bar (`bar:test`).
2. **Correct the headline forecast from the system's own record.** E17 found no correction that needs no
   constant, and the author has read the generator's constants, so none may be set by hand. What is left is to
   learn it: forecast against outcome, grouped by what stands behind the deciding figure (one report, reports
   that contradict each other, two or more that agree). `src/learn` learns two shares per template today and
   starved in E13; grouping by kind of evidence pools far more results. Point-in-time only, and nothing in it
   may touch the permission floor or the financial constraints (the pattern of ADR 0013).
   `node bench/by-input.ts` is the measure.
3. **Try a plan's settings before calling it too small.** The settings step skips a plan whose verdict is below
   "test first". A plan worth £58 at 60 contacts was turned down as too small when its 20-contact version would
   have cleared and truly paid £1,122 (practice seed 40,111, E15). Start in `src/pipeline/hunt.ts`, step 8.
4. **A setting that turns on a figure the person cannot give.** ADR 0015 covers figures the person knows. A cut
   that rests on a price or on repeat custom estimated too low is still made on the estimate (seed 40,131, £856
   lost). The honest remedy is a test advised for the setting's sake, priced by the same value of information.
5. **Let the evidence bar's demand for a test answer to what the test is worth.** Today the demand follows the
   size of the stake. E14: eight demanded tests, none changed a decision. The value-of-information step already
   prices a test for this person; the bar should not ask for one that step says is not worth its cost.
6. **Let one result teach about more than its own figure.** A lesson per figure per template starves. Pool by
   kind of figure (shares with shares), the way pages are pooled in `src/genome/pool.ts`.
7. **Advise a test of a share when the value of information says so.** Before the fix every advised test in the
   generated worlds was of a price. Find out whether that is the worlds or the rule.
8. **A benchmark person who is wrongly taken to have clients.** The test of thirty contacts exists for them and
   the generator has none, so E14 could only show its cost. Whoever builds this should say plainly that it is a
   case written by the author of the fix.
9. **A joined plan still marks a carried-over range as a bare assumption** (`recombine` in `src/genome/ops.ts`):
   it loses the name of the people it is typical for. Small; listed in `docs/LIMITATIONS.md`.
9. Only then a longer careers experiment, planned first, on its own seeds.

Done from the earlier list: ask before changing a setting on a figure the person knows (ADR 0015, E15). The forecast
where one figure decides was read through (E17): the arithmetic is sound, the believed price is what runs high,
and item 1 and item 2 above are what it left.

Seeds used so far: 1 to 150 (development), 10,001 to 10,300, 20,001 to 20,150, 30,001 to 30,300, 40,001 to 40,150,
50,001 to 50,150, 60,001 to 60,150, 70,001 to 70,150. **The next fresh range starts at 80,001.**

## Then: the order of repair from the critique

`docs/CRITIQUE.md`, section 8, is the order; its section 9 says which are done. In short:

1. Done. An approval shows everything it covers, or refuses.
2. Done. The reader stops recording misreadings as confirmed and stops deleting on ordinary sentences.
3. Done. Forecasts keep their identity.
4. Done. Yes-or-no evidence is read only from a plain statement about the subject, and it ages.
5. Done. A trial stage shows a sample, in the product and, modelled differently, in the benchmark's second truth
   (`--truth 2`, the default; `--truth 1` is the first). Experiment E4.
6. Done. A person's own test result updates the figure it measured, through every way in; the benchmark follows
   each test to the end as two arms (`hunter-follow`, `sim-mean-follow`). Experiment E5.
7. Done. A figure only a seller backs is set aside: no part of the estimate, the usual range where the template
   has one, and otherwise a verdict that names the test which measures it; the person's result becomes the belief.
   Experiment E6.
8. Done. Pages are read as estimates of the market's figure, the person's own figure gets a spread around it, and
   a usual range and the pages are weighed by which is likelier wrong (`src/genome/pool.ts`). Experiment E7:
   ranges hold the truth as often as they say where people differ from the market, too often where they do not;
   money earned did not move; close-call tests more than doubled.
9. Done (E11). Hours are kept apart from money at risk, a billing rate is a ceiling on the worth of a spare hour,
   the worth is asked where it could decide, pay per hour is shown, and a larger setting passed over for want of
   evidence is named. No difference in money earned on development seeds; two predictions wrong; the first
   version of the valuation was wrong and was replaced.
10. Partly done (E8): the estimate of what a test or a question is worth no longer rises out of noise, and a
    figure nobody gives gets its cheapest test and the figure to beat. Done (E9): a seller's figure is left out of
    an estimate that any better source gives; wins said against wins seen went from 52.5 to 49.5 against 35 in the
    usual setting. Done (E10): every warning holds a go-ahead in a way named for its kind, and what the numbers
    already count is a note; nothing in the benchmark moved, so it rests on unit tests. **Next, in this order:**
    (a) Done: E12, see "After E12" below. (b) Still open from "sources that
    disagree", and smaller than it looked before E9 measured it: with three or more sources where one stands
    apart (11 opportunities on the development seeds), `World.estimate` widens the pooled range evenly and never
    asks which source is wrong. A weighing over which origins can all be right (each right with the reliability
    of its kind; a report from a wrong origin spread widely around the rest) would discount the odd one out.
    Write the test first; judge it with `node bench/by-source.ts`. It will not help the largest remaining part,
    a sales page written as a forum post with one honest page or none beside it (17 opportunities): nothing the
    system can see says which is the seller, and a rule that the higher figure is wrong would fit the generator.
    What would help there is a second kind of evidence, such as the person's own test, which the system already
    asks for on a close call. (Done 12 December 2026: IPv6 forms, `tests/net.test.ts`; number checking with
    sign and kind, and undo for what a model's call replaces or removes, `tests/harness.test.ts`.)
    What follows is the earlier note, kept for its figures. Value-of-information bias, findings that count or go,
    number checking with sign and unit, IPv6 forms, undo for unasked writes. A case the estimate should catch and does not: the demonstration's person at £35 an hour is not
    asked how long a bookkeeping job takes them, though four or five hours would change the verdict
    (`docs/LIMITATIONS.md`). And from E5: a test asked for on a close call cost £6 to £9 a world and led to going
    ahead on 3 of 45 opportunities; the estimate should come down near break-even and should count the test's
    hours against the size of the payoff. Tune it on the `hunter-follow` arm, which is the only score that pays
    for tests. E7 raised the stakes: with the allowance for a person's own figure, close-call tests went from 17,
    18 and 12 opportunities to 41, 32 and 26, cost £14 to £28 a world, and paid only where people really differ
    from the market. This is now the largest known leak in the followed arm, and it comes before item 9 if only
    one can be done.

## After E12

E12 is done and recorded (`docs/EXPERIMENTS.md`, "E12, result"): the belief keeps the chance that its one source
is wrong, and a test worth its cost comes before a go-ahead. Money earned after tests did not move on development
seeds; most of the predictions were wrong. In this order:

1. Done (C1, `docs/EXPERIMENTS.md`): the confirmation run on seeds 20,001 to 20,150. With tests followed the
   system is ahead of the plain rule without tests in all three settings; nearly all of that is the tests; at
   its first verdict alone it is not better than the plain rule. That block is used. **The next fresh block
   starts at seed 30,001** and is for the next set of repairs, once.

   **What C1 points to, ahead of more tuning of the decision rule:** (i) the first verdict. Where the system
   says "test first" and the person runs nothing, it earns nothing; a go-ahead on the smallest setting beside
   the test, where the first stage is cheap and can be undone, is the candidate ("Go ahead small, and run this
   test to grow", below), and it needs the benchmark to score a test run beside a go-ahead. (ii) Learning from
   outcomes in the harsh setting: built and run as E13 (12 December); forecasts did not stop being too hopeful,
   because twenty worlds leave too few results. See "Now" above. (iii) The parts of the brief not
   built (`docs/CRITIQUE.md` section 6), which no benchmark number will supply: a real model, real search, real
   outcomes. For the model, `hunter check-model` is built (item 7 below) and the next step is the owner's.
2. **Doubt that raises value** (`docs/LIMITATIONS.md`). Plan and predictions first. Two candidates: let demand
   answer to price in the templates (a price well above the market's with as many clients as at the market's
   price is not a real possibility), or let doubt about a source add to the reasons for checking and never to
   the value of acting unchecked. Do not move `POOLING.wrongSpread` to get a better table, and do not add a rule
   that the higher figure is the wrong one.
3. **The order of free questions.** A question to the person costs nothing; whether it is asked should not
   depend on how wide another figure is. Look at the limit of two questions and the ordering by worth
   (development world 131, usual setting, design).
4. **Whether the extra tests are worth it.** Tests asked for rose by half to two thirds with no measured gain.
   The estimate of a test's worth should be checked against what tests really did on development seeds (worth
   said against money saved), per cause (`test:worth`, `test:stress`, `test:value`, `test:bar`).

Found by E11 and not in the list above:

- "Go ahead small, and run this test to grow": the report names a larger setting that was passed over and what
  it would need. Offering the test with the go-ahead needs the benchmark to run tests beside a go-ahead and to
  score a setting that changes after the first stage (`bench/run.ts`, where tests are followed).
- The benchmark needs people whose spare hour is worth less than the rate they charge (and some for whom it is
  worth nothing), or it cannot show what repair 9 is for.
- The tables of `bench/by-finding.ts` leave out tests paid for on opportunities then turned down in their
  "after tests" total; its last line and the benchmark record count them. Make the table say which it shows.

Found by E4 and not in the list above: every world of the benchmark has a first stage that is short and costs a
few hundred pounds, so a wrong start is always cheap and caution is never put to the test. The generator needs
opportunities whose first stage is dear or cannot be undone (stock bought up front, a lease, a licence), as a third
version with the first two kept runnable. Also unmeasured: a system that advises when to stop a trial, or reads its
results; the world's person stops by their own rule. The days a test takes are free in the benchmark, and the
template for buying and reselling offers no test of the buying price.

Found by E8 and not in the list above:

- The benchmark's person always comes back from "collect ten comparable listings" with a figure near the truth.
  Add worlds where a price no page gives cannot be found by the test either (the test costs its hours and returns
  nothing), so that naming a test for a missing figure can lose.
- `too-small` turned down 7 opportunities worth taking of 13 in the usual setting. Look at what the rule compares.
- Where people differ from the market, 4 of 10 opportunities turned down after one test on a stressed case were
  worth taking: one unlucky result ends it. A second look, or a result weighed with the prior instead of replacing
  it, may be worth its cost there.
- The largest sum left on the table is on opportunities the system does go ahead on (£39,700 of £88,000 in the
  usual setting, measured before this repair). Find out whether it stops them too early or stakes too little.

Found by E9 and not in the list above:

- What is worth asking about one opportunity depends on the person's other one, so a change to one opportunity's
  figures can change which questions the other gets (seed 94; the exact step is not traced). Any before-and-after
  comparison that expects "the others do not move" has to allow for that path, or hold the questions fixed.
- The benchmark's recognisable sales pages always overstate. Add worlds where a seller's printed price is the
  price, so that leaving a seller's figure out can lose; until then E9's gain in pounds says nothing.
- In the harsh setting the stated 5% to 95% range holds the real payoff 76% of the time. Leaving a seller's
  figure out narrowed it a little further. This is item 4 of the older list below and is still not started.

Found by E7 and not in the list above:

- The benchmark never puts an honest-looking page that is badly wrong against a usual range that is right, nor a
  usual range that does not apply against pages that are right. Until it does, the weighing in `pool.ts` is
  checked by hand-built cases only. Add both as a setting of the generator (a new version, the old ones kept
  runnable), with the size and direction of the error drawn from ranges written down before the pooling is run on
  them.
- The allowance for a person's own figure is one declared number per scale. It should be learned: every resolved
  test is a pair (what the pages said, what the person measured), and the spread of those pairs is the allowance.
  `src/learn` now feeds results back to usual ranges (ADR 0013); it does not yet learn this allowance. Until then, mark more template inputs that are the
  same for everyone (`ownSpread: 0`), as the posted buying price and today's market price already are.
- The plain rule's simulated average rises with wider ranges because a staged plan can be stopped, so `sim-mean`
  went ahead on 10 to 14 more losing opportunities. Any future comparison "against the plain rule" has to be read
  beside the paired before-and-after comparison (`bench --compare`), or a fall in the rival will pass for a gain.

Items 1 to 4 change no benchmark number. Items 5 to 9 do: tune on development seeds only, confirm once on seeds from
20,001. From item 5 on, every run is scored against the second truth unless it says otherwise; the records of E1 to
E3 are of the first and are not comparable line for line with later ones.

## What the first benchmark said to fix (kept for its detail)

Ordered by how much payoff the first run left on the table (E1 and E2 in `docs/EXPERIMENTS.md`). Seeds used so far:
development 1 to 150, held-out 10,001 to 10,300. The next confirmation run starts at 20,001.

1. **Follow a test through.** Done for `test-first` (E5); not yet for the questions an `insufficient-evidence`
   verdict asks. The system often answers `test-first` or `insufficient-evidence` on opportunities that
   were worth taking (48, 45 and 19 of them in the three held-out settings), and nothing can happen next: there is no
   way to record what a small test showed.
   - Product: an outcome of a test becomes evidence (`user`/`experiment` basis) that updates the genome's quantity by
     the same pooling rules, through the session, the CLI, the server and the MCP server.
   - Benchmark: a two-step score. When the verdict is `test-first`, the person pays the test's cost, sees a noisy
     reading of their true figure, and the system decides again. `insufficient-evidence` gets the same treatment for
     the questions it asks.
2. **Tell a person's own figure from the market's.** Done as a declared allowance (repair 8, E7); learning it from
   outcomes is open, see above. As first written: `ground()` takes the pooled market average as the person's own
   outcome. Where people differ from the average, the true value was inside the stated 10–90% range 49% of the time.
   Add a between-person spread to the range for a quantity taken from market pages (a prior per quantity kind, later
   learned from resolved forecasts), and keep the market's own uncertainty separate from it.
3. **Decide what the verdict rule is for.** On payoff in pounds the audits and the evidence bar earned less than
   "go ahead when the simulated average is positive" in two settings of three, and the system with every page trusted
   earned the same as the system. Either the caution buys something a person values (fewer and
   smaller losses), in which case the benchmark needs a score that prices risk (the person's own utility of wealth,
   and the worst outcomes), or the rule is too strict. Measure both: add the utility score and a `ce-positive` rival
   (certainty equivalent above zero, no audits), then look at which audits and which parts of the bar turn good
   opportunities away. Do not tilt the benchmark toward the system while doing it: a change to how worlds are made
   is recorded as a new benchmark version with the old one kept runnable.
4. **Forecasts when the world is worse than the usual ranges.** In the harsh setting the real payoff fell below the
   5–95% range a third of the time (30% in E1, 34% in E2), and the stated chance of a loss scored worse than quoting
   the base rate. Widen assumption-based ranges where no evidence was found, and let the resolved
   forecasts recalibrate them (the registry and the calibration code exist; nothing feeds back yet).
5. **The profile reader's vocabulary.** Without a model, assets and skills are recognised from fixed word lists
   ("video editor" is read as two skills; a kiln, a workshop or a licence is not seen). Take unknown nouns after
   "I own / I have / I am a" as resources of an unknown kind and ask one question about them, and use the model role
   when a model is set.
6. **Past clients inferred from one word.** "Freelance" infers past clients, which replaces the take-up rate with a
   fixed range and stops pages from being read for it. An inferred resource should widen a range, not replace
   evidence; confirm before it changes a quantity.

## Next: make it true outside the tests

7. **The owner's step, and the cheapest real check there is:** run `hunter check-model` against your own model
   (README, "Optional: a language model") and keep the file `--out` writes; it holds no key and no address. The
   command is built and tested against scripted models and a stand-in server (`tests/check-model.test.ts`). No
   real model has been put through it. What it reports decides what to repair first in the providers and the
   prompts. After that: run the roles against a real model, local and hosted, and record schema validity, repairs
   and benchmark results per model. Needs the owner to name an endpoint (and accept its cost, if any).
8. Run the web source against a real search service. Needs a SearXNG address or a Brave key from the owner. Real
   SearXNG and Brave response formats are unverified.
9. Open the workspace page in a real browser and walk it. Needs the owner's yes to install a headless browser on the
   agent's machine, or the owner opens `npm run serve` themselves.
10. Model arms in the benchmark at equal budget: direct prompting, and a general research agent.
11. Track B: a frozen corpus of real pages scored against what happened later.

## Then: breadth of the harness (roadmap phase 5)

Files and artifacts, sandboxed code execution, browser use through authorised tools, skills and plugins, scheduled and
parallel tasks, monitoring with alerts gated by a change in the decision, an execution engine for staged plans.

## Smaller items found along the way

- `profile.currency` was undefined in one probe; check where it is set.
- The harness cuts tool results at 900 characters and replies at 500 in places; a model that thinks aloud may be cut.
- Decide whether a page that calls itself a news article counts as `press`, and whether `unknown` sources get a small
  weight on yes/no claims.
- Pages fetched live carry no signals for discovery.
- Server and page: `/api/state` should return the answers given; `turn.text` repeats the verdict and questions that
  the blocks already show; `ProfileBlock.resources` lacks `tag`; `/api/skip` takes no id; a flag for outcomes that are
  shares; `turn.took` as sentences; "GBP 6,000" and "£6,000" both appear.
- CLI: an `--as-of` flag; a setting for hosts the person vouches for.
- A broken `mcp.json` is silently ignored when no model is set.
- `docs/ARCHITECTURE.md` marks what is planned and not built (the genome operators `decompose`, `transfer` and
  `learn`, unlock detection, the attacker role, the discovery archive) and what is written but used by no decision
  yet (causal links and their propagation; dominance, the Pareto frontier, regret and Kelly sizing). Use or remove.

## Blocked or waiting

- Nothing blocks the items under "Now".
- Items 7 to 9 wait on the owner (below).

## Open questions for the owner

- May pull requests be merged by the agent once checks pass, or does the owner merge?
- Which model endpoint should be used for live runs (a local server address, or a hosted key supplied outside the
  repository)?
- Which search service (a SearXNG address or a Brave key)?
- May a headless browser be installed on the agent's cloud machine to check the page? An attempt to install one was
  refused by the environment's safety check and was not retried.
