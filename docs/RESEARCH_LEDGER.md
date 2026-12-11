# Research ledger

The frontier survey behind the architecture, done on 11 December 2026 before any code was written. Four files, about
125 entries. Each entry records the innovation, measured results, limitations, licence and a verdict
(ADOPT / ADAPT / WATCH / AVOID). Each file ends with what could not be verified.

| File | Areas | Entries |
| --- | --- | --- |
| [01 Harnesses and interfaces](research/01-harness-and-interfaces.md) | agent harnesses, autonomous software engineering, browser and computer use, MCP and tools, sandboxing and prompt injection, generative UI, model routing and small models | 30 |
| [02 Research, memory and learning](research/02-research-memory-learning.md) | deep research and citation accuracy, source reliability, multi-agent systems, knowledge graphs and belief revision, self-improving agents | 30 |
| [03 Forecasting, causality and decisions](research/03-forecasting-causality-decisions.md) | LLM forecasting and calibration, causal inference, decision theory, value of information, quantitative finance agents, opportunity theory; formulas F1–F16 | 35 |
| [04 Discovery, evolution and benchmarks](research/04-discovery-evolution-benchmarks.md) | automated scientific discovery, evolutionary search, idea generation and diversity, adversarial verification, economic benchmarks, proactive agents | 32 |

## What the survey changed in the design

| Finding | Where | Consequence here |
| --- | --- | --- |
| The agent loop moves benchmark results a few points; the model moves them about 25 | 01 | Own a small loop; put the effort into representation, verification and evaluation (ADR 0002) |
| Session as an append-only log outside a stateless harness | 01 | Event log with replay (ADR 0003) |
| In-band prompt-injection defences fail under adaptive attack | 01 | Invariants in host code, outside text is data (ADR 0009) |
| Only 39–77% of cited claims in deep-research systems are supported, falling as tool calls grow | 02 | Host-side quote and number check for every claim; research depth bounded by value of information |
| Models credit copies of one page as independent evidence | 02 | Fusion over independent origins (ADR 0005) |
| Models are poor Bayesian aggregators | 02 | Credence arithmetic in code |
| Prose handoffs lose provenance warnings; typed verdicts do not | 02 | Typed claim status and verdict travel with every structure |
| Multi-agent pays for breadth-first read-only work and hurts sequential planning; debate is mostly voting | 02 | One writer, optional read-only scouts, a clean-context attacker, no debate (ADR 0008) |
| Self-written lessons mostly do not help and carry luck | 02 | Learn from scored forecasts and graded decisions, not from narrative lessons |
| No public evidence that LLMs beat a price they are shown | 03 | Look where no price exists; always carry a baseline; no trading |
| EVPI, EVPPI and EVSI from one Monte Carlo sample | 03 | Value of information as the common currency (ADR 0007) |
| Model-proposed causal edges: high recall, poor precision | 03 | Causal edges enter as low-weight hypotheses |
| Machine ideas beat human ideas on the pitch and lose after execution | 04 | Score after a cheap execution step; the simulator and the first stage are that step |
| An LLM judge cannot be the fitness function | 04 | Fitness is the decision analysis after verification (ADR 0011) |
| Repeated sampling matched evolutionary search at equal cost | 04 | It is the mandatory baseline for every discovery strategy |
| Economic simulations get gamed; public benchmarks rot | 04 | Own planted-truth benchmark with traps and held-out seeds (ADR 0012) |
| A mistimed alert costs more trust than a good one earns | 04 | Alerts gated by whether a decision would change |

## Limits of the survey

- The web-search allowance ran out for two of the four researchers; adversarial verification and proactive monitoring
  have no sweep after mid-2026.
- Many licences are marked "not verified" or taken from memory. Before any code is copied from a listed project its
  licence must be read at the source and recorded in `THIRD_PARTY_NOTICES.md`. So far nothing has been copied.
- Several numbers come from abstracts only. Each file lists them under "Open questions / not verified".
- The survey is a snapshot. New entries are added to the numbered files with a date; this page is updated when a
  finding changes a decision.
