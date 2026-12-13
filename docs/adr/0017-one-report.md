# 0017. One report is not a measurement

Date: 2026-12-13. Status: accepted as a rule. Experiment E17 in `docs/EXPERIMENTS.md` found that it moves
labels and no earnings.

## Context
Every assessment is run a second time as a pessimist would run it: each input that matters and that nobody has
measured is set to the unfavourable end of its range, and the verdict has to hold there too (`stressOverrides` in
`src/verify/assess.ts`). An opportunity that turns negative in that version is taken no further than a first stage
that can be undone, or left.

"Measured" was read off one field. An input whose range came from evidence was exempt, whatever the evidence was.
So a single forum post giving a price made that price a measured figure, and the pessimist's version left it at
the centre the post put it. The audit already said, in a note, that such a figure "rests on a single independent
source", and the evidence bar already asks for a second source or a test where the stake is a large share of what
the person has. Below that stake nothing in the verdict looked at it.

The diagnosis of hopeful forecasts (E17) showed where that matters. On development worlds, for plans forecast to
gain, the forecast ran £2,600 to £4,000 above what the plan really paid, and most of that gap was one input: the
believed price or rate. Where a sales post written as a forum post was the only word on a price, the believed
average was four to six times the true figure. The range around a lone figure is centred wherever that one report
put it. Nothing independent says the report is not hopeful.

The same holds one step on. Where such a post stood beside one honest page, the two were pooled into one figure
between them, believed at 1.4 to 1.8 times the truth, and the figure counted as measured because two independent
sources gave it. The world model already knew better: it lists the two as contradicting each other whenever they
lie further apart than their own uncertainty explains, and the audit prints that as a note. Two reports that
contradict each other do not confirm each other.

## Decision
In the pessimist's version, a figure is taken at its unfavourable end, like an assumption, when

1. fewer than two independent origins give it, or
2. the reports pooled into it contradict each other.

Figures that independent sources agree on, the person's own figures and tested ones keep their evidence.

- **No threshold was added and none was moved.** The first part uses the count of independent origins the
  grounding already records. The second uses the world model's existing test for a contradiction (the lowest and
  the highest report more than three of their own standard errors apart, `apart` in `src/world/world.ts`), now
  one function used both for the list of contradictions and for the estimate's own flag
  (`Estimate.contradicted`). The 20th or 80th percentile and the cut on how much an input matters are as they
  were. The same origin reporting twice is still one report.
- **Only what the estimate is made of counts.** A seller's figure that was left out of an estimate because
  someone else gave one still shows in the list of contradictions, and does not make the market's figure
  unmeasured.
- **It is said where it applies.** The note on a figure from a single source, and the note that sources disagree,
  now say that the unfavourable case takes the figure at a bad value. In the report, the line for the
  unfavourable case names the figures taken badly for these reasons ("counting "rental price per day", which
  rests on one report"; "..., whose sources contradict each other"), so nobody reads that line as leaving out a
  figure that has a source. The assessment records them with the reason (`Assessment.stressedDespiteEvidence`).
- **What it can change.** A plan that cleared as it stood and turns negative with such a figure at the
  unfavourable end becomes "go as far as the first stage, which can be undone" (`stressed-reversible`), or is left
  if its first step cannot be undone. A plan to test first for its expected gain (`test:worth`, `test:value`) is
  to be tested because it fails the unfavourable case (`test:stress`), and its answer without the test follows
  that rule (ADR 0016).

## What it leaves alone
**The headline forecast.** The average outcome shown for a plan is still computed from the range as it stands,
centred on the one report or between the two that disagree. Where a seller's post dressed as a forum post is among
them, the headline is still far too hopeful. Three corrections were tried on development worlds and dropped (E17): narrowing the ranges and
keeping the pooling cases apart changed nothing, and weighing a lone price against the price at which the plan
breaks even made earnings worse. No correction that needs no constant of its own was found. A lone hopeful report
cannot be told from an honest one without something from outside: a second source, a test, a reference class of
prices, or a record of how such forecasts turned out. Recalibrating the headline from resolved forecasts is listed
in `docs/NEXT_ACTIONS.md`.

**The decision rules that already guard this case.** A price only sellers give is not used as an estimate at all
(`sales-only`). With enough at stake a second source or a test is asked for first (the evidence bar). A test worth
more than it costs comes before a go-ahead (E12). None of these moved.

## Consequences
- The pessimist's check is weaker than it sounds against a figure four to six times too high: at the 20th
  percentile of a range centred on that figure, most such plans still look fine. The figures are in E17. The
  rule closes a gap in what "unmeasured" means. It does not catch hype.
- On development worlds it changed no benchmark earnings, because the benchmark pays a staged go-ahead and a plain
  one the same, and every plan it moved stayed on the side of the line it was on. It moved labels: nearly half of
  the plans that cleared outright became first-stage-only, and more than half of the plans to test for their
  expected gain became plans to test because the unfavourable case loses.
- On 150 fresh worlds (E17) the same: no rule's earnings moved by a pound; 38% to 61% of the plans that cleared
  outright became first-stage-only. Of 64 plans there with a dressed-up sales post among their pages, the rule
  newly fails 22 in the unfavourable case, and 30 still pass it.
- A person reading a report sees a lower figure in the unfavourable-case line than before wherever a figure rests
  on one report, and sees which figure that is.

## Alternatives considered
- **A fixed discount on any lone figure.** It needs a size, and the only evidence on the size here is the
  benchmark's own generator, whose constants the author of this system has read. A constant chosen that way would
  be tuned to the benchmark.
- **A break-even prior for a lone price** (the price is as likely to be near the level at which the plan just pays
  as near the report). Tried and measured on development worlds: the system's earnings fell in two settings of
  three, because a price uncertain around break-even has a positive expected value while most such plans truly
  lose a little.
- **Refusing to estimate from one report at all.** This is what the evidence bar already does where the stake is
  large. Applied everywhere it would turn most first looks into "nothing to decide on", since one honest page is
  the commonest evidence there is.
