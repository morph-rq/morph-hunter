// A model that says what a script tells it to. Tests use it, and so does anyone who wants to see the harness work
// with no model server at all. It is a real provider: the harness cannot tell it from another.

import type { ChatChunk, ChatRequest, ModelProvider, ToolCall } from "./types.ts";

export type ScriptedReply = string | { text?: string; calls?: { name: string; arguments: Record<string, unknown> }[] };

export class ScriptedProvider implements ModelProvider {
  readonly id = "scripted";
  readonly model = "script";
  readonly local = true;
  /** Every request it was sent, in order. */
  readonly requests: ChatRequest[] = [];
  private readonly script: (request: ChatRequest, n: number) => ScriptedReply;

  /** `script` is a list of replies used in turn, or a function of the request and how many came before it. */
  constructor(script: ScriptedReply[] | ((request: ChatRequest, n: number) => ScriptedReply)) {
    this.script = typeof script === "function" ? script : (_r, n) => {
      if (n >= script.length) throw new Error(`the script has ${script.length} replies and was asked for another`);
      return script[n];
    };
  }

  async *chat(request: ChatRequest): AsyncIterable<ChatChunk> {
    const n = this.requests.length;
    // A copy as it was sent: the caller goes on adding to its own list of messages.
    const sent: ChatRequest = { ...request, messages: request.messages.map((m) => ({ ...m })) };
    this.requests.push(sent);
    const reply = this.script(sent, n);
    const text = typeof reply === "string" ? reply : reply.text ?? "";
    const calls: ToolCall[] = typeof reply === "string" ? [] : (reply.calls ?? []).map((c, i) => ({ id: `call_${n}_${i}`, name: c.name, arguments: c.arguments }));
    // In pieces, as a server would send it.
    for (const piece of text.match(/\S+\s*|\s+/g) ?? []) yield { type: "text", text: piece };
    for (const call of calls) yield { type: "tool_call", call };
    yield { type: "done", stop: calls.length ? "tool_calls" : "end", usage: { input: 0, output: 0 } };
  }
}
