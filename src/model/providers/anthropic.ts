// The connection to the Anthropic Messages API, over plain HTTP with no library in between.
//
// The API wants what the rest of the system does not promise: turns that alternate between the person and the
// model, tool results inside the person's turn, and no tool traffic at all in a request that offers no tools. The
// conversation is reshaped here to fit, and nothing outside this file needs to know.

import type { ProviderConfig } from "../config.ts";
import { ModelError } from "../types.ts";
import type { ChatChunk, ChatMessage, ChatRequest, ModelProvider, ToolCall, Usage } from "../types.ts";
import { RAW_LIMIT, clip, isRecord, toCall } from "./calls.ts";
import { ServerError, Transport } from "./http.ts";
import { resultText } from "./text-tools.ts";

type Chunks = AsyncGenerator<ChatChunk, void, undefined>;
type Block = Record<string, unknown>;
type Turn = { role: "user" | "assistant"; content: Block[] };

const VERSION = "2023-06-01";
const DEFAULT_LIMIT = 4096;

/** A part of the answer as it arrives. Only tool calls are kept: text is handed on at once. */
type Part = { tool: boolean; id: string; name: string; json: string; given: unknown; closed: boolean };

/** The API takes letters, digits, "_" and "-" in the id of a call. An id made elsewhere is brought into that form. */
function callIdFor(id: string): string {
  return id.replace(/[^A-Za-z0-9_-]/g, "_") || "call";
}

function number(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/**
 * The conversation as the API takes it. With `blocks` false the request offers no tools, and the API then refuses
 * tool calls and results in the history, so they are written out as plain text instead.
 */
function shape(messages: ChatMessage[], blocks: boolean): { system: string; turns: Turn[] } {
  const system: string[] = [];
  const turns: Turn[] = [];
  const add = (role: "user" | "assistant", block: Block): void => {
    const last = turns[turns.length - 1];
    if (last && last.role === role) last.content.push(block);
    else turns.push({ role, content: [block] });
  };
  const text = (role: "user" | "assistant", words: string): void => {
    // The API refuses a text part with nothing in it.
    if (words.trim() !== "") add(role, { type: "text", text: words });
  };
  let asked: ToolCall[] = [], answered = 0;
  for (const m of messages) {
    if (m.role === "system") { if (m.content.trim() !== "") system.push(m.content); continue; }
    if (m.role === "user") { text("user", m.content); continue; }
    if (m.role === "assistant") {
      asked = m.toolCalls ?? [];
      answered = 0;
      text("assistant", m.content);
      for (const call of asked) {
        if (blocks) add("assistant", { type: "tool_use", id: callIdFor(call.id), name: call.name, input: call.arguments });
        else text("assistant", `[Tool call: ${call.name} ${JSON.stringify(call.arguments)}]`);
      }
      continue;
    }
    answered++;
    if (blocks) add("user", { type: "tool_result", tool_use_id: callIdFor(m.toolCallId), content: m.content.trim() === "" ? "(no output)" : m.content });
    else {
      const place = asked.findIndex((call) => call.id === m.toolCallId);
      text("user", resultText(m.name, place >= 0 ? place + 1 : answered, m.content));
    }
  }
  // Results come first in the turn that holds them.
  for (const turn of turns) {
    if (turn.role === "user") turn.content = [...turn.content.filter((b) => b.type === "tool_result"), ...turn.content.filter((b) => b.type !== "tool_result")];
  }
  // The first turn must be the person's, and so must the last: the model is never handed the start of its own answer.
  if (turns.length > 0 && turns[0].role === "assistant") turns.unshift({ role: "user", content: [{ type: "text", text: "(Earlier messages are not shown.)" }] });
  if (turns.length > 0 && turns[turns.length - 1].role === "assistant") turns.push({ role: "user", content: [{ type: "text", text: "(Please go on.)" }] });
  return { system: system.join("\n\n"), turns };
}

export class AnthropicProvider implements ModelProvider {
  readonly id = "anthropic";
  readonly model: string;
  readonly local: boolean;
  private readonly transport: Transport;
  private readonly path: string;
  /** False once this server has shown that it takes no temperature for this model. */
  private temperature = true;

  constructor(config: ProviderConfig) {
    this.transport = new Transport(config);
    this.model = config.model;
    this.local = this.transport.local;
    // The address is the server's, without "/v1". One that was given with it still works.
    this.path = this.transport.base.endsWith("/v1") ? "/messages" : "/v1/messages";
  }

  chat(request: ChatRequest): AsyncIterable<ChatChunk> {
    return this.transport.retrying(request.signal, () => this.once(request));
  }

  adapted(): string[] {
    return this.temperature ? [] : ["it takes no temperature for this model, so none is sent"];
  }

  /**
   * One answer. Newer models refuse a temperature, and the refusal is an ordinary "bad request". So a refused
   * request that carried one is sent once more without it, and if that works the temperature is left out from then on.
   */
  private async *once(request: ChatRequest): Chunks {
    for (let bare = false; ; bare = true) {
      const body = this.build(request, this.temperature && !bare);
      let handedOn = false;
      try {
        for await (const chunk of this.answer(body, request.signal)) {
          handedOn = true;
          yield chunk;
        }
        if (bare) this.temperature = false;
        return;
      } catch (error) {
        if (handedOn || bare || !(error instanceof ServerError) || error.status !== 400 || body.temperature === undefined) throw error;
      }
    }
  }

  private build(request: ChatRequest, withTemperature: boolean): Record<string, unknown> {
    const tools = request.tools && request.tools.length > 0 ? request.tools : undefined;
    const { system, turns } = shape(request.messages, tools !== undefined);
    if (turns.length === 0) throw new ModelError("bad-request", "There is nothing to send to the model: the conversation holds no message from the person.");
    const body: Record<string, unknown> = { model: this.model, max_tokens: request.maxTokens ?? DEFAULT_LIMIT, stream: true };
    if (system !== "") body.system = system;
    body.messages = turns;
    if (tools) body.tools = tools.map((tool) => ({ name: tool.name, description: tool.description, input_schema: { type: "object", ...tool.parameters } }));
    if (request.temperature !== undefined && withTemperature) body.temperature = request.temperature;
    return body;
  }

  /** Sends the request and turns the stream of events into text and whole calls. */
  private async *answer(body: Record<string, unknown>, signal: AbortSignal | undefined): Chunks {
    const headers: Record<string, string> = { "content-type": "application/json", "anthropic-version": VERSION };
    if (this.transport.keyed) headers["x-api-key"] = this.transport.secret();

    const parts = new Map<number, Part>();
    const tools: Part[] = [];
    let latest: Part | null = null;
    let reason = "", ended = false, counted = false, input = 0, output = 0;
    const count = (usage: unknown): void => {
      if (!isRecord(usage)) return;
      // Tokens read from or written to the cache are input too, counted apart by the API.
      if (typeof usage.input_tokens === "number") { input = usage.input_tokens + number(usage.cache_creation_input_tokens) + number(usage.cache_read_input_tokens); counted = true; }
      if (typeof usage.output_tokens === "number") { output = usage.output_tokens; counted = true; }
    };

    for await (const event of this.transport.events(this.path, headers, body, signal)) {
      const data = event.data.trim();
      if (data === "" || data === "[DONE]") continue;
      let value: unknown;
      try { value = JSON.parse(data); } catch { throw this.transport.protocol("sent a part of its answer that is not JSON."); }
      if (!isRecord(value)) throw this.transport.protocol("sent a part of its answer in a form that was not expected.");
      const type = typeof value.type === "string" ? value.type : event.event;
      if (type === "error") throw this.reported(value.error);
      if (type === "message_start") {
        if (isRecord(value.message)) count(value.message.usage);
      } else if (type === "content_block_start") {
        const block = isRecord(value.content_block) ? value.content_block : {};
        const part: Part = { tool: block.type === "tool_use", id: typeof block.id === "string" ? block.id : "", name: typeof block.name === "string" ? block.name : "", json: "", given: block.input, closed: false };
        if (typeof value.index === "number") parts.set(value.index, part);
        latest = part;
        if (part.tool) tools.push(part);
        else if (block.type === "text" && typeof block.text === "string" && block.text !== "") yield { type: "text", text: block.text };
      } else if (type === "content_block_delta") {
        const delta = isRecord(value.delta) ? value.delta : {};
        if (delta.type === "text_delta" && typeof delta.text === "string") {
          if (delta.text !== "") yield { type: "text", text: delta.text };
        } else if (delta.type === "input_json_delta" && typeof delta.partial_json === "string") {
          const part = typeof value.index === "number" ? parts.get(value.index) : latest;
          if (part && part.tool) part.json += delta.partial_json;
        }
        // The model's thinking, and kinds of parts made after this was written, are passed over.
      } else if (type === "content_block_stop") {
        const part = typeof value.index === "number" ? parts.get(value.index) : latest;
        if (part) part.closed = true;
      } else if (type === "message_delta") {
        if (isRecord(value.delta) && typeof value.delta.stop_reason === "string") reason = value.delta.stop_reason;
        count(value.usage);
      } else if (type === "message_stop") {
        ended = true;
        break;
      }
      // "ping" and any other event say nothing about the answer.
    }
    if (!ended && reason === "") throw this.transport.protocol("ended its answer before it was complete.");

    // Calls are held back until the reason for stopping is known, because it decides whether they may be run.
    const cut = reason === "max_tokens" || reason === "model_context_window_exceeded";
    let handed = 0;
    // A refusal's words are passed on as they are. Calls from a refused turn are never run.
    if (reason !== "refusal") {
      for (const part of tools) {
        const id = part.id || `toolu_${handed + 1}`, name = part.name || "unknown";
        // An answer cut off at its limit may have lost the end of its last call, and a call that was never closed
        // surely has. Neither is run.
        const whole = part.closed && !(cut && part === latest);
        const raw = part.json !== "" ? part.json : isRecord(part.given) && Object.keys(part.given).length > 0 ? JSON.stringify(part.given) : "";
        yield { type: "tool_call", call: whole ? toCall(id, name, raw) : { id, name, arguments: {}, invalid: clip(raw === "" ? "(cut off before the arguments)" : raw, RAW_LIMIT) } };
        handed++;
      }
    }
    const usage: Usage | undefined = counted ? { input, output } : undefined;
    yield { type: "done", stop: cut ? "length" : handed > 0 ? "tool_calls" : "end", ...(usage ? { usage } : {}) };
  }

  /** An error the API sent inside a stream. Its type says what kind it is: there is no status to go by. */
  private reported(error: unknown): ServerError {
    const type = isRecord(error) && typeof error.type === "string" ? error.type : "";
    const message = isRecord(error) && typeof error.message === "string" ? error.message : "";
    const kind: ModelError["kind"] =
      type === "rate_limit_error" ? "rate"
      : type === "authentication_error" || type === "permission_error" ? "auth"
      : type === "invalid_request_error" || type === "not_found_error" || type === "request_too_large" || type === "billing_error" ? "bad-request"
      : "unavailable";
    return this.transport.reported(kind, message, type);
  }
}
