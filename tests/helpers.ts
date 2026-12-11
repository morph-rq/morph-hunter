import type { Genome } from "../src/genome/types.ts";

/** A small complete genome for tests: sell `units` a month at `price`, pay `setup` once and `cost` a month. */
export function miniGenome(patch: Partial<Genome> = {}): Genome {
  return {
    id: "g_test",
    title: "Test",
    summary: "A small test opportunity.",
    mechanism: { kind: "transformation", payer: "customers", job: "a job", valueSource: "work" },
    persistence: [{ kind: "effort", text: "It is tedious." }],
    quantities: {
      units: { dist: { kind: "fixed", value: 10 }, label: "Units a month", basis: "assumption" },
      price: { dist: { kind: "fixed", value: 100 }, label: "Price", basis: "assumption" },
      cost: { dist: { kind: "fixed", value: 200 }, label: "Monthly cost", basis: "assumption" },
      setup: { dist: { kind: "fixed", value: 1200 }, label: "Setup cost", basis: "assumption" },
      revenue: { formula: "units * price", label: "Revenue a month", basis: "assumption" },
    },
    cashflow: [
      { name: "setup", kind: "outflow", category: "capex", amount: "setup", every: "once", from: 0 },
      { name: "sales", kind: "inflow", category: "revenue", amount: "revenue", every: "month", from: 1 },
      { name: "running", kind: "outflow", category: "opex", amount: "cost", every: "month", from: 1 },
    ],
    effort: [],
    requirements: [],
    produces: [],
    enablers: [],
    killConditions: [],
    stages: [],
    experiments: [],
    risks: [],
    horizonMonths: 12,
    currency: "USD",
    domain: "test",
    lineage: { operator: "manual", strategy: "test", parents: [] },
    ...patch,
  };
}

export const PLAIN = { hourlyValue: 0, discountRate: 0, taxRate: 0 };

export function close(actual: number, expected: number, tolerance: number, message?: string): void {
  if (!(Math.abs(actual - expected) <= tolerance)) {
    throw new Error(`${message ?? "value"}: expected ${expected} ± ${tolerance}, got ${actual}`);
  }
}
