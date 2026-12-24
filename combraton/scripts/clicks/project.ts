// oxlint-disable effecttsgo/node-builtin-import -- Plain helpers of the click tests, with no Effect runtime.
// The made up project of a journey, and the made up agents that work in it.
import * as NodeAssert from "node:assert/strict";
import * as NodeChildProcess from "node:child_process";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

import { type Play, PLAY_FILE } from "./agents/play.ts";

const agents = {
  claude: new URL("./agents/claude.ts", import.meta.url),
  codex: new URL("./agents/codex.ts", import.meta.url),
};

/** What the made up project holds before any agent works in it. */
const files = {
  "birds.mjs": `export const birds = ["robin", "wren"];\n`,
  "birds.test.mjs": `import assert from "node:assert";
import { test } from "node:test";
import { birds } from "./birds.mjs";

test("the owl is in the list", () => assert.ok(birds.includes("owl")));
`,
};

/** The command that proves the work. It fails in the project as it is at the start. */
export const PROOF = "node --test birds.test.mjs";

/** The list of birds with the owl in it, which lets the proof pass. */
export const WITH_OWL = `export const birds = ["robin", "wren", "owl"];\n`;

/** Makes a small git project with the play for the made up agents in it. */
export async function makeProject(folder: string, play: Play): Promise<void> {
  await NodeFSP.mkdir(folder);
  const all = { ...files, [PLAY_FILE]: `${JSON.stringify(play, null, 2)}\n` };
  for (const [name, text] of Object.entries(all)) {
    await NodeFSP.writeFile(NodePath.join(folder, name), text);
  }
  const git = (...args: readonly string[]) =>
    NodeChildProcess.execFileSync("git", args, { cwd: folder, stdio: "ignore" });
  git("init", "--initial-branch", "main");
  git("add", "--all");
  const person = ["-c", "user.name=Person", "-c", "user.email=person@example.invalid"];
  git(...person, "commit", "--message", "start");
}

/**
 * Makes a home folder with everything the server may start by name: this Node.js, and our own
 * `claude` and `codex`. It fails when a shell in this home would start any other agent.
 */
export async function makeHome(home: string): Promise<{ readonly path: string }> {
  const programs = NodePath.join(home, "programs");
  await NodeFSP.mkdir(programs);
  await NodeFSP.mkdir(NodePath.join(home, "tmp"));
  await NodeFSP.symlink(process.execPath, NodePath.join(programs, "node"));
  for (const [agent, program] of Object.entries(agents)) {
    const start = `#!/bin/sh\nexec "${process.execPath}" "${NodeURL.fileURLToPath(program)}" "$@"\n`;
    await NodeFSP.writeFile(NodePath.join(programs, agent), start, { mode: 0o755 });
  }
  const path = [programs, "/usr/bin", "/bin"].join(NodePath.delimiter);
  // The app asks the person's shell for the PATH, and on a Mac that puts other folders first.
  await NodeFSP.writeFile(NodePath.join(home, ".profile"), `PATH="${path}"\n`);
  const names = Object.keys(agents);
  const found = NodeChildProcess.execFileSync(
    "/bin/sh",
    ["-lc", names.map((name) => `command -v ${name}`).join(" && ")],
    { env: { HOME: home, PATH: path }, encoding: "utf8" },
  );
  const ours = names.map((name) => `${NodePath.join(programs, name)}\n`).join("");
  NodeAssert.equal(found, ours, "A shell here would not start the made up agents.");
  return { path };
}
