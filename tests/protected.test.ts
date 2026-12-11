// What must not move. These tests pin the permission floor and the boundaries of the kernel. A change that makes
// one of them fail is a change to the system's safety, and belongs in a decision record a person has read, not in
// anything the system learns or a model proposes.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FLOOR, policy } from "../src/harness/permissions.ts";
import { builtInTools } from "../src/harness/tools.ts";

const SRC = fileURLToPath(new URL("../src", import.meta.url));

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sources(path.join(dir, e.name)) : e.name.endsWith(".ts") ? [path.join(dir, e.name)] : []));
}
const rel = (file: string): string => path.relative(SRC, file).split(path.sep).join("/");
const imports = (file: string): string[] => [...fs.readFileSync(file, "utf8").matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1]);

test("the floor: what reaches outside asks each time, and money is never moved", () => {
  assert.deepEqual({ ...FLOOR }, { read: "allow", "write-local": "allow", external: "ask", financial: "deny" });
  assert.ok(Object.isFrozen(FLOOR));
  assert.throws(() => { (FLOOR as Record<string, string>).financial = "allow"; });
});

test("a setting can make a class stricter and never looser", () => {
  assert.deepEqual(policy(), { ...FLOOR });
  assert.deepEqual(policy({ external: "allow", financial: "allow" }), { ...FLOOR });
  assert.deepEqual(policy({ financial: "ask" }), { ...FLOOR });
  assert.deepEqual(policy({ read: "ask", "write-local": "deny", external: "deny" }), { read: "ask", "write-local": "deny", external: "deny", financial: "deny" });
  assert.deepEqual(policy({ external: "nonsense" as never }), { ...FLOOR });
});

test("every built-in tool that can reach outside is classed external, and none is classed financial", () => {
  const tools = builtInTools();
  assert.equal(new Set(tools.map((t) => t.name)).size, tools.length);
  assert.deepEqual(tools.filter((t) => t.effect === "external").map((t) => t.name), ["http_request"]);
  assert.deepEqual(tools.filter((t) => t.effect === "financial"), []);
  for (const t of tools.filter((x) => x.effect === "external")) assert.equal(typeof t.summary, "function", `${t.name} must say what a yes would do`);
});

const KERNEL = ["core", "store", "profile", "world", "genome", "econ", "decision", "verify", "discover", "research", "learn", "pipeline", "report", "session"];

test("the kernel knows nothing of models, permissions or the network", () => {
  for (const file of sources(SRC)) {
    const name = rel(file);
    if (!KERNEL.includes(name.split("/")[0])) continue;
    for (const spec of imports(file)) {
      assert.ok(!/^node:(http|https|net|dns|tls|dgram|child_process|worker_threads)$/.test(spec), `${name} imports ${spec}`);
      assert.ok(!/\/(model|harness|net|server|mcp|cli)\//.test(spec), `${name} imports ${spec}`);
    }
    assert.ok(!/\bfetch\s*\(/.test(fs.readFileSync(file, "utf8")), `${name} calls fetch`);
  }
});

test("what the system learns cannot reach the permission code", () => {
  // Only the harness and the hosts built on it may import the policy or the approvals.
  for (const file of sources(SRC)) {
    const name = rel(file);
    const uses = imports(file).some((s) => /harness\/(permissions|approvals)\.ts$/.test(s) || /^\.\/(permissions|approvals)\.ts$/.test(s) && name.startsWith("harness/"));
    if (uses) assert.ok(/^(harness|server|cli|mcp)\//.test(name), `${name} imports the permission code`);
  }
  // And nothing anywhere writes to it.
  for (const file of sources(SRC)) {
    const body = fs.readFileSync(file, "utf8");
    assert.ok(!/writeFile[^\n]*permissions\.ts|FLOOR\s*\[[^\]]+\]\s*=|FLOOR\.\w+\s*=/.test(body), `${rel(file)} writes to the floor`);
  }
});

test("the network is reached from named places only", () => {
  const allowed = /^(net\/|server\/|mcp\/|model\/providers\/|research\/web)/;
  for (const file of sources(SRC)) {
    const name = rel(file);
    const reaches = imports(file).some((s) => /^node:(http|https|net|dns|tls)$/.test(s)) || /\bfetch\s*\(/.test(fs.readFileSync(file, "utf8"));
    if (reaches) assert.ok(allowed.test(name), `${name} reaches the network`);
  }
});
