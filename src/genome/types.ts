// The Opportunity Genome: an opportunity as typed, executable data. See docs/adr/0004-opportunity-genome.md.

import type { Dist } from "../econ/dist.ts";

export const MECHANISMS = [
  "spatial-arbitrage", "temporal-arbitrage", "transformation", "aggregation", "intermediation", "risk-transfer",
  "information-advantage", "cost-collapse", "capacity-utilisation", "regulatory-change", "bundling", "unbundling",
  "productisation", "other",
] as const;
export type Mechanism = (typeof MECHANISMS)[number];

/** Why a profitable gap has not already been closed by someone else. */
export const BARRIERS = [
  "access",      // needs a resource few people have
  "novelty",     // became possible only recently
  "attention",   // too small or too awkward for larger players
  "knowledge",   // needs know-how that is rare where the gap is
  "regulation",  // permitted only to some, or newly required
  "capital",     // needs capital most candidates lack
  "effort",      // tedious or unpleasant work others avoid
  "trust",       // needs relationships or reputation
  "location",    // only reachable from a place
] as const;
export type BarrierKind = (typeof BARRIERS)[number];

/** Where a number comes from. Reports show it next to every figure. */
/**
 * Where a figure comes from. "user" is only ever something the person said: a figure the plan picked for them to
 * change is a "choice", and a range that is usual for people who have what they have is still a usual range
 * ("reference-class", with `cohort` set). See docs/adr/0014-only-what-was-said-is-shown-as-said.md.
 */
export type Basis = "evidence" | "reference-class" | "user" | "choice" | "assumption" | "tested";

/** What the person's own tests of an input came to, taken together. */
export type TestedSummary = {
  /** How many results were used. */
  results: number;
  /** Tries and successes over every count reported. */
  trials?: number;
  successes?: number;
  /** Every figure read, and how far off the readings taken together can be, as a share of the figure. */
  readings?: number[];
  relSd?: number;
  /** The size of the plan's own test of this input, when it offers one. */
  plannedTrials?: number;
  /** True when the test was at least as large as the plan asks for: the input then counts as measured. */
  enough: boolean;
};

export type ResearchQuestion = {
  /** A plain question a person or a model could answer from a document. */
  text: string;
  /** Words that must be near the answer; used for retrieval and for the offline extractor. */
  terms: string[];
  /** Names that must all be in the sentence or the title: the market, the place, whatever makes it this figure and not a similar one. */
  must?: string[];
  /** For a yes/no question: words that, next to the subject, say the answer is no. */
  against?: string[];
  /** For a yes/no question: the setting it is asked about. One of these must be in the sentence or the title, so that "prohibited in checked baggage" is not read as an answer about rental platforms. */
  anyOf?: string[];
  /** What kind of number is expected. */
  unit: "money" | "money-per-hour" | "money-per-month" | "money-per-unit" | "percent" | "count" | "count-per-month" | "hours" | "months" | "boolean";
};

export type Quantity = {
  /** A leaf: an uncertain input. Exactly one of dist and formula is set. */
  dist?: Dist;
  /** A derived value: an expression over other quantities (no time). */
  formula?: string;
  unit?: string;
  label: string;
  basis: Basis;
  /** World-model claim key this value rests on. Quantities that share a claim share their draws. */
  claim?: string;
  question?: ResearchQuestion;
  /** True when the decision is expected to hinge on it. */
  critical?: boolean;
  /**
   * How far one person's figure tends to lie from the market's, as a standard deviation of the logarithm (amounts)
   * or of the log-odds (shares). 0 for a figure that is the same for everyone, such as a posted fee. Left out, the
   * declared default applies (src/genome/pool.ts).
   */
  ownSpread?: number;
  /** True when the person is the best source for it (their own costs, speed, prices they already charge). */
  userKnows?: boolean;
  /** Random stream to draw from, when an operator needs the value to stay tied to the genome it came from. */
  stream?: string;
  note?: string;
  /** Set when the person has reported results of their own test of this input. */
  tested?: TestedSummary;
  /** Set when earlier results moved the usual range this input starts from (src/learn/experience.ts). */
  learned?: { shift: number; results: number };
  /**
   * Set where the range is the usual one for people who have something the plan asks for (the requirement's id),
   * put in because this person has it. Nobody measured it for this person. Pages about the market at large do
   * not speak to it, and results are learned from apart from those of people who lack the thing.
   */
  cohort?: string;
};

/** A choice the person controls, as opposed to something uncertain: scale, price point, how hard to push. */
export type Lever = {
  id: string;
  label: string;
  /** The leaf quantity the choice sets. */
  quantity: string;
  options: number[];
};

export type CashCategory =
  | "revenue" | "capex" | "opex" | "acquisition" | "fees" | "working-capital" | "compliance" | "financing" | "other";

export type CashLine = {
  name: string;
  kind: "inflow" | "outflow";
  category: CashCategory;
  /** Expression for the amount: per month when `every` is "month", in total when "once". May read `t`, the month. */
  amount: string;
  every: "month" | "once";
  /** First month (0-based). */
  from: number;
  /** Last month, inclusive. Defaults to the horizon for monthly lines. */
  to?: number;
};

export type Effort = {
  name: string;
  /** Expression for the person's own hours per month. May read `t`. */
  hoursPerMonth: string;
  from: number;
  to?: number;
};

export type Requirement = {
  id: string;
  /** Resource tag the person must hold, for example "compute.gpu" or "skill.software". Prefix match. */
  tag: string;
  description: string;
  /** Without it the opportunity cannot start. */
  critical: boolean;
  /** A legal or eligibility condition; never assumed to be met. */
  eligibility?: boolean;
  /** Quantity replacements that apply when the person already holds the resource: their edge. */
  ifOwned?: Record<string, { dist?: Dist; formula?: string; note: string }>;
  /** What it takes to get the resource when missing. Absent means it cannot simply be bought. */
  acquire?: { cost: number; months: number; note: string };
};

export type Barrier = {
  kind: BarrierKind;
  text: string;
  /** Claim key that supports the barrier, if it rests on a fact about the world. */
  claim?: string;
  /** Requirement id whose resource gives this person a way through the barrier. */
  requirement?: string;
};

export type Condition = {
  id: string;
  text: string;
  claim: string;
  op: "<" | "<=" | ">" | ">=" | "==" | "!=" | "exists";
  value?: number | string | boolean;
  /** How to look for evidence about the claim. */
  question?: ResearchQuestion;
};

/**
 * How well a stage shows a quantity. binomial: a rate seen in n yes-or-no trials over the stage (n is a number or
 * an expression over quantities, such as "outreach * 2"). noisy: one reading with relative error relSd.
 */
export type Reading = { kind: "binomial"; n: number | string } | { kind: "noisy"; relSd: number };

export type Stage = {
  id: string;
  name: string;
  description: string;
  /** Month the stage starts and how long it runs. The gate is at from + months. */
  from: number;
  months: number;
  /**
   * Expression over quantities: the path continues only where this holds. It is judged on what the stage has
   * shown by then, which is a small sample and not the truth (`readings`), and judged again as more comes in.
   */
  passIf?: string;
  /** Expression for the chance of an outside event going well, independent of the quantities. */
  pSuccess?: string;
  /** Quantities the stage gives a first real reading of. */
  resolves: string[];
  /**
   * How good that reading is, by quantity. A quantity the gate reads that has no reading here is taken at the
   * person's own value where it is theirs to know, and otherwise at what was believed before the stage. Left
   * out altogether, each quantity in `resolves` gets a reading with a relative error of 30%.
   */
  readings?: Record<string, Reading>;
  /** Whether money and commitments made in the stage can be undone. */
  reversible: boolean;
};

export type Experiment = {
  id: string;
  name: string;
  description: string;
  /** The leaf quantity it measures. */
  measures: string;
  /** binomial: n trials of a rate. noisy: one reading with relative error relSd. */
  kind: "binomial" | "noisy";
  n?: number;
  relSd?: number;
  cost: number;
  days: number;
  hours: number;
};

export type Risk = {
  kind: "market" | "execution" | "regulatory" | "counterparty" | "platform" | "technology" | "liquidity" | "fraud" | "timing";
  text: string;
  /** Shared tags mark risks that move together across opportunities. */
  tags: string[];
};

export type Lineage = {
  operator: "template" | "model" | "mutate" | "recombine" | "transfer" | "decompose" | "adapt" | "learn" | "manual";
  strategy: string;
  template?: string;
  parents: string[];
  bindings?: Record<string, string>;
  note?: string;
};

export type Genome = {
  id: string;
  title: string;
  summary: string;
  mechanism: { kind: Mechanism; payer: string; job: string; valueSource: string };
  /** Why the gap exists and has not closed. Empty means unexplained, which counts against it. */
  persistence: Barrier[];
  quantities: Record<string, Quantity>;
  cashflow: CashLine[];
  effort: Effort[];
  requirements: Requirement[];
  /** Capabilities and assets the opportunity leaves the person with. */
  produces: string[];
  /** Conditions on the world that make it possible now. */
  enablers: Condition[];
  /** Observable conditions that end it. */
  killConditions: Condition[];
  stages: Stage[];
  experiments: Experiment[];
  risks: Risk[];
  /** Choices open to the person. The discovery lab searches over them. */
  levers?: Lever[];
  /** What taking part involves, for matching against the person's stated limits: "debt", "travel", "crypto"… */
  involves?: string[];
  timing?: { opens?: string; closes?: string; note: string };
  horizonMonths: number;
  currency: string;
  domain: string;
  lineage: Lineage;
};

export type GenomeDraft = Omit<Genome, "id" | "lineage">;
