// What Morph Hunter needs from a language model, and nothing else. Every provider (a cloud API, a server on this
// machine, a script in a test) is this one interface, so the rest of the system never knows which it talks to.
//
// A model here reads language and chooses among tools. It is never the source of a figure: numbers come from
// the kernel's tools, and what a model writes is checked against them before a person sees it.

/** The part of JSON Schema that tool parameters and structured replies use. */
export type JsonSchema = {
  type?: "object" | "array" | "string" | "number" | "integer" | "boolean" | "null";
  description?: string;
  enum?: readonly (string | number | boolean | null)[];
  properties?: Record<string, JsonSchema>;
  required?: readonly string[];
  additionalProperties?: boolean;
  items?: JsonSchema;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  maxItems?: number;
};

export type ToolSpec = { name: string; description: string; parameters: JsonSchema };

export type ToolCall = {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  /** Set when what the model sent as arguments was not a JSON object: the text as sent. The call is not run. */
  invalid?: string;
};

export type ChatMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: ToolCall[] }
  | { role: "tool"; toolCallId: string; name: string; content: string };

export type ChatRequest = {
  messages: ChatMessage[];
  tools?: ToolSpec[];
  /** Ask for a reply that is one JSON value. A provider without such a mode leaves it to the prompt. */
  json?: boolean;
  maxTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
};

export type Usage = { input: number; output: number };

export type ChatChunk =
  | { type: "text"; text: string }
  /** A whole call: a provider assembles the pieces a server streams before it yields one. */
  | { type: "tool_call"; call: ToolCall }
  | { type: "done"; stop: "end" | "tool_calls" | "length"; usage?: Usage };

export interface ModelProvider {
  /** Which kind of server: "openai-compatible", "anthropic", "scripted". */
  readonly id: string;
  readonly model: string;
  /** True when the server runs on this machine, so nothing said to it leaves. */
  readonly local: boolean;
  /** Text and calls as they arrive, ending with exactly one "done". Failures are thrown as ModelError. */
  chat(request: ChatRequest): AsyncIterable<ChatChunk>;
  /**
   * What this server has shown, so far, that it does not take, and what is done instead: one short phrase each.
   * Empty when everything was taken the usual way. For telling the person, never for deciding anything.
   */
  adapted?(): string[];
}

export class ModelError extends Error {
  readonly kind: "auth" | "rate" | "unavailable" | "bad-request" | "network" | "aborted" | "protocol";
  readonly status?: number;
  constructor(kind: ModelError["kind"], message: string, status?: number) {
    super(message);
    this.name = "ModelError";
    this.kind = kind;
    if (status !== undefined) this.status = status;
  }
}

/** The whole reply of one request, collected. */
export async function collect(stream: AsyncIterable<ChatChunk>, onText?: (text: string) => void): Promise<{ text: string; calls: ToolCall[]; stop: "end" | "tool_calls" | "length"; usage?: Usage }> {
  let text = "", stop: "end" | "tool_calls" | "length" = "end", usage: Usage | undefined;
  const calls: ToolCall[] = [];
  for await (const chunk of stream) {
    if (chunk.type === "text") { text += chunk.text; onText?.(chunk.text); }
    else if (chunk.type === "tool_call") calls.push(chunk.call);
    else { stop = chunk.stop; usage = chunk.usage; }
  }
  return { text, calls, stop, ...(usage ? { usage } : {}) };
}
