// Which language model to use, if any. Morph Hunter reads only its own settings: the flags it was started with
// and variables that begin MORPH_HUNTER_. It never picks up a key that happens to be in the environment for
// another program, so a model is used only when the person set one up for this.
//
// With nothing set there is no model, and the system runs on its fixed rules alone.

import fs from "node:fs";

export type ProviderKind = "openai-compatible" | "anthropic";

export type ProviderConfig = {
  kind: ProviderKind;
  /** Where the server is, without the path of any one call: "http://127.0.0.1:11434/v1", "https://api.anthropic.com". */
  baseUrl: string;
  model: string;
  apiKey?: string | null;
  /** For tests: the fetch to use, and how to wait. */
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  /** Tries after the first for a busy or unreachable server. Default 3. */
  maxRetries?: number;
  /** Give up when the server sends nothing for this long. Default 60000. */
  idleMs?: number;
  /** How tools are offered: the server's own way, written into the prompt, or the first and then the second if refused. Default "auto". */
  tools?: "native" | "text" | "auto";
};

const KINDS: Record<string, ProviderKind> = {
  "openai-compatible": "openai-compatible", openai: "openai-compatible", local: "openai-compatible", ollama: "openai-compatible",
  lmstudio: "openai-compatible", llamacpp: "openai-compatible", vllm: "openai-compatible", openrouter: "openai-compatible",
  anthropic: "anthropic",
};

/** True for an address on this machine or a private network, where plain http is acceptable and nothing leaves. */
export function isLocalHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h === "::1") return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!m) return /^f[cd][0-9a-f]{2}:/.test(h) || /^fe80:/.test(h);
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
}

/** The model the person configured, or null when none is. Throws when the settings are half given or unsafe. */
export function modelConfig(flags: Record<string, string | true>, env: Record<string, string | undefined>): ProviderConfig | null {
  const flag = (name: string): string | undefined => (typeof flags[name] === "string" ? (flags[name] as string).trim() || undefined : undefined);
  const set = (name: string): string | undefined => env[name]?.trim() || undefined;

  const kindName = flag("provider") ?? set("MORPH_HUNTER_PROVIDER");
  const base = flag("base") ?? set("MORPH_HUNTER_BASE_URL");
  const model = flag("model") ?? set("MORPH_HUNTER_MODEL");
  if (!kindName && !base && !model) return null;

  const kind = KINDS[(kindName ?? "openai-compatible").toLowerCase()];
  if (!kind) throw new Error(`unknown model provider "${kindName}". Use openai-compatible (any server that speaks that API, local ones included) or anthropic.`);
  if (!model) throw new Error("a model server is set but no model: add --model <name> or MORPH_HUNTER_MODEL.");
  const baseUrl = base ?? (kind === "anthropic" ? "https://api.anthropic.com" : undefined);
  if (!baseUrl) throw new Error("a model is set but no server: add --base <address> or MORPH_HUNTER_BASE_URL (for a local server, something like http://127.0.0.1:11434/v1).");

  let url: URL;
  // The address is not repeated: a mistyped one can still carry a name and a password.
  try { url = new URL(baseUrl); } catch { throw new Error("the model server's address is not a web address. It should look like http://127.0.0.1:11434/v1 or https://api.example.com/v1."); }
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLocalHost(url.hostname))) throw new Error("a model server that is not on this machine or a private network must be reached over https.");
  if (url.username || url.password) throw new Error("put the key in MORPH_HUNTER_API_KEY or a key file, not in the address.");

  let apiKey = set("MORPH_HUNTER_API_KEY") ?? null;
  const keyFile = set("MORPH_HUNTER_API_KEY_FILE");
  if (!apiKey && keyFile) {
    try { apiKey = fs.readFileSync(keyFile, "utf8").trim() || null; } catch { throw new Error("the key file named in MORPH_HUNTER_API_KEY_FILE could not be read."); }
  }
  if (kind === "anthropic" && !apiKey) throw new Error("the anthropic provider needs a key in MORPH_HUNTER_API_KEY or in the file named by MORPH_HUNTER_API_KEY_FILE.");

  return { kind, baseUrl: baseUrl.replace(/\/+$/, ""), model, apiKey };
}
