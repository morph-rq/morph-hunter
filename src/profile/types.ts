// The person's resources. Confirmed facts and inferred ones are never mixed.

import type { Dist } from "../econ/dist.ts";

export const RESOURCE_KINDS = [
  "capital", "income", "time", "skill", "asset", "compute", "location", "language", "network", "audience", "ip",
  "business", "account", "eligibility", "constraint", "goal", "risk",
] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];

export type Resource = {
  id: string;
  kind: ResourceKind;
  /** Dotted canonical tag, most general first: "compute.gpu.rtx4090", "skill.software", "capital.liquid". */
  tag: string;
  label: string;
  value?: number;
  unit?: string;
  /** confirmed: the person said it or an authorised integration showed it. inferred: derived, with the reason. */
  status: "confirmed" | "inferred";
  source: { kind: "message" | "integration" | "inference" | "edit"; ref?: string; quote?: string; reason?: string };
  at: string;
};

export type Profile = {
  resources: Resource[];
  /** Tags the person removed; an extractor must not bring them back from the same message. */
  retracted: string[];
};

/** A decision input that may be known, inferred or simply assumed. */
export type Known = {
  value: number;
  /** unknown: there is no basis even for an assumption; the value is a placeholder and must not be used as a fact. */
  status: "confirmed" | "inferred" | "assumed" | "unknown";
  /** For inferred and assumed values: the plausible range, used to test whether asking would change anything. */
  range?: Dist;
  why: string;
};

export type DecisionInputs = {
  currency: string;
  liquidCapital: Known;
  weeklyHours: Known;
  /** What an hour of the person's time is worth in their next best use. */
  hourlyValue: Known;
  /** Annual return the person's capital would earn otherwise. */
  discountRate: Known;
  /** Coefficient of relative risk aversion. 0 is risk neutral; 1 is log utility. */
  riskAversion: Known;
  /** Flat effective tax rate on profit. A simplification. */
  taxRate: Known;
  /** Most the person is prepared to lose, as money. */
  affordableLoss: Known;
  region: { value: string; status: "confirmed" | "inferred" | "assumed" };
};
