// The part every model connection shares: one request over HTTP whose answer is read as a stream of events, the
// errors a person can act on, and trying again when the server is busy or could not be reached.
//
// Three promises are kept here. The key goes to the configured server and nowhere else: a redirect is never
// followed. The key is never part of an error's words, even when the server repeats it. And nothing waits for ever:
// a server that goes quiet is given up on.

import { isLocalHost } from "../config.ts";
import type { ProviderConfig } from "../config.ts";
import { ModelError } from "../types.ts";
import type { ChatChunk } from "../types.ts";
import { clip, isRecord } from "./calls.ts";
import { SseParser } from "./sse.ts";
import type { SseEvent } from "./sse.ts";

/** How much of a server's own message is shown to a person. */
const SHOWN = 300;
/** How much of it is kept for the connection to read when it decides what to change in a request. */
const KEPT = 2000;
/** The most that is read of an answer that is an error, and of one that came whole instead of as a stream. */
const ERROR_BYTES = 64 * 1024, WHOLE_BYTES = 8 * 1024 * 1024;
const BACKOFF_BASE = 500, BACKOFF_CAP = 8000, RETRY_AFTER_CAP = 30000;
const RETRIED: ReadonlySet<ModelError["kind"]> = new Set(["rate", "unavailable", "network"]);

/** An error the server answered with. It carries what the server said, so a connection can adapt its next request. */
export class ServerError extends ModelError {
  /** The server's message, with the key taken out and control characters removed. Empty when it gave none. */
  readonly detail: string;
  /** The server's own names for the error, when it gave them. */
  readonly type: string;
  readonly code: string;
  /** How long the server asked to be left alone, in milliseconds. */
  readonly retryAfterMs?: number;
  /** True when trying again cannot help, such as an account that has spent all it may. */
  readonly final: boolean;

  constructor(kind: ModelError["kind"], message: string, status: number | undefined, more: { detail: string; type?: string; code?: string; retryAfterMs?: number; final?: boolean }) {
    super(kind, message, status);
    this.detail = more.detail;
    this.type = more.type ?? "";
    this.code = more.code ?? "";
    if (more.retryAfterMs !== undefined) this.retryAfterMs = more.retryAfterMs;
    this.final = more.final ?? false;
  }
}

/** Why a wait on the network was given up. */
class Halt extends Error {
  readonly why: "aborted" | "idle";
  constructor(why: "aborted" | "idle") { super(why); this.why = why; }
}

/** Text with control characters turned into spaces, so nothing a server sends can move the cursor or hide a line. */
export function plain(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    out += code < 32 || (code >= 127 && code <= 159) || code === 0x2028 || code === 0x2029 ? " " : text[i];
  }
  return out.replace(/\s+/g, " ").trim();
}

/** The wait a server asked for, from Retry-After as seconds or as a date. */
function retryAfter(headers: Headers, now: number): number | undefined {
  const exact = Number(headers.get("retry-after-ms"));
  if (headers.get("retry-after-ms") !== null && Number.isFinite(exact) && exact > 0) return exact;
  const value = headers.get("retry-after")?.trim();
  if (!value) return undefined;
  if (/^\d+(\.\d+)?$/.test(value)) return Number(value) > 0 ? Number(value) * 1000 : undefined;
  const at = Date.parse(value);
  return Number.isFinite(at) && at > now ? at - now : undefined;
}

/** The code of a failed connection, such as ECONNREFUSED, when the error carries one. */
function causeCode(error: unknown): string {
  for (const e of [isRecord(error) ? error.cause : undefined, error]) {
    const code = isRecord(e) ? e.code : undefined;
    if (typeof code === "string" && /^[A-Z][A-Z0-9_]{2,40}$/.test(code)) return ` (${code})`;
  }
  return "";
}

export class Transport {
  /** The server's address without a slash at the end. */
  readonly base: string;
  /** The server's name and port, for messages. */
  readonly host: string;
  readonly local: boolean;
  /** True when a key is set. The key itself stays in here. */
  readonly keyed: boolean;
  private readonly key: string | null;
  private readonly fetcher: typeof fetch;
  private readonly sleep: ((ms: number) => Promise<void>) | undefined;
  private readonly maxRetries: number;
  private readonly idleMs: number;

  constructor(config: ProviderConfig) {
    let url: URL;
    try { url = new URL(config.baseUrl); } catch { throw new Error("the model server's address is not a web address."); }
    this.local = isLocalHost(url.hostname);
    if (url.protocol !== "https:" && !(url.protocol === "http:" && this.local)) throw new Error("a model server that is not on this machine or a private network must be reached over https.");
    if (url.username || url.password) throw new Error("the model server's address must not hold a name or a password. Give the key as a setting instead.");
    if (url.search || url.hash) throw new Error("the model server's address must not have a question mark or a hash part.");
    this.base = `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
    this.host = url.host;
    this.key = typeof config.apiKey === "string" && config.apiKey.trim() !== "" ? config.apiKey.trim() : null;
    // A key is sent in a header, which takes plain characters only. Saying so here keeps the key out of a later error.
    for (let i = 0; this.key !== null && i < this.key.length; i++) {
      const code = this.key.charCodeAt(i);
      if (code < 33 || code > 126) throw new Error("the key for the model server holds a space, a line break or a character that cannot be sent. Check the key.");
    }
    this.keyed = this.key !== null;
    this.fetcher = config.fetch ?? globalThis.fetch;
    this.sleep = config.sleep;
    this.maxRetries = typeof config.maxRetries === "number" && Number.isInteger(config.maxRetries) && config.maxRetries >= 0 ? config.maxRetries : 3;
    this.idleMs = typeof config.idleMs === "number" && config.idleMs > 0 ? config.idleMs : 60000;
  }

  /** The header value that carries the key, built here so the key is held in one place. */
  secret(prefix = ""): string {
    return `${prefix}${this.key ?? ""}`;
  }

  /** Text from a server made safe to show: the key replaced first, then control characters removed. */
  safe(text: string): string {
    return plain(this.key ? text.split(this.key).join("[key removed]") : text);
  }

  /** The words added to an error when the server gave a message of its own. */
  said(detail: string): string {
    return detail === "" ? "" : ` The server said: ${clip(detail, SHOWN)}`;
  }

  aborted(): ModelError {
    return new ModelError("aborted", "The request to the model was stopped before it finished.");
  }

  protocol(what: string): ModelError {
    return new ModelError("protocol", `The model server at ${this.host} ${what}`);
  }

  /** An error for a status the server answered with. `body` is what it sent, as text. */
  failure(status: number, body: string, headers: Headers): ServerError {
    let message = "", type = "", code = "";
    try {
      const value: unknown = JSON.parse(body);
      if (isRecord(value)) {
        const error = value.error;
        if (isRecord(error)) {
          if (typeof error.message === "string") message = error.message;
          if (typeof error.type === "string") type = error.type;
          if (typeof error.code === "string" || typeof error.code === "number") code = String(error.code);
          const details = error.details;
          if (code === "" && isRecord(details) && typeof details.error_code === "string") code = details.error_code;
        } else if (typeof error === "string") message = error;
        if (message === "" && typeof value.message === "string") message = value.message;
        if (message === "" && value.detail !== undefined) message = typeof value.detail === "string" ? value.detail : JSON.stringify(value.detail);
      }
      if (message === "" && value !== null && body.trim() !== "{}") message = body;
    } catch {
      // Not JSON. A web page from something in between says nothing useful, so only plain text is kept.
      if (!/^\s*</.test(body)) message = body;
    }
    const detail = clip(this.safe(message), KEPT);
    type = this.safe(type).slice(0, 80);
    code = this.safe(code).slice(0, 80);
    const at = `The model server at ${this.host}`, shown = `(status ${status})`;
    const final = status === 429 && (code === "enforced_spend_limit_reached" || code === "insufficient_quota" || type === "insufficient_quota");
    let kind: ModelError["kind"], lead: string;
    if (status === 401) { kind = "auth"; lead = this.keyed ? `${at} did not accept the key ${shown}. Check the key in MORPH_HUNTER_API_KEY.` : `${at} asks for a key ${shown}. Set one in MORPH_HUNTER_API_KEY.`; }
    else if (status === 403) { kind = "auth"; lead = `${at} refused this request ${shown}. Check that the key is right and that it may use this model.`; }
    else if (status === 429) { kind = "rate"; lead = final ? `The account at ${this.host} has used up what it may spend ${shown}. Trying again will not help until that changes.` : `${at} is limiting requests ${shown}. Wait a little and try again.`; }
    else if (status >= 500) { kind = "unavailable"; lead = `${at} is busy or not working right now ${shown}. Try again in a moment.`; }
    else if (status >= 300 && status < 400) { kind = "protocol"; lead = `${at} sent a redirect ${shown}. It was not followed, so the key stays with the server it was meant for. Check the server's address.`; }
    else if (status === 404) { kind = "bad-request"; lead = `${at} did not find what was asked for ${shown}. Check the model's name and the server's address.`; }
    else if (status === 413) { kind = "bad-request"; lead = `The request was too large for the model server at ${this.host} ${shown}.`; }
    else { kind = "bad-request"; lead = `${at} did not accept the request ${shown}.`; }
    const wait = retryAfter(headers, Date.now());
    return new ServerError(kind, `${lead}${this.said(detail)}`, status, { detail, type, code, final, ...(wait !== undefined ? { retryAfterMs: wait } : {}) });
  }

  /** An error the server reported inside an answer it had already started, where there is no status to go by. */
  reported(kind: ModelError["kind"], message: string, type = ""): ServerError {
    const at = `The model server at ${this.host}`;
    const lead = kind === "auth" ? `${at} did not accept the key.`
      : kind === "rate" ? `${at} is limiting requests. Wait a little and try again.`
      : kind === "bad-request" ? `${at} did not accept the request.`
      : kind === "unavailable" ? `${at} is busy or not working right now. Try again in a moment.`
      : `${at} reported an error it did not explain.`;
    const detail = clip(this.safe(message), KEPT);
    return new ServerError(kind, `${lead}${this.said(detail)}`, undefined, { detail, type: this.safe(type).slice(0, 80) });
  }

  /**
   * Sends one request and hands on the events of the answer as they come. An answer that is one JSON value instead
   * of a stream is handed on as a single event, because some servers answer that way, above all with an error.
   */
  async *events(path: string, headers: Record<string, string>, body: unknown, signal: AbortSignal | undefined): AsyncGenerator<SseEvent, void, undefined> {
    if (signal?.aborted) throw this.aborted();
    const controller = new AbortController();
    let halted: Halt | null = null;
    let giveUp: ((halt: Halt) => void) | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const halt = (why: "aborted" | "idle"): void => {
      halted ??= new Halt(why);
      giveUp?.(halted);
      controller.abort();
    };
    const onAbort = (): void => halt("aborted");
    signal?.addEventListener("abort", onAbort, { once: true });
    // Every wait on the network can be given up, even with a fetch that pays no attention to its signal. The clock
    // for a quiet server runs only during such a wait, never while the caller is busy with what it was handed.
    const wait = async <T>(work: Promise<T>): Promise<T> => {
      timer = setTimeout(() => halt("idle"), this.idleMs);
      try {
        return await new Promise<T>((resolve, reject) => {
          giveUp = reject;
          work.then(resolve, reject);
          if (halted) reject(halted);
        });
      } finally {
        giveUp = null;
        clearTimeout(timer);
      }
    };
    const broken = (error: unknown, during: "start" | "answer"): ModelError => {
      if (signal?.aborted || (error instanceof Halt && error.why === "aborted")) return this.aborted();
      if (error instanceof Halt) return new ModelError("network", `The model server at ${this.host} stopped answering: nothing came for ${this.idleMs / 1000} seconds.`);
      if (during === "start") return new ModelError("network", `Could not reach the model server at ${this.host}${causeCode(error)}. Check that it is running and that the address is right.`);
      return new ModelError("network", `The connection to the model server at ${this.host} broke off before the answer was complete${causeCode(error)}.`);
    };

    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    try {
      let response: Response;
      try {
        response = await wait(this.fetcher(`${this.base}${path}`, {
          method: "POST",
          headers: { accept: "text/event-stream, application/json", ...headers },
          body: JSON.stringify(body),
          redirect: "manual",
          signal: controller.signal,
        }));
      } catch (error) { throw broken(error, "start"); }

      const status = response.status;
      if (response.type === "opaqueredirect" || (status >= 300 && status < 400)) throw this.failure(status >= 300 && status < 400 ? status : 302, "", response.headers);
      reader = response.body?.getReader();
      const read = async (): Promise<Uint8Array | null> => {
        if (!reader) return null;
        const step = await wait(reader.read());
        return step.done ? null : step.value;
      };

      if (status < 200 || status >= 300) {
        let text = "";
        try { text = await whole(read, ERROR_BYTES, true); } catch (error) { if (error instanceof Halt) throw broken(error, "answer"); }
        throw this.failure(status, text, response.headers);
      }
      if (!reader) throw this.protocol("sent an empty answer.");

      const parser = new SseParser();
      let streaming = false;
      for (;;) {
        let bytes: Uint8Array | null;
        try { bytes = await read(); } catch (error) { throw broken(error, "answer"); }
        if (bytes === null) break;
        if (!streaming) {
          const first = firstByte(bytes);
          if (first === 0x7b) {
            // "{" opens a JSON value. No line of an event stream starts that way.
            let text: string;
            try { text = await whole(read, WHOLE_BYTES, false, bytes); }
            catch (error) { throw error instanceof ModelError ? error : broken(error, "answer"); }
            yield { event: "message", data: text };
            return;
          }
          if (first !== -1) streaming = true;
        }
        for (const event of parser.push(bytes)) yield event;
      }
      for (const event of parser.end()) yield event;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      if (reader) reader.cancel().catch(() => {});
      controller.abort();
    }
  }

  /**
   * Runs `once` and hands its chunks on. When it fails because the server was busy or could not be reached, and
   * nothing has been handed on yet, it is run again after a wait: a little longer each time, or as long as the
   * server asked for.
   */
  async *retrying(signal: AbortSignal | undefined, once: () => AsyncGenerator<ChatChunk, void, undefined>): AsyncGenerator<ChatChunk, void, undefined> {
    for (let tries = 0; ; tries++) {
      let handedOn = false;
      try {
        for await (const chunk of once()) {
          handedOn = true;
          yield chunk;
        }
        return;
      } catch (error) {
        const failure = error instanceof ModelError ? error : this.protocol(`sent an answer that could not be read. ${clip(this.safe(error instanceof Error ? error.message : String(error)), SHOWN)}`);
        if (signal?.aborted && failure.kind !== "aborted") throw this.aborted();
        const hopeless = failure instanceof ServerError && failure.final;
        if (handedOn || hopeless || tries >= this.maxRetries || !RETRIED.has(failure.kind)) throw failure;
        const asked = failure instanceof ServerError ? failure.retryAfterMs : undefined;
        const top = Math.min(BACKOFF_CAP, BACKOFF_BASE * 2 ** tries);
        await this.pause(asked !== undefined ? Math.min(RETRY_AFTER_CAP, asked) : top / 2 + Math.random() * (top / 2), signal);
      }
    }
  }

  /** Waits, and stops waiting at once when the caller gives up. */
  private pause(ms: number, signal: AbortSignal | undefined): Promise<void> {
    if (signal?.aborted) return Promise.reject(this.aborted());
    return new Promise<void>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const onAbort = (): void => { clearTimeout(timer); reject(this.aborted()); };
      const done = (): void => { signal?.removeEventListener("abort", onAbort); resolve(); };
      signal?.addEventListener("abort", onAbort, { once: true });
      if (this.sleep) this.sleep(ms).then(done, (error: unknown) => { signal?.removeEventListener("abort", onAbort); reject(error); });
      else timer = setTimeout(done, ms);
    });
  }
}

/** The first byte that is not white space or a byte-order mark, or -1 when there is none yet. */
function firstByte(bytes: Uint8Array): number {
  for (const b of bytes) if (b !== 9 && b !== 10 && b !== 13 && b !== 32 && b !== 0xef && b !== 0xbb && b !== 0xbf) return b;
  return -1;
}

/** Reads the rest of a body as text, up to a limit. Past the limit the text is cut, or the answer is refused. */
async function whole(next: () => Promise<Uint8Array | null>, limit: number, cut: boolean, first?: Uint8Array): Promise<string> {
  const decoder = new TextDecoder("utf-8");
  let text = "", size = 0;
  for (let bytes = first ?? await next(); bytes !== null; bytes = await next()) {
    size += bytes.length;
    if (size > limit) {
      if (cut) break;
      throw new ModelError("protocol", "The model server sent one answer that is too large to read.");
    }
    text += decoder.decode(bytes, { stream: true });
  }
  return text + decoder.decode();
}
