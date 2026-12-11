// The side panel: what is held about the person, the forecasts and their scores, and the history with its export.
// Each part is drawn from the server's state and returns an element. A button calls a callback from the context;
// nothing here talks to the server itself.

import { add, button, el, fill, nextId } from "./dom.js";
import { count, date, dateTime, isNumber, number, percent, rangeWithUnit, sentence, withUnit, DEFAULT_LOCALE } from "./format.js";
import { mark } from "./icons.js";
import { resourceRow } from "./blocks.js";
import { confirmStep, list, numberField, quotation, record, say, standing, TITLE } from "./parts.js";

const localeOf = (ctx) => (typeof ctx.locale === "string" && ctx.locale ? ctx.locale : DEFAULT_LOCALE);
const actionsOf = (ctx) => record(ctx.actions);

// ---- What I know about you -------------------------------------------------------------------------------------

/** Everything held about the person: what they have, and the figures used on their behalf. */
export function profilePanel(state, ctx) {
  const doc = ctx.document, s = record(state);
  const node = el(doc, "div", { class: "panel-body" });
  const resources = list(s.resources).map((r) => resourceRow({ ...record(r), removable: true }, ctx)).filter((x) => x !== null);
  if (resources.length === 0) {
    add(doc, node, el(doc, "p", null, "Nothing is held about you yet. What you write in the conversation is read for what you have to work with, and it is listed here."));
    return node;
  }
  add(doc, node, el(doc, "p", { class: "panel-intro" }, "A confirmed entry came from your own words. An inferred one is a guess: confirm it or remove it. Removing an entry starts the work again without it."));
  add(doc, node, el(doc, "h3", { class: "panel-sub" }, "What you have"));
  add(doc, node, el(doc, "ul", { class: "fact-list" }, resources));
  const inputs = [];
  for (const entry of list(record(s.profile).inputs)) {
    const i = record(entry);
    const label = say(i.label, TITLE), value = say(i.value, TITLE);
    if (!label || !value) continue;
    const held = i.status === "confirmed" ? "confirmed" : i.status === "inferred" ? "inferred" : i.status === "assumed" ? "assumed" : i.status === "unknown" ? "not known" : "";
    inputs.push(el(doc, "div", { class: "ledger-row" },
      el(doc, "dt", null, label),
      el(doc, "dd", null, el(doc, "span", { class: "ledger-value" }, value), held ? el(doc, "span", { class: "ledger-note" }, held) : null)));
  }
  if (inputs.length) {
    add(doc, node, el(doc, "h3", { class: "panel-sub" }, "The figures used for you"));
    add(doc, node, el(doc, "dl", { class: "ledger" }, inputs));
  }
  return node;
}

// ---- Forecasts -------------------------------------------------------------------------------------------------

function expectation(f, locale) {
  if (f.kind === "binary") return isNumber(f.p) ? `${percent(f.p)} likely` : "";
  if (f.kind === "interval") {
    const range = rangeWithUnit(f.lo, f.hi, f.unit, locale);
    const level = percent(f.level);
    return range ? `${range}${level ? `, expected to hold ${level} of the time` : ""}` : "";
  }
  return "";
}

function outcomeWords(f, outcome, locale) {
  if (f.kind === "binary") return outcome === true ? "it happened" : outcome === false ? "it did not happen" : "";
  return isNumber(outcome) ? withUnit(outcome, f.unit, locale) : "";
}

/** The control that records how a forecast turned out: yes or no, or a figure with its unit. */
function outcomeControl(f, ctx) {
  const doc = ctx.document, locale = localeOf(ctx), actions = actionsOf(ctx);
  const id = typeof f.id === "string" ? f.id : "";
  if (!id || typeof actions.resolve !== "function") return null;
  const final = "An outcome cannot be changed once it is recorded.";
  if (f.kind === "binary") {
    const labelId = nextId("outcome");
    return el(doc, "div", { class: "field", attrs: { role: "group", "aria-labelledby": labelId } },
      el(doc, "p", { class: "field-label", id: labelId }, "How did it turn out?"),
      el(doc, "div", { class: "actions" },
        confirmStep(doc, { label: "It happened", question: `Record that it happened? ${final}`, yes: "Yes, record it", no: "Not yet", onYes: () => actions.resolve(id, true) }),
        confirmStep(doc, { label: "It did not happen", question: `Record that it did not happen? ${final}`, yes: "Yes, record it", no: "Not yet", onYes: () => actions.resolve(id, false) })));
  }
  if (f.kind === "interval") {
    const slot = el(doc, "div", { class: "confirm-slot" });
    const field = numberField(doc, {
      label: "What it turned out to be", unit: f.unit, submit: "Record outcome",
      onSubmit: (value) => {
        const questionId = nextId("confirm");
        const wait = button(doc, "Not yet", () => { fill(doc, slot); field.input.focus(); }, "quiet");
        wait.setAttribute("aria-describedby", questionId);
        fill(doc, slot,
          el(doc, "span", { class: "confirm-question", id: questionId }, `Record ${withUnit(value, f.unit, locale)} as the outcome? ${final}`),
          wait,
          button(doc, "Yes, record it", () => { fill(doc, slot); actions.resolve(id, value); }, "primary"));
        wait.focus();
      },
    });
    return add(doc, el(doc, "div", null), field.node, slot);
  }
  return null;
}

function forecastItem(forecast, ctx) {
  const doc = ctx.document, f = record(forecast), locale = localeOf(ctx);
  const question = say(f.question);
  if (!question) return null;
  const expect = expectation(f, locale);
  const made = typeof f.madeAt === "string" ? date(f.madeAt, locale) : "";
  const due = typeof f.due === "string" ? date(f.due, locale) : "";
  const when = [made ? `Written down ${made}.` : "", due ? `Known by ${due}.` : ""].filter((x) => x !== "").join(" ");
  const resolution = f.resolution !== undefined && f.resolution !== null ? record(f.resolution) : null;
  const node = el(doc, "li", { class: "forecast" },
    say(f.subject, TITLE) ? el(doc, "p", { class: "forecast-subject" }, say(f.subject, TITLE)) : null,
    el(doc, "p", { class: "forecast-question" }, sentence(question)),
    expect ? el(doc, "p", null, el(doc, "strong", null, "Forecast: "), `${expect}.`) : null,
    when ? el(doc, "p", { class: "card-note" }, when) : null);
  if (resolution) {
    const turned = outcomeWords(f, resolution.outcome, locale);
    const at = typeof resolution.at === "string" ? dateTime(resolution.at, locale) : "";
    add(doc, node, standing(doc, mark(doc, "tick"), turned ? `Outcome: ${turned}.` : "An outcome is recorded.", at ? `Recorded ${at}.` : ""));
    add(doc, node, quotation(doc, resolution.note, "The note written with it.", 500));
  } else {
    add(doc, node, outcomeControl(f, ctx));
  }
  return node;
}

/** What the scores say, one short paragraph each, or a line saying there is nothing to score yet. */
function scoreLines(doc, score, locale) {
  const s = record(score), binary = record(s.binary), interval = record(s.interval);
  const lines = [];
  if (isNumber(binary.n) && binary.n > 0 && isNumber(binary.brier)) {
    const base = isNumber(binary.baseline) ? ` Always giving the rate at which things did happen would have scored ${number(binary.baseline, locale, 3)}: a lower score than that means the forecasts added something.` : "";
    lines.push(el(doc, "p", null,
      el(doc, "strong", null, `Brier score ${number(binary.brier, locale, 3)}`),
      ` over ${count(binary.n, "yes-or-no forecast", "yes-or-no forecasts")}. It is the average squared gap between the chance given and what happened: 0 is perfect, and always saying 50% scores 0.25.${base}`));
  }
  if (isNumber(interval.n) && interval.n > 0 && isNumber(interval.coverage)) {
    const nominal = isNumber(interval.nominal) ? ` The ranges were meant to hold ${percent(interval.nominal)} of the time. Well below that means they were too narrow; well above means they were too wide.` : "";
    lines.push(el(doc, "p", null,
      el(doc, "strong", null, `Inside the range ${percent(interval.coverage)} of the time`),
      ` over ${count(interval.n, "range forecast", "range forecasts")}.${nominal}`));
  }
  if (lines.length === 0) lines.push(el(doc, "p", null, "No forecast has an outcome yet, so there is nothing to score."));
  return lines;
}

/** The forecasts, the ones still waiting first, with the scores of those that have an outcome. */
export function forecastsPanel(state, ctx) {
  const doc = ctx.document, s = record(state), locale = localeOf(ctx);
  const node = el(doc, "div", { class: "panel-body" });
  const all = list(s.forecasts).map(record);
  if (all.length === 0) {
    add(doc, node, el(doc, "p", null, "No forecasts yet. When something is found worth starting, what is expected of it is written down here, so it can be checked against what happens."));
    return node;
  }
  add(doc, node, el(doc, "p", { class: "panel-intro" }, "Each forecast was written down before anything had happened. When you know how one turned out, record it here."));
  const waiting = all.filter((f) => f.resolution === undefined || f.resolution === null).map((f) => forecastItem(f, ctx)).filter((x) => x !== null);
  const settled = all.filter((f) => f.resolution !== undefined && f.resolution !== null).map((f) => forecastItem(f, ctx)).filter((x) => x !== null);
  if (waiting.length) {
    add(doc, node, el(doc, "h3", { class: "panel-sub" }, "Waiting for an outcome"));
    add(doc, node, el(doc, "ul", { class: "forecast-list" }, waiting));
  }
  if (settled.length) {
    add(doc, node, el(doc, "h3", { class: "panel-sub" }, "With an outcome"));
    add(doc, node, el(doc, "ul", { class: "forecast-list" }, settled));
  }
  add(doc, node, el(doc, "h3", { class: "panel-sub" }, "How the forecasts have held up"));
  add(doc, node, scoreLines(doc, s.score, locale));
  return node;
}

// ---- History and export ----------------------------------------------------------------------------------------

/** What a check of the history found, in plain words. Returns the sentence and whether it is good news. */
export function checkWords(result) {
  const r = record(result);
  if (r.kept === false) return { ok: true, text: "No history is kept in this workspace, so there is nothing to check." };
  if (r.ok === true) {
    const entries = isNumber(r.events) ? count(r.events, "entry", "entries") : "";
    return { ok: true, text: entries ? `The history is intact: ${entries}, each one following from the one before.` : "The history is intact." };
  }
  if (r.ok === false) return { ok: false, text: "The history does not check out. It may have been changed outside Morph Hunter.", reason: say(r.reason, 600) };
  return { ok: false, text: "The server sent an answer this page cannot read." };
}

/**
 * The history section. It is built once; `setKept` and the two `show` functions update it in place, so a button
 * keeps the focus while its result appears next to it.
 */
export function historyPanel(ctx) {
  const doc = ctx.document, actions = actionsOf(ctx);
  const kept = el(doc, "p", { class: "panel-intro" });
  const checkResult = el(doc, "div", { class: "panel-result", attrs: { role: "status" } });
  const exportResult = el(doc, "div", { class: "panel-result", attrs: { role: "status" } });
  const check = button(doc, "Check history", () => { if (typeof actions.checkHistory === "function") actions.checkHistory(); });
  const save = button(doc, "Export", () => { if (typeof actions.exportData === "function") actions.exportData(); });
  const node = el(doc, "div", { class: "panel-body" },
    kept,
    el(doc, "h3", { class: "panel-sub" }, "Check history"),
    el(doc, "p", null, "This reads the history from the disk again and checks that no entry was changed or taken out."),
    el(doc, "div", { class: "actions" }, check),
    checkResult,
    el(doc, "h3", { class: "panel-sub" }, "Export"),
    el(doc, "p", null, "This saves a file with what the workspace holds: what is known about you, your answers, the forecasts and the text of the conversation. The file is made on this machine and is sent nowhere."),
    el(doc, "div", { class: "actions" }, save),
    exportResult);
  const line = (ok, text) => el(doc, "p", { class: ok ? "result-line" : "result-line result-bad" }, mark(doc, ok ? "tick" : "alert"), text);
  return {
    node,
    setKept(value) {
      fill(doc, kept, value === true
        ? "This workspace keeps its history in a file on this machine. Each entry is chained to the one before it, so a later change to any of them would show."
        : "This workspace keeps no history. The conversation is gone when the server stops.");
    },
    showCheck(result) {
      const words = checkWords(result);
      fill(doc, checkResult, line(words.ok, words.text), words.reason ? quotation(doc, words.reason, "What the check reported.") : null);
    },
    showExport(name) {
      fill(doc, exportResult, line(true, `Saved as ${say(name, 140)}. It is where your browser keeps downloads.`));
    },
    showError(which, message) {
      fill(doc, which === "check" ? checkResult : exportResult, line(false, say(message, 600) || "That did not work."));
    },
    setWorking(which, working) {
      // Marked as unavailable, not disabled, so that the button keeps the focus while its result is on the way.
      const target = which === "check" ? check : save;
      if (working === true) target.setAttribute("aria-disabled", "true");
      else target.removeAttribute("aria-disabled");
    },
  };
}
