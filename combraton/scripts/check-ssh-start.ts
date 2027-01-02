// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-fetch -- A plain script that runs what the Mac app sends to another computer, with no Effect runtime.
// The Mac app can set up another computer over SSH. It sends a script there, which downloads the program of
// the app's own version from our releases. So the files of a release change what an installed app can do.
// This runs that script here, in a made up home folder, without SSH: first against a release that holds no
// programs, then against one that does: `node combraton/scripts/check-ssh-start.ts <folder> <version>`.
// The script takes our usual port, so run it only on a computer where Combraton does not run.
import * as NodeAssert from "node:assert/strict";
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { serveRelease } from "./release-server.ts";

NodeAssert.ok(
  process.env.CI,
  "This takes the port of a running Combraton, so it runs at GitHub only.",
);
const [folder = "", version = ""] = process.argv.slice(2);
NodeAssert.ok(folder && version, "Give the folder with the files, and the version.");

// Loaded by its address, because this package has no need of Effect, which that file brings along.
const tunnel = new URL("../../packages/ssh/src/tunnel.ts", import.meta.url).href;
const { buildRemoteLaunchScript } = (await import(tunnel)) as {
  buildRemoteLaunchScript: (runner: { archiveVersion: string; releaseBaseUrl: string }) => string;
};

const home = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "combraton-other-computer-"));
const release = await serveRelease(folder, version);

/** Runs the script as the shell of the other computer does, where no Node is in PATH. */
function launch() {
  const result = NodeChildProcess.spawn("sh", ["-s", "--", "made-up-computer"], {
    env: { HOME: home, PATH: "/usr/bin:/bin", COMBRATON_TELEMETRY_ENABLED: "false" },
    stdio: ["pipe", "pipe", "pipe"],
  });
  result.stdin.end(
    buildRemoteLaunchScript({ archiveVersion: version, releaseBaseUrl: release.url }),
  );
  let output = "";
  result.stdout.on("data", (chunk) => (output += String(chunk)));
  result.stderr.on("data", (chunk) => (output += String(chunk)));
  return new Promise<{ code: number | null; output: string }>((resolve) => {
    // Not "close": the server that it starts goes on and keeps the log open.
    result.on("exit", (code) => resolve({ code, output }));
  });
}

try {
  release.sums = "none";
  const before = await launch();
  process.stderr.write(`Without programs (ended with ${before.code}):\n${before.output}\n`);
  NodeAssert.equal(before.code, 1);
  NodeAssert.match(before.output, /publishes no download for a remote computer yet/);

  release.sums = "true";
  const after = await launch();
  process.stderr.write(`With programs (ended with ${after.code}):\n${after.output}\n`);
  NodeAssert.equal(after.code, 0);
  const port = Number(/"remotePort":(\d+)/.exec(after.output)?.[1]);
  const page = await (await fetch(`http://127.0.0.1:${port}/`)).text();
  NodeAssert.match(page, /<html/);
  const state = NodePath.join(home, ".combraton/ssh-launch/made-up-computer");
  process.kill(Number(NodeFS.readFileSync(NodePath.join(state, "pid"), "utf8")), "SIGTERM");
  process.stderr.write("check-ssh-start: 0 problem(s)\n");
} catch (error) {
  process.stderr.write(`check-ssh-start: ${String(error)}\n`);
  process.exitCode = 1;
} finally {
  release.close();
  await NodeFSP.rm(home, { recursive: true, force: true, maxRetries: 20 });
}
