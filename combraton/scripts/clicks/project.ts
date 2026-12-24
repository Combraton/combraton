// oxlint-disable effecttsgo/node-builtin-import -- Plain helpers of the click tests, with no Effect runtime.
// The made up project of a journey, and the made up agents that work in it.
import * as NodeAssert from "node:assert/strict";
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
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

/** Keeps the person's own git settings out: a signature, a hook or a template would change a journey. */
export const NO_GIT_SETTINGS = { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };

/** Runs git in this folder and gives back what it prints. */
export const git = (folder: string, ...args: readonly string[]): string =>
  NodeChildProcess.execFileSync("git", args, {
    cwd: folder,
    env: { PATH: process.env.PATH, ...NO_GIT_SETTINGS },
    encoding: "utf8",
  });

/** Makes a small git project with the play for the made up agents in it. */
export async function makeProject(folder: string, play: Play): Promise<void> {
  await NodeFSP.mkdir(folder);
  const all = { ...files, [PLAY_FILE]: `${JSON.stringify(play, null, 2)}\n` };
  for (const [name, text] of Object.entries(all)) {
    await NodeFSP.writeFile(NodePath.join(folder, name), text);
  }
  git(folder, "init", "--initial-branch", "main");
  git(folder, "add", "--all");
  const person = ["-c", "user.name=Person", "-c", "user.email=person@example.invalid"];
  git(folder, ...person, "commit", "--message", "start");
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
  // The app asks the person's shell for the PATH, and on a Mac that puts other folders first. When
  // that shell does not answer, it asks bash or zsh.
  for (const file of [".profile", ".zprofile"]) {
    await NodeFSP.writeFile(NodePath.join(home, file), `PATH="${path}"\n`);
  }
  const names = Object.keys(agents);
  const ours = names.map((name) => `${NodePath.join(programs, name)}\n`).join("");
  for (const shell of ["/bin/sh", "/bin/bash", "/bin/zsh"].filter(NodeFS.existsSync)) {
    const find = names.map((name) => `command -v ${name}`).join(" && ");
    const found = NodeChildProcess.execFileSync(shell, ["-lc", find], {
      env: { HOME: home, PATH: path },
      encoding: "utf8",
    });
    NodeAssert.equal(found, ours, `${shell} would not start the made up agents here.`);
  }
  return { path };
}
