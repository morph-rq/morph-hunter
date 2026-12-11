# Vision

Morph Hunter is an autonomous agent for finding, checking and acting on economic opportunities, for any person or
organisation, starting from what they actually have.

It is not a chatbot with a business prompt, a trading bot, a screener or a dashboard. The claim it has to earn is narrow
and testable:

> Given a person's real resources and a body of evidence, it finds opportunities that are worth more than what the person
> would otherwise do, says how sure it is and why, says what would change its mind, names the cheapest next test, and
> says "nothing here clears the bar" when that is true.

## What makes it different

1. **An opportunity is a program, not a paragraph.** Every opportunity is an *Opportunity Genome*: a typed, executable
   object holding the mechanism that creates value, the reason the gap still exists, a cash-flow model over uncertain
   quantities, what it needs, what it assumes, what would kill it and how to pursue it in stages. Genomes can be
   simulated, compared, split, recombined, mutated, fitted to a person, moved to another domain and updated from
   outcomes, all by deterministic code.
2. **Arithmetic and belief updating never happen inside a language model.** Models propose structures (a genome, a claim
   with its quote, a counter-argument). Host code does the simulation, the evidence fusion, the decision analysis and
   the checks. The research ledger shows why: models are poor Bayesian aggregators, launder copied sources and inflate
   their own ideas.
3. **One currency for every choice about attention: value of information.** Whether to research further, which
   assumption to test, which question to ask the person, which change is worth an alert: each is decided by the same
   test, "does knowing this change the decision by more than it costs to find out?"
4. **Refusal is a first-class result.** A "do nothing / current best alternative" option is always in the choice set,
   and an opportunity has to beat it at the evidence bar its stake demands. The agent is built to conclude that nothing
   investigated is attractive.
5. **Every opportunity must explain why it still exists.** If something is profitable and easy, someone usually already
   does it. A genome carries a *persistence thesis* (why the gap exists and why this person can take it), and an
   unsupported thesis is treated as evidence against the opportunity.
6. **It learns from reality, on the record.** Every probability it states is registered with a resolution rule and
   scored later. Past states can be replayed exactly as they were known, so evaluation has no hindsight.

## Who it is for

A student with a laptop and ten hours a week, an engineer with a GPU, a shop owner with a van and a lease, a researcher
with a method, an investor with capital, an enterprise with idle assets. No user is hard-coded. The agent builds an
editable model of the person's resources from conversation and from what they authorise it to see, keeps confirmed facts
apart from inferred ones, and asks a question only when the answer would change a decision.

## What it will not do

- Move money, borrow, trade, buy, sign or post without explicit authorisation for that exact action. Research,
  simulation and approval-based execution are the default.
- Change its own safety, permission or financial limits. Self-improvement works on prompts, strategies and parameters
  inside those limits, behind an evaluator and a rollback.
- Claim to be the best. Capabilities are stated at the level the benchmarks in `docs/EXPERIMENTS.md` support.

## Shape of the system

A small **kernel** (world model, genome, economics, decisions, verification, discovery, learning) with no model
dependency; a **harness** around it (conversation, tools, permissions, providers, persistence) that can also be replaced:
the kernel is exposed over MCP so another harness, including Morph, can use it; and a **workspace UI** whose every
element is drawn from a typed block the backend produced. See `docs/ARCHITECTURE.md`.
