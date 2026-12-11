// The page: it takes the token, loads the workspace, and keeps the conversation, the cards and the side panel in
// step with the server. Everything it needs from the browser is handed to `createApp`, so the same code runs in
// a test against the real server with a small stand-in for the page.
//
// Three rules hold throughout. The page shows what the server computed and computes nothing itself. A button
// that sends, answers or approves calls the server and then reads the server's state again; the page never
// assumes the outcome. And the token goes into the Authorization header of a request to this same server and
// nowhere else.

import { add, el, fill } from "./dom.js";
import { ApiError, createApi, forgetToken, saveFile, takeToken } from "./api.js";
import { renderBlock, renderBlocks } from "./blocks.js";
import { capital, clean, count, dateTime, duration, pickLocale, sentence, withUnit } from "./format.js";
import { mark } from "./icons.js";
import { forecastsPanel, historyPanel, profilePanel } from "./panel.js";
import { fold, list, record, say } from "./parts.js";
import { buildLocked, buildShell, fillOpeners } from "./shell.js";

/** The width under which the side panel is a drawer. The style sheet uses the same figure. */
export const NARROW = "(max-width: 61.99em)";

const POLL_MS = 1500;
const BEAT_MS = 10000;
const STATEFUL = new Set(["question", "approval", "profile"]);
const TOOL_STATUS = {
  running: "running",
  done: "done",
  failed: "failed",
  refused: "refused, because it is not allowed here",
  waiting: "waiting for your yes",
};
const own = (table, key) => (typeof key === "string" && Object.prototype.hasOwnProperty.call(table, key) ? table[key] : null);

const HINT = "Enter sends. Shift and Enter starts a new line.";
const HINT_BUSY = "Working on the answer. The message box opens again when it is done.";
const HINT_WAITING = "An answer is still being worked out. This page looks again every few seconds.";

/**
 * Make the page. `env` holds what a browser provides: `document`, `location`, `history`, `storage` (for this tab
 * only), `fetch`, `base` (empty in a browser), `languages`, `matchMedia`, `setTimeout`, `clearTimeout`, `now`
 * and `urls` (the browser's URL object, for saving a file).
 */
export function createApp(env) {
  const doc = env.document;
  const locale = pickLocale(env.languages);
  const now = typeof env.now === "function" ? env.now : () => Date.now();
  const later = (fn, ms) => env.setTimeout(fn, ms);
  const cancel = (id) => { if (id !== null && typeof env.clearTimeout === "function") env.clearTimeout(id); };
  const mount = doc.getElementById("app") ?? doc.body;

  const inFlight = new Set();
  const follow = (promise) => {
    inFlight.add(promise);
    const done = () => { inFlight.delete(promise); };
    promise.then(done, done);
    return promise;
  };

  let api = null;
  let ui = null;
  let historyUi = null;
  let state = {};
  let locked = false;
  let busy = false;
  let watching = false;
  let pollTimer = null;
  let drawerOpen = false;
  let lastFocus = null;
  let checking = false;
  let exporting = false;
  let messageCount = 0;

  const openQuestions = new Map();
  const waiting = new Map();
  const latest = new Map();
  const answered = new Map();
  const skipped = new Set();
  const pendingBlocks = new Map();
  const pendingSet = new Set();
  let tracked = [];
  let replacing = null;
  let pendingSignature = "";
  const signatures = { profile: "", forecasts: "" };

  // ---- What cards are told about the present ---------------------------------------------------------------

  const ctx = {
    document: doc,
    locale,
    openQuestions: () => openQuestions.size,
    resources: () => list(state.resources),
    /** Where a question stands. Only the newest card for an open question carries the field. */
    question(id, block) {
      if (openQuestions.has(id)) return { status: latest.get(`q:${id}`) === block ? "open" : "later" };
      if (answered.has(id)) return { status: "answered", value: answered.get(id) };
      if (skipped.has(id)) return { status: "skipped" };
      return { status: "closed" };
    },
    /** Where a request for a yes stands. Only the newest card for a waiting request carries the buttons. */
    approval(id, block) {
      if (!waiting.has(id)) return "gone";
      return latest.get(`a:${id}`) === block ? "waiting" : "later";
    },
    track(block, node, local) {
      if (!STATEFUL.has(record(block).type)) return;
      if (replacing) { replacing.node = node; return; }
      tracked.push({ block, node, ctx: local, key: keyOf(block) });
    },
    actions: {
      answer: (id, value) => { follow(run({ kind: "answer", id, value })); },
      skip: () => { follow(run({ kind: "skip" })); },
      confirm: (tag) => { follow(run({ kind: "confirm", tag })); },
      remove: (tag) => { follow(run({ kind: "remove", tag })); },
      decide: (id, hash, decision) => { follow(run({ kind: "decide", id, hash, decision })); },
      resolve: (id, outcome) => { follow(resolveForecast(id, outcome)); },
      showPanel: (name) => { showPanel(name); },
      checkHistory: () => { follow(checkHistory()); },
      exportData: () => { follow(exportData()); },
    },
  };
  // Cards in the "still open" group are drawn afresh whenever what is open changes, so they are not followed.
  const pendingCtx = { ...ctx, track: undefined };

  /** What a card depends on, as a string: when it changes, the card is drawn again. */
  function keyOf(block) {
    const b = record(block);
    if (b.type === "question") return JSON.stringify([ctx.question(b.id, block), Math.max(1, openQuestions.size)]);
    if (b.type === "approval") return b.status === "waiting" ? ctx.approval(b.id, block) : "settled";
    if (b.type === "profile") return JSON.stringify(list(state.resources).map((r) => { const x = record(r); return [x.kind, x.label, x.status, x.tag]; }));
    return "";
  }

  /** The newest card for a question or a waiting request is the one that carries its controls. */
  function claim(blocks) {
    for (const block of list(blocks)) {
      const b = record(block);
      if (typeof b.id !== "string") continue;
      if (b.type === "question") latest.set(`q:${b.id}`, block);
      if (b.type === "approval" && b.status === "waiting") latest.set(`a:${b.id}`, block);
    }
  }

  /** Draw again every card whose standing changed. Focus that was inside one moves to the message box. */
  function refreshCards() {
    const kept = [];
    for (const entry of tracked) {
      if (!entry.node.parentNode) continue;
      kept.push(entry);
      const key = keyOf(entry.block);
      if (key === entry.key) continue;
      entry.key = key;
      const old = entry.node;
      const held = typeof old.contains === "function" && doc.activeElement ? old.contains(doc.activeElement) : false;
      replacing = entry;
      try {
        const fresh = renderBlock(entry.block, entry.ctx);
        old.parentNode.replaceChild(fresh, old);
      } finally { replacing = null; }
      if (held) ui.input.focus();
    }
    tracked = kept;
  }

  /**
   * Questions and requests that are open on the server and have no card in the conversation, which happens when
   * the page is loaded again in a workspace that keeps no history. They are shown under "Still open".
   */
  function rebuildPending() {
    const cards = [];
    const inTalk = (key) => { const block = latest.get(key); return block !== undefined && !pendingSet.has(block); };
    const want = (key, make) => {
      if (inTalk(key)) return;
      let block = pendingBlocks.get(key);
      if (!block) { block = make(); pendingBlocks.set(key, block); pendingSet.add(block); }
      latest.set(key, block);
      cards.push({ key, block });
    };
    for (const [id, q] of openQuestions) want(`q:${id}`, () => ({ type: "question", id, text: q.text, why: q.why, unit: q.unit, worth: null, bearsOn: q.bearsOn }));
    for (const [id, a] of waiting) want(`a:${id}`, () => a);
    const wanted = new Set(cards.map((c) => c.key));
    for (const [key, block] of [...pendingBlocks]) {
      if (wanted.has(key)) continue;
      pendingBlocks.delete(key);
      pendingSet.delete(block);
      if (latest.get(key) === block) latest.delete(key);
    }
    const signature = JSON.stringify([cards.map((c) => c.key), openQuestions.size]);
    if (signature === pendingSignature) return;
    pendingSignature = signature;
    const held = typeof ui.pendingList.contains === "function" && doc.activeElement ? ui.pendingList.contains(doc.activeElement) : false;
    fill(doc, ui.pendingList, cards.map((c) => renderBlock(c.block, pendingCtx)));
    ui.pending.hidden = cards.length === 0;
    if (held) ui.input.focus();
  }

  // ---- The side panel --------------------------------------------------------------------------------------

  function swap(slot, content) {
    const held = typeof slot.contains === "function" && doc.activeElement && doc.activeElement !== slot ? slot.contains(doc.activeElement) : false;
    fill(doc, slot, content);
    if (held) slot.focus();
  }

  function renderPanels() {
    const profile = JSON.stringify([state.resources ?? null, record(state.profile).inputs ?? null]);
    if (profile !== signatures.profile) { signatures.profile = profile; swap(ui.sections.profile.body, profilePanel(state, ctx)); }
    const forecasts = JSON.stringify([state.forecasts ?? null, state.score ?? null]);
    if (forecasts !== signatures.forecasts) { signatures.forecasts = forecasts; swap(ui.sections.forecasts.body, forecastsPanel(state, ctx)); }
  }

  const narrow = () => {
    if (typeof env.matchMedia !== "function") return false;
    try { return env.matchMedia(NARROW).matches === true; } catch { return false; }
  };

  function openDrawer() {
    if (drawerOpen || !narrow()) return;
    drawerOpen = true;
    lastFocus = doc.activeElement ?? null;
    ui.root.classList.add("is-panel-open");
    ui.backdrop.hidden = false;
    ui.toggle.setAttribute("aria-expanded", "true");
    // While the drawer covers the page, what is behind it cannot be reached by keyboard or screen reader.
    ui.main.setAttribute("inert", "");
    ui.header.setAttribute("inert", "");
    ui.close.focus();
  }

  function closeDrawer(returnFocus) {
    if (!drawerOpen) return;
    drawerOpen = false;
    ui.root.classList.remove("is-panel-open");
    ui.backdrop.hidden = true;
    ui.toggle.setAttribute("aria-expanded", "false");
    ui.main.removeAttribute("inert");
    ui.header.removeAttribute("inert");
    if (returnFocus) {
      const target = lastFocus && typeof lastFocus.focus === "function" && ui.root.contains(lastFocus) ? lastFocus : ui.toggle;
      target.focus();
    }
    lastFocus = null;
  }

  function showPanel(name) {
    const section = own(ui.sections, name) ?? ui.sections.profile;
    openDrawer();
    section.details.open = true;
    section.summary.focus();
    reveal(section.details, "start");
  }

  async function resolveForecast(id, outcome) {
    const slot = ui.sections.forecasts.body;
    try {
      const answer = record(await api.resolveForecast(id, outcome));
      state = { ...state, forecasts: answer.forecasts, score: answer.score };
      renderPanels();
      announce("The outcome is recorded.");
    } catch (error) {
      if (refused(error)) return;
      add(doc, slot, el(doc, "p", { class: "result-line result-bad", attrs: { role: "alert" } }, mark(doc, "alert"), wordsOf(error)));
      // The list may be out of date: another tab may have recorded it first.
      await refresh();
    }
  }

  async function checkHistory() {
    if (checking) return;
    checking = true;
    historyUi.setWorking("check", true);
    try {
      historyUi.showCheck(await api.verifyLog());
    } catch (error) {
      if (!refused(error)) historyUi.showError("check", wordsOf(error));
    } finally {
      checking = false;
      if (!locked) historyUi.setWorking("check", false);
    }
  }

  async function exportData() {
    if (exporting) return;
    exporting = true;
    historyUi.setWorking("export", true);
    try {
      const file = await api.exportFile();
      saveFile({ document: doc, urls: env.urls, setTimeout: env.setTimeout }, file.blob, file.name);
      historyUi.showExport(file.name);
    } catch (error) {
      if (!refused(error)) historyUi.showError("export", error instanceof ApiError ? error.message : "The file could not be handed to the browser to save.");
    } finally {
      exporting = false;
      if (!locked) historyUi.setWorking("export", false);
    }
  }

  // ---- Small helpers ---------------------------------------------------------------------------------------

  const wordsOf = (error) => (error instanceof ApiError ? error.message : "Something went wrong on this page.");

  /** A token the server no longer accepts ends the session on this page. Returns true when that happened. */
  function refused(error) {
    if (!(error instanceof ApiError) || error.status !== 401) return false;
    forgetToken(env.storage);
    lock("refused");
    return true;
  }

  function announce(text) {
    if (ui) fill(doc, ui.live, clean(text, 300));
  }

  function reveal(node, block) {
    if (!node || typeof node.scrollIntoView !== "function") return;
    try { node.scrollIntoView({ block }); } catch { /* an older browser: the page stays where it is */ }
  }

  function setBusy(on, hint) {
    ui.input.readOnly = on;
    if (on) {
      ui.send.setAttribute("aria-disabled", "true");
      ui.composer.classList.add("is-busy");
    } else {
      ui.send.removeAttribute("aria-disabled");
      ui.composer.classList.remove("is-busy");
    }
    fill(doc, ui.hint, on ? hint ?? HINT_BUSY : HINT);
  }

  function showEmpty() {
    ui.empty.hidden = messageCount > 0;
  }

  // ---- The conversation ------------------------------------------------------------------------------------

  const meta = (mine, at) => {
    const when = typeof at === "string" ? dateTime(at, locale) : "";
    return el(doc, "h3", { class: "message-meta" }, mine ? "You" : "Morph Hunter", when ? el(doc, "span", { class: "message-time" }, ` ${when}`) : null);
  };

  /** Add one message to the conversation: the person's words, or an answer with its cards. */
  function addMessage(said) {
    const s = record(said);
    const mine = s.role === "user";
    const text = clean(s.text, 20000).trim();
    const node = el(doc, "article", { class: mine ? "message message-user" : "message message-hunter" },
      meta(mine, s.at),
      text ? el(doc, "div", { class: "message-text" }, text) : null);
    if (!mine) {
      claim(s.blocks);
      add(doc, node, renderBlocks(s.blocks, ctx));
    }
    add(doc, ui.messages, node);
    messageCount += 1;
    showEmpty();
    return node;
  }

  /** Draw the conversation again from the history the server keeps. */
  function restore() {
    tracked = [];
    latest.clear();
    pendingBlocks.clear();
    pendingSet.clear();
    pendingSignature = "";
    fill(doc, ui.messages);
    messageCount = 0;
    let last = null;
    for (const said of list(state.messages)) last = addMessage(said);
    showEmpty();
    refreshCards();
    rebuildPending();
    if (last) reveal(last, "end");
  }

  /** The answer in the making: a line that says work is going on, and what has been done so far. */
  function startWork() {
    const rows = el(doc, "ol", { class: "activity" });
    const node = el(doc, "article", { class: "message message-hunter message-working" },
      meta(false, null),
      el(doc, "p", { class: "working-line" }, el(doc, "span", { class: "working-mark", attrs: { "aria-hidden": "true" } }), "Working on it"),
      rows);
    add(doc, ui.messages, node);
    messageCount += 1;
    showEmpty();
    const steps = new Map();
    const tools = [];
    let stepCount = 0, rowCount = 0, lastTitle = "";
    const put = (item) => { add(doc, rows, item); rowCount += 1; };

    const settle = (answer) => {
      if (node.parentNode) node.parentNode.replaceChild(answer, node);
      return answer;
    };

    return {
      lastTitle: () => lastTitle,
      event(name, payload) {
        const p = record(payload);
        if (name === "step") {
          const title = say(p.title, 300);
          if (!title) return;
          const detail = say(p.detail, 600);
          const key = typeof p.id === "string" && p.id !== "" ? p.id : `#${stepCount}`;
          let item = steps.get(key);
          if (!item) { item = el(doc, "li", { class: "activity-row" }); steps.set(key, item); put(item); stepCount += 1; }
          fill(doc, item, el(doc, "strong", null, title), detail ? ` ${sentence(capital(detail))}` : null);
          lastTitle = title;
        } else if (name === "tool") {
          const tool = say(p.name, 80);
          if (!tool) return;
          const status = own(TOOL_STATUS, p.status) ?? "";
          let entry = tools.find((t) => t.name === tool && t.open);
          if (!entry) { entry = { name: tool, open: true, node: el(doc, "li", { class: "activity-row" }) }; tools.push(entry); put(entry.node); }
          fill(doc, entry.node, "Tool ", el(doc, "span", { class: "address" }, tool), status ? `: ${status}.` : ".");
          if (p.status !== "running" && p.status !== "waiting") entry.open = false;
        } else if (name === "notice") {
          const text = say(p.text, 600);
          if (text) put(el(doc, "li", { class: "activity-row activity-notice" }, text));
        } else if (name === "approval") {
          put(el(doc, "li", { class: "activity-row activity-notice" }, "Stopped to ask for your yes."));
        }
        reveal(node, "end");
      },
      /** The finished answer takes the place of the working line; what was done folds away under how long it took. */
      finish(turn, elapsed) {
        const t = record(turn);
        const text = clean(t.text, 20000).trim();
        claim(t.blocks);
        const took = duration(elapsed);
        const summary = [took ? `Took ${took}` : "", stepCount > 0 ? count(stepCount, "step", "steps") : ""].filter((x) => x !== "").join(", ");
        return settle(el(doc, "article", { class: "message message-hunter" },
          meta(false, null),
          text ? el(doc, "div", { class: "message-text" }, text) : null,
          renderBlocks(t.blocks, ctx),
          rowCount > 0 ? fold(doc, summary || "What was done", rows) : summary ? el(doc, "p", { class: "message-took" }, `${summary}.`) : null));
      },
      /** Something stopped the answer. The reason is said in place, with what was done before it. */
      fail(message) {
        return settle(el(doc, "article", { class: "message message-hunter message-failed" },
          meta(false, null),
          el(doc, "p", { class: "message-error", attrs: { role: "alert" } }, mark(doc, "alert"), clean(message, 600) || "Something went wrong while answering."),
          rowCount > 0 ? fold(doc, "What was done before it stopped", rows) : null));
      },
    };
  }

  /** The line shown as the person's own when they press a button, as the server will record it. */
  function describe(request) {
    if (request.kind === "say") return request.text;
    if (request.kind === "answer") {
      const q = record(openQuestions.get(request.id));
      return `${say(q.text, 600)} ${withUnit(request.value, q.unit, locale)}`.trim();
    }
    if (request.kind === "confirm" || request.kind === "remove") {
      const found = list(state.resources).map(record).find((r) => r.tag === request.tag);
      const label = found ? say(found.label, 300) : "";
      if (!label) return "";
      return request.kind === "confirm" ? `Yes: ${label}.` : `Forget ${label}.`;
    }
    if (request.kind === "skip") return openQuestions.size > 1 ? "Skip the open questions." : "Skip the question.";
    if (request.kind === "decide") return request.decision === "approve" ? "Approve." : "Decline.";
    return "";
  }

  function call(request, on) {
    if (request.kind === "say") return api.say(request.text, on);
    if (request.kind === "answer") return api.answer(request.id, request.value, on);
    if (request.kind === "skip") return api.skip(on);
    if (request.kind === "confirm") return api.confirm(request.tag, on);
    if (request.kind === "remove") return api.remove(request.tag, on);
    return api.decide(request.id, request.hash, request.decision, on);
  }

  /** Take from a finished turn what it says about open questions and waiting requests, ahead of the full reload. */
  function applyTurn(request, turn) {
    const t = record(turn);
    if (request.kind === "answer") answered.set(request.id, request.value);
    if (request.kind === "skip") for (const id of openQuestions.keys()) skipped.add(id);
    if (request.kind === "decide") waiting.delete(request.id);
    if (Array.isArray(t.questions)) {
      openQuestions.clear();
      for (const q of t.questions) { const r = record(q); if (typeof r.id === "string") openQuestions.set(r.id, r); }
    }
    for (const block of list(t.blocks)) {
      const b = record(block);
      if (b.type === "approval" && b.status === "waiting" && typeof b.id === "string") waiting.set(b.id, block);
    }
  }

  /**
   * Run one turn: show the person's line, show the work as it happens, then the answer or the reason there is
   * none. One turn at a time; a press while one runs is not acted on.
   */
  async function run(request) {
    if (locked) return false;
    if (busy || watching) { announce("Wait for the current answer to finish."); return false; }
    busy = true;
    setBusy(true);
    ui.setNotice("");
    const started = now();
    const mine = describe(request);
    const said = mine ? addMessage({ role: "user", text: mine }) : null;
    reveal(said, "end");
    const work = startWork();
    announce("Working on it.");
    let beat = null;
    const again = () => {
      const title = work.lastTitle();
      announce(title ? `Still working. Latest step: ${title}.` : "Still working.");
      beat = later(again, BEAT_MS);
    };
    beat = later(again, BEAT_MS);

    let opened = false;
    let result = null;
    let failure = null;
    try {
      result = await call(request, { open: () => { opened = true; }, event: (name, payload) => work.event(name, payload) });
    } catch (error) { failure = error; }
    cancel(beat);

    let interrupted = false;
    let shown = null;
    try {
      if (failure) {
        if (refused(failure)) return false;
        shown = work.fail(wordsOf(failure));
        if (!opened) {
          // It never reached the server, so it is not part of the conversation. A typed message goes back into
          // the box, where it can be sent again.
          if (said && said.parentNode) { said.parentNode.removeChild(said); messageCount -= 1; }
          if (request.kind === "say" && ui.input.value === "") ui.input.value = request.text;
        }
      } else if (result.error) {
        shown = work.fail(result.error);
      } else if (result.interrupted) {
        interrupted = true;
        shown = work.fail("The answer was interrupted before it arrived. If the work is still going on, this page shows the result when it is done.");
      } else {
        applyTurn(request, result.turn);
        shown = work.finish(result.turn, now() - started);
        refreshCards();
        rebuildPending();
        const first = clean(record(result.turn).text, 400).split("\n")[0].trim();
        announce(first ? `Morph Hunter answered: ${first}` : "Morph Hunter answered.");
      }
    } catch {
      shown = work.fail("The answer arrived, but this page could not show it.");
    } finally {
      busy = false;
      if (!locked) setBusy(false);
    }
    if (locked) return false;
    reveal(shown, "start");
    const fresh = await load();
    if (fresh === null) return true;
    const stillBusy = record(fresh).busy === true;
    if (interrupted || stillBusy) {
      // The server may still be answering. Wait for it, then take the conversation from its history.
      adopt(fresh);
      if (stillBusy) watch(true);
      else if (interrupted && state.kept === true) restore();
      return true;
    }
    adopt(fresh);
    return true;
  }

  // ---- The server's state ----------------------------------------------------------------------------------

  /** Read the state again. Returns it, or null when it could not be read (and says why in the conversation). */
  async function load() {
    try {
      return await api.state();
    } catch (error) {
      if (!refused(error)) ui.setNotice(wordsOf(error));
      return null;
    }
  }

  async function refresh() {
    const fresh = await load();
    if (fresh !== null) adopt(fresh);
  }

  /** Take the server's state as the truth and bring the header, the cards and the side panel in line with it. */
  function adopt(fresh) {
    state = record(fresh);
    openQuestions.clear();
    for (const q of list(state.questions)) { const r = record(q); if (typeof r.id === "string") openQuestions.set(r.id, r); }
    waiting.clear();
    for (const a of list(state.approvals)) { const r = record(a); if (typeof r.id === "string") waiting.set(r.id, a); }
    ui.setStatus(state);
    historyUi.setKept(state.kept === true);
    refreshCards();
    rebuildPending();
    renderPanels();
  }

  /**
   * The server is answering something this page is not listening to: another tab sent it, or the page was loaded
   * again part-way. Look again until it is done, then show what it produced.
   */
  function watch(lost) {
    if (watching) return;
    watching = true;
    setBusy(true, HINT_WAITING);
    const look = async () => {
      pollTimer = null;
      if (locked) return;
      let fresh = null;
      try { fresh = await api.state(); } catch (error) { if (refused(error)) return; }
      if (fresh === null || record(fresh).busy === true) {
        pollTimer = later(() => { follow(look()); }, POLL_MS);
        return;
      }
      watching = false;
      setBusy(false);
      adopt(fresh);
      if (state.kept === true) restore();
      else if (lost) ui.setNotice("An answer finished while this page was not listening. This workspace keeps no history, so it cannot be shown here.");
      announce("The answer is ready.");
    };
    pollTimer = later(() => { follow(look()); }, POLL_MS);
  }

  // ---- Starting --------------------------------------------------------------------------------------------

  function lock(reason, detail) {
    locked = true;
    cancel(pollTimer);
    pollTimer = null;
    ui = null;
    if (reason === "missing") {
      buildLocked(doc, mount, {
        title: "This tab is not connected to a workspace",
        lines: [
          "Open the address that Morph Hunter printed in the terminal when it started. It ends with a token that lets this tab talk to the server on this machine.",
          "The token is taken out of the address bar as soon as the page has read it, and it is kept for this tab only.",
        ],
      });
    } else if (reason === "refused") {
      buildLocked(doc, mount, {
        title: "The server did not accept this tab's token",
        lines: [
          "The server may have been started again since this tab was opened. Each start makes a new token.",
          "Open the address that Morph Hunter printed in the terminal the last time it started.",
        ],
      });
    } else {
      buildLocked(doc, mount, {
        title: "The workspace could not be loaded",
        lines: [clean(detail, 600) || "The server did not answer."],
        action: { label: "Try again", run: () => { follow(start()); } },
      });
    }
  }

  function wire() {
    fillOpeners(doc, ui.openers, (text) => {
      ui.input.value = text;
      ui.input.focus();
    });
    const send = () => {
      if (busy || watching || locked) return;
      const text = typeof ui.input.value === "string" ? ui.input.value.trim() : "";
      if (text === "") { ui.input.focus(); return; }
      ui.input.value = "";
      follow(run({ kind: "say", text }));
    };
    ui.input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) { event.preventDefault(); send(); }
    });
    ui.send.addEventListener("click", () => { send(); ui.input.focus(); });
    ui.toggle.addEventListener("click", () => { if (drawerOpen) closeDrawer(true); else openDrawer(); });
    ui.close.addEventListener("click", () => closeDrawer(true));
    ui.backdrop.addEventListener("click", () => closeDrawer(true));
    doc.addEventListener("keydown", (event) => { if (event.key === "Escape" && drawerOpen && ui) closeDrawer(true); });
    if (typeof env.matchMedia === "function") {
      try {
        const query = env.matchMedia(NARROW);
        if (query && typeof query.addEventListener === "function") query.addEventListener("change", () => { if (ui && !query.matches) closeDrawer(false); });
      } catch { /* no media queries here: the drawer simply stays as it is */ }
    }
  }

  /** Read the token, load the workspace and draw it. Safe to call again after a failed load. */
  async function start() {
    locked = false;
    const token = takeToken({ location: env.location, history: env.history, storage: env.storage });
    if (!token) { lock("missing"); return; }
    api = createApi({ fetch: env.fetch, token, base: env.base ?? "" });
    let fresh;
    try {
      fresh = await api.state();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) { forgetToken(env.storage); lock("refused"); } else lock("unreachable", wordsOf(error));
      return;
    }
    ui = buildShell(doc, mount);
    historyUi = historyPanel(ctx);
    fill(doc, ui.sections.history.body, historyUi.node);
    signatures.profile = "";
    signatures.forecasts = "";
    drawerOpen = false;
    busy = false;
    watching = false;
    wire();
    setBusy(false);
    adopt(fresh);
    restore();
    if (state.busy === true) watch(false);
  }

  /** Resolves when nothing the page started is still on its way. For tests. */
  async function idle() {
    while (inFlight.size > 0) await Promise.allSettled([...inFlight]);
  }

  return {
    start: () => follow(start()),
    idle,
    /** Stop looking for a busy server to finish. For tests, so that the process can end. */
    stop() { cancel(pollTimer); pollTimer = null; },
  };
}

/** In a browser: start once the page is there. In Node this module only defines things. */
function boot() {
  let storage = null;
  try { storage = window.sessionStorage; } catch { storage = null; }
  const app = createApp({
    document,
    location: window.location,
    history: window.history,
    storage,
    fetch: (address, options) => window.fetch(address, options),
    base: "",
    languages: window.navigator ? window.navigator.languages : undefined,
    matchMedia: typeof window.matchMedia === "function" ? (query) => window.matchMedia(query) : undefined,
    setTimeout: (fn, ms) => window.setTimeout(fn, ms),
    clearTimeout: (id) => window.clearTimeout(id),
    now: () => Date.now(),
    urls: window.URL,
  });
  app.start();
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
}
