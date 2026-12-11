// Checking what a model sent against what was asked for. A model's arguments are a claim, not a fact: nothing is
// run and nothing is stored until they pass.

import type { JsonSchema } from "./types.ts";

const kind = (v: unknown): string => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);

/** Every way `value` fails `schema`, as sentences a model can act on. Empty when it passes. */
export function validate(schema: JsonSchema, value: unknown, at = "the value"): string[] {
  const errors: string[] = [];
  if (schema.enum && !schema.enum.includes(value as never)) {
    errors.push(`${at} must be one of ${schema.enum.map((e) => JSON.stringify(e)).join(", ")}`);
    return errors;
  }
  const t = schema.type;
  if (t) {
    const k = kind(value);
    const ok = t === "integer" ? k === "number" && Number.isInteger(value) : t === "number" ? k === "number" && Number.isFinite(value) : k === t;
    if (!ok) { errors.push(`${at} must be ${t === "object" || t === "array" || t === "integer" ? "an" : "a"} ${t}, not ${k}`); return errors; }
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${at} must be at least ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${at} must be at most ${schema.maximum}`);
  }
  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength) errors.push(`${at} must have at least ${schema.minLength} characters`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength) errors.push(`${at} must have at most ${schema.maxLength} characters`);
  }
  if (Array.isArray(value)) {
    if (schema.maxItems !== undefined && value.length > schema.maxItems) errors.push(`${at} must have at most ${schema.maxItems} items`);
    if (schema.items) value.forEach((v, i) => errors.push(...validate(schema.items!, v, `${at}[${i}]`)));
  }
  if (kind(value) === "object") {
    const o = value as Record<string, unknown>;
    for (const name of schema.required ?? []) if (!(name in o)) errors.push(`${at} is missing "${name}"`);
    for (const [name, v] of Object.entries(o)) {
      const sub = schema.properties?.[name];
      if (sub) errors.push(...validate(sub, v, `${at}.${name}`));
      else if (schema.additionalProperties === false) errors.push(`${at} has "${name}", which is not allowed`);
    }
  }
  return errors;
}

/**
 * The JSON value in a model's reply. Models wrap JSON in prose and code fences; this takes the first value that
 * parses. Returns undefined when there is none.
 */
export function findJson(text: string): unknown {
  const trimmed = text.trim();
  try { return JSON.parse(trimmed); } catch { /* look inside */ }
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenced) { try { return JSON.parse(fenced[1].trim()); } catch { /* look further */ } }
  for (let start = 0; start < trimmed.length; start++) {
    const open = trimmed[start];
    if (open !== "{" && open !== "[") continue;
    let depth = 0, inString = false, escaped = false;
    for (let i = start; i < trimmed.length; i++) {
      const c = trimmed[i];
      if (inString) { if (escaped) escaped = false; else if (c === "\\") escaped = true; else if (c === '"') inString = false; continue; }
      if (c === '"') inString = true;
      else if (c === "{" || c === "[") depth++;
      else if (c === "}" || c === "]") {
        depth--;
        if (depth === 0) { try { return JSON.parse(trimmed.slice(start, i + 1)); } catch { break; } }
      }
    }
  }
  return undefined;
}
