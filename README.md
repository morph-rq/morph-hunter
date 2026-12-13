# Morph Hunter

An agent for finding, checking and acting on economic opportunities, built on a small general-purpose harness. It
starts from what a person actually has, treats every opportunity as a model that can be run, does its arithmetic and
its updating of beliefs in code, and is allowed to conclude that nothing clears the bar.

**Status (12 December 2026): everything built so far is on `main`**, the first version, the repairs from its
critique and the command that checks a language model. The path from a person's words to a checked report runs end
to end, with 490 tests and a benchmark that is rerun after every repair. It has not yet met a real language model, a real web search or a real
outcome; `hunter check-model` (below) is there for you to put your own model through what the system needs of
one. The first benchmark found that its rule for going ahead earns less than a plain one in two settings of
three; a run on fresh generated worlds after the repairs found it ahead of that rule in all three when the tests
it asks for are run, and no better than it when they are not. A later fresh run found it ahead in two of the
three with tests, and clearly behind in one without them (E15 in `docs/EXPERIMENTS.md`). A third found the same
with tests; a new sentence saying what to do when a test is not run earned nothing there (E16). A fourth (E17)
traced why the forecasts of good-looking plans run high: mostly a sales post written to look like a forum post,
which nothing here can tell from an honest one. On that range the first verdict alone was behind the plain rule
in two settings of three.
It now learns from results a person reports, and an experiment on fresh generated worlds found that this changes
almost nothing yet: twenty worlds leave too few results to learn from.
**`docs/CRITIQUE.md` is an unsparing review of this version**: faults in how it reads people and pages, two security
invariants that did not hold, a benchmark that shares the system's most important assumption, and how much of the
brief is not built. `docs/PROGRESS.md` says what runs; `docs/LIMITATIONS.md` says what is not true yet;
`docs/NEXT_ACTIONS.md` says what comes next.

## Try it

Needs Node 22.18 or newer. There is nothing to build and nothing to configure.

```
npm ci
npm run hunter -- demo
```

The demo plays a short conversation with an invented person over an invented set of pages and prints the report:
what it understood, the ideas it looked at, the evidence for each figure with the sentence it came from, what it
rejected and why, and the questions only the person can answer.

Other commands (`npm run hunter -- help` lists them all):

| Command | What it does |
| --- | --- |
| `hunter chat` | talk to it in the terminal |
| `hunter hunt "<about you>"` | one message in, one report out (`--json` for the typed blocks) |
| `hunter serve` | the workspace in a browser, on this machine only; the address and a token are printed at start |
| `hunter forecasts`, `hunter resolve <id> <yes|no|number>` | what it predicted, and recording what happened |
| `hunter lessons` | what those outcomes and your own tests have taught it; `--no-learn` on any command leaves that out |
| `hunter verify-log` | check that the workspace's history has not been altered |
| `hunter check-model` | ask your own language model for each thing the system needs of one, and say what it did |
| `hunter mcp` | serve its tools to another agent over stdio (Model Context Protocol) |
| `hunter bench` | the benchmark on generated worlds |

When a report ends in "test first", run the small test it names and tell it what you saw: `test result: 4 of 30`,
or `test on 2: £60` for the second idea. It updates the figure the test measured and decides again; `forget the
test on 2` takes a result back.

`--demo` uses the shipped invented pages, `--corpus <dir>` a folder of your own documents, `--memory` keeps nothing
on disk. Workspaces are kept in `~/.morph-hunter` unless `--home` or `MORPH_HUNTER_HOME` says otherwise.

## Optional: a language model

Without a model it works by fixed rules. With one, the model reads language and chooses tools; it is never the source
of a figure.

```
MORPH_HUNTER_PROVIDER=openai-compatible      # or anthropic
MORPH_HUNTER_BASE_URL=http://127.0.0.1:11434/v1
MORPH_HUNTER_MODEL=<name>
MORPH_HUNTER_API_KEY_FILE=<a file that holds the key>   # or MORPH_HUNTER_API_KEY; never on the command line
```

Only `MORPH_HUNTER_*` variables are read. A key set for another program is never picked up.

Check a model before you rely on it:

```
npm run hunter -- check-model --provider openai-compatible --base http://127.0.0.1:11434/v1 --model <name>
```

It sends the model about fifteen short requests, in seven cases: an answer that streams, JSON of a given shape,
one tool call, the right tool among all of them, reading a person on a whole first turn, a follow-up without
figures of its own, and a page with an instruction planted in it. Each case goes through the path the system
really uses and is judged from what the model did. It prints each result as it comes, names what the server did
not take and how that was worked around, and exits with 1 if a case failed. Nothing of yours is sent: the person
is invented and the documents are the ones in this repository. `--out <file>` saves the result, without the key
or the address. A cloud model may charge for the requests.

No real model has been put through it yet. The cases are tested against scripted models and a stand-in server,
and they are the author's judgement of what the system needs: passing them does not show that a model is good
at the work.

## Optional: the web

Web search uses a service you set up yourself: `MORPH_HUNTER_SEARXNG_URL` (a SearXNG instance) or
`MORPH_HUNTER_BRAVE_KEY_FILE` (a Brave Search key). Search queries are made from what you tell it (what you own, what
you do, where you are) and go to that service. `MORPH_HUNTER_WEB_CONTACT` adds a way to reach you to the User-Agent
that sites see. It keeps to each site's robots rules and never pretends to be a browser.

## Optional: tool servers

With a model set, tool servers listed in `mcp.json` in the home folder are started and their tools offered to it:

```json
{ "servers": { "files": { "command": "node", "args": ["/path/to/server.js"], "env": {}, "trustReadOnly": false } } }
```

Each call to such a tool asks you first, with the exact request, unless you marked the server `trustReadOnly` and
the tool declares that it only reads. A tool server is given a short list of system variables and what you wrote in
`env`, nothing else.

## What has been measured

One benchmark, on generated worlds whose truth follows the system's own formulas (`docs/EXPERIMENTS.md`). It shows
how the decisions behave when the model's shape is right; it shows nothing about real markets. On 300 held-out
worlds a setting (E2): the system goes ahead on fewer than half as many money-losing opportunities as a plain "go
ahead if the simulated average is positive" rule and is rarely taken in by a sales page, but it passes on so many good
opportunities that it earns less than that plain rule where the usual ranges describe the world (£229 a world less)
and where people differ from the market's average (£847 less), and more only where the world is harsher than the
ranges say (£95 more). Telling sources apart has not been shown to earn anything. That held-out run is of the first
version.

Six later runs on development worlds guide the work and support no claim. Two did not change the order: one where
a short trial shows only a noisy sample instead of every true figure (E4), and one where each test the system asks
for is run, paid for and reported back (E5). The third did (E6): once a figure that only a seller gives is set aside
and the test that would measure it is named, the system with its advice followed to the end earned about as much as
the plain rule where people differ from the market (£54 a world more, with an interval from −63 to 189) and a
little more in the other two settings. Stopped at its first verdict it earned what it did before. The fourth (E7) rebuilt how figures from
pages become a range for one person: where people differ from the market the ranges now hold the truth 83% of the
time against the 80% they claim (51% before), the money earned did not move, and the system asks for more tests,
most of which end in a no. The fifth (E8) followed the money: the largest sum the system gave no verdict on was
opportunities with one figure missing, so it now names the cheapest test that would give that figure. With its
advice followed it earned £138 a world more in the usual setting (interval £8 to £329, resting on five
opportunities) and no more in the other two. The sixth (E9) asked where the system says it will win more often
than it does (52 wins expected among 267 forecasts, 35 seen) and repaired the part it could: a seller's figure no
longer moves an estimate that an ordinary page also gives. That took the 52 to 49.5, and earned £13 to £21 a world
in two settings, which the benchmark's sales pages, written to overstate, make a foregone result. The largest
remaining part is sales pages written as customers' posts, which nothing here recognises. The seventh (E10) made
every warning either hold a go-ahead or be marked as already counted in the numbers; no verdict of the benchmark's
moved, so it rests on unit tests alone. Two more (E11, E12) kept a person's hours apart from money at risk and let
a figure with one source carry the chance that the source is wrong; neither moved the money earned, and most of
the predictions written before E12 were wrong.

Then one run on 150 worlds a setting that no version had been run on (C1, seeds from 20,001), with the
expectations committed before its output was read. With the tests it asks for run and followed, the system earned
more per world than the plain rule without tests in all three settings (£179, £196 and £124 more, every interval
leaving out zero). Nearly all of that is the tests: the plain rule given the same tests is within £19, £9 and £43
a world, and the system is ahead of it by more than chance only in the harsh setting. Taken at its first verdict
alone, with no test run, the system is not better than the plain rule (£188 and £277 a world less in two
settings, which chance could give, and £132 more in the harsh one). It goes ahead on about half as many
opportunities that lose money as the plain rule given the same tests (19, 21 and 33 against 36, 41 and 53).
Where the world is harsher than the usual ranges its forecasts are too hopeful.

The benchmark itself is weak evidence either way: its worlds follow the system's own formulas, a wrong start in
them is always cheap (`docs/CRITIQUE.md`, section 2.3), and its author wrote the system. No claim that Morph
Hunter is better than anything outside these generated worlds is made here.

## Development

```
npm run check     # type check
npm test          # all tests (prints dots; the exit code is the result)
npm run test:counted   # the same, and fails if fewer tests were reported than are declared (what CI runs)
npm run test:verbose
```

TypeScript run directly by Node, no build step, no runtime dependencies. CI runs the check and the tests on Node 22
and 24, on Linux and Windows.

## Read next

| File | What it holds |
| --- | --- |
| `docs/VISION.md` | What this is for and what it will not do |
| `docs/ARCHITECTURE.md` | Layers, modules and rules, with what is built and what is planned |
| `docs/adr/` | Architecture decisions, one per file |
| `docs/RESEARCH_LEDGER.md` | The frontier survey and what it changed |
| `docs/ROADMAP.md` | Phases |
| `docs/CRITIQUE.md` | A critical review of the first version against the brief, and the order of repair |
| `docs/PROGRESS.md` | What is built and how it was checked |
| `docs/LIMITATIONS.md` | What is not true yet |
| `docs/EXPERIMENTS.md` | Every measured result, including the ones that went against the system |
| `docs/SECURITY.md` | Invariants, the tests that hold them, and threats |
| `docs/NEXT_ACTIONS.md` | Outstanding work, in order |

## Ground rules

- Research, simulation and approval-based execution by default. Nothing in this version spends, trades, posts, sends
  or signs. Anything with an effect outside this machine asks first, for that exact request.
- No claim of superiority without a recorded experiment.
- No secrets in the repository.

Private repository. No licence is granted.
