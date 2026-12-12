// Small marks drawn beside words. Each kind of verdict and each standing of a fact has its own shape, so that
// none of them is told apart by colour alone. A mark never stands without its word: it is hidden from screen
// readers, and the word next to it says the same thing.

import { svg } from "./dom.js";

function glyph(doc, shapes) {
  return svg(doc, "svg", { class: "glyph", viewBox: "0 0 16 16", width: "16", height: "16", "aria-hidden": "true", focusable: "false" }, shapes);
}

const path = (doc, d) => svg(doc, "path", { d });
const circle = (doc, r, extra) => svg(doc, "circle", { cx: "8", cy: "8", r: String(r), ...extra });

/** The five verdicts, in the server's names, with the short word the page puts first. */
export const VERDICTS = {
  "pursue-staged": { word: "Pursue in stages", mark: "steps" },
  "test-first": { word: "Test first", mark: "target" },
  monitor: { word: "Monitor", mark: "watch" },
  "insufficient-evidence": { word: "Not enough evidence", mark: "open" },
  reject: { word: "Reject", mark: "cross" },
};

const MARKS = {
  // Rising steps: start, one stage at a time.
  steps: (doc) => [path(doc, "M2 13.5h4v-4h4v-4h4")],
  // A ring with its centre: a trial aimed at one thing.
  target: (doc) => [circle(doc, 5.5), circle(doc, 1.4, { class: "glyph-solid" })],
  // An eye: keep watching.
  watch: (doc) => [path(doc, "M1.5 8c2-3.2 4.2-4.8 6.5-4.8S12.5 4.8 14.5 8c-2 3.2-4.2 4.8-6.5 4.8S3.5 11.2 1.5 8z"), circle(doc, 1.8)],
  // A broken ring: not known yet.
  open: (doc) => [circle(doc, 5.5, { "stroke-dasharray": "2.6 2.6" })],
  // A cross: set aside.
  cross: (doc) => [path(doc, "M3.5 3.5l9 9M12.5 3.5l-9 9")],
  // A plain ring, for a verdict this page does not know.
  ring: (doc) => [circle(doc, 5.5)],
  // Standing of a fact.
  solid: (doc) => [circle(doc, 4, { class: "glyph-solid" })],
  hollow: (doc) => [circle(doc, 4)],
  dashed: (doc) => [circle(doc, 4, { "stroke-dasharray": "2 2" })],
  dash: (doc) => [path(doc, "M4 8h8")],
  tick: (doc) => [path(doc, "M3 8.5l3.2 3.2L13 4.8")],
  bar: (doc) => [path(doc, "M8 2.5v11")],
  alert: (doc) => [path(doc, "M8 2.2l6.3 11.3H1.7z"), path(doc, "M8 6.6v3.2M8 11.6v.2")],
};

/** An entry of a fixed table, by a name that came from outside. Only a string can name one. */
const own = (table, key) => (typeof key === "string" && Object.prototype.hasOwnProperty.call(table, key) ? table[key] : null);

/** The mark for a verdict. An unknown verdict gets a plain ring. */
export function verdictGlyph(doc, verdict) {
  const known = own(VERDICTS, verdict);
  return glyph(doc, MARKS[known ? known.mark : "ring"](doc));
}

/** The short word for a verdict, or the empty string for one this page does not know. */
export function verdictWord(verdict) {
  const known = own(VERDICTS, verdict);
  return known ? known.word : "";
}

const STANDING = { confirmed: "solid", inferred: "hollow", assumed: "dashed", unknown: "dash" };

/** The mark for how a fact is held: confirmed, inferred, assumed or not known. */
export function standingGlyph(doc, status) {
  return glyph(doc, MARKS[own(STANDING, status) ?? "dash"](doc));
}

/** A named mark: "tick", "cross", "alert", "bar", "hollow", "solid". */
export function mark(doc, name) {
  return glyph(doc, (own(MARKS, name) ?? MARKS.ring)(doc));
}
