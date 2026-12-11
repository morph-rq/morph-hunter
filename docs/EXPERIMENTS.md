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

Result: recorded below once the run has finished.
