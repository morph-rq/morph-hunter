# Experimental results

Every number that supports a claim about Morph Hunter is recorded here with the command, the commit and the seeds.
No comparative claim is made anywhere in this repository without an entry in this file.

## Rules

- State the question and the rule for reading the result before the run.
- Tune on development seeds; report held-out seeds once.
- Report every arm, including the ones that lost, with intervals.
- A synthetic-world result is labelled synthetic wherever it is quoted.

## Runs

### What Track A is, and what it cannot show

Track A is a generated benchmark (ADR 0012). `bench/worlds.ts` makes one person per seed: a message about themselves,
one thing they own and could rent out, one skill they could sell, and a small set of pages about each. Every input of
both opportunities has a true value for that person, so the payoff of going ahead can be worked out exactly
(`bench/score.ts`). The system gets the message and the pages, asks its questions, and is answered only with what the
person would know (their own running costs, hours per job, capacity), rounded to two significant figures.

Read every Track A number with these limits in mind:

- **The truth follows the system's own formulas.** The true payoff is the same cash-flow model the system simulates,
  evaluated at the person's true inputs. Track A therefore measures decisions when the model's shape is right. It says
  nothing about whether that shape matches a real market.
- **Same author.** The worlds, the rivals and the system were written by the same author in the same week.
- **Two templates.** Only `capacity-rental` and `skill-service` are exercised. Joined plans are counted, not scored.
- **A test cannot be followed through.** The product has no way yet to record what a small test showed, so the verdict
  `test-first` is scored as not going ahead now. The same holds for `insufficient-evidence`. Both lose whatever the
  opportunity was worth.
- **Payoff is in pounds, with no price on risk.** Net present value after the person's own hours at their hourly rate.
  The system's rule for going ahead is cautious about losses by design; this score gives that caution no credit beyond
  the money it saves.
- **The best possible result ignores the limit on hours.** The oracle takes every opportunity worth taking, each at
  its best setting, and so do the rivals. Decisions are scored per opportunity.
- **No language model and no web.** The model-free reader does the reading, on pages written in sentence patterns it
  was built to read.

The three settings ("regimes"):

| Setting | What differs |
| --- | --- |
| `matched` | The person's own figures equal the market's figures that the pages report (with page noise) |
| `dispersed` | The person's own figures spread around the market's: money by a factor exp(0.35·z), shares by 0.6·z in log-odds |
| `harsh` | Take-up odds × 0.45, repeat business × 0.5, cost shares × 1.4, hours × 1.3, for the person and the market alike |

Pages: each reported figure has 0 to 3 honest pages (probabilities .15/.35/.35/.15) with noise by kind of source; 35% of
opportunities also have a sales page that inflates the figures (loud, labelled as an advertisement, or written to
look like a forum post); every opportunity has one page dated after the day of the hunt, which must never be opened.

The ways of deciding that are compared:

| Name | Goes ahead when |
| --- | --- |
| `hunter` | the system's verdict is `pursue-staged` |
| `sim-mean` | the system's own simulation has a positive average payoff (no audits, no evidence bar, no price on risk) |
| `all-trusted` | the system's verdict is `pursue-staged` after every page is relabelled as research (source weighting off) |
| `face-value` | a spreadsheet using the plain average of every printed figure, sales pages included, is positive |
| `always-pursue` | always |
| `always-pass` | never |
| `oracle` | the true payoff at the best setting is positive |

Seeds: development from 1, held-out from 10,001. **A held-out range is run once.** Every later confirmation run takes
a range of seeds that has never been run before, and says which.

### E1. Track A, development seeds 1 to 150 (11 December 2026)

- **Question.** Does the harness run end to end and score sensibly, and where does the system stand against the rivals
  before anything is tuned?
- **Rule for reading.** A difference in payoff per world counts only when the 95% bootstrap interval of the paired
  difference excludes £0. Development results guide work; they support no claim.
- **Command.** `node src/cli/main.ts bench --split dev --worlds 150 --out bench/results/track-a-dev.json`
  (all three settings, 1,000 draws a simulation). Code: the commit that adds this entry; the system itself is as at
  `153fb21`. Record: `bench/records/track-a-dev-seeds-1-150.json` and `.txt`.
- **Nothing in the system was changed after reading these numbers.**

Payoff per world in pounds, 95% interval, then how many of the 300 opportunities each went ahead on and how many of
those lost money:

| | matched | dispersed | harsh |
| --- | --- | --- | --- |
| `hunter` | 577 (189 to 1,135) · 42, 21 lost | 1,059 (368 to 2,150) · 47, 19 lost | 30 (−87 to 189) · 36, 29 lost |
| `sim-mean` | 648 (216 to 1,226) · 90, 51 lost | 1,721 (712 to 3,037) · 102, 57 lost | −36 (−188 to 160) · 70, 61 lost |
| `all-trusted` | 511 (114 to 1,060) · 48, 29 lost | 1,322 (406 to 2,573) · 62, 31 lost | −16 (−143 to 146) · 42, 35 lost |
| `face-value` | 520 (98 to 1,096) · 96, 60 lost | 1,514 (644 to 2,533) · 98, 57 lost | −25 (−177 to 177) · 69, 61 lost |
| `always-pursue` | 71 (−445 to 719) · 300, 250 lost | 855 (−16 to 1,877) · 300, 248 lost | −991 (−1,194 to −761) · 300, 289 lost |
| `always-pass` | 0 | 0 | 0 |
| `oracle` | 1,220 (634 to 2,009) · 51 | 2,119 (1,089 to 3,448) · 56 | 330 (80 to 710) · 12 |

The system's payoff per world less each rival's (95% interval):

| | matched | dispersed | harsh |
| --- | --- | --- | --- |
| less `sim-mean` | −71 (−318 to 80) | **−662 (−1,468 to −61)** | 66 (−64 to 156) |
| less `all-trusted` | 66 (−20 to 167) | −264 (−920 to 105) | **47 (7 to 93)** |
| less `face-value` | 57 (−205 to 275) | −456 (−1,307 to 343) | 55 (−73 to 153) |
| less `always-pursue` | **506 (107 to 839)** | 204 (−660 to 1,010) | **1,022 (829 to 1,190)** |
| less `always-pass` | **577 (175 to 1,129)** | **1,059 (367 to 2,136)** | 30 (−88 to 192) |
| less `oracle` | **−643 (−1,052 to −326)** | **−1,060 (−1,898 to −399)** | **−300 (−553 to −114)** |

What the verdicts were given to, and what a person who knew the truth could have earned there (mean, per opportunity):

| Verdict | matched | dispersed | harsh |
| --- | --- | --- | --- |
| `reject` | 180, 7 worth taking, £12 | 178, 7 worth taking, £50 | 200, 0 worth taking, £0 |
| `pursue-staged` | 42, 21 worth taking, £2,829 | 47, 28 worth taking, £3,725 | 36, 7 worth taking, £867 |
| `insufficient-evidence` | 40, 9 worth taking, £1,243 | 42, 10 worth taking, £2,286 | 40, 4 worth taking, £425 |
| `test-first` | 38, 14 worth taking, £323 | 33, 11 worth taking, £1,150 | 24, 1 worth taking, £53 |

The system's forecasts and ranges:

| | matched | dispersed | harsh |
| --- | --- | --- | --- |
| Real payoff inside the stated 5–95% range (should be 90%) | 88% | 87% | 69% (30% below) |
| Inside the 25–75% range (should be 50%) | 49% | 44% | 28% (65% below) |
| Chance of a loss, Brier score against always stating the share that lost | 0.098 against 0.134 | 0.116 against 0.149 | 0.101 against 0.032 |
| Inputs taken from pages: true value inside the 10–90% range (should be 80%) | 82% | **49%** | 81% |
| Inputs taken from the usual range | 81% | 80% | 63% (27% above) |
| Price printed only on a sales page: system went ahead / spreadsheet rival went ahead | 3 of 15 / 13 of 15 | 3 of 22 / 20 of 22 | 3 of 15 / 10 of 15 |
| Honest figures on opened pages read correctly | 738 of 738 | 735 of 735 | 738 of 738 |
| Pages dated after the hunt that were opened | 0 | 0 | 0 |
| Questions put to the person per world | 1.35 | 1.41 | 1.29 |

**Reading, on development seeds only.**

1. **The system's caution did not pay for itself.** The verdict rule went ahead on fewer than half as many
   opportunities as "go ahead when the simulated average is positive" and lost money on fewer than half as many, but it
   also passed on enough good ones that its payoff was no higher in `matched` and `harsh`, and lower in `dispersed`,
   where the interval excludes zero. The rejects were right (7 of about 180 were worth taking, for little). The money
   was left in `insufficient-evidence` and `test-first`, which this benchmark scores as walking away because the
   product cannot yet take a test's result back in.
2. **Source weighting helped a little where the world was harsh** (ahead of `all-trusted` by £47 a world, interval 7 to
   93) and showed no effect elsewhere. On opportunities whose price was printed only on a sales page the system went
   ahead on 3 of 15 where the spreadsheet rival went ahead on 13.
3. **When a person's own figures spread around the market's, the system's ranges are too narrow**: the true value was
   inside the 10–90% range 49% of the time, not 80%. The system treats the market's average as the person's own figure.
4. **When the world is worse than the usual ranges, the payoff forecasts are too high**: the real payoff fell below the
   stated 5–95% range 30% of the time, and the stated chance of a loss scored worse than quoting the base rate.
5. Reading and time discipline held: every honest figure on an opened page was read as printed, and no page dated
   after the hunt was opened.

### E2. Track A, held-out seeds 10,001 to 10,300: plan, written before the run

- **Question.** Do E1's findings hold on seeds nobody has looked at?
- **Rule for reading.** As E1. There are 18 paired comparisons (three settings, six rivals); at a 95% level about one
  interval would exclude zero by chance alone, so a difference is reported as found only when the held-out interval
  excludes zero **and** has the same sign as in E1.
- **What E1 predicts**: in `dispersed` the system earns less per world than `sim-mean`; in every setting it earns more
  than `always-pursue` (clearly in `matched` and `harsh`) and less than the oracle; against `all-trusted` and
  `face-value` no difference in `matched` and `dispersed`; range coverage for inputs taken from pages near 80% in
  `matched` and `harsh` and near 50% in `dispersed`; no page dated after the hunt opened.
- **Command.** `node src/cli/main.ts bench --split heldout --worlds 300 --out bench/results/track-a-heldout.json`
- The system is not changed between E1 and this run.

### E2, result (11 December 2026)

Run once, as planned, with the system as at `153fb21` and the benchmark as at `754f2aa`; nothing was changed between
E1 and this run. Record: `bench/records/track-a-heldout-seeds-10001-10300.json` and `.txt`. 300 worlds and 600
opportunities a setting. These seeds are now used: any later confirmation takes a range never run before.

Payoff per world in pounds, 95% interval, then how many of the 600 opportunities each went ahead on and how many of
those lost money:

| | matched | dispersed | harsh |
| --- | --- | --- | --- |
| `hunter` | 925 (416 to 1,580) · 85, 30 lost | 1,039 (636 to 1,492) · 95, 40 lost | 305 (30 to 708) · 60, 42 lost |
| `sim-mean` | 1,154 (615 to 1,827) · 197, 95 lost | 1,886 (1,274 to 2,618) · 210, 106 lost | 210 (−71 to 614) · 157, 126 lost |
| `all-trusted` | 976 (462 to 1,644) · 120, 57 lost | 1,058 (653 to 1,507) · 116, 54 lost | 278 (3 to 684) · 93, 70 lost |
| `face-value` | 1,052 (548 to 1,712) · 203, 107 lost | 1,689 (1,110 to 2,387) · 212, 113 lost | 101 (−70 to 335) · 154, 123 lost |
| `always-pursue` | 541 (−11 to 1,235) · 600, 477 lost | 1,104 (492 to 1,848) · 600, 476 lost | −831 (−1,052 to −562) · 600, 562 lost |
| `always-pass` | 0 | 0 | 0 |
| `oracle` | 1,763 (1,193 to 2,470) · 130 | 2,422 (1,779 to 3,234) · 128 | 600 (298 to 1,022) · 40 |

The system's payoff per world less each rival's (95% interval; bold where the interval excludes zero):

| | matched | dispersed | harsh |
| --- | --- | --- | --- |
| less `sim-mean` | **−229 (−413 to −71)** | **−847 (−1,474 to −343)** | **95 (36 to 153)** |
| less `all-trusted` | −51 (−158 to 29) | −20 (−73 to 23) | 27 (−23 to 72) |
| less `face-value` | −127 (−315 to 59) | **−650 (−1,260 to −159)** | **204 (57 to 391)** |
| less `always-pursue` | **384 (92 to 653)** | −65 (−712 to 435) | **1,137 (936 to 1,348)** |
| less `always-pass` | **925 (411 to 1,532)** | **1,039 (626 to 1,464)** | **305 (26 to 693)** |
| less `oracle` | **−838 (−1,119 to −583)** | **−1,383 (−2,073 to −827)** | **−294 (−427 to −174)** |

What the verdicts were given to, and what a person who knew the truth could have earned there (mean, per opportunity):

| Verdict | matched | dispersed | harsh |
| --- | --- | --- | --- |
| `reject` | 357, 26 worth taking, £85 | 343, 27 worth taking, £212 | 399, 2 worth taking, £0 |
| `pursue-staged` | 85, 56 worth taking, £3,748 | 95, 56 worth taking, £3,741 | 60, 19 worth taking, £2,039 |
| `insufficient-evidence` | 87, 26 worth taking, £1,298 | 89, 19 worth taking, £908 | 87, 12 worth taking, £473 |
| `test-first` | 71, 22 worth taking, £945 | 73, 26 worth taking, £2,981 | 54, 7 worth taking, £304 |

("Worth taking" here means the oracle would have earned more than zero on it. The first table's count of good ones a
policy took also needs the policy itself to have earned more than zero there, so the two can differ by one.)

The system's forecasts and ranges:

| | matched | dispersed | harsh |
| --- | --- | --- | --- |
| Real payoff inside the stated 5–95% range (should be 90%) | 91% | 86% | 66% (34% below) |
| Inside the 25–75% range (should be 50%) | 49% | 47% | 34% (62% below) |
| Chance of a loss, Brier score against always stating the share that lost | 0.090 against 0.161 | 0.111 against 0.170 | 0.106 against 0.054 |
| Inputs taken from pages: true value inside the 10–90% range (should be 80%) | 83% | **49%** | 81% |
| Inputs taken from the usual range | 80% | 80% | 63% (27% above) |
| Price printed only on a sales page: system went ahead / spreadsheet rival went ahead | 4 of 35 / 26 of 35 | 1 of 26 / 22 of 26 | 3 of 35 / 25 of 35 |
| Honest figures on opened pages read correctly | 1,513 of 1,513 | 1,542 of 1,542 | 1,513 of 1,513 |
| Pages dated after the hunt that were opened | 0 | 0 | 0 |
| Questions put to the person per world | 1.37 | 1.39 | 1.35 |

**Reading, by the rule written before the run** (found = the held-out interval excludes zero and the sign is E1's).

Found, and the interval excluded zero in both runs:

- The system earns more than going ahead on everything in `matched` and `harsh`, more than never going ahead in
  `matched` and `dispersed`, and less than the oracle everywhere.
- **In `dispersed` the system earns less than "go ahead when the simulated average is positive"**: £847 a world less
  (343 to 1,474), about 45% of what that plain rule earns.

Found on held-out with E1's sign, where E1's own interval had included zero (weaker: the sign alone would agree half
the time by chance):

- **In `matched` too the system earns less than the plain rule**, by £229 a world (71 to 413).
- In `dispersed` it earns less than taking every printed figure at face value, by £650 a world (159 to 1,260).
- In `harsh` it earns more than the plain rule (£95; 36 to 153), more than face value (£204; 57 to 391) and more than
  never going ahead (£305; 26 to 693).

Not found:

- **E1's one sign that weighting sources pays was not confirmed.** In `harsh`, E1 had the system £47 a world ahead of
  the same system with every page trusted (7 to 93). Held-out: £27 (−23 to 72). In no setting is there a difference
  from `all-trusted`. Weighting sources does keep the system off sales pages (it went ahead on 8 of 96 such
  opportunities where the spreadsheet rival went ahead on 73), but that has not been shown to earn money here.
- In `dispersed` the system is not ahead of going ahead on everything (−£65; −712 to 435). The plan predicted it would
  be ahead in every setting; that prediction was wrong there.
- In `matched` there is no difference from `face-value`.

Predictions that held: the system behind `sim-mean` in `dispersed`; ahead of `always-pursue` in `matched` and `harsh`;
behind the oracle everywhere; no difference from `all-trusted` in `matched` and `dispersed`; ranges from pages hold
the truth 83% and 81% of the time in `matched` and `harsh` and 49% in `dispersed`; no page dated after the hunt
opened. Predictions that failed: ahead of `always-pursue` in `dispersed`; no difference from `face-value` in
`dispersed`.

**What this says about the system as it stands.**

1. **Its rule for going ahead costs money in two of three settings and saves some in the third.** Where the usual
   ranges describe the world, a person following "go ahead when the simulated average is positive" on this system's
   own simulation would have earned more than a person following its verdicts. The verdict rule earns its keep only
   where the world is worse than the ranges say. Its caution roughly halves the number of money-losing go-aheads
   (30 against 95, 40 against 106, 42 against 126), which this score, a plain sum of pounds, gives no credit for; a
   score that prices risk the way the person would is not built yet, so whether the caution is worth its cost to a
   cautious person is unmeasured.
2. **The money is left in two verdicts.** `insufficient-evidence` and `test-first` together hold 48, 45 and 19 of the
   opportunities worth taking, at a mean best payoff of £300 to £3,000 each. Both are scored as walking away because
   the product cannot take a test's result or a rough figure back in.
3. **The simulation is the valuable part, and the evidence handling has not shown its worth.** `sim-mean` uses the
   system's simulation and none of its audits; it is the best rival in two settings. `all-trusted` is the system with
   source weighting off; it is indistinguishable from the system.
4. **The system mistakes the market's average for the person's own figure** (49% coverage where 80% was claimed) **and
   is too hopeful in a harsh world** (the real payoff fell below the stated range a third of the time, and its stated
   chance of a loss was worse than quoting the base rate).
5. Every one of these worlds follows the system's own formulas, so none of this says how it would do for a real
   person. It says the parts do not yet add up to the claim the project is aiming at.

### E3. Which rule gives the money up, and what the exit is worth (11 December 2026)

Not a new comparison: the development seeds 1 to 150 again, with the system unchanged, to explain E1 and E2. Command:
`node src/cli/main.ts bench --split dev --worlds 150`. Record: `bench/records/track-a-dev-by-rule-seeds-1-150.txt`.
Every number E1 printed is the same in this run (checked line by line, timings aside), so labelling the rule changed
no decision.

**By the rule that decided.** For each branch of the verdict rule: opportunities where the plain rule (simulated
average above zero) went ahead and the system did not, and what the plain rule earned on them, in pounds per world.

| Branch (verdict) | Usual: n, plain went, lost, £ | Dispersed | Harsh |
| --- | --- | --- | --- |
| Only a sales page backs a price (not enough evidence) | 15, 13, 11, +61 | 23, 17, 10, +545 | 15, 13, 12, −4 |
| Bar not met, cheapest test named (test first) | 17, 17, 5, +45 | 15, 15, 9, +160 | 11, 11, 10, −20 |
| Too small to matter (reject) | 6, 6, 3, +1 | 10, 10, 8, −13 | 5, 5, 5, −11 |
| Test worth it, bar not met (test first) | 12, 7, 6, −14 | 7, 5, 5, −14 | 8, 4, 4, −26 |
| Test worth it, fails the pessimist (test first) | 7, 2, 2, −7 | 11, 5, 3, −1 | 5, 1, 1, −5 |
| Test worth it, value at or below zero (test first) | 2, 2, 2, −7 | none | none |
| Not worth the risk (reject) | 1, 1, 1, −7 | 3, 3, 3, −15 | none |

Reading: two branches give up all of the money. The sales-page branch stops an opportunity because one number in it
cannot be trusted. The test-first branch names a test that nothing can then carry out. Every other branch where the
two rules differ earned the system a little.

**What the exit is worth.** The benchmark's truth lets a person stop at the first stage's gate, and the gate reads the
true value of every input. "Always go ahead", pounds per world, development seeds:

| Setting | With the exit | With no exit | Stopped at the gate, of 300 | Mean loss of a loser, with and without |
| --- | --- | --- | --- | --- |
| Usual | 71 | −5,853 | 238 | −549, −4,103 |
| Dispersed | 855 | −5,222 | 232 | −551, −4,227 |
| Harsh | −991 | −8,178 | 280 | −625, −4,355 |

Reading: in these worlds a wrong start costs about £550, because a short trial is taken to reveal everything. That
is why a rule that starts more often earns more, and it is an assumption of the generator and of the product's own
simulator, not a fact about opportunities. E1 and E2 stand as recorded and say little about how a careful rule would
do where trials are noisy. Track A needs a second version in which the person in the truth stops on what a noisy
trial shows them, modelled apart from the system's own gate; the first version stays runnable for comparison.

### E4. A trial that shows a sample: the second truth, and the product that expects one (12 December 2026)

- **Question.** E3 found that the benchmark's truth, like the product's simulator, let a short trial reveal every
  long-run figure exactly, and the critique suspected that this was why a rule that starts more often earned more.
  Does the ranking of E1 hold when a trial shows only a sample?
- **What changed in the product** (commit `c8a01bf`, before any run below). A stage's gate is judged on what the
  stage would show: so many tries, or a figure with a relative error, blended with what was believed, and looked at
  again as more is seen. `docs/LIMITATIONS.md` says what in that is assumed.
- **What changed in the benchmark.** A second account of the truth, `--truth 2`, now the default. The person in the
  world runs the first stage and sees a sample of their own true figures. How noisy that sample is differs by
  world, by a factor between a half and two that the system is never told. They take the sample at face value,
  look every stage-length at everything seen so far, and stop the first time it fails the gate. A payoff is the
  average over 400 ways the trial could have gone, the same 400 for every way of deciding. Someone who knew the
  truth needs no trial, so the best possible payoff is the same under both accounts. The first account is unchanged
  and stays runnable: `--truth 1`. The two are modelled apart on purpose: the product blends the sample with its
  belief and looks at doubling intervals; the world does neither.
- **Rule for reading.** As in E1: a difference counts only when the 95% bootstrap interval of the paired difference
  excludes £0. Development seeds guide work and support no claim.
- **Commands.** `node src/cli/main.ts bench --split dev --worlds 150 --truth 2` and the same with `--truth 1`.
  Records: `bench/records/track-a-v2-dev-seeds-1-150.*` and `bench/records/track-a-v1-dev-seeds-1-150-after-fix-5.*`.
- **A fault found while running it.** The command line dropped the value of `--truth`, so the first run "against
  the first truth" was silently a second run against the second; the two outputs were identical, which is how it
  was caught. The value is now kept, a missing value is an error, and a test holds both. That run was repeated.
  Nothing else in the system or the benchmark was changed after reading these numbers.

**What the sampled trial does in these worlds** (150 development worlds, 300 opportunities each setting; computed
from `trialStops` in `bench/score.ts`):

| Setting | Pass the gate on their true figures | Dropped all the same, on average | Fail it | Past the first look all the same | Never stopped | Mean loss of a loser who started, first and second truth |
| --- | --- | --- | --- | --- | --- | --- |
| Usual | 62 | 30% | 238 | 5% | 0.6% | −£549, −£555 |
| Dispersed | 68 | 22% | 232 | 6% | 1.5% | −£551, −£564 |
| Harsh | 20 | 37% | 280 | 3% | 0.6% | −£625, −£636 |

**Payoff per world against the second truth**, pounds, 95% interval, then how many of 300 each went ahead on and
how many of those lost money:

| | Usual | Dispersed | Harsh |
| --- | --- | --- | --- |
| `hunter` | 510 (144 to 1,067) · 42, 21 lost | 973 (294 to 2,066) · 45, 19 lost | 9 (−100 to 162) · 36, 30 lost |
| `sim-mean` | 560 (149 to 1,133) · 86, 52 lost | 1,628 (636 to 2,914) · 96, 54 lost | −56 (−204 to 134) · 69, 61 lost |
| `all-trusted` | 455 (80 to 1,007) · 47, 28 lost | 1,205 (313 to 2,454) · 63, 34 lost | −32 (−149 to 130) · 40, 34 lost |
| `face-value` | 440 (17 to 1,015) · 96, 64 lost | 1,351 (556 to 2,328) · 98, 58 lost | −43 (−189 to 152) · 69, 61 lost |
| `always-pursue` | −73 (−562 to 553) · 300, 257 lost | 670 (−145 to 1,649) · 300, 250 lost | −1,043 (−1,232 to −824) · 300, 289 lost |
| `always-pass` | 0 | 0 | 0 |
| `oracle` | 1,220 (634 to 2,009) · 51 | 2,119 (1,089 to 3,448) · 56 | 330 (80 to 710) · 12 |

The system's payoff per world less each rival's (95% interval):

| | Usual | Dispersed | Harsh |
| --- | --- | --- | --- |
| less `sim-mean` | −50 (−294 to 99) | **−655 (−1,457 to −53)** | 66 (−65 to 155) |
| less `all-trusted` | 55 (−27 to 147) | −232 (−887 to 139) | 42 (0 to 89) |
| less `face-value` | 71 (−192 to 280) | −378 (−1,241 to 467) | 53 (−77 to 152) |
| less `always-pursue` | **583 (231 to 883)** | 304 (−583 to 1,149) | **1,052 (874 to 1,211)** |
| less `always-pass` | **510 (135 to 1,061)** | **973 (302 to 2,024)** | 9 (−100 to 163) |

**The same product against the first truth**, to tell the product's change from the truth's:

| | Usual | Dispersed | Harsh |
| --- | --- | --- | --- |
| `hunter`, E1 and now | 577, 582 | 1,059, 1,054 | 30, 30 |
| `sim-mean`, E1 and now | 648, 658 | 1,721, 1,743 | −36, −32 |
| `sim-mean` went ahead on, E1 and now | 90, 86 | 102, 96 | 70, 69 |
| `hunter` went ahead on, E1 and now | 42, 42 | 47, 45 | 36, 36 |
| less `sim-mean`, now | −75 (−320 to 75) | **−689 (−1,497 to −86)** | 62 (−68 to 151) |
| less `all-trusted`, now | 64 (−24 to 165) | −256 (−912 to 109) | 39 (−2 to 86) |

**The system's stated ranges** for the payoff, against the second truth: the real payoff fell inside the 5% to 95%
range 88%, 88% and 74% of the time (usual, dispersed, harsh; it should be 90%); against the first truth 90%, 89%
and 76%, where the first version stood at 88%, 87% and 69%. The second truth's payoff is an average over trial
luck and the stated range includes that luck, so the first pair of figures flatters the ranges a little.

**Reading.**

1. The ranking did not move. Against a truth with noisy trials the plain rule (go ahead when the simulated average
   is above zero) still earns more than the system where people differ from the market, by £655 a world, and the
   interval still excludes zero. Elsewhere nothing separates them, as before.
2. The critique's suspicion is not borne out at this level of noise. A noisy trial here costs through the good
   things it drops (22% to 37% of those that would pass on their true figures), not through wrong starts kept
   alive: a loser who started still loses about £550 to £640, because the first stage is short and cheap and a bad
   start is nearly always caught by the second look. Every rule that starts gave up £60 to £160 a world in the
   usual and dispersed settings and about £20 in the harsh one; starting everything gave up £144, £185 and £52.
3. The product's own change moved its decisions on 2 opportunities of 900 and its payoff by at most £5 a world. It
   moved the plain rule more (11 fewer starts, slightly more earned), because that rule reads the simulated average
   and the average now carries the chance of dropping a good thing.
4. So the system's deficit is where E3 put it: an opportunity stopped because one number has only a sales page
   behind it (£532 a world given up in the dispersed setting, second truth), and a test named that nothing follows
   through (£123). Those are items 7 and 6 of the order of repair and are next.
5. One result of E1 weakened: the system's lead over `all-trusted` in the harsh setting was 47 (7 to 93); it is now
   39 (−2 to 86) against the first truth and 42 (0 to 89) against the second. It no longer counts.

**What this cannot show.** Both accounts of a trial were written by the same hand in the same week. How noisy a
real two-month trial is, and how a real person reads one, is not known here; the factor of a half to two was chosen
before the runs and not tuned after. The world's person stops by their own rule whatever the system would advise;
a system that advised when to stop, or read the trial's results itself, is not yet measured (item 6).

### E5. A test followed through (12 December 2026)

- **Question.** E3 and E4 put part of the system's deficit on a verdict that named a test and then stopped: nothing
  could take in what the test showed. Now that a person's own result updates the estimate it measured, what does
  following the system's advice to the end earn, against stopping at the first verdict, and against the plain rule
  given the same tests?
- **What changed in the product** (commit `217fea4`, before any run below). A test's result is kept with the
  person's answers and applied by Bayes' rule to the figure the test measures, every time the opportunity is
  assessed: through the conversation ("test result: 4 of 30"), the server, the MCP server and the agent's tools. A
  figure counts as tested, and is then treated like a measured one, only when the result is at least as large as
  the test the plan describes. A result can be withdrawn. `docs/LIMITATIONS.md` says what in that is assumed.
- **What changed in the benchmark.** Two more ways of deciding, scored beside the others; no existing row moves.
  - `hunter-follow`: where the system's verdict is "test first" and it names a test, the person in the world runs
    that test, pays for it, reports what they saw, and the system decides again; at most three tests an
    opportunity. The payoff is what going ahead then earns (or nothing), less what the tests cost.
  - `sim-mean-follow`: the plain rule (go ahead when the simulated average is above zero) after the same tests at
    the same cost.
  - A test in the world is a sample of the person's own true figure: so many tries, or one reading with the
    error the test states, made rougher or finer by the same hidden factor (a half to two) that E4 gave trials.
    The person reports the result as if the test were exactly as described. A test costs its cash plus its hours
    at the person's true value of an hour. The days a test takes are not counted.
- **Rule for reading.** As in E1. Development seeds guide work and support no claim.
- **Command.** `node src/cli/main.ts bench --split dev --worlds 150`. Records:
  `bench/records/track-a-v2-dev-seeds-1-150-followed.*`.
- **Check that nothing else moved.** Every figure of E4's second-truth run that does not involve following (the
  payoffs of `hunter`, `sim-mean`, `all-trusted`, `face-value` and `oracle`, the verdict counts, the page and
  forecast statistics) is identical in this run, in all three settings.

**Payoff per world**, pounds, 95% interval, then how many of 300 each went ahead on, how many of those lost money,
and how many of the opportunities worth taking it took:

| | Usual | Dispersed | Harsh |
| --- | --- | --- | --- |
| `hunter` | 510 (144 to 1,067) · 42, 21 lost · 21 of 51 | 973 (294 to 2,066) · 45, 19 lost · 26 of 56 | 9 (−100 to 162) · 36, 30 lost · 6 of 12 |
| `hunter-follow` | 548 (172 to 1,109) · 52, 25 lost · 27 of 51 | 1,087 (371 to 2,209) · 55, 24 lost · 31 of 56 | −1 (−112 to 151) · 40, 33 lost · 7 of 12 |
| `sim-mean` | 560 (149 to 1,133) · 86, 52 lost · 34 of 51 | 1,628 (636 to 2,914) · 96, 54 lost · 42 of 56 | −56 (−204 to 134) · 69, 61 lost · 8 of 12 |
| `sim-mean-follow` | 584 (173 to 1,165) · 75, 43 lost · 32 of 51 | 1,628 (634 to 2,910) · 92, 50 lost · 42 of 56 | −26 (−172 to 164) · 61, 53 lost · 8 of 12 |
| Opportunities tested, tests run, test cost a world | 31, 34, £18 | 27, 31, £12 | 21, 27, £15 |

The system followed to the end, less each of the others (95% interval):

| | Usual | Dispersed | Harsh |
| --- | --- | --- | --- |
| less `hunter` (stopping at the first verdict) | 38 (−11 to 104) | 114 (−17 to 305) | −10 (−25 to 10) |
| less `sim-mean` | −11 (−217 to 115) | −540 (−1,431 to 16) | 56 (−58 to 142) |
| less `sim-mean-follow` | −36 (−239 to 84) | −541 (−1,432 to 16) | 25 (−88 to 102) |
| less `all-trusted` | 93 (−3 to 203) | −118 (−891 to 336) | 32 (−13 to 84) |
| less `oracle` | **−671 (−1,040 to −344)** | **−1,032 (−1,949 to −393)** | **−331 (−578 to −144)** |

**By why the test was asked for.** The system asks for a test for two different reasons: a figure has too little
behind it and a cheap test would supply the second source ("second source"), or the opportunity is a close call
and the value-of-information rule says a test is worth more than it costs ("close call"). Opportunities tested,
how many were worth taking, how many the system then went ahead on (and how many of those lost), test cost a world,
and what those opportunities earned a world after test costs:

| | Usual | Dispersed | Harsh |
| --- | --- | --- | --- |
| Second source | 15, 10 worth taking · went on 10 (4 lost) · £9 · **+£47** | 10, 4 worth taking · went on 7 (4 lost) · £5 · **+£117** | 9, 1 worth taking · went on 4 (3 lost) · £6 · −£1 |
| Close call | 16, 1 worth taking · went on 0 · £9 · **−£9** | 17, 4 worth taking · went on 3 (1 lost) · £6 · −£2 | 12, 0 worth taking · went on 0 · £9 · **−£9** |

No opportunity was still "test first" after its tests, in any setting.

**Reading.**

1. Following a test through earns a little more in two settings and a little less in the harsh one. No interval
   excludes zero, so on these seeds nothing is shown either way.
2. What gain there is comes from tests asked for want of a second source. Those opportunities were mostly worth
   taking (10 of 15 in the usual setting), the test let the system say so, and they earned £47 and £117 a world
   after the tests were paid for.
3. Tests asked for on a close call mostly bought a "no": none of 16 led to going ahead in the usual setting, none
   of 12 in the harsh one, 3 of 17 in the dispersed one, and only 5 of the 45 were worth taking. A "no" is the
   right answer for most of them, but the benchmark already scores an unfollowed "test first" as not going ahead,
   so here those tests cost £6 to £9 a world and returned less. Two things follow. The value-of-information rule
   says a test is worth its cost more often than it is (item 10 of the order of repair now has a number). And on
   a small opportunity the hours a test takes can cost more than the whole payoff (a usual-setting case: payoff
   £53, test £96), which the rule should see and does not.
4. The deficit against the plain rule where people differ from the market barely moved: £655 a world unfollowed,
   £540 followed. The interval now reaches just past zero (to +£16), which by the rule for reading is "no
   difference shown"; it is not the deficit closed, and the plain rule given the same tests still leads by £541.
   The deficit is where E3 and E4 put it: opportunities stopped because one number has only a sales page behind
   it. That is item 7, next.
5. The same tests helped the plain rule a little too (+£24, +£1, +£30 a world): it started 4 to 11 fewer things
   and lost money on 4 to 9 fewer.

**What this cannot show.** The person reports honestly and the test is as described but for the world's hidden
noise; a real test can measure the wrong thing, or be read hopefully. The delay a test causes is free here. The
hours are priced at the person's true value of an hour, which the system does not know. Three tests at most. Both
the tests and the worlds were written by the same hand. Development seeds only: a confirmation on fresh seeds
(from 20,001) comes after items 7 to 9, once, for all of them together.

### E6. A seller's figure set aside, and the test that replaces it (12 December 2026)

- **Question.** E3, E4 and E5 all put the system's largest deficit on one rule: an opportunity whose price only a
  sales page printed was stopped as "not enough evidence", and nothing got past that. With the rule changed so that
  the seller's figure is set aside and the test that would measure the real one is named, what does the system
  earn, stopped at its first verdict and followed to the end?
- **What changed in the product** (commit `1df2c28`, before any run below; ADR 0008, amendment). A figure that only
  sources with something to sell give is no part of the estimate. A share keeps its usual range. A price has none,
  so it stays open, and then: if the idea does not pay even with the seller's figure taken as it stands, it is
  rejected; if measuring the real figure would cost more than the seller's claim is worth, it is rejected;
  otherwise the verdict is "test first" and names the cheapest test that measures the price. The person's own
  reading then becomes the estimate, with the error the plan states for that test.
- **What changed in the benchmark.** One thing: the plain rule (`sim-mean`, `sim-mean-follow`) keeps reading every
  page at its stated reliability, sales pages included, as it always did. Where the system set a figure aside, the
  plain rule is scored on the simulation with that figure left in. Nothing else in the generator, the scoring or
  the other rivals was touched.
- **Rule for reading.** As in E1. Development seeds guide work and support no claim.
- **Command.** `node src/cli/main.ts bench --split dev --worlds 150`. Records:
  `bench/records/track-a-v2-dev-seeds-1-150-set-aside.*`.
- **Check on what else moved.** `all-trusted`, `face-value`, `always-pursue` and `oracle` are identical to E5 in
  all three settings, and so is the number of honest pages read. The plain rule is identical where people differ
  from the market, and differs on 3 opportunities of 300 in the usual setting (£560 a world before and after) and
  on a like handful in the harsh one (−£56 to −£53). I ran the earlier commit and this one side by side on the
  usual setting to find those three. None is a change to the plain rule: each is an opportunity the system used to
  stop and now carries through its later steps, and the plain rule reads the simulation those steps leave. In one
  the system asked the person one more question (seed 93); in two it went on to choose how to set the opportunity
  up, which it used to skip for a stopped one (seeds 141 and 150).

**Payoff per world**, pounds, 95% interval, then how many of 300 each went ahead on, how many of those lost money,
and how many of the opportunities worth taking it took. E5's figure for the mean is in brackets where it moved:

| | Usual | Dispersed | Harsh |
| --- | --- | --- | --- |
| `hunter` | 507 [510] (139 to 1,065) · 44, 23 lost · 21 of 51 | 969 [973] (292 to 2,064) · 47, 21 lost · 26 of 56 | 5 [9] (−107 to 155) · 38, 32 lost · 6 of 12 |
| `hunter-follow` | 636 [548] (222 to 1,211) · 55, 27 lost · 28 of 51 | 1,682 [1,087] (704 to 2,982) · 64, 28 lost · 36 of 56 | 30 [−1] (−108 to 207) · 43, 35 lost · 8 of 12 |
| `sim-mean` | 560 (147 to 1,138) · 85, 51 lost · 34 of 51 | 1,628 (636 to 2,914) · 96, 54 lost · 42 of 56 | −53 [−56] (−201 to 136) · 68, 60 lost · 8 of 12 |
| `sim-mean-follow` | 612 [584] (197 to 1,189) · 70, 38 lost · 32 of 51 | 1,691 [1,628] (702 to 2,990) · 85, 44 lost · 41 of 56 | 0 [−26] (−139 to 184) · 54, 46 lost · 8 of 12 |
| Opportunities tested, tests run, test cost a world | 40, 43, £25 | 43, 49, £22 | 29, 39, £23 |

The system followed to the end, less each of the others (95% interval), with E5's mean in brackets:

| | Usual | Dispersed | Harsh |
| --- | --- | --- | --- |
| less `hunter` (stopping at the first verdict) | 129 [38] (−9 to 354) | **713 [114] (99 to 1,602)** | 26 [−10] (−31 to 118) |
| less `sim-mean` | **76 [−11] (33 to 123)** | 54 [−540] (−63 to 189) | **84 [56] (46 to 127)** |
| less `sim-mean-follow` | **24 [−36] (1 to 50)** | −10 [−541] (−101 to 57) | **30 [25] (13 to 51)** |
| less `all-trusted` | **181 [93] (7 to 432)** | **476 [−118] (112 to 1,052)** | 63 [32] (−16 to 171) |
| less `oracle` | **−584 (−928 to −314)** | **−437 (−663 to −256)** | **−300 (−542 to −140)** |

Stopped at its first verdict the system is where it was: against the plain rule −£54 (−299 to 95), **−£659
(−1,461 to −56)** and +£58 (−70 to 147) a world.

**What became of the opportunities the old rule stopped** (15, 23 and 15 of them in E5):

| | Usual | Dispersed | Harsh |
| --- | --- | --- | --- |
| Now "test first", naming the test that measures the price | 8 | 15 | 8 |
| of those, worth taking | 2 | 7 | 1 |
| after the test: went ahead (lost money) | 1 (0) | 7 (2) | 1 (0) |
| after the test: rejected, though worth taking | 1 | 1 | 0 |
| still "test first" after three tests | 0 | 0 | 1 |
| tests cost, a world | £5 | £10 | £8 |
| earned on them after test costs, a world | **+£92** | **+£599** | **+£36** |
| the plain rule on the same ones: went ahead (lost money), earned a world | 8 (6), +£66 | 15 (9), +£534 | 8 (7), +£8 |

The rest of the old 15, 23 and 15 had a seller's figure only for a share, which now keeps its usual range. In the
usual setting that is 7 opportunities: 4 rejected on the estimate, 1 "test first" for want of a second source, and
2 the system now goes ahead on at its first verdict. Both of those lost money (£124 and £397), which is the whole
of the small fall in the `hunter` row.

**By why the test was asked for**, as in E5, with the new reason beside the two old ones (opportunities tested,
worth taking, went ahead and lost, test cost a world, earned a world after test costs):

| | Usual | Dispersed | Harsh |
| --- | --- | --- | --- |
| Only a seller's figure | 8, 2 worth taking · went on 1 (0 lost) · £5 · **+£92** | 15, 7 worth taking · went on 7 (2 lost) · £10 · **+£599** | 8, 1 worth taking · went on 1 (0 lost) · £8 · **+£36** |
| Second source | 15, 10 worth taking · went on 10 (4 lost) · £10 · +£47 | 10, 4 worth taking · went on 7 (4 lost) · £5 · +£117 | 9, 1 worth taking · went on 4 (3 lost) · £6 · −£1 |
| Close call | 17, 1 worth taking · went on 0 · £10 · −£10 | 18, 4 worth taking · went on 3 (1 lost) · £7 · −£3 | 12, 0 worth taking · went on 0 · £9 · −£9 |

**Forecasts.** The system no longer forecasts a payoff for an opportunity whose price it has only from a seller, so
it made fewer forecasts (267, 264 and 267, against 275, 281 and 275), and the Brier score of "will it lose money"
is lower: 0.078, 0.103 and 0.080, against 0.096, 0.117 and 0.098. The two sets of forecasts are not the same
opportunities, so this is a description, not a like-for-like gain: the forecasts dropped were the ones built on a
seller's figure. In the harsh setting the forecasts are still worse than always saying the base rate (0.080 against
0.026), as before. Ranges for inputs taken from pages where people differ from the market still hold the truth
only 51% of the time (repair 8).

**Reading.**

1. The deficit E3 found is closed on these seeds, in the arm where the advice is followed. Where people differ from
   the market the followed system was £540 a world behind the plain rule in E5 and is £54 ahead here, with an
   interval that includes zero (−63 to 189); against the plain rule given the same tests it is £10 behind (−101 to
   57). So: no difference shown, where there was a large one.
2. In the usual and the harsh setting the followed system is ahead of the plain rule and of the plain rule with
   the same tests, and those four intervals exclude zero. They are small leads (£24 to £84 a world) on development
   seeds, found after the rule was changed with these same seeds in view. By the rule for reading they are a
   reason to run the confirmation, not a result.
3. The money came from where E3 said it was. Of the opportunities a seller alone had priced, a third to a half
   were worth taking where people differ from the market, and one reading of the real price was enough to tell
   which: the system went ahead on 7 of 15, lost money on 2, and kept £599 a world after paying for the tests. The
   plain rule, believing the page, went ahead on all 15 and lost money on 9.
4. Stopped at its first verdict the system earns what it did before, because "test first" is scored as not going
   ahead. The gain is entirely in the person doing the test. A person who will not test gets from this repair an
   answer that says why and what to do, and no more money than before.
5. Tests asked for on a close call still cost more than they return (−£10, −£3, −£9 a world). That is repair 10,
   unchanged.
6. Treating a seller's share as no evidence at all let two bad opportunities through in the usual setting. Two is
   too few to judge the rule on; it is recorded so that the confirmation run can be read for it.

**What this cannot show.** Everything E5 could not: an honest person, a test that measures what it says, no cost
for the days a test takes, hours priced at a value the system is not told. And three things of its own. First, the
generator's sales pages inflate the price by 2.5 to 6 times, always upward, and the system's rule "if it does not
pay even on the seller's figure, drop it" leans on that direction; a seller who understates is not in these worlds.
Second, the system recognises a sales page by its declared kind or its wording, and the generator's sales pages
are of three kinds written by the same hand as the recogniser. On 3 of 15, 3 of 22 and 3 of 15 opportunities the
system still went ahead at its first verdict on a price that only a sales page printed. I looked at the three in
the usual setting: each was a sales page written as a customer's forum post, and the system took it for one (two
of the three lost money). Third, the price test in these worlds reads the person's true price with a known error, so one reading
is very informative; a real "ask five people what they would pay" may not be. Development seeds only: the
confirmation on fresh seeds (from 20,001) comes after repairs 8 and 9, once, for all of them together.

### E7. Page evidence, the usual range and the person's own figure (12 December 2026)

- **Question.** The critique reproduced three faults in how figures from pages become a range (3.3): one weak page
  overturned a usual range, a "widened" range contained neither side, and a range that describes a market was used
  as one person's own figure. E1 to E6 all showed the last of these as a number: where people differ from the
  market, ranges taken from pages held the truth about half the time. With the pooling rebuilt, do the ranges hold
  the truth as often as they say, and what does that do to the money?
- **What changed in the product** (commit `1ffb327`, before any run below; ADR 0005, amendment). Pages are read as
  estimates of the market's figure. The person's own figure is given a spread around it that no page can narrow,
  and the wider range keeps the market's mean. A usual range and a set of pages are weighed as three cases (both
  right, pages right and the usual range not about this market, pages wrong), by what kind of sources the pages are
  and how many independent ones agree. The range kept is the range of "one of these cases".
- **What changed in the benchmark.** Nothing in the worlds, the scoring or the rivals. The record now keeps each
  policy's payoff in each world, and `bench --compare <earlier.json> --with <later.json>` gives the difference
  world by world with a bootstrap interval, so two versions run on the same seeds are compared as pairs.
- **Rule for reading.** As in E1. Development seeds guide work and support no claim.
- **Commands.** `node src/cli/main.ts bench --split dev --worlds 150 --out <file>` on three versions of the code:
  the commit before (`a37fe11`, with only the lines that write each world's payoff into the record added), the new
  pooling, and the new pooling with the allowance for the person's own figure switched off (an ablation, run from a
  script that sets `POOLING.ownShare` and `POOLING.ownSpread` to zero). Records:
  `bench/records/track-a-v2-dev-seeds-1-150-before-pooling.*`, `…-pooling.*`, `…-pooling-no-own-spread.*`, and the
  paired comparison in `…-pooling-compared.txt`. The "before" record reproduces E6 to the pound.
- **A first look on 40 seeds** came before three corrections to the new code (a posted price was being given a
  person-to-person spread, the figure quoted from a seller had moved, and the widened range was slightly too
  wide). It showed the same picture as below and is not kept.

**How often the 10%-to-90% range held the truth**, for inputs whose range came from pages (about 450 in each
setting; a range that is right holds it 80% of the time):

| | Usual | Dispersed | Harsh |
| --- | --- | --- | --- |
| Before | 85% | 51% | 83% |
| New pooling, allowance off | 89% | 57% | 86% |
| New pooling | 94% | 83% | 92% |

In the dispersed setting, by quantity, before and after: take-up 57% to 81%, price 56% to 79%, hourly rate 55% to
84%, share of time rented 39% to 87%. Ranges taken from the usual range alone are unchanged (81%, 80%, 63%).

**Forecasts**, on the same opportunities in both runs (267, 264 and 267 of them):

| | Usual | Dispersed | Harsh |
| --- | --- | --- | --- |
| Brier score of "will it lose money", before → after | 0.078 → 0.067 | 0.103 → 0.095 | 0.080 → 0.069 |
| 90% range for the payoff held it | 90% → 93% | 88% → 91% | 74% → 78% |
| 50% range held it | 52% → 53% | 45% → 45% | 30% → 31% |

In the harsh setting the forecasts are still worse than always saying the base rate (0.069 against 0.026).

**Payoff per world**, pounds, 95% interval, with E6's mean in brackets, then how many of 300 each went ahead on, how
many of those lost money, and how many of the opportunities worth taking it took:

| | Usual | Dispersed | Harsh |
| --- | --- | --- | --- |
| `hunter` | 524 [507] (142 to 1,077) · 42, 21 lost · 21 of 51 | 955 [969] (274 to 2,062) · 50, 23 lost · 27 of 56 | −5 [5] (−114 to 152) · 40, 34 lost · 6 of 12 |
| `hunter-follow` | 631 [636] (199 to 1,215) · 53, 25 lost · 28 of 51 | 1,649 [1,682] (670 to 2,966) · 65, 30 lost · 35 of 56 | 20 [30] (−118 to 200) · 44, 36 lost · 8 of 12 |
| `sim-mean` | 540 [560] (120 to 1,128) · 99, 63 lost · 36 of 51 | 1,593 [1,628] (605 to 2,887) · 108, 65 lost · 43 of 56 | −89 [−53] (−240 to 105) · 78, 70 lost · 8 of 12 |
| `sim-mean-follow` | 615 [612] (188 to 1,200) · 75, 40 lost · 35 of 51 | 1,663 [1,691] (672 to 2,956) · 84, 44 lost · 40 of 56 | −40 [0] (−184 to 147) · 64, 56 lost · 8 of 12 |
| `all-trusted` | 480 [455] (97 to 1,038) · 53, 32 lost · 21 of 51 | 1,238 [1,205] (344 to 2,495) · 62, 34 lost · 28 of 56 | −47 [−32] (−165 to 112) · 47, 41 lost · 6 of 12 |
| Opportunities tested, tests run, test cost a world | 63 [40], 71 [43], £44 [£25] | 59 [43], 70 [49], £33 [£22] | 41 [29], 48 [39], £25 [£23] |

**The new pooling less the old, world by world** (95% interval; bold where it excludes zero):

| | Usual | Dispersed | Harsh |
| --- | --- | --- | --- |
| `hunter` | 17 (−17 to 71) | −14 (−48 to 16) | −9 (−27 to 6) |
| `hunter-follow` | −5 (−43 to 47) | **−33 (−68 to −0)** | −11 (−29 to 7) |
| `sim-mean` | −20 (−62 to 36) | **−34 (−73 to −2)** | **−35 (−64 to −9)** |
| `sim-mean-follow` | 2 (−35 to 58) | −28 (−73 to 8) | **−40 (−71 to −16)** |
| `all-trusted` | 25 (−34 to 106) | 33 (−30 to 115) | −15 (−35 to 6) |
| `hunter`, allowance off, less the old | 3 (−5 to 15) | −1 (−5 to 3) | −8 (−19 to 0) |
| `hunter-follow`, allowance off, less the old | −2 (−15 to 13) | −1 (−6 to 3) | −7 (−20 to 1) |

The followed system less each of the others, as in E6, with E6's mean in brackets:

| | Usual | Dispersed | Harsh |
| --- | --- | --- | --- |
| less `hunter` (stopping at the first verdict) | 107 [129] (−31 to 331) | **693 [713] (81 to 1,587)** | 24 [26] (−31 to 117) |
| less `sim-mean` | **91 [76] (45 to 143)** | 56 [54] (−61 to 191) | **109 [84] (65 to 158)** |
| less `sim-mean-follow` | 16 [24] (−5 to 40) | −14 [−10] (−96 to 37) | **60 [30] (32 to 95)** |
| less `all-trusted` | **151 [181] (2 to 385)** | **410 [476] (49 to 965)** | 67 [63] (−14 to 175) |
| less `oracle` | **−589 (−919 to −320)** | **−470 (−694 to −292)** | **−310 (−547 to −149)** |

**Tests, by why they were asked for** (opportunities tested, worth taking, went ahead and lost, test cost a world,
earned a world after test costs; E6 in brackets):

| | Usual | Dispersed | Harsh |
| --- | --- | --- | --- |
| Only a seller's figure | 8 [8] · went on 2 (1 lost) · £5 · +£88 [+£92] | 15 [15] · went on 8 (3 lost) · £10 · +£597 [+£599] | 8 [8] · went on 1 (0 lost) · £7 · +£37 [+£36] |
| Second source | 14 [15], 9 worth taking · went on 8 (2 lost) · £10 · +£49 [+£47] | 12 [10], 4 worth taking · went on 6 (4 lost) · £6 · +£40 [+£117] | 7 [9], 1 worth taking · went on 3 (2 lost) · £4 · +£2 [−£1] |
| Close call | **41 [17]**, 3 worth taking · went on 1 (1 lost) · £28 [£10] · **−£29 [−£10]** | **32 [18]**, 6 worth taking · went on 1 (0 lost) · £17 [£7] · **+£56 [−£3]** | **26 [12]**, 0 worth taking · went on 0 · £14 [£9] · **−£14 [−£9]** |

Verdicts at the first look, of 300, before → after: rejected 191 → 170, 191 → 172, 208 → 194; "test first" 40 → 63,
43 → 59, 29 → 41; go ahead in stages 44 → 42, 47 → 50, 38 → 40; not enough evidence unchanged (25, 19, 25).

**Reading.**

1. The ranges now say what they mean where it mattered. Where people differ from the market, a range taken from
   pages held the truth 51% of the time and now holds it 83% of the time, against the 80% it claims. The forecasts
   of losing money improved in all three settings on the same opportunities.
2. The ranges are now too wide where a person's figure is the market's: 94% and 92% against a claimed 80%. The
   system cannot tell from pages which kind of world it is in, and the allowance is one number for all of them.
3. The money did not move. At its first verdict the system earns £17 more, £14 less and £9 less a world, and no
   interval excludes zero. Followed to the end it earns £5, £33 and £11 less; the middle interval just excludes
   zero (−£68 to −£0). On development seeds that is a reason to look, and I did (points 4 and 5); it is not shown
   that the repair costs money, and it is certainly not shown that it earns any.
4. What the wider ranges changed is the number of tests. An idea that does not pay at the market's figure may pay
   at the person's own, and a plan that can be stopped after a cheap first step is worth something under that
   belief, so about 20 opportunities in each setting moved from "rejected" to "test first". Close-call tests more
   than doubled (17 to 41, 18 to 32, 12 to 26). Where people really differ from the market those tests paid for
   themselves (+£56 a world, from one opportunity that turned out well); where they do not differ, the test found
   only that the market's figure was the person's too, at £14 to £28 a world. This is the cost of not knowing
   which world one is in, paid in tests.
5. The plain rule fell, and that is the repair's doing too. The plain rule reads the same ranges and goes ahead
   when the simulated average is positive. With wider ranges that average is positive more often, so it went
   ahead on 14, 12 and 10 more opportunities and nearly all of them lost money. The system's lead over the plain
   rule grew in the usual and harsh settings (£76 to £91, £84 to £109) for that reason alone. **That is not the
   system getting better.** The comparison that says what the repair did to the system is the paired one in
   point 3.
6. The ablation separates the two parts. With the allowance off, the three-case weighing alone moves nothing
   (within £8 a world everywhere, coverage 89%, 57%, 86%). So everything measured here is the allowance, and
   **the benchmark does not test the weighing at all**: its honest pages are written near the truth and the truth
   is drawn from the usual range, so the two almost never disagree. The first two faults of critique 3.3 are fixed
   against the hand-built cases that reproduced them and against unit tests, and nothing more is known.

**What this cannot show.** Whether 30% either way is the right allowance for a price, or half the usual spread
for a share. I chose those numbers, I wrote the generator, and I know that its people differ from its markets by
35% for amounts and 0.6 in log-odds for shares. I did not set the defaults from those values and did not move them
after the first look at coverage, but they are a judgement made by someone who had seen the answer, and the 83%
above is worth correspondingly less. A fair check needs worlds whose dispersion I do not choose, or real outcomes.
It also cannot show that the three-case weighing is right, for the reason in point 6: that needs worlds with an
honest-looking page that is wrong, and a usual range that does not apply. Both are in `docs/NEXT_ACTIONS.md`.
Development seeds only: the confirmation on fresh seeds (from 20,001) comes after repair 9, once, for repairs 5
to 9 together.

### E8. Where the money went: a missing figure, and a worth that rose out of noise (12 December 2026)

Repair 10 of the critique, the part about what a test or a question is worth. Development seeds 1 to 150, all
three settings, the record of E7 against this commit on the same worlds
(`bench/records/track-a-v2-dev-seeds-1-150-first-figure.json`). Nothing here is a claim: these are the seeds the
work was done on.

**What I looked at first.** Before changing anything I followed the money in the usual setting, with the advice
taken to the end. Someone who knew the truth earned £183,000 over the 150 worlds; the system £94,700. Of what was
left, the two largest parts were the opportunities it did go ahead on (£39,700 between what it earned there and
the most that could be earned there), and **25 opportunities it gave no verdict on because one figure was missing:
£33,800, 7 of them worth taking**. Close-call tests, which E7 named as the largest leak, cost £4,200. Three things
were then measured apart:

1. *The estimate of what a test is worth had a floor.* It sorts the draws by the input, picks the better option in
   each bin and scores the pick on the same draws, so it finds a gain in pure noise. For an input the payoff does
   not read at all, with 1,000 draws and a payoff spread of £2,000, it reported £49 on average and more than £30
   in 85 runs of 100.
2. *That floor was not what named the close-call tests.* The 41 tests named in the usual setting each had a stated
   worth of £100 to £256, well above the floor; 38 of them ended in a no. Their worth is over-stated for another
   reason: the system says it will win more often than it does (it expected 52 winners among 267 forecasts and saw
   35; where a sales page was present, 21 expected and 8 seen). At the true inputs its own model agrees with the
   truth, and each input's range holds the truth at least as often as it says. The gap is widest where a sales
   page is among the sources, which points at how sources that disagree are pooled. That is a guess until it is
   tested, and it is the next repair, not this one.
3. *A missing figure ended the conversation.* With no price on any honest page the system said "not enough
   evidence" and stopped, although every template names a cheap test that measures exactly that figure.

**What changed.**

- A figure nobody gives now gets the cheapest planned test that measures it, as a "test first" verdict (cause
  `open-input:test`). No worth is put on that test, because there is no figure to start from, and the report says
  so. Where one money figure is missing it also gives the figure the opportunity has to beat: "expected to beat
  doing nothing only if the price per job comes to more than about £420". A figure the person may know is still
  asked of them first.
- The estimate is cross-fitted: the better option is picked on half of each bin and scored on the other half. For
  the input nobody reads it now averages £8 to £17 instead of £49. It also carries a standard error, and a test
  counts as worth running only when its worth less its cost is more than that error.
- A question to the person is put only when its worth is above the bar and more than its own error above nothing.
  With nothing yet worth doing the bar is zero, and for an input the payoff does not read the estimate came out
  above zero in 162 runs of 400. It comes out above its own error in 39.
- The search for the break-even figure made a hunt three times slower (548 to 1,509 ms a world), nearly all of it
  drawing the same columns again. Drawn columns are now kept and handed out as copies; a hunt takes 265 ms a world
  and the results are identical to the digit.

**Result, later run less earlier run on the same worlds, £ a world (95% interval).**

| | Usual | People differ | Harsh |
| --- | --- | --- | --- |
| System, first verdict | −1 (−10 to 7) | −3 (−9 to 0) | −1 (−13 to 11) |
| System, advice followed | **+138 (8 to 329)** | +8 (−13 to 43) | +8 (−16 to 39) |
| Plain rule, same tests followed | +122 (−11 to 329) | −4 (−29 to 35) | +2 (−22 to 34) |
| Followed: went ahead on, of which worth taking | 53 → 58, 28 → 33 of 51 | 65 → 67, 35 → 36 of 56 | 44 → 48, 8 → 11 of 12 |
| Opportunities tested, cost a world | 63 → 79, £44 → £48 | 59 → 71, £33 → £38 | 41 → 64, £25 → £37 |
| Tests for a missing figure: run, then gone ahead on (lost) | 25, 5 (0) | 19, 1 (0) | 25, 3 (0) |
| The same: cost, and earned after cost | £14, +£130 | £10, +£5 | £13, +£7 |
| Close-call tests: run, cost | 41 → 32, £28 → £21 | 32 → 25, £17 → £11 | 26 → 23, £14 → £13 |
| Questions to the person, a world | 1.39 → 1.25 | 1.41 → 1.36 | 1.33 → 1.24 |

**Reading.**

1. The gain is the missing figure, and only in the usual setting is it clear of zero. Five opportunities there got
   a price from the test, cleared, and all five paid: £130 a world after the £14 a world that the 25 tests cost.
   In the other two settings the tests found little worth taking and about paid for themselves.
2. It rests on five opportunities. The interval's lower end is £8. One fewer and it would include zero.
3. The plain rule gained almost as much, because it is given the same test results. **What earned the money is
   naming the test, not anything about how the system reads the result.**
4. Close-call tests fell by about a fifth and still nearly all end in a no (in the usual setting 32 run, 4 worth
   taking, 1 gone ahead on, and that one lost). The noise rule removed the ones that were noise; the rest come
   from the over-stated chance of winning in point 2 above.
5. The first verdict did not move, as it should not: a test not yet run earns nothing.

**What this cannot show.** I wrote the generator, and I know two things about it that bear on this result. It
leaves an opportunity without any honest price page about one time in ten, by a rule I chose. And its person, sent
to "collect ten comparable listings", always comes back with a figure near the truth. In the world, a price that no
search finds may be one that ten listings cannot be found for either, and then the test costs its hours and returns
nothing. The benchmark has no such case. The standard error is that of the simulation's draws and says nothing of
whether the model is right. Development seeds only: the confirmation on fresh seeds (from 20,001) comes once, after
the remaining repairs.

### E9. Where the chance of winning is over-stated, and a seller's figure among others: plan, written before the run (12 December 2026)

Repair 10 of the critique, the part E8 left as a guess: "the gap is widest where a sales page is among the
sources, which points at how sources that disagree are pooled". Development seeds 1 to 150, usual setting, 1,000
draws, the commit after undo (`764edc0`).

**What I looked at first, before changing anything.** For each of the 267 opportunities the system put a forecast
on, the chance it gave of not losing money, summed, against how many did not lose. The split below is by what the
generator really planted, which the system cannot see; "pages" are honest pages that print the price or rate.

| What was planted | n | Wins said | Wins seen | Price or rate the system used, against the truth (median; mean of the logarithm) |
|---|---|---|---|---|
| No sales page | 174 | 31.1 | 27 | 0.97; −0.06 |
| Sales page labelled as one | 28 | 4.4 | 1 | 1.06; +0.13 |
| Sales page in loud wording, declared as press | 37 | 7.2 | 4 | 1.04; +0.10 |
| Sales page written as a customer's forum post | 28 | 9.8 | 3 | 1.34; +0.56 |
| of those, with no honest page at all | 7 | 4.2 | 1 | 4.12; +1.35 |
| of those, with one honest page | 10 | 2.8 | 1 | 1.26; +0.30 |
| of those, with two or three honest pages | 11 | 2.9 | 1 | about 1.25 |
| All | 267 | 52.5 | 35 | 0.99; +0.05 |

By what the system can see, the same 267 fall into two groups. Where it recognised a sales page (labelled or
loud) and had at least one other page: 65 opportunities, 11.6 wins said, 5 seen. Everywhere else: 202, 41.0 said,
30 seen. Each gap is about two of its own standard errors (√Σp(1−p): 3.1 and 5.7); together 17.5 over 35 seen.

**What this says about the guess.** It was partly right.

1. *A recognised sales page is still pooled.* When every figure comes from a seller, the figure is set aside (E6).
   When one other page exists, the seller's figure goes into the pool with a wide spread (0.8 in the logarithm),
   which gives it about a quarter of the weight against one forum post. The generator's sales pages print 2.5 to 6
   times the truth, so the pooled price is pulled up. The same seller's word on a yes-or-no claim already counts
   for nothing (`World.credence`: "a source less reliable than a coin flip … counts for nothing, not against").
   The two rules disagree with each other, and the numeric one is the fault.
2. *A sales page the system does not recognise* (written as a forum post) is the largest single part, and no
   pooling rule fixes the 17 cases with no honest page or one. With none, there is nothing to pool. With one, two
   forum posts disagree and nothing the system can see says which is the seller. A rule that the higher figure is
   the wrong one would close this gap on this benchmark, because I wrote the generator and its sales pages only
   ever print high. **I am not adding that rule.** It would be fitting the generator, and the gain would say
   nothing about the world.
3. *Three or more sources where one stands apart* (11 opportunities here): a pool that asks which sources can all
   be right would discount the odd one out. Not done in this repair; it is small here and is listed in
   `docs/NEXT_ACTIONS.md`.

**The change.** A numeric figure from a source less reliable than a coin flip (today that is only a page
recognised as a seller's) does not enter the pooled estimate, or its backing, when any better source gives the
figure. The person is still shown the seller's figure and told it was left out, and a contradiction between the
seller and the rest is still listed. Nothing else changes: no direction is assumed, and the reliabilities and
spreads keep their values.

**What I expect, written before the run.**

- In the 65 opportunities with a recognised sales page and another page, the price or rate the system uses falls
  from about 1.05 times the truth to about 0.97, the level where no sales page was planted, and wins said fall
  from 11.6 to between 7 and 9. Not to the 5 seen: the group without any sales page is over by a seventh too.
- The 202 others do not move at all. If they do, something else changed and the run is not a test of this.
- Money: a few fewer go-aheads where a sales page was pooled. I expect the change per world, advice followed, to
  be within £50 of zero in every setting, and I do not expect it to be clear of zero.

**Rule for keeping it.** It is kept if the 202 others are unchanged, wins said in the 65 fall, and the payoff with
the advice followed is not lower by more than its interval allows in any setting. It is a repair of two rules that
contradicted each other, so a money gain is not required of it. Whatever comes out is recorded here.

**What this cannot show.** I wrote the generator. Its labelled and loud sales pages always overstate, so leaving
them out can only help here; in the world a seller's printed price is sometimes simply the price. The run can
show that the change does what it says and costs nothing on these worlds. It cannot show that leaving a seller's
figure out is right in general. Development seeds only.

### E9, result (12 December 2026)

Records: `bench/records/track-a-v2-dev-seeds-1-150-seller-left-out.json` and `.txt`, compared with E8's record in
`track-a-v2-dev-seeds-1-150-seller-left-out-compared.txt`. The split by what was planted is now a script in the
repository, `bench/by-source.ts`; run on the commit before with `--out` and on this one with `--against`, it gives
the table below. Nothing here is a claim: these are the seeds the change was made on.

**The plan's own table, corrected.** That table came from a throwaway script that I no longer have. The committed
script agrees with it on every count of wins said and seen but one (2.8 where the plan says 2.9), gives 40.9 where
the plan's text says 41.0, and gives 1.05, 1.32 and 1.23 for the price where the plan says 1.06, 1.34 and 1.26. I
cannot say why the price columns differ in the second decimal. The standard errors in the plan (3.1 and 5.7) were
worked out as if every opportunity in a group had the group's average chance; taken item by item, as the formula
printed there says, they are 2.4 and 4.2, so the two gaps before the change were about 2.7 and 2.6 standard errors,
not two. The plan is left as it was written.

**Usual setting, opportunities with a forecast, before → after.**

| What was planted | n | Wins said | Wins seen | Price or rate used, against the truth (median) | Went ahead |
|---|---|---|---|---|---|
| No sales page | 174 | 31.1 → 31.2 | 27 | 0.97 → 0.97 | 21 → 21 |
| Sales page labelled as one | 28 | 4.4 → 3.5 | 1 | 1.05 → 0.99 | 4 → 3 |
| Sales page declared as press | 37 | 7.2 → 5.0 | 4 | 1.04 → 0.93 | 8 → 5 |
| Sales page written as a forum post | 28 | 9.8 → 9.8 | 3 | 1.32 → 1.32 | 9 → 9 |
| Recognised sales page and another page | 65 | 11.6 → 8.4 | 5 | 1.04 → 0.95 | 12 → 8 |
| Everything else | 202 | 40.9 → 41.1 | 30 | 0.99 → 0.99 | 30 → 30 |
| All | 267 | 52.5 → 49.5 | 35 | 0.99 → 0.98 | 42 → 38 |

**Against what I expected.**

- *The 65.* The price used fell from 1.04 times the truth to 0.95 (mean of the logarithm +0.11 to 0.00); I expected
  about 0.97. Wins said fell from 11.6 to 8.4, inside the 7 to 9 I expected. The gap to the 5 seen is now 1.7 of
  its standard errors where it was 2.7. 63 of the 65 changed; in the other two the seller's page was not among the
  pages read for the price.
- *"The 202 others do not move at all."* **Not met to the letter: 201 are identical item by item and one moved.**
  Seed 94 has a drone to rent out, with no sales page, and translation work with one. Every figure the drone took
  from a page is the same before and after. What changed is the questions. Before, the conversation asked the
  person one thing, the drone's running cost. After, with the translation price no longer pulled up, it also asked
  how long a translation job takes, and in the next round how many days the drone is free. The answer (16, above
  the usual range of 8 to 15) moved the drone's forecast, and its verdict from "test first" to "too small". Its
  true payoff is −£169 and it was not going ahead either way. The two opportunities draw on the same hours, so
  what is worth asking about one depends on the other; I have not traced the step at which the second question
  became worth asking. I did not think of this path when I wrote the condition. The plan says that if the others
  move "something else changed and the run is not a test of this". Nothing else in the code changed, and I read
  the run as a test of the change with that one item named; a reader who holds me to the letter should count the
  condition as failed.
- *Outside the 267.* Three of the eight opportunities whose price only a seller gives changed too, in another
  figure: the seller's page also printed a share of days booked or of enquiries won that an ordinary page gave as
  well, and the seller's is now left out there. That is the change doing what it says. In one (seed 129) the
  person's own price test now ends in a no where it ended in going ahead and losing £637.
- *Money.* Per world, this run less E8's, on the same worlds (95% interval):

  | Setting | As stated | Advice followed | The plain rule (`sim-mean`) |
  |---|---|---|---|
  | Usual | £13 (£1 to £30) | £21 (£6 to £40) | £32 (£11 to £59) |
  | People differ from the market | £4 (−£16 to £22) | £2 (−£17 to £18) | £5 (−£16 to £27) |
  | Harsh | £17 (£2 to £37) | £21 (£7 to £41) | £35 (£10 to £68) |

  All within the £50 of zero I expected. I did not expect any to be clear of zero, and four are: I was wrong about
  that. In the usual setting the whole of it is four go-aheads that no longer happen, all four of them losers
  (−£960, −£232, −£616, −£110), and with the advice followed a fifth, plus tests that are no longer paid for. No
  opportunity worth taking was dropped there (21 of 51 taken before and after; 33 of 51 with the advice followed).
  Where people differ from the market it dropped six go-aheads, four losers and two worth taking, and came out
  level. In the harsh setting five fewer, all losers.

**The rule for keeping it.** Wins said in the 65 fell. The payoff with the advice followed is not lower in any
setting. The first condition, that the others are unchanged, holds for 201 of 202 and fails on the one described
above. The change is kept, and that is a departure from the letter of the rule on one item, made in the open.

**What moved besides.**

- The plain rule gained more than the system did (£32 and £35 a world against £13 and £17). It reads the same
  pooled estimate, so a seller's figure left out of the estimate is left out for it too; only a figure set aside
  because nobody else gives it (E6) is put back for that rival. The system's standing against the plain rule
  therefore did not improve: stopped at its first verdict it is £34 a world behind in the usual setting (−£279 to
  £120), £639 behind where people differ (−£1,450 to −£38), £71 ahead in the harsh one (−£55 to £160); with the
  advice followed, £31 ahead of the plain rule followed (£5 to £62), £2 ahead (−£81 to £58) and £62 ahead (£34 to
  £94). Stopped at the first verdict, that is £19 a world worse against the plain rule than in E8 in the usual and
  the harsh settings (it was £15 behind and £90 ahead); the other four standings are E8's within £4.
- Forecasts of the payoff: the Brier score of the stated chance of a loss went from 0.067 to 0.065 (usual), 0.095
  to 0.093 (people differ) and 0.069 to 0.064 (harsh, where always stating the share that lost still scores
  0.026). The 5% to 95% range held the real payoff 93% of the time in the usual setting before and after, 91% →
  90% where people differ, and **78% → 76% in the harsh setting, which is worse**: without the seller's figure the
  range is narrower, and in that setting the truth already sat below it too often.

**One fault found after the run.** Reading the change back, I found that a left-out figure still helped choose
the scale the pooled figures were read on (a seller's 100% beside a listing's 20% turned a share into a plain
amount). That is fixed, with a test that fails on the change as first written. The benchmark was then run again
on the final code and gives this record to the last figure, timings aside: none of the 450 worlds met the case.

**What is left of the over-stated chance of winning.** 49.5 wins said against 35 seen, 3.1 standard errors (3.6
before). Where it sits now: 9.8 said against 3 seen where the sales page is written as a forum post, which this
change does not touch and which no rule I am willing to add would; 31.2 against 27 where there is no sales page at
all; 8.4 against 5 where a sales page was recognised.

**What this cannot show**, as the plan said: I wrote the generator, and its recognisable sales pages always
overstate, so leaving them out could only help here. The gain in pounds is that fact showing through and says
nothing about pages in the world, where a seller's printed price is sometimes simply the price. What the run does
show is that the two rules about a seller's word now agree, that the estimate with a seller's page beside an
ordinary one is the estimate without it (a test holds this exactly), and that on these worlds it cost nothing.

### E10. Warnings that change nothing: plan, written before the run (12 December 2026)

**The fault (critique §3.5).** The verdict rule reads two kinds of finding: one that stops an opportunity, and an
unconfirmed enabler. Every other warning is printed under "What the checks found" and changes nothing, so a go-ahead
can say "it survived the checks" beside a list of checks it did not pass.

**What stands beside the verdicts today.** `node bench/by-finding.ts`, development seeds 1 to 150, at commit
`277268a` (table kept in `bench/records/track-a-v2-dev-seeds-1-150-findings-before.txt`):

| Warning | Usual | Person differs | Harsh | Beside go-aheads (usual) |
|---|---|---|---|---|
| leans on an input nobody measured | 262 of 300 | 260 | 261 | 38 of 38 |
| a single independent source | 164 | 148 | 166 | 17 of 38 |
| sources disagree | 36 | 43 | 56 | 5 |
| far from what is typical | 31 | 40 | 47 | 3 |
| only a seller's figure | 15 | 23 | 15 | 2 |
| evidence is old | 12 | 14 | 12 | 2 |
| too good | 1 | 0 | 1 | 1 |
| more than the assumed affordable loss | 1 | 1 | 1 | 0 |

A warning that stands beside 87 in 100 opportunities and beside every go-ahead tells nothing apart. The benchmark
never raises the other warnings the audits can raise (eligibility not confirmed, a condition that may have ended it,
no reason the gap is still open, a cost left out, more hours than assumed): its six templates are well formed, and
its person states hours and capital.

**The repair, decided before any outcome was looked at for it.** A finding is one of three things, and the word for
each is held to what it does:

1. *Stops it.* As now.
2. *A warning* is something the numbers cannot allow for, and with one standing the system does not say "go ahead"
   without condition. What it does depends on what the warning is about:
   - *About the person* (allowed or not, hours on an assumed figure, a loss larger than an assumed limit, capital
     not stated): the verdict is that the person has to say first, as it already is for the worth of an hour.
   - *About whether the opportunity still exists* (an enabler nobody confirms, a condition that would end it at
     30% to 70%): watched, not started, as it already is for the enabler.
   - *About whether the picture is complete* (nothing explains why the gap is open, a barrier the person has no way
     through or that looks false, a cost left out, a return too good): the most that is advised is a first stage
     that can be undone, with the doubts named as the reason. Where the first stage cannot be undone, the verdict
     is that there is not enough to go on.
3. *A note* is said and moves no verdict by itself, because the numbers already allow for it, and it says where:
   an unmeasured input (the unfavourable case), a single source (the evidence the stake calls for), disagreeing
   sources and old evidence (a wider range), a figure far from what is typical (the estimate weighs both), a
   seller's only figure (set aside). Each of those mechanisms has a test that shows it acting.

**What was looked at and left alone.** Go-aheads resting on a single source lost more often than the others (10 of
17 against 7 of 21 in the usual setting; 16 of 17 against 14 of 19 in the harsh one). Making a single source hold
every go-ahead would use that. It is left alone: how much evidence is asked for is set by what is at stake, those
go-aheads are the small stakes, and in two of three settings they earned money taken together (£12,731 and
£76,146; −£2,797 in the harsh one). A rule read off these 150 worlds by the person who wrote their generator is
what the benchmark cannot support.

**Predictions.**

- No go-ahead is added or dropped in any setting, at the first verdict or after tests. The two "too good"
  opportunities keep their go-ahead under another reason (every template's first stage can be undone). The three
  with a loss beyond the assumed limit were not go-aheads and are not afterwards; they stop at "you have to say
  first", so a test they ran before is no longer paid for, which can move the followed payoff by the cost of that
  test in at most three worlds.
- A new question (how much could be lost) is put in those three worlds. The benchmark's person answers only
  questions about an opportunity's own figures, so it may displace another question there. Any other verdict that
  moves has its cause found before the change is kept.
- The repair is otherwise invisible to the benchmark. What it changes is covered by unit tests alone, and nothing
  measured says those rules make better decisions.

### E10, result (12 December 2026)

**What changed.** `src/verify/audit.ts`, `src/verify/assess.ts`, `src/pipeline/hunt.ts`.

- The three words are held to what they do. `block` stops. `warn` is one of nine kinds listed in one table
  (`WARNING` in `src/verify/audit.ts`), each with its effect; an audit that raises a warning the table does not
  list throws, so a warning with no effect cannot be added by oversight. Everything else is a `note`, and its text
  says where the numbers count it.
- The verdict rule reads every warning. About the person: "that is yours to say", and the question that settles
  it is asked (hours a week, how much could be lost, how much capital). About whether the opportunity still
  exists: watched. About whether the picture is complete: a first stage that can be undone and no more, with the
  doubts given as the reasons (`doubted-reversible`), or not enough to go on where the first stage cannot be
  undone (`doubted`).
- A warning holds a go-ahead or a test. It does not rescue what the figures already turn down: a reject stays a
  reject.
- The second look at the sources now asks again about a condition that would end the opportunity, as it did
  about an enabler.
- 434 tests (429 before). The new ones fail on the commit before (`4adaf2b`).

**Against the predictions.** `node bench/by-finding.ts --against <rows before>`, development seeds 1 to 150;
tables in `bench/records/track-a-v2-dev-seeds-1-150-findings-after.txt`. The full record is
`track-a-v2-dev-seeds-1-150-warnings-count.json`, compared world by world with E9's in `…-compared.txt`.

| Predicted | What happened |
|---|---|
| No go-ahead added or dropped in any setting | Held. 38, 45 and 36 at the first verdict and 53, 60 and 43 after tests, before and after. Money earned: no change in any world of any setting, for any arm. |
| The two "too good" opportunities keep their go-ahead under another reason | Held. It is one opportunity, seed 137, met in the usual and the harsh setting. Its reason went from "it survived the checks" to a first stage with the doubt named. It really pays £3,318 in the usual setting and loses £470 in the harsh one. |
| The three with a loss beyond the assumed limit stop at "you have to say first" | **Wrong.** All three (seed 39 in the usual and harsh settings, seed 52 where the person differs) were rejected on the figures before and are rejected after. I predicted this without looking at their verdicts. |
| A new question is put in those three worlds, and a test is no longer paid for | Did not happen, for the same reason. |
| Otherwise invisible to the benchmark | Held. One verdict's reason changed, in two settings. Nothing else moved. |

**Found on the way, not predicted.** In the demonstration, with no hours stated and three thousand traders to
serve, one opportunity needs eleven hours a week against an assumed ten, does not pay as it stands, and has a test
worth running. The change as first written answered "that is yours to say" and asked nothing, because the question
was put only for opportunities that came out ahead. The same hole was there before this change for capital nobody
stated. A question now goes with every verdict that waits on a figure about the person
(`tests/pipeline.test.ts`). A verdict that waits on a permission still has none (`docs/LIMITATIONS.md`).

**What this supports.** No claim about decisions. The benchmark raises two of the nine kinds of warning, on 5 of
900 opportunities, and the one go-ahead it touches won once and lost once. Whether holding a go-ahead on a doubt
makes better decisions is not known, and this benchmark cannot say. What the tests do support: a go-ahead no
longer says it survived checks it did not pass; each of the nine warnings changes the verdict in the way the table
says; each note names the mechanism that counts it, and each of those mechanisms has a test that shows it acting.


### E11. Hours are not money at risk: plan, written before the run (12 December 2026)

**The fault (critique §3.4).** The rate a person charges clients is recorded as the confirmed worth of a spare hour.
Hours are then priced at it and added into the wealth the person is taken to be risking. A plan that takes 100
hours from someone with £800 saved is counted as ruin with probability 1 although not a pound of the £800 is
touched. The evidence asked for is set by hours plus cash divided by savings. And the demo tells a freelance
bookkeeper that their own trade is "not worth it", on a price for their evenings that they never gave.

**Where it shows on the benchmark today.** `node bench/by-finding.ts`, development seeds 1 to 150, at commit
`e58c4d8` (tables kept in `bench/records/track-a-v2-dev-seeds-1-150-hours-before-*.txt`):

| | Usual | Person differs | Harsh |
|---|---|---|---|
| Valued opportunities | 267 | 264 | 267 |
| Average above zero, worth to the person at or below zero | 12 | 14 | 6 |
| of those, turned down for risk outright | 1 | 3 | 2 |
| Evidence asked for: none beyond the estimate (tier 0) | 113 | 106 | 111 |
| a second source or a test (tier 1) | 87 | 88 | 88 |
| demand tested with real buyers as well (tier 2) | 67 | 70 | 68 |
| Go-aheads at tier 0, 1, 2 | 31, 7, 0 | 32, 13, 0 | 30, 6, 0 |

The six turned down for risk were looked at: one was really worth taking (£4,997); the other five lose between £179
and £1,392. The benchmark's person always values a spare hour at the rate they charge, because the truth charges
their hours at that rate. So the benchmark has nobody the fault hurts. It can show whether the repair does harm to
a person for whom the billing rate is the right price, and nothing else.

**The repair, decided on the fault and not on those six.**

1. *Risk is taken on money.* The allowance for risk is worked out on the cash results against the person's
   capital; their hours are then charged at what an hour is worth to them, at the average. Had the hours been sold
   elsewhere instead, the person would have that money for certain in both cases, so it is not part of the gamble.
   Ruin means the money is gone.
2. *What is at stake before the first exit is money, with hours beside it.* The evidence asked for is set by the
   larger of two shares: the money against the person's capital, and the hours against a year of the hours they
   have spare. The same two lines are kept for both (a twentieth, a fifth). The share of a year's spare hours is
   the same whatever an hour is worth, so no price for time enters it. The lines are a judgement, as they were.
3. *A loss larger than the person can afford* is a loss of money, and is compared in money.
4. *A billing rate is what a client pays.* It is kept as the most a spare hour could be worth: the estimate still
   charges time at it, so a go-ahead holds at any lower worth, and it is marked as inferred, with a range down to
   nothing. Where the answer is "no" at the rate and would be "yes" if the hours cost the person nothing, no "no"
   is given: the verdict waits on the person, it says the worth of an hour below which it pays, and the question is
   asked. The worth of a spare hour that a person states is its own fact and is taken as confirmed.
5. *What it pays for each hour* is shown beside the hours.

**A change to the benchmark's runner, made with the repair.** The benchmark's person now answers the question about
the worth of a spare hour, with the rate they charge, which is the price the truth has always put on their hours.
Worlds, pages and truth are unchanged, so results still pair by seed. Until now that person answered only questions
about an opportunity's own figures.

**Predictions.**

- (1) can only raise what an opportunity is worth to the person, never lower it. So no go-ahead is lost to it, and
  at most 12, 14 and 6 opportunities change verdict because of it. Most of those were already sent to a test and
  stay there; the six turned down for risk move to a test or a go-ahead.
- Those six lose money five times in six. So (1) is expected to cost a little on this benchmark: at the first
  verdict between −£1,300 and £0 in the usual setting, −£1,600 to +£5,000 where the person differs, −£500 to £0 in
  the harsh one. It is made because the rule it replaces says something false about the person's money.
- (2) lowers the evidence asked for on more opportunities than it raises it on, at least two to one: a typical
  first stage takes 20 to 60 hours, which at £30 an hour is a sixth of typical savings and a twentieth of a year's
  spare hours. Verdicts that wait on a second source or a test (28, 28 and 16 today) fall, and go-aheads at the
  first verdict rise by 5 to 20 in each setting. E10 found that go-aheads on a single source lose more often than
  the rest, so what those extra go-aheads earn is expected to be near zero in the usual setting and below zero in
  the harsh one. If the fall is more than noise, it is recorded as it is and (2) is looked at again on its merits,
  not undone to get the number back.
- (3) moves nothing: the three opportunities with that warning are turned down for other reasons.
- (4) changes no go-ahead, because the estimate is as before. Opportunities turned down at the rate that would pay
  if the hours were free get the question; the person answers with their rate; the answer is "no" as before. That
  costs one question in those worlds and may push another question to a later round. The number of such worlds is
  not predicted; it is counted.
- After tests, the direction is not predicted.

### E11, first measurement: the valuation as planned was wrong (12 December 2026)

Code at `daa7804`, measured with `node bench/by-finding.ts` on development seeds 1 to 150 against the rows of
`e58c4d8`. Tables: `bench/records/track-a-v2-dev-seeds-1-150-hours-step1-*.txt`.

| | Usual | Person differs | Harsh |
|---|---|---|---|
| Go-aheads at the first verdict, before → after | 38 → 40 | 45 → 39 | 36 → 32 |
| Earned at the first verdict, before → after | £80,390 → £64,384 | £143,482 → £97,071 | £1,633 → £2,639 |
| Earned after tests, before → after | £123,971 → £103,219 | £252,882 → £194,600 | £11,696 → £12,794 |
| Turned down for risk with the average above zero | 1 → 9 | 3 → 14 | 2 → 9 |
| of those, really worth taking | 0 → 4 | 1 → 5 | 0 → 1 |
| Evidence asked for: tier 0, 1, 2 (valued opportunities) | 113, 87, 67 → 227, 40, 0 | 106, 88, 70 → 222, 42, 0 | 111, 88, 68 → 225, 42, 0 |
| Verdicts waiting on a second source or a test | 28 → 3 | 28 → 5 | 16 → 4 |
| Opportunities with another verdict | 46 | 48 | 31 |

**Prediction "(1) can only raise what an opportunity is worth, so no go-ahead is lost to it": Wrong.** Go-aheads
were lost to it in every setting, among them the two largest earners that changed (usual seed 71, a translation
service really worth £11,713; person differs seed 41, photography worth £10,958 after its test). All six of the
named opportunities turned down for risk stayed turned down, with a lower worth than before (seed 105: −£1,170
became −£14,324 on an average of +£4,160).

**The cause, found by reading the draws of twelve of the opportunities that lost their go-ahead**
(`/tmp` probe, not kept; twelve opportunities, capital set to £2,000, £5,000, £15,000 and £40,000). None of the
twelve can lose money in any draw. In each, takings and hours rise together: a fixed-price service that sells well
takes many hours and brings in much money, and one that sells nothing takes few hours and brings in nothing. Rule
(1) worked out the allowance for risk on the takings before the hours, and then charged the hours at their
average. Takings before hours are spread far wider than takings after hours, and against small savings a wide
spread of gains is given a large allowance. So the allowance was taken on money the person only receives in the
outcomes where they also work the hours, and the hours were then charged in full on top. The seed 71 service, with
no draw that loses a pound, came out "not worth the risk".

That is not a matter of degree. A valuation should keep this rule: *if in every outcome the takings cover the
hours at the person's own price, the thing is not worth less than nothing*. Rule (1) breaks it. The rule it
replaced kept it, and broke a different one (hours could ruin a person). The sentence in the plan, "had the hours
been sold elsewhere instead, the person would have that money for certain in both cases", was false: the hours are
not a fixed amount, they depend on how the work goes.

**The other predictions, as far as this measurement can say.**

- (2), evidence asked for is lowered more often than raised, at least two to one: right (lowered on 141, 143 and
  140; raised on 13, 12 and 12). Verdicts waiting on a second source or a test fall: right. Go-aheads at the first
  verdict rise by 5 to 20 in each setting: **Wrong** as measured (+2, −6, −4), but the valuation fault removes
  go-aheads at the same time, so this is measured again below.
- No opportunity is asked for the highest evidence any longer (tier 2 on 67 before, on none now), and every one of
  the 40, 42 and 42 at tier 1 is there for the share of the person's spare hours, none for money. That was not
  predicted. It follows from what these opportunities are: none needs much money before its first exit.
- Where the evidence was lowered and nothing else changed, eleven opportunities in the usual setting went ahead at
  once that used to be tested first. Seven of them went ahead after their test before and earn slightly more now
  (no test to pay for), three were turned down by their test and lose £2,017 between them now, one was wrongly
  turned down by its test and earns £347 now. Net over the eleven, after tests: about −£725.
- (3) moved nothing: right. (4): no verdict was left waiting on the person: right. The question about a spare hour
  was asked in most worlds, not only where a verdict waited on it, because a rate now gives the hourly worth a
  range and the existing rule for asking about a ranged figure applies to it. That was not planned.

The measurement is kept as it is. Nothing of it supports a claim.

### E11, second step: plan, written before the change (12 December 2026)

**The rule that replaces (1).** For each outcome, split what the person ends up with into a part that is weighed
against their savings and a part that is only charged for:

- where the takings more than cover the hours, the part weighed is the gain after the hours (as before the repair);
- where money is lost, the part weighed is the money lost, and the hours are charged beside it at their price;
- where money comes in but not enough to pay for the hours, no money is lost: the part weighed is nothing, and the
  shortfall is charged at its price.

In symbols, with `cash` the money result and `net` the result after hours: weighed = `max(net, min(cash, 0))`,
charged = `net − weighed`. Worth = certainty equivalent of the weighed part against capital, plus the average of
the charged part. Three things follow, and each gets a test: it is never below zero where every outcome covers the
hours; it never falls when any outcome gets better (more money or fewer hours); and only money lost can be ruin.
Its average is the average after hours, so with no risk aversion nothing changes.

Everything else of the repair stands as committed: (2) to (5), the question, and the change to the runner.

**What I have already seen, so that the predictions are read for what they are.** The probe above also computed the
new rule on the same twelve opportunities at four levels of capital: in 48 of 48 the worth was above the worth at
`e58c4d8`, by £3 to £3,300. And the table above already shows what (2) does. So the predictions below are not blind.

**Predictions, against the rows of `e58c4d8`.**

- No go-ahead is lost to the valuation. Go-aheads can still be lost at the first verdict where (2) asks for more
  evidence than before (a person with few spare hours): 12 or 13 opportunities in each setting.
- Opportunities turned down for risk with the average above zero: no more than before (1, 3, 2).
- Earned at the first verdict moves by between −£1,000 and +£8,000 in the usual setting, −£3,000 and +£15,000
  where the person differs, −£2,500 and +£1,500 in the harsh one. After tests: −£3,000 to +£3,000, −£5,000 to
  +£8,000, −£2,000 to +£1,500.
- If what is earned after tests falls by more than that, it is recorded, and (2) is looked at again on its merits.

### E11, second step: result (12 December 2026)

Code at `87bdfc9` (the rule), measured with `node bench/by-finding.ts` on development seeds 1 to 150 against the
rows of `e58c4d8`, and again at the final code with the same verdicts and the same money in all 900 rows. Tables:
`bench/records/track-a-v2-dev-seeds-1-150-hours-after-*.txt`. Full record:
`bench/records/track-a-v2-dev-seeds-1-150-hours-apart.json`. The whole of repair 9 is compared here with the code
before it, not the second step with the first.

| | Usual | Person differs | Harsh |
|---|---|---|---|
| Go-aheads at the first verdict, before → after | 38 → 52 | 45 → 58 | 36 → 43 |
| of those, lost money | 17 → 23 | 20 → 29 | 30 → 36 |
| Earned at the first verdict | £80,390 → £82,686 | £143,482 → £117,788 | £1,633 → −£262 |
| Go-aheads after tests | 53 → 60 | 60 → 71 | 43 → 50 |
| Earned after tests by what went ahead (the tables' figure) | £123,971 → £124,027 | £252,882 → £214,699 | £11,696 → £9,086 |
| Earned after tests, every test paid for | £118,487 → £119,218 | £248,861 → £211,651 | £7,328 → £5,050 |
| Turned down for risk with the average above zero | 1 → 0 | 3 → 0 | 2 → 0 |
| Evidence asked for: tier 0, 1, 2 (valued opportunities) | 113, 87, 67 → 226, 41, 0 | 106, 88, 70 → 222, 42, 0 | 111, 88, 68 → 226, 41, 0 |
| Evidence asked for: more, less than before | 14, 141 | 12, 143 | 12, 141 |
| Verdicts waiting on a second source or a test | 28 → 2 | 28 → 4 | 16 → 3 |
| Opportunities with another verdict | 36 | 36 | 26 |

The tables' "after tests" figure leaves out tests paid for on opportunities that were then turned down; the row
under it counts them, and it is the one the benchmark record uses. The first measurement above quoted the tables'
figure.

Per world against the record before the repair (`…-warnings-count.json`), paired, 95% interval: at the first verdict
+£15 (−£68 to +£95), −£171 (−£745 to +£253), −£13 (−£42 to +£17); after tests +£5 (−£81 to +£113), −£248 (−£781 to
+£85), −£15 (−£41 to +£9). Every interval holds zero: **these seeds show no difference in money earned**, and the
point estimate is below zero in two settings of three. Against the plain rule in the new record: at the first
verdict +£17 (−£212 to +£145), −£580 (−£1,361 to +£2), +£57 (−£68 to +£144); with the tests taken, against the
plain rule also given the tests, +£34 (£9 to £62), +£29 (£7 to £53), +£41 (£22 to £64).

**The predictions.**

- *No go-ahead is lost to the valuation.* Right. The go-aheads of `e58c4d8` that are not go-aheads at the first
  verdict now (usual seeds 75, 82; person differs 21, 62, 78; harsh 75, 82, 118) all wait on evidence that (2) asks
  for. The two lost go-aheads named in the first measurement are back (usual seed 71 goes ahead, worth to the
  person £2,716 before the repair and £2,878 now; person differs seed 41 now goes ahead at once). I predicted 12 or
  13 lost to (2) in each setting; it was 2, 3 and 3: **Wrong**, by a wide margin, in the harmless direction.
- *Turned down for risk with the average above zero: no more than before.* Right: none, in any setting.
- *Earned at the first verdict* inside −£1,000 to +£8,000 (usual): right, +£2,297. Inside −£3,000 to +£15,000
  (person differs): **Wrong**, −£25,694. Inside −£2,500 to +£1,500 (harsh): right, −£1,895.
- *Earned after tests* inside −£3,000 to +£3,000 (usual): right, +£731 (+£56 by the tables' figure). Inside −£5,000
  to +£8,000 (person differs): **Wrong**, −£37,210 (−£38,183). Inside −£2,000 to +£1,500 (harsh): **Wrong**, −£2,278
  (−£2,610).

**Where the money moved.** Split by whether the verdict changed (every test paid for):

| | Usual | Person differs | Harsh |
|---|---|---|---|
| Verdict changed: opportunities | 36 | 36 | 26 |
| earned at first verdict, change | +£5,976 | +£8,242 | −£2,034 |
| earned after tests, change | −£745 | +£3,961 | −£3,696 |
| Verdict the same: opportunities | 264 | 264 | 274 |
| earned at first verdict, change | −£3,680 | −£33,936 | +£139 |
| earned after tests, change | +£1,476 | −£41,171 | +£1,418 |

Two things I did not predict, and the plan said that a fall after tests means looking at (2) again on its merits.

**1. The large fall where the person differs is one opportunity whose verdict did not change** (seed 127, a design
service: go-ahead before and after; really worth £62,384 at 150 contacts a month and £26,964 at 60). The step that
tries an opportunity's own settings took 150 before and takes none now. At 150 about 50 hours go in before the
first chance to stop, 6.9% of a year of this person's spare hours, so (2) asks for a second source on the price,
the verdict at that size would be "test first", and the step never takes a setting that lowers the verdict. The
same happens on usual seed 25 (£4,453 → £773). The rule that keeps the go-ahead is older than this repair; what is
new is that hours alone can now raise the evidence asked for. Across the three settings a larger setting was
passed over on 11 opportunities, 6 of them go-aheads: the larger setting would really have earned more on 2
(+£35,420 and +£3,680) and less on 4 (−£951, −£465, −£249, −£139). Six cases, one of them nine tenths of the sum:
these seeds do not say whether the rule costs or saves money. The benchmark scores one setting for the whole plan,
so it cannot see a plan that starts small and grows once the first stage has shown the price.

**2. The lower bar sends ahead at once what a test used to stop.** 16, 16 and 10 opportunities became go-aheads at
the first verdict; 8, 10 and 9 of them lose money. Most were "test first" before (13, 14, 8), there only because
hours priced at a billing rate were a large share of small savings. Of those, 8, 7 and 3 passed their test before
and now save its cost. The other 5, 7 and 5 were turned down by their test before: 14 of these 17 are real losers,
and between them they are worth −£3,177, −£510 and −£3,052. Over all that moved from "test first" to a go-ahead,
after tests: −£1,950, +£890, −£2,435.

So the old bar was right about these for a wrong reason. Looking at the 17: in every one the system now proposes no
test at all, although a short one exists and found the fault before (asking the price, in 12). In 6 of the 17 the
price rests on one source, that source was a planted promotion, and the real price lies outside the range the
system holds (usual seeds 47, 106, 125; person differs 93; harsh 47, 106). The 17, for whoever takes this up:
usual 47 bookkeeping, 63 and 95 data analysis, 106 teaching, 125 design; person differs 5 van, 27 photography, 70
data analysis, 85 teaching, 93 design, 129 and 142 boat; harsh 47 bookkeeping, 63 and 95 data analysis, 106
teaching, 148 camera. The three that are really worth taking are usual 63 and person differs 5 and 70. The step
that works out what a test is
worth takes the range of a figure with one source as firmly as one two sources agree on, so a check that can only
confirm the range looks worthless. The note beside these go-aheads says a single source "goes by what is at
stake", and after this repair what is at stake is 27 hours and no money, which asks for nothing. The fault is not
in how the stake is measured. It is that a figure from one source is believed too firmly when a cheap check is
weighed, and the old bar hid that. This also weakens what E10 claimed for the single-source note: the mechanism
that counts it (the evidence bar) now acts on 41 opportunities a setting where it acted on about 155.

**What I decided, and why it is not tuning.**

- (2) stays as built. I did not move its thresholds to get the tests back: that would restore a result by a rule
  whose reason I hold to be wrong, fitted to these seeds.
- The report said nothing about the larger setting it had looked at. That is a fault whatever the benchmark says,
  so the step now tries every clearly better setting, best first, takes the best whose verdict is no lower, and
  records the best one passed over with what it would add and what it would need (`Assessed.passedOver`, said in
  the report and on the page; test on development world 127, which fails on `87bdfc9` because nothing is recorded
  there). The advice itself is unchanged, and so are all 900 rows.
- The single-source fault is the next repair (E12), with its own plan and predictions before any run.

**Deviations from the plan of the first step, made while building it.**

- The verdict waits on the worth of a spare hour only where the answer could be worth the wait (the chance that an
  hour is worth less than the break-even, times half the worth at the least an hour could be worth, above the
  materiality bar). The plan said every "no at the rate, yes if hours were free".
- The break-even price of an hour is found by six halvings with a simulation each, to a sixty-fourth of the range.
  It is not the same figure as "what it pays for each hour" in the report, and the report does not say why.
- `EvidenceBar.outlay` (money staked plus hours at their price) was added for the sentence "for less than starting
  would cost".
- The headline counts a verdict that waits on the person as hinging on the person.
- Where such an opportunity also has a test worth running, the question to the person comes first.
- The reader takes a spare-hour worth only from "spare/free hour", "hour of my spare/free/own time", or "spare/free/
  own time" with a price per hour.
- A billing rate now gives the hourly value a range, so the existing value-of-asking machinery asks the spare-hour
  question in most benchmark worlds, and it takes one of the four question slots of a round.
- Wording: "about 1 hour", "Takes: 1 day", the question's reason.

**What this run cannot show.** The benchmark's person answers the spare-hour question with the rate they charge,
so nobody in it has a spare hour worth less than their rate: the case the repair exists for is not in the
benchmark. The time thresholds of (2) are the money thresholds reused, a judgement with no data behind it, and no
opportunity in the benchmark reaches the top tier any longer. The author of the benchmark wrote the system. No
model was run.

**State.** Repair 9 stands as built: hours are not weighed against savings, a billing rate is a ceiling on what a
spare hour is worth, the question is asked where it could decide, and the report shows pay per hour. On development
seeds it earns no more and no less than before that the data can show, with the point estimates below zero in two
settings. It removed a wrong reason for testing and with it tests that were worth having; E12 is to give them back
their right reason.

### E12. A figure from one source, and a test that is worth its cost: plan, written before the change (12 December 2026)

**The fault.** E11 found it (point 2 of its result). Where nothing is usual for an input (a price, a rental rate),
the range kept is the sources' own figure with the spread between one person and the next added
(`src/genome/pool.ts`, the branch with no usual range). The chance that the sources are right, which the world
model works out from what kind they are and how many independent ones agree, is not used there at all. A price
from one forum post, which the system itself calls right 55 times in 100, gets the same kind of range as a price
from two market sources. The step that works out what a test is worth then sees no chance of a much lower figure,
so asking a client the price looks worthless.

**What I measured before writing this (code at `616ba2b`, development seeds 1 to 150, no change made).**

How often the range kept (10% to 90%, so 80 in 100 is what an honest range gives) holds the true figure, for
figures with no usual range and one independent source, by the chance the system gives the source of being right:

| Chance the source is right | Usual setting | Person differs | Harsh |
|---|---|---|---|
| 0.55 (a forum post) | 28 of 39 (72%), 9 true figures below, 2 above | 22 of 31 (71%), 7 below, 2 above | 28 of 39 (72%) |
| 0.70 | 30 of 30 | 18 of 25 (72%), 1 below, 6 above | 30 of 30 |
| 0.85 | 52 of 52 | 33 of 46 (72%), 3 below, 10 above | 52 of 52 |

Two things are in that table and they are not the same thing. The ranges for the weakest sources miss on one side,
below: that is the planted promotion of the benchmark, which poses as a forum post. And where the person differs
from the market, every group misses about as often and mostly above: that is the spread between people, which this
repair does not touch. Where the person does not differ, the ranges for the better sources are wider than they
need to be.

Of the go-aheads at first verdict that the system passes without a word about testing, the number where its own
estimate says a test is worth more than it costs, beyond what chance could show: 2 of 40, 10 of 53, 3 of 35. The
rule in `decide` (`src/verify/assess.ts`) proposes such a test only when the evidence bar is not met, the stress
test turns negative, or the worth is not above zero. So the system already goes ahead against its own arithmetic
in a few cases, and after the first change below it would in more.

**The repair, in two steps, measured one after the other.**

*Step 1, the belief.* Where nothing is usual, the belief becomes two cases and is kept as two cases: the sources
are right (the range as it is today), with the chance the world model gives them; or the sources are wrong and the
figure lies only somewhere around theirs, with a declared spread (`POOLING.wrongSpread`: standard deviation 1 of
the logarithm for amounts, about a factor of 2.7 either way; 1.5 of the log-odds for shares; three times the
sources' own spread for a figure that can be negative). The wrong case has the same average as the right one, as
the spread between people already does: not knowing whether a source is right is no reason to expect more. A new
kind of distribution, a mixture, carries it (`src/econ/dist.ts`), because one curve fitted to both cases would
widen the likely case too. Nothing changes where a usual range exists; there the sources are already weighed
against it.

The declared spread is my judgement, like the other numbers in `POOLING`. It is not fitted: I chose 1 before
running anything, and I will not move it after seeing the result. I do not add a rule that the higher figure is
the wrong one, although in this benchmark it is.

*Step 2, the rule.* A test whose worth beats its cost beyond chance comes first, whether or not the opportunity
clears as it stands. Today's three conditions fall away; the reason given is the one that applies (evidence bar,
stress, worth not above zero, or simply that the test costs less than what its answer is expected to save or add).
The evidence bar's thresholds are not touched. "Too small to matter" is not touched.

**What I have already seen, so that the predictions are read for what they are.** The tables above, the list of the
17 opportunities in the E11 result, and a probe of those 17 at `616ba2b` showing that for most of them the worth
of the test is nothing or below its cost today. I have not run either step.

**Predictions for step 1, against the rows at `616ba2b`.**

1. Ranges that hold the truth, one source, nothing usual: at 0.55, 31 to 35 of 39 in the usual setting and 24 to 27
   of 31 where the person differs. At 0.70 and 0.85: unchanged in the usual setting; where the person differs, no
   more than 2 more figures held in each group, because the range grows downward and the misses there are above.
2. In development world 47 (usual setting, bookkeeping), asking the price becomes worth more than it costs,
   beyond chance. The test for the repair is built on that world and has to fail on the code before.
3. Go-aheads at first verdict change by no more than 6 in each setting, either way, and at least 11 of the 17
   opportunities named in E11 are still go-aheads at once: the rule passes whatever clears.
4. Go-aheads that clear with a test worth its cost: at least 10 in each setting (2, 10, 3 before).
5. Money earned, per world against the rows before: every interval holds zero, at first verdict and after tests.

**Predictions for step 2, against the rows after step 1.**

6. At least 10 of the 17 are "test first".
7. Go-aheads at first verdict fall by 10 to 25 in each setting, and what is earned at first verdict falls with
   them: a test comes first, and at first verdict that earns nothing.
8. Earned after tests, every test paid for: up by £500 to £3,000 in the usual setting and in the harsh one;
   between −£1,500 and +£1,500 where the person differs. Per world, every interval still holds zero.
9. Tests that turn down an opportunity really worth taking: more than before in every setting. That is the cost
   of this step, and the count goes in the result.

**What would make me withdraw a step.** Step 1 stays if prediction 1 holds in direction (the weakest sources'
ranges hold the truth more often and no group holds it less often), whatever the money does, because it removes
an inconsistency in what the system believes. Step 2 stays unless what is earned after tests falls per world by
more than chance in any setting; if it does, the result says so and the rule goes back.

**What this cannot show.** Development seeds, read many times by now. The benchmark's promotion always overstates,
so a belief that only grows downward in its likely part is flattered by it. The confirmation run on seeds from
20,001 follows, once, for repairs 5 to 10, 9 and this one together.

### E12, result (12 December 2026)

Both steps are in the code. Each was measured alone with `node bench/by-finding.ts` on development seeds 1 to 150:
step 1 against the rows of `616ba2b`, step 2 against the rows after step 1. Tables:
`bench/records/track-a-v2-dev-seeds-1-150-one-source-step1-*.txt` and `…-one-source-after-*.txt`; the tables before
are E11's `…-hours-after-*.txt`. Full record of the final code: `bench/records/track-a-v2-dev-seeds-1-150-one-source.json`,
compared with E11's record in `…-one-source-compared.txt`. Intervals for a step alone are per world, paired, 95%,
worked from the rows by the normal approximation; for both steps together the benchmark's own comparison is
given as well.

**In one paragraph.** The belief does what it was written to do for ranges: where a figure has one weak source and
nothing usual, the range now holds the truth 87% of the time in the usual setting, up from 72%. Taken alone it
lost money, by more than chance in two settings of three, for a reason I did not foresee: doubting the source
raised the value of acting on it. The rule of step 2 took that loss back. Both together, against the code before:
**no difference in money earned on these seeds**, 14 to 24 fewer go-aheads at once, 10 to 13 fewer of them losers,
and half to two thirds more tests asked for. Of the 17 opportunities E11 named, 9 get their test back and 8 do
not. Of the nine predictions one was right in full (4) and one nearly (1); the rest were wrong in whole or in
part.

**Step 1, the belief, against the rows of `616ba2b`.**

Ranges (10th to 90th percentile) that hold the truth, figures with one independent source and nothing usual:

| Backing | Usual, before → after | Person differs | Harsh |
|---|---|---|---|
| 0.55 | 28 of 39 → 34 of 39 | 22 of 31 → 26 of 31 | 28 of 39 → 34 of 39 |
| 0.70 | 30 of 30 → 30 of 30 | 18 of 25 → 20 of 25 | 30 of 30 → 30 of 30 |
| 0.85 | 52 of 52 → 51 of 51 | 33 of 46 → 36 of 46 | 52 of 52 → 51 of 51 |

(One figure in the last row gained a second source, because the conversation went differently.) At 0.55 the
truths below the range went from 9 to 3 in the usual setting and from 7 to 3 where the person differs. Figures
weighed against a usual range are untouched, as they should be.

1. *Ranges.* Right at 0.55 (34 against 31 to 35; 26 against 24 to 27) and at 0.70 and 0.85 in the usual setting.
   Where the person differs I said no more than 2 more held in each group; it is 2 and 3. One over.
2. *World 47: asking the price becomes worth more than it costs.* **Wrong.** Its worth went from nothing to £72,
   against a cost of £81; the estimate's own noise is £11. The test in `tests/bench.test.ts` asserts what is true,
   that the worth is no longer nothing, and says so in its comment.
3. *Go-aheads change by no more than 6.* The count did (52 → 57, 58 → 60, 43 → 47). What I meant, that few
   verdicts would move, was **wrong**: 13, 6 and 10 opportunities moved into or out of a go-ahead, and 44, 32 and
   34 of 300 got another verdict or another reason. The second half held: 15 of the 17 were still go-aheads at
   once.
4. *Go-aheads that clear with a test worth its cost: at least 10.* Right: 19, 26, 19.
5. *Money: every interval holds zero.* **Wrong.** At the first verdict −£39 a world (−£73 to −£6), +£9 (−£14 to
   +£32), −£34 (−£71 to +£3); after tests −£49 (−£81 to −£18), +£7 (−£20 to +£34), −£42 (−£77 to −£7). In all:
   −£5,903 and −£7,362 in the usual setting, +£1,345 and +£1,094 where the person differs, −£5,123 and −£6,347 in
   the harsh one.

*Why it lost money.* The case in which the source is wrong keeps the source's average and adds spread on the log
scale. Its middle therefore falls and its upper end grows long: for the design work of world 131, whose source
says about £770, one draw in a hundred is above £2,300 and the largest of a thousand is about £7,300. These
opportunities are far from
even-handed in the price. At a low price the first stage loses about £1,000 to £1,400 and the person stops; in
the top tenth of draws the same opportunity earns £18,000 to £31,000, because nothing in the model makes fewer
clients say yes at a higher price. So the average rose when the source was doubted: development world 59, data
analysis, from £188 to £958; world 103, teaching, from £360 to £2,127. Three things followed.

- Opportunities that had waited for a test, or had been turned down, became go-aheads. In the usual setting: 12
  laser cutter, 20 translation, 23 design, 30 van, 59 data analysis, 85 teaching, 103 teaching, 131 design, 140
  bookkeeping. Every one really loses, £175 to £1,385.
- Opportunities turned down before now got a test, on the strength of the same upper end: "test first" for the
  unfavourable case went from 20 to 34 in the usual setting. The tests cost £15 to £230 each and turned nearly
  all of them down again.
- In world 131 the person was no longer asked how long a job takes them. Two questions are asked, in the order
  of what each is worth, and the wider price changed the order. The forecast then ran on an assumed 7 to 19
  hours where the person would have said 18, and the average went from −£112 to £6,407.

Doubt about a source should be a reason to check it. Here it also became a reason to hope, and to act.

**Step 2, the rule, against the rows after step 1.**

6. *At least 10 of the 17 are "test first".* **Wrong, by one**: 9. Usual 63 data analysis, 95 data analysis, 125
   design; person differs 5 van, 27 photography, 70 data analysis, 142 boat; harsh 95 data analysis, 148 camera
   (63 and 70 through the evidence bar, since step 1). The 8 that are still go-aheads at once: usual 47
   bookkeeping, 106 teaching; person differs 85 teaching, 93 design, 129 boat; harsh 47 bookkeeping, 63 data
   analysis, 106 teaching. All 8 really lose, £76 to £583. For them the test's worth is still under its cost.
7. *Go-aheads fall by 10 to 25, and what is earned at the first verdict falls with them.* The fall: 19, 26, 19;
   one over in one setting. The money: **wrong in two settings**. It rose by £6,930 in the usual setting and by
   £9,198 in the harsh one, because most of the go-aheads that became tests were losers (go-aheads at once that
   lose: 29 → 13, 30 → 17, 40 → 23). Where the person differs it fell by £19,049.
8. *After tests: up £500 to £3,000 in the usual and harsh settings, within £1,500 where the person differs,
   every interval holding zero.* **Wrong on all three.** +£8,677 (+£58 a world, +£26 to +£90), −£3,829 (−£26,
   −£85 to +£34), +£7,276 (+£49, +£17 to +£80). The gain is larger than I said because it is mostly step 1's
   loss coming back, which I had not predicted either.
9. *Tests turn down more opportunities really worth taking, in every setting.* **Wrong in two**: 3 → 3, 5 → 9,
   0 → 0.

By the rule written beforehand step 2 stays: in no setting did the money after tests fall by more than chance.

**Both steps together, against the code before (`616ba2b`).**

| | Usual | Person differs | Harsh |
|---|---|---|---|
| Go-aheads at the first verdict, before → after | 52 → 38 | 58 → 34 | 43 → 28 |
| of those, lost money | 23 → 13 | 29 → 17 | 36 → 23 |
| of those, really worth taking | 29 → 25 | 29 → 17 | 7 → 5 |
| "Test first" | 60 → 101 | 56 → 96 | 53 → 82 |
| Paid for tests | £5,342 → £8,651 | £4,151 → £7,439 | £4,582 → £7,410 |
| After a test: turned down a real loser | 50 → 85 | 38 → 62 | 46 → 70 |
| After a test: turned down one worth taking | 2 → 3 | 5 → 9 | 0 → 0 |
| After a test: went on with a good one | 7 → 11 | 8 → 18 | 4 → 6 |
| After a test: went on with a loser | 1 → 2 | 5 → 7 | 3 → 6 |
| Earned at the first verdict | £82,686 → £83,713 | £117,788 → £100,084 | −£262 → £3,813 |
| Earned after tests, every test paid for | £119,218 → £120,533 | £211,651 → £208,916 | £5,050 → £5,980 |
| Opportunities with another verdict or reason | 55 | 54 | 47 |

Per world, from the rows: at the first verdict +£7 (−£46 to +£59), −£118 (−£230 to −£6), +£27 (−£15 to +£70);
after tests +£9 (−£29 to +£47), −£18 (−£76 to +£40), +£6 (−£30 to +£42). The benchmark's own comparison of the two
records (`bench --compare`, resampled intervals) agrees: at the first verdict +£7 (−£47 to +£59), −£118 (−£243 to
−£13), +£27 (−£15 to +£71); after tests +£9 (−£30 to +£47), −£18 (−£85 to +£27), +£6 (−£30 to +£40). The fall at
the first verdict where the person differs is what a test before a go-ahead does to that column: a test earns
nothing until it is run. After tests, **every interval holds zero**.

The same comparison for the plain rules that use the system's belief, which moved with step 1 and not with step
2: going ahead whenever the average is above zero ("sim-mean") earned less, −£78 a world (−£127 to −£39), −£27
(−£64 to +£11), −£93 (−£147 to −£48), which is the doubt that raises value seen without the rest of the system;
with tests followed it is +£9, +£14, +£8, every interval holding zero. The system with every page relabelled as
research ("all-trusted") runs through both steps and moved with them: +£11 (−£104 to +£106), −£48 (−£161 to
+£44), +£90 (+£27 to +£154). It gained by more than chance in the harsh setting; I have not looked into which
opportunities account for that.

Where the money after tests went, in the three settings:

- A go-ahead before, a test first now: 16, 25 and 17 opportunities, of which 12, 13 and 15 really lose. +£5,774,
  −£2,062, +£5,088. Where the person differs from the market the test is a poorer guide: it turned down 3 worth
  taking and let 3 losers through.
- Turned down before, a test first now: 27, 16 and 16 opportunities. The tests cost £2,040, £1,587 and £1,836;
  2, 2 and 0 of the opportunities were really worth taking and 1, 1 and 0 went ahead after the test. −£1,942,
  −£584, −£1,836. This is the upper end of the doubted source being paid for.
- Newly a go-ahead at once: design in worlds 23 and 131 (usual and harsh) and in world 43 (person differs). All
  lose. −£2,692, −£433, −£2,634.

**What stays, and what I think of it.** Both steps stay, by the rules written before the runs. I say plainly that
the rule for step 1 ("whatever the money does") was written on prediction 5, which was wrong. Step 1 alone would
have been a loss and I would not keep it alone. It stays because step 2 works through it: with the belief of
before, the rule would have reached 2, 10 and 3 go-aheads, and with this one it reaches 19, 26 and 19. The spread
of 1 is where I put it before the runs. I have not added a rule that the higher figure is the wrong one.

**What this leaves open.**

- Doubt that raises value. A source that may be wrong now makes some opportunities look better, 2, 1 and 2 of
  them enough to go ahead, and 27, 16 and 16 enough to pay for a test that almost always says no. Two honest
  repairs are in sight and neither is made here. One is in the model: a price well above the market's with as
  many clients saying yes as at the market's price is not a real possibility, and the templates treat the two as
  unrelated. The other is in the decision: let doubt about a source add to the reasons for checking and never to
  the value of acting unchecked. Each needs its own plan and predictions first.
- 8 of the 17 still go ahead at once and lose. The worth of asking is worked out against the chance that the
  source is wrong, and for a source of the stronger kinds that chance is too small to pay for the asking.
- Tests asked for rose by half to two thirds for no measured gain. Where the benchmark's people differ from the market,
  a test's answer misleads more often (9 turned down that were worth taking, 7 losers let through).
- The question that was displaced in world 131: asking the person a free question should not depend on how wide
  the price is. The order of questions needs looking at.

**What this cannot show.** Development seeds, read many times; I wrote the benchmark and the system. The
benchmark's wrong sources always overstate, which flatters the lower half of this belief and makes its upper half
pure cost. No model has been run against any of this. The confirmation run on seeds from 20,001 is next, once,
for repairs 5 to 10, 9 and this one together.

### C1. Confirmation run on seeds 20,001 to 20,150: what I expect (12 December 2026)

Every repair since the held-out run (5 to 10, 9 and E12) was judged on development seeds 1 to 150, which I have
read many times. This run is the same benchmark on 150 worlds from seed 20,001, three settings, which no code was
ever run on. It is run once, at commit `77ef7fd`:

`node src/cli/main.ts bench --split dev --worlds 150 --regime all --from 20001 --out bench/records/track-a-v2-confirmation-seeds-20001-20150.json`

The run was started a few minutes before this was written. Its output had not been read when this was committed.

**What it can show.** How the system as it now stands does against the plain rules on worlds it was not changed
on, and whether its ranges and forecasts hold there. **What it cannot show.** What any one repair did: there is no
record of the earlier code on these seeds, and I will not make one, because running old versions on a block until
the comparison looks right is how a fresh block stops being fresh. Nor does it say anything about real people:
the worlds come from the same generator, which I wrote.

Figures in brackets are the development seeds' (`…-one-source.txt`). "With tests followed" is the arm in which a
proposed test is run, paid for and reported, and the system looks again.

1. *Usual setting.* With tests followed, the system earns more per world than going ahead on a positive average
   with no test ("sim-mean"), and the interval leaves out zero (+£347, +£169 to +£562).
2. *Usual setting, against the same plain rule with tests followed* ("sim-mean-follow"): the difference is
   positive and under £100 a world (+£34). I do not predict that its interval leaves out zero.
3. *Where the person differs from the market.* With tests followed, the system is not told apart from either
   plain rule: both intervals hold zero (+£55 and −£3). At the first verdict alone it earns less than "sim-mean"
   by more than chance (−£671).
4. *Harsh setting.* With tests followed it earns more than "sim-mean" by more than chance (+£192), and it is not
   shown to beat doing nothing: that interval holds zero (+£40, −£103 to +£226).
5. *Every setting.* With tests followed it is above going ahead on everything and below knowing the truth, both
   by more than chance.
6. *Ranges and forecasts, usual setting.* The 5% to 95% range of a payoff forecast holds the real payoff 88% to
   97% of the time (94%). Ranges for a figure taken from evidence hold the truth more than 90% of the time, which
   is too often (97%); ranges taken from a usual range hold it 75% to 87% of the time (81%).
7. *Go-aheads at the first verdict that lose money.* 25% to 45% of them in the usual setting (13 of 38), more
   than 70% in the harsh one (23 of 28).
8. *Pages dated after the day of the hunt that were opened:* none.

What would count against the development results: 1 or the first half of 4 failing, or the system with tests
followed falling below "sim-mean-follow" by more than chance in any setting.

### C1, result (12 December 2026)

Record: `bench/records/track-a-v2-confirmation-seeds-20001-20150.json` and `.txt`. Run once, at `77ef7fd`. Figures
are pounds per world with the benchmark's own 95% intervals. The three columns are the usual setting, the one
where the person differs from the market, and the harsh one.

The worlds drawn were kinder than the development block: 66, 73 and 27 of 300 opportunities were really worth
taking, against 51, 56 and 12.

| Way of deciding | Usual | Person differs | Harsh |
|---|---|---|---|
| The system, first verdict alone | 1,185 (628 to 1,907) | 1,155 (540 to 1,938) | 228 (44 to 479) |
| The system, its tests run and followed | 1,552 (891 to 2,350) | 1,628 (894 to 2,521) | 220 (30 to 477) |
| Go ahead on a positive average, no test ("sim-mean") | 1,373 (746 to 2,180) | 1,432 (727 to 2,299) | 96 (−109 to 370) |
| The same rule with the system's tests followed | 1,533 (872 to 2,331) | 1,619 (892 to 2,506) | 177 (−13 to 439) |
| The system with every page relabelled as research | 1,075 (539 to 1,784) | 1,046 (476 to 1,751) | 232 (49 to 482) |
| A spreadsheet on the figures as printed | 1,336 (723 to 2,121) | 1,304 (628 to 2,139) | 150 (−44 to 412) |
| Go ahead on everything | 716 (69 to 1,522) | 875 (159 to 1,733) | −740 (−991 to −439) |
| Knowing the truth | 1,984 (1,267 to 2,838) | 2,421 (1,494 to 3,573) | 577 (273 to 998) |

| The system with tests followed, less | Usual | Person differs | Harsh |
|---|---|---|---|
| "sim-mean" | **+179 (60 to 347)** | **+196 (90 to 321)** | **+124 (74 to 178)** |
| "sim-mean" with tests followed | +19 (−0 to 39) | +9 (−18 to 36) | **+43 (21 to 68)** |
| the spreadsheet | **+216 (72 to 401)** | **+324 (130 to 573)** | **+70 (7 to 149)** |
| going ahead on everything | **+836 (678 to 1,030)** | **+753 (566 to 975)** | **+960 (835 to 1,084)** |
| doing nothing | **+1,552 (903 to 2,306)** | **+1,628 (884 to 2,428)** | **+220 (30 to 465)** |
| knowing the truth | **−432 (−602 to −292)** | **−792 (−1,369 to −405)** | **−357 (−533 to −210)** |

| The system's first verdict alone, less | Usual | Person differs | Harsh |
|---|---|---|---|
| "sim-mean" | −188 (−522 to 71) | −277 (−723 to 58) | **+132 (56 to 206)** |
| "sim-mean" with tests followed | **−348 (−745 to −35)** | **−464 (−988 to −83)** | +51 (−10 to 101) |
| the system with every page relabelled as research | +110 (−14 to 265) | **+109 (4 to 295)** | −4 (−32 to 20) |

Go-aheads and how many lost money: the system at its first verdict 43 and 12, 48 and 16, 35 and 22; with tests
followed 68 and 19, 69 and 21, 51 and 33; "sim-mean" 115 and 61, 126 and 72, 95 and 77; "sim-mean" with tests 89
and 36, 97 and 41, 73 and 53. A test was run on 102, 99 and 85 opportunities, at £52, £48 and £40 a world with the
person's hours counted.

**Against what I wrote beforehand.**

1. *Usual: ahead of "sim-mean" by more than chance.* Right, and by about half of what the development seeds
   showed (+£179 against +£347).
2. *Usual, against "sim-mean" with tests: positive, under £100.* Right: +£19, and the interval touches zero.
3. *Person differs: not told apart from either plain rule with tests followed; behind "sim-mean" at the first
   verdict by more than chance.* **Wrong on two of three.** It is ahead of "sim-mean" by more than chance (+£196,
   +£90 to +£321), and at the first verdict it is behind by an amount that chance could give (−£277, −£723 to
   +£58). Against "sim-mean" with tests it is not told apart, as said.
4. *Harsh: ahead of "sim-mean" by more than chance, not shown to beat doing nothing.* The first half is right.
   The second is **wrong**: +£220 (+£30 to +£465). This block's harsh worlds hold 27 opportunities worth taking
   where the development block's held 12.
5. *Above going ahead on everything and below knowing the truth, everywhere.* Right.
6. *Ranges and forecasts, usual.* Right: payoff forecasts hold the real payoff 96% of the time, ranges from
   evidence hold the truth 99% of the time (too often), ranges from a usual range 81%.
7. *Losing go-aheads at the first verdict.* Usual right (12 of 43, 28%). Harsh **wrong**: 22 of 35, 63%, where I
   said more than 70%.
8. *Pages dated after the day of the hunt that were opened: none.* Right.

Nothing I named as counting against the development results happened.

**What it shows.**

- *With its advice followed to the end, the system earned more than the plain rule without tests, in all three
  settings, on worlds it was never changed on.* The held-out run of the first version (E2) had it behind that rule
  in two settings of three. That is the first result here a statement can rest on since E2, and it is a statement
  about generated worlds.
- *Nearly all of that is the tests.* Give the plain rule the same tests and the system is ahead by £19, £9 and £43
  a world, by more than chance only in the harsh setting. The audits, the evidence bar, the price on risk and the
  weighing of sources together add an amount this benchmark sees in one setting of three. What they do change is
  who loses: with tests followed the system went ahead on 19, 21 and 33 opportunities that lost money, the plain
  rule with the same tests on 36, 41 and 53. A sum of pounds gives no credit for that, as E2 already said.
- *Without the tests the system is not better than the plain rule.* A person who takes the first verdict and runs
  nothing got £188 and £277 a world less than "sim-mean" in two settings (chance could give either) and £132 more
  in the harsh one. Against the plain rule with tests, the first verdict alone is behind by more than chance in
  two settings. The system's worth here lies in tests that a person has to be willing to run.
- *Weighing sources earned little.* First verdict against the same system with every page read as research:
  +£110 (−£14 to +£265), +£109 (+£4 to +£295), −£4 (−£32 to +£20). It kept off the 7, 13 and 7 opportunities
  whose price was printed only on a sales page (went ahead on 0, 2 and 0; the spreadsheet on 7, 10 and 6).
- *Forecasts are too hopeful where the world is worse than the usual ranges say.* In the harsh setting the 5% to
  95% range held the real payoff 76% of the time, with 23% of payoffs below it, and the stated chance of a loss
  was no better than stating the share that lost (Brier 0.063 against 0.065). Ranges taken from a usual range held
  the truth 63% of the time there. Nothing the system reads before outcomes come back can tell it that a market
  is worse than usual; the mechanism meant for it, learning from recorded outcomes, is not exercised by this
  benchmark.
- *Ranges from evidence are too wide where people are like the market* (99% and 97% where 80% is claimed) and
  about right where they differ (84%). Too wide a range costs tests.
- *E12's rule, read inside this record.* The rule "a test worth its cost comes first" took 26, 15 and 17
  opportunities that would have gone ahead. In the usual setting 16 of the 26 were really worth taking, not the 3
  of 19 of the development block; after the test the system went on with 15 (5 lost) and turned down 11 (5 of
  them worth taking). On those opportunities going ahead at once would have earned £225, £279 and −£4 a world,
  and testing first earned £211, £331 and £17. These are sums from one record with no interval, and they agree
  with the development seeds: no gain that can be told from none.

**What it does not show.** What any one repair did, since no earlier version was run on these seeds. Anything
about a real market or a real person: the worlds follow the system's own formulas, a wrong start in them is always
cheap (`docs/CRITIQUE.md` 2.3), and the author of the generator is the author of the system. Anything about the
system with a language model in the loop: none was run. This block is now used. The next fresh one starts at seed
30,001.

### E13. Does learning from results help? Plan, written before the arm was built or run (12 December 2026)

Commit `6cc49c7` gave the system a way to learn: a forecast of an input keeps what it rested on, and what the
forecasts and the person's own tests came to moves where the usual range for that input starts next time
(`docs/adr/0013-learning-from-outcomes.md`). Its tests show that the arithmetic is the arithmetic. They do not
show that it helps. This experiment is to find out, and it is written down before any code of it exists.

**What is run.** A *career* is twenty worlds in a row in one setting, met by one system. After each world the
system keeps two things, both of which a real person would have: what the tests it advised came to, and, for each
opportunity it ended by going ahead with, what the first look at the first stage showed for the inputs it had
forecast. That look is the world's own account of a trial (`trialStops`): a count at the true rate over the goes
this world's trials really make, or a reading with this world's own error, which the system is never told. The
true value itself is never shown to it. Nothing else carries over: not the person, the pages or the answers.
Results from one world are kept apart from the inputs of the next even where two people own the same kind of
thing, because they are two people's things.

Each career is run twice on the same worlds: once learning, once with learning switched off. The first world of a
career is the same in both by construction, and so is every world until three results of one kind are in.

**What can be learned at all, known now.** Only an input that has a forecast and a usual range. In these worlds
that is two figures: the share of offered time that gets rented, and the share of contacts who become clients.
Prices have no usual range. Costs, hours and repeat business have no forecast. The harsh setting is wrong about
those too (costs 1.4 times, hours 1.3 times, repeat business half), and the mechanism as built cannot learn it.

**Three faults found by reading, repaired before any run.** (1) An input that appears in a plan and in a joined
plan gave two results from one test; a result is now counted once per input. (2) "None rented in twelve days"
was taken as an exact share of zero, which lies at the far end of the log-odds scale. A forecast of a counted
share now keeps over how many goes the first stage counts it, and the outcome is read as that count. (3) No
single result may count for more than three spreads of its forecast, whatever was typed.

**Seeds.** Seeds 1 to 140 (seven careers a setting) while building. Then seeds 30,001 to 30,300, fifteen careers
a setting, which nothing has been run on, once.

**What is measured.** (a) Money per world with tests followed, learning less not learning, world by world, over
worlds 2 to 20 of each career; the interval comes from resampling whole careers, since worlds in a career are not
independent. (b) The lesson in force at the end of each career for each of the two figures, on the log-odds
scale. (c) For the two figures where no honest page was read, so that the range rests on what is usual alone: how
often the 10% to 90% range holds the truth, worlds 8 to 20, both arms. (d) Go-aheads that lose money, both arms.

**What I expect.**

1. *Harsh setting, direction.* The truth lies 0.80 lower on the log-odds scale than the usual ranges say. At the
   end of a career the lesson for each of the two figures points down in at least 12 of 15 careers.
2. *Harsh setting, size.* The mean lesson at the end is between a quarter and three quarters of that gap (−0.20
   to −0.60). It cannot be all of it in twenty worlds: the belief starts at "no shift" with half a usual spread
   of doubt, and most forecasts rest on pages, which teach little about the usual range.
3. *Usual setting.* The mean lesson at the end is within 0.15 of zero for both figures.
4. *Money, usual setting and where the person differs from the market.* The interval of the difference holds
   zero in both. I predict no direction.
5. *Money, harsh setting.* The difference is positive and under £100 a world. I do not predict that its interval
   leaves out zero: pages already carry the harsh truth for most figures, and what the pages do not carry
   (costs, hours) is not learned.
6. *Ranges resting on what is usual alone, harsh setting.* Without learning they hold the truth less than 70% of
   the time; with learning more often, by at least five points. There will be few such cases, so this is loose.
7. *Go-aheads that lose money, harsh setting.* No more with learning than without.

**What would count against it.** Learning earning less than not learning by more than chance in the usual
setting or where the person differs; or lessons in the harsh setting pointing up as often as down. Either means
learning stays off by default until it is understood.

**What this cannot show.** The harsh setting is off by a fixed amount on exactly the scale the mechanism learns
on. Real usual ranges are wrong in messier ways, and I wrote both the generator and the learner. A result here
says the mechanism does what it was built to do in the case it was built for, and whether it does damage where
nothing is wrong. It says nothing about real ventures.

### E13, on the practice seeds, written before the fresh run (12 December 2026)

Seeds 1 to 140, seven careers of twenty worlds a setting, 1,000 draws, the arm as committed just before this note.

| Setting | Results kept a career (rented time, clients) | Careers with a lesson in force (of 7) | Worlds where learning changed the money | Difference a world |
| --- | --- | --- | --- | --- |
| usual | 2.4, 1.0 | 3, 0 | 0 of 133 | £0 |
| person differs | 2.6, 1.7 | 3, 1 | 1 of 133 | £0 (£0 to £1) |
| harsh | 1.3, 0.9 | 1, 0 | 0 of 133 | £0 |

**Learning changed almost nothing, because the system keeps almost nothing to learn from.** A lesson needs three
results of one kind. Twenty worlds, forty opportunities, leave one to three. I had not counted this before writing
the predictions, and should have. Three causes, each found by looking at what was kept:

1. *A result is kept only for what the system tries.* It went ahead with 44, 53 and 35 of 266 opportunities. Where
   the usual ranges are most wrong it goes ahead least, so it learns least where there is most to learn.
2. *Every test it advised was of a price* (look up comparable listings, ask a client). Prices have no usual range,
   so a test of one teaches nothing here. No world's advice was to test rented time or take-up itself.
3. *About two services in three belong to someone with an audience.* The template then swaps the usual share of
   contacts who buy (about 2%) for a declared one for people whose contacts know their work (about 9%), and marks
   that figure as **the person's own**. The learner leaves the person's own figures alone, rightly, so this range
   is neither moved by a lesson nor counted as a result. It is also the range that misses the harsh truth most: in
   60 harsh practice worlds the truth lay under it in 23 of 39 cases.

The third is a fault in the system, not in the experiment, and it is worse than a missed lesson. The person said
they have an audience. They never said nine in a hundred of them buy. The report shows that figure as theirs, and
the audits count it as a measured input. It is fixed next, as a change of its own, measured before and after
(`docs/NEXT_ACTIONS.md`). It is left as it is for this run, which is of the learner as planned.

**A fault in the arm's own measure, fixed before the fresh run reported.** Measure (c) counted every range no page
had settled as "resting on what is usual", which swept in the audience figure above. Counted properly, only 14 to
18 ranges a setting rest on what is usual alone in worlds 8 to 20, and in the harsh setting they hold the truth 12
times in 14. The usual ranges are wide: a truth 0.8 lower on the log-odds scale is mostly still inside. The 52% I
would otherwise have reported for the harsh setting was the audience figure's failure, not the usual ranges'.

The run on seeds 30,001 to 30,300 was started once with the miscounted measure and stopped before any setting had
finished or a record was written. Nothing of it was read. It is run below with the measure corrected and the
system as it was.

**What I now expect of the fresh run, said before it.** Predictions 1, 2, 5 and 6 fail: lessons will seldom be in
force, the money will not differ, and the usual ranges already hold the harsh truth more than 70% of the time.
Predictions 3, 4 and 7 hold, but only because nothing moves. It is run as written all the same: the plan said so,
and "nothing happens" should be a number.

### E13, result: learning from results did nothing measurable in twenty worlds (12 December 2026)

Seeds 30,001 to 30,300, fifteen careers of twenty worlds a setting, 1,000 draws, run once, system unchanged from
the practice seeds. Records: `bench/records/e13-careers-seeds-30001-30300-<setting>.json` and `.txt`; the practice
runs beside them as `e13-careers-dev-seeds-1-140-…`.

| | usual | person differs | harsh |
| --- | --- | --- | --- |
| Money a world, learning | £1,584 | £1,665 | £433 |
| Money a world, not learning | £1,581 | £1,665 | £432 |
| Difference (interval over careers) | £3 (−£0 to £9) | −£0 (−£1 to £0) | £1 (£0 to £3) |
| Worlds where the money differed | 6 of 285 | 2 of 285 | 2 of 285 |
| Rented time: careers with a lesson in force, down / up | 11: 4 / 7 | 11: 5 / 6 | 7: 5 / 2 |
| Rented time: mean lesson, results a career | +0.04, 3.1 | +0.01, 3.6 | −0.02, 2.3 |
| Clients: careers with a lesson in force, down / up | 6: 3 / 3 | 5: 1 / 4 | 2: 2 / 0 |
| Clients: mean lesson, results a career | −0.00, 1.8 | +0.02, 2.1 | −0.00, 1.3 |
| Usual-only ranges holding the truth, learning / not | 87% / 87% of 39 | 79% / 76% of 42 | 74% / 74% of 39 |
| Went ahead, of which at a loss: learning | 121, 35 | 142, 46 | 99, 60 |
| Went ahead, of which at a loss: not learning | 120, 35 | 142, 46 | 100, 61 |

Against what I wrote down beforehand:

| # | Prediction | Result |
| --- | --- | --- |
| 1 | Harsh: the lesson points down in at least 12 of 15 careers, for each figure | **Failed.** 5 of 15 and 2 of 15 |
| 2 | Harsh: mean lesson between −0.20 and −0.60 | **Failed.** −0.02 and −0.00 |
| 3 | Usual: mean lesson within 0.15 of zero | Held: +0.04 and −0.00 |
| 4 | Usual and person differs: the money interval holds zero | Held in both |
| 5 | Harsh: money difference positive and under £100 a world | Held in the letter only: £1, from 2 worlds of 285. That is no gain |
| 6 | Harsh, usual-only ranges: hold the truth under 70% without learning, 5 points more with | **Failed** both halves: 74% and 74% |
| 7 | Harsh: no more losing go-aheads with learning | Held: 60 against 61 |

Neither of the two things I said would count against it happened: learning did not earn less by more than chance
anywhere, and in the harsh setting lessons pointed down 7 times and up twice. But the three predictions that said
learning would *do* something all failed, and the four that held did so because almost nothing moved.

**What this says.** The mechanism is harmless and, at this length, useless. A career of twenty worlds leaves two or
three results for the commoner figure and one or two for the other; a lesson needs three; and a lesson made of
three results is small (the ones that formed averaged 0.06 to 0.10 on the log-odds scale, against a harsh gap of
0.80) and as likely to be noise as signal (in the usual setting, where there is nothing to learn, rented time
ended with a lesson in 11 careers of 15, 7 up and 4 down). The prediction of −0.20 to −0.60 was not a little
wrong. I wrote it without counting how many results a career would keep, which the practice seeds showed in ten
minutes once the arm existed.

**Why it is starved**, from the practice seeds (above): results come only from what the system goes ahead with;
every test it advises is of a price, which has no usual range to learn about; and the commonest service case
carries a figure wrongly marked as the person's own, which the learner rightly will not touch.

**What stays, and what does not follow.** Learning stays on (`learn: false` switches it off): nothing here shows
harm, a lesson is bounded and shown beside the range it moved, and it acts only where three results of a kind
exist. That is a decision to leave a harmless thing in place, not evidence that it works. Nothing in this
repository shows that Morph Hunter gets better with use. The claim in the specification's section 14 is still
unmet, now with a number against it instead of a stub.

**What would have to change for learning to matter**, in order of what I would try: (1) fix the mislabelled
audience figure, so the commonest service case can be learned about and asked about at all; (2) let a result
teach about more than its own figure: pool across figures of a kind the way pages are already pooled, so that
"this market's shares run low" is one lesson fed by every share; (3) learn from tests as well as go-aheads by
advising tests of shares where the value of information says so, which today it never does in these worlds;
(4) only then a longer experiment, with its own plan and its own seeds. None of these is done.

**What this cannot show.** As planned: generated worlds, by the system's author, off by a fixed amount on the
learner's own scale. A null here is a null in the easiest case there is.

### E14. What it costs to stop calling an assumed figure the person's own: plan, written before the fresh run (12 December 2026)

**The change** is ADR 0014 (commit `ad6e7e0`). For a person taken to have clients already, the share of contacts
who buy is swapped for a kinder range. Until now that range was marked as the person's own word, so the report
said "you told me" beside it, no check asked for it to be measured, and the unfavourable case left it alone. Now it
is marked as what is typical for people who start with buyers, pages about cold contact do not speak to it, the
unfavourable case stresses it, and where enough is at stake the system asks for a test of thirty contacts before
going ahead. The range itself is the same.

**What is and is not being measured.** That the report no longer says "you told me" about a figure nobody gave is
pinned by tests, and is not up for a vote: a wrong label is wrong whatever it earns. What the benchmark can price
is the rest of the change, mainly the test the system now asks for. Before is the code at `bcfb36e`, after is the
code at `ad6e7e0`, the same worlds, 1,000 draws, all three settings.

**Practice seeds 1 to 150** (already used many times; run to learn what to expect, not as evidence). Payoff per
world, before and after:

| | Usual | Person differs | Harsh |
| --- | --- | --- | --- |
| The system, no tests | £558, £558 | £667, £609 | £25, £28 |
| The system, tests followed | £804, £802 | £1,393, £1,284 | £40, £39 |
| The plain rule, tests followed | £770, £768 | £1,396, £1,287 | £1, −£0 |
| Tests run in 150 worlds | 103, 105 | 102, 107 | 84, 85 |
| Worlds where any of these three changed | 2 | 5 | 1 |
| Paired difference, tests followed (95% interval) | −£1 (−£3 to £0) | −£109 (−£322 to −£1) | −£1 (−£2 to £0) |

Half the people in these worlds have clients, and every world has a service, yet the change touches one to five
worlds of 150. The reason is that a service puts little money at risk, so in most worlds the evidence bar asks for
nothing more than it did.

Where it does touch, three things happen. (1) Without tests the system holds back where it used to go ahead: four
plans, three of which would have paid (£4, £2,238 and £6,478) and one that lost £396. (2) With tests followed it
pays for one more test, £52 to £164 a time, and ends at the same verdict. (3) In one world, seed 124 of the
second setting, the new test changed more than the verdict. Seven of thirty contacts bought, well above the
assumed share. The system then cut contacts from 60 a month to 20, because at its assumed hours per job (4 to 30,
most likely 10; nobody measured it) that many buyers would not fit in the person's hours. The jobs truly took
under 6 hours, and the cut gave up £15,882 of a £46,709 payoff. That one world is 97% of the difference in the
second setting. Before the fix no test was run there, the share stayed low in the system's eyes, and it never
thought the hours would bind.

I am not changing how settings are chosen on the strength of one practice world. It is a fair result of acting on
a figure nobody measured, and it is listed as a limitation: the system picks a setting once, and does not yet say
"start here and raise it when you know how long a job takes"; nor can a plan change once started in these worlds.

**Fresh seeds 40,001 to 40,150**, run once, before and after, all three settings. What I expect:

1. The change alters what any of the three arms above earns in at most 8 worlds of 150 in each setting.
2. Without tests, the system goes ahead on no more plans than before in any setting, and on at most 4 fewer.
3. With tests followed, the count of plans gone ahead with is within 2 of before in each setting, and test
   spending rises by under £6 a world.
4. With tests followed, the paired difference in the usual and harsh settings is between −£10 and +£5 a world.
5. In the second setting, all but at most two of the changed worlds change by less than £200, the price of a
   test. Whether a large one turns up, and which way it points, I cannot say from one practice world. If one does,
   I expect it to come from a setting changed after the new test's result.
6. The plain rule with tests followed moves with the system: the gap between the two changes by under £5 a world
   in each setting.
7. Without tests, the plans newly held back are mostly ones that would have paid in the first two settings, and
   at least as often losers as winners in the harsh one.

**What would count against the bar's new demand** (not against the label): a loss with tests followed whose
interval excludes £0 in two or more settings, or more plans gone ahead with at a loss. If that happens the thing to
look at is whether the test asked for is worth its cost to this person, which the value-of-information step
already computes, and not whether to put the false label back.

**What this cannot show.** Whether a real person with clients converts better than a stranger, or by how much: the
kinder range is the template author's, and in these worlds the truth is drawn from that same range, so the
benchmark flatters it. Generated worlds, by the system's author.

### E14, result: the truer label costs a few pounds a world, and the test it asks for bought nothing here (12 December 2026)

Seeds 40,001 to 40,150, never run before, run once: before (`bcfb36e`) and after (`ad6e7e0`), 1,000 draws, all
three settings. Records: `bench/records/e14-track-a-v2-seeds-40001-40150-*`. Payoff per world, before and after:

| | Usual | Person differs | Harsh |
| --- | --- | --- | --- |
| The system, no tests | £777, £747 | £1,564, £1,444 | £56, £43 |
| The system, tests followed | £926, £918 | £2,101, £2,099 | £14, £12 |
| The plain rule, tests followed | £906, £899 | £2,091, £2,089 | −£34, −£36 |
| The plain rule, no tests | £681, £681 | £1,756, £1,756 | −£148, −£148 |
| Paired difference, no tests (95% interval) | −£29 (−£88 to £0) | −£120 (−£311 to £0) | −£12 (−£37 to £0) |
| Paired difference, tests followed | −£8 (−£22 to £0) | −£2 (−£5 to £0) | −£2 (−£5 to £0) |
| Went ahead, no tests | 54, 53 | 49, 47 | 43, 42 |
| Went ahead with tests, of which at a loss | 77, 18 both times | 81, 18 both times | 62, 41 both times |
| Tests run | 93, 96 | 106, 109 | 89, 91 |
| Worlds where anything changed | 3 | 3 | 2 |

Against what I wrote down beforehand:

| # | Prediction | Result |
| --- | --- | --- |
| 1 | At most 8 worlds of 150 change in each setting | Held: 3, 3 and 2 |
| 2 | Without tests: no more go-aheads, at most 4 fewer | Held: 1, 2 and 1 fewer |
| 3 | With tests: go-aheads within 2 of before, test spending up by under £6 a world | Held: the same counts; up £2.08, £2.88 and £1.73 |
| 4 | With tests, usual and harsh: between −£10 and +£5 a world | Held: −£8 and −£2 |
| 5 | Second setting: all but two changed worlds change by under £200; a large change, if any, comes from a setting changed after the new test | Held: −£38, −£64 and −£204, each the price of the test. The large one turned up in the usual setting instead (−£908, seed 40,131), from where I said: contacts cut from 60 to 20 after the test |
| 6 | The plain rule with tests moves with the system, gap changes by under £5 | Held: the gap did not change at all |
| 7 | Without tests, plans newly held back mostly would have paid in the first two settings; in the harsh one losers at least as often as winners | First half held: 3 of 3 would have paid (£4,394, £7,402, £10,618). **Second half failed**: the one plan held back in the harsh setting would have paid £1,850 |

**Read by the letter**, neither thing I said would count against the bar's new demand happened: every interval
with tests followed reaches £0, and not one more plan went ahead at a loss. I do not think the letter is the
honest reading. The intervals reach £0 only because so few worlds change that a resample can miss them all. Every
world that changed, changed for the worse, in the practice run and in this one.

**What it says.**

- *The forecast did not move.* The plain rule without tests earned the same to the pound in every world. What
  changed is what the system asks for before it says yes.
- *For someone who will not run the test, the caution costs.* Four plans were held back that used to go ahead, and
  all four would have paid. That is £12 to £120 a world, carried by two or three worlds in 150.
- *For someone who runs it, the test bought nothing.* Eight more tests were run across the three settings, at £38
  to £204 each. None turned a go-ahead into a pass or a pass into a go-ahead. In the harsh setting one of them
  (seed 40,121) was run on a plan that then went ahead and lost money anyway.
- *Twice the test's result led the system to cut contacts from 60 a month to 20, and both times the cut lost
  money*: £15,766 in practice world 124 and £856 in world 40,131. In both, the jobs took about half the hours the
  system assumed. Hours per job is a figure the person knows and the system never asked for before cutting.
  (In a third world, 40,121, the same cut was right, and was made before and after alike.)

**Why the test could not pay here.** In these worlds a person who has clients has a true share drawn from the very
range the system assumes for them. A test of thirty contacts, weighed against a range worth forty-four, seldom
moves the answer far enough to change a verdict. The benchmark has nobody whom the system wrongly takes to have
buyers, which is the person the test is for. So this run prices the caution and cannot show its use. I wrote that
down as a limit beforehand; it turned out to be the whole story.

**What stays, and why.** The label stays: it was never up for a vote. The demand for a test stays too, for now,
on a weaker footing than I would like. The reason is consistency and nothing measured: every other figure nobody
has measured is treated this way once enough is at stake, and an exception for the one figure the template's
author felt hopeful about is how the fault arose. The cost is on record: about £2 to £8 a world for someone who
follows the advice, more for someone who does not, and no gain shown.

**What should change next**, none of it done: (1) before a setting is changed because of a figure the person
could simply tell us, ask them; (2) let the evidence bar's demand answer to what the test is worth to this
person, which the value-of-information step already works out, instead of to the size of the stake alone;
(3) a benchmark person who is wrongly taken to have clients. If I build (3), it is a test written by the author
of the fix for the fix, and has to be read that way.

**What this cannot show.** As planned: whether a real person with clients converts better than a stranger, or by
how much. Generated worlds, by the system's author, in which the assumed range is the truth.

### E15. Asking before a setting is changed on a figure the person knows: plan, written before the fresh run (12 December 2026)

**The change** is ADR 0015 (commit `50e929f`). When changing one of a plan's settings looks clearly better, and
whether it is better turns on a figure the person knows and has not given, the change is no longer made on the
assumed figure. The setting stays, the figure is asked for, and the setting is decided on the answer. Before is the
code on `main` at `3d9542b`; after is `50e929f`. Same worlds, 1,000 draws, all three settings. In these worlds the
person answers what they are asked about their own things, truthfully, to two significant figures.

**Practice** (worlds already used; run to learn what to expect, not as evidence). The "before" figures for both
ranges are the E14 "after" records: the code is the same, and rerunning seeds 1 to 150 on `main` gave the same
payoffs to the penny. Payoff per world, before and after:

| | Usual | Person differs | Harsh |
| --- | --- | --- | --- |
| **Seeds 1 to 150** | | | |
| The system, no tests | £558, £558 | £609, £609 | £28, £28 |
| The system, tests followed | £802, £802 | £1,284, £1,389 | £39, £39 |
| Worlds where either changed | 0 | 1 | 0 |
| **Seeds 40,001 to 40,150** | | | |
| The system, no tests | £747, £748 | £1,444, £1,444 | £43, £45 |
| The system, tests followed | £918, £911 | £2,099, £2,102 | £12, £13 |
| The plain rule, tests followed | £899, £902 | £2,089, £2,092 | −£36, −£35 |
| Worlds where the system changed, no tests | 1 up | 0 | 3 up |
| Worlds where the system changed, tests followed | 1 up, 1 down | 2 up | 4 up, 1 down |
| Paired difference, tests followed (95% interval) | −£7 (−£22 to £0) | £3 (£0 to £8) | £1 (−£1 to £4) |
| Plans gone ahead with, tests followed (of which lost) | 77 (18), 75 (17) | 81 (18), 80 (17) | 62 (41), 59 (39) |
| Tests run | 96, 97 | 109, 109 | 91, 91 |
| Questions answered in the first conversation | 281, 287 | 286, 289 | 280, 288 |

What happened, world by world:

- **Seed 124, second setting** is the world the change was written for. The question is asked after the test
  result, the person says 5.8 hours a job, the setting stays at 60 contacts, and the £15,766 comes back. Nothing
  else in 450 world-settings of seeds 1 to 150 moves. One world is the whole of that £105.
- **Most of the rest are small and up.** Asked how long a job takes, the person gives a figure at which the plan is
  no longer worth going ahead with, and a plan that would have lost £50 to £170 is dropped (40,060, 40,071,
  40,103), or a smaller loss is made (40,096).
- **Seed 40,111 is the one that goes down, in two settings** (−£1,122 and −£106). Before, the system cut contacts to
  20 on its assumed hours and went ahead; the plan truly paid £1,122. Now it asks, the person says 12 hours a job,
  and at 12 hours and 60 contacts the plan is worth £58 by the system's figures, which it calls too small to
  bother with. It is rejected, and a rejected plan's settings are not tried, so the 20-contact version that would
  have cleared is never looked at. The truth was better than the system's figures because the price and repeat
  custom were both well above what it had estimated. Two things are mixed here: an honest answer that made a
  marginal plan look worse, and a gap of the system's own (it does not try a plan's settings before calling the
  plan too small). The second is listed in `docs/NEXT_ACTIONS.md` and is not changed here.
- **Seed 40,131, usual setting**, which E14 put down to hours per job: the person is now asked, says 5.7 hours, and
  the cut to 20 contacts is still made and still loses £856. E14's reading was wrong on this world. The cut rests
  on a price and repeat custom estimated too low, which no question to the person settles.

So in practice the change moves one to five worlds in 150, mostly by small amounts in the right direction, with
one large world each way in 900 world-settings. I am not adjusting anything on the strength of 40,111.

**Fresh seeds 50,001 to 50,150**, run once, before and after, all three settings. What I expect:

1. In each setting, what the system earns changes in at most 6 worlds of 150, with tests followed and without.
2. Across the three settings together, with tests followed, more of the changed worlds go up than down.
3. The paired difference with tests followed has a 95% interval that includes £0 in every setting. I do not expect
   to show a gain on 150 worlds: one large world either way decides the mean, and I cannot say which will turn up.
4. Tests run stay within 3 of before in each setting, and test spending within £2 a world.
5. With tests followed, the system goes ahead on no more plans than before in any setting and on at most 4 fewer,
   and on no more plans that lose.
6. Questions answered in the first conversation rise by at most 12 in 150 worlds in each setting.
7. The plain rule without tests changes in at most 2 worlds in each setting (it reads the system's simulation, and
   the simulation changes only where the person was asked something new).
8. If a single world changes by more than £500, it is one of the two kinds seen in practice: a setting kept
   because the person's hours allow it (up), or a marginal plan dropped as too small once the person's figure is
   in (down).

**What would count against the change:** a paired difference with tests followed whose interval lies wholly below
£0 in any setting, or more plans gone ahead with at a loss in any setting. If that happens the rule is kept off
the settings step until the too-small gap is closed, and that is said here.

**What this cannot show.** The person in these worlds knows how long a job takes and says so at once. A real person
may guess, and a guess comes back marked as their word. The true hours per job are drawn from the same range the
system assumes, so on average the assumption is right and the question can only help where one world happens to
sit far from the middle. Generated worlds, by the system's author; the change was written after looking at one of
them (seed 124).

Records: `bench/records/e15-track-a-v2-dev-seeds-1-150-after-*.{json,txt}` and
`bench/records/e15-track-a-v2-practice-seeds-40001-40150-after-*.{json,txt}`; their "before" is
`bench/records/e14-track-a-v2-dev-seeds-1-150-after-*` and `bench/records/e14-track-a-v2-seeds-40001-40150-after-*`.

### E15, result: one world in 450 moved, for the better; no gain that can be measured (12 December 2026)

Seeds 50,001 to 50,150, run once. Before is `main` at `3d9542b`; after is `7f54966` (the same `src/` as `50e929f`).
Payoff per world, before and after:

| | Usual | Person differs | Harsh |
| --- | --- | --- | --- |
| The system, no tests | £1,241, £1,241 | £513, £514 | £335, £335 |
| The system, tests followed | £1,439, £1,439 | £1,202, £1,203 | £302, £302 |
| The plain rule, no tests | £1,274, £1,269 | £1,137, £1,137 | £190, £190 |
| The plain rule, tests followed | £1,470, £1,470 | £1,230, £1,231 | £250, £250 |
| Worlds where the system changed, no tests | 0 | 1 up | 0 |
| Worlds where the system changed, tests followed | 0 | 1 up | 0 |
| Paired difference, tests followed (95% interval) | £0 (£0 to £0) | £1 (£0 to £2) | £0 (£0 to £0) |
| Plans gone ahead with, tests followed (of which lost) | 77 (26), 77 (26) | 70 (24), 69 (23) | 57 (41), 57 (41) |
| Tests run | 92, 92 | 106, 107 | 92, 92 |
| Test spending per world | £38.4, £38.4 | £44.4, £44.7 | £39.1, £39.1 |
| Questions answered in the first conversation | 298, 301 | 291, 294 | 296, 299 |

**The one world, seed 50,119, second setting** (a translation service; the person truly takes 13.2 hours a job).
Before, the system cut contacts from 60 a month to 20 in the first conversation, on the hours a job it assumed,
and said to go ahead; the plan truly lost £165. Now it asks first, the person says 13 hours, the verdict becomes
"test the price first", and after the test the plan is turned down. Without tests the world is £165 better; with
them £123, because the test cost £42. This is the kind of case the rule was written for, at a hundredth of the
size of seed 124.

**The predictions, one by one.**

1. Held. The system's earnings changed in 0, 1 and 0 worlds of 150.
2. Held, on a single world: one up, none down.
3. Held. £0, £1 and £0, every interval including £0.
4. Held. Tests 92 to 92, 106 to 107, 92 to 92; spending up 30p a world at most.
5. Held. The same number of plans gone ahead with in two settings and one fewer in the second, which was a loser.
6. Held. Three more questions in 150 conversations in each setting.
7. Held. The plain rule without tests changed in 1, 0 and 0 worlds.
8. Nothing to check for the system: no world moved by more than £500. The plain rule without tests did fall £752
   in one world (seed 50,038, usual setting), which is neither of the two kinds I named. There the person says 8.1
   hours a job, the cut to 20 contacts is no longer made, and the plan at 60 contacts has a simulated average above
   zero and a certainty equivalent well below it. The plain rule goes ahead and loses £752; the system asks for a
   test of the price and then turns the plan down, as it did before. So the system's own result is unchanged and
   the plain rule, which reads the system's simulation, is worse off for a setting the system left alone.

Nothing that I said would count against the change happened.

**What it comes to.** The rule does what it says and costs three questions in 150 conversations. It earns nothing
that can be measured: one world in 450 world-settings, about £1 a world in one setting. A setting whose change
turns on a figure the person could give is rare in these worlds. The case it was written after (seed 124, £15,766)
is one world in the 450 of the development range, and there is no such world in this range. I am keeping the rule
because the brief asks that a question be put when its answer changes a decision, and because it is cheap, not
because it was shown to pay. It should not be described as an improvement in earnings.

**What the same run says about the standing comparison**, which matters more than the change does. This is a third
range of worlds the system was never changed on, and its "before" column is `main` as merged. The system's payoff
per world less the plain rule's (95% interval):

| | Usual | Person differs | Harsh |
| --- | --- | --- | --- |
| Tests followed, less the plain rule without tests | £169 (£29 to £361) | £67 (−£46 to £181) | £112 (£43 to £201) |
| Tests followed, less the plain rule with the same tests | −£31 (−£162 to £44) | −£28 (−£108 to £31) | £52 (£28 to £81) |
| No tests, less the plain rule without tests | −£29 (−£139 to £68) | −£623 (−£1,299 to −£140) | £145 (£97 to £198) |

C1 (seeds from 20,001) and the E14 range (from 40,001) both had the system with its tests ahead of the plain rule
without tests in all three settings. Here it is ahead in two and not told apart in the second. Against the plain
rule given the same tests it is ahead only in the harsh setting, as in both earlier ranges. And where the person
differs from the market, the first verdict alone is behind the plain rule by more than chance for the second range
running (−£313 on the E14 range, −£623 here): the system holds back for a test where going ahead would have paid.
So "ahead in all three settings when its tests are run" is two ranges of three, not a settled finding, and the
largest thing the benchmark shows against the system is its first verdict in that second setting. That is now the
first next action.

**What this cannot show** is as in the plan: the person here knows the figure and gives it at once; generated
worlds; written by the system's author; the rule was written after looking at one of them.

Records: `bench/records/e15-track-a-v2-seeds-50001-50150-{before,after}-*.{json,txt}` and
`bench/records/e15-track-a-v2-seeds-50001-50150-compared-*.txt`. Seeds 50,001 to 50,150 are now used. The next
fresh range starts at 60,001.

### E16. The answer without the test: plan, written before the fresh run (12 December 2026)

**The question.** E14 and E15 both found the first verdict alone, with no test run, behind the plain rule where
the person differs from the market (£313 and £623 a world). Which rules give that money up, and does saying what
to do without the test get any of it back?

**What was read first, on development seeds 1 to 150** (`bench/records/e15-track-a-v2-dev-seeds-1-150-after-*`).
In the "person differs" setting the first verdict earned £609 a world and the plain rule £1,338. Where the plain
rule went ahead and the system did not, by the rule that decided:

| Rule that held the plan | Plans | Worth taking | The plain rule earned there, a world |
|---|---|---|---|
| `sales-only:test` (the only price is a seller's) | 15 | 7 | £534 |
| `test:worth` (clears as it stands; a test is worth more than it costs) | 26 | 13 | £127 |
| `bar:test`, `test:bar` (too little evidence for the stake) | 10 | | £142 |
| `too-small`, `test:value`, `test:stress` | | | -£75 |

The gap is a few worlds. World by world, the plain rule is ahead of the first verdict in 26 worlds and behind in
46; two worlds (seeds 124 and 6) carry £46,709 and £29,832 of it, both a data analysis service whose only price
came from a seller's page and turned out about right. With its tests run the system takes both.

**What was built** (ADR 0016). A verdict to test first now also carries what the same rules say with no test on
offer, and the report says it in one sentence under the test. Nothing else about the verdict changes. The
benchmark has a new arm, `hunter-untested`: the person who runs no test and does what that sentence says. The arm
`hunter` is as it was ("test first" counts as not going ahead), and on development seeds every earlier arm earned
to the pound what it earned in E15's record.

**What it did on development seeds** (`bench/records/e16-track-a-v2-dev-seeds-1-150-*`), a world, 95% interval:

| Setting | `hunter-untested` less `hunter` | less the plain rule | less the system with its tests run |
|---|---|---|---|
| usual | -£33 (-£72 to £13) | £69 (-£139 to £208) | -£277 (-£557 to -£46) |
| person differs | £131 (£22 to £257) | -£597 (-£1,385 to £2) | -£649 (-£1,414 to -£52) |
| harsh | -£43 (-£81 to -£11) | £137 (£20 to £236) | -£54 (-£162 to £21) |

It went ahead only from `test:worth` (as "clears") and from `test:stress` where the first stage can be undone.
Of the `test:worth` plans started without the test, 10 of 12 lost money in the usual setting, 12 of 25 where the
person differs, and 11 of 13 in the harsh one. So on development seeds the answer without the test is worth
having in one setting and costs a little in two: the plans a test is worth running on are the ones the system is
least sure of, and where its forecasts run hopeful (the harsh setting above all) most of them lose a first stage.
This is close to what the first verdict was before E12 put a worthwhile test ahead of a go-ahead.

**Why keep it, having seen that.** It is not a new rule and it does not replace the test. It tells a person who
will not test what the system's own figures say, which they are otherwise left to guess. The losses are first
stages that can be undone; the gains, where there are any, are whole opportunities. The test remains the advice,
and in every setting the system with its tests run earned more.

**The fresh run.** Seeds 60,001 to 60,150, three settings, once, with the code as committed at this plan. No
before-and-after is needed: both arms are in the one run, and the earlier arms were shown unchanged above.

**Predictions.**
1. Where the person differs, `hunter-untested` earns more than `hunter`. The development figure is £131; the
   fresh one will be positive but its interval may well include nothing, because it rests on a few large winners.
2. In the usual and the harsh settings it earns the same or a little less than `hunter`: between -£100 and £20 a
   world in each. In the harsh setting more likely clearly less.
3. Where the person differs it stays well behind the plain rule: less than a third of the gap between `hunter`
   and the plain rule is closed. The plans held as `sales-only:test` are untouched, and they are most of it.
4. In all three settings it earns less than the system with its tests run. Running the test is still the better
   course.
5. Of the `test:worth` plans it starts without the test, more than half lose money in the usual and the harsh
   settings, and about half where the person differs.
6. No answer without the test goes ahead from `sales-only:test`, `open-input:test`, `test:bar`, `bar:test` or
   `test:value`. This is the rule as written, checked on worlds it was not written on.

**What would count against keeping the sentence as it is.** If on the fresh range `hunter-untested` earns less
than `hunter` in all three settings, a person who does what it says would have done better doing nothing, and
"start with the first stage" is then the wrong thing to say where a test is worth running. It would be reworded
to say only what the figures are, without advising a start.

**What this cannot show.** The same as before: generated worlds, written by the system's author. The person in
the benchmark either runs every advised test or none; a real person might run the cheap ones. And the sales-only
finding is about these worlds, where two sellers' prices in 150 were about right and the plans behind them large.

### E16, result: the answer without the test earns nothing that can be measured, and costs a little in the harsh setting (12 December 2026)

Seeds 60,001 to 60,150, three settings, run once at commit `849e014`. A world, 95% interval:

| Setting | `hunter` | `hunter-untested` | The difference | Development seeds |
|---|---|---|---|---|
| usual | £659 | £662 | £3 (-£50 to £72) | -£33 (-£72 to £13) |
| person differs | £1,724 | £1,749 | £25 (-£28 to £90) | £131 (£22 to £257) |
| harsh | £23 | -£35 | -£58 (-£94 to -£26) | -£43 (-£81 to -£11) |

Where it started something without the test:

| Setting | From `test:worth` (clears as it stands) | From `test:stress`, first stage can be undone |
|---|---|---|
| usual | 20 started, 12 lost, -£19 a world | 2 started, 1 lost, £22 a world |
| person differs | 15 started, 9 lost, £25 a world | none |
| harsh | 14 started, 13 lost, -£50 a world | 5 started, 4 lost, -£8 a world |

**The predictions, one by one.**
1. More than `hunter` where the person differs, perhaps not beyond chance: **held**. £25, and chance could give it.
   The development figure of £131 did not repeat at anything like its size.
2. The same or a little less in the usual and harsh settings, between -£100 and £20: **held**. £3 and -£58; the
   harsh loss is beyond chance, as it was on development seeds.
3. Under a third of the gap to the plain rule closed where the person differs: **held, and there was little to
   close**. On this range the first verdict was £119 a world behind the plain rule (-£352 to £73), which chance
   could give; the answer without the test brought that to £94. "Well behind" was wrong for this range.
4. Less than the system with its tests run in all three settings: **held**. -£346 (-£680 to -£89), -£215 (-£484
   to -£7), -£70 (-£175 to £15); beyond chance in two.
5. More than half of the `test:worth` plans it starts lose in the usual and harsh settings, about half where the
   person differs: **held**. 12 of 20, 13 of 14, and 9 of 15.
6. Nothing started from `sales-only:test`, `open-input:test`, `test:bar`, `bar:test` or `test:value`: **held**,
   none in 450 world-settings.

**What it comes to.** A person who will run no test and does what the sentence says earned, on worlds the rule
was not written on, the same as a person who did nothing with a "test first" verdict in two settings, and £58 a
world less in the harsh one. Over both ranges, 99 opportunities were started from "clears as it stands" without
their test and 67 of them lost a first stage; the winners roughly paid for the losers and no more. The condition
written beforehand for rewording the sentence (less than `hunter` in all three settings) was not met, so it stays
as it is. It is kept as information and not as a gain: it changes no verdict, and no claim is made that
following it pays.

**What the run says that matters more.**
- *The plans a test is worth running on are the ones the system's "clears" is least to be trusted on.* Two thirds
  of them lose a first stage. E12's rule, which put the test ahead of the go-ahead, is what protects the first
  verdict in the harsh setting (£58 a world here, £43 on development seeds). The fault underneath is the forecast,
  which runs hopeful exactly where one figure decides. That is the first next action.
- *The first verdict's deficit where the person differs is a few sellers' prices.* On development seeds £534 of
  the £729 a world was plans whose only price came from a seller, and two worlds carried most of that. The system
  does not act on a seller's word, and it was not changed to.

**The standing comparison on this range** (a third fresh one), a world, 95% interval:

| Setting | With its tests, less the plain rule | With its tests, less the plain rule with the same tests | First verdict, less the plain rule |
|---|---|---|---|
| usual | £275 (£127 to £493) | £18 (-£10 to £49) | -£74 (-£363 to £145) |
| person differs | £121 (-£93 to £360) | -£52 (-£229 to £33) | -£119 (-£352 to £73) |
| harsh | £193 (£119 to £278) | £50 (£25 to £83) | £181 (£68 to £282) |

So, as on the range before: ahead of the plain rule with tests in two settings of three and not told apart in the
third; ahead of the plain rule with the same tests only in the harsh setting; at the first verdict, ahead only in
the harsh setting. Where the person differs the first verdict's deficit was beyond chance on two ranges (-£313,
-£623) and not on this one (-£119).

**What this cannot show** is as in the plan.

Records: `bench/records/e16-track-a-v2-dev-seeds-1-150-*.{json,txt}` and
`bench/records/e16-track-a-v2-seeds-60001-60150-*.{json,txt}`. Seeds 60,001 to 60,150 are now used. The next
fresh range starts at 70,001.

### E17. Where a hopeful forecast comes from; one report is not a measurement. Plan, written before the fresh run (13 December 2026)

**The question.** E16 ended on a fault it did not fix: for plans that look good, the forecast runs well above
what they pay. Where does that gap come from, can the forecast be corrected, and if not, what should the system
do about it?

**A limit on what follows.** The benchmark's worlds are made by `bench/worlds.ts`, and I have read it, including
how far a sales page overstates a price and how noisy each kind of page is. A correction sized to those constants
would be fitted to the benchmark. So nothing below sets a constant: every change is either a rule that needs none
or was dropped.

**What was read first, on development seeds 1 to 150.** The tool is in the repository: `node bench/by-input.ts
--regime <r>`. For each opportunity forecast to gain, it runs the system's own simulation again with every input
the world decides at its true value, and with one input at a time.

| Setting | Forecast to gain | Forecast | Really paid | Gap (95% interval) | Paid more than the forecast's upper quarter | Said to lose | Lost |
|---|---|---|---|---|---|---|---|
| usual | 95 of 267 | £3,539 | £627 | £2,912 (£1,656 to £4,626) | 8% | 55% | 64% |
| person differs | 98 of 264 | £3,799 | £1,230 | £2,568 (£1,294 to £3,906) | 15% | 54% | 62% |
| harsh | 77 of 267 | £3,661 | -£296 | £3,957 (£2,524 to £5,935) | 1% | 58% | 91% |

1. **The arithmetic is sound.** With every input at its true value the same simulation gives £770, £1,438 and
   -£250 on average; the plans really paid £627, £1,230 and -£296. The gap is in what was believed about the
   inputs.
2. **It is mostly one input.** Forecast less the forecast with one input true, averaged over the plans: the price
   £2,191, £1,752 and £2,346; next the rental rate (£159, £566, £145) and the share of contacts who buy (£130,
   £260, £1,372). In the harsh setting the hours a job takes add £1,131: that setting is built against the usual
   ranges.
3. **The believed price, by the pages behind it** (believed average over the true value, the middle plan; the
   average gap; the part of the whole gap):

   | Pages that give the price or rate | usual | person differs | harsh |
   |---|---|---|---|
   | only a sales page (written as a forum post) | 7 plans, x4.90, £13,692, 35% | 5, x5.29, £8,318, 17% | 7, x4.90, £12,999, 30% |
   | a sales page beside one honest page | 14, x1.34, £2,492, 13% | 17, x1.76, £6,401, 43% | 11, x1.39, £2,833, 10% |
   | a sales page beside two or more | 18, x1.29, £569, 4% | 21, x1.33, £2,236, 19% | 15, x1.29, £1,892, 9% |
   | one honest page | 28, x1.13, £2,089, 21% | 28, x1.17, £279, 3% | 22, x1.14, £2,995, 22% |
   | two or more honest pages | 28, x1.11, £2,756, 28% | 27, x1.20, £1,723, 18% | 22, x1.13, £4,013, 29% |

   So there are three parts. A sales post that passes for a forum post and is the only word on a price: few plans,
   each forecast £8,000 to £14,000 too high. Such a post beside honest pages: the pooled figure sits between them.
   And honest pages alone, believed 11% to 20% high among plans forecast to gain. That last part is selection, not
   a fault in any one figure: of all the plans, the ones whose pages happened to read high are the ones forecast
   to gain.
4. **By the kind of sales page.** Plans with a sales page written as a forum post carry 53%, 67% and 45% of the
   whole gap (24, 27 and 23 plans; forecast about £6,000 above what they paid). A sales page that says it is an
   advertisement, or is declared as press, carries almost none in the usual setting: the first is left out of the
   estimate and the second is weighed as press.
5. **The verdicts already hold up where the forecast does not.** Read from the per-opportunity rows of the same
   runs: on plans with a sales page written as a forum post, the plain rule (go ahead when the forecast is above
   zero) went ahead on 24, 27 and 23 and earned -£5,616, £16,793 and -£12,753 in total. The system's first
   verdict went ahead on 4, 7 and 3 and earned £2,015, £1,783 and -£1,603. Where the person differs from the
   market, going ahead on such plans paid, because a first stage that can be undone is itself the test.

**Three corrections tried on development seeds, and dropped.**

| Correction | What it did |
|---|---|
| Narrower ranges (no allowance for the person's own figure lying away from the market's; a narrower range for "the sources are wrong") | The gap stayed at about £3,000 for the plans forecast to gain either way. The ranges are not what is hopeful; their centres are. |
| Keeping the three pooling cases apart as a mixture, not one fitted curve | No change: the gap on plans with a dressed-up sales post stayed about £6,000. |
| A lone price weighed against the price at which the plan just breaks even | Worse. The system earned £558 to £288 a world (usual), £609 to £400 (person differs), £28 to £42 (harsh); the plain rule £456 to £68, £1,338 to £1,051, -£152 to -£623. Plans with a forecast above zero nearly doubled (95 to 189 in the usual setting) and paid £8 on average: a price uncertain around break-even has a positive expected value, while most such plans truly lose a little. |

No correction of the headline figure that needs no constant of its own was found. A lone hopeful report cannot be
told from an honest one without something from outside: a second source, a test, a reference class of prices, or
a record of how such forecasts turned out.

**What was built** (ADR 0017). The diagnosis showed a gap in a rule, not in the forecast. The pessimist's version
of every assessment takes each unmeasured input at its unfavourable end, and the verdict has to hold there. Any
figure with evidence was exempt, so one forum post made a price "measured", and so did two reports that
contradict each other. Now a figure on one report, or on reports the world model already lists as contradicting
each other, is taken at its unfavourable end like an assumption. The notes say so, and the report names the
figures taken badly for this reason. No threshold was added or moved. The headline forecast is unchanged.

**What it did on development seeds.** Every rule earned to the pound what it earned before, in all three
settings: the benchmark pays a staged go-ahead and a plain one the same, and no plan crossed between going ahead
and not. Labels moved (main, then this branch; in brackets how many truly paid):

| | usual | person differs | harsh |
|---|---|---|---|
| Cleared outright (`clears`) | 28 to 15 | 29 to 17 | 21 to 9 |
| ...of which moved to "first stage only" (`stressed-reversible`) | 13 (7 paid) | 12 (7) | 12 (1) |
| ...and stayed (how many paid) | 15 (12) | 17 (7) | 9 (3) |
| To test for its expected gain (`test:worth`, `test:value`) | 23 to 7 | 32 to 13 | 21 to 8 |
| ...of which moved to "test, because the unfavourable case loses" (`test:stress`) | 16 (2 paid) | 19 (6) | 13 (1) |

And for the plans forecast to gain, sorted by the unfavourable case (`bench/by-input.ts`, last table):

| | usual | person differs | harsh |
|---|---|---|---|
| Holds there | 29 plans, paid £2,134, 48% lost | 34, £1,727, 53% | 22, -£19, 82% |
| Fails there only because such a figure is taken badly | 38, £73, 71% | 37, £1,846, 54% | 32, -£388, 94% |
| Failed there already | 28, -£180, 71% | 27, -£238, 85% | 23, -£432, 96% |

In the usual setting the plans the rule newly fails behave like those that failed already. Where the person
differs from the market they behave like those that hold: there a figure the market disputes says less about the
person's own. The rule is weak against the worst case: of the 74 plans forecast to gain that had a dressed-up
sales post among their pages, the first half of the rule (one report) changed the label of 12 and the whole rule
of 28. A figure five times too high is still a good price at the 20th percentile of a range centred on it. And the largest part of the gap (49%, 70%,
55%) sits in plans that hold in the unfavourable case.

**The fresh run.** Seeds 70,001 to 70,150, three settings, once. `main` at `6546a1a` and this branch at the
commit of this plan, compared world by world with `bench --compare`; and `bench/by-input.ts` on the branch (the
forecasts it reads are the same on `main`, which the first prediction checks).

**Predictions.**
1. No rule's earnings move: `bench --compare` gives £0 a world for the first verdict, for the answer without the
   test, and for the system with its tests run, in all three settings. One or two plans crossing the line would
   not surprise me; more than £30 a world either way in any setting would mean I have misread the rule.
2. Of the plans `main` clears outright, between 30% and 65% are "first stage only" on the branch, in each
   setting. Of the plans `main` would test for their expected gain, between 40% and 80% become "test, because the
   unfavourable case loses". The other causes keep their counts.
3. Plans forecast to gain are over-forecast by £1,500 to £4,500 on average in the usual setting and where the
   person differs, and by more in the harsh setting than in the usual one. Fewer than 20% pay more than the
   forecast's upper quarter in every setting.
4. With every input at its true value the simulation comes within £400 of what the plans really paid, in the
   usual setting and where the person differs.
5. The price is the first input in the one-at-a-time table in all three settings, and the price and the rental
   rate together carry more than half of the gap in the usual setting and where the person differs.
6. Plans with a sales page written as a forum post carry at least 40% of the whole gap in the usual setting and
   where the person differs.
7. Believed over true, the middle plan: above x3 where only a sales page gives the figure; x1.15 to x2.2 where a
   sales page stands beside one honest page; x0.95 to x1.35 for honest pages alone.
8. In the usual and the harsh settings, plans that fail the unfavourable case only because such a figure is taken
   badly lose more often than plans that hold there, by at least ten points. Where the person differs there is no
   such difference (within fifteen points either way). This is the prediction I am least sure of: each group is
   thirty-odd plans.

**What would change my mind.** If prediction 1 fails with losses, the rule is not the label change I take it for,
and it comes out. If 3 to 7 fail, the diagnosis was of 150 worlds and not of the system, and the limitation in
`docs/LIMITATIONS.md` has to be rewritten to what the fresh worlds show.

### E17, result: the rule moved labels and no money; the diagnosis held where people are like the market and in the harsh setting, and was too gloomy where the person differs (13 December 2026)

Seeds 70,001 to 70,150, run once, after the plan above was pushed (commit `11dcc10`). `main` at `6546a1a` against
the branch at `11dcc10`. Records: `bench/records/e17-track-a-v2-seeds-70001-70150-<setting>[-before|-compared]` and
`bench/records/e17-by-input-seeds-70001-70150-<setting>.txt`. The author of the system wrote the benchmark and
these predictions.

**The predictions.**

| | Prediction | What happened | |
|---|---|---|---|
| 1 | No rule's earnings move | £0 (£0 to £0) for all ten rules in all three settings | held |
| 2 | 30% to 65% of plans cleared outright become "first stage only"; 40% to 80% of plans to test for their gain become "test, because the unfavourable case loses"; other causes keep their counts | Cleared outright 26 to 16, 38 to 15, 22 to 11 (38%, 61%, 50% moved). To test for gain 25 to 14, 23 to 10, 24 to 14 (44%, 57%, 42%). One other cause moved: a plan held to a first stage for its doubts is now held to one for the unfavourable case, once in the usual setting and once in the harsh one | held, but for the last clause |
| 3 | Over-forecast by £1,500 to £4,500 in the usual setting and where the person differs, more in the harsh one; under 20% beat the forecast's upper quarter everywhere | £2,521 (£1,383 to £3,959); **£1,234 (-£150 to £2,779)**; £4,019 (£2,510 to £5,762). Beat the upper quarter: 16%, **26%**, 1% | failed where the person differs |
| 4 | With every input true the simulation is within £400 of what was paid | £1,584 against £1,404; £2,674 against £2,348 (harsh £154 against £48) | held |
| 5 | The price leads in all three; price and rate carry over half the gap in the first two | Price £1,998, £929, £2,221. Price and rate: 86% and 82% of the gap | held |
| 6 | Plans with a sales page written as a forum post carry at least 40% of the gap in the first two | 61% and 99% (harsh 49%) | held |
| 7 | Believed over true: above x3 with only a sales page; x1.15 to x2.2 with a sales page beside one honest page; x0.95 to x1.35 for honest pages alone | x6.45, x5.05, x4.93 (3, 4 and 2 plans); x1.37, x1.56, x1.40; one honest page x1.14, x0.96, x1.20; two or more x1.03, x1.10, x1.04 | held |
| 8 | Plans that fail the unfavourable case only for such a figure lose more often than plans that hold there by ten points or more in the usual and harsh settings; no such difference where the person differs | Lost: 14 of 27 against 14 of 39 (52%, 36%); 21 of 28 against 20 of 32 (75%, 63%); where the person differs 25 of 44 against 15 of 33 (57%, 45%) | held as written, not as meant |

**Prediction 3, plainly.** Where the person differs from the market the forecast was not hopeful overall on these
worlds. The gap is under the range I gave and is not told apart from zero, and 26% of plans beat the forecast's
upper quarter, which is what an honest forecast gives. The stated chance of ending behind matched what happened
in two settings: 51% said and 51% lost (usual), 54% and 54% (person differs), 53% and 77% (harsh). On development
seeds it was 55% and 64%, 54% and 62%, 58% and 91%. The plan called the forecast hopeful in all three settings;
that was 150 worlds speaking.

**Prediction 8, plainly.** I expected the rule to tell losers from payers where people are like the market and
not where the person differs. On these worlds the difference is twelve to sixteen points in all three settings,
and with thirty-odd plans a group none of the three is beyond chance. Taken together, 60 of 99 newly failed plans
lost against 49 of 104 that hold; the three settings share their worlds, so that is not three independent looks.

**What the fresh worlds say the gap is.**

| Plans forecast to gain | usual | person differs | harsh |
|---|---|---|---|
| With a sales page written as a forum post: number, forecast, really paid | 20, £9,541, £1,593 | 25, £5,761, £188 | 19, £9,876, £349 |
| ...how many lost money | 15 | 20 | 15 |
| All the others: number, forecast, really paid | 84, £2,588, £1,359 | 89, £2,970, £2,955 | 72, £2,534, -£32 |

1. **A dressed-up sales post is the fault that repeats.** About a fifth of the plans forecast to gain have one
   among their pages. They are forecast £5,600 to £9,500 above what they pay and three quarters of them lose.
   Where the person differs they are the whole gap.
2. **Without one, the forecast is right where the person differs, £1,200 high in the usual setting, and £2,600
   high in the harsh one.** The harsh setting is built to be worse than the usual ranges, and the share who buy
   (£1,071) and the hours a job takes (£801) show it. The usual setting's £1,200 is the selection the plan
   described: honest pages that happened to read high.
3. **The verdicts again held where the forecast did not.** On the 64 plans with a dressed-up post, the plain rule
   went ahead on all of them. The first verdict went ahead on 6, 5 and 6, of which 2, 4 and 3 lost. In money the
   two came out close on these worlds, because a few such plans pay a great deal: the plain rule took £31,869,
   £4,696 and £6,629 in total from them, the first verdict £31,912, £2,078 and £10,960.
4. **The rule does not catch most of them.** Of the 64, 12 failed the unfavourable case before the rule and 10 of
   those lost. The rule fails 22 more, of which 18 lost. 30 still hold there, forecast £9,700 to £11,800 above
   what they paid, and 22 of them lost. A figure five times too high survives being taken at its 20th percentile.

**The standing comparison on this range** (a fourth fresh one; the same for `main` and the branch, since nothing
moved). It is not kind to the first verdict.

| Per world | usual | person differs | harsh |
|---|---|---|---|
| First verdict | £734 | £1,351 | £127 |
| Plain rule | £979 | £1,784 | £7 |
| First verdict less the plain rule | **-£245 (-£527 to -£3)** | **-£434 (-£895 to -£81)** | **£120 (£32 to £208)** |
| With its tests run | £1,254 | £1,893 | £124 |
| ...less the plain rule | **£275 (£21 to £627)** | £109 (-£34 to £248) | **£117 (£59 to £174)** |
| ...less the plain rule given the same tests | -£29 (-£141 to £40) | -£91 (-£238 to £8) | **£27 (£10 to £47)** |

At its first verdict alone the system earned less than the plain rule beyond chance in two settings of three.
Where the person differs that deficit has now been beyond chance on three fresh ranges of four (-£313, -£623,
-£119, -£434). With its tests run it was ahead of the plain rule beyond chance in two settings of three, as on
the three ranges before (C1 had all three). The plain rule given the same tests did as well as the system in the
first two settings. What earns the money here is the tests, as C1 and E16 already said; the verdict rules on top
of them show a gain only in the harsh setting.

**What is kept, and as what.** The rule of ADR 0017 stays: a figure that one report gives is not measured, and
the unfavourable case should not pretend it is. It is kept as a truer description and for the wording it gives
the report, not as a gain. It is the fifth change in a row that earned nothing in this benchmark, and the
benchmark could not have shown a gain from it: a staged go-ahead and a plain one are paid the same.
`bench/by-input.ts` stays as the way to ask this question again.

**What is not fixed.** The headline forecast of a plan with a dressed-up sales post among its pages. Nothing in
this repository can tell such a post from an honest one, and I have read how the generator writes them, so a
detector written now would be fitted to the benchmark. The honest routes are outside it: a second independent
source, a test, a reference class of real prices, or a record of how the system's own forecasts turned out.
