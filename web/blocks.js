// One card for each kind of result the server can send. A renderer is a function of the block and a context: it
// returns an element and touches nothing else. The context carries the document to build for, the locale, what
// the page knows about open questions and waiting requests, and the callbacks a button calls.
//
// The catalogue is closed: a block of a kind this page does not know gets a plain card that says so, and its
// content is not shown. Text from a block is only ever added as a text node. Words that came from outside (a
// quotation from a source, the title of a page, what a service answered) are set apart as quotations.
//
// Nothing is worked out here. Sentences and figures the server wrote are shown as written; raw numbers that come
// with a currency (the charts) are formatted and placed, never recomputed.

import { add, button, el, nextId } from "./dom.js";
import { capital, cleanInfo, count, date, isNumber, money, number, percent, sentence, sentenceList, sig, withUnit, DEFAULT_LOCALE } from "./format.js";
import { mark, standingGlyph, verdictGlyph, verdictWord } from "./icons.js";
import { cashflowChart, histogram, span } from "./charts.js";
import { amount, confirmStep, fold, heading, ledger, list, numberField, plainList, quotation, record, say, standing, texts, unitLabel, LINE, TITLE } from "./parts.js";

/** Every kind of block, in the server's order. */
export const BLOCK_TYPES = [
  "verdict", "opportunity", "distribution", "cashflow", "evidence", "sensitivity", "fit", "experiment", "question",
  "portfolio", "profile", "forecasts", "activity", "approval",
];

const own = (table, key) => (typeof key === "string" && Object.prototype.hasOwnProperty.call(table, key) ? table[key] : null);
const localeOf = (ctx) => (typeof ctx.locale === "string" && ctx.locale ? ctx.locale : DEFAULT_LOCALE);
const levelOf = (ctx) => (isNumber(ctx.level) ? Math.min(5, Math.max(2, ctx.level)) : 4);
const actionsOf = (ctx) => record(ctx.actions);
/** A value the context gives outright or as a function that reads it afresh each time a card is drawn. */
const live = (value) => (typeof value === "function" ? value() : value);

/**
 * The frame of a card: a named group with its title. Inside a dossier the idea's own title is already above, so
 * it is not repeated; under a fold the summary is the title.
 */
function frame(ctx, kind, title, about) {
  const doc = ctx.document;
  const node = el(doc, "div", { class: `card card-${kind}`, attrs: { role: "group" } });
  if (ctx.bare && typeof ctx.labelledBy === "string") {
    node.setAttribute("aria-labelledby", ctx.labelledBy);
  } else {
    const id = nextId("card");
    add(doc, node, heading(doc, levelOf(ctx), "card-title", title, id));
    node.setAttribute("aria-labelledby", id);
  }
  if (about && !ctx.grouped) add(doc, node, el(doc, "p", { class: "card-about" }, about));
  return node;
}

const sub = (ctx, text) => heading(ctx.document, levelOf(ctx) + 1, "card-sub", text);
const para = (ctx, text, cls) => (text ? el(ctx.document, "p", cls ? { class: cls } : null, text) : null);

/** A sub-heading with what belongs under it, or nothing when there is nothing to put there. */
function part(ctx, title, body) {
  if (!body || (Array.isArray(body) && body.every((x) => !x))) return null;
  return [sub(ctx, title), body];
}

// ---- Verdict ---------------------------------------------------------------------------------------------------

function tallySentence(counts) {
  const c = record(counts);
  if (!isNumber(c.examined) || c.examined <= 0) return "";
  const some = (n, words) => (isNumber(n) && n > 0 ? `${number(n, DEFAULT_LOCALE, 0)} ${words}` : "");
  const parts = [
    some(c.pursue, "worth starting"), some(c.test, "worth testing first"), some(c.watch, "to watch"),
    some(c.unknown, "that cannot be judged yet"), some(c.rejected, "not worth it"),
  ].filter((x) => x !== "");
  const head = `${count(c.examined, "idea", "ideas")} examined`;
  const closed = isNumber(c.notOpen) && c.notOpen > 0 ? ` ${count(c.notOpen, "more was", "more were")} closed to you and not researched.` : "";
  return `${head}${parts.length ? `: ${sentenceList(parts)}` : ""}.${closed}`;
}

function verdictLine(doc, verdict, label) {
  const word = verdictWord(verdict);
  const said = say(label, TITLE);
  return { word: word || said || "No verdict given", label: word && said ? said : "" };
}

function verdict(block, ctx) {
  const doc = ctx.document, b = record(block);
  const node = el(doc, "div", { class: "card card-verdict", attrs: { role: "group" } });
  const id = nextId("card");
  add(doc, node, heading(doc, levelOf(ctx), "ruling", say(b.headline) || "The result", id));
  node.setAttribute("aria-labelledby", id);
  const caution = say(b.caution);
  if (caution) add(doc, node, el(doc, "p", { class: "note-strip" }, mark(doc, "alert"), el(doc, "strong", null, "Caution. "), caution));
  if (b.nothing === true) add(doc, node, el(doc, "p", { class: "ruling-nothing" }, "No action is the recommended course for now."));
  add(doc, node, para(ctx, tallySentence(b.counts), "ruling-counts"));
  const rows = [];
  for (const line of list(b.lines)) {
    const l = record(line);
    const title = say(l.title, TITLE);
    if (!title) continue;
    const v = verdictLine(doc, l.verdict, l.label);
    rows.push(el(doc, "li", { class: "tally-row" },
      el(doc, "p", { class: "tally-verdict" }, verdictGlyph(doc, l.verdict), el(doc, "strong", null, v.word)),
      el(doc, "div", { class: "tally-body" },
        el(doc, "p", { class: "tally-title" }, title),
        v.label ? el(doc, "p", { class: "tally-label" }, sentence(v.label)) : null,
        para(ctx, say(l.reason), "tally-reason"))));
  }
  if (rows.length) add(doc, node, el(doc, "ul", { class: "tally" }, rows));
  return node;
}

// ---- Opportunity -----------------------------------------------------------------------------------------------

const SEVERITY = {
  block: { word: "Stops it", mark: "cross" },
  warn: { word: "Caution", mark: "alert" },
  note: { word: "Noted", mark: "dash" },
};

function opportunity(block, ctx) {
  const doc = ctx.document, b = record(block);
  const compact = b.compact === true;
  const node = frame(ctx, compact ? "opportunity card-compact" : "opportunity", say(b.title, TITLE) || "An idea");
  const v = verdictLine(doc, b.verdict, b.label);
  add(doc, node, standing(doc, verdictGlyph(doc, b.verdict), v.word, v.label ? sentence(v.label) : ""));
  if (compact) {
    add(doc, node, plainList(doc, b.reasons, "reasons"));
    return node;
  }
  add(doc, node, para(ctx, say(b.summary), "card-summary"));
  add(doc, node, part(ctx, "Why this verdict", plainList(doc, b.reasons, "reasons")));
  add(doc, node, part(ctx, "The figures", ledger(doc, b.figures)));
  add(doc, node, part(ctx, "Who pays, and why there is money in it", para(ctx, say(b.how))));
  add(doc, node, part(ctx, "Why it came up", para(ctx, say(b.why))));
  add(doc, node, part(ctx, "Why the gap is still open", plainList(doc, b.persistence)));
  add(doc, node, para(ctx, say(b.improved)));
  add(doc, node, para(ctx, say(b.heldBack)));
  add(doc, node, para(ctx, say(b.passedOver)));
  add(doc, node, part(ctx, "Timing", para(ctx, say(b.timing))));
  const findings = [];
  for (const finding of list(b.findings)) {
    const f = record(finding);
    const text = say(f.text);
    if (!text) continue;
    const kind = own(SEVERITY, f.severity) ?? SEVERITY.note;
    findings.push(el(doc, "li", { class: "finding" }, mark(doc, kind.mark), el(doc, "strong", null, `${kind.word}: `), text));
  }
  add(doc, node, part(ctx, "What the checks found", findings.length ? el(doc, "ul", { class: "marked-list" }, findings) : null));
  const stages = [];
  for (const stage of list(b.stages)) {
    const s = record(stage);
    const name = say(s.name, TITLE);
    if (!name) continue;
    const when = say(s.when, TITLE);
    const undo = s.reversible === true ? "can be undone" : s.reversible === false ? "cannot be fully undone" : "";
    const aside = [when, undo].filter((x) => x !== "").join(", ");
    stages.push(el(doc, "li", null, el(doc, "strong", null, name), aside ? ` (${aside})` : null, para(ctx, say(s.description), "stage-text")));
  }
  add(doc, node, part(ctx, "Stages", stages.length ? el(doc, "ol", { class: "stage-list" }, stages) : null));
  return node;
}

// ---- Distribution ----------------------------------------------------------------------------------------------

function chartFigure(doc, chart, scale, legend) {
  if (!chart) return null;
  return el(doc, "figure", { class: "chart" },
    chart,
    scale ? el(doc, "div", { class: "chart-scale", attrs: { "aria-hidden": "true" } }, scale.map((x) => el(doc, "span", null, x))) : null,
    el(doc, "figcaption", { class: "chart-legend" }, legend));
}

function row(doc, label, value) {
  return value ? { label, value } : null;
}

function distribution(block, ctx) {
  const doc = ctx.document, b = record(block), locale = localeOf(ctx);
  const node = frame(ctx, "distribution", "Range of outcomes", say(b.title, TITLE));
  const m = record(b.marks);
  const cur = b.currency;
  const pair = (lo, hi) => (isNumber(lo) && isNumber(hi) ? `${money(lo, cur, locale)} to ${money(hi, cur, locale)}` : "");
  const bins = list(b.bins).filter((x) => x && isNumber(x.from) && isNumber(x.to));
  const scale = bins.length ? [money(sig(bins[0].from, 2), cur, locale), money(sig(bins[bins.length - 1].to, 2), cur, locale)] : null;
  add(doc, node, chartFigure(doc, histogram(doc, b.bins, m), scale,
    "Each bar is a share of the simulated outcomes, from the worst on the left to the best on the right. Solid bars are gains and hollow bars are losses. The dashed line is zero and the tall line is the middle outcome. The strip underneath spans half of the outcomes where it is thick and nine in ten where it is thin."));
  add(doc, node, ledger(doc, [
    row(doc, "Middle outcome", money(m.p50, cur, locale)),
    row(doc, "Average outcome", money(m.mean, cur, locale)),
    row(doc, "The middle half of outcomes", pair(m.p25, m.p75)),
    row(doc, "Nine outcomes in ten", pair(m.p5, m.p95)),
    row(doc, "Chance of ending behind", percent(b.pLoss)),
  ]));
  add(doc, node, para(ctx, say(b.note), "card-note"));
  return node;
}

// ---- Cash over time --------------------------------------------------------------------------------------------

const CATEGORY = {
  revenue: "Money coming in",
  capex: "Equipment and set-up",
  opex: "Running costs",
  acquisition: "Finding customers",
  fees: "Fees",
  "working-capital": "Money tied up in stock and unpaid bills",
  compliance: "Rules and paperwork",
  financing: "Cost of borrowing",
  other: "Other",
};

const numbers = (xs) => (Array.isArray(xs) && xs.length > 0 && xs.every(isNumber) ? xs : null);

function cashflow(block, ctx) {
  const doc = ctx.document, b = record(block), locale = localeOf(ctx);
  const node = frame(ctx, "cashflow", "Cash over time", say(b.title, TITLE));
  const cur = b.currency;
  const p50 = numbers(b.p50);
  const months = p50 ? p50.length : 0;
  const p10 = numbers(b.p10), p90 = numbers(b.p90);
  const band = p10 && p90 && p10.length === months && p90.length === months;
  const payback = isNumber(b.paybackMonth) ? b.paybackMonth : null;
  add(doc, node, chartFigure(doc, cashflowChart(doc, b.p10, b.p50, b.p90, payback), months > 1 ? ["Month 1", `Month ${months}`] : null,
    `Cash in hand at the end of each month, with your time not charged. The line is the middle path${band ? " and the band runs from a bad path to a good one" : ""}. The dashed line is zero${payback !== null ? ", and the short upright mark is the month the middle path is back to zero" : ""}.`));
  const peak = record(b.peak);
  const typical = money(peak.typical, cur, locale), bad = money(peak.bad, cur, locale);
  const tied = typical && bad ? `Most cash tied up: ${typical} typically, ${bad} in a bad case.` : typical ? `Most cash tied up: ${typical} typically.` : "";
  const back = payback !== null ? `Back to zero by month ${number(payback, locale, 0)} on the middle path.` : b.paybackMonth === null ? "Not back to zero within the period shown, on the middle path." : "";
  add(doc, node, para(ctx, [tied, back].filter((x) => x !== "").join(" "), "card-summary"));
  const categories = [];
  for (const entry of list(b.byCategory)) {
    const c = record(entry);
    const name = own(CATEGORY, c.category) ?? capital(say(c.category, 60).replace(/[-_]+/g, " "));
    const total = amount(doc, c.total, cur, locale);
    if (!name || !total) continue;
    categories.push(el(doc, "div", { class: "ledger-row" }, el(doc, "dt", null, name), el(doc, "dd", null, total)));
  }
  add(doc, node, part(ctx, "Where the money goes, in total", categories.length ? el(doc, "dl", { class: "ledger" }, categories) : null));
  if (p50) {
    const cell = (xs, i) => el(doc, "td", null, xs ? amount(doc, xs[i], cur, locale) : null);
    const head = el(doc, "tr", null,
      el(doc, "th", { attrs: { scope: "col" } }, "Month"),
      band ? el(doc, "th", { attrs: { scope: "col" } }, "Bad path") : null,
      el(doc, "th", { attrs: { scope: "col" } }, "Middle path"),
      band ? el(doc, "th", { attrs: { scope: "col" } }, "Good path") : null);
    const body = p50.map((_, i) => el(doc, "tr", null,
      el(doc, "th", { attrs: { scope: "row" } }, number(i + 1, locale, 0)),
      band ? cell(p10, i) : null, cell(p50, i), band ? cell(p90, i) : null));
    const table = el(doc, "table", { class: "table table-figures" },
      el(doc, "caption", { class: "sr-only" }, "Cash in hand at the end of each month"),
      el(doc, "thead", null, head), el(doc, "tbody", null, body));
    add(doc, node, fold(doc, "The figures month by month", el(doc, "div", { class: "table-wrap" }, table)));
  }
  add(doc, node, para(ctx, say(b.note), "card-note"));
  return node;
}

// ---- Evidence --------------------------------------------------------------------------------------------------

const BASIS = {
  evidence: { mark: "solid", words: "From sources" },
  "reference-class": { mark: "hollow", words: "Typical for ventures of this kind" },
  user: { mark: "tick", words: "You told me" },
  choice: { mark: "hollow", words: "The plan's choice, yours to change" },
  tested: { mark: "tick", words: "Your own test" },
  assumption: { mark: "dashed", words: "Assumed, not measured" },
  open: { mark: "dash", words: "Not known" },
};

const STANCE = {
  supports: { mark: "tick", words: "Supports the figure" },
  refutes: { mark: "cross", words: "Speaks against the figure" },
};

function sourceQuote(ctx, source) {
  const doc = ctx.document, s = record(source), locale = localeOf(ctx);
  const title = say(s.title, TITLE), origin = say(s.origin, TITLE);
  const where = title && origin ? `${title}, ${origin}` : title || origin || "a source";
  const stance = own(STANCE, s.stance);
  const published = typeof s.published === "string" ? date(s.published, locale) || say(s.published, 40) : "";
  const kind = say(s.kind, 60), read = say(s.value, TITLE), address = say(s.url, 500);
  const facts = [kind ? `Kind of source: ${kind}.` : "", published ? `Published ${published}.` : "", read ? `Read as ${read}.` : ""].filter((x) => x !== "").join(" ");
  return quotation(doc, s.quote, [
    stance ? el(doc, "span", { class: "quote-stance" }, mark(doc, stance.mark), `${stance.words}. `) : null,
    el(doc, "span", { class: "quote-source" }, `Quoted from ${where}. `),
    facts ? el(doc, "span", { class: "quote-facts" }, `${facts} `) : null,
    address ? el(doc, "span", { class: "quote-address" }, "Address, shown as text and not as a link: ", el(doc, "span", { class: "address" }, address)) : null,
  ]);
}

function evidenceInput(ctx, input) {
  const doc = ctx.document, i = record(input);
  const label = capital(say(i.label, TITLE));
  if (!label) return null;
  const basis = own(BASIS, i.basis);
  const open = i.basis === "open";
  const value = open ? "" : say(i.value, TITLE);
  const range = open ? "" : say(i.range, TITLE);
  const flags = [
    capital(say(i.basisLabel, TITLE)) || (basis ? basis.words : ""),
    isNumber(i.origins) && i.origins > 0 ? count(i.origins, "independent origin", "independent origins") : "",
    i.stale === true ? "the newest report is old" : "",
    i.conflictsWithPrior === true && say(i.conflict) === "" ? "the sources are far from what is typical, and the range allows for either" : "",
    i.critical === true ? "the result depends on it" : "",
  ].filter((x) => x !== "");
  const quotes = list(i.sources).map((s) => sourceQuote(ctx, s)).filter((x) => x !== null);
  return el(doc, "li", { class: "input-row" },
    el(doc, "p", { class: "input-head" },
      el(doc, "strong", { class: "input-label" }, label),
      value ? el(doc, "span", { class: "input-value" }, value) : null,
      range ? el(doc, "span", { class: "input-range" }, `(${range})`) : null),
    open ? el(doc, "p", { class: "input-basis" }, mark(doc, "dash"), "Not known. Nothing was assumed in its place.") : null,
    !open && flags.length ? el(doc, "p", { class: "input-basis" }, mark(doc, basis ? basis.mark : "dash"), sentence(flags.join("; "))) : null,
    para(ctx, sentence(capital(say(i.note))), "input-note"),
    para(ctx, sentence(capital(say(i.conflict))), "input-note"),
    para(ctx, sentence(capital(say(i.aside))), "input-note"),
    quotes.length ? el(doc, "ul", { class: "quote-list" }, quotes.map((q) => el(doc, "li", null, q))) : null);
}

function evidence(block, ctx) {
  const doc = ctx.document, b = record(block);
  const compact = b.compact === true;
  const node = frame(ctx, compact ? "evidence card-compact" : "evidence", "What it rests on", say(b.title, TITLE));
  const bar = record(b.bar);
  if (typeof bar.met === "boolean") {
    const stake = say(bar.stake, TITLE), share = say(bar.share, TITLE);
    const atStake = say(bar.atStake, TITLE);
    const gaps = texts(bar.gaps);
    // A report saved before hours were told apart from money has no `atStake`, only the two older fields.
    const lead = atStake ? `With ${atStake} before the first exit. ` : stake ? `With ${stake} at stake${share ? ` (${share} of your capital)` : ""}. ` : "";
    add(doc, node, standing(doc, mark(doc, bar.met ? "tick" : "alert"), bar.met ? "The evidence is enough." : "The evidence is not enough.", `${lead}${gaps.length ? sentence(capital(gaps.join("; "))) : ""}`.trim()));
  }
  const all = list(b.inputs);
  const shown = compact ? all.filter((i) => { const basis = record(i).basis; return basis === "open" || basis === "evidence" || basis === "user" || basis === "choice" || basis === "tested" || typeof record(i).aside === "string"; }) : all;
  const rows = shown.map((i) => evidenceInput(ctx, i)).filter((x) => x !== null);
  if (rows.length) add(doc, node, el(doc, "ul", { class: "input-list" }, rows));
  const rest = all.length - shown.length;
  if (rest > 0) add(doc, node, el(doc, "p", { class: "card-note" }, `Plus ${count(rest, "figure", "figures")} taken as typical or assumed.`));
  add(doc, node, part(ctx, "Found and not used", plainList(doc, b.cautions)));
  return node;
}

// ---- Sensitivity -----------------------------------------------------------------------------------------------

function sensitivity(block, ctx) {
  const doc = ctx.document, b = record(block), locale = localeOf(ctx);
  const node = frame(ctx, "sensitivity", "What moves the result most", say(b.title, TITLE));
  const cur = b.currency;
  const rows = list(b.rows).map(record).filter((r) => say(r.label, TITLE) && isNumber(r.low) && isNumber(r.high));
  const ends = rows.flatMap((r) => [r.low, r.high]);
  if (isNumber(b.base)) ends.push(b.base);
  const min = ends.length ? Math.min(...ends) : 0, max = ends.length ? Math.max(...ends) : 0;
  if (isNumber(b.base)) add(doc, node, el(doc, "p", { class: "card-summary" }, `With every input at its average, the result is ${money(b.base, cur, locale)}.`));
  const items = [];
  for (const r of rows) {
    const where = span(r.low, r.high, min, max);
    const at = isNumber(b.base) ? span(b.base, b.base, min, max) : null;
    let track = null;
    if (where) {
      const fillBar = el(doc, "span", { class: r.high < r.low ? "bar-fill bar-fill-down" : "bar-fill" });
      fillBar.style.setProperty("--from", `${where.from.toFixed(2)}%`);
      fillBar.style.setProperty("--size", `${where.size.toFixed(2)}%`);
      track = el(doc, "div", { class: "bar-track", attrs: { "aria-hidden": "true" } }, fillBar);
      if (at) {
        const base = el(doc, "span", { class: "bar-base" });
        base.style.setProperty("--from", `${at.from.toFixed(2)}%`);
        add(doc, track, base);
      }
    }
    items.push(el(doc, "li", { class: "bar-row" },
      el(doc, "p", { class: "bar-label" }, capital(say(r.label, TITLE))),
      track,
      el(doc, "p", { class: "bar-text" }, "From ", amount(doc, r.low, cur, locale), " when it is low to ", amount(doc, r.high, cur, locale), " when it is high.")));
  }
  if (items.length) {
    add(doc, node, el(doc, "ul", { class: "bars" }, items));
    add(doc, node, el(doc, "p", { class: "chart-legend" }, "Each bar runs from the result when that input is low to the result when it is high. A solid bar means more of the input helps; a hollow bar means more of it hurts. The upright mark is the result with everything at its average."));
  }
  add(doc, node, para(ctx, say(b.note), "card-note"));
  return node;
}

// ---- Fit -------------------------------------------------------------------------------------------------------

function fit(block, ctx) {
  const doc = ctx.document, b = record(block);
  const node = frame(ctx, "fit", "How it fits you", say(b.title, TITLE));
  if (typeof b.feasible === "boolean") {
    add(doc, node, standing(doc, mark(doc, b.feasible ? "tick" : "cross"), b.feasible ? "Open to you." : "Closed to you.", ""));
  }
  const owned = [];
  for (const entry of list(b.owned)) {
    const o = record(entry);
    const description = say(o.description, TITLE);
    if (!description) continue;
    const resource = say(o.resource, TITLE);
    const held = o.status === "inferred" ? "inferred, not confirmed" : o.status === "confirmed" ? "confirmed" : "";
    const aside = [resource, held].filter((x) => x !== "").join(", ");
    owned.push(el(doc, "li", null, standingGlyph(doc, o.status), capital(description), aside ? ` (${aside})` : null));
  }
  add(doc, node, part(ctx, "You have", owned.length ? el(doc, "ul", { class: "marked-list" }, owned) : null));
  add(doc, node, part(ctx, "Your edge", plainList(doc, b.edges)));
  const missing = [];
  for (const entry of list(b.missing)) {
    const m = record(entry);
    const description = say(m.description, TITLE);
    if (!description) continue;
    const how = say(m.acquire);
    missing.push(el(doc, "li", null, mark(doc, m.critical === true ? "cross" : "dash"), capital(description),
      m.critical === true ? " (it cannot start without this)" : null, how ? el(doc, "span", { class: "list-aside" }, ` ${sentence(capital(how))}`) : null));
  }
  add(doc, node, part(ctx, "You lack", missing.length ? el(doc, "ul", { class: "marked-list" }, missing) : null));
  const conditions = [];
  for (const entry of list(b.eligibility)) {
    const e = record(entry);
    const description = say(e.description, TITLE);
    if (!description) continue;
    conditions.push(el(doc, "li", null, mark(doc, e.confirmed === true ? "tick" : "dashed"),
      el(doc, "strong", null, e.confirmed === true ? "Confirmed: " : "Not confirmed, and never assumed: "), description));
  }
  add(doc, node, part(ctx, "Conditions", conditions.length ? el(doc, "ul", { class: "marked-list" }, conditions) : null));
  add(doc, node, part(ctx, "Why it is closed to you", plainList(doc, b.blockers)));
  return node;
}

// ---- Experiment ------------------------------------------------------------------------------------------------

function experiment(block, ctx) {
  const doc = ctx.document, b = record(block);
  const node = frame(ctx, "experiment", b.kind === "test" ? "The test to run first" : "The first step", say(b.title, TITLE));
  add(doc, node, para(ctx, say(b.name, TITLE), "experiment-name"));
  add(doc, node, para(ctx, say(b.description)));
  const measures = say(b.measures);
  if (measures) add(doc, node, el(doc, "p", null, el(doc, "strong", null, "It settles: "), sentence(measures)));
  add(doc, node, ledger(doc, b.figures));
  if (typeof b.reversible === "boolean") {
    add(doc, node, standing(doc, mark(doc, b.reversible ? "tick" : "alert"), b.reversible ? "It can be undone." : "It cannot be fully undone.", ""));
  }
  add(doc, node, part(ctx, "Why this first", para(ctx, say(b.why))));
  const afterwards = say(b.afterwards);
  if (afterwards) add(doc, node, part(ctx, "Afterwards", para(ctx, afterwards)));
  const otherwise = say(b.otherwise);
  if (otherwise) add(doc, node, part(ctx, "Without the test", para(ctx, otherwise)));
  return node;
}

// ---- Question --------------------------------------------------------------------------------------------------

/** Where a question stands: the page's own record when it has one, otherwise open if it can be answered here. */
function questionState(ctx, id, block) {
  if (typeof ctx.question === "function") {
    const state = record(ctx.question(id, block));
    if (typeof state.status === "string") return state;
  }
  return { status: typeof actionsOf(ctx).answer === "function" ? "open" : "closed" };
}

function question(block, ctx) {
  const doc = ctx.document, b = record(block), locale = localeOf(ctx), actions = actionsOf(ctx);
  const text = say(b.text, LINE);
  const node = frame(ctx, "question", text || "A question");
  add(doc, node, para(ctx, say(b.why)));
  const worth = say(b.worth, TITLE);
  if (worth) add(doc, node, el(doc, "p", null, `Knowing is worth about ${worth}.`));
  const bears = texts(b.bearsOn, TITLE);
  if (bears.length) add(doc, node, el(doc, "p", { class: "card-note" }, `It bears on: ${sentenceList(bears)}.`));
  const id = typeof b.id === "string" ? b.id : "";
  const state = questionState(ctx, id, block);
  if (state.status === "open" && id && typeof actions.answer === "function") {
    const counted = live(ctx.openQuestions);
    const open = isNumber(counted) ? counted : 1;
    const skip = typeof actions.skip === "function"
      ? button(doc, open > 1 ? `Skip all ${number(open, locale, 0)} open questions` : "Skip", () => actions.skip(), "quiet")
      : null;
    const field = numberField(doc, {
      label: "Your answer", unit: b.unit, submit: "Answer",
      onSubmit: (value) => actions.answer(id, value),
      others: skip,
    });
    add(doc, node, field.node);
    if (open > 1 && skip) add(doc, node, el(doc, "p", { class: "card-note" }, "Skipping sets every open question aside, not only this one. The work goes on with what is known."));
    return node;
  }
  const unit = unitLabel(b.unit);
  if (state.status === "answered") {
    const given = isNumber(state.value) ? withUnit(state.value, b.unit, locale) : "";
    add(doc, node, standing(doc, mark(doc, "tick"), given ? `Answered: ${given}.` : "Answered.", ""));
  } else if (state.status === "skipped") {
    add(doc, node, standing(doc, mark(doc, "dash"), "Skipped.", "Nothing was assumed in its place."));
  } else if (state.status === "later") {
    add(doc, node, standing(doc, mark(doc, "dash"), "Still open.", "It is asked again further down, where it can be answered."));
  } else {
    add(doc, node, standing(doc, mark(doc, "dash"), "No longer open.", unit ? `It asked for a figure in ${unit}.` : ""));
  }
  return node;
}

// ---- Portfolio -------------------------------------------------------------------------------------------------

function portfolio(block, ctx) {
  const doc = ctx.document, b = record(block);
  const node = frame(ctx, "portfolio", "Taken together");
  add(doc, node, part(ctx, "What fits together", plainList(doc, texts(b.titles, TITLE))));
  add(doc, node, ledger(doc, b.figures));
  const shared = [];
  for (const entry of list(b.shared)) {
    const s = record(entry);
    const risk = say(s.risk, TITLE), titles = texts(s.titles, TITLE);
    if (!risk || titles.length === 0) continue;
    shared.push(`Through ${risk}: ${sentenceList(titles)}.`);
  }
  add(doc, node, part(ctx, "What could go wrong together", plainList(doc, shared)));
  const left = [];
  for (const entry of list(b.leftOut)) {
    const l = record(entry);
    const title = say(l.title, TITLE), because = say(l.because);
    if (!title) continue;
    left.push(because ? sentence(`${title}, because ${because}`) : title);
  }
  add(doc, node, part(ctx, "Left out", plainList(doc, left)));
  return node;
}

// ---- Profile ---------------------------------------------------------------------------------------------------

const HELD = {
  confirmed: "Confirmed",
  inferred: "Inferred, not confirmed",
  assumed: "Assumed",
  unknown: "Not known",
};

/**
 * One thing the person has, as a list row. With a `tag` and callbacks, an inferred entry can be confirmed or
 * removed. `quote` is the person's own sentence it was inferred from.
 */
export function resourceRow(resource, ctx) {
  const doc = ctx.document, r = record(resource), actions = actionsOf(ctx);
  const label = say(r.label, TITLE);
  if (!label) return null;
  const kind = say(r.kind, 60);
  const held = own(HELD, r.status) ?? "";
  const tag = typeof r.tag === "string" ? r.tag : "";
  const canAct = tag !== "" && r.status === "inferred";
  const canRemove = tag !== "" && (r.status === "inferred" || r.removable === true);
  const buttons = [];
  if (canAct && typeof actions.confirm === "function") {
    const yes = button(doc, "Confirm", () => actions.confirm(tag), "quiet");
    add(doc, yes, el(doc, "span", { class: "sr-only" }, `: ${label}`));
    buttons.push(yes);
  }
  if (canRemove && typeof actions.remove === "function") {
    buttons.push(confirmStep(doc, { label: "Remove", question: `Remove "${label}" from what I know about you?`, yes: "Yes, remove it", no: "Keep it", onYes: () => actions.remove(tag), kind: "quiet" }));
  }
  const now = say(r.now, 60);
  return el(doc, "li", { class: "fact" },
    el(doc, "p", { class: "fact-head" }, standingGlyph(doc, r.status), el(doc, "strong", null, capital(label)), kind ? el(doc, "span", { class: "fact-kind" }, ` (${kind})`) : null),
    held ? el(doc, "p", { class: "fact-standing" }, `${held}.${now ? ` ${now}` : ""}`) : null,
    para(ctx, sentence(capital(say(r.reason))), "fact-reason"),
    r.status === "inferred" ? quotation(doc, r.quote, "Inferred from what you wrote.") : null,
    buttons.length ? el(doc, "div", { class: "actions" }, buttons) : null);
}

/** The page's current record of a resource a block names, matched on its kind and label. */
function known(ctx, entry) {
  const held = live(ctx.resources);
  if (!Array.isArray(held)) return undefined;
  const e = record(entry);
  for (const candidate of held) {
    const c = record(candidate);
    if (c.kind === e.kind && c.label === e.label) return c;
  }
  return null;
}

function profile(block, ctx) {
  const doc = ctx.document, b = record(block), actions = actionsOf(ctx);
  const node = frame(ctx, "profile", "What I took as given about you");
  const resources = [];
  for (const entry of list(b.resources)) {
    const e = record(entry);
    const current = known(ctx, e);
    // A card in the history shows what was held then. Buttons act on what is held now, so they appear only
    // while the entry is still there and still unconfirmed.
    const now = current === null ? "It is no longer held in this form." : current && current.status !== e.status && current.status === "confirmed" ? "You have since confirmed it." : "";
    const live = current && current.status === e.status ? current : null;
    const item = resourceRow({ label: e.label, kind: e.kind, status: e.status, reason: e.reason, now, tag: live ? live.tag : undefined, quote: live ? live.quote : undefined }, ctx);
    if (item) resources.push(item);
  }
  add(doc, node, part(ctx, "What you have", resources.length ? el(doc, "ul", { class: "fact-list" }, resources) : null));
  const inputs = [];
  for (const entry of list(b.inputs)) {
    const i = record(entry);
    const label = say(i.label, TITLE), value = say(i.value, TITLE);
    if (!label) continue;
    const held = own(HELD, i.status) ?? "";
    const why = say(i.why);
    inputs.push(el(doc, "li", { class: "fact" },
      el(doc, "p", { class: "fact-head" }, standingGlyph(doc, i.status), el(doc, "strong", null, label), value ? el(doc, "span", { class: "fact-value" }, value) : null),
      held ? el(doc, "p", { class: "fact-standing" }, `${held}.`) : null,
      i.status === "confirmed" ? quotation(doc, why, "From what you wrote.") : para(ctx, why, "fact-reason")));
  }
  add(doc, node, part(ctx, "The figures I used for you", inputs.length ? el(doc, "ul", { class: "fact-list" }, inputs) : null));
  if (resources.length === 0 && inputs.length === 0) add(doc, node, el(doc, "p", null, "Nothing is held about you yet."));
  if (typeof actions.showPanel === "function") {
    add(doc, node, el(doc, "div", { class: "actions" }, button(doc, "Open what I know about you", () => actions.showPanel("profile"), "quiet")));
  }
  return node;
}

// ---- Forecasts -------------------------------------------------------------------------------------------------

function forecasts(block, ctx) {
  const doc = ctx.document, b = record(block), locale = localeOf(ctx), actions = actionsOf(ctx);
  const node = frame(ctx, "forecasts", "What I expect, to be checked later");
  const items = [];
  for (const entry of list(b.items)) {
    const f = record(entry);
    const statement = say(f.statement);
    if (!statement) continue;
    const subject = say(f.subject, TITLE);
    const due = typeof f.due === "string" ? date(f.due, locale) || say(f.due, 40) : "";
    items.push(el(doc, "li", { class: "forecast" },
      subject ? el(doc, "p", { class: "forecast-subject" }, subject) : null,
      el(doc, "p", null, sentence(statement)),
      due ? el(doc, "p", { class: "card-note" }, `Known by ${due}.`) : null));
  }
  if (items.length) add(doc, node, el(doc, "ul", { class: "forecast-list" }, items));
  else add(doc, node, el(doc, "p", null, "No forecasts were written down this time."));
  add(doc, node, para(ctx, say(b.note), "card-note"));
  if (items.length && typeof actions.showPanel === "function") {
    add(doc, node, el(doc, "div", { class: "actions" }, button(doc, "Open forecasts", () => actions.showPanel("forecasts"), "quiet")));
  }
  return node;
}

// ---- Activity --------------------------------------------------------------------------------------------------

function activity(block, ctx) {
  const doc = ctx.document, b = record(block);
  const node = frame(ctx, "activity", "How I got here");
  const steps = [];
  for (const entry of list(b.steps)) {
    const s = record(entry);
    const title = say(s.title, TITLE);
    if (!title) continue;
    const detail = say(s.detail);
    steps.push(el(doc, "li", null, el(doc, "strong", null, title), detail ? el(doc, "span", { class: "step-detail" }, ` ${sentence(capital(detail))}`) : null));
  }
  if (steps.length) add(doc, node, el(doc, "ol", { class: "step-list" }, steps));
  const r = record(b.research);
  const some = (n, one, many) => (isNumber(n) ? count(n, one, many) : "");
  const research = [
    some(r.queries, "search", "searches"), some(r.documents, "document read", "documents read"),
    some(r.findings, "finding kept after checking its quote against its page", "findings kept after checking each quote against its page"),
    some(r.rejected, "refused", "refused"),
  ].filter((x) => x !== "");
  if (research.length) add(doc, node, el(doc, "p", { class: "card-note" }, `Sources: ${research.join(", ")}.`));
  add(doc, node, part(ctx, "Pages read with suspicion", plainList(doc, b.cautions)));
  return node;
}

// ---- Approval --------------------------------------------------------------------------------------------------

const EFFECT = {
  "write-local": "It changes files on this machine only.",
  external: "It sends something outside this machine.",
  financial: "It spends or moves money.",
};

const SUMMARY_MAX = 20000;

function approvalState(b) {
  const outcome = b.outcome !== undefined && b.outcome !== null ? record(b.outcome) : null;
  if (b.status === "waiting") return { words: "Waiting for your yes.", mark: "ring" };
  if (b.status === "approved") {
    if (!outcome) return { words: "Approved.", mark: "tick" };
    return outcome.ok === true ? { words: "Done, as you approved.", mark: "tick" } : { words: "Approved, but it did not go through.", mark: "alert" };
  }
  if (b.status === "declined") return { words: "Declined. Nothing was done.", mark: "cross" };
  if (b.status === "expired") return { words: "Lapsed. Nothing was done.", mark: "dash" };
  return { words: "Its state is not known. Nothing can be done with it here.", mark: "dash" };
}

function approval(block, ctx) {
  const doc = ctx.document, b = record(block), actions = actionsOf(ctx);
  const id = typeof b.id === "string" ? b.id : "";
  const hash = typeof b.payloadHash === "string" ? b.payloadHash : "";
  let place = b.status === "waiting" ? "waiting" : "settled";
  if (place === "waiting" && typeof ctx.approval === "function") {
    const now = ctx.approval(id, block);
    place = now === "waiting" ? "waiting" : now === "later" ? "later" : "gone";
  }
  const node = frame(ctx, "approval", place === "waiting" ? "This needs your yes" : "A request for your yes");
  const state = place === "later" ? { words: "Waiting for your yes.", mark: "ring" }
    : place === "gone" ? { words: "No longer waiting.", mark: "dash" }
    : approvalState(b);
  add(doc, node, standing(doc, mark(doc, state.mark), state.words,
    place === "later" ? "It is shown again further down, where it can be answered." : place === "gone" ? "It has been answered or has lapsed since this was written." : ""));
  const effect = own(EFFECT, b.effect) ?? "The kind of effect was not stated. Treat it as leaving this machine.";
  add(doc, node, ledger(doc, [row(doc, "What it would do", say(b.action, TITLE)), row(doc, "Its effect", effect)]));
  const info = cleanInfo(b.summary, SUMMARY_MAX);
  const summary = info.text.trim();
  if (summary) {
    add(doc, node, sub(ctx, place === "waiting" ? "Exactly what a yes would cover" : "What was asked"));
    add(doc, node, el(doc, "div", { class: "payload" }, summary));
    if (info.removed > 0) add(doc, node, el(doc, "p", { class: "card-note" }, `${count(info.removed, "hidden character was", "hidden characters were")} taken out of this text before it was shown.`));
  }
  if (place === "waiting") {
    // What is shown must be exactly what would be sent. Text that had to be cut, or that had characters taken out
    // of it on the way to the screen, is not that.
    const whole = summary !== "" && info.cut === 0 && info.removed === 0;
    const able = id !== "" && hash !== "" && typeof actions.decide === "function";
    if (!whole) {
      add(doc, node, el(doc, "p", { class: "note-strip" }, mark(doc, "alert"), summary === ""
        ? "The request does not say what would be sent, so it cannot be approved from this page."
        : info.cut > 0 ? "The request is too long to show in full, so it cannot be approved from this page."
        : "Characters that cannot be seen were taken out of this text, so what is shown is not exactly what would be sent. It cannot be approved from this page."));
    }
    if (able) {
      add(doc, node, el(doc, "p", { class: "approval-promise" }, "Nothing happens unless you approve. Declining leaves everything as it is."));
      add(doc, node, el(doc, "div", { class: "actions" },
        whole ? button(doc, "Approve", () => actions.decide(id, hash, "approve"), "primary") : null,
        button(doc, "Decline", () => actions.decide(id, hash, "decline"))));
    }
  }
  const outcome = b.outcome !== undefined && b.outcome !== null ? record(b.outcome) : null;
  if (outcome && place !== "waiting") {
    add(doc, node, quotation(doc, outcome.answer, "What came back. This is outside text, quoted as it was.", 3000));
  }
  return node;
}

// ---- Anything else ---------------------------------------------------------------------------------------------

/** A block of a kind this page does not know. Its content is not shown. */
function unknown(block, ctx) {
  const doc = ctx.document;
  const node = frame(ctx, "unknown", "A newer kind of result cannot be shown here");
  add(doc, node, el(doc, "p", null, "The reply holds a kind of result this page does not know. It may come from a newer version of Morph Hunter. Nothing in it was run or used."));
  const kind = say(record(block).type, 40);
  if (kind) add(doc, node, el(doc, "p", { class: "card-note" }, "Its kind, as sent: ", el(doc, "span", { class: "address" }, kind)));
  return node;
}

/** A block of a known kind whose content could not be drawn. */
function broken(ctx) {
  const doc = ctx.document;
  const node = frame(ctx, "unknown", "This result could not be shown");
  add(doc, node, el(doc, "p", null, "The reply holds a result that is not in the shape this page expects, so it is left out. The rest of the reply is not affected."));
  return node;
}

export const RENDERERS = {
  verdict, opportunity, distribution, cashflow, evidence, sensitivity, fit, experiment, question, portfolio, profile, forecasts, activity, approval,
};

function settled(ctx) {
  if (!ctx || typeof ctx !== "object" || !ctx.document) throw new Error("A block needs a document to be drawn for.");
  return ctx;
}

/** The card for one block. A kind that is not in the catalogue gets the fallback card. */
export function renderBlock(block, ctx) {
  const c = settled(ctx);
  const draw = own(RENDERERS, record(block).type);
  let node;
  if (!draw) node = unknown(block, c);
  else {
    try { node = draw(block, c); } catch { node = broken(c); }
  }
  if (typeof c.track === "function") c.track(block, node, c);
  return node;
}

// ---- A whole reply ---------------------------------------------------------------------------------------------

const DOSSIER = new Set(["opportunity", "experiment", "distribution", "cashflow", "evidence", "sensitivity", "fit"]);
const APPENDIX = { forecasts: "What I expect, to be checked later", profile: "What I took as given about you", activity: "How I got here" };

function dossier(blocks, ctx) {
  const doc = ctx.document;
  const lead = blocks.find((b) => b.type === "opportunity");
  const compact = lead ? lead.compact === true : false;
  const node = el(doc, "div", { class: compact ? "dossier dossier-compact" : "dossier", attrs: { role: "group" } });
  if (!lead) {
    const id = nextId("dossier");
    add(doc, node, heading(doc, levelOf(ctx), "card-title dossier-title", say(blocks[0].title, TITLE) || "An idea", id));
    node.setAttribute("aria-labelledby", id);
  }
  for (const b of blocks) {
    const inner = b === lead ? { ...ctx, grouped: true } : { ...ctx, grouped: true, level: levelOf(ctx) + 1 };
    if (b === lead) {
      const card = renderBlock(b, inner);
      add(doc, node, card);
      const labelled = card.getAttribute("aria-labelledby");
      if (labelled) node.setAttribute("aria-labelledby", labelled);
    } else if (b.type === "evidence" && b.compact === true) {
      const id = nextId("fold");
      const summary = el(doc, "span", { id }, "What it rests on");
      add(doc, node, fold(doc, summary, renderBlock(b, { ...inner, bare: true, labelledBy: id })));
    } else {
      add(doc, node, renderBlock(b, inner));
    }
  }
  return node;
}

/**
 * The cards for a reply, in order. Blocks about the same idea are bound into one dossier. In a reply that opens
 * with a verdict, the closing notes (forecasts, what was taken as given, how the answer was reached) are folded
 * away under their titles. Returns a list of elements.
 */
export function renderBlocks(blocks, ctx) {
  const c = settled(ctx);
  const all = list(blocks);
  const hasVerdict = all.some((b) => record(b).type === "verdict");
  const groups = new Map();
  const order = [];
  for (const block of all) {
    const b = record(block);
    if (DOSSIER.has(b.type) && typeof b.id === "string" && b.id !== "") {
      let group = groups.get(b.id);
      if (!group) { group = []; groups.set(b.id, group); order.push({ group }); }
      group.push(block);
    } else {
      order.push({ block });
    }
  }
  const out = [];
  for (const entry of order) {
    if (entry.group) {
      out.push(entry.group.length === 1 ? renderBlock(entry.group[0], c) : dossier(entry.group, c));
      continue;
    }
    const title = hasVerdict ? own(APPENDIX, record(entry.block).type) : null;
    if (title) {
      const id = nextId("fold");
      out.push(fold(c.document, el(c.document, "span", { id }, title), renderBlock(entry.block, { ...c, bare: true, labelledBy: id })));
    } else {
      out.push(renderBlock(entry.block, c));
    }
  }
  return out;
}
