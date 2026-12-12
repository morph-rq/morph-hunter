// The frame of the page: the header with its status line, the conversation column with the message box at its
// foot, and the side panel. It is built once, from fixed words, and handed back as a set of named parts that
// app.js fills and wires. Nothing here talks to the server.

import { button, el, fill, nextId } from "./dom.js";
import { clean, count, sentenceList } from "./format.js";
import { mark } from "./icons.js";

/** First messages a person can start from. A button puts the text in the message box; it does not send it. */
export const OPENERS = [
  {
    label: "A freelance bookkeeper with savings, spare hours and idle equipment",
    text: "I'm a freelance bookkeeper in Leeds. I have about £6,000 in savings and 10 hours a week spare. I own a cinema camera kit I barely use and an RTX 4090. I charge £35 an hour.",
  },
  {
    label: "A weekend baker with a van and a little money",
    text: "I bake at weekends and own a small van. I have about £1,500 to put to work and six hours a week spare. I live in Bristol.",
  },
  { label: "Ask what is held about you", text: "What do you know about me?" },
  { label: "Ask how this works", text: "How does this work?" },
];

/** The longest message the server takes. */
export const MESSAGE_MAX = 20000;

/** The model in plain words: whether there is one, and whether what is written leaves this machine. */
export function modelWords(provider) {
  if (provider === null || provider === undefined || typeof provider !== "object") return "No language model: fixed rules only";
  const model = clean(provider.model, 120).trim() || clean(provider.id, 120).trim() || "A language model";
  return provider.local === true
    ? `${model}, on this machine: nothing you write leaves it`
    : `${model}, a cloud model: what you write is sent to it`;
}

export function historyWords(kept) {
  return kept === true ? "Kept in this workspace, on this machine" : "Not kept: the conversation is gone when the server stops";
}

export function sourceWords(sources) {
  const names = (Array.isArray(sources) ? sources : []).map((x) => clean(x, 80).trim()).filter((x) => x !== "");
  if (names.length === 0) return "None connected";
  return `${count(names.length, "source", "sources")}: ${sentenceList(names)}`;
}

function statusRow(doc, label) {
  const value = el(doc, "dd", null);
  return { node: el(doc, "div", { class: "status-item" }, el(doc, "dt", null, label), value), value };
}

function section(doc, title, open) {
  const body = el(doc, "div", { class: "panel-slot", attrs: { tabindex: "-1" } });
  const summary = el(doc, "summary", { class: "panel-summary" }, el(doc, "h2", { class: "panel-title" }, title));
  const details = el(doc, "details", { class: "panel-section", attrs: { open: open === true } }, summary, body);
  return { details, summary, body };
}

/**
 * Build the page inside `mount`. Returns the parts by name. The words that change (status, caution, the hint
 * under the message box) are set through the functions returned with them.
 */
export function buildShell(doc, mount) {
  const panelId = nextId("panel"), messageId = nextId("message"), hintId = nextId("hint");

  // Header.
  const workspace = el(doc, "p", { class: "workspace" });
  const model = statusRow(doc, "Model"), history = statusRow(doc, "History"), sources = statusRow(doc, "Sources");
  const caution = el(doc, "p", { class: "note-strip demo-caution" });
  caution.hidden = true;
  const toggle = el(doc, "button", { class: "button panel-toggle", attrs: { type: "button", "aria-expanded": "false", "aria-controls": panelId } }, "About you, forecasts and history");
  const header = el(doc, "header", { class: "masthead" },
    el(doc, "div", { class: "masthead-top" },
      el(doc, "div", { class: "masthead-name" }, el(doc, "h1", { class: "product" }, "Morph Hunter"), workspace),
      toggle),
    el(doc, "dl", { class: "status" }, model.node, history.node, sources.node),
    caution);

  // Conversation.
  const openers = el(doc, "ul", { class: "opener-list" });
  const empty = el(doc, "div", { class: "empty" },
    el(doc, "h3", { class: "empty-title" }, "Say what you have to work with"),
    el(doc, "p", null, "Morph Hunter looks for ways to earn from what you already have, and judges each one against the evidence it can find. Every figure you see comes from a calculator, not from a guess, and \"not worth it\" is an answer it gives often."),
    el(doc, "p", null, "Nothing is sent, bought or signed up for unless you say yes."),
    el(doc, "p", { class: "empty-lead" }, "A few sentences are enough. You can start from one of these:"),
    openers);
  const messages = el(doc, "div", { class: "messages" });
  const pendingList = el(doc, "div", { class: "pending-list" });
  const pending = el(doc, "div", { class: "pending" }, el(doc, "h3", { class: "pending-title" }, "Still open"), pendingList);
  pending.hidden = true;
  const notice = el(doc, "p", { class: "note-strip conversation-notice" });
  notice.hidden = true;

  // Message box.
  const input = el(doc, "textarea", {
    class: "composer-input", id: messageId,
    attrs: { rows: "3", maxlength: String(MESSAGE_MAX), autocomplete: "off", "aria-describedby": hintId, placeholder: "What do you have to work with?" },
  });
  const hint = el(doc, "p", { class: "composer-hint", id: hintId });
  const send = el(doc, "button", { class: "button button-primary composer-send", attrs: { type: "button" } }, "Send");
  const composer = el(doc, "div", { class: "composer", attrs: { role: "group", "aria-label": "Your message" } },
    el(doc, "label", { class: "composer-label", attrs: { for: messageId } }, "Message"),
    el(doc, "div", { class: "composer-row" }, input, send),
    hint);

  const main = el(doc, "main", { class: "column" },
    el(doc, "h2", { class: "sr-only" }, "Conversation"),
    el(doc, "div", { class: "conversation" }, empty, messages, pending, notice),
    composer);

  // Side panel.
  const profile = section(doc, "What I know about you", true);
  const forecasts = section(doc, "Forecasts", true);
  const historySection = section(doc, "History and export", true);
  const close = el(doc, "button", { class: "button button-quiet panel-close", attrs: { type: "button" } }, "Close");
  const panel = el(doc, "aside", { class: "panel", id: panelId, attrs: { "aria-label": "About you, forecasts and history" } },
    el(doc, "div", { class: "panel-head" }, close),
    profile.details, forecasts.details, historySection.details);
  const backdrop = el(doc, "div", { class: "backdrop" });
  backdrop.hidden = true;

  // What a screen reader is told as things happen. It is not shown.
  const live = el(doc, "div", { class: "sr-only", attrs: { role: "status", "aria-live": "polite" } });

  const skip = el(doc, "button", { class: "button skip-link", attrs: { type: "button" } }, "Skip to the message box");
  skip.addEventListener("click", () => input.focus());

  const root = el(doc, "div", { class: "app" }, skip, header, el(doc, "div", { class: "layout" }, main, backdrop, panel), live);
  fill(doc, mount, root);

  return {
    root, header, main, messages, empty, openers, pending, pendingList, notice, composer, input, send, hint, toggle, close, panel, backdrop, live,
    sections: { profile, forecasts, history: historySection },

    /** Fill the header from the server's state. */
    setStatus(state) {
      const s = state && typeof state === "object" ? state : {};
      const name = clean(s.workspace, 120).trim();
      fill(doc, workspace, name ? `Workspace: ${name}` : "");
      fill(doc, model.value, modelWords(s.provider));
      fill(doc, history.value, historyWords(s.kept));
      fill(doc, sources.value, sourceWords(s.sources));
      const words = clean(s.caution, 600).trim();
      if (s.demo === true) {
        fill(doc, caution, mark(doc, "alert"), el(doc, "strong", null, "Sample data. "), words || "The sources are not real ones. No figure here describes a real market.");
        caution.hidden = false;
      } else {
        fill(doc, caution);
        caution.hidden = true;
      }
    },

    /** Say something in the conversation that is not a message, or take it away with no text. */
    setNotice(text) {
      const words = clean(text, 600).trim();
      fill(doc, notice, words ? [mark(doc, "alert"), words] : null);
      notice.hidden = words === "";
    },
  };
}

/** The screen shown in place of the workspace when this tab cannot use it. */
export function buildLocked(doc, mount, { title, lines, action }) {
  const node = el(doc, "main", { class: "locked" },
    el(doc, "h1", { class: "product" }, "Morph Hunter"),
    el(doc, "h2", { class: "locked-title" }, title),
    lines.map((line) => el(doc, "p", null, line)),
    action ? el(doc, "div", { class: "actions" }, button(doc, action.label, action.run, "primary")) : null);
  fill(doc, mount, node);
  return node;
}

/** The buttons for the first messages. `pick` is called with the text of the one chosen. */
export function fillOpeners(doc, list, pick) {
  fill(doc, list, OPENERS.map((opener) => el(doc, "li", null, button(doc, opener.label, () => pick(opener.text), "opener"))));
}
