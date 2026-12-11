// `hunter serve`: the workspace in a browser, on this machine only.

import path from "node:path";
import { fileURLToPath } from "node:url";
import { openAgent, type Args } from "../cli/main.ts";
import { startServer } from "./app.ts";

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../web");

export async function serve(args: Args): Promise<void> {
  const flags = args.flags;
  const port = typeof flags.port === "string" ? Number(flags.port) : 4319;
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("--port is a number from 0 to 65535");
  const { session, agent, sources, caution } = await openAgent(flags);
  let running;
  try {
    running = await startServer({
      session, agent, webDir: WEB, port,
      workspace: flags.memory ? "(not kept)" : typeof flags.workspace === "string" ? flags.workspace : "default",
      demo: flags.demo === true, ...(caution ? { caution } : {}), sources: sources.map((s) => s.name),
    });
  } catch (e) {
    session.close();
    if ((e as NodeJS.ErrnoException).code === "EADDRINUSE") throw new Error(`port ${port} is in use on this machine. Try --port with another number, or --port 0 for any free one.`);
    throw e;
  }
  const out = (text: string): void => { process.stdout.write(text + "\n"); };
  out("Morph Hunter is running on this machine only.");
  out("");
  // The token is in the part of the address a browser never sends anywhere. The page keeps it for the tab and removes it from the address.
  out(`  ${running.url}#token=${running.token}`);
  out("");
  out("Open that address in a browser on this machine. It works until this program stops; a new start makes a new address.");
  out(agent.provider ? `Language model: ${agent.provider.model} (${agent.provider.local ? "on this machine or your network" : "a cloud service: what you type is sent to it"}).` : "No language model is set up, so it works by its fixed rules alone.");
  if (caution) out(caution);
  else if (sources.length === 0) out("No sources are connected, so nothing can be checked against the world yet. Use --demo or --corpus <dir>.");
  out("Press Ctrl+C to stop.");

  await new Promise<void>((resolve) => {
    const stop = (): void => { resolve(); };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  });
  await running.close();
  session.close();
}
