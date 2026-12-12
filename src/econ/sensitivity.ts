// Which inputs move the result. Computed from the draws already made: no extra simulation.

import type { SimResult } from "./simulate.ts";
import { mean } from "../core/util.ts";

export type Swing = {
  quantity: string;
  /** Mean value when the input is in its lowest fifth and in its highest fifth. */
  low: number;
  high: number;
  /** high − low: how far the result moves across the input's plausible range. */
  swing: number;
  /** Rank correlation between the input and the value, in [−1, 1]. */
  rank: number;
};

function ranks(xs: Float64Array): Float64Array {
  const idx = Array.from(xs.keys()).sort((a, b) => xs[a] - xs[b]);
  const out = new Float64Array(xs.length);
  for (let r = 0; r < idx.length; r++) out[idx[r]] = r;
  return out;
}

export function spearman(a: Float64Array, b: Float64Array): number {
  const ra = ranks(a), rb = ranks(b);
  const ma = mean(ra), mb = mean(rb);
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < a.length; i++) {
    sab += (ra[i] - ma) * (rb[i] - mb);
    saa += (ra[i] - ma) ** 2;
    sbb += (rb[i] - mb) ** 2;
  }
  return saa === 0 || sbb === 0 ? 0 : sab / Math.sqrt(saa * sbb);
}

/** Tornado table: inputs ordered by how much the value moves between their low and high fifths. */
export function tornado(sim: SimResult, outcome: Float64Array = sim.npv): Swing[] {
  const out: Swing[] = [];
  const n = sim.n;
  const fifth = Math.max(1, Math.floor(n / 5));
  for (const [quantity, col] of Object.entries(sim.inputs)) {
    let constant = true;
    for (let i = 1; i < n; i++) if (col[i] !== col[0]) { constant = false; break; }
    if (constant) continue;
    const idx = Array.from(col.keys()).sort((a, b) => col[a] - col[b]);
    let lo = 0, hi = 0;
    for (let k = 0; k < fifth; k++) { lo += outcome[idx[k]]; hi += outcome[idx[n - 1 - k]]; }
    lo /= fifth; hi /= fifth;
    out.push({ quantity, low: lo, high: hi, swing: hi - lo, rank: spearman(col, outcome) });
  }
  return out.sort((a, b) => Math.abs(b.swing) - Math.abs(a.swing));
}
