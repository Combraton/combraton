// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-date, effecttsgo/global-timers -- A plain script that drives the npm package from outside, with no Effect runtime.
// macOS checks a program that it has never seen when it first starts. Killing and deleting it in the middle of
// that can leave macOS unable to start any new program until a restart. So this stops the first start of our npm
// package 20 times, at moments spread over the first start of its program, and after each time starts a small
// program that was made just then: `node combraton/scripts/check-mac-stop.ts <folder> <version>`.
// The folder holds combraton.tgz, the programs and SHA256SUMS.
import * as NodeAssert from "node:assert/strict";
import * as NodeChildProcess from "node:child_process";
import * as NodeEvents from "node:events";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { serveRelease } from "./release-server.ts";

NodeAssert.ok(process.env.CI, "This can leave a Mac unable to start new programs. Only at GitHub.");
const [folder = "", version = ""] = process.argv.slice(2);
NodeAssert.ok(folder && version, "Give the folder with the files, and the version.");
const TIMES = 20;
const LIMIT_MS = 20_000;

const root = NodeFS.realpathSync(
  NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "combraton-mac-stop-")),
);
const versions = NodePath.join(root, ".combraton/runtime/versions");
const release = await serveRelease(folder, version);
const say = (line: string) => process.stderr.write(`${line}\n`);
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Starts the installed package in a group of its own, as a terminal does. */
function start() {
  const starter = NodePath.join(root, "node_modules/.bin/combraton");
  const child = NodeChildProcess.spawn(process.execPath, [starter, "--version"], {
    cwd: root,
    detached: true,
    env: { ...process.env, HOME: root, COMBRATON_RELEASE_BASE_URL: release.url },
  });
  const started = { child, words: "", ended: NodeEvents.EventEmitter.once(child, "close") };
  child.stdout.on("data", (chunk) => (started.words += String(chunk)));
  child.stderr.on("data", (chunk) => (started.words += String(chunk)));
  return started;
}

/** Waits until the archive is unpacked and gone, because then the program starts for the first time. */
async function untilFirstStart(started: ReturnType<typeof start>): Promise<void> {
  while (started.child.exitCode === null) {
    const files = NodeFS.globSync("*.staging-*/*", { cwd: versions }).map((file) =>
      NodePath.basename(file),
    );
    if (files.includes("combraton") && !files.some((file) => file.endsWith(".tar.gz"))) return;
    await pause(5);
  }
  NodeAssert.fail(`It ended before the first start of the program. ${started.words}`);
}

/** Makes a program that macOS has never seen, and says how long its start took, or nothing when it hangs. */
async function startNewProgram(name: string): Promise<number | undefined> {
  const file = NodePath.join(root, name);
  NodeFS.writeFileSync(`${file}.c`, `#include <stdio.h>\nint main(void) { puts("${name}"); }\n`);
  NodeChildProcess.execFileSync("cc", ["-o", file, `${file}.c`], { timeout: LIMIT_MS * 2 });
  const began = Date.now();
  // By way of a shell, because Node itself waits without a limit for a program that macOS holds back.
  const child = NodeChildProcess.spawn("/bin/sh", ["-c", `"${file}"; true`], { stdio: "ignore" });
  const ended = NodeEvents.EventEmitter.once(child, "close").then(() => Date.now() - began);
  return Promise.race([ended, pause(LIMIT_MS).then(() => undefined)]);
}

/** What macOS says about itself, so that a good result can be judged. */
function describeMac(): void {
  const commands = [
    "sw_vers -productVersion",
    "spctl --status",
    "csrutil status",
    "ps -Ao %cpu,etime,comm | grep syspolicyd | grep -v grep",
  ];
  for (const command of commands) {
    const { stdout, stderr } = NodeChildProcess.spawnSync("sh", ["-c", command], {
      encoding: "utf8",
      timeout: LIMIT_MS,
    });
    say(`$ ${command}\n${stdout}${stderr}`.trim());
  }
}

/** Stops one first start after `wait`, and gives what went wrong. */
async function stopOnce(index: number, wait: number): Promise<string | undefined> {
  const started = start();
  await untilFirstStart(started);
  await pause(wait);
  // Ctrl+C reaches the whole group, and an end signal only the starter.
  const signal = index % 2 === 0 ? "SIGINT" : "SIGTERM";
  process.kill(signal === "SIGINT" ? -(started.child.pid ?? 0) : (started.child.pid ?? 0), signal);
  const [code] = await started.ended;
  const left = NodeFS.readdirSync(versions);
  const took = await startNewProgram(`new-program-${index}`);
  say(
    `${index + 1}. ${signal} after ${wait} ms: ended with ${code}, new program: ${took ?? "HANGS"} ms`,
  );
  if (took === undefined) return "macOS does not start new programs any more.";
  // The program was quicker than the signal, so it is installed. The next one needs a first start again.
  for (const name of left) NodeFS.rmSync(NodePath.join(versions, name), { recursive: true });
  return left.some((name) => name.includes("staging")) ? `Left behind: ${left.join()}` : undefined;
}

const problems: string[] = [];
describeMac();
NodeFS.writeFileSync(NodePath.join(root, "package.json"), "{}");
const tarball = NodePath.resolve(folder, "combraton.tgz");
NodeChildProcess.execFileSync("npm", ["install", tarball], { cwd: root });
const before = await startNewProgram("before");
NodeAssert.ok(before !== undefined, "This Mac starts no new programs even before the first stop.");
say(`A new program starts in ${before} ms.`);
const whole = start();
await untilFirstStart(whole);
const began = Date.now();
await whole.ended;
const length = Date.now() - began;
say(`The first start of the program, to its end: ${length} ms. ${whole.words.trim()}`);
NodeFS.rmSync(NodePath.join(versions, version), { recursive: true });
for (let index = 0; index < TIMES; index += 1) {
  const problem = await stopOnce(index, Math.round((length * index) / TIMES));
  if (problem) problems.push(`${index + 1}: ${problem}`);
  if (problem?.startsWith("macOS")) break;
}
describeMac();
release.close();
say([...problems, `check-mac-stop: ${problems.length} problem(s)`].join("\n"));
// A program that hangs must not hold this up.
process.exit(problems.length === 0 ? 0 : 1);
