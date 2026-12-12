# 0014. Only what was said is shown as said

Date: 2026-12-12. Status: accepted. What it changes in the benchmark is experiment E14 in `docs/EXPERIMENTS.md`.

## Context
The brief (§2) asks the system to "distinguish confirmed from inferred", and §7 to keep observations apart from
assumptions. Every input of an opportunity carries a basis, and the report prints it beside the figure. One of the
bases is `user`: the person told us. The report words it "you told me" and the page gives it a tick.

Looking into why learning from results was starved (E13), three kinds of figure turned out to carry that mark
without the person having said anything:

1. **A range swapped in because the person has something.** A fixed-price service starts from the share of cold
   contacts who buy. Someone who already has clients gets a higher range in its place (`ifOwned` on the
   requirement). `adapt` marked the replacement `user`.
2. **The same, on an inferred holding.** "I'm a freelance bookkeeper" is read as: this person probably has past
   clients (status inferred). So a share of about 9% was put in the person's mouth on the strength of a holding
   they had not mentioned.
3. **Numbers the plan picks for itself.** Sixty contacts a month, ten units a month, half the old price.

The mark is not only a label. A figure marked `user` is left out of the bar of evidence, is not set to its bad end
in the unfavourable case, counts as "something that matters has been measured", is not looked up, and is never
taught by results. The bookkeeper in the demonstration was told a fixed-price service was worth starting. Nothing
anyone had measured stood behind the one figure the verdict turned on.

## Decision
`user` means the person said it, in a message or in answer to a question, and nothing else.

- **A new basis, `choice`**, for a fixed number the plan picked. The report says "the plan's choice, yours to
  change". It is a decision, not an estimate: no evidence is asked for it, and levers change it.
- **A range swapped in for something the person has is `reference-class`**, like any usual range, and carries
  `cohort`: the id of the requirement it belongs to. `cohortWords` names that thing in the requirement's own
  words. The report says: "typical when you start with people who already buy from you or know your work; yours has
  not been measured". The holding is named because the system may only have inferred it.
- **Such a range goes through every check a usual range goes through.** The bar of evidence asks for a test of the
  person's own once enough is at stake (a source cannot settle it, see the next point), the unfavourable case takes
  it at its bad end, and it does not count as measured.
- **Pages about the market at large are not read for it.** The question a template asks is about cold contacts.
  What strangers do says little about people who already know someone's work, so no search is made for the claim
  and no page's figure is weighed into the range. The person's own test is what settles it.
- **Results are learned from, apart.** A lesson's key carries the cohort (`skill-service:conversion@clients`), so
  what people with clients found teaches the range for people with clients and no other, and the other way round
  (ADR 0013 is otherwise unchanged).

## What changed for the person
The bookkeeper who said nothing about clients is now told: the plan pays on what is typical, nobody has measured
how many of your contacts buy, send the offer to thirty of them first. When they report the result, the figure
becomes theirs ("your own test"), the bar is met, and the plan goes ahead in stages if it still pays.

Two tests had pinned the old verdict as right ("four hours a job makes it worth a first stage", "at £10 an hour it
pays") and one had pinned the old mark. All three now state the new behaviour, and a new test walks the whole path:
inferred clients, the gap named, the test advised, a result reported, the go-ahead.

## What it costs
- **A go-ahead becomes a test first** for anyone taken to have clients, wherever a twentieth or more of their
  capital, or of their spare hours for a year, is at stake before the first exit. The test costs ten days and about four hours. In a world where the usual range for such people
  is right, that is time spent learning little. E14 measures it.
- **A lower figure in the unfavourable case**, so some plans that cleared it before no longer do.

## What it leaves alone
- **A joined plan.** Where one venture produces what the next needs (clients, say), `recombine` swaps the same
  range in and marks it `assumption`, and pages can still be weighed into it. That was already honest about nobody
  having said it. It is not yet consistent with this record: it has no cohort, so its results are learned from with
  strangers'. Listed in `docs/LIMITATIONS.md`.
- **No new question is asked.** "How many of your past clients would buy?" is not something most people can answer
  from memory, and a guess would come back marked as their word. The test is the honest way to find out.
- **How firm the swapped-in range is.** It weighs as much as 44 earlier contacts. A person whose thirty contacts all
  say no still has a range centred near 5%, and at a low enough value for their hour the plan still goes ahead to
  its first stage. Whether that range is too sure of itself is a question about the template, not about this
  record, and is listed in `docs/LIMITATIONS.md`.
- **Permissions, approvals, the bar's own rule and the rule for going ahead.** None of them is touched. The bar
  applies to one more figure than it did.

## Tests
`tests/genome.test.ts`: only figures the person is asked for or gave are marked as said, for every template, also
when the person holds everything the plan asks for; the list of the plans' own choices is pinned; pages do not move
a range with a cohort. `tests/pipeline.test.ts`: the bookkeeper's path from the named gap to the go-ahead after a
reported result. `tests/experience.test.ts`: lessons with and without a cohort are kept apart and say which they
are. `tests/report.test.ts` and `tests/web.test.ts`: the wording, and that "You told me" appears only beside what
was told.
