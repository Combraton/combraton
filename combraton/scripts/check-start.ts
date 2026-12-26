// oxlint-disable effecttsgo/node-builtin-import -- A plain script that drives the built server from outside, with no Effect runtime.
// Starts the built server in a made up home folder as a new person does, ends it like a power cut, and
// starts it again on the same data. Fails unless its page answers both times. Run it after
// `pnpm exec vp run --filter combraton build`. It is the one check that also runs on Windows.
import * as NodeAssert from "node:assert/strict";
import * as NodeFS from "node:fs";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { startServer } from "./built-server.ts";

const home = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "combraton-home-"));
const log = NodePath.join(home, "output.txt");
const output = NodeFS.openSync(log, "a");
const env = {
  HOME: home,
  USERPROFILE: home,
  APPDATA: NodePath.join(home, "AppData", "Roaming"),
  LOCALAPPDATA: NodePath.join(home, "AppData", "Local"),
  PATH: process.env.PATH,
  COMBRATON_TELEMETRY_ENABLED: "false",
  DO_NOT_TRACK: "1",
};
try {
  for (const signal of ["SIGKILL", "SIGTERM"] as const) {
    const { ready, stop } = await startServer(env, { output });
    await ready().finally(() => stop(signal));
  }
  NodeAssert.ok(
    NodeFS.existsSync(NodePath.join(home, ".combraton")),
    "Its data is not in the home.",
  );
  process.stderr.write("check-start: 0 problem(s)\n");
} catch (error) {
  process.stderr.write(`${NodeFS.readFileSync(log, "utf8")}\ncheck-start: ${String(error)}\n`);
  process.exitCode = 1;
} finally {
  NodeFS.closeSync(output);
  // Windows lets go of the files of a program only a moment after its end.
  await NodeFSP.rm(home, { recursive: true, force: true, maxRetries: 20 });
}
