// JSON-RPC 2.0 and the part of the Model Context Protocol that Morph Hunter speaks, as plain data and small
// functions. Both sides use this file: the server that offers the kernel's tools to another agent, and the client
// that talks to tool servers the person configured. Nothing here opens or starts anything.
//
// The transport is stdio: one JSON message per line, in UTF-8. A message is never spread over several lines.

/** The protocol versions understood here, newest first. */
export const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"] as const;
export const LATEST_PROTOCOL: string = PROTOCOL_VERSIONS[0];

/** The version to answer a client with: its own when it is one we know, otherwise our newest. */
export function negotiate(asked: string): string {
  return (PROTOCOL_VERSIONS as readonly string[]).includes(asked) ? asked : LATEST_PROTOCOL;
}

export const PARSE_ERROR = -32700;
export const INVALID_REQUEST = -32600;
export const METHOD_NOT_FOUND = -32601;
export const INVALID_PARAMS = -32602;
export const INTERNAL_ERROR = -32603;
/** A request that came before `initialize`. The protocol names no code for it; this one is in common use. */
export const NOT_INITIALIZED = -32002;

export type RpcId = string | number;
export type RpcError = { code: number; message: string; data?: unknown };
export type RpcResponse =
  | { jsonrpc: "2.0"; id: RpcId | null; result: unknown }
  | { jsonrpc: "2.0"; id: RpcId | null; error: RpcError };

export const answer = (id: RpcId, result: unknown): RpcResponse => ({ jsonrpc: "2.0", id, result });
export const refuse = (id: RpcId | null, code: number, message: string): RpcResponse => ({ jsonrpc: "2.0", id, error: { code, message } });

export type Incoming =
  /** `params` is null when something was sent as params that is not an object. */
  | { kind: "request"; id: RpcId; method: string; params: Record<string, unknown> | null }
  | { kind: "notification"; method: string; params: Record<string, unknown> | null }
  | { kind: "response"; id: RpcId; result?: unknown; error?: RpcError }
  | { kind: "invalid"; id: RpcId | null; reason: string };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is RpcId => typeof v === "string" || (typeof v === "number" && Number.isFinite(v));

/** What one parsed message is. Anything that is not a request, a notification or a response is invalid. */
export function classify(message: unknown): Incoming {
  if (Array.isArray(message)) return { kind: "invalid", id: null, reason: "Batches are not supported. Send one message per line." };
  if (!isObject(message)) return { kind: "invalid", id: null, reason: "A message must be one JSON object." };
  const hasId = "id" in message;
  const id = isId(message.id) ? message.id : null;
  if (message.jsonrpc !== "2.0") return { kind: "invalid", id, reason: "A message must say \"jsonrpc\": \"2.0\"." };
  if (hasId && id === null) return { kind: "invalid", id: null, reason: "An id must be a string or a number." };
  if (typeof message.method === "string") {
    const params = message.params === undefined ? {} : isObject(message.params) ? message.params : null;
    return id === null ? { kind: "notification", method: message.method, params } : { kind: "request", id, method: message.method, params };
  }
  if ("method" in message) return { kind: "invalid", id, reason: "A method must be a string." };
  if (id !== null && ("result" in message || "error" in message)) {
    const e = message.error;
    if (!("error" in message)) return { kind: "response", id, result: message.result };
    if (isObject(e) && typeof e.code === "number" && typeof e.message === "string") return { kind: "response", id, error: { code: e.code, message: e.message, ...("data" in e ? { data: e.data } : {}) } };
    return { kind: "response", id, error: { code: INTERNAL_ERROR, message: "an error with no readable message" } };
  }
  return { kind: "invalid", id, reason: "A message must name a method." };
}

export type Line = { text: string } | { tooLong: true };

/**
 * Cuts a stream of bytes into lines. A line may arrive in pieces, may end in CR LF, and may be too long: a line
 * over `max` bytes is reported once as too long and its bytes are dropped, so one bad sender cannot fill memory.
 */
export class LineSplitter {
  private parts: Buffer[] = [];
  private size = 0;
  /** True while the rest of a line that was too long is being thrown away. */
  private skipping = false;
  private readonly max: number;

  constructor(max: number) { this.max = max; }

  push(chunk: Buffer | string): Line[] {
    const buf = typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk;
    const out: Line[] = [];
    let start = 0;
    for (;;) {
      const end = buf.indexOf(0x0a, start);
      if (end === -1) break;
      const piece = buf.subarray(start, end);
      start = end + 1;
      if (this.skipping) { this.skipping = false; continue; }
      if (this.size + piece.length > this.max) { this.drop(); out.push({ tooLong: true }); continue; }
      out.push({ text: this.take(piece) });
    }
    const rest = buf.subarray(start);
    if (rest.length > 0 && !this.skipping) {
      if (this.size + rest.length > this.max) { this.drop(); this.skipping = true; out.push({ tooLong: true }); }
      else { this.parts.push(Buffer.from(rest)); this.size += rest.length; }
    }
    return out;
  }

  /** What is left when the input ends without a last line break. */
  end(): Line[] {
    if (this.skipping || this.size === 0) { this.drop(); this.skipping = false; return []; }
    return [{ text: this.take(Buffer.alloc(0)) }];
  }

  private drop(): void { this.parts = []; this.size = 0; }

  private take(last: Buffer): string {
    const whole = this.parts.length === 0 ? last : Buffer.concat([...this.parts, last]);
    this.drop();
    let text = whole.toString("utf8");
    if (text.endsWith("\r")) text = text.slice(0, -1);
    // A byte order mark at the start of a line is not part of the message.
    return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  }
}
