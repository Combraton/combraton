// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-fetch, effecttsgo/global-timers -- A plain script that drives the built server from outside, with no Effect runtime.
// Starts the built server in a made up home folder that already holds T3 Code's data, uses it,
// points the ways in `data-folder-attempts.ts`, the worktrees folder and an agent's home at that
// data, and fails unless each is refused and the data stays byte for byte the same. Run it after
// `pnpm exec vp run --filter t3 build`.
import * as NodeAssert from "node:assert/strict";
import * as NodeChildProcess from "node:child_process";
import * as NodeEvents from "node:events";
import * as NodeFSP from "node:fs/promises";
import * as NodeNet from "node:net";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeSqlite from "node:sqlite";
import * as NodeUtil from "node:util";

import { attemptsOn, REFUSED, type Places } from "./data-folder-attempts.ts";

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

/** Runs the built command, or a script, to its end: its exit code and everything it printed. */
async function run(args: ReadonlyArray<string>, env: NodeJS.ProcessEnv, script = server) {
  const child = NodeChildProcess.spawn(process.execPath, [script, ...args], {
    env,
    // Nothing here takes long. This only keeps a mistake from hanging the check.
    timeout: 30_000,
  });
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

/** Serves while `use` runs, then stops the server. */
async function whileServing(env: NodeJS.ProcessEnv, use: () => Promise<void>): Promise<void> {
  const port = await findFreePort();
  const args = ["serve", "--host", "127.0.0.1", "--port", String(port)];
  const running = NodeChildProcess.spawn(process.execPath, [server, ...args], {
    env,
    stdio: "ignore",
  });
  const exited = NodeEvents.EventEmitter.once(running, "exit");
  try {
    await waitForPage(`http://127.0.0.1:${port}/`);
    await use();
  } finally {
    running.kill("SIGTERM");
    await exited;
  }
}

/** Uses the app once, then gives T3 Code a real database and makes a hard link to it. */
async function makePlaces(home: string, env: NodeJS.ProcessEnv): Promise<Places> {
  const theirs = NodePath.join(home, ".t3");
  const ours = NodePath.join(home, ".combraton");
  const work = NodePath.join(home, "work");
  await NodeFSP.mkdir(NodePath.join(theirs, "userdata"), { recursive: true });
  await NodeFSP.writeFile(NodePath.join(theirs, "userdata", "settings.json"), '{"keep":true}\n');
  await NodeFSP.mkdir(work);
  const before = await readTree(theirs);
  await whileServing(env, async () => {
    const added = await run(["project", "add", work], env);
    NodeAssert.equal(added.code, 0, added.output);
  });
  NodeAssert.deepEqual(await readTree(theirs), before, "Using the app changed T3 Code's folder.");

  const database = NodePath.join(theirs, "userdata", "statev2.sqlite");
  const source = new NodeSqlite.DatabaseSync(NodePath.join(ours, "userdata", "statev2.sqlite"));
  source.prepare("VACUUM INTO ?").run(database);
  source.close();
  const hardLink = NodePath.join(home, "copy.sqlite");
  await NodeFSP.link(database, hardLink);
  return { theirs, ours, work, hardLink };
}

/** Saves `settings`, starts a thread with `choices`, and gives the answer and the saved settings. */
async function startThread(
  { ours, work }: Places,
  env: NodeJS.ProcessEnv,
  settings: object,
  choices: readonly string[],
) {
  const file = NodePath.join(ours, "userdata", "settings.json");
  await NodeFSP.writeFile(file, `${JSON.stringify(settings)}\n`);
  let output = "";
  const start = ["thread", "start", work, "Say hello", "--wait", "--model", "none"];
  await whileServing(env, async () => {
    output = (await run([...start, ...choices], env)).output;
  });
  const saved = await NodeFSP.readFile(file, "utf8");
  await NodeFSP.rm(file);
  return { output, saved };
}

/** Sets the worktrees folder into T3 Code's and starts a thread that wants a new worktree. */
async function askForWorktree(places: Places, env: NodeJS.ProcessEnv) {
  const identity = ["-c", "user.name=check", "-c", "user.email=check@example.invalid"];
  for (const args of [
    ["init", "--initial-branch", "main"],
    [...identity, "commit", "--allow-empty", "--message", "start"],
  ]) {
    NodeChildProcess.execFileSync("git", ["-C", places.work, ...args], { env, stdio: "ignore" });
  }
  const settings = { worktreesDirectory: "~/.t3/worktrees" };
  const choices = ["--provider", "codex", "--worktree", "main"];
  return (await startThread(places, env, settings, choices)).output;
}

/** Saves an agent whose homes are in T3 Code's folder and starts a thread on it. */
async function askForAgent(places: Places, env: NodeJS.ProcessEnv) {
  const homes = { homePath: "~/.t3/codex-work", shadowHomePath: "~/.t3/codex-work-shadow" };
  const settings = { providerInstances: { work: { driver: "codex", config: homes } } };
  const answer = await startThread(places, env, settings, ["--provider", "work"]);
  const kept = Object.values(homes).every((home) => answer.saved.includes(`"${home}"`));
  return { output: answer.output, kept };
}

/** Tries everything on T3 Code's folder and gives a line for each way that was not stopped. */
async function tryEverything(home: string, env: NodeJS.ProcessEnv): Promise<string[]> {
  const places = await makePlaces(home, env);
  const kept = NodePath.join(home, "kept");
  await NodeFSP.cp(places.theirs, kept, { recursive: true });
  const before = await readTree(places.theirs);
  const problems: string[] = [];

  const judge = async (name: string, output: string, refusal: RegExp) => {
    if (!refusal.test(output)) problems.push(`${name} was not refused: ${output.slice(-300)}`);
    if (NodeUtil.isDeepStrictEqual(await readTree(places.theirs), before)) return;
    problems.push(`${name} changed T3 Code's folder.`);
    // Put it back in place, so the hard link stays one and the next way is judged on its own.
    await NodeFSP.cp(kept, places.theirs, { recursive: true, force: true });
    for (const added of Object.keys(await readTree(places.theirs)).filter((n) => !(n in before))) {
      await NodeFSP.rm(NodePath.join(places.theirs, added), { recursive: true, force: true });
    }
  };
  for (const { name, args, settings, script } of attemptsOn(places)) {
    const { output } = await run(args, { ...env, ...settings }, script);
    await judge(name, output, REFUSED);
    // A refusal is an answer for a person. The scripts are tools for developers and may trace it.
    if (script === undefined && /^\s+at /m.test(output)) {
      problems.push(`${name} printed a stack trace under the refusal.`);
    }
  }
  const answer = await askForWorktree(places, env);
  await judge("the worktrees folder setting", answer, /not in a \.t3 folder/);
  const agent = await askForAgent(places, env);
  // The command does not pass the reason on, only that no thread was started. The app shows it.
  const notStarted = /The operation could not be completed/;
  await judge("an agent's home in settings.json", agent.output, notStarted);
  if (!agent.kept) problems.push("The agent's saved homes were changed.");
  return problems;
}

const home = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "combraton-home-"));
try {
  const env = {
    HOME: home,
    USERPROFILE: home,
    TMPDIR: NodeOS.tmpdir(),
    SHELL: "/bin/sh",
    PATH: [NodePath.dirname(process.execPath), "/usr/bin", "/bin"].join(NodePath.delimiter),
    // A person with T3 Code may have this set. We must not follow it.
    T3CODE_HOME: NodePath.join(home, ".t3"),
    T3CODE_TELEMETRY_ENABLED: "false",
    DO_NOT_TRACK: "1",
  };
  const problems = await tryEverything(home, env);
  for (const problem of problems) process.stderr.write(`${problem}\n`);
  process.stderr.write(`check-data-folder: ${problems.length} problem(s)\n`);
  process.exitCode = problems.length === 0 ? 0 : 1;
} finally {
  await NodeFSP.rm(home, { recursive: true, force: true });
}
