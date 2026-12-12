// What a tool may do without asking. Every tool declares the class of effect it has, and this file is the only
// place that turns a class into allow, ask or deny.
//
// The floor is code, not a setting. A setting can make a class stricter and never looser, and nothing the system
// learns or a model says can change this file: tests/protected.test.ts fails if the floor moves.

export type Effect =
  /** Reads, calculations and searches. Nothing changes anywhere. */
  | "read"
  /**
   * Changes inside this workspace only: its own records and files. What such a call removes or replaces is written
   * down with what is needed to put it back (`changes.ts`), the person is told in the same turn, and "undo" reverses
   * it. What it adds is read from the person's own quoted words.
   */
  | "write-local"
  /** Anything another person or system sees: a message, a post, a request that changes something elsewhere. */
  | "external"
  /** Moving money, buying, borrowing, trading, or committing to a contract. */
  | "financial";

export type Decision = "allow" | "ask" | "deny";
export type Policy = Record<Effect, Decision>;

const STRICTNESS: Record<Decision, number> = { allow: 0, ask: 1, deny: 2 };

/**
 * The least strict each class may ever be.
 * - external: the person says yes to the exact payload, each time. There is no "always allow".
 * - financial: not executed at all. Morph Hunter researches and simulates such steps and prepares them for the
 *   person to carry out themselves.
 */
export const FLOOR: Readonly<Policy> = Object.freeze({ read: "allow", "write-local": "allow", external: "ask", financial: "deny" });

/** The policy in force: for each class, the stricter of the floor and what was asked for. */
export function policy(requested: Partial<Policy> = {}): Policy {
  const out = { ...FLOOR };
  for (const effect of Object.keys(FLOOR) as Effect[]) {
    const want = requested[effect];
    if (want !== undefined && STRICTNESS[want] !== undefined && STRICTNESS[want] > STRICTNESS[out[effect]]) out[effect] = want;
  }
  return out;
}
