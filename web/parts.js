// Pieces that cards and the side panel share: a ledger of figures, a quotation, a line that says where something
// stands, a number field with its unit, and a two-step confirmation.
//
// Every value that comes from the server goes through `say`, which returns clean text or nothing. Text is only
// ever added as a text node. Nothing here reads the page: each function is given the document it builds for.

import { add, button, el, fill, nextId } from "./dom.js";
import { clean, isNumber, isShareUnit, money, moneyUnit, typedValue, unitWords, DEFAULT_LOCALE } from "./format.js";

/** How much of one field is shown: a title, a sentence or two, a quotation. Longer text is cut, and says so. */
export const TITLE = 300;
export const LINE = 2000;
export const QUOTE = 1500;

/** A value as clean text with no space around it, or the empty string. */
export const say = (value, max = LINE) => clean(value, max).trim();

export const list = (value) => (Array.isArray(value) ? value : []);
export const record = (value) => (value !== null && typeof value === "object" && !Array.isArray(value) ? value : {});

/** The strings in a list, cleaned, with empty ones dropped. */
export const texts = (value, max = LINE) => list(value).map((x) => say(x, max)).filter((x) => x !== "");

/** A heading at a level between 2 and 6. */
export function heading(doc, level, cls, text, id) {
  const n = isNumber(level) ? Math.min(6, Math.max(2, Math.round(level))) : 4;
  return el(doc, `h${n}`, { class: cls, id }, text);
}

/** A bulleted list of sentences, or nothing when there are none. */
export function plainList(doc, items, cls) {
  const rows = texts(items);
  return rows.length ? el(doc, "ul", { class: cls ? `plain-list ${cls}` : "plain-list" }, rows.map((x) => el(doc, "li", null, x))) : null;
}

/**
 * Figures as a ledger: what each one is on the left, its value on the right, and a note under the value.
 * Each figure is { label, value, note? } with the value already written by the server.
 */
export function ledger(doc, figures) {
  const rows = [];
  for (const figure of list(figures)) {
    const f = record(figure);
    const label = say(f.label, TITLE), value = say(f.value, TITLE), note = say(f.note);
    if (!label || !value) continue;
    rows.push(el(doc, "div", { class: "ledger-row" },
      el(doc, "dt", null, label),
      el(doc, "dd", null, el(doc, "span", { class: "ledger-value" }, value), note ? el(doc, "span", { class: "ledger-note" }, note) : null)));
  }
  return rows.length ? el(doc, "dl", { class: "ledger" }, rows) : null;
}

/** An amount of money from a number. A loss carries a minus sign as well as its colour. */
export function amount(doc, value, currency, locale = DEFAULT_LOCALE) {
  const text = money(value, currency, locale);
  if (!text) return null;
  return el(doc, "span", { class: value < 0 ? "amount amount-loss" : "amount" }, text);
}

/**
 * Words that someone else wrote, shown as a quotation and never as part of the page's own voice. `from` says
 * whose words they are; it is a sentence or a list of nodes built by the caller.
 */
export function quotation(doc, words, from, max = QUOTE) {
  const quoted = say(words, max);
  if (!quoted) return null;
  return el(doc, "figure", { class: "quote" },
    el(doc, "blockquote", { class: "quote-text" }, quoted),
    el(doc, "figcaption", { class: "quote-from" }, from));
}

/** One line that says where something stands: a mark, the word for it, and anything to add. */
export function standing(doc, glyph, word, rest) {
  return el(doc, "p", { class: "standing" }, glyph, el(doc, "strong", { class: "standing-word" }, word), rest ? el(doc, "span", { class: "standing-rest" }, rest) : null);
}

/** Something that opens on request. Closed unless `open` is true. */
export function fold(doc, summary, content, open) {
  return el(doc, "details", { class: "fold", attrs: { open: open === true } }, el(doc, "summary", { class: "fold-summary" }, summary), content);
}

/**
 * A button that asks once more before it acts. The first press swaps it for the question and two buttons; the
 * safe one comes first and takes the focus, so that pressing Enter twice does nothing.
 */
export function confirmStep(doc, { label, question, yes, no, onYes, kind }) {
  const box = el(doc, "span", { class: "confirm" });
  const first = () => {
    const start = button(doc, label, () => {
      const questionId = nextId("confirm");
      const keep = button(doc, no, () => { first().focus(); }, "quiet");
      keep.setAttribute("aria-describedby", questionId);
      fill(doc, box,
        el(doc, "span", { class: "confirm-question", id: questionId }, question),
        keep,
        button(doc, yes, () => { first(); onYes(); }, "primary"));
      keep.focus();
    }, kind);
    fill(doc, box, start);
    return start;
  };
  first();
  return box;
}

/** A unit as it is written beside a field: "GBP per day", "percent", "sole traders". */
export function unitLabel(unit) {
  if (isShareUnit(unit)) return "percent";
  const m = moneyUnit(unit);
  if (m) return m.per ? `${m.currency} per ${m.per}` : m.currency;
  return unitWords(unit);
}

/**
 * A field for one figure, with its unit beside it and the buttons that act on it. `onSubmit` is given the number
 * to send (a share typed as a percentage arrives as a fraction). A figure that cannot be read is said under the
 * field, and nothing is sent. Returns the node and the input.
 */
export function numberField(doc, { label, unit, submit, onSubmit, others }) {
  const inputId = nextId("field"), hintId = nextId("hint"), errorId = nextId("error");
  const share = isShareUnit(unit);
  const beside = unitLabel(unit);
  const input = el(doc, "input", {
    class: "input", id: inputId,
    attrs: { type: "text", inputmode: "decimal", autocomplete: "off", spellcheck: "false", "aria-describedby": `${hintId} ${errorId}` },
  });
  const error = el(doc, "p", { class: "field-error", id: errorId, attrs: { role: "alert" } });
  error.hidden = true;
  const send = () => {
    const read = typedValue(typeof input.value === "string" ? input.value : "", unit);
    if (read.error) {
      fill(doc, error, read.error);
      error.hidden = false;
      input.setAttribute("aria-invalid", "true");
      input.focus();
      return;
    }
    fill(doc, error);
    error.hidden = true;
    input.removeAttribute("aria-invalid");
    onSubmit(read.value, read.typed);
  };
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) { event.preventDefault(); send(); }
  });
  const hint = share ? "A percentage from 0 to 100." : beside ? `A number, in ${beside}.` : "A number.";
  const node = el(doc, "div", { class: "field" },
    el(doc, "label", { class: "field-label", attrs: { for: inputId } }, label),
    el(doc, "div", { class: "field-row" }, input, beside ? el(doc, "span", { class: "field-unit", attrs: { "aria-hidden": "true" } }, share ? "%" : beside) : null),
    el(doc, "p", { class: "field-hint", id: hintId }, hint),
    error,
    add(doc, el(doc, "div", { class: "actions" }), button(doc, submit, send, "primary"), others));
  return { node, input };
}
