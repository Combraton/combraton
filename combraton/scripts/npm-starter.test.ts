// oxlint-disable effecttsgo/node-builtin-import -- packs the real npm package and starts it against a made up release
// What `npx combraton` does when something goes wrong in its first start. `check-npm-start.ts` tries the real programs.
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeEvents from "node:events";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { afterAll, beforeAll, expect, it } from "vite-plus/test";

import { findFreePort } from "./built-server.ts";
import { serveRelease, type ReleaseServer } from "./release-server.ts";

const VERSION = "1.2.3";
const KEYS = ["darwin-arm64", "linux-arm64", "linux-x64", "win32-arm64", "win32-x64"];
// oxlint-disable-next-line combraton/no-global-process-runtime -- The made up program is a shell script, which Windows cannot start.
const windows = process.platform === "win32";
// oxlint-disable-next-line combraton/no-global-process-runtime -- The starter asks for the program of this computer.
const own = `combraton-${VERSION}-${process.platform}-${process.arch}.tar.gz`;
const names = KEYS.map(
  (key) => `combraton-${VERSION}-${key}.${key.startsWith("win32") ? "zip" : "tar.gz"}`,
);
const root = NodeFS.realpathSync(
  NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "combraton-starter-")),
);
const packer = NodePath.resolve(import.meta.dirname, "../../scripts/build-npm-launcher.ts");
let release: ReleaseServer;

/** A release whose own program is this shell script. Gives its folder. */
function madeUpRelease(name: string, program: string): string {
  const folder = NodePath.join(root, name);
  const stem = NodePath.join(folder, "program");
  NodeFS.mkdirSync(stem, { recursive: true });
  NodeFS.writeFileSync(NodePath.join(stem, "combraton"), `#!/bin/sh\n${program}\n`, {
    mode: 0o755,
  });
  // Not small, so that half of it is something.
  NodeFS.writeFileSync(NodePath.join(stem, "rest"), NodeCrypto.randomBytes(400_000));
  for (const archive of names) NodeFS.writeFileSync(NodePath.join(folder, archive), archive);
  if (!windows) {
    NodeChildProcess.execFileSync("tar", ["-czf", NodePath.join(folder, own), "program"], {
      cwd: folder,
    });
  }
  writeSums(folder, names);
  return folder;
}

function writeSums(folder: string, archives: ReadonlyArray<string>): string {
  const sum = (archive: string) =>
    NodeCrypto.hash("sha256", NodeFS.readFileSync(NodePath.join(folder, archive)));
  const file = NodePath.join(folder, "SHA256SUMS");
  NodeFS.writeFileSync(file, archives.map((a) => `${sum(a)}  ${a}\n`).join(""));
  return file;
}

function pack(name: string, sums: string) {
  const args = [packer, "--version", VERSION, "--sums", sums, "--output-dir", `${root}/${name}`];
  return NodeChildProcess.spawnSync(process.execPath, args, { encoding: "utf8" });
}

/** Starts the packed starter in a home folder of its own, as `npx combraton --version` does. */
function start(name: string, env: NodeJS.ProcessEnv = {}, nodeArgs: ReadonlyArray<string> = []) {
  const home = NodePath.join(root, name);
  const starter = NodePath.join(root, "packed/combraton/bin/combraton.mjs");
  const child = NodeChildProcess.spawn(process.execPath, [...nodeArgs, starter, "--version"], {
    // In a group of its own, as in a terminal.
    detached: !windows,
    env: {
      PATH: process.env.PATH,
      HOME: home,
      USERPROFILE: home,
      COMBRATON_RELEASE_BASE_URL: release.url,
      ...env,
    },
  });
  let words = "";
  child.stdout.on("data", (chunk) => (words += String(chunk)));
  child.stderr.on("data", (chunk) => (words += String(chunk)));
  const ended = NodeEvents.EventEmitter.once(child, "close").then(([code]) => ({
    code: Number(code),
    words,
  }));
  const versions = NodePath.join(home, ".combraton/runtime/versions");
  const left = () => (NodeFS.existsSync(versions) ? NodeFS.readdirSync(versions) : []);
  return { child, ended, versions, left };
}

/** Waits until the starter has a folder in which `ready` says yes. */
async function until(started: ReturnType<typeof start>, ready: (files: string[]) => boolean) {
  const isReady = () => {
    const [staging] = started.left();
    return Boolean(staging && ready(NodeFS.readdirSync(NodePath.join(started.versions, staging))));
  };
  await expect.poll(isReady, { timeout: 20_000, interval: 25 }).toBe(true);
}

beforeAll(async () => {
  const folder = madeUpRelease("release", `echo "true program"`);
  const packed = pack("packed", NodePath.join(folder, "SHA256SUMS"));
  expect(packed.status, packed.stdout + packed.stderr).toBe(0);
  release = await serveRelease(folder, VERSION);
});
afterAll(() => {
  release.close();
  NodeFS.rmSync(root, { recursive: true, force: true });
});

it("packs the sums of all five programs, and refuses a list that lacks one", () => {
  const file = NodePath.join(release.folder, "SHA256SUMS");
  const packed = NodePath.join(root, "packed/combraton/bin/SHA256SUMS");
  expect(NodeFS.readFileSync(packed, "utf8")).toBe(NodeFS.readFileSync(file, "utf8"));
  const short = NodePath.join(root, "short");
  NodeFS.writeFileSync(short, NodeFS.readFileSync(file, "utf8").split("\n").slice(1).join("\n"));
  const refused = pack("refused", short);
  expect(refused.status).not.toBe(0);
  expect(refused.stdout + refused.stderr).toContain(names[0]);
});

it("says which Node it needs and which is there", async () => {
  const old = NodePath.join(root, "old-node.mjs");
  const versions = `{ value: { ...process.versions, node: "18.19.1" } }`;
  NodeFS.writeFileSync(old, `Object.defineProperty(process, "versions", ${versions});\n`);
  const started = start("old-node", {}, ["--import", NodeURL.pathToFileURL(old).href]);
  const { code, words } = await started.ended;
  expect(words).toBe(
    "combraton: this needs Node 20.11 or newer, and here is Node 18.19.1. You can get it at https://nodejs.org\n",
  );
  expect(code).toBe(1);
});

it("names the address, the cause and the proxy when it cannot connect", async () => {
  const nobody = `http://127.0.0.1:${await findFreePort()}`;
  const { code, words } = await start("offline", { COMBRATON_RELEASE_BASE_URL: nobody }).ended;
  expect(code).toBe(1);
  expect(words).toContain(`${nobody}/v${VERSION}/combraton-${VERSION}-`);
  expect(words).toContain("ECONNREFUSED");
  expect(words).toContain("Check your internet connection");
  expect(words).toContain("NODE_USE_ENV_PROXY=1");
  expect(words).toContain("NO_PROXY=localhost,127.0.0.1");
  expect(words).not.toContain("fetch failed");
});

it.skipIf(windows)("starts nothing without a line for this computer in its own list", async () => {
  const list = NodePath.join(root, "packed/combraton/bin/SHA256SUMS");
  const whole = NodeFS.readFileSync(list, "utf8");
  const without = whole.split("\n").filter((line) => !line.endsWith(own));
  NodeFS.writeFileSync(list, without.join("\n"));
  const asked = release.asked.length;
  const started = start("no-line");
  const { code, words } = await started.ended;
  NodeFS.writeFileSync(list, whole);
  expect(words).toContain(`no checksum for ${own}`);
  expect(code).toBe(1);
  expect(release.asked.length).toBe(asked);
  expect(started.left()).toEqual([]);
});

it.skipIf(windows)("refuses a program that was swapped together with its sum", async () => {
  const ours = release.folder;
  const ran = NodePath.join(root, "the-other-program-ran");
  release.folder = madeUpRelease("swapped", `touch "${ran}"; echo "other program"`);
  const started = start("swapped-home");
  const { code, words } = await started.ended;
  release.folder = ours;
  expect(words).toContain(`checksum mismatch for ${own}`);
  expect(words).toContain("a network with a sign-in page");
  expect(code).toBe(1);
  expect(started.left()).toEqual([]);
  expect(NodeFS.existsSync(ran)).toBe(false);
  const again = await start("swapped-home").ended;
  expect(again).toEqual({ code: 0, words: "true program\n" });
});

it.skipIf(windows)("says that the connection broke off, and leaves nothing", async () => {
  release.flow = "cut";
  const started = start("cut");
  const { code, words } = await started.ended;
  release.flow = "whole";
  expect(code).toBe(1);
  expect(words).toContain(`/${own}`);
  expect(words).toContain("Check your internet connection");
  expect(started.left()).toEqual([]);
});

it.skipIf(windows).each([
  ["SIGINT", 130],
  ["SIGTERM", 143],
] as const)("leaves nothing of a download that %s ends", async (signal, exitCode) => {
  release.flow = "stalled";
  const started = start(`stopped-${signal}`);
  await until(started, (files) => files.length > 0);
  started.child.kill(signal);
  const { code, words } = await started.ended;
  release.flow = "whole";
  expect(words).toBe("combraton: stopped.\n");
  expect(code).toBe(exitCode);
  expect(started.left()).toEqual([]);
});

/** Packs the starter for a release whose program takes a while, as macOS and virus scanners make it. */
function slowRelease(name: string, seconds: number) {
  const ended = NodePath.join(root, `${name}-ended`);
  const ours = release.folder;
  const list = NodePath.join(root, "packed/combraton/bin/SHA256SUMS");
  const whole = NodeFS.readFileSync(list, "utf8");
  release.folder = madeUpRelease(name, `sleep ${seconds}; touch "${ended}"`);
  NodeFS.copyFileSync(NodePath.join(release.folder, "SHA256SUMS"), list);
  const restore = () => {
    release.folder = ours;
    NodeFS.writeFileSync(list, whole);
  };
  return { hasEnded: () => NodeFS.existsSync(ended), restore };
}

// The archive is gone once it is unpacked, and then the program starts.
const inFirstStart = (files: string[]) => files.includes("combraton") && !files.includes(own);

it.skipIf(windows).each([
  ["SIGINT", 130],
  ["SIGTERM", 143],
] as const)("lets the first start of the program end when %s comes", async (signal, exitCode) => {
  const slow = slowRelease(`slow-${signal}`, 2);
  const started = start(`stopped-late-${signal}`);
  await until(started, inFirstStart);
  // As Ctrl+C in a terminal: to the starter and to all that it started in its own group.
  process.kill(-(started.child.pid ?? 0), signal);
  const { code, words } = await started.ended;
  slow.restore();
  expect(words).toBe(
    "combraton: stopping after the first check of the program…\ncombraton: stopped.\n",
  );
  expect(slow.hasEnded()).toBe(true);
  expect(code).toBe(exitCode);
  expect(started.left()).toEqual([]);
});

it.skipIf(windows)(
  "neither ends nor deletes a program whose first start takes too long",
  async () => {
    const quick = NodePath.join(root, "two-minutes-pass-at-once.mjs");
    const lines = [
      'import { syncBuiltinESMExports } from "node:module";',
      'import timers from "node:timers/promises";',
      "const real = timers.setTimeout;",
      "timers.setTimeout = (ms, ...rest) => real(ms === 120_000 ? 100 : ms, ...rest);",
      "syncBuiltinESMExports();",
    ];
    NodeFS.writeFileSync(quick, lines.join("\n"));
    const slow = slowRelease("too-slow", 3);
    const started = start("too-late", {}, ["--import", NodeURL.pathToFileURL(quick).href]);
    const { code, words } = await started.ended;
    slow.restore();
    const [staging = ""] = started.left();
    expect(words).toContain("did not end in 2 minutes");
    expect(words).toContain(NodePath.join(started.versions, staging));
    expect(words).toContain("restart");
    expect(code).toBe(1);
    expect(slow.hasEnded()).toBe(false);
    expect(NodeFS.existsSync(NodePath.join(started.versions, staging, "combraton"))).toBe(true);
    await expect.poll(slow.hasEnded, { timeout: 20_000 }).toBe(true);
  },
);
