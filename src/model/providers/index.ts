// The real model connections. Everything else in the system holds a ModelProvider and never learns which of these
// it is, or that there is a network behind it.

import type { ProviderConfig } from "../config.ts";
import type { ModelProvider } from "../types.ts";
import { AnthropicProvider } from "./anthropic.ts";
import { OpenAiCompatibleProvider } from "./openai.ts";

/** The connection for a configuration. Throws a plain Error when the address is not one a key may be sent to. */
export function createProvider(config: ProviderConfig): ModelProvider {
  if (config.kind === "anthropic") return new AnthropicProvider(config);
  if (config.kind === "openai-compatible") return new OpenAiCompatibleProvider(config);
  throw new Error(`unknown kind of model server: ${String((config as { kind?: unknown }).kind)}`);
}
