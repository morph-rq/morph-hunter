# Known limitations

Updated with every milestone. If something here is fixed, move it to `docs/PROGRESS.md` with the commit.

## Fundamental

- **No evidence of real-world value.** Nothing in this repository has been tested against a real outcome. The
  benchmark is generated (ADR 0012), written by the same author as the system, and its truth follows the system's own
  formulas.
- **Models may know the future of a "past" question.** Point-in-time replay controls what the system's store held at a
  date, not what a language model absorbed in training.
- **The decision model only values what is in it.** An option or a risk nobody wrote down has no measured value.
- **Utility and discounting are simplifications.** CRRA on wealth with one discount rate; taxes as a flat rate.
- **Origin detection is heuristic.** Two pages that copy a third without saying so can look independent.

## What the forecast diagnosis showed (E17 in `docs/EXPERIMENTS.md`, fresh seeds, 13 December 2026)

- **A plan with a dressed-up sales post among its pages is forecast far too high.** A sales page written to look
  like a forum post is weighed as a forum post. On 150 fresh worlds in three settings, about a fifth of the
  plans forecast to gain had one; they were forecast £5,600 to £9,500 above what they paid and three quarters of
  them lost money. Nothing in this repository can tell such a post from an honest one. The author has read how
  the benchmark writes them, so a detector written now would be fitted to the benchmark and was not written.
- **The pessimist's check passes about half of them.** A figure on one report, or on reports that contradict
  each other, is now taken at its unfavourable end there (ADR 0017). Of 64 such plans, 30 still held, and 22 of
  those lost. A price five times too high is still a good price at the low end of a range centred on it.
- **No correction of the headline forecast was found.** Three were tried on development worlds and dropped:
  narrower ranges and keeping the three pooling cases apart changed nothing, and weighing a lone price against
  the break-even price made every rule earn less. A correction needs something from outside the plan: a second
  source, a test, real prices for things of that kind, or a record of how earlier forecasts turned out.
- **Where people are like the market, plans that look good are forecast about £1,200 high even on honest
  pages.** The plans forecast to gain are partly the ones whose pages happened to read high. Not corrected.
- **The new rule has earned nothing, and this benchmark could not show it if it did.** It turns "clears" into
  "first stage only" for 38% to 61% of such plans. The benchmark pays a staged go-ahead and a plain one the
  same, so no rule's earnings moved by a pound.
- **The diagnosis from 150 development worlds was partly wrong.** It said the forecast was hopeful in all three
  settings. On fresh worlds it was not hopeful overall where the person differs from the market.
- **`bench/by-input.ts` has no test of its own.** It is type-checked and was read against the runner's figures.

## What the learning experiment showed (E13 in `docs/EXPERIMENTS.md`, fresh seeds, 12 December 2026)

- **Nothing here shows that the system gets better with use.** Learning against not learning on the same 855
  later worlds: £3, −£0 and £1 a world, different money in 10 worlds. In the harsh setting, where the usual
  ranges are wrong by a fixed amount on the learner's own scale, the mean lesson was −0.02 against a gap of
  −0.80.
- **The learner is starved.** It gets a result only where the person went ahead or ran a test of a figure that
  has a usual range; twenty worlds gave one to three. It learns one figure of one template at a time.
- **It learns two figures.** Shares of time rented and of contacts who buy. Not prices, costs, hours or repeat
  business, which the harsh setting also gets wrong.
- **A lesson from three results is mostly noise.** Where there was nothing to learn, most careers still ended
  with a small lesson in force, as often up as down. It is bounded and shown, and that is all that can be said
  for it.
- **A kinder range for people who have buyers is the template author's guess.** It is no longer shown as the
  person's own (ADR 0014): the report names it as what is typical for people who start with buyers, and asks for
  a test of thirty contacts where enough is at stake. But the range itself is unmeasured, and it is firm: it
  weighs as much as forty-four contacts, so a test of thirty in which nobody buys still leaves about 5% and can
  still end in a go-ahead. In the harsh practice worlds the truth lay under it in 23 cases of 39.
- **The test it asks for has not been shown to help.** Experiment E14: eight such tests on fresh worlds, none
  changed a decision, and each cost £38 to £204. The generated worlds draw the truth from the assumed range, so
  they could not show a gain. The demand stays for consistency, not on evidence.
- **A setting can still be changed on a figure nobody measured.** Where the figure is one the person knows, such
  as hours per job, the system now leaves the setting and asks first (ADR 0015). Where it is one they cannot
  give, such as a price or how often buyers come back, the setting is still changed on the estimate, and once in
  practice that lost £856. The system picks a setting once; it does not say "start here and raise it when you
  know how long a job takes", and a plan cannot change once started in the benchmark.
- **The answer without the test has not been shown to earn anything.** A verdict to test first now says what to
  do if the test is not run (ADR 0016). On 150 fresh worlds in three settings a person who did what it says
  earned £3, £25 and −£58 a world against one who did nothing, the last beyond chance (E16). Two thirds of the
  opportunities it starts lose a first stage. It is what the system's figures say, and those figures run hopeful
  where a test is worth running. Running the test earned more in every setting, beyond chance in two.
- **A seller's only figure is never acted on, and in the benchmark that costs money.** Where the only price comes
  from a seller the system has no estimate and says so. On development seeds most of what it gives up to a plain
  rule at the first verdict, where the person differs from the market, is such plans in two worlds, which did
  pay. With its tests run it takes them.
- **Asking first has not been shown to earn anything.** Experiment E15: on 150 fresh worlds in three settings it
  changed one world, by £123 to £165. The person in those worlds knows the figure exactly; a real person may
  guess, and a guess comes back marked as their word.
- **A plan turned down as too small never has its settings tried.** A smaller setting that would have cleared is
  not looked at. Once in practice that passed over a plan that truly paid £1,122.
- **A joined plan forgets who a range is typical for.** When two plans are joined, a range carried over from one
  of them is marked as a bare assumption and loses the name of the people it describes.

## What the confirmation run showed (C1 in `docs/EXPERIMENTS.md`, fresh seeds, after repairs 5 to 10, 9 and E12)

- **Without the tests the system is not better than a plain rule.** Taken at its first verdict alone it earned
  £188 and £277 a world less than "go ahead when the simulated average is positive" in two settings (chance could
  give either) and £132 more in the harsh one. Against that rule with tests, the first verdict alone is behind by
  more than chance in two settings. A person who will not run a test gets little from this system.
- **Nearly all of its measured advantage is the tests.** With tests followed it is ahead of the plain rule
  without tests in all three settings, and ahead of the plain rule with the same tests by £19, £9 and £43 a world,
  beyond chance only in the harsh setting. A later fresh range (seeds from 50,001, E15) did not repeat the first
  part in full: ahead in two settings, and not told apart where the person differs from the market (£67 a world,
  interval −£46 to £181). On that range and the one before it, the first verdict alone was behind the plain rule
  in that setting by more than chance (−£313 and −£623 a world). A third fresh range (seeds from 60,001, E16)
  read the same way with tests (ahead in two settings, not told apart in the third) and found the first
  verdict's deficit there smaller and within chance (−£119). A fourth (seeds from 70,001, E17) read the same way
  with tests again, and at the first verdict the system was behind the plain rule beyond chance both in the usual
  setting (−£245) and where the person differs (−£434). The audits, the evidence bar, the price on risk and the weighing of
  sources show up as fewer losing go-aheads, not as money.
- **Weighing sources earned little** (£110, £109 and −£4 a world at the first verdict, beyond chance in one
  setting).
- **Forecasts are too hopeful where the world is worse than the usual ranges**: the 5% to 95% range held the real
  payoff 76% of the time in the harsh setting, and the stated chance of a loss was no better than the share that
  lost. Learning from outcomes is the mechanism meant for this. It is built, and in E13 it did not help: see
  below.
- **Ranges from evidence are too wide where people are like the market** (they hold the truth 97% to 99% of the
  time where 80% is claimed).
- **It is still a generated world.** Same generator, same author, a wrong start always cheap, no model in the
  loop.

## What the first benchmark showed (E1 and E2 in `docs/EXPERIMENTS.md`)

- **The system's rule for going ahead loses to a plain one in two settings of three.** On held-out generated worlds
  it earned £229 a world less than "go ahead when the simulated average is positive" where the usual ranges describe
  the world, £847 less where people differ from the market's average, and £95 more where the world is harsher than
  the ranges. It halves the number of money-losing go-aheads; the score, a plain sum of pounds, gives that no credit,
  and no score that prices risk as the person would has been built.
- **Telling sources apart has not been shown to earn anything.** The system with every page trusted earned the same
  in every setting. It does stay off opportunities whose only price is on a sales page (8 of 96, against 73 of 96 for
  a spreadsheet that takes figures as printed).
- **A test could not be followed through** when those runs were made. Fixed since (repairs 6 and 7; E5 and E6).
- **The market's average stands in for the person's own figure.** Ranges for inputs taken from pages are too narrow
  when people differ from the average.
- **Payoff forecasts are too high when the world is worse than the usual ranges.**

## Found by the critique (`docs/CRITIQUE.md`), open until its section 9 says otherwise

- **What a trial shows is a declared guess.** A stage's gate is now judged on a sample, not on the truth: each
  template says how well its trial reads each input (so many tries, or a figure with a relative error), and a stage
  that says nothing gets a 30% reading of what it resolves. Those readings are assumptions written by hand; no real
  trial has been compared with them. The belief after a trial is a straight-line blend of the range and the sample,
  which is exact for the usual conjugate cases and poor for a belief with two humps: a gate on "any at all" over an
  input that is either nothing or a lot never fires. An input the trial does not read stays at the middle of what
  was believed, and the person's own figures (the hours a job takes them) are taken as known by the gate. The gate
  is looked at again after two, four and eight times the stage's length, a schedule chosen, not measured.
- **A reported test result is taken at its word.** The person's figure is treated as the result of the test as the
  plan describes it: that many tries, or a reading with the error the plan states. A test that measured something
  else, a hopeful reading or a wrong count is not detected. When a result is "enough" to treat the figure as
  measured is a declared rule (at least the tries the plan's test names, 20 where it names none; or an error no
  wider than the plan's, 30% where it states none), not something measured. A person's own results stay with their
  answers and are not added to the shared record of sources. For shapes without an exact formula the update is
  computed on a grid of 400 points.
- **A good test can still end in "not enough evidence".** The resale template offers a test for the selling price
  and none for the buying price, so a strong result on one leaves the other without a second source. And a figure
  that many pages agree on barely moves on a small test of your own, though your own figure may honestly differ
  from the market's (repair 8).
- **A seller's figure is set aside by who published it, and that label is a guess.** A page counts as a seller's
  by its declared kind or by sales wording; an honest page that reads like an advertisement is set aside with the
  rest, and an advertisement written as a customer's forum post is not (in E6 the system went ahead on 3 of 15
  opportunities whose only price came from such a post). When every figure for an input is set aside, the product
  says so and names a test; it does not say how far from the truth sellers' figures usually are, because nothing
  here has measured that. The test it names is the cheapest that measures the input, not the most informative, and
  its worth is not put in money. One reading of the person's own then replaces the seller's figure entirely, with
  the error the plan states for that test, however rough the reading really was. "Even the seller's own figure
  does not pay" rejects on a figure the product itself calls unreliable; it is used only as an upper limit, which
  is wrong for a seller who understates.
- **A test is recommended more often than it pays.** In E5, tests asked for on a close call cost £6 to £9 a world
  and led to going ahead on 3 of 45 opportunities; the estimate of what a test is worth is too high near
  break-even, and it does not see that on a small opportunity the hours of the test can exceed the whole payoff
  (repair 10).
- **Both accounts of a trial are models.** The benchmark's second truth plays a trial out differently on purpose (a
  noise factor per world that the system never sees, a person who takes the sample at face value and looks every
  stage-length), so the system is not marked against its own arithmetic. Both are still written by the same hand,
  and agreement between them says nothing about real trials. The first truth, where a trial shows everything, stays
  runnable (`--truth 1`).
- **The reader is still a list of words and patterns, English only.** The misreadings the critique reproduced are
  fixed and held by tests (a debt, a cost, a loss, a pension, another person's money or trade, a thing sold or rented
  from someone are no longer recorded; an ordinary sentence no longer deletes anything). What it reads it still marks
  confirmed, so a new misreading would be recorded as the person's own word. It now also misses true things it used
  to catch by accident: "I spent £4,000 on a camera" records no camera, "my wife and I are both accountants" no
  skill, and "I sold my car and bought a van" removes nothing (the van is recorded, the car stays until the person
  says so in a sentence of its own).
- **Yes-or-no evidence is read by rules, in English.** A sentence counts only when it states the thing plainly
  about the subject: a question, a condition, a plan, a wish or a possibility is left unread, and so is a
  sentence that says both. That costs evidence: "It is now mandatory." under a title that names the rule is not
  read, because the sentence itself does not name it, and an unusual wording of a denial ("far from being in
  force") is left out or, at worst, read as a yes. A phrase after the word that narrows it ("prohibited in
  checked baggage") is understood only where the question lists the setting it is asked about. A yes-or-no
  claim loses half its weight in a year, whatever the subject; a law that has been in force for ten years
  deserves a longer memory than a marketplace rule, and the product does not yet tell them apart.
- **How far a page is believed against a usual range rests on numbers nobody measured.** The pooling
  (`src/genome/pool.ts`, ADR 0005 as amended) gives a usual range an 80% chance of describing the market in front
  of us, takes half of its spread to lie between one person and the next, allows 30% either way for a person's own
  price where nothing is usual, and believes a kind of source by a fixed table (a forum post 55%, a market page
  85%). Each is the author's judgement. The benchmark checks only the allowance for the person's own figure, and it
  was written by the same author, who knows how far its people are made to differ from its markets (E7). Its worlds
  hold no honest-looking page that is badly wrong and no usual range that does not apply, so the weighing of pages
  against a usual range has been checked against hand-built cases and nothing else.
- **Ranges are too wide for a person whose figure is the market's.** One allowance serves every world. Where the
  benchmark's people do not differ from the market, a 10%-to-90% range from pages held the truth 94% of the time.
  The practical cost is tests: an idea that does not pay at the market's figure is kept open in case the person's
  own is better, and the system asked for a test on about 20 more opportunities in 300, nearly all of which the
  test then turned down (E7). For a price everyone pays alike (an hour of a rented GPU, a posted fee) the default
  is wrong unless the template says so; only two inputs do so far.
- **A belief with three cases is kept as one range of one shape.** When pages and a usual range disagree the truth
  is probably near one of them and not in between; the kept range covers both and puts its middle between them.
  The report says so in words, and the simulation still draws from the single range.
- **A source is believed at most 98%,** however many independent ones agree, and a person's own measurement of a
  share whose belief came from this pooling is carried on as a list of points, not as a fitted shape.
- **Doubting a source raises the value of acting on it.** Since E12 a figure with one source and nothing usual
  is held as two cases, the source right or the source wrong, and the wrong case is the same average with a wide
  spread on a log scale. For a price that puts a long upper end on the belief, and the opportunities here earn far
  more at a high price than they lose at a low one, because nothing in a template makes fewer clients say yes when
  the price is higher. On development seeds the average payoff of some opportunities rose several times over when
  their one source was doubted; 2, 1 and 2 opportunities in the three settings became go-aheads at once on that
  alone and all of them lose, and 27, 16 and 16 that were turned down now get a paid test that nearly always says
  no. Not repaired. Either the templates let demand answer to price, or the decision lets doubt about a source add
  to the reasons for checking and never to the value of acting unchecked; each needs its own plan first.
- **A test is asked for far more often than before, for no measured gain.** A test whose worth beats its cost
  beyond chance now comes before a go-ahead (E12). On development seeds tests asked for rose from 60, 56 and 53 to
  101, 96 and 82, what was paid for them from about £4,150 to £5,350 to about £7,400 to £8,650 a setting, and the
  money earned after tests did not move. Where the benchmark's people differ from the market a test misleads more
  often: 9 opportunities worth taking were turned down after one, from 5.
- **A go-ahead on a single source of a stronger kind still gets no test.** Of the 17 opportunities E11 named, 8
  still go ahead at once and all 8 lose. The worth of asking is worked out against the chance that the source is
  wrong, and for a market report or a named dataset that chance is too small to pay for the asking.
- **Which free question is asked depends on how wide another figure is.** Two questions are asked, in the order
  of what each is worth. In one development world a wider price pushed out the question about how long a job
  takes the person, and the forecast ran on an assumed range that did not hold their figure.
- **How many hours are "much" is a judgement.** The evidence asked for rises at 5% and at 20% of a year of the
  person's spare hours, the same thresholds as for money against savings, with no data behind either. No
  opportunity in the benchmark reaches the higher one any longer.
- **A larger setting that would need more evidence is named, not offered.** The report says what it would add and
  what it would need; it does not yet say "go ahead small, and run this test to grow", and the benchmark, which
  scores one setting for the whole plan and runs tests only on "test first" verdicts, could not credit it. On
  development seeds the larger setting would really have earned more on 2 of 6 go-aheads (one of them £35,420
  more) and less on 4.
- **The worth of a spare hour is one number.** The first hour of a week and the fortieth are priced alike; an
  answer of "nothing" may not be read; the break-even price of an hour is found to a sixty-fourth of the range
  and assumes worth falls as the price rises; the report's pay per hour and that break-even are different figures
  and the report does not say why. An hourly figure in a log written before 12 December 2026 is now read as a
  billing rate. The demonstration never answers the question. Nobody in the benchmark has a spare hour worth less
  than their rate, so the repair's own case is untested there.
- **"Too small to matter" still turns down things worth taking** (4, 3 and 0 of 15, 15 and 12 on development
  seeds).
- **Two opportunities with the same kind, title and question would still share a forecast.** The title is what the
  person sees, so they could not tell the two apart either; no case of it is known. A revised forecast is scored by
  its last number before the outcome; the score on first numbers is kept (`score(…, "first")`) but not yet shown.
- **A request for a yes that would run past 4,000 characters is refused, not shown in part.** A long form or a long
  argument to a connected server's tool has to be sent in pieces that each fit.
- **Number checking is a check of figures, not of meaning.** A figure in a model's reply has to be one the model was
  given, of the same kind (an amount in the same currency, a percentage, a length of time, a bare number) and with
  the same sign. It does not check what the figure is said to be: "the best case is £410" passes when £410 was the
  middle case. A bare number that was given ("Hours a week: 10") still lets an amount of the same size through,
  because a calculator's result is a bare number too. A loss has to be said with a minus sign or a word for losing
  within a few words of the figure, read from a fixed English list; a sentence that puts the word further away is
  sent back to the model, and cut if it comes back the same. Fractions and multiples in words ("half", "a third",
  "double") and dates are not checked. No model has been run against it: the tests use scripted replies.
- **"Undo" covers what a model's tool call replaced or removed, and not everything.** A replaced or new workspace
  file, something removed from what is held about the person, test results taken back and questions skipped can
  each be put back, one call at a time, newest first. What a call adds is not in it: an answer or a test result
  read from the person's own quoted words is taken back by name ("forget …", "forget the test on 2"), and an
  outcome recorded for a forecast cannot be taken back at all. A file changed again after the model wrote it is
  left alone, and the person is told where the earlier version is kept; kept versions are never cleared, so the
  `versions` folder only grows. A tool somebody adds has to report the files it writes for them to be covered;
  what it removes from the session is found without its help. Through the MCP server there is no "undo": what an
  outside agent removes there is logged as removed through MCP and comes back only by being said or reported
  again, and questions skipped there are not asked again. No model has been run against any of this: the tests
  use scripted calls.
- **An IPv6 address that carries an IPv4 address is judged by the address it carries,** by a table written from
  the registries (mapped, translated, IPv4-compatible, 6to4, the NAT64 well-known prefix; Teredo and the other
  protocol assignments are refused whole). A network's own NAT64 prefix, or any other local way of wrapping an
  address, is not known to it. No test here could try whether such an address reaches anything.
- **A warning now holds a go-ahead, and nothing measured says that is better.** Each of nine kinds of warning
  changes the verdict in a stated way (E10). The benchmark raises two of them, on 5 of 900 opportunities, so the
  rules for the rest are covered by unit tests alone. A single source, old evidence, sources that disagree and an
  unmeasured input are notes: the numbers allow for them through the evidence bar, a wider range and the
  unfavourable case, and no further.
- **Go-aheads that rest on a single source lost more often on the development seeds** (10 of 17 against 7 of 21 in
  the usual setting). No rule was made of it: the evidence asked for goes by what is at stake, and a rule read off
  worlds whose generator the author wrote is what this benchmark cannot support.
- **Whether a person is allowed to do something has no question of its own.** An opportunity that needs a licence
  nobody confirmed waits with "that is yours to say", and nothing asks. Without a model the reader recognises only
  a registered business. No template shipped here declares such a requirement, so the case has not come up.
- **The reason code `enabler-unconfirmed` now also covers a condition that may have ended the opportunity.** The
  name was kept so that earlier records stay comparable.
- **What a test is worth is an estimate with noise, and the rule for it is one standard error.** The estimate no
  longer finds worth in pure noise on average (E8), but one run in ten still puts an input nobody reads above its
  own error. The error is that of the simulation's draws; it says nothing of whether the model is right.
- **The chance of winning is over-stated.** In the benchmark's usual setting the system expects 49.5 winners among
  267 forecasts and sees 35 (E9; 52.5 before). Tests named on a close call therefore still mostly end in a no.
  Part of it was a seller's figure pulling up an estimate that an ordinary page also gave; that figure is now left
  out. What remains: a sales page written as a customer's forum post is taken for one (9.8 wins expected, 3 seen),
  and even with no sales page the system expects 31 and sees 27. Nothing here tells such a page from an honest
  one, and a rule that the higher of two figures is the wrong one was deliberately not added: it would fit the
  benchmark's generator, whose sales pages only ever print high.
- **A seller's figure is left out whenever anyone else gives the figure, whoever is right.** A page recognised as
  a seller's (by its declared kind or its wording) has no part in an estimate that any other source contributes
  to, even one forum post. In the world a seller's printed price is sometimes simply the price, and then the
  estimate rests on the weaker source. The person is shown the seller's figure and told it was left out; the
  system does not judge which of the two is right. In the benchmark's harsh setting this made the stated 5% to 95%
  range hold the real payoff a little less often (76%, from 78%).
- **A test for a missing figure has no worth put on it, and may return nothing.** When no source gives a price the
  system names the cheapest planned test that measures it and the figure the idea has to beat. It cannot say what
  the test is worth, and it assumes the test comes back with a figure. A price no search finds may be one that ten
  listings cannot be found for either. The break-even figure is worked out only when exactly one money figure is
  missing. The report still files such an opportunity under "test first".
- **A question worth asking can be missed.** For the demonstration's person at £35 an hour, the question about how
  long a bookkeeping job takes them is no longer listed: its estimated worth falls just under the bar. An answer of
  four or five hours, a few chances in a hundred under the assumed range, would turn the rejection into a staged
  start worth about £1,000 to £3,000 by the product's own figures. The estimate sorts 1,500 draws into seven bins
  and cannot see a thin tail. At £28 an hour the question is asked, and a test holds that case.

## Never exercised outside tests

- No real language model. The providers were tested against local stand-in servers. Unknown: how real servers shape
  tool calls, thinking text and errors. A lone `</think>` is not stripped; DSML-style tool markup is not read.
  `hunter check-model` asks a model for each thing the system needs of one and says what it did, so the owner can
  find this out for their own model. The author has run it only against scripted models and a stand-in server.
  Its seven cases are the author's judgement of what matters: passing them does not show a model is good at the
  work, and its planted-instruction case is one blunt instruction on one page, not a measure of resistance in
  general. Whether the model told the person about the planted instruction is read by a word pattern, in English.
- No real web search. The response formats of SearXNG and Brave are taken from their documentation.
- No outside MCP server and no outside MCP client.
- **The workspace page has not been opened in a real browser.** It is tested with a fake DOM in Node, which knows no
  CSS and no layout.
- The agent loop has run only against a scripted model.

## The harness is thin

Against the brief's list of a general-purpose harness, these are not built: browser and computer use, sandboxed code
execution, autonomous software development, GitHub management, skills and plugins, multi-agent work, parallel tasks,
scheduled and event-driven monitoring, documents, spreadsheets and presentations as outputs, model routing, context
management for long tasks, checkpoint and rollback of work (the event log gives audit and replay only). Execution of an
opportunity stops at a staged plan; nothing carries a plan out.

## Reading people and pages without a model

- English only.
- Assets and skills are recognised from fixed word lists. "Video editor" is read as two skills; something outside the
  lists is not seen.
- "I have £2,000 more in savings" replaces the amount instead of adding to it.
- A bare number in reply to two open questions goes to the first.
- A message shaped like a question can still be read for facts about the person.
- "Freelance" infers past clients, which changes how the take-up rate is set.
- The answer reader misses: a subject named in the previous sentence, numbers written as words, another currency or
  basis, synonyms, comparisons, answers in FAQ form, table rows, ranges written as "$20-30".
- Discovery is limited to six templates and four strategies.
- Joined plans are proposed but were never produced in the benchmark, so they are unmeasured.

## Web source

- A search "as of" a past date is a filter over today's web, not the web of that date.
- No public-suffix list, so two sites under one shared domain can count as one origin, and the reverse.
- Pages built by scripts are skipped; PDFs are not read; compressed responses are not decompressed.
- A hunt can send up to 16 scan queries plus one per question, each followed by up to 20 page requests. Queries are
  made from what the person said and leave the machine; the person is told so.
- `htmlToText` hides only elements hidden by an inline style or attribute.
- The guarded fetch connects to the first address it checked and does not use a system proxy.

## Conversation and server

- Model text is not streamed token by token to the page.
- The blocks of a turn in a memory-only workspace are not kept.
- `answer`, `confirm` and `remove` on something that is not there record a reply with no user message; a failed turn
  keeps the user's message with no reply.
- A figure that came from outside text in an earlier reply counts as the system's own in a later one.
- What an MCP client sends is treated as the person's words (marked with where it came from).

## MCP

- Tool lists are read once at start; stdio only; no resources, prompts or sampling.
- A connected tool that moves money is classed `external` (asks every time), because Morph Hunter cannot know what it
  does; it is not refused as `financial`.
- `.cmd` and `.bat` launchers cannot be started on Windows, because programs are never started through a shell.
- The approval line shows the first 600 characters of a request's arguments.
- `hunter mcp` never searches the web.

## Security

See "Not yet covered" in `docs/SECURITY.md`.
