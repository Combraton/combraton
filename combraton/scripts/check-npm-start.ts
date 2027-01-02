// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-date, effecttsgo/global-fetch, effecttsgo/global-timers -- A plain script that drives the npm package from outside, with no Effect runtime.
// Installs our npm package as a person does, in a made up home folder, and starts the app with `npx combraton`.
// The programs come from a small server here and not from GitHub, so it can run before a release has them.
// GitHub runs it on each system that we build a program for:
// `node combraton/scripts/check-npm-start.ts <folder> <version> [<folder of the person's Node> [<folder of a Node that is too old>]]`.
// The folder holds combraton.tgz, the programs and SHA256SUMS.
import * as NodeAssert from "node:assert/strict";
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeEvents from "node:events";
import * as NodeFS from "node:fs";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { findFreePort, waitForPage } from "./built-server.ts";
import { serveRelease } from "./release-server.ts";

// oxlint-disable-next-line combraton/no-global-process-runtime -- How a program is started and stopped depends on the system.
const windows = process.platform === "win32";

const [folder = "", version = "", personsNode = "", oldNode = ""] = process.argv.slice(2);
NodeAssert.ok(folder && version, "Give the folder with the files, and the version.");

/** What a person's terminal knows, with a home folder of its own and nothing of Combraton. */
function personsEnvironment(home: string, releases: string, node: string): NodeJS.ProcessEnv {
  const own = Object.entries(process.env).filter(([name]) => !/^(COMBRATON|npm_)/i.test(name));
  const env = Object.fromEntries(own);
  // Windows writes it `Path`.
  const path = Object.keys(env).find((name) => name.toUpperCase() === "PATH") ?? "PATH";
  env[path] = [node, env[path]].filter(Boolean).join(NodePath.delimiter);
  return {
    ...env,
    HOME: home,
    USERPROFILE: home,
    APPDATA: NodePath.join(home, "AppData", "Roaming"),
    LOCALAPPDATA: NodePath.join(home, "AppData", "Local"),
    COMBRATON_RELEASE_BASE_URL: releases,
    COMBRATON_TELEMETRY_ENABLED: "false",
    DO_NOT_TRACK: "1",
  };
}

/** Starts a line as a terminal does, in a group or console of its own, so that Ctrl+C reaches all of it and not us. */
function type(line: string, cwd: string, env: NodeJS.ProcessEnv) {
  const ownConsole = NodePath.join(import.meta.dirname, "own-console.py");
  const child = windows
    ? NodeChildProcess.spawn("python", [ownConsole, line], { cwd, env })
    : NodeChildProcess.spawn("sh", ["-c", line], { cwd, env, detached: true });
  const running = { child, output: "" };
  child.stdout.on("data", (chunk) => (running.output += String(chunk)));
  child.stderr.on("data", (chunk) => (running.output += String(chunk)));
  return running;
}

/** Runs a line to its end. */
async function runLine(line: string, cwd: string, env: NodeJS.ProcessEnv) {
  const running = type(line, cwd, env);
  running.child.stdin.end();
  const [code] = await NodeEvents.EventEmitter.once(running.child, "close");
  process.stderr.write(`$ ${line}\n${running.output}(ended with ${code})\n`);
  return { code: Number(code), output: running.output };
}

function pressCtrlC(child: NodeChildProcess.ChildProcessWithoutNullStreams): void {
  if (windows) child.stdin.write("now\n");
  else process.kill(-(child.pid ?? 0), "SIGINT");
}

/** Ends all that a line started, after a failure, and says on Windows what it was. */
function endAll(child: NodeChildProcess.ChildProcessWithoutNullStreams): void {
  if (!windows) {
    process.kill(-(child.pid ?? 0), "SIGKILL");
    return;
  }
  const options = { encoding: "utf8" } as const;
  const ended = NodeChildProcess.spawnSync(
    "taskkill",
    ["/PID", `${child.pid}`, "/T", "/F"],
    options,
  );
  process.stderr.write(`${ended.stdout}${ended.stderr}`);
}

/** Every file that the page names is there. */
async function loadPage(url: string): Promise<void> {
  const page = await (await fetch(url)).text();
  const named = Array.from(page.matchAll(/(?:src|href)="(\/[^"]+\.(?:js|css))"/g), ([, at]) => at);
  NodeAssert.ok(named.length > 0, "The page names no script.");
  for (const at of named) {
    const response = await fetch(new URL(at ?? "", url));
    NodeAssert.ok(response.ok && (await response.text()).length > 0, `${at} is missing.`);
    NodeAssert.doesNotMatch(response.headers.get("content-type") ?? "", /html/, `${at} is a page.`);
  }
  process.stderr.write(`The page loads, with ${named.length} files.\n`);
}

/** Starts the app, looks at its page, and ends it with Ctrl+C. */
async function serveOnce(cwd: string, env: NodeJS.ProcessEnv): Promise<void> {
  const port = await findFreePort();
  const url = `http://127.0.0.1:${port}`;
  const began = Date.now();
  const running = type(`npx combraton serve --host 127.0.0.1 --port ${port}`, cwd, env);
  const ended = NodeEvents.EventEmitter.once(running.child, "close");
  try {
    await waitForPage(url, running.child);
    process.stderr.write(`It answered after ${((Date.now() - began) / 1000).toFixed(1)} s.\n`);
    await loadPage(url);
    pressCtrlC(running.child);
    const late = new Promise((_, reject) => {
      setTimeout(() => reject(new Error("It did not end after Ctrl+C.")), 30_000).unref();
    });
    const [code, signal] = (await Promise.race([ended, late])) as unknown[];
    process.stderr.write(`It ended after Ctrl+C with ${String(code ?? signal)}.\n`);
    await NodeAssert.rejects(fetch(url), "It still answers after its end.");
  } catch (error) {
    process.stderr.write(`${running.output}\n`);
    if (running.child.exitCode === null) endAll(running.child);
    throw error;
  }
}

/** A release whose programs were all swapped, together with the sums beside them. Gives its folder. */
function swappedRelease(made: string): string {
  NodeFS.mkdirSync(made);
  const programs = NodeFS.readdirSync(folder).filter((name) =>
    /^combraton-.*\.(?:gz|zip)$/.test(name),
  );
  const sums = programs.map((name) => {
    const other = `not the program ${name}`;
    NodeFS.writeFileSync(NodePath.join(made, name), other);
    return `${NodeCrypto.hash("sha256", other)}  ${name}\n`;
  });
  NodeFS.writeFileSync(NodePath.join(made, "SHA256SUMS"), sums.join(""));
  return made;
}

const inDownload = (versions: string) =>
  NodeFS.globSync("*.staging-*/combraton-*", { cwd: versions }).some(
    (file) => NodeFS.statSync(NodePath.join(versions, file)).size > 1_000_000,
  );

/** The archive is gone once it is unpacked, and then the program starts for the first time. */
const inFirstStart = (versions: string) =>
  NodeFS.globSync(`*.staging-*/combraton${windows ? ".exe" : ""}`, { cwd: versions }).length > 0 &&
  NodeFS.globSync("*.staging-*/combraton-*", { cwd: versions }).length === 0;

/** Stops a first start at the moment that `begun` names, and looks what is left of it. */
async function stopFirst(
  cwd: string,
  env: NodeJS.ProcessEnv,
  versions: string,
  begun: (versions: string) => boolean,
  stop: (child: NodeChildProcess.ChildProcessWithoutNullStreams) => void,
): Promise<string> {
  const running = type("npx combraton --version", cwd, env);
  const ended = NodeEvents.EventEmitter.once(running.child, "close");
  for (let look = 0; look < 6000 && !begun(versions); look += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  NodeAssert.ok(begun(versions), `It never came that far. ${running.output}`);
  stop(running.child);
  const late = setTimeout(() => endAll(running.child), 30_000);
  await ended;
  clearTimeout(late);
  process.stderr.write(`It was stopped: ${running.output.trim()}\n`);
  NodeAssert.match(running.output, /combraton: stopped\./);
  NodeAssert.deepEqual(NodeFS.readdirSync(versions), [], "A part of it was left behind.");
  return running.output;
}

const root = await NodeFSP.realpath(
  await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "combraton-npm-")),
);
const release = await serveRelease(folder, version);
try {
  const home = NodePath.join(root, "home");
  const project = NodePath.join(root, "empty");
  for (const made of [home, project]) NodeFS.mkdirSync(made);
  const env = personsEnvironment(home, release.url, personsNode);
  const packed = NodePath.resolve(folder, "combraton.tgz");
  NodeAssert.equal((await runLine("node --version", project, env)).code, 0);
  NodeAssert.equal((await runLine(`npm install "${packed}"`, project, env)).code, 0);

  if (oldNode) {
    const tooOld = personsEnvironment(home, release.url, oldNode);
    const told = await runLine("npx combraton --version", project, tooOld);
    NodeAssert.equal(told.code, 1);
    NodeAssert.match(told.output, /needs Node 20\.11 or newer, and here is Node \d+\./);
    NodeAssert.doesNotMatch(told.output, /TypeError|node:internal/);
  }

  release.folder = swappedRelease(NodePath.join(root, "swapped"));
  const refused = await runLine("npx combraton --version", project, env);
  NodeAssert.equal(refused.code, 1);
  NodeAssert.match(refused.output, /checksum mismatch/);
  const versions = NodePath.join(home, ".combraton", "runtime", "versions");
  NodeAssert.deepEqual(NodeFS.readdirSync(versions), [], "A refused program was left behind.");

  release.folder = folder;
  release.flow = "stalled";
  await stopFirst(project, env, versions, inDownload, pressCtrlC);
  // Windows has no such signal.
  if (!windows) {
    const endSignal = (child: NodeChildProcess.ChildProcess) =>
      process.kill(-(child.pid ?? 0), "SIGTERM");
    await stopFirst(project, env, versions, inDownload, endSignal);
  }
  release.flow = "whole";
  const late = await stopFirst(project, env, versions, inFirstStart, pressCtrlC);
  NodeAssert.match(late, /stopping after the first check of the program/);

  // Two windows, or an impatient person. Both download, and one of them wins.
  const both = [1, 2].map(() => runLine("npx combraton --version", project, env));
  for (const { code, output } of await Promise.all(both)) {
    NodeAssert.equal(code, 0);
    NodeAssert.match(output, /combraton v/);
  }
  NodeAssert.deepEqual(NodeFS.readdirSync(versions), [version]);
  NodeFS.rmSync(NodePath.join(versions, version), { recursive: true, maxRetries: 20 });

  await serveOnce(project, env);
  NodeAssert.deepEqual(NodeFS.readdirSync(versions), [version]);
  const asked = release.asked.length;
  await serveOnce(project, env);
  const named = await runLine("npx combraton --version", project, env);
  NodeAssert.equal(named.code, 0);
  NodeAssert.match(named.output, new RegExp(`v${version.replaceAll(".", "\\.")}\\s*$`));
  NodeAssert.equal(release.asked.length, asked, "A later start downloaded something again.");
  process.stderr.write("check-npm-start: 0 problem(s)\n");
} catch (error) {
  process.stderr.write(`check-npm-start: ${String(error)}\n`);
  process.exitCode = 1;
} finally {
  release.close();
  // Windows lets go of the files of a program only a moment after its end.
  await NodeFSP.rm(root, { recursive: true, force: true, maxRetries: 20 });
}
