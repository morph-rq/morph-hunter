// The guard CI runs instead of the plain test command: every declared test must also be reported.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../scripts/test-counted.ts", import.meta.url));

test("the counted run passes when every test is reported, and fails when a test hides others or one fails", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mh-counted-"));
  try {
    const dir = path.join(root, "cases");
    fs.mkdirSync(dir);
    const file = path.join(dir, "a.test.ts");
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const counted = () => spawnSync(process.execPath, [SCRIPT, dir], { encoding: "utf8", env });
    const honest = `import { test } from "node:test";\n\ntest("first", () => {});\ntest("second", () => {});\n`;

    fs.writeFileSync(file, honest);
    const whole = counted();
    assert.equal(whole.status, 0, whole.stdout + whole.stderr);
    assert.match(whole.stdout, /2 tests reported, 2 declared, none failed\./);

    // What happened on 12 December: a test took the process's output to read what a command printed. The runner
    // reports through that output, so the tests before it vanished and the plain run still ended without a failure.
    fs.writeFileSync(file, honest + `test("third takes the output away", () => {\n  process.stdout.write = (() => true) as typeof process.stdout.write;\n});\n`);
    const plain = spawnSync(process.execPath, ["--test", "cases/**/*.test.ts"], { cwd: root, encoding: "utf8", env });
    assert.equal(plain.status, 0, "the plain run does not notice");
    const hidden = counted();
    assert.equal(hidden.status, 1, hidden.stdout + hidden.stderr);
    assert.match(hidden.stderr, /3 tests are declared in cases and (none|only [0-2]) were reported\./);

    fs.writeFileSync(file, honest + `test("third fails", () => { throw new Error("no"); });\n`);
    const failing = counted();
    assert.equal(failing.status, 1);
    assert.match(failing.stderr, /The tests did not all pass: 1 failed/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
