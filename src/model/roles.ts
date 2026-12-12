// A structured question to a model: a schema for the answer, a check, one chance to repair, and an honest failure.
// Callers always have a way to go on without the model, so a failure here costs quality, never correctness.

import { collect, type JsonSchema, type ModelProvider } from "./types.ts";
import { findJson, validate } from "./schema.ts";

export type Structured<T> = { ok: true; value: T; attempts: number } | { ok: false; errors: string[]; attempts: number };

export async function structured<T>(provider: ModelProvider, ask: { system: string; user: string; schema: JsonSchema; maxTokens?: number; signal?: AbortSignal }): Promise<Structured<T>> {
  const messages: { role: "system" | "user" | "assistant"; content: string }[] = [
    { role: "system", content: `${ask.system}\n\nReply with one JSON value and nothing else. It must match this schema:\n${JSON.stringify(ask.schema)}` },
    { role: "user", content: ask.user },
  ];
  let errors: string[] = [];
  for (let attempt = 1; attempt <= 2; attempt++) {
    const reply = await collect(provider.chat({ messages, json: true, temperature: 0, maxTokens: ask.maxTokens ?? 800, ...(ask.signal ? { signal: ask.signal } : {}) }));
    const value = findJson(reply.text);
    errors = value === undefined ? ["the reply held no JSON value"] : validate(ask.schema, value);
    if (errors.length === 0) return { ok: true, value: value as T, attempts: attempt };
    messages.push({ role: "assistant", content: reply.text }, { role: "user", content: `That did not match: ${errors.slice(0, 6).join("; ")}. Send the corrected JSON value only.` });
  }
  return { ok: false, errors, attempts: 2 };
}
