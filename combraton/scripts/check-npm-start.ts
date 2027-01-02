// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-date, effecttsgo/global-fetch, effecttsgo/global-timers -- A plain script that drives the npm package from outside, with no Effect runtime.
// Installs our npm package as a person does, in a made up home folder, and starts the app with `npx combraton`.
// The programs come from a small server here and not from GitHub, so it can run before a release has them.
// GitHub runs it on each system that we build a program for:
// `node combraton/scripts/check-npm-start.ts <folder> <version> [<folder of the person's Node>]`.
// The folder holds combraton.tgz, the programs and SHA256SUMS.
import * as NodeAssert from "node:assert/strict";
import * as NodeChildProcess from "node:child_process";
import * as NodeEvents from "node:events";
import * as NodeFS from "node:fs";
import * as NodeFSP from "node:fs/promises";
import * as NodeHttp from "node:http";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { findFreePort, waitForPage } from "./built-server.ts";

// oxlint-disable-next-line combraton/no-global-process-runtime -- How a program is started and stopped depends on the system.
const windows = process.platform === "win32";

const [folder = "", version = "", personsNode = ""] = process.argv.slice(2);
NodeAssert.ok(folder && version, "Give the folder with the files, and the version.");

/** Serves the files as GitHub serves those of a release, and remembers what was asked for. */
async function serveRelease() {
  const asked: string[] = [];
  const release = { url: "", asked, wrongSums: false, close: () => server.close() };
  const server = NodeHttp.createServer((request, response) => {
    asked.push(request.url ?? "");
    const name = NodePath.posix.basename(request.url ?? "");
    const file = NodePath.join(folder, name);
    if (request.url !== `/v${version}/${name}` || !NodeFS.existsSync(file)) {
      response.writeHead(404).end();
    } else if (name === "SHA256SUMS" && release.wrongSums) {
      response.end(NodeFS.readFileSync(file, "utf8").replace(/^[0-9a-f]{64}/gm, "0".repeat(64)));
    } else {
      response.writeHead(200, { "content-length": NodeFS.statSync(file).size });
      NodeFS.createReadStream(file).pipe(response);
    }
  }).listen(0, "127.0.0.1");
  await NodeEvents.EventEmitter.once(server, "listening");
  const address = server.address();
  NodeAssert.ok(typeof address === "object" && address !== null);
  release.url = `http://127.0.0.1:${address.port}`;
  return release;
}

/** What a person's terminal knows, with a home folder of its own and nothing of Combraton. */
function personsEnvironment(home: string, releases: string): NodeJS.ProcessEnv {
  const own = Object.entries(process.env).filter(([name]) => !/^(COMBRATON|npm_)/i.test(name));
  const env = Object.fromEntries(own);
  // Windows writes it `Path`.
  const path = Object.keys(env).find((name) => name.toUpperCase() === "PATH") ?? "PATH";
  env[path] = [personsNode, env[path]].filter(Boolean).join(NodePath.delimiter);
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

/** Starts a line as a terminal does, in a group of its own, so that Ctrl+C reaches all of it and not us. */
function type(line: string, cwd: string, env: NodeJS.ProcessEnv) {
  const child = NodeChildProcess.spawn(line, {
    cwd,
    env,
    shell: true,
    stdio: ["ignore", "pipe", "pipe"],
    // Windows: a console of its own, without a window.
    ...(windows ? { windowsHide: true } : { detached: true }),
  });
  const running = { child, output: "" };
  child.stdout.on("data", (chunk) => (running.output += String(chunk)));
  child.stderr.on("data", (chunk) => (running.output += String(chunk)));
  return running;
}

/** Runs a line to its end. */
async function runLine(line: string, cwd: string, env: NodeJS.ProcessEnv) {
  const running = type(line, cwd, env);
  const [code] = await NodeEvents.EventEmitter.once(running.child, "close");
  process.stderr.write(`$ ${line}\n${running.output}(ended with ${code})\n`);
  return { code: Number(code), output: running.output };
}

// Joins the console of another program and presses Ctrl+C there. Node cannot do that.
const PRESS_CTRL_C = `import ctypes, sys
console = ctypes.windll.kernel32
console.FreeConsole()
joined = console.AttachConsole(int(sys.argv[1]))
console.SetConsoleCtrlHandler(None, 1)
sys.exit(0 if joined and console.GenerateConsoleCtrlEvent(0, 0) else 1)`;

function pressCtrlC(pid: number): void {
  if (!windows) process.kill(-pid, "SIGINT");
  else NodeChildProcess.execFileSync("python", ["-c", PRESS_CTRL_C, String(pid)]);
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
    pressCtrlC(running.child.pid ?? 0);
    const late = new Promise((_, reject) => {
      setTimeout(() => reject(new Error("It did not end after Ctrl+C.")), 30_000).unref();
    });
    const [code, signal] = (await Promise.race([ended, late])) as unknown[];
    process.stderr.write(`It ended after Ctrl+C with ${String(code ?? signal)}.\n`);
    await NodeAssert.rejects(fetch(url), "It still answers after its end.");
  } catch (error) {
    process.stderr.write(`${running.output}\n`);
    throw error;
  }
}

const root = await NodeFSP.realpath(
  await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "combraton-npm-")),
);
const release = await serveRelease();
try {
  const home = NodePath.join(root, "home");
  const project = NodePath.join(root, "empty");
  for (const made of [home, project]) NodeFS.mkdirSync(made);
  const env = personsEnvironment(home, release.url);
  const packed = NodePath.resolve(folder, "combraton.tgz");
  NodeAssert.equal((await runLine("node --version", project, env)).code, 0);
  NodeAssert.equal((await runLine(`npm install "${packed}"`, project, env)).code, 0);

  release.wrongSums = true;
  const refused = await runLine("npx combraton --version", project, env);
  NodeAssert.equal(refused.code, 1);
  NodeAssert.match(refused.output, /checksum mismatch/);
  const versions = NodePath.join(home, ".combraton", "runtime", "versions");
  NodeAssert.deepEqual(NodeFS.readdirSync(versions), [], "A refused program was left behind.");

  release.wrongSums = false;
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
