// Small things every model connection needs when it turns what a server sent into a tool call.

import { randomBytes } from "node:crypto";
import type { ToolCall } from "../types.ts";

/** How much of a call that could not be read is kept, so the harness can show the model what it wrote. */
export const RAW_LIMIT = 2000;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

/**
 * A call from its name and the arguments as the model wrote them. Arguments that are not one JSON object make the
 * call invalid: it is still handed on, with what was written, so the harness can tell the model instead of failing.
 */
export function toCall(id: string, name: string, raw: string): ToolCall {
  const text = raw.trim();
  if (text === "") return { id, name, arguments: {} };
  try {
    const value: unknown = JSON.parse(text);
    if (isRecord(value)) return { id, name, arguments: value };
  } catch { /* Not JSON: invalid, below. */ }
  return { id, name, arguments: {}, invalid: clip(raw, RAW_LIMIT) };
}

/** An id for a call whose server gave none. */
export function callId(): string {
  return `call_${randomBytes(9).toString("hex")}`;
}
