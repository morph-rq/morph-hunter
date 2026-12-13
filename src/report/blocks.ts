// The closed catalog of things a reply can show. The host builds every block from values the kernel computed;
// a page draws them and can draw nothing else, and a model never writes one. Each block carries the numbers a
// chart needs and the sentences a reader needs, already rounded to what the estimate supports.

import type { Verdict, Severity } from "../verify/types.ts";

export type Figure = { label: string; value: string; note?: string };

export type VerdictBlock = {
  type: "verdict";
  /** The whole result in one sentence. */
  headline: string;
  /** True when nothing is worth doing or testing now. */
  nothing: boolean;
  counts: { examined: number; pursue: number; test: number; watch: number; unknown: number; rejected: number; notOpen: number };
  lines: { id: string; title: string; verdict: Verdict; label: string; reason: string }[];
  /** Said when the sources are not real ones. */
  caution?: string;
};

export type OpportunityBlock = {
  type: "opportunity";
  id: string;
  title: string;
  summary: string;
  verdict: Verdict;
  label: string;
  /** Who pays, for what, and where the value comes from. */
  how: string;
  /** What set the proposal off. */
  why: string;
  strategy: string;
  reasons: string[];
  figures: Figure[];
  findings: { severity: Severity; text: string }[];
  stages: { name: string; description: string; when: string; reversible: boolean }[];
  /** Why the gap exists and has not closed. */
  persistence: string[];
  improved?: string;
  /** A change to a setting that waits on a figure the person knows and has not given. */
  heldBack?: string;
  /** A setting that looked better still and is not the advice, with what it would need first. */
  passedOver?: string;
  timing?: string;
  /** Short form: only the title, the verdict and the reasons are meant to be shown. */
  compact: boolean;
};

export type DistributionBlock = {
  type: "distribution";
  id: string;
  title: string;
  currency: string;
  bins: { from: number; to: number; share: number }[];
  marks: { p5: number; p25: number; p50: number; p75: number; p95: number; mean: number };
  pLoss: number;
  note: string;
};

export type CashflowBlock = {
  type: "cashflow";
  id: string;
  title: string;
  currency: string;
  /** Cumulative cash position at the end of each month, time not charged. */
  p10: number[];
  p50: number[];
  p90: number[];
  /** Month the middle path is back to zero, or null when it never is within the horizon. */
  paybackMonth: number | null;
  /** Most cash tied up on the middle path and on a bad one. */
  peak: { typical: number; bad: number };
  byCategory: { category: string; total: number }[];
  note: string;
};

export type EvidenceInput = {
  name: string;
  label: string;
  value: string;
  range?: string;
  basis: "evidence" | "reference-class" | "user" | "choice" | "assumption" | "tested" | "open";
  basisLabel: string;
  critical: boolean;
  origins?: number;
  stale?: boolean;
  conflictsWithPrior?: boolean;
  /** A sentence that names what the sources say, what is usual, and how the two were weighed, when they cannot both be right. */
  conflict?: string;
  sources: { title: string; origin: string; kind: string; url?: string; published?: string; quote: string; value?: string; stance: "supports" | "refutes" }[];
  note?: string;
  /** A sentence about a figure that was found and kept out of the estimate because only a seller vouches for it. */
  aside?: string;
};

export type EvidenceBlock = {
  type: "evidence";
  id: string;
  title: string;
  inputs: EvidenceInput[];
  /** `stake` and `share` are money. `atStake` says the money and the person's hours before the first exit, apart, in words. */
  bar: { tier: 0 | 1 | 2; met: boolean; stake: string | null; share: string | null; atStake: string | null; gaps: string[] };
  /** Figures that were found and not used, and why. */
  cautions: string[];
  /** Short form: shown for an opportunity that is not a lead, to say what is missing. */
  compact: boolean;
};

export type SensitivityBlock = {
  type: "sensitivity";
  id: string;
  title: string;
  currency: string;
  /** The value when everything is at its average. */
  base: number;
  rows: { quantity: string; label: string; low: number; high: number; swing: number }[];
  note: string;
};

export type FitBlock = {
  type: "fit";
  id: string;
  title: string;
  feasible: boolean;
  blockers: string[];
  owned: { description: string; resource: string; status: "confirmed" | "inferred" }[];
  missing: { description: string; critical: boolean; acquire?: string }[];
  eligibility: { description: string; confirmed: boolean }[];
  edges: string[];
};

export type ExperimentBlock = {
  type: "experiment";
  id: string;
  title: string;
  kind: "test" | "first-stage";
  name: string;
  description: string;
  measures?: string;
  figures: Figure[];
  reversible: boolean;
  why: string;
  /** For a test: how to say what it came to, so that the estimate it measures can be updated on it. */
  afterwards?: string;
  /** For a test: what to do if the person will not run it. One sentence, from the same rules with no test on offer. */
  otherwise?: string;
};

export type QuestionBlock = {
  type: "question";
  id: string;
  text: string;
  why: string;
  unit: string;
  worth: string | null;
  bearsOn: string[];
};

export type PortfolioBlock = {
  type: "portfolio";
  titles: string[];
  figures: Figure[];
  shared: { risk: string; titles: string[] }[];
  leftOut: { title: string; because: string }[];
};

export type ProfileBlock = {
  type: "profile";
  resources: { label: string; kind: string; status: "confirmed" | "inferred"; reason?: string }[];
  inputs: { label: string; value: string; status: "confirmed" | "inferred" | "assumed" | "unknown"; why: string }[];
};

export type ForecastsBlock = {
  type: "forecasts";
  items: { id: string; subject: string; statement: string; due?: string }[];
  note: string;
};

export type ActivityBlock = {
  type: "activity";
  steps: { id: string; title: string; detail: string }[];
  research: { queries: number; documents: number; findings: number; rejected: number; signals: number };
  /** Pages that were read with suspicion, and why. */
  cautions: string[];
};

/** Something that waits for the person's yes. Built by the harness, never by the kernel. */
export type ApprovalBlock = {
  type: "approval";
  id: string;
  action: string;
  effect: "write-local" | "external" | "financial";
  summary: string;
  /** Hash of the exact payload the yes would cover. */
  payloadHash: string;
  status: "waiting" | "approved" | "declined" | "expired";
  /** After a yes: whether it went through, and what came back. The answer is outside text, shown as a quotation. */
  outcome?: { ok: boolean; answer?: string };
};

export type Block =
  | VerdictBlock | OpportunityBlock | DistributionBlock | CashflowBlock | EvidenceBlock | SensitivityBlock | FitBlock
  | ExperimentBlock | QuestionBlock | PortfolioBlock | ProfileBlock | ForecastsBlock | ActivityBlock | ApprovalBlock;

export const BLOCK_TYPES = [
  "verdict", "opportunity", "distribution", "cashflow", "evidence", "sensitivity", "fit", "experiment", "question",
  "portfolio", "profile", "forecasts", "activity", "approval",
] as const satisfies readonly Block["type"][];

export type Report = {
  headline: string;
  blocks: Block[];
  markdown: string;
};
