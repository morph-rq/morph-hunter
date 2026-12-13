// What verification produces. See docs/adr/0008-adversarial-verification.md.

import type { Genome } from "../genome/types.ts";
import type { Fit, Grounding, SetAside } from "../genome/ops.ts";
import type { SimResult, SimSummary } from "../econ/simulate.ts";
import type { Swing } from "../econ/sensitivity.ts";

export type Severity = "block" | "warn" | "note";

export type AuditFinding = {
  /** Which attack found it. */
  audit: string;
  severity: Severity;
  text: string;
  quantity?: string;
  claim?: string;
};

export type Valuation = {
  /** The sure amount worth the same to this person as the uncertain result, given their wealth and caution. */
  certaintyEquivalent: number;
  /** True when wealth is unknown and the value is a plain average, with no allowance for risk. */
  riskNeutral: boolean;
  /** How often the money runs out. Hours spent are not money lost, and are no part of this. */
  pRuin: number;
  /** Mean of the worst tenth of outcomes, in money: what comes in and goes out, the person's hours not priced. */
  shortfall10: number;
  /** What the person's hours come to on average at what an hour is worth to them. Charged after risk, not put at risk. */
  timeCost: number;
};

export type ExperimentValue = {
  id: string;
  name: string;
  measures: string;
  /** What the result is expected to be worth, by letting the decision depend on it. */
  value: number;
  /** Money plus the person's hours at their outside value. */
  /** The standard error of `value` over the simulation's draws. A test counts as worth running only when what is left after its cost is more than this. */
  se?: number;
  cost: number;
  net: number;
  days: number;
  /** True when the person has already reported a result for the input it measures: this would be a further round. */
  repeat?: boolean;
  /**
   * True when the test is named because nothing is believed about the input it measures, so what its result is
   * worth cannot be put in money: `value` is 0 and `net` is the cost alone.
   */
  unvalued?: boolean;
};

export type EvidenceBar = {
  /**
   * 0: under a twentieth at stake. 1: up to a fifth. 2: more. The share is the larger of two: the money against the
   * person's capital, and the hours against a year of the hours they have spare.
   */
  tier: 0 | 1 | 2;
  /** Money lost in the worst tenth of outcomes of what is committed before the first exit. Hours are not in it. */
  stake: number | null;
  /** The stake as a share of the person's capital, when their capital is known. */
  atRiskShare: number | null;
  /** Hours the person puts in before the first exit, on average. */
  hours: number | null;
  /** Those hours as a share of a year of the hours the person has spare. */
  timeShare: number | null;
  /**
   * What goes in before the first exit with the hours priced as a test's hours are priced. It is a cost, not a risk,
   * and is used for one thing: to say whether a test costs less than simply starting.
   */
  outlay: number | null;
  met: boolean;
  gaps: string[];
  /** The inputs the gaps are about, so a test that measures one of them can be offered. */
  gapQuantities: string[];
};

export type Verdict = "pursue-staged" | "test-first" | "monitor" | "reject" | "insufficient-evidence";

export type Assessment = {
  genome: Genome;
  fit: Fit;
  grounded: Grounding[];
  /** Figures found that only sellers vouch for. They are shown, and are no part of any estimate. */
  setAside: SetAside[];
  /**
   * The opportunity as its sellers put it: the same simulation with their figures taken at the reliability the world
   * model gives a sales page. An upper reading to hold the opportunity against, never a forecast. Null when no
   * figure was set aside, or when even with them something is still missing.
   */
  sellerCase: SimSummary | null;
  /**
   * With exactly one figure missing, an amount of money that nobody sells either: the value at which the
   * opportunity is expected to do as well as doing nothing, everything else as it stands. Null otherwise.
   */
  breakEven: { quantity: string; value: number } | null;
  /** Inputs nobody has a value for yet. With any left, nothing is simulated. */
  open: string[];
  sim: SimResult | null;
  swings: Swing[];
  valuation: Valuation | null;
  /** The same opportunity with every unmeasured input taken at an unfavourable value. */
  stress: SimSummary | null;
  /**
   * Inputs that have evidence and were still taken at an unfavourable value there: one report is all that gives
   * them, or the reports that give them contradict each other (docs/adr/0017-one-report.md). Absent on assessments
   * made before this was recorded.
   */
  stressedDespiteEvidence?: { quantity: string; why: "one-report" | "contradicted" }[];
  /**
   * Set when the answer is "no" at the price put on the person's hours, a price they never gave, and would be "yes"
   * at the least an hour could be worth to them: the worth of an hour under which it pays. Null otherwise.
   */
  turnsOnHour: { under: number } | null;
  bar: EvidenceBar;
  findings: AuditFinding[];
  experiments: ExperimentValue[];
  /** The test to run first, when the verdict is to test. */
  test: ExperimentValue | null;
  verdict: Verdict;
  /** Which rule gave the verdict. A label for analysis; the reasons are what a person reads. */
  cause: Cause;
  reasons: string[];
  /**
   * When the verdict is to test first: what the same rules say with no test on offer, for a person who will not
   * run it. Said beside the test, never instead of it. Null for every other verdict.
   */
  untested: Untested | null;
};

/** The answer without the test. `advice` is one sentence a person can act on. */
export type Untested = { verdict: Verdict; cause: Cause; advice: string };

/** The rule that decided, in the order the rules are tried. */
export type Cause =
  | "blocked" | "sales-only" | "sales-only:test" | "open-input" | "open-input:test" | "not-worth-it" | "not-worth-the-risk" | "too-small" | "person-unknown"
  | "enabler-unconfirmed" | "test:bar" | "test:stress" | "test:value" | "test:worth" | "bar:test" | "bar:no-test"
  | "stressed-reversible" | "stressed-irreversible" | "doubted-reversible" | "doubted" | "clears";
