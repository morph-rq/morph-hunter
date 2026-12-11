# 0001. TypeScript on Node, no build step, no runtime dependencies in the kernel

Date: 2026-12-11. Status: accepted.

## Context
The system must run on Windows, macOS and Linux, be easy to install, and have numerics that are reproducible to the bit.
The owner's other project (Morph) is TypeScript run directly by Node; a kernel in the same language can be used by it
without a bridge. Python has richer numerical libraries, but the numerics here are small (sampling, sorting, binning,
regression on a few inputs) and a second runtime would double installation and auditing work.

## Decision
- TypeScript, ES modules, run by Node's built-in type stripping (Node ≥ 22.18). No enums, namespaces or parameter
  properties; imports carry the `.ts` extension.
- The kernel and harness use only Node built-ins. No runtime dependency is added without a written reason in this
  folder. Development may use TypeScript itself for type checking.
- Tests use `node:test`. Persistence is JSON Lines files (ADR 0003), not `node:sqlite`, which is still experimental.
- Numerics are written here with a seeded generator, so every simulation is reproducible from `(inputs, seed)`.

## Consequences
- Nothing to build; `node src/cli/main.ts` works after cloning. Supply-chain surface is Node itself.
- We write and test our own distributions, quantiles and estimators. Mitigated by property tests (for example
  0 ≤ EVSI ≤ EVPPI ≤ EVPI) and closed-form checks.
- Heavy analytics (large regressions, optimisation) may later justify an optional Python or WebAssembly tool behind
  the same interfaces.

## Revisit when
A needed numerical method cannot be implemented and tested here in reasonable size, or Node changes type stripping.
