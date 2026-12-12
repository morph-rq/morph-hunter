// The connection to any server that speaks the chat-completions API: the large hosted ones and the ones that run
// on a person's own machine (Ollama, llama.cpp, LM Studio, vLLM). These servers agree on the outline and differ in
// the details, so the connection starts with the full request and learns from a refusal what this one server does
// not take. What it learns is kept for the life of this object and nowhere else.

import type { ProviderConfig } from "../config.ts";
import type { ChatChunk, ChatMessage, ChatRequest, ModelProvider, ToolSpec, Usage } from "../types.ts";
import { callId, isRecord, toCall } from "./calls.ts";
import { ServerError, Transport } from "./http.ts";
import { TagScanner } from "./tags.ts";
import type { Piece } from "./tags.ts";
import { CALL_TAG, readCall, textMessages } from "./text-tools.ts";

type Chunks = AsyncGenerator<ChatChunk, void, undefined>;

/** One request as it was sent, with what it carried, so a refusal can be read against it. */
type Sent = {
  body: Record<string, unknown>;
  /** Tools were sent the server's own way. */
  tools: boolean;
  /** Tools were written into the prompt, so calls come back as marked text. */
  text: boolean;
  json: boolean;
  usage: boolean;
  temperature: boolean;
  limit: "max_tokens" | "max_completion_tokens" | null;
};

/** A tool call as its pieces arrive. */
type Slot = { id: string; name: string; args: string };

/** A refusal reads as "this server has no tool calling" when it names tools and says they are not taken. */
function refusesTools(said: string): boolean {
  return /\btools?\b|tool[ _-]?(?:use|call|choice)|\bfunctions?\b|function[ _-]?call/.test(said)
    && /not support|unsupported|n't support|not (?:allowed|available|enabled|permitted|implemented)|unrecogni[sz]ed|unknown (?:field|parameter|argument|key)|unexpected (?:field|parameter|argument|keyword)|extra (?:fields|inputs|parameters)|requires|no endpoints/.test(said);
}

function nativeMessages(messages: ChatMessage[]): Record<string, unknown>[] {
  const system: string[] = [];
  const out: Record<string, unknown>[] = [];
  for (const m of messages) {
    if (m.role === "system") { if (m.content.trim() !== "") system.push(m.content); }
    else if (m.role === "user") out.push({ role: "user", content: m.content });
    else if (m.role === "tool") out.push({ role: "tool", tool_call_id: m.toolCallId, content: m.content });
    else if (m.toolCalls && m.toolCalls.length > 0) {
      out.push({ role: "assistant", content: m.content, tool_calls: m.toolCalls.map((call) => ({ id: call.id, type: "function", function: { name: call.name, arguments: JSON.stringify(call.arguments) } })) });
    } else out.push({ role: "assistant", content: m.content });
  }
  return system.length > 0 ? [{ role: "system", content: system.join("\n\n") }, ...out] : out;
}

function readUsage(value: unknown): Usage | undefined {
  if (!isRecord(value)) return undefined;
  const input = value.prompt_tokens, output = value.completion_tokens;
  if (typeof input !== "number" && typeof output !== "number") return undefined;
  return { input: typeof input === "number" ? input : 0, output: typeof output === "number" ? output : 0 };
}

/** The text of one piece of an answer. Most servers send a string, a few send a list of parts. */
function contentText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  let text = "";
  for (const part of content) if (isRecord(part) && typeof part.text === "string" && (part.type === undefined || part.type === "text")) text += part.text;
  return text;
}

export class OpenAiCompatibleProvider implements ModelProvider {
  readonly id = "openai-compatible";
  readonly model: string;
  readonly local: boolean;
  private readonly transport: Transport;
  private readonly nativeOnly: boolean;
  private readonly askedForText: boolean;
  // What this server takes. Each starts as the usual way and changes at most once, after the server refused it.
  private textTools: boolean;
  private usageOption = true;
  private jsonMode = true;
  private temperature = true;
  private limitName: "max_tokens" | "max_completion_tokens" = "max_tokens";

  constructor(config: ProviderConfig) {
    this.transport = new Transport(config);
    this.model = config.model;
    this.local = this.transport.local;
    this.textTools = config.tools === "text";
    this.askedForText = config.tools === "text";
    this.nativeOnly = config.tools === "native";
  }

  chat(request: ChatRequest): AsyncIterable<ChatChunk> {
    return this.transport.retrying(request.signal, () => this.once(request));
  }

  adapted(): string[] {
    const out: string[] = [];
    if (this.textTools) out.push(this.askedForText ? "tools are described in the prompt and calls are read from the reply's text, as set" : "it refused the tools parameter, so tools are described in the prompt and calls are read from the reply's text");
    if (!this.jsonMode) out.push("it has no JSON mode, so the shape is asked for in the prompt alone");
    if (!this.usageOption) out.push("it does not report token use while streaming");
    if (!this.temperature) out.push("it takes no temperature, so none is sent");
    if (this.limitName === "max_completion_tokens") out.push("it takes the reply's length limit as max_completion_tokens");
    return out;
  }

  /** One answer. A refusal that shows what this server does not take is followed at once by a request without it. */
  private async *once(request: ChatRequest): Chunks {
    // A refusal of a request for JSON often names no cause. One request without the JSON mode shows whether that was it.
    let withoutJson = false;
    for (let changes = 0; ; changes++) {
      const sent = this.build(request, withoutJson);
      let handedOn = false;
      try {
        for await (const chunk of this.answer(sent, request.signal)) {
          handedOn = true;
          yield chunk;
        }
        if (withoutJson) this.jsonMode = false;
        return;
      } catch (error) {
        if (handedOn || changes >= 6 || !(error instanceof ServerError)) throw error;
        if (this.learn(error, sent)) continue;
        if (sent.json && (error.status === 400 || error.status === 422)) { withoutJson = true; continue; }
        throw error;
      }
    }
  }

  /** Reads a refusal against the request it answers. True when something was learned and the request is worth sending again. */
  private learn(error: ServerError, sent: Sent): boolean {
    const status = error.status ?? 0, said = error.detail.toLowerCase();
    const refused = status === 400 || status === 422;
    if (refused && sent.usage && /stream_options|include_usage/.test(said)) { this.usageOption = false; return true; }
    // Servers answer "no tools here" in many ways, some of them with a status that means the server itself failed.
    if (sent.tools && !this.nativeOnly && [400, 404, 422, 500, 501].includes(status) && refusesTools(said)) { this.textTools = true; return true; }
    if (refused && sent.json && /response_format|json_object|json mode/.test(said)) { this.jsonMode = false; return true; }
    if (refused && sent.limit === "max_tokens" && /max_completion_tokens/.test(said)) { this.limitName = "max_completion_tokens"; return true; }
    if (refused && sent.temperature && /temperature/.test(said)) { this.temperature = false; return true; }
    return false;
  }

  private build(request: ChatRequest, withoutJson: boolean): Sent {
    const tools: ToolSpec[] | undefined = request.tools && request.tools.length > 0 ? request.tools : undefined;
    const text = this.textTools;
    const body: Record<string, unknown> = {
      model: this.model,
      messages: text ? textMessages(request.messages, tools) : nativeMessages(request.messages),
      stream: true,
    };
    const sent: Sent = { body, tools: false, text, json: false, usage: false, temperature: false, limit: null };
    if (this.usageOption) { body.stream_options = { include_usage: true }; sent.usage = true; }
    if (tools && !text) {
      body.tools = tools.map((tool) => ({ type: "function", function: { name: tool.name, description: tool.description, parameters: tool.parameters } }));
      sent.tools = true;
    }
    if (request.json && this.jsonMode && !withoutJson) { body.response_format = { type: "json_object" }; sent.json = true; }
    if (request.maxTokens !== undefined) { body[this.limitName] = request.maxTokens; sent.limit = this.limitName; }
    if (request.temperature !== undefined && this.temperature) { body.temperature = request.temperature; sent.temperature = true; }
    return sent;
  }

  /** Sends the request and turns the stream into text and whole calls. */
  private async *answer(sent: Sent, signal: AbortSignal | undefined): Chunks {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (this.transport.keyed) headers.authorization = this.transport.secret("Bearer ");

    // The model's reasoning is cut out of the text. Calls written as marked text are read whenever tools were
    // offered: that is how they come in the text way, and some local servers leave them in the text in their own way too.
    const marked = sent.text || sent.tools;
    const scanner = new TagScanner(marked ? [{ name: "think", keep: false }, { name: CALL_TAG, keep: true }] : [{ name: "think", keep: false }]);
    const slots: Slot[] = [];
    const byIndex = new Map<number, Slot>();
    let written = 0, finish = "", done = false, usage: Usage | undefined, single: Slot | null = null;

    const hand = function* (pieces: Piece[]): Generator<ChatChunk, void, undefined> {
      for (const piece of pieces) {
        if (piece.type === "text") yield { type: "text", text: piece.text };
        else { written++; yield { type: "tool_call", call: readCall(piece.body) }; }
      }
    };
    const fill = (slot: Slot, fn: unknown): void => {
      if (!isRecord(fn)) return;
      // A name comes once, or again in every piece, or now and then in parts.
      if (typeof fn.name === "string" && fn.name !== slot.name) slot.name += fn.name;
      if (typeof fn.arguments === "string") slot.args += fn.arguments;
      else if (isRecord(fn.arguments)) slot.args += JSON.stringify(fn.arguments);
    };
    const slotFor = (piece: Record<string, unknown>): Slot => {
      const id = typeof piece.id === "string" ? piece.id : "";
      const index = typeof piece.index === "number" ? piece.index : null;
      let slot: Slot | undefined;
      if (index !== null) {
        slot = byIndex.get(index);
        // A new id in a place already taken is a new call: some servers number every call zero.
        if (slot && id !== "" && slot.id !== "" && slot.id !== id) slot = undefined;
      } else if (id !== "") slot = slots.find((s) => s.id === id);
      else if (!isRecord(piece.function) || typeof piece.function.name !== "string" || piece.function.name === "") slot = slots[slots.length - 1];
      if (!slot) {
        slot = { id: "", name: "", args: "" };
        slots.push(slot);
      }
      if (index !== null) byIndex.set(index, slot);
      return slot;
    };

    for await (const event of this.transport.events("/chat/completions", headers, sent.body, signal)) {
      const data = event.data.trim();
      if (data === "[DONE]") { done = true; break; }
      if (data === "") continue;
      let value: unknown;
      try { value = JSON.parse(data); } catch { throw this.transport.protocol("sent a part of its answer that is not JSON."); }
      if (!isRecord(value)) throw this.transport.protocol("sent a part of its answer in a form that was not expected.");
      if (value.error !== undefined && value.error !== null && value.error !== "") throw this.reported(value);
      usage = readUsage(value.usage) ?? usage;
      const choice: unknown = Array.isArray(value.choices) ? value.choices[0] : undefined;
      if (!isRecord(choice)) continue;
      // A server that answers all at once puts under "message" what a stream puts under "delta".
      const delta = isRecord(choice.delta) ? choice.delta : isRecord(choice.message) ? choice.message : null;
      if (delta) {
        const text = contentText(delta.content);
        if (text !== "") yield* hand(scanner.push(text));
        if (Array.isArray(delta.tool_calls)) {
          for (const piece of delta.tool_calls) {
            if (!isRecord(piece)) continue;
            const slot = slotFor(piece);
            if (typeof piece.id === "string" && slot.id === "") slot.id = piece.id;
            fill(slot, piece.function);
          }
        }
        // The older form: one call an answer, with no id and no place.
        if (isRecord(delta.function_call)) {
          if (!single) { single = { id: "", name: "", args: "" }; slots.push(single); }
          fill(single, delta.function_call);
        }
      }
      if (typeof choice.finish_reason === "string" && choice.finish_reason !== "") finish = choice.finish_reason;
    }
    if (!done && finish === "") throw this.transport.protocol("ended its answer before it was complete.");

    yield* hand(scanner.end());
    for (const slot of slots) yield { type: "tool_call", call: toCall(slot.id || callId(), slot.name || "unknown", slot.args) };
    const stop = finish === "length" ? "length" : finish === "tool_calls" || finish === "function_call" || slots.length + written > 0 ? "tool_calls" : "end";
    yield { type: "done", stop, ...(usage ? { usage } : {}) };
  }

  /** An error a server put inside an answer that began as a success. */
  private reported(value: Record<string, unknown>): ServerError {
    const error = value.error;
    const code = isRecord(error) ? Number(error.code ?? error.status) : NaN;
    if (Number.isInteger(code) && code >= 400 && code <= 599) return this.transport.failure(code, JSON.stringify(value), new Headers());
    const message = isRecord(error) ? (typeof error.message === "string" ? error.message : JSON.stringify(error)) : String(error);
    return this.transport.reported("unavailable", message, isRecord(error) && typeof error.type === "string" ? error.type : "");
  }
}
