// Talking to the workspace server: the token, the JSON calls and the streamed turns.
//
// The token is read once from the part of the address after "#", which a browser never sends anywhere. It is kept
// for this tab only and removed from the address bar. From then on it travels in one place: the Authorization
// header of a request to this same server. It is never put in an address, a log line or the page.

import { createSseParser } from "./sse.js";

export const TOKEN_KEY = "morph-hunter.token";
const TOKEN = /^[0-9a-fA-F]{64}$/;

/** The token in an address's fragment ("#token=…"), or null. Only 64 hexadecimal characters are a token. */
export function parseToken(hash) {
  if (typeof hash !== "string") return null;
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  for (const part of raw.split("&")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at) === "token") {
      const value = part.slice(at + 1);
      return TOKEN.test(value) ? value : null;
    }
  }
  return null;
}

/**
 * The token for this tab. One that came in the address is kept for the tab and taken out of the address bar, so
 * it is not in the history, a bookmark or a screenshot. Otherwise the one kept earlier in this tab is used.
 * Returns null when there is none: the page then says to open the address the terminal printed.
 */
export function takeToken({ location, history, storage }) {
  const hash = typeof location.hash === "string" ? location.hash : "";
  const found = parseToken(hash);
  if (/(^#?|&)token=/.test(hash)) {
    // Whatever was given as a token, right or wrong, does not stay on show.
    try { history.replaceState(null, "", `${location.pathname ?? "/"}${location.search ?? ""}`); } catch { /* the address stays; nothing else changes */ }
  }
  if (found) {
    try { storage.setItem(TOKEN_KEY, found); } catch { /* storage is closed to this page: the token lives in memory until the tab reloads */ }
    return found;
  }
  let kept = null;
  try { kept = storage.getItem(TOKEN_KEY); } catch { kept = null; }
  return typeof kept === "string" && TOKEN.test(kept) ? kept : null;
}

/** Stop using a token the server refused. */
export function forgetToken(storage) {
  try { storage.removeItem(TOKEN_KEY); } catch { /* nothing was kept */ }
}

/** An answer from the server that is not a success, or no answer at all (status 0). The message is for the person. */
export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

const UNREACHABLE = "The workspace server could not be reached. Check that it is still running in the terminal it was started from.";

const FALLBACK = {
  400: "The server could not read that request.",
  401: "This tab does not hold the token the server expects.",
  403: "The server refused the request.",
  404: "The server has nothing at that address.",
  409: "That cannot be done right now.",
  413: "That is too large to send.",
};

/** The file name a download should have, from the server's header. Only a plain name is accepted. */
export function downloadName(header) {
  const m = typeof header === "string" ? /filename="([A-Za-z0-9][A-Za-z0-9._-]{0,120})"/.exec(header) : null;
  return m && /\.json$/.test(m[1]) ? m[1] : "morph-hunter-export.json";
}

/**
 * The calls the page makes. `fetch` is the browser's; `base` is empty in a browser, so every request goes to the
 * server the page came from and nowhere else. A test gives the address of the server it started.
 */
export function createApi({ fetch, token, base = "" }) {
  const authorization = `Bearer ${token}`;

  async function request(method, route, body) {
    const headers = body === undefined ? { authorization } : { authorization, "content-type": "application/json" };
    try {
      return await fetch(`${base}${route}`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
        mode: "same-origin", credentials: "omit", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer",
      });
    } catch {
      throw new ApiError(0, UNREACHABLE);
    }
  }

  /** The error a refused request stands for, in the server's own words when it gave some. */
  async function failure(res) {
    let message = "";
    try {
      const body = await res.json();
      if (body && typeof body.error === "string") message = body.error;
    } catch { /* not JSON: the status has to do */ }
    return new ApiError(res.status, message || FALLBACK[res.status] || `The server answered with an error (${res.status}).`);
  }

  async function json(method, route, body) {
    const res = await request(method, route, body);
    if (!res.ok) throw await failure(res);
    try { return await res.json(); } catch { throw new ApiError(res.status, "The server sent an answer this page cannot read."); }
  }

  /**
   * Run one turn and report what happens as it happens. `on.open` is called once the server has taken the
   * request up; `on.event` gets each "step", "tool", "notice" and "approval". Resolves with the turn, or the
   * error the server reported, or `interrupted` when the stream ended with neither.
   */
  async function turn(route, body, on = {}) {
    const res = await request("POST", route, body);
    if (!res.ok) throw await failure(res);
    if (!/^text\/event-stream\b/i.test(res.headers.get("content-type") ?? "")) throw new ApiError(res.status, "The server sent an answer this page cannot read.");
    if (on.open) on.open();
    const result = { turn: null, error: null, done: false, interrupted: false };
    const parser = createSseParser(({ event, data }) => {
      let payload;
      try { payload = JSON.parse(data); } catch { return; }
      if (payload === null || typeof payload !== "object") return;
      if (event === "turn") result.turn = payload;
      else if (event === "error") result.error = typeof payload.message === "string" && payload.message ? payload.message : "Something went wrong while answering.";
      else if (event === "done") result.done = true;
      else if (on.event && (event === "step" || event === "tool" || event === "notice" || event === "approval")) on.event(event, payload);
    });
    try {
      if (res.body && typeof res.body.getReader === "function") {
        const reader = res.body.getReader();
        for (;;) {
          const piece = await reader.read();
          if (piece.done) break;
          parser.push(piece.value);
        }
      } else {
        parser.push(await res.text());
      }
    } catch { /* the connection dropped: what arrived before it did is still read */ }
    parser.end();
    result.interrupted = result.turn === null && result.error === null;
    return result;
  }

  return {
    state: () => json("GET", "/api/state"),
    say: (text, on) => turn("/api/messages", { text }, on),
    answer: (id, value, on) => turn("/api/answers", { id, value }, on),
    skip: (on) => turn("/api/skip", {}, on),
    confirm: (tag, on) => turn("/api/profile/confirm", { tag }, on),
    remove: (tag, on) => turn("/api/profile/remove", { tag }, on),
    /** The person's yes or no to one request, for exactly the content whose hash is given. */
    decide: (id, hash, decision, on) => turn(`/api/approvals/${encodeURIComponent(id)}`, { hash, decision }, on),
    resolveForecast: (id, outcome, note) => json("POST", `/api/forecasts/${encodeURIComponent(id)}/resolve`, note ? { outcome, note } : { outcome }),
    verifyLog: () => json("GET", "/api/log/verify"),
    /** The export as a file: its bytes and the name the server gave it. */
    async exportFile() {
      const res = await request("GET", "/api/export");
      if (!res.ok) throw await failure(res);
      return { blob: await res.blob(), name: downloadName(res.headers.get("content-disposition")) };
    },
  };
}

/**
 * Hand a file the page already holds to the browser to save. The address is one the browser makes for the bytes
 * in this tab ("blob:"), it names nothing outside this machine, and it is withdrawn straight afterwards.
 */
export function saveFile({ document, urls, setTimeout }, blob, name) {
  const address = urls.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", address);
  link.setAttribute("download", name);
  link.setAttribute("hidden", "");
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => urls.revokeObjectURL(address), 30_000);
}
