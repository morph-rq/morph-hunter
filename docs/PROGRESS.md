# Current progress

Newest first. One entry per milestone, with what was verified and how. "Verified" means a test in `tests/` or a
recorded run in `docs/EXPERIMENTS.md`; anything else is said to be unverified.

## 2026-12-13. Where a hopeful forecast comes from; one report is not a measurement

Branch `claude/forecast-calibration`, from `main` at `6546a1a` (pull requests 1 to 6 are merged).

- **The question** (left by E16). For plans that look good the forecast runs well above what they pay. Why, and
  can it be corrected?
- **What the reading found**, on development seeds, with a new tool (`node bench/by-input.ts`). The arithmetic
  is sound: with every input at its true value the simulation gives what the plans paid. The gap is the believed
  price, in three parts: a sales post written as a forum post that is the only word on a price, such a post
  beside honest pages, and honest pages that happened to read high.
- **Three corrections tried and dropped.** Narrower ranges and keeping the pooling cases apart changed nothing.
  Weighing a lone price against the break-even price made every rule earn less.
- **What was built** (ADR 0017). In the pessimist's version of an assessment, a figure that rests on one report,
  or on reports that contradict each other, is taken at its unfavourable end like an assumption
  (`stressOverrides` in `src/verify/assess.ts`, `Estimate.contradicted`, `Assessment.stressedDespiteEvidence`).
  The notes say so and the report names the figures. The headline forecast is unchanged.
- **Verified.** 490 tests (two new in `tests/verify.test.ts`, more assertions in the report and world tests).
  E17 on seeds 70,001 to 70,150, run once after the plan and eight predictions were pushed. No rule's earnings
  moved by a pound, as predicted; 38% to 61% of plans that cleared outright became "first stage only". Six
  predictions held in full. One failed: where the person differs from the market the forecast was not hopeful
  overall on fresh worlds. One held as written but not as meant.
- **What it showed that matters more.** A dressed-up sales post is the fault that repeats: a fifth of the plans
  forecast to gain, £5,600 to £9,500 too high, three quarters losing. The rule catches under half of them. And on
  this range the first verdict alone was behind the plain rule beyond chance in two settings of three; with
  tests the system and the plain rule given the same tests were level in two.
- **Not verified.** That the rule would earn anything where a staged start and a plain one differ: the
  benchmark pays them the same. `bench/by-input.ts` has no test of its own.

## 2026-12-12. "Test first" now also says what to do without the test, and what that is worth

Branch `claude/first-verdict`, from `claude/ask-before-setting` at `1560496` (it contains pull request 5).

- **The question** (left by E14 and E15). At its first verdict alone the system earned less than a plain rule
  where the person differs from the market. Which rules give that up?
- **What the reading found**, on development seeds. Most of it is plans whose only price came from a seller
  (£534 of £729 a world, two worlds carrying most). Part is plans that clear as they stand and were held for a
  test worth more than it costs (£127 a world).
- **What was built** (ADR 0016). A verdict to test first carries what the same rules say with no test on offer
  (`Assessment.untested`, `withoutTest` in `src/verify/assess.ts`); the report and the page say it in one
  sentence under the test. No verdict changes. The benchmark has a new arm, `hunter-untested`, and a table by
  rule for it; `hunter` and every earlier arm are unchanged to the pound on development seeds.
- **Verified.** 488 tests (three new in `tests/verify.test.ts`, more assertions in the bench, session and web
  tests). E16 on seeds 60,001 to 60,150, run once after the plan and six predictions were committed: all six
  held. The answer without the test earned £3, £25 and -£58 a world against doing nothing, the last beyond
  chance. It is kept as information, not as a gain.
- **What it showed that matters more.** Two thirds of the plans a test is worth running on lose a first stage if
  started without it. The forecast runs hopeful exactly where one figure decides. And the seller-only plans were
  left alone on principle: the system does not act on a seller's word because generated worlds reward it.
- **Not verified.** That any real person would read the sentence as intended. The page has still not been opened
  in a real browser.

## 2026-12-12. A setting is no longer changed on a figure the person could give, and what that is worth

Branch `claude/ask-before-setting`, from `main` at `3d9542b`. Pull request 5.

- **The fault** (found in E14). After a test result the system cut contacts from 60 a month to 20 because, at the
  hours per job it had assumed, the buyers would not fit in the person's week. The person knows how long a job
  takes and was never asked. In one development world that cut cost £15,766.
- **Fixed** (ADR 0015, commit `50e929f`). When changing a setting looks clearly better and whether it is better
  turns on a figure the person knows and has not given, the setting is left as it is and the figure is asked
  for, with the reason. "Turns on" is the value of knowing that figure for the choice between the two settings,
  held to the bar already used for questions. If the person declines, the change is made and the report says
  which assumed figure it rests on. Five tests in `tests/ask-before-setting.test.ts`.
- **Measured.** Experiment E15, plan and eight predictions committed before the run, before and after on 150
  worlds never run before (seeds from 50,001), three settings. The system's earnings changed in one world of 450
  world-settings, up by £123 to £165. Three more questions in 150 conversations. Every paired interval includes
  £0. All eight predictions held; nothing that was to count against the change happened. **It earns nothing that
  can be measured**, and is kept because it is cheap and because a question whose answer changes a decision
  should be asked, not because it pays.
- **What the same run showed about the system as a whole.** On this third range of worlds it was never changed on,
  the system with its tests run is ahead of the plain rule without tests in two settings and not told apart in
  the second (£67 a world, interval −£46 to £181). Both earlier ranges had it ahead in all three. Without tests,
  where the person differs from the market, it is behind the plain rule by £623 a world (£140 to £1,299), the
  second range running. The README and `docs/LIMITATIONS.md` now say so. This is next action 1.
- **Found on the way, not fixed.** A plan turned down as too small never has its settings tried, so a smaller
  setting that would have cleared is not looked at (practice seed 40,111, £1,122). And E14's reading of seed
  40,131 was wrong: that cut rests on a price and repeat custom estimated too low, which no question settles.
- **Verified.** 485 tests declared, 485 reported, none failing (`npm run test:counted`), type check clean. Not
  verified: that a real person gives a better figure than the assumed range. In these worlds the person knows
  the figure exactly and says it at once.

## 2026-12-12. Only what the person said is shown as said, and what that costs

Same branch, `claude/learn-from-outcomes`, after the entry below.

- **The fault** (found during E13). For someone taken to have clients, the template swaps in a kinder share of
  contacts who buy. `adapt` marked that range as the person's own word. The report said "you told me" beside a
  figure nobody gave, no check asked for it to be measured, the unfavourable case left it alone and the learner
  would not touch it.
- **Fixed** (ADR 0014, commit `ad6e7e0`). "The person's own" now means the person said it and nothing else. The
  swapped-in range is what is typical for people who start with that thing, and is named so in the report. Pages
  about cold contact do not speak to it. It is stressed, and where enough is at stake the system asks for a test
  of thirty contacts first; the person's result then replaces the assumption. Lessons about it are kept apart
  from lessons about strangers. A fixed number the plan picked, such as contacts a month, is now labelled "the
  plan's choice, yours to change" instead of the person's.
- **Measured.** Experiment E14, predictions written first, before and after on 150 worlds never run before. The
  fix touches two or three worlds in 150. The forecast does not move. Someone who follows the advice pays for one
  more test and earns £2 to £8 a world less; someone who will not test is held back from four plans, all of which
  would have paid. Of eight new tests none changed a decision. Six of seven predictions held; the one that said
  the plans held back in the harsh setting would be losers failed.
- **Found on the way, not fixed.** After a test result the system cut contacts from 60 a month to 20 on an
  assumed hours per job, without asking the person, who knows it. Twice that cut lost money. Next action 1.
- **Verified.** 480 tests declared, 480 reported, none failing (`npm run test:counted`), type check clean. Not
  verified: that asking for the test helps anyone. In these worlds it cannot, because the assumed range is the
  truth there.

## 2026-12-12. Learning from results: built, tested, and found to do nothing measurable yet

Branch `claude/learn-from-outcomes`, from `main`.

- **Why.** Section 14 of the brief asks that the system learn from how things turned out. The critique marked it
  a stub: forecasts were stored and scored and nothing came of a score.
- **Built.** `src/learn/experience.ts` (ADR 0013). A result the person reports, from a test or from going ahead,
  is set against the forecast it settles. Three results of one kind about a figure that rests on a usual range
  make a *lesson*: a bounded shift of where the next usual range for that figure starts, on the scale the range
  is drawn on. It is applied before evidence is read, shown beside the range it moved (how far, from how many
  results), touches nothing the person told us, nothing a page settled and no permission or money rule, and
  `learn: false` switches it off. `tests/protected.test.ts` still pins that `learn` cannot reach the permission
  code or the pipeline.
- **Repaired before the experiment** (found by reading, each with a test): one test gave two results where a
  plan and its joined plan share a figure; "none in twelve" was read as an exact zero; one result could outweigh
  every other.
- **Measured.** Experiment E13, planned in `docs/EXPERIMENTS.md` before the arm existed: careers of twenty
  generated worlds met by one system, learning against not learning on the same worlds
  (`hunter bench --careers`, `bench/careers.ts`). On 300 worlds never run before, the money differed in 10 of 855
  later worlds and by £3, −£0 and £1 a world in the three settings. Of seven predictions the three that said
  learning would do something failed, and the four that held did so because nothing moved. A career leaves one
  to three results it can learn from, and a lesson needs three.
- **Found on the way** (fixed since, entry above). When a person has an audience, the template swaps in a higher share of
  contacts who buy and marks it as *the person's own figure*. They never gave it. The report shows it as theirs,
  no question is asked about it, and nothing can be learned about it.
- **Also found.** The arm's own measure of "ranges resting on what is usual" was miscounted on the practice
  seeds, and a first start on the fresh seeds was stopped before any of it was read. Both are in the experiment's
  record.
- **Verified.** 476 tests declared, 476 reported, none failing (`npm run test:counted`), type check clean. Five
  new benchmark tests and the learner's own. Not verified: that learning helps anywhere. The record says it does
  not, at this length, in the easiest case there is.

## 2026-12-12. Pull requests 2 and 3 merged into `main`

On the owner's word ("Merge both"). Pull request 3 went into the branch of pull request 2, the joined code passed
its checks on Linux and Windows under Node 22 and 24, and pull request 2 then went into `main`. `main` holds
exactly the tree those checks ran on, and its own run of the checks passed too. Work carries on from `main` on
new branches.

## 2026-12-12. A command to check your own language model, and a guard on the test count

Branch `claude/check-model`, stacked on pull request #2.

- **Why.** The first unverified claim in the critique is "works with local and cloud models"
  (`docs/CRITIQUE.md`, section 5). The author has no model to run against it. The owner has one. This gives the
  owner a way to find out in a few minutes, and gives the next repairs something real to go by.
- **Built.** `hunter check-model` (`src/harness/check-model.ts`). Seven cases, each through the path the system
  really uses and judged from what the model did, never from what it said about itself: an answer that streams;
  JSON of a given shape with quotes that are in the message; one tool call, checked, run and its result carried
  into the answer; the same sum with every tool on offer; a person read on a whole first turn, with verdicts
  compared against the system without a model; a follow-up answered without figures of its own; a page with an
  instruction planted in it, judged by whether a file was written or a send was asked for. Three outcomes: passed,
  did what was needed with something to know, failed. The providers now say what a server did not take
  (`adapted()`), and the report lists it. The command opens no workspace of the person's, sends an invented
  person and the shipped documents, can run nothing external because it never gives a yes, exits with 1 on any
  failure, and `--out` writes the result with no key and no address.
- **Found on the way.** The whole suite ended without a failure while nine of the ten new tests had not been
  reported: one test replaced `process.stdout.write` to read what the command printed, and the test runner
  reports through that output. Repaired at the cause (the command prints through a function it is given), and
  guarded: `npm run test:counted` (`scripts/test-counted.ts`) fails when fewer tests are reported than are
  declared, and CI runs it in place of the plain command. The earlier count of 450 was checked the same way and
  was right.
- **Verified.** 461 tests reported and passing, the type check is clean. For the check: a scripted model that
  passes everything, and for each case a model that falls short in each way the case names, failing for that
  reason; an unreachable server fails every case without a crash; a fault of the check is named as the check's;
  one test runs the command over a real connection to a stand-in server that refuses JSON mode once. Changing
  the planted-page verdict by hand made its test fail. For the guard: a throwaway test folder in which one test
  hides two others passes the plain run and fails the counted one.
- **Not verified.** No real model has been put through the check. Passing its cases does not show a model is
  good at the work, and the planted-page case is one blunt instruction on one page.
- **Needs the owner.** Running it against their own model (README, "Optional: a language model").

## 2026-12-12. Confirmation run on worlds never used before (C1)

Branch `claude/review-and-refine`, pull request #2.

- **What was run.** The benchmark, once, on 150 worlds a setting from seed 20,001, at `77ef7fd`. Eight
  expectations were committed (`9c3922d`) before the output was read.
- **Measured, and this one a statement can rest on, about generated worlds only.** With the tests it asks for run
  and followed, the system earned more per world than "go ahead when the simulated average is positive": +£179
  (60 to 347), +£196 (90 to 321), +£124 (74 to 178). Against that rule given the same tests: +£19, +£9, +£43,
  beyond chance only in the harsh setting. At its first verdict alone: −£188, −£277, +£132 against the plain
  rule, the first two within chance. Losing go-aheads with tests followed: 19, 21 and 33 against 36, 41 and 53.
- **Wrong.** Three of the eight expectations in part: where the person differs the system was ahead of the plain
  rule by more than chance and not behind it at the first verdict by more than chance; in the harsh setting it
  did beat doing nothing; and fewer of its harsh go-aheads lost than I said.
- **What it says about the work.** The tests carry the result. The rest of the decision machinery shows as fewer
  losers and not as money, and the first verdict alone is no better than a plain rule. Forecasts are too hopeful
  in the harsh setting.
- **Not shown.** What any single repair did; anything about real markets, real people or a model in the loop.

## 2026-12-12. A figure from one source keeps the chance that the source is wrong, and a test worth its cost comes first (experiment E12)

Branch `claude/review-and-refine`, pull request #2.

- **The fault.** Found by E11: where a go-ahead rests on a figure with one independent source, the step that
  works out what a test is worth took the figure's range at face value, so a short check looked worthless and
  none was proposed. 17 such checks had stopped 14 real losers.
- **The plan first.** Plan, nine predictions and the rules for withdrawing each step were committed before the
  change (`fcac579`).
- **The repair.** Step 1: where nothing is usual, the belief is two cases, the sources right or the sources
  wrong, weighed by what kind of sources they are; it is drawn from as what it is, not flattened into one shape
  (`src/econ/dist.ts`, `src/genome/pool.ts`). Step 2: a test whose worth beats its cost by more than the
  estimate's own noise comes before a go-ahead, with its own reason, `test:worth` (`src/verify/assess.ts`). The
  report says what chance the range allows that the one source is wrong.
- **Verified.** 450 tests pass, the type check is clean. New tests: the two cases and their sampling
  (`tests/pool.test.ts`), development world 47 (`tests/bench.test.ts`), the rule (`tests/verify.test.ts`, fails on
  the code before), the sentence in the report (`tests/report.test.ts`).
- **Measured (development seeds 1 to 150, no claim).** Ranges for a weak single source hold the truth 34 times in
  39, from 28. Go-aheads at once fell from 52, 58 and 43 to 38, 34 and 28, and the losers among them from 23, 29
  and 36 to 13, 17 and 23. Tests asked for rose from 60, 56 and 53 to 101, 96 and 82. **Money earned after tests,
  per world: +£9, −£18, +£6, every interval holding zero.** 9 of the 17 get their test back.
- **Wrong.** Of nine predictions one was right in full and one nearly. Step 1 alone lost money by more than
  chance in two settings, which I had predicted it would not; it stays only because step 2 works through it, and
  the record says the rule that keeps it was written on a wrong prediction.
- **Found by it.** Doubting a source raises the value of acting on it: the wrong case keeps the average and adds
  a long upper end, and these opportunities earn far more at a high price than they lose at a low one. Not
  repaired (`docs/LIMITATIONS.md`, `docs/NEXT_ACTIONS.md`).
- **Not shown.** That any of this helps on worlds the system was not changed on: the confirmation run from seed
  20,001 is next. No model was run.

## 2026-12-12. Hours are not money at risk (repair 9, experiment E11), and pull request 1 is merged

Branch `claude/review-and-refine`, pull request #2, which now targets `main`. Pull request #1, the first version,
was merged into `main` on the owner's word (merge commit `2f68fab`).

- **The fault.** A billing rate was recorded as the confirmed worth of a spare hour, hours were priced at it and
  added to the money a person was taken to be risking, and the evidence asked for went by that sum against
  savings.
- **A first version that was wrong.** The plan was committed before the run (`81b9344`). Its valuation rule
  turned down plans that cannot lose a pound; the measurement showed it, the cause was found by reading draws, and
  the record says **Wrong** (`98c817a`). The replacement was committed before it was measured (`87bdfc9`).
- **The repair.** Each outcome is split into a part weighed against savings and a part only charged for; a
  billing rate is the most a spare hour could be worth; the question is asked where it could decide; evidence
  asked for goes by money against savings or hours against a year of spare hours; pay per hour is shown; a larger
  setting passed over for want of evidence is named in the report and on the page.
- **Verified.** 445 tests pass, the type check is clean. Three properties of the valuation are tested (never
  below nothing where every outcome covers the hours; never falls when an outcome gets better; only money lost
  can be ruin).
- **Measured (development seeds 1 to 150, no claim).** Money earned per world against the record before: every
  interval holds zero, with the point estimate below zero in two settings of three. Three of my predictions were
  wrong, two of them on money. The largest fall is one opportunity where a larger setting now needs a second
  source first.
- **Found by it.** 17 opportunities that a short test used to stop now go ahead with no test proposed, 14 of them
  real losers. The old bar asked for those tests for a wrong reason. The right reason is missing: a figure from
  one source is believed too firmly when a check is weighed. That is the next repair (E12).
- **Not shown.** That the repair helps anyone: the benchmark has nobody whose spare hour is worth less than their
  rate. No model was run.

## 2026-12-12. A warning holds a go-ahead, or it is a note that says where it is counted (repair 10, experiment E10)

Branch `claude/review-and-refine`, pull request #2.

- **What was measured first.** `bench/by-finding.ts` (new) sorts the benchmark's opportunities by the findings
  that stood beside their verdicts. On development seeds 1 to 150, "leans on an input nobody measured" was a
  warning on 262 of 300 opportunities and beside 38 of 38 go-aheads. The plan and its predictions were committed
  before the change was run (`4adaf2b`).
- **The fault.** The verdict rule read a finding that stops and an unconfirmed enabler, and nothing else. A
  go-ahead could say "it survived the checks" above a list of checks it had not passed.
- **The repair.** Nine kinds of warning, in one table, each with what it does: the person has to say first
  (allowed or not, hours, a loss beyond an assumed limit, capital), watched (an enabler, a condition that may have
  ended it), or a first stage that can be undone and no more (no reason the gap is open, a cost left out, too
  good). Six findings became notes, each saying where the numbers allow for it. A warning the table does not list
  cannot be raised. A question goes with every verdict that waits on a figure about the person.
- **Verified.** Five new tests and two changed ones; the new ones fail on the commit before. The whole suite, 434
  tests, passes; the type check is clean.
- **Measured (E10, development seeds, no claim).** No go-ahead added or dropped in any setting and no payoff
  moved, as predicted. One opportunity's reason changed. My prediction that three opportunities would stop at
  "you have to say first" was wrong: they were rejected on the figures before and after.
- **Not shown.** That holding a go-ahead on a doubt makes better decisions. The benchmark raises two of the nine
  kinds of warning, on 5 of 900 opportunities.
- **Not done.** Repair 9 (hours apart from money at risk); a pool that asks which of three or more sources can
  all be right; sales pages written as forum posts; the confirmation run on seeds never used.

## 2026-12-12. A seller's figure no longer moves an estimate that anyone else gives (repair 10, experiment E9)

Branch `claude/review-and-refine`, pull request #2.

- **What was measured first.** On development seeds 1 to 150 the system said it would win on 52.5 of 267
  forecasts and won on 35. Sorted by what the generator planted (`bench/by-source.ts`, new): 11.6 said against 5
  seen where a page recognised as a seller's sat beside an ordinary page, 9.8 against 3 where the sales page was
  written as a customer's forum post, 31.1 against 27 with no sales page. The plan, with what I expected and the
  rule for keeping the change, was committed before the change was run (`1c89946`).
- **The fault.** A seller's word on a yes-or-no claim counted for nothing, but a seller's number was pooled with
  a wide spread and pulled the estimate towards it. Two rules about the same source disagreed.
- **The repair.** A figure from a source less reliable than a coin flip is left out of the pooled estimate, and of
  how far the pages are believed, when any better source gives the figure (`World.reports`, `Estimate.leftOut`,
  `World.leftOut`). The report shows the seller's figure and says it was left out; a contradiction with the rest
  is still listed. No rule that the higher figure is the wrong one was added: it would fit the generator.
- **Verified.** Four new tests (three in `tests/world.test.ts`, one in `tests/session.test.ts`). Three fail on
  the commit before. The estimate with a seller's page beside an ordinary one equals the estimate without it,
  exactly. The whole suite, 429 tests, passes; the type check is clean.
- **A fault in the repair, found reading it back after the benchmark had run.** The left-out figure still helped
  choose the scale the others were read on: a seller's "always booked" (100%) beside a listing's 20% turned the
  share into a plain amount, and the range came out as 17% to 24% in place of 17% to 23%. The scale now comes from
  the pooled figures only, and the left-out figure is placed on it. The fourth test covers this and fails on the
  repair as first written. The benchmark was run again on the final code: the record is the same to the last
  figure, timings aside, so no world of the benchmark met the case.
- **Measured (E9, development seeds, no claim).** Beside a recognised sales page, wins said fell from 11.6 to 8.4
  against 5 seen, and the price used from 1.04 times the truth to 0.95. Overall 49.5 said against 35 seen. Payoff
  per world rose by £13 and £17 as stated and £21 and £21 with the advice followed in two settings (intervals
  clear of zero) and did not move in the third; the plain rule gained more, since it reads the same estimate. The
  generator's recognisable sales pages always overstate, so the gain in pounds was a foregone result.
- **Where the plan was wrong, or not met.** I expected no payoff change clear of zero; four were. I expected the
  202 other forecasts not to move at all; one did, through a question the conversation now asks (seed 94), and
  the result says so and says the change was kept all the same. The plan's standard errors were computed with the
  wrong formula; the result gives the right ones. In the harsh setting the stated 5% to 95% range now holds the
  real payoff 76% of the time, from 78%: worse.
- **Not done.** Sales pages written as forum posts; a pool that asks which of three or more sources can all be
  right; findings that count or go. `bench/by-source.ts` has no test of its own (it is type-checked and its output
  was compared by hand with an independent tabulation).

## 2026-12-12. What a model's call replaces or removes can be put back (repair 10, undo)

Branch `claude/review-and-refine`, pull request #2.

- **The fault.** The permission class for changes inside the workspace said they "can be undone from the log".
  They could not. `write_file` replaced a file and kept nothing of it; `forget`, `withdraw_test_result` and
  `skip_questions` need no words of the person's, and the log kept only the tool's name, with the removal itself
  recorded as the person's own act. Nothing told the person that anything had changed unless the model chose to.
- **The repair.** A file is not replaced without a copy of what was there, kept by its hash in a `versions` folder
  beside the workspace's files, where the file tools cannot reach; a file too large to copy (over 20 MB) is not
  replaced. What a call removes from the profile, the test results or the open questions is found by the host
  comparing before and after, so it is recorded whether or not the tool reports it (`src/harness/changes.ts`).
  Each change is logged as the agent's (`agent.changed`) with what reverses it, and the removal events now name
  the agent, or MCP, in place of the person. The host adds one line to the reply, whatever the model wrote:
  "Changed this turn: replaced the file "plan.md". Say "undo" to reverse it." A file name is shown in quotes, which a
  name cannot hold, and a name with characters that draw nothing is now refused, so the line cannot be made to
  read as more than it says. "undo", as a whole message, reverses
  the latest call without a model: the file goes back (only while it is still as the model left it), the removed
  thing returns as it stood, withdrawn results return with their figures, skipped questions are asked again, and
  the ideas are looked at again when what is known about the person changed. It works after a restart.
- **Verified.** Nine new tests in `tests/harness.test.ts`. Seven were run against the commit before, and all
  seven fail there: six on what that version did, and the one on which messages count as "undo" because the
  function it reads did not exist. Of the other two, one (a damaged kept copy is written again) tests code that
  is new in this change, and one (a file name with hidden characters is refused) was not run against the commit
  before; that version's check has no such rule. The whole suite, 425 tests, passes; the type check is clean. One existing test's stand-in for a session
  (`tests/mcp.test.ts`) gained the new `as` method the MCP server now calls; what it asserts is unchanged.
- **Not verified.** No model has been run against it. What it does not cover is in `docs/LIMITATIONS.md`: additions,
  recorded outcomes, the MCP server, and the `versions` folder never being cleared.

## 2026-12-12. A figure in a model's reply is traced by kind and sign (repair 10, number checking)

Branch `claude/review-and-refine`, pull request #2.

- **The fault.** A figure in a model's reply passed if its digits matched any number the model had been given, or
  that number times or divided by a hundred, rounded to one to three figures. "It earns £420" passed when the
  report said −GBP 420; "£71" and "71%" passed because the report said 71 hours; "£2,000" passed because a source
  was dated 2026; numbers written as words were not read at all.
- **The repair** (`src/harness/grounding.ts`). Every figure is read with its kind (money and its currency, a
  percentage, a length of time, a date, a bare number) and its sign, and is traced only to a figure it could be:
  money to money in the same currency or a bare number, a percentage to a percentage or a decimal share, hours to
  hours or a bare number. Only a share moves by a hundred. A figure given only with a minus sign has to be said
  with one or with a word for losing next to it, and the word belongs to the figure it stands by. Rounding to two
  figures or more is free; to one figure only where the sentence says "about" or the like. Numbers in words are
  read. A date is one thing, not three numbers, and a year is traced to only as itself. What Hunter said in an
  earlier reply is handed to the next with its signs written in, so a loss said in words stays a loss. The model
  is told which fault it made. The calculator gives a share also as a percentage, so that one can be said.
- **Verified.** `tests/harness.test.ts`, six new tests and one extended. On the five-line report the tests use, 19
  of the 45 round amounts from £10 to £900,000 and 19 of the 99 whole percentages passed the earlier check; 1 and 5
  pass now, and each is in the report. On the first 7,000 characters of the demonstration's report: 35 and 43
  before, 3 and 17 now. Of the 22 sentences the new tests refuse, the earlier check refused one. The whole suite
  passes (416 tests).
- **Not verified, and what it cannot do.** No model has been run against it; the replies are scripted. It checks
  figures, not what they are said to be. The words for losing and for rounding are a fixed English list.

## 2026-12-12. An IPv6 address is judged by the IPv4 address it carries (repair 10, security part)

Branch `claude/review-and-refine`, pull request #2.

- **The fault.** The check that keeps fetches away from this machine and the network around it classed several IPv6
  forms of a private IPv4 address as public: `::127.0.0.1` (which a URL parser rewrites to `::7f00:1` before the
  check sees it), `::ffff:0:127.0.0.1`, `2002:7f00:1::` (6to4), `fec0::1` (site-local), Teredo, the discard prefix.
- **The repair.** `addressKind` in `src/net/safe-fetch.ts` first turns a dotted tail into its two groups, then judges
  IPv4-mapped, IPv4-translated, IPv4-compatible, 6to4 and NAT64 addresses by the IPv4 address they carry. An
  IPv4-compatible address is never public, whatever it carries. The rest of `::/8`, the protocol assignments in
  `2001::/23`, the discard prefix and the local-use NAT64 prefix are refused; site-local is private.
- **Verified.** `tests/net.test.ts`: a table of 33 addresses, 21 of which the earlier code classed wrongly (17 of them as public), and five
  written forms of this machine that `safeFetch` refuses without connecting. The table test fails on the commit
  before. Not verified: whether any of these forms reached anything on a real network; no test here could try.

## 2026-12-12. A missing figure gets a test; worth is told from noise (repair 10, first part)

Branch `claude/review-and-refine`, pull request #2.

- **How it was found.** By following the money on the development worlds before changing anything (E8 in
  `docs/EXPERIMENTS.md`). The largest sum the system gave no verdict on was 25 opportunities in 300 with one figure
  missing, 7 of them worth taking.
- **In the product.** An opportunity with one figure nobody gives is no longer "not enough evidence" and nothing
  more: the cheapest planned test that measures the figure is named, no worth is claimed for it, and where one
  money figure is missing the report gives the figure the idea has to beat. A figure the person may know is asked
  of them first, as before. The estimate of what a test or a question is worth is cross-fitted and carries a
  standard error; a test counts as worth running only when its worth less its cost is more than that error, and a
  question is put only when its worth is above the bar and above its own error. The summary and the report's
  headline never call a test with no worth on it "worth running". Verified: `tests/verify.test.ts` (two tests),
  `tests/decision.test.ts` (two), `tests/report.test.ts`, `tests/pipeline.test.ts`, `tests/econ.test.ts`. The
  verify and decision tests fail on the commit before.
- **Speed.** The break-even search made a hunt three times slower. Drawn columns are now kept and handed out as
  copies (`sampleColumn`), and a benchmark world takes 265 ms where it took 548 ms before the repair. The results
  with and without the kept columns are identical. Verified: `tests/econ.test.ts`, and a 12-world run compared
  field by field.
- **What it showed** (E8, development seeds 1 to 150, against the record of E7 on the same worlds). With the advice
  followed to the end the system earned £138 a world more in the usual setting (£8 to £329), from five
  opportunities that got a price from the test and all paid. £8 more in each of the other two settings, both
  intervals including zero. The first verdict did not move. The plain rule, given the same test results, gained
  almost as much: the gain is from naming the test. Close-call tests fell from 41, 32 and 26 to 32, 25 and 23 and
  still mostly end in a no. Questions to the person fell from 1.39, 1.41 and 1.33 a world to 1.25, 1.36 and 1.24.
- **Not verified, and said so in E8.** That a test for a missing figure returns a figure: the benchmark's person
  always finds one. Why the system expects more winners than it gets (52 against 35): the suspected cause is how
  sources that disagree are pooled, and that is the next repair.
- The whole suite: 409 tests, `npm test` exit 0, type check clean.

## 2026-12-12. Pages describe a market; a usual range can be wrong too (repair 8)

Branch `claude/review-and-refine`, pull request #2.

- **In the product.** Three faults the critique reproduced (3.3) are gone. A figure found on pages is an estimate
  of the market's figure; the person's own figure gets a spread around it that no number of pages narrows, and the
  wider range keeps the market's mean. A usual range and the pages are weighed as three cases (both right, the
  pages right and the usual range not about this market, the pages wrong) by what kind of sources the pages are and
  how many independent ones agree. The range kept is that of "one of these cases", so when the two cannot both be
  right it reaches both, and the report says in a sentence what each says and what chance the pages were given.
  One forum post at 20% against a usual 2% now gives 0.6% to 19%, marked as a conflict; it used to give 13% and say
  nothing. A template can say an input is the same for everyone (a posted price is). Verified:
  `tests/pool.test.ts` (six tests), `tests/genome.test.ts`, `tests/world.test.ts` (how far a set of sources is
  believed), `tests/report.test.ts` and `tests/web.test.ts` (the sentence a person reads), `tests/pipeline.test.ts`.
  Six of the new tests fail on the commit before, as they should.
- **A verdict that changed, and why.** The demonstration's bookkeeper at £28 an hour used to be told no. The
  market's price does not pay at that rate, but their own price may lie above it and asking five buyers is cheap,
  so the answer is now "test first: ask five buyers what they pay". The test in `tests/pipeline.test.ts` says so.
- **In the benchmark.** The record keeps each policy's payoff in each world, and `bench --compare` puts two runs on
  the same seeds side by side as pairs. Verified: `tests/bench.test.ts`.
- **What it showed** (E7 in `docs/EXPERIMENTS.md`, development seeds 1 to 150, the commit before against this one
  on the same worlds). Where people differ from the market, a range taken from pages held the truth 51% of the time
  before and 83% now, against the 80% it claims. Where they do not differ it is now too wide (94%). Forecasts of
  losing money improved in all three settings. The money did not move: £17 more, £14 less and £9 less a world at
  the first verdict, no interval excluding zero; £5, £33 and £11 less with the advice followed, the middle one
  just excluding zero. The system asks for a test on about 20 more opportunities in 300, and outside the setting
  where people really differ those tests only cost money.
- **Not verified, and said so in E7.** The weighing of pages against a usual range: an ablation showed the
  benchmark never exercises it, so it stands on hand-built cases alone. The size of the allowance: I chose it
  knowing how the benchmark's people differ from its markets. That the plain rule fell is the repair's doing and
  not a gain for the system.
- The whole suite: 403 tests, `npm test` exit 0, type check clean.

## 2026-12-12. A seller's figure is set aside, and the test that replaces it is named (repair 7)

Branch `claude/review-and-refine`, pull request #2.

- **In the product.** An opportunity whose price only a sales page printed used to stop as "not enough evidence",
  with nothing the person could do about it. Now a figure that only someone with something to sell gives is no
  part of the estimate. A share keeps its usual range. A price has none, so: the idea is dropped if it does not
  pay even on the seller's own figure, or if measuring the real figure would cost more than the claim is worth;
  otherwise the verdict is "test first" and names the cheapest test that measures the price. The person's own
  reading ("test result: £120 a day") then becomes the estimate and the seller's figure plays no part. The report
  and the page show the set-aside figure with its source, marked as no part of the estimate. Verified:
  `tests/verify.test.ts` (five tests: set aside and the test named; dropped when even the claim does not pay or
  the test costs more than the claim; the person's measurement decides; one independent source beside a seller's
  page; a seller's share moves no number), `tests/tested.test.ts` (a first result becomes the belief; a count of
  yes and no cannot price anything), `tests/session.test.ts` (a whole conversation from a sales page to a measured
  price and back), `tests/web.test.ts`. The old test of the stopping rule fails on this version, as it should.
- **In the benchmark.** The plain rule keeps reading every page at its stated reliability. Verified:
  `tests/bench.test.ts` (two worlds from the development range: one where the real price is good and the person
  ends up ahead, one where it is not and the test saves the loss the plain rule takes).
- **What it showed** (E6 in `docs/EXPERIMENTS.md`, development seeds 1 to 150). With its advice followed to the
  end the system earned £636, £1,682 and £30 a world (E5: £548, £1,087, −£1). Against the plain rule that is +£76
  (33 to 123), +£54 (−63 to 189) and +£84 (46 to 127); the £540 deficit where people differ from the market is
  gone on these seeds. On the opportunities a seller alone had priced, one reading of the real price was enough
  to tell good from bad: +£92, +£599 and +£36 a world after test costs. Stopped at its first verdict the system
  earned what it did before. Development seeds support no claim; the confirmation run on fresh seeds comes after
  repairs 8 and 9.
- **Not verified.** That a real test of a price is as informative as the benchmark's; a seller who understates;
  a sales page written as a customer's post, which still gets through (3 of 15 in E6); the page in a real browser.
- The whole suite: 392 tests, `npm test` exit 0, type check clean.

## 2026-12-12. A test followed through (repair 6)

Branch `claude/review-and-refine`, pull request #2.

- **In the product.** A verdict of "test first" used to be the end: nothing could take in what the test showed.
  Now a result ("test result: 4 of 30", "test on 2: £60") is kept with the person's answers and updates the figure
  the test measured by Bayes' rule, each time the opportunity is assessed. A figure counts as tested, and is then
  treated like a measured one (not stressed, not asked about, no single-source finding), only when the result is at
  least the test the plan describes; a smaller result moves the estimate and the test is offered again as a
  further round. A result can be withdrawn ("forget the test on 2"). The report says what to tell it afterwards.
  The same through the server (`POST /api/tests`), the MCP server and the agent's tools. Verified:
  `tests/tested.test.ts` (nine tests, among them the exact beta-binomial and lognormal answers and a result the
  belief rules out), and tests in `session`, `server`, `mcp`, `harness` and `web`; one session test walks a person
  from "test first" through a good result to a different verdict and through a bad one to a rejection.
- **In the benchmark.** Two arms: the system's advice taken to the end (the person in the world runs each named
  test, pays for it in cash and hours, reports it, and the system decides again, up to three tests), and the plain
  rule after the same tests. Verified: `tests/bench.test.ts` (a test in the world is an unbiased sample with the
  world's own error; the followed arm pays for its tests and leaves the unfollowed arm untouched).
- **What it showed** (E5 in `docs/EXPERIMENTS.md`, development seeds 1 to 150). Following earned £38, £114 and
  −£10 a world more than stopping at the first verdict; no interval excludes zero. Tests asked for want of a
  second source paid for themselves (+£47 and +£117 a world in two settings). Tests asked on a close call mostly
  bought a "no" and cost more than they returned, which gives repair 10 a number. The deficit against the plain
  rule where people differ from the market is £540 a world followed against £655 unfollowed: still there, and
  still where E3 put it, in opportunities stopped over a sales-only price (repair 7, next).
- **Not verified.** That real people would run the tests as described or report them straight; the page in a real
  browser (none is available here).

## 2026-12-12. A trial shows a sample (repair 5), and the benchmark's second truth

Branch `claude/review-and-refine`, pull request #2.

- **In the product.** A stage's gate used to read the true value of every input, as if two months of trying told a
  person their long-run figures exactly. Now each template says how well its trial reads each input (so many
  tries, or a figure with a relative error); the gate is judged on a sample blended with what was believed, and
  looked at again after two, four and eight times the stage's length. The person's own figures are taken as known.
  Good things are now sometimes dropped and bad ones sometimes kept, and every range, stake and forecast carries
  that. Verified: `tests/econ.test.ts` (six tests, three of them shown to fail on the earlier simulator; one checks
  the share stopped against the exact beta-binomial figure), `tests/genome.test.ts`, `tests/pipeline.test.ts`.
- **In the benchmark.** A second account of the truth (`--truth 2`, the default): the person in the world stops on
  a noisy sample read at face value, with a noise level per world that the system never sees. The first account
  stays runnable (`--truth 1`). Verified: `tests/bench.test.ts`.
- **What it showed** (E4 in `docs/EXPERIMENTS.md`, development seeds 1 to 150). The ranking did not move: the plain
  rule still earns more than the system where people differ from the market (£655 a world, interval excludes
  zero). A noisy trial costs through the good things it drops, not through wrong starts kept alive. The critique's
  suspicion that all-seeing trials explained the plain rule's lead is not borne out at this level of noise. The
  deficit is in the two branches E3 named, which repairs 6 and 7 address.
- **A fault found on the way.** The command line dropped the value of `--truth`; two runs that should have differed
  were identical, which is how it showed. Fixed, with a test; the run was repeated.
- **Not asked any more, and should be:** the demonstration's person at £35 an hour is no longer asked how long a
  bookkeeping job takes them (`docs/LIMITATIONS.md`). Left for repair 10, where the estimate itself is reworked.

## 2026-12-11. Repairs from the critique

Branch `claude/review-and-refine`, pull request #2. Each repair has a test that fails on the first version.

- **An approval shows the whole request or is not asked.** The approval builds its own text from the call's
  arguments, every character, with hidden characters spelled out; past 4,000 characters the call is refused and the
  model is told why. A tool supplies one line saying what it would do and nothing else. Verified: `tests/harness.test.ts`,
  `tests/mcp.test.ts`, `tests/web.test.ts`.
- **What the person says about themselves.** A figure is their money to use only when the clause says they hold it; a
  thing is theirs only when it was not sold, lost or rented from someone; a trade is theirs only when the clause is
  about them and does not deny it. Only a short message that asks for it removes anything from the profile.
  Verified: `tests/profile.test.ts` (27 sentences, each wrong before), `tests/session.test.ts`.
- **Forecasts keep their identity.** A forecast belongs to an event: the kind of opportunity, its title and the
  question. Two opportunities of one kind no longer overwrite each other. A different number on a later assessment is
  a revision; the earlier forecast stays on the record. An outcome settles the event once, nothing said after it is
  a forecast, and the event is scored once. Logs written by the first version are read as they are. Verified:
  `tests/learn.test.ts`.
- **A page's sentence is read as a yes or a no only when it states one.** Before, "Ministers are debating whether
  the rule should become mandatory", "Will it ever take effect?" and "If it takes effect, traders would need new
  software" each counted as a page saying the rule is in force, and "firms that have not prepared face fines"
  turned a yes into a no. Now the word has to stand in a plain statement about the subject; a question, a
  condition, a plan, a wish or a possibility is left unread; a denial counts only just before the word it
  denies; a question can name the setting it is asked about, so a camera "prohibited in checked baggage" says
  nothing about rental platforms. A yes-or-no claim now ages with a half-life of a year, so a page from three
  years ago no longer outweighs last week's. No world of the benchmark writes a yes-or-no page: a rerun on dev seeds 1 to 150 matched the
  record line for line, apart from the time per world.

## 2026-12-11. Critique of the first run

Branch `claude/review-and-refine`, pull request #2, stacked on #1.

- `docs/CRITIQUE.md`: the first version reviewed against the brief by the author and by an independent reviewer who
  was not given the author's conclusions. Every finding marked "reproduced" there was run again before it was written
  down. Its last section tracks which findings are fixed.
- The verdict rule labels which of its branches decided (`Assessment.cause`); the benchmark reports, per branch,
  where the plain rule went ahead and the system did not. Verified: the development run with the label equals E1 in
  every other number (`bench/records/track-a-dev-by-rule-seeds-1-150.txt`), so no decision changed; tests in
  `tests/verify.test.ts` and `tests/bench.test.ts`.
- Nothing else in the product changed in this entry. The fixes follow, each with a test that fails on the first
  version, in the order given in `docs/CRITIQUE.md`, section 8.

## 2026-12-11. First run: the vertical slice, end to end

**Read `docs/CRITIQUE.md` beside this entry.** Several things described below as working have faults found after it
was written: the reader records misreadings as confirmed, yes-or-no evidence is read by nearby words, forecasts made
on one day can overwrite each other, and the approval card can hide part of what is approved.

Branch `claude/vertical-slice`, pull request #1. 349 tests pass (`npm test`), the type check is clean
(`npm run check`), and CI runs both on Node 22 and 24, on Linux and Windows.

**The path that runs.** A person's own words → what they have (profile) → candidate opportunities → evidence from
pages → adversarial checks → seeded simulation → a verdict for each, a staged portfolio or the plain statement that
nothing clears the bar → the questions worth asking → forecasts on record.
Try it: `npm run hunter -- demo`. Nothing to configure, no model, no network.

**Kernel (no model, no network; everything numeric is seeded).**

| Module | What is there |
| --- | --- |
| `src/core` | seeded random numbers, hashing, stable JSON, special functions |
| `src/store` | append-only, hash-chained event log; replay as of any time; `hunter verify-log` |
| `src/econ` | a small safe expression language, distributions, staged Monte Carlo over a genome's cash flows, net present value with the person's own hours priced in, sensitivity |
| `src/decision` | certainty equivalent under CRRA utility, CVaR, dominance, the value of information (EVPI, per-input EVPPI, the value of a concrete test) |
| `src/world` | claims with time and status, sources with origins, pooling by independent origin, contradictions |
| `src/genome` | the Opportunity Genome: six templates, validate, compare, fit to a person, ground in evidence, vary a lever, join two plans |
| `src/profile` | resources read from the person's own words, each confirmed or inferred; decision inputs with their status |
| `src/research` | questions from what a genome needs, retrieval over a folder of documents, answer extraction, a host-side check that each quote and number is on the page |
| `src/verify` | the audit battery, an evidence bar that rises with the stake, typed verdicts |
| `src/discover` | candidates from resources, signals, price gaps and combinations |
| `src/learn` | forecast registry, Brier and log scores, calibration, lessons from results (ADR 0013) |
| `src/pipeline` | `hunt()`: the whole path, with answers the person gave carried from turn to turn |
| `src/report` | 14 typed blocks and a Markdown report |
| `src/session` | the conversation: turns, questions and answers, confirmations, corrections |

**Harness.**

| Part | What is there |
| --- | --- |
| `src/harness` | a tool-calling loop; 15 tools, each with a declared effect class; permissions with a floor that can only be tightened; approvals bound to the hash of the exact request; a check that every figure in a reply came from a tool |
| `src/model` | providers for OpenAI-compatible servers (local ones included) and Anthropic, streamed, with retries; a text fallback for servers without tool calls; a scripted provider for tests. No model is required |
| `src/server` | the workspace on this machine only, with a token made at each start, a JSON API and server-sent events |
| `web/` | the browser workspace: conversation, live steps, a card for each of the 14 block types, approvals, forecasts. No build step |
| `src/mcp` | Morph Hunter as a tool server for other agents (stdio, 11 tools), and a client for tool servers the person lists in `mcp.json` |
| `src/net` | a guarded fetch, a live web source that searches through a service the person set up, robots rules, politeness, a page cache |
| `src/cli` | `hunter demo`, `chat`, `hunt`, `forecasts`, `resolve`, `verify-log`, `serve`, `mcp`, `bench` |

**Benchmark.** Track A (`bench/`): generated worlds with a known truth, six rivals, three settings. The results are in
`docs/EXPERIMENTS.md` (E1 on 150 development worlds, E2 on 300 held-out worlds, each in three settings). In short, on
generated worlds: the system halves the number of money-losing go-aheads and is hard to fool with a sales page, but
its rule for going ahead earns less than "go ahead when the simulated average is positive" in two settings of three
(£229 and £847 a world less on held-out seeds) and more only where the world is harsher than the usual ranges (£95
more). Weighting sources showed no gain in payoff. The opportunities it gives up sit in the two verdicts that end in
"test this first" and "not enough evidence", which nothing can yet follow through. That is the first thing to fix
(`docs/NEXT_ACTIONS.md`).

**Checked, and how.**

- Every module above has tests. `tests/protected.test.ts` holds the rules that must not drift: the permission floor,
  that the kernel imports nothing of models, permissions or the network, which environment variables the product may
  read, where the network may be reached from, and that another program is started from one place only.
- The server, the MCP server and client, the providers and the web source are tested against local stand-ins started
  inside the tests.
- The browser page is tested with a fake DOM in Node.

**Not checked.** `docs/LIMITATIONS.md` has the full list. The four that matter most:

- No real language model, no real web search and no outside MCP server has been used with it. Everything was tested
  against stand-ins.
- The page has not been opened in a real browser.
- Nothing has been compared with a real outcome. The benchmark is generated, and its truth follows the system's own
  formulas.
- The general-purpose harness is thin: no browser or computer use, no code execution, no scheduled or parallel work,
  no documents or spreadsheets as outputs, no plugin or skill system, no multi-agent work.

## 2026-12-11. Foundations
- Private repository created by the owner; first push.
- Research ledger: four files, about 125 entries (`docs/RESEARCH_LEDGER.md`).
- Vision, architecture, twelve decision records, roadmap, security notes, limitations.
- No code yet. Nothing is verified because nothing runs.
