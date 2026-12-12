# Critique of the first version

Written on 11 December 2026, after the first run was reported, at the owner's request: analyse and critique what was
built, against the brief, and continue from the biggest gaps.

How it was made. Two reads: the author's own, and an independent review of the code by a reviewer who was given the
repository and the brief but none of the author's conclusions. Every finding below marked **reproduced** was run
again by the author with a small program before it was written down here. A finding marked *read* was confirmed in the
code and not run. Nothing here is softened because the author wrote the code.

Status of each finding is kept in the last section and updated as fixes land. A fix counts only when it comes with a
test that fails on the first version.

## 1. The short version

The first version is a careful calculator with a brittle reader in front of it and a thin harness around it, measured
by a benchmark that shares its most important assumption.

- It **does not discover** anything. It fills in six hand-written templates. The brief asks for opportunities to be
  found and invented.
- Where it was measured, its rule for going ahead **did not beat a plain rule**, and the measurement itself says
  little, because in the generated worlds being wrong costs almost nothing (section 2).
- Its reading of people and pages **records misreadings as confirmed facts** and deletes things from a profile on
  ordinary sentences (section 3).
- Two of the security invariants written in `docs/SECURITY.md` **do not hold** (section 4).
- It has **never met** a real language model, a real search service, a real browser, a real MCP server or client,
  or one real outcome.
- Most of the brief's harness is **not built** (section 6).

What is sound and worth keeping: the event log with replay, the expression language and the staged simulation as
arithmetic, the rule that outside text is data and that numbers shown must come from a tool, the permission floor in
host code, the guarded fetch for IPv4, the habit of recording runs as they come out, and a benchmark that at least has
a known truth, rivals and held-out seeds.

## 2. Where it does worse than a simple rule, and why

### 2.1 What was measured

Held-out seeds 10,001 to 10,300 (E2 in `docs/EXPERIMENTS.md`). Payoff per world, in pounds, the system less the rival
"go ahead when the simulated average is above zero":

| Setting | System | Plain rule | Difference (95% interval) |
| --- | --- | --- | --- |
| Usual ranges describe the world | 925 | 1,154 | −229 (−413 to −71) |
| People differ from the market's average | 1,039 | 1,886 | −847 (−1,474 to −343) |
| World harsher than the ranges | 305 | 210 | +95 (36 to 153) |

The plain rule is the system's own simulation with none of its audits, its evidence bar or its charge for risk. So
the audits and the bar, as built, took money away in two settings of three.

### 2.2 Which rules gave the money up

The verdict rule now labels which of its branches decided (`Assessment.cause`), and the benchmark counts, per branch,
the opportunities where the plain rule went ahead and the system did not. Development seeds 1 to 150
(`bench/records/track-a-dev-by-rule-seeds-1-150.txt`; every other number in that run equals E1, so the label changed
no decision). Pounds per world that the plain rule earned on those opportunities:

| Branch | Usual | Dispersed | Harsh |
| --- | --- | --- | --- |
| A price that only a sales page backs → "not enough evidence" | +61 | +545 | −4 |
| Evidence bar not met, a cheap test exists → "test first" | +45 | +160 | −20 |
| Too small to matter → "reject" | +1 | −13 | −11 |
| Test worth more than it costs, bar not met → "test first" | −14 | −14 | −26 |
| All others together | −21 | −16 | −5 |

Two branches account for the whole loss.

1. **Sales-only.** When the only price for an input is on a sales page, the system stops. In these worlds the sales
   page's price is exaggerated, but the opportunity under it is often still good, and stopping is the one answer that
   earns nothing. The right move is to distrust the number, not the opportunity: fall back to the usual range for that
   input, widen it, and let the decision rule and a test carry on.
2. **Test first is a dead end.** The product names a test and values it, then has no way to take the result back in.
   In the benchmark "test first" is scored as not going ahead. The system's best idea, paying a little to learn before
   paying a lot, is never carried out, by the product or by the measurement.

### 2.3 The measurement says less than it seems

**Reproduced.** The simulator's stage gates decide on the *true* value of every input (`src/econ/simulate.ts`, the
gate loop reads the draw's own inputs). A two-month trial is taken to reveal the long-run take-up rate exactly. The
benchmark's truth uses the same gate (`bench/score.ts`, `truePayoff`). The effect on development seeds:

| Setting | "Always go ahead", with the exit | Same, with no exit |
| --- | --- | --- |
| Usual | +£71 a world | −£5,853 a world |
| Dispersed | +£855 | −£5,222 |
| Harsh | −£991 | −£8,178 |

Between 232 and 280 of 300 opportunities stop at the first gate. A wrong go-ahead costs about £550 on average; an
opportunity the system went ahead with was worth about £3,700 on average (E2, usual setting). In such a world caution
cannot pay, so "the careful rule loses to the plain one" is close to a
property of the generator. Both E1 and E2 are recorded honestly and both are weak evidence, in either direction, about
the verdict rule. `docs/EXPERIMENTS.md` mentioned that trying things is cheap here; it did not show these numbers and
`docs/LIMITATIONS.md` did not say the product's own ranges rest on the same assumption.

*Added 12 December 2026, after experiment E4.* With trials that show only a sample, in the product and in a second
truth, a wrong go-ahead still costs about £550 to £640 and the plain rule still leads. Part of the paragraph above was
wrong: the cheap wrong start comes from the first stage being short and cheap, which a noisy trial does not change;
what a noisy trial costs is the good things it drops. "Caution cannot pay here" remains a property of worlds whose
first stage costs a few hundred pounds, and the generator makes no other kind.

This is also a fault in the product. Every range, every stake and every "the first stage shows it is worth
continuing" forecast a person is shown assumes the trial tells them everything. For the demo's camera: mean £759 and a
bad-case average of −£353 with the gate, £572 and −£1,446 without. A real trial is a small noisy sample.

Other faults in the benchmark, *read*:

- **The worlds speak the system's dialect.** One sentence shape for every person; "freelance" appears exactly when
  the person truly has clients, and their take-up rate is then drawn from the system's own range; the person's billing
  rate is the true value of their hour; page noise follows the system's own noise table.
- **Unequal pay.** The system's arms are paid at the settings the system chose (how many people to contact); the
  spreadsheet rival and "always go ahead" are paid at the defaults.
- **"Every page trusted" is not a clean comparison.** Pages with sales language are demoted whatever their label, and
  the generator's sales pages use exactly those words, so that arm still tells them apart.
- **Same author, same formulas.** Already stated in `docs/LIMITATIONS.md`; it is the root of the three above.

## 3. Bugs and unsound modelling

### 3.1 Reading people

**Reproduced**, each with the sentence shown.

- Ordinary sentences delete things from a profile, with no confirmation, and the reply says they will not come back:
  "I don't have much experience renting out a camera, is that a problem?", "I have sold cameras before, so I know the
  market", "Drop the savings idea for a moment, what about the camera?" each removed the camera.
- Debts, spending and other people's things are recorded as confirmed: "a £200,000 mortgage and £3,000 in savings"
  gives savings of £200,000; "a budget of £50 a week for groceries" gives savings of £50; "I lost £2,000 in savings to
  a scam" gives £2,000; "I spent £4,000 on a camera" gives £4,000; "£20,000 invested in my pension" gives £20,000 of
  money at hand; "My wife is an accountant" gives a bookkeeping skill; "I'm not a programmer" gives a software skill;
  "I sold my car last year" gives a car; "a house I rent from a landlord" gives a property; "I now pay £1,400 a
  month" gives a monthly income; "1,5 hours a week" gives 5.
- These drive the check on available money, the charge for risk and the evidence tier. The brief asks the system to
  tell confirmed from inferred. It marks nearly everything "confirmed".

### 3.2 Reading pages

**Reproduced.** A yes-or-no claim is settled by words appearing near each other. "Ministers are still debating
whether the rule should become mandatory" supports "in force". "Could the rule be scrapped? Unlikely, analysts say"
supports "delayed". "A camera kit containing lithium cells is prohibited in checked baggage" supports "platforms ban
listing it". "The rule takes effect in April; firms that have not prepared face fines" *refutes* "in force", because
of the word "not". Questions, conditions, plans, denials and a different subject are all read as statements. These
claims decide "watch" and "reject" verdicts, and unlike numbers they never age.

### 3.3 Pooling evidence with the usual range

**Reproduced.**

- The usual range barely counts. Take-up rate, usual range around 2% (90th percentile 5%): one anonymous forum post
  saying 20% moves the estimate to 13%, one market page to 19%, with no conflict flagged. The comment above the code
  says the opposite.
- "Widened to cover both" is false. With a usual range of 1.7% to 3.3% and one page at 17% to 23%, the result is 8%
  to 17%: it contains neither.
- A market page measures the market's average, and the result is used as this person's own figure with a range that
  narrow. On dispersed worlds the system's 10%-to-90% ranges from pages held the truth 49% of the time.

### 3.4 Time and money

**Reproduced.** A billing rate is recorded as the confirmed value of a spare hour, and hours are then added into
wealth at risk. The demo tells a freelance bookkeeper that their own trade is "not worth it". A loss made only of
hours, larger than someone's savings, is counted as ruin with probability 1. The evidence tier divides hours plus cash
by savings. A person with spare hours and no paying use for them does not lose £35 when they spend one.

*Repaired 12 December 2026 (E11).* Each outcome is split into a part weighed against savings (money lost, or the
gain left after hours) and a part only charged for (hours no money pays for); only money lost can be ruin. A billing
rate is kept as the most a spare hour could be worth, not as its worth, and the question is asked where the answer
could change a verdict. The evidence asked for goes by the larger of money as a share of savings and hours as a
share of a year's spare hours. The report shows what a plan pays per hour. The first version of the valuation was
wrong (it turned down plans that cannot lose a pound) and was replaced; both measurements are in
`docs/EXPERIMENTS.md`. On development seeds the repair earns no more and no less than before that the data can
show, and it uncovered a fault it did not cause: section 9, row 9.

### 3.5 The verdict rule

- *Read.* The rule reads two kinds of finding: blocks and unconfirmed enablers. Contradicting sources, a figure too
  good to be true, a single origin, stale evidence, capacity, persistence and affordable loss are printed and change
  nothing. "Adversarial verification" in `docs/ARCHITECTURE.md` describes more than the rule does.
  *Repaired 12 December 2026 (E10):* every warning now holds a go-ahead in a way named for its kind, and what the
  numbers already count is a note that says where. The benchmark raises two of the nine kinds, so nothing measured
  says the new rules decide better.
- **Reproduced.** The value-of-information estimate has a floor that does not fall with more draws. An input with
  nothing to do with the payoff scores £40 to £65 when the average payoff is near zero. Tests in the templates cost no
  cash, and the bar for asking a question in the demo was about £21, so noise can keep a losing idea "worth testing"
  and raise questions nobody needs.
- *Read.* Choices have no response: take-up does not depend on price or on how many people are contacted, so
  "choosing" a setting is arithmetic picking a corner.
- *Read.* Fitting a plan to a person marks template numbers as the person's own, for inferred resources too, which
  exempts them from the evidence bar and the pessimist's version.

### 3.6 Forecasts

**Reproduced.** A forecast's identity is the template, the question and the day. Two rentals assessed on one day are
stored as one, with the first one's subject and probability. A second look the same day keeps the stale probability; a
look the next day adds a duplicate. The calibration record, the thing meant to keep the system honest over time, is
wrong from the first day.

## 4. Security

- **Reproduced. The approval card can hide what is approved.** The summary shown for an outside request is the first
  600 characters of a body that can be 20,000, and the content type is not shown. The page heads the card "Exactly what
  a yes would cover", and its own "too long to approve" guard never fires because the server cut the text first. A
  3,663-character form body hid `savings=5000` and an address behind a working Approve button. The same holds for a
  call to an outside tool server. Invariants 2 and 11 of `docs/SECURITY.md` do not hold as written.
- **Reproduced. Number checking is a bag of numbers.** A figure in a model's reply passes if any number a tool
  returned equals it, or it times 100, or divided by 100, after rounding to one to three figures, in any sentence.
  With one report as context, 31 of 45 round amounts between £10 and £900,000 pass, and 32 of 99 whole percentages.
  "It earns £570" passes when the tool said it loses £570. Numbers written as words are not checked. Invariant 4 does
  not hold as worded.
  *Fixed 12 December 2026:* a figure is traced to a figure of its kind and sign, words are read, and one-digit
  rounding needs the sentence to say it is rounding. On a five-line report, 19 of the 45 round amounts and 19 of
  the 99 whole percentages passed before; 1 and 5 pass now, each of them in the report.
- **Reproduced (the classifier; reachability could not be tested here).** Several IPv6 forms that carry a private
  IPv4 address are classed as public: `::127.0.0.1`, `::169.254.169.254`, `2002:7f00:1::`, `fec0::1`.
  *Fixed 12 December 2026:* the address is judged by the IPv4 address it carries, in whichever way it is written.
- *Read.* A model may overwrite a workspace file or forget a profile item without asking, and the log keeps only the
  tool's name, so "can be undone from the log" is untrue.
  *Fixed 12 December 2026:* what a model's call replaces or removes is kept and logged with what puts it back, the
  person is told in the same turn, and "undo" reverses it. The removal is logged as the agent's, not the person's.

## 5. Claimed and not verified

Nothing in this list has been checked against the real thing. Each was tested only against a stand-in written by the
same author from documentation.

| Claim | What was actually run |
| --- | --- |
| Works with local and cloud models | Local stand-in servers that speak the wire formats as documented. Since 12 December `hunter check-model` lets the owner check their own model; no real model has been put through it |
| Searches the web and reads pages | SearXNG and Brave response shapes taken from their documentation; fixture pages |
| The agent converses, plans and uses tools | A scripted model that returns prepared calls |
| MCP server and client | Each tested against the other |
| The workspace page | A fake DOM in Node; never opened in a browser (none is available here) |
| It finds opportunities worth taking | Generated worlds by the same author; no real opportunity, no real outcome |
| Forecasts are calibrated | Generated worlds only; and the forecast store was wrong (3.6) |
| The research ledger | A survey from one day; many numbers from abstracts, many licences unread |

No real person has used it. Nobody other than the author has run it.

## 6. Against the brief, section by section

| Brief | State | What is there, what is not |
| --- | --- | --- |
| 1 Mission: discover, verify, invent, execute | Thin | Verifies and prices filled-in templates. Invents nothing. Executes nothing. |
| 2 No hardcoded user; adaptive onboarding | Thin and faulty | A word-list reader, English only (3.1). No optional look at the person's environment. Questions are chosen by value, which is sound. |
| 3 Research the frontier | Done once | About 125 entries. Several of its own conclusions were then not carried out: the repeated-sampling baseline for discovery, a clean-context attacker, causal edges as weak hypotheses. |
| 4 General-purpose harness | Mostly missing | Built: conversation, event log, files in a workspace, calculator, guarded fetch and search, MCP both ways, provider settings, approvals. Not built: browser and computer use, sandboxed code execution, software development, GitHub, skills and plugins, multi-agent work, parallel and long-running tasks, schedules and monitors, documents and spreadsheets as outputs, model routing, context management, rollback. Token streaming to the page is missing. |
| 5 Opportunity discovery | Superficial | Four "strategies" that all fill six templates from word matches. |
| 6 Opportunity Genome | Partly | A real machine-readable form that simulates. "Recombination" proposed no plan in 900 held-out worlds. Nothing mutates or evolves. |
| 7 Economic World Model | Partly | Sources, claims, evidence, ageing, origins. The causal graph exists in the store and no code adds an edge to it. Temporal reasoning is ageing of numbers only. |
| 8 Autonomous discovery laboratory | Missing | No loop that proposes, tests and keeps what works. |
| 9 Adversarial verification | Partly | It can and does say "nothing here is worth it". Since E10 every warning moves the verdict in a stated way, though seven of the nine kinds are never met in the benchmark. There is no attacker, only fixed checks. |
| 10 Financial and decision tools | Partly | Deterministic and reproducible. No arithmetic by a model. Flat tax, one discount rate, perfect-information gates, time mixed into wealth. |
| 11 Value of information | Partly | Computed and used to pick questions and tests; biased upward near zero (3.5); a test cannot be followed through. |
| 12 Execution | Missing | A staged plan on paper. The approval mechanism exists and is flawed (4). |
| 13 Monitoring | Missing | Nothing runs on a schedule; no alerts. |
| 14 Learning from outcomes | Stub | Forecasts are stored (wrongly, 3.6) and scored. Nothing is learned from a score. *Since 12 December: a first mechanism exists (ADR 0013) and its experiment, E13, found it changes almost nothing. Still unmet.* |
| 15 Interface | Unverified | 14 typed blocks, tested without a browser. |
| 16 Model independence | Unverified | Provider adapters against stand-ins. The kernel needs no model, which is real. |
| 17 Engineering | Partly | 349 tests, CI on two systems and two Node versions, no runtime dependencies. But 72% of test lines cover the web page, servers, providers, harness and network; verification, decisions, economics, genome, world, profile, discovery and learning together have 13%. Some tests cannot fail: "money is never moved" asserts a frozen value. One pull request of 30,000 lines is not reviewable. |
| 18 Independent evaluation | Weak | One generated benchmark with the faults of 2.3. No real task, no outside baseline, no other system. |
| 19 Development mission | Followed | Repository, vertical slice, persistent files, branches, CI. |
| 20 Discover something new | Not done | Nothing here is new. The nearest thing to an idea, valuing a cheap test before a costly start, is not followed through. |

## 7. Faults in how the work was done

- **Breadth before depth.** Server, page, MCP and provider adapters were built and tested before the core had met
  one hostile sentence. The misreadings in 3.1 were found in minutes by typing ordinary sentences.
- **Tests written from the implementation.** The profile tests use the sentence shape the reader was built for.
- **Security invariants were written as intentions** and not each backed by a test that breaks when the invariant
  breaks.
- **The benchmark was built after the system, by the same hand,** and so inherited its assumptions.
- **The first report was more favourable than this page.** It listed what was unverified and that the rule lost to a
  plain one; it did not know about 2.3, 3.1, 3.2, 3.6 or section 4.

## 8. Order of repair

Highest value first. "Value" here is: harm to a person who relies on it, then how much every other number depends on
it, then how far it is from the brief.

1. **Approval shows everything it covers, or refuses.** (4)
2. **Stop recording misreadings as confirmed; stop deleting on ordinary sentences.** (3.1)
3. **Forecast identity.** (3.6)
4. **Yes-or-no reading: questions, conditions, plans, denials, another subject; and ageing.** (3.2)
5. **Trial gates that see a noisy sample, in the product and, differently modelled, in the benchmark's truth.** Then a
   second version of the benchmark, with the first kept runnable. (2.3)
6. **Follow a test through**, in the product and as benchmark arms. (2.2)
7. **A sales-only price is set aside instead of stopping the opportunity: the usual range where there is one, a
   named test where there is not.** (2.2)
8. **Pooling: evidence about the market is not evidence about the person; a conflict really covers both; one weak
   source does not overturn a reference class.** (3.3)
9. **Time kept apart from money at risk; the return per hour shown; the value of a spare hour asked, not assumed.**
   (3.4)
10. **Value-of-information bias; findings that count or are removed; number checking with sign and unit; IPv6; undo
    for unasked writes.** (3.5, 4)
11. Then the brief's missing parts, by what a person would feel first: a real model and real search exercised end to
    end, discovery that is more than templates, monitoring, execution of a first stage with approvals.

Items 1 to 4 can be done without changing any benchmark number. Items 5 to 9 change them, are tuned on development
seeds only, and are confirmed once on seeds from 20,001.

## 9. Status

| # | Finding | State |
| --- | --- | --- |
| 1 | Approval card hides part of the payload | fixed 11 December 2026: the approval builds its own text from the arguments, whole, or refuses the call (`src/harness/approvals.ts`; tests in `harness`, `mcp`, `web`) |
| 2 | Misreadings recorded as confirmed; deletion on ordinary sentences | fixed 11 December 2026 for every sentence reproduced in 3.1: money owed, spent, lost, put away or paid out regularly, another person's money or trade, a trade denied or being learned, a thing sold or rented from someone, a decimal comma; only a short message that asks for it removes anything (`src/profile/extract.ts`, `asksToForget` in `src/session/session.ts`; tests in `profile`, `session`). Still a word-list reader, English only: see `docs/LIMITATIONS.md` |
| 3 | Forecast identity collides | fixed 11 December 2026: a forecast belongs to an event (kind of opportunity, its title, the question); two opportunities of one kind have two; a different number later is a revision that keeps the earlier one; the outcome settles the event once and is scored once, by the last forecast before it or by the first (`src/learn/forecasts.ts`; tests in `learn`) |
| 4 | Yes-or-no evidence by nearby words; never ages | fixed 11 December 2026: a sentence counts only when it states the thing plainly, about the subject, in the clause where the word stands; a question, a condition, a plan, a wish or a possibility is left unread; a denial counts only just before the word it denies, and "not delayed" is not read as "in force"; a question can name the setting it is asked about (`anyOf`); a yes-or-no claim now ages with a half-life of a year (`src/research/extract.ts`, `src/research/research.ts`; tests in `research`). Still a rule-based reader, English only |
| 5 | Perfect-information trial gates, product and benchmark | fixed 12 December 2026: a stage's gate is judged on a sample of what the stage shows, blended with what was believed and looked at again as more is seen (`Stage.readings`, `src/econ/simulate.ts`; tests in `econ`, `genome`, `pipeline`); the benchmark has a second account of the truth in which the person stops on a noisy sample read at face value, modelled apart from the product, with the first kept runnable as `--truth 1` (`bench/score.ts`; tests in `bench`). Experiment E4: the ranking did not move, and the suspicion in 2.3 that all-seeing trials explained the plain rule's lead is not borne out at this level of noise |
| 6 | A test cannot be followed through | fixed 12 December 2026 in the product: a person's own result is kept with their answers and updates, by Bayes' rule, the figure the test measured, each time the opportunity is assessed; a figure counts as tested only when the result is at least the test the plan describes; a result can be withdrawn; through the conversation, the server, the MCP server and the agent's tools (`src/genome/tested.ts`, `src/pipeline/results.ts`; tests in `tested`, `session`, `server`, `mcp`, `harness`, `web`). Measured as two benchmark arms (E5): following the test earned £38, £114 and −£10 a world more than stopping at the first verdict, no interval excluding zero; tests asked for want of a second source paid for themselves, tests asked on a close call mostly did not (moved to item 10) |
| 7 | Sales-only price stops the opportunity | fixed 12 December 2026, and not as section 8 first put it: the usual range is the fallback only where the template has one (shares); a price has none, so the seller's figure is set aside and is no part of the estimate, the idea is dropped if it does not pay even on the seller's own figure or if measuring would cost more than the claim is worth, and otherwise the verdict names the cheapest test that measures the open input; the person's own result then becomes the belief (`World.sellerOnly`, `ground` in `src/genome/ops.ts`, `fromNothing` in `src/genome/tested.ts`, `decide` in `src/verify/assess.ts`; tests in `verify`, `tested`, `session`, `web`, `bench`); measured in E6 |
| 8 | Pooling of evidence and the usual range | fixed 12 December 2026 for the three cases reproduced in 3.3: pages are read as estimates of the market's figure and the person's own figure gets a spread around it that no page narrows; a usual range and the pages are weighed as three cases by what kind of sources the pages are and how many independent ones agree, so one forum post at 20% against a usual 2% now gives 0.6% to 19% with the conflict said in a sentence, where it gave 13% and said nothing; the range kept is that of "one of these cases" and does reach both (`src/genome/pool.ts`, `World.backing`, `ground` in `src/genome/ops.ts`; tests in `pool`, `genome`, `world`, `report`, `web`, `pipeline`). Measured in E7: ranges from pages held the truth 83% of the time where people differ from the market (51% before) and 94% where they do not, which is too wide; forecasts improved; money earned did not move; close-call tests more than doubled. The benchmark does not exercise the weighing of the three cases at all, and the numbers in `POOLING` are declared, not measured (`docs/LIMITATIONS.md`) |
| 9 | Hours counted as money at risk | fixed 12 December 2026 (E11): outcomes are split into what is weighed against savings and what is only charged for, so hours alone cannot be ruin and a plan whose takings cover its hours in every outcome is never worth less than nothing; a billing rate is a ceiling on the worth of a spare hour and the worth is asked where it could decide; evidence asked for goes by money against savings or hours against a year's spare hours, whichever is larger; pay per hour is shown; a larger setting that would need more evidence is named with what it needs (`value`, `stake`, `hourTurn` in `src/verify/assess.ts`, `evidenceBar` in `src/verify/audit.ts`, `passedOver` in `src/pipeline/hunt.ts`; tests in `verify`, `session`, `report`, `web`, `bench`). Measured on development seeds: no difference in money earned (every interval holds zero; point estimates below zero in two settings of three); two of my predictions on money were wrong. The benchmark has nobody whose spare hour is worth less than their rate, so it cannot show the repair helping. It removed the wrong reason for 17 tests that had stopped 14 real losers; the right reason (a figure from one source is believed too firmly when a cheap check is weighed) is the next repair, E12 |
| 10 | Value-of-information floor; idle findings; number checking; IPv6; undo | partly, 12 December 2026. The floor is gone: the estimate is cross-fitted and carries a standard error, a test counts only when its worth less its cost is more than that error, and a question only when its worth is above the bar and above its own error. A figure nobody gives now gets the cheapest test that measures it and the figure it has to beat (E8: with the advice followed, £138 a world more in the usual setting on development seeds, interval £8 to £329, resting on five opportunities; no change in the other two). Part of the over-stated chance of winning is repaired (E9): a figure from a page recognised as a seller's is left out of an estimate that any better source gives, as a seller's word on a yes-or-no claim already was; wins said against wins seen went from 52.5 to 49.5 against 35 in the usual setting on development seeds, and the payoff rose by £13 to £21 a world in two settings, which the generator's always-overstating sales pages make a foregone result. Findings count or are marked as counted (E10): a warning is one of nine kinds, each of which holds a go-ahead (the person has to say first, watched, or a first stage only), and everything else is a note that says where the numbers allow for it; on development seeds no go-ahead was added or dropped and no payoff moved, so the rules rest on unit tests alone. Still open: the rest of the over-stated chance of winning (a sales page written as a forum post, 9.8 said and 3 seen, which nothing here recognises). Fixed the same day: IPv6 forms (an address is judged by the IPv4 address it carries), number checking (a figure is traced to a figure of its kind and sign; numbers in words are read), and undo (what a model's call replaces or removes is kept, said to the person and reversed by "undo"). |
| found by E11 | A figure from one source is believed too firmly when a check is weighed | repaired 12 December 2026 (E12) in the belief and in the rule: where nothing is usual the belief is two cases, the sources right or the sources wrong, weighed by what kind of sources they are (`src/genome/pool.ts`), and a test worth more than it costs beyond chance comes before a go-ahead (`src/verify/assess.ts`, cause `test:worth`); tests in `pool`, `bench`, `verify`, `report`. Measured on development seeds: ranges for a weak single source hold the truth 87% of the time from 72%, 9 of the 17 lost tests come back, go-aheads that lose fall by 10 to 13 a setting, tests asked for rise by half to two thirds, and **money earned after tests does not move**. Seven of nine predictions were wrong in whole or in part. It found a new fault, not repaired: doubting a source raises the value of acting on it (`docs/EXPERIMENTS.md`, "E12, result"; `docs/LIMITATIONS.md`) |
