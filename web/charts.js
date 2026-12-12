// Small charts, drawn as SVG from numbers the server computed. Nothing is estimated here: a chart only places
// the values it is given. Each returns an SVG element, or null when the numbers are not there to draw.
//
// A chart holds shapes only. It stretches to the width of its card, so text inside it would stretch too; the
// numbers and the legend are written beside it as ordinary text, which is also what a screen reader is given.
// Colour comes from classes; a loss is drawn hollow and a gain solid, so the two differ in shape as well.

import { svg } from "./dom.js";
import { isNumber } from "./format.js";

const W = 240;
const f = (n) => (Math.round(n * 100) / 100).toString();

function frame(doc, height, children) {
  return svg(doc, "svg", {
    class: "chart-svg", viewBox: `0 0 ${W} ${height}`, preserveAspectRatio: "none", "aria-hidden": "true", focusable: "false",
  }, children);
}

const line = (doc, cls, x1, y1, x2, y2) => svg(doc, "line", { class: cls, x1: f(x1), y1: f(y1), x2: f(x2), y2: f(y2), "vector-effect": "non-scaling-stroke" });

/**
 * A histogram of simulated outcomes. `bins` are { from, to, share }; `marks` may hold p5, p25, p50, p75, p95.
 * Bars that lie below zero are hollow. A dashed line marks zero, a solid one the middle outcome, and the strip
 * underneath spans the middle half (thick) and nine outcomes in ten (thin).
 */
export function histogram(doc, bins, marks) {
  const usable = (Array.isArray(bins) ? bins : []).filter((b) => b && isNumber(b.from) && isNumber(b.to) && isNumber(b.share) && b.to >= b.from && b.share >= 0);
  if (usable.length === 0) return null;
  const min = usable[0].from, max = usable[usable.length - 1].to;
  if (!(max > min)) return null;
  const top = Math.max(...usable.map((b) => b.share));
  if (!(top > 0)) return null;
  const H = 96, base = 80, plot = 76;
  const x = (v) => ((Math.min(max, Math.max(min, v)) - min) / (max - min)) * W;
  const shapes = [];
  for (const b of usable) {
    const left = x(b.from), width = Math.max(0.4, x(b.to) - left - 0.8), height = Math.max(b.share > 0 ? 0.8 : 0, (b.share / top) * plot);
    if (height === 0) continue;
    const loss = (b.from + b.to) / 2 < 0;
    shapes.push(svg(doc, "rect", { class: loss ? "chart-bar chart-bar-loss" : "chart-bar", x: f(left + 0.4), y: f(base - height), width: f(width), height: f(height), "vector-effect": "non-scaling-stroke" }));
  }
  shapes.push(line(doc, "chart-axis", 0, base, W, base));
  if (min < 0 && max > 0) shapes.push(line(doc, "chart-zero", x(0), 0, x(0), base));
  const m = marks && typeof marks === "object" ? marks : {};
  if (isNumber(m.p5) && isNumber(m.p95) && m.p95 >= m.p5) shapes.push(line(doc, "chart-whisker", x(m.p5), base + 9, x(m.p95), base + 9));
  if (isNumber(m.p25) && isNumber(m.p75) && m.p75 >= m.p25) {
    shapes.push(svg(doc, "rect", { class: "chart-middle", x: f(x(m.p25)), y: f(base + 6), width: f(Math.max(0.6, x(m.p75) - x(m.p25))), height: "6" }));
  }
  if (isNumber(m.p50)) shapes.push(line(doc, "chart-median", x(m.p50), 0, x(m.p50), base + 14));
  return frame(doc, H, shapes);
}

/**
 * Cash in hand month by month: a band from the bad path to the good one, and the middle path as a line.
 * A dashed line marks zero; a short tick marks the month the middle path is back to zero, when it is given.
 */
export function cashflowChart(doc, p10, p50, p90, paybackMonth) {
  const mid = (Array.isArray(p50) ? p50 : []).filter(isNumber);
  if (mid.length < 2 || mid.length !== (Array.isArray(p50) ? p50.length : 0)) return null;
  const n = mid.length;
  const same = (xs) => Array.isArray(xs) && xs.length === n && xs.every(isNumber);
  const band = same(p10) && same(p90);
  const all = band ? [...mid, ...p10, ...p90, 0] : [...mid, 0];
  const lo = Math.min(...all), hi = Math.max(...all);
  if (!(hi > lo)) return null;
  const H = 96, pad = 6;
  const x = (i) => (i / (n - 1)) * W;
  const y = (v) => pad + (1 - (v - lo) / (hi - lo)) * (H - 2 * pad);
  const points = (xs) => xs.map((v, i) => `${f(x(i))},${f(y(v))}`).join(" ");
  const shapes = [];
  if (band) {
    const back = p10.map((v, i) => `${f(x(i))},${f(y(v))}`).reverse().join(" ");
    shapes.push(svg(doc, "polygon", { class: "chart-band", points: `${points(p90)} ${back}` }));
  }
  shapes.push(line(doc, "chart-zero", 0, y(0), W, y(0)));
  shapes.push(svg(doc, "polyline", { class: "chart-line", points: points(mid), "vector-effect": "non-scaling-stroke" }));
  if (isNumber(paybackMonth) && paybackMonth >= 1 && paybackMonth <= n) {
    const at = x(paybackMonth - 1);
    shapes.push(line(doc, "chart-median", at, y(0) - 7, at, y(0) + 7));
  }
  return frame(doc, H, shapes);
}

/**
 * Where a bar sits on a shared scale: the share of the track before it and the share it covers, in percent.
 * Returns null when the scale has no width.
 */
export function span(low, high, min, max) {
  if (![low, high, min, max].every(isNumber) || !(max > min)) return null;
  const a = Math.min(low, high), b = Math.max(low, high);
  const from = ((Math.max(min, a) - min) / (max - min)) * 100;
  const size = ((Math.min(max, b) - Math.max(min, a)) / (max - min)) * 100;
  return { from: Math.min(100, Math.max(0, from)), size: Math.min(100, Math.max(0.5, size)) };
}
