// Runs the tests and checks that every test declared was also reported.
//
// Why: the test runner reports through the process's own output. A test that replaces `process.stdout.write`, even
// for a moment, hides the tests of its file that ran before it, and the run still ends without a failure. Nine
// tests went unreported that way on 12 December 2026 while the suite said it had passed. Counting is the guard.
//
// Use: node scripts/test-counted.ts [folder]     (default: tests; CI runs this)

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const dir = path.resolve(process.argv[2] ?? "tests");
const files = (fs.readdirSync(dir, { recursive: true }) as string[]).filter((f) => f.endsWith(".test.ts"));
let declared = 0;
for (const f of files) declared += (fs.readFileSync(path.join(dir, f), "utf8").match(/^test\(/gm) ?? []).length;

const env = { ...process.env };
// Set when this script is itself started from inside a test. A runner that sees it reports in another format.
delete env.NODE_TEST_CONTEXT;
const run = spawnSync(process.execPath, ["--test", "--test-reporter=tap", `${path.basename(dir)}/**/*.test.ts`], {
  cwd: path.dirname(dir), encoding: "utf8", env, maxBuffer: 512 * 1024 * 1024,
});
const text = run.stdout ?? "";
const figure = (name: string): number => Number(text.match(new RegExp(`^# ${name} (\\d+)\\r?$`, "m"))?.[1] ?? NaN);
const reported = figure("tests"), failed = figure("fail"), cancelled = figure("cancelled");

let problem = "";
if (run.status !== 0 || failed > 0 || cancelled > 0) {
  problem = `The tests did not all pass: ${Number.isNaN(failed) ? "an unknown number" : failed} failed, exit code ${run.status}.`;
} else if (!(reported >= declared)) {
  problem = `${declared} tests are declared in ${path.basename(dir)} and ${Number.isNaN(reported) ? "none" : `only ${reported}`} were reported. `
    + "A test that replaces process.stdout.write hides the tests before it: give the code under test a function to print with instead.";
}
if (problem) {
  process.stdout.write(text);
  if (run.stderr) process.stderr.write(run.stderr);
  process.stderr.write(`\n${problem}\n`);
  process.exit(1);
}
process.stdout.write(`${reported} tests reported, ${declared} declared, none failed.\n`);
