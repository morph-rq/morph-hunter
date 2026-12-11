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
  const allowed = /^(net\/|server\/|mcp\/|model\/providers\/)/;
  for (const file of sources(SRC)) {
    const name = rel(file);
    const reaches = imports(file).some((s) => /^node:(http|https|net|dns|tls)$/.test(s)) || /\bfetch\s*\(/.test(fs.readFileSync(file, "utf8"));
    if (reaches) assert.ok(allowed.test(name), `${name} reaches the network`);
  }
});

test("only Morph Hunter's own settings are read from the environment, never another program's key", () => {
  // A key that happens to be set for some other tool is not this program's to use. A model or a search service is
  // used only when the person set it up under a MORPH_HUNTER_ name.
  const system = new Set(["PATH", "HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "SYSTEMROOT", "SystemRoot", "COMSPEC", "PATHEXT", "TEMP", "TMP", "TMPDIR", "LANG", "LC_ALL", "TERM", "NO_COLOR"]);
  for (const file of sources(SRC)) {
    const name = rel(file), body = fs.readFileSync(file, "utf8");
    for (const m of body.matchAll(/process\.env\.([A-Za-z_][A-Za-z0-9_]*)|process\.env\[\s*["']([^"']+)["']\s*\]/g)) {
      const variable = m[1] ?? m[2];
      assert.ok(/^MORPH_HUNTER_[A-Z0-9_]+$/.test(variable) || system.has(variable), `${name} reads ${variable} from the environment`);
    }
    for (const m of body.matchAll(/\b([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*_(?:API_KEY|KEY|AUTH_TOKEN|TOKEN|SECRET|PASSWORD|BASE_URL))\b/g)) {
      assert.match(m[1], /^MORPH_HUNTER_/, `${name} names ${m[1]}`);
    }
    // The environment as a whole is handed only to the function that picks the settings out of it.
    if (/process\.env(?![.\[\w])/.test(body)) assert.equal(name, "cli/main.ts", `${name} passes the whole environment on`);
  }
});

test("another program is started from one place only, directly and never through a shell", () => {
  // Tool servers the person set up are the only programs Morph Hunter starts. The command is run as it was
  // written, with its arguments as a list, so nothing a model or a page wrote can become a shell command; and the
  // program gets a short named list of variables, not this process's environment.
  for (const file of sources(SRC)) {
    const name = rel(file), body = fs.readFileSync(file, "utf8");
    const starts = imports(file).filter((s) => /^(?:node:)?(?:child_process|worker_threads|cluster|vm)$/.test(s));
    assert.doesNotMatch(body, /\bnew Function\b|\beval\s*\(|\bprocess\.binding\b|\brequire\s*\(/, `${name} runs text as code`);
    if (starts.length === 0) continue;
    assert.equal(name, "mcp/client.ts", `${name} starts another program`);
    assert.deepEqual(starts, ["node:child_process"]);
    const taken = /import\s*\{([^}]*)\}\s*from\s*"node:child_process"/.exec(body)?.[1].split(",").map((part) => part.trim()).filter((part) => !part.startsWith("type "));
    assert.deepEqual(taken, ["spawn"], "only spawn is used: exec and execFile-with-shell read a command line");
    const calls = [...body.matchAll(/\bspawn\(([^;]*)\);/g)].map((m) => m[1]);
    assert.equal(calls.length, 1);
    assert.match(calls[0], /shell: false/);
    assert.match(calls[0], /env: childEnv\(/);
  }
});

test("the workspace server listens on this machine and nowhere else", () => {
  const body = fs.readFileSync(path.join(SRC, "server", "app.ts"), "utf8");
  const listens = [...body.matchAll(/\.listen\(([^)]*)\)/g)].map((m) => m[1]);
  assert.equal(listens.length, 1);
  assert.match(listens[0], /"127\.0\.0\.1"/);
  assert.doesNotMatch(body, /0\.0\.0\.0|access-control-allow-origin/i);
});
