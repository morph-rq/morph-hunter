# Known limitations

Updated with every milestone. If something here is fixed, move it to `docs/PROGRESS.md` with the commit.

## Fundamental

- **No evidence of real-world value yet.** Nothing in this repository has been tested against real outcomes. The
  benchmark is synthetic (ADR 0012) and written by the same author as the system.
- **Models may know the future of a "past" question.** Point-in-time replay controls what the system's store held at a
  date, not what a language model absorbed in training.
- **The decision model only values what is in it.** An option or a risk nobody wrote down has no measured value.
- **Utility and discounting are simplifications.** CRRA on wealth with one discount rate; taxes as a flat rate.
- **Origin detection is heuristic.** Two pages that copy a third without saying so can look independent.

## Current version

See `docs/PROGRESS.md` for what is built. Until that file says otherwise:

- Without a model, discovery is limited to built-in mechanism templates and claim extraction to pattern rules.
- Browser use, computer use, scheduling, multi-agent work, document artifacts and the plugin system are not built.
- No real model endpoint has been exercised; the provider adapters are tested against local stand-in servers only.
- No real web search has been exercised in tests.
