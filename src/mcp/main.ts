// `hunter mcp`: Morph Hunter as a tool server for another agent, on standard input and output.
//
// Standard output carries protocol messages and nothing else. Everything meant for a person goes to standard error.

import type { Args } from "../cli/main.ts";
import { sourcesFrom, workspaceDir } from "../cli/main.ts";
import { Session } from "../session/session.ts";
import { McpServer, serveStdio } from "./server.ts";
import { packageVersion } from "./version.ts";

export async function serveMcp(args: Args): Promise<void> {
  // Another agent's calls do not start requests to the web: the tools here say that they do not, and they keep to it.
  const { sources, caution, webSkipped } = sourcesFrom(args.flags, { web: false });
  if (webSkipped) process.stderr.write("morph-hunter mcp: a search service is set up, but it is not used here. Calls from another agent do not search the web; use --demo or --corpus <dir> for sources.\n");
  // The same session the other commands open, with no model. What arrives is marked as having come this way.
  const session = new Session({ dir: args.flags.memory ? null : workspaceDir(args.flags), sources, caution, via: "mcp", learn: !args.flags["no-learn"] });
  const server = new McpServer({
    session,
    version: packageVersion(),
    onError: (e) => { process.stderr.write(`morph-hunter mcp: ${e instanceof Error ? e.stack ?? e.message : String(e)}\n`); },
  });
  if (process.stdin.isTTY) {
    process.stderr.write("Morph Hunter is serving the Model Context Protocol here, one JSON message per line. It is meant to be started by another program. Press Ctrl+C to stop.\n");
  }
  // A signal stops the reading. A call that is running finishes first, so the workspace is left whole.
  const stop = (): void => { process.stdin.destroy(); };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  try {
    await serveStdio(server, process.stdin, process.stdout);
  } finally {
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
    session.close();
  }
}
