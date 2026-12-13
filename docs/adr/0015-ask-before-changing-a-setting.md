# 0015. Ask before changing a setting on a figure the person knows

Date: 2026-12-12. Status: accepted as a rule; what it changes in the benchmark is experiment E15 in
`docs/EXPERIMENTS.md`.

## Context
After the checks, the hunt tries each surviving plan's own settings (contacts a month, units a month, a price) and
takes a setting that makes the plan clearly better (`src/pipeline/hunt.ts`, step 8). "Clearly better" is read from a
simulation, and the simulation runs on every input as it stands, the assumed ones included.

E14 turned up what that can do. A person's thirty contacts brought seven buyers. At the ten hours a job the system
had assumed, those buyers would not fit in the person's hours, so it cut contacts from 60 a month to 20 and said the
plan was better for it. Their jobs take under six hours. The cut threw away £15,766 of true payoff. Hours per job is
marked as something the person knows (`userKnows`). It had not been asked for, because the worth of a question was
only ever worked out against one choice: go ahead or not. The choice of a setting was never put to it.

The brief asks for exactly the other order: "ask follow-ups only when the answer materially improves decisions"
(§2), and value of information as the measure (§11). A setting is a decision.

## Decision
A change to a setting is not made on an assumed figure of the person's own when the change turns on that figure.
The figure is asked for first, and the setting is decided on the answer.

- **What "turns on" means.** The plan as it stands and the plan with the setting changed are simulated on the same
  draws. For each input the person knows and has neither given nor measured, the worth of knowing it before
  choosing between the two is estimated from those draws (`evppiEstimate`, the estimator already used for
  questions). It is above nothing only where one setting is better at some values of the figure and the other at
  others. The figure counts when that worth is above the bar for asking anything (a few minutes of the person's
  time, or 3% of the best plan in hand) and clear of the estimate's own noise. No new threshold was added.
- **What happens then.** The setting stays as it was. The assessment records the change that was not made
  (`heldBack`: the setting, the value, what it looked worth, the figures it waits on). The question goes among the
  needed ones, ahead of those that are merely worth asking, and says why: what was assumed, which setting waits,
  and that it has been left alone. The report and the page carry one sentence beside the plan.
- **Someone who would rather not say is not kept waiting.** If the person declined the question, the change is made
  on the assumption as before, and the sentence about it says which assumed figure of theirs it rests on.
- **A figure the person has given or tested is theirs.** Nothing is held on it; the setting is decided on it.

## What it leaves alone
- **Which settings are tried, and the rule for "clearly better".** Unchanged.
- **Figures the person cannot be asked for.** A setting that turns on a share from a usual range, or on a price
  nobody has measured, is still changed on the estimate. The honest remedy there is a test, and the hunt does not
  yet advise one for the sake of a setting (see `docs/NEXT_ACTIONS.md`).
- **A setting that would lower the verdict** is still passed over and named, as before (`passedOver`).
- **Permissions, approvals, the evidence bar, the rule for going ahead.** Untouched.

## What it costs
One more question in some conversations, and a round of waiting: until the person answers, the plan is shown at its
old setting. Where the change would have been right, the person gets it one answer later. E15 measures both sides.

## Known not to be covered
In world 40,131 (matched) of E14 the same cut was made and lost £856. With this rule the person is asked, says 5.7
hours, and the cut is still made: at their figure it still looks better, because the price and the repeat custom
were both estimated well under what they truly were. That loss was not about hours per job, and E14's reading of
it was wrong on that point. This rule does nothing for it.

## Tests
`tests/ask-before-setting.test.ts`: the cut is held and the question asked (development world 124); after the
answer the setting stays and the loss is not made; where the cut is right on the person's figure it is still made
after the answer (world 40,121); a declined question lets the change through with what it rests on; the wording.
`tests/web.test.ts`: the sentence is on the card.
