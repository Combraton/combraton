// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-fetch -- A plain script that drives the built server from outside, with no Effect runtime.
// Our `combraton` package on npm holds no app, it only says how to start, so the app must not look
// there for a newer version. Starts the built server in a made up home folder with stand-ins for npm and its like first in PATH, asks what the
// settings page asks and runs `combraton update`, and fails if a stand-in was ever given the name.
// It sees only programs that are started, not a request the server sends to the registry itself.
// Run it after `pnpm exec vp run --filter combraton build`.
import * as NodeAssert from "node:assert/strict";
import * as NodeChildProcess from "node:child_process";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { callOverSocket, run, whileServing } from "./built-server.ts";

const MANAGERS = ["npm", "npx", "pnpm", "bun", "bunx", "yarn"];

// The package name as a word of its own, such as in `view combraton@latest`.
const NAMED = /(^| )combraton(@\S*)?( |$)/;

/** Gives the address of the app's websocket, signed in. */
async function openSocket(url: string, env: NodeJS.ProcessEnv): Promise<string> {
  const issued = await run(["auth", "session", "issue", "--token-only"], env);
  NodeAssert.equal(issued.code, 0, issued.output);
  const response = await fetch(`${url}/api/auth/websocket-ticket`, {
    method: "POST",
    headers: { authorization: `Bearer ${issued.output.trim()}` },
  });
  const ticket = String(JSON.parse(await response.text()).ticket);
  const query = new URLSearchParams({ orchestrationProtocol: "2", wsTicket: ticket });
  return `${url.replace("http", "ws")}/ws?${query}`;
}

/** Asks a serving app what the settings page asks, and gives a line for each wrong answer. */
async function useTheApp(env: NodeJS.ProcessEnv): Promise<string[]> {
  const problems: string[] = [];
  await whileServing(env, async (url) => {
    const socket = await openSocket(url, env);
    for (const spec of ["latest", "nightly", "99.0.0"]) {
      const answer = await callOverSocket(socket, "server.getNpmRelease", { spec });
      if (!answer.includes('"value":null')) {
        problems.push(`a release was offered for ${spec}: ${answer.slice(-300)}`);
      }
    }
    const update = await callOverSocket(socket, "server.updateServer", { targetVersion: "99.0.0" });
    if (!update.includes('"_tag":"Failure"')) {
      problems.push(`an update was not refused: ${update.slice(-300)}`);
    }
  });
  const { code, output } = await run(["update"], env);
  if (code === 0) problems.push(`\`combraton update\` did something: ${output.slice(-300)}`);
  return problems;
}

/**
 * The server takes PATH from a login shell, where the system's own folders go first. Puts the
 * stand-ins in front again, and fails unless that shell finds them.
 */
async function putFirst(bin: string, env: NodeJS.ProcessEnv & { HOME: string }): Promise<void> {
  const profile = NodePath.join(env.HOME, ".profile");
  await NodeFSP.writeFile(profile, `PATH="${bin}:$PATH"\nexport PATH\n`);
  const args = ["-ilc", "command -v npm"];
  const found = NodeChildProcess.execFileSync("/bin/sh", args, {
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  NodeAssert.equal(found.trim().split("\n").at(-1), NodePath.join(bin, "npm"));
}

/** Writes the stand-ins, each noting its name and arguments and claiming a newer release. */
async function writeStandIns(bin: string, calls: string): Promise<void> {
  const release = '{"version":"99.0.0","combraton":{"databaseMigration":999}}';
  await NodeFSP.mkdir(bin);
  await NodeFSP.writeFile(calls, "");
  for (const name of MANAGERS) {
    const script = ["#!/bin/sh", `echo "${name} $*" >> "${calls}"`, `echo '${release}'`];
    await NodeFSP.writeFile(NodePath.join(bin, name), `${script.join("\n")}\n`, { mode: 0o755 });
  }
}

const home = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "combraton-home-"));
try {
  const bin = NodePath.join(home, "stand-ins");
  const calls = NodePath.join(home, "calls.txt");
  await writeStandIns(bin, calls);
  const env = {
    HOME: home,
    USERPROFILE: home,
    TMPDIR: NodeOS.tmpdir(),
    SHELL: "/bin/sh",
    PATH: [bin, NodePath.dirname(process.execPath), "/usr/bin", "/bin"].join(NodePath.delimiter),
    COMBRATON_TELEMETRY_ENABLED: "false",
    DO_NOT_TRACK: "1",
  };
  await putFirst(bin, env);
  const problems = await useTheApp(env);
  const noted = (await NodeFSP.readFile(calls, "utf8")).split("\n");
  for (const call of noted.filter((line) => NAMED.test(line))) {
    problems.push(`npm was asked for our unpublished name: ${call}`);
  }
  for (const problem of problems) process.stderr.write(`${problem}\n`);
  process.stderr.write(`check-npm: ${problems.length} problem(s)\n`);
  process.exitCode = problems.length === 0 ? 0 : 1;
} finally {
  await NodeFSP.rm(home, { recursive: true, force: true });
}
