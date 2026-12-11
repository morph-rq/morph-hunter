// The version Morph Hunter gives when it introduces itself to another program, read from package.json.

import fs from "node:fs";
import { fileURLToPath } from "node:url";

export function packageVersion(): string {
  try {
    const pkg = JSON.parse(fs.readFileSync(fileURLToPath(new URL("../../package.json", import.meta.url)), "utf8")) as { version?: unknown };
    return typeof pkg.version === "string" ? pkg.version : "0.0.0";
  } catch {
    return "0.0.0";
  }
}
