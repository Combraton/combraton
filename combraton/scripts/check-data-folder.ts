// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-fetch, effecttsgo/global-timers -- A plain script that drives the built server from outside, with no Effect runtime.
// Starts the built server in a made up home folder that already holds T3 Code's data, uses it,
// and fails unless that data is byte for byte the same. Run it after
// `pnpm exec vp run --filter t3 build`.
import * as NodeAssert from "node:assert/strict";
import * as NodeChildProcess from "node:child_process";
import * as NodeEvents from "node:events";
import * as NodeFSP from "node:fs/promises";
import * as NodeNet from "node:net";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

// The built program, run as a person would run it. Nothing of the app is imported.
const server = NodePath.join(import.meta.dirname, "../../apps/server/dist/bin.mjs");

/** Every file and folder under `folder` with its contents, to compare before and after. */
async function readTree(folder: string): Promise<Record<string, string>> {
  const entries = await NodeFSP.readdir(folder, { recursive: true, withFileTypes: true });
  const read = entries.map(async (entry) => {
    const path = NodePath.join(entry.parentPath, entry.name);
    const contents = entry.isFile() ? await NodeFSP.readFile(path, "base64") : "(folder)";
    return [NodePath.relative(folder, path), contents] as const;
  });
  return Object.fromEntries((await Promise.all(read)).sort(([a], [b]) => a.localeCompare(b)));
}

/** A port nothing else listens on. */
async function findFreePort(): Promise<number> {
  const probe = NodeNet.createServer().listen(0, "127.0.0.1");
  await NodeEvents.EventEmitter.once(probe, "listening");
  const address = probe.address();
  probe.close();
  NodeAssert.ok(typeof address === "object" && address !== null);
  return address.port;
}

/** Runs the built command to its end and gives its exit code and everything it printed. */
async function runCommand(args: string[], env: NodeJS.ProcessEnv) {
  const child = NodeChildProcess.spawn(process.execPath, [server, ...args], { env });
  let output = "";
  child.stdout.on("data", (chunk) => (output += String(chunk)));
  child.stderr.on("data", (chunk) => (output += String(chunk)));
  const [code] = await NodeEvents.EventEmitter.once(child, "close");
  return { code: Number(code), output };
}

/** Waits until the server answers its page, which takes a moment after the start. */
async function waitForPage(url: string): Promise<void> {
  for (let attempt = 0; attempt < 300; attempt++) {
    const status = await fetch(url).then(
      (response) => response.status,
      () => 0,
    );
    if (status === 200) return;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  NodeAssert.fail(`The server did not answer at ${url}.`);
}

/** Serves from the made up home, adds a project to the running server, and stops it. */
async function useTheApp(home: string, env: NodeJS.ProcessEnv): Promise<void> {
  const work = NodePath.join(home, "work");
  await NodeFSP.mkdir(work);
  const port = await findFreePort();
  const args = ["serve", "--host", "127.0.0.1", "--port", String(port)];
  const running = NodeChildProcess.spawn(process.execPath, [server, ...args], {
    env,
    stdio: "ignore",
  });
  const exited = NodeEvents.EventEmitter.once(running, "exit");
  try {
    await waitForPage(`http://127.0.0.1:${port}/`);
    const added = await runCommand(["project", "add", work], env);
    NodeAssert.equal(added.code, 0, added.output);
  } finally {
    running.kill("SIGTERM");
    await exited;
  }
}

const home = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "combraton-home-"));
try {
  const theirs = NodePath.join(home, ".t3");
  await NodeFSP.mkdir(NodePath.join(theirs, "userdata"), { recursive: true });
  await NodeFSP.writeFile(NodePath.join(theirs, "userdata", "settings.json"), '{"keep":true}\n');
  const before = await readTree(theirs);

  const env = {
    HOME: home,
    USERPROFILE: home,
    TMPDIR: NodeOS.tmpdir(),
    SHELL: "/bin/sh",
    PATH: [NodePath.dirname(process.execPath), "/usr/bin", "/bin"].join(NodePath.delimiter),
    // A person with T3 Code may have this set. We must not follow it.
    T3CODE_HOME: theirs,
    T3CODE_TELEMETRY_ENABLED: "false",
    DO_NOT_TRACK: "1",
  };
  await useTheApp(home, env);

  // Pointing us at T3 Code's folder on purpose is refused too.
  const ways = [
    { flags: [], settings: { COMBRATON_HOME: theirs } },
    { flags: ["--base-dir", theirs], settings: {} },
  ];
  for (const { flags, settings } of ways) {
    const refused = await runCommand(["project", "add", home, ...flags], { ...env, ...settings });
    NodeAssert.notEqual(refused.code, 0, refused.output);
    NodeAssert.match(refused.output, /inside the \.t3 folder/);
  }

  NodeAssert.deepEqual(await readTree(theirs), before, "T3 Code's data folder changed.");
  const ours = await NodeFSP.readdir(NodePath.join(home, ".combraton"));
  NodeAssert.ok(ours.includes("userdata"), "Our data folder was not made.");
  process.stderr.write("check-data-folder: .t3 is unchanged and .combraton holds our data\n");
} finally {
  await NodeFSP.rm(home, { recursive: true, force: true });
}
