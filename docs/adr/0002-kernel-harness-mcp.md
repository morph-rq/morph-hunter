# 0002. A model-free kernel, a replaceable harness, and the kernel exposed over MCP

Date: 2026-12-11. Status: accepted.

## Context
Ledger 01: on current benchmarks the agent loop moves results by a few points and the model by about 25; every harness
component encodes an assumption about a model's weakness and goes stale. What is specific to this project is not the
loop but the opportunity intelligence: representation, economics, verification, learning.

## Decision
- The **kernel** has no model and no network. It takes typed data and returns typed data.
- The **harness** (conversation, tools, permissions, providers, server, CLI) is thin and lives beside it.
- The kernel's functions are also served as tools by an **MCP server**, so another harness can use them.

## Consequences
- The kernel is testable offline and deterministically; most of the test suite needs no model.
- The whole pipeline runs with the deterministic `heuristic` provider. With no model it reads less and proposes less,
  and says so in its reports.
- Harness breadth (browser use, computer use, scheduling, multi-agent) can grow, or be borrowed from another harness,
  without touching the kernel.

## Revisit when
A kernel function turns out to need a model inside it to be useful. The rule then is to split it: the model proposes a
structure through a role, the kernel checks and computes.
