// Downloads the program of this version at the first start, checks it, keeps it, and starts it.
// A background service may enter here too, and then talks to the program over IPC.
import { spawn, spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { combratonHome } from "./home.mjs";
import { BUILD_IT, executable, executableError, install, isComplete, version } from "./install.mjs";

const SUPPORTED = ["darwin-arm64", "linux-arm64", "linux-x64", "win32-arm64", "win32-x64"];
const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"];
// Well inside launchd's 20 s ExitTimeOut, which SIGKILLs only the launcher and orphans the runtime.
const TERMINATE_GRACE_MS = 5_000;

const exitCodeOf = (signal) => 128 + (os.constants.signals[signal] || 1);

/** Installs, and when a signal ends it, cleans up first and then ends as the signal asks. */
async function installOrStop(dir, key) {
  const stop = new AbortController();
  const listeners = SIGNALS.map((signal) => [signal, () => stop.abort(signal)]);
  for (const [signal, listener] of listeners) process.on(signal, listener);
  try {
    await install(dir, key, stop.signal);
  } catch (error) {
    if (!stop.signal.aborted) throw error;
    if (error.stillRuns) process.stderr.write(`combraton: ${error.message}\n`);
  } finally {
    for (const [signal, listener] of listeners) process.off(signal, listener);
  }
  if (!stop.signal.aborted) return;
  process.stderr.write("combraton: stopped.\n");
  process.exit(exitCodeOf(stop.signal.reason));
}

async function main() {
  const key = `${process.platform}-${process.arch}`;
  if (!SUPPORTED.includes(key)) {
    throw new Error(
      `there is no ready Combraton for this computer (${key}), only for ${SUPPORTED.join(", ")}.\n${BUILD_IT}`,
    );
  }
  const dir = path.join(combratonHome(), "runtime", "versions", version);
  if (!isComplete(dir)) await installOrStop(dir, key);

  // Service IPC and signals must reach the child; terminal Ctrl-C already does, so do not forward SIGINT twice.
  const ipc = process.send !== undefined;
  const child = spawn(executable(dir), process.argv.slice(2), {
    stdio: ipc ? ["inherit", "inherit", "inherit", "ipc"] : "inherit",
    // The executable lives in the Combraton home, so this is how it knows npm launched it.
    env: {
      ...process.env,
      COMBRATON_NPM_LAUNCHER_PATH: fileURLToPath(new URL("./combraton.mjs", import.meta.url)),
    },
  });
  if (ipc) {
    process.on("message", (message) => child.connected && child.send(message));
    child.on("message", (message) => process.connected && process.send(message));
    process.on("disconnect", () => child.connected && child.disconnect());
  }
  let force;
  for (const signal of SIGNALS) {
    process.on(signal, () => {
      if (!ipc && signal === "SIGINT") return;
      child.kill(signal);
      force ??= setTimeout(() => killTree(child), TERMINATE_GRACE_MS).unref();
    });
  }
  child.on("error", (error) => fail(executableError(key, error.message)));
  child.on("exit", (code, signal) => process.exit(code ?? exitCodeOf(signal)));
}

/** SIGKILL the runtime and its providers, which a runtime stuck on shutdown never stops. */
function killTree(child) {
  const pids = [child.pid];
  if (process.platform !== "win32") {
    const table =
      spawnSync("ps", ["-A", "-o", "pid=,ppid="], { encoding: "utf8", timeout: 2_000 }).stdout ||
      "";
    const rows = table
      .trim()
      .split("\n")
      .map((line) => line.trim().split(/\s+/).map(Number));
    for (let i = 0; i < pids.length; i++) {
      for (const [pid, ppid] of rows) if (ppid === pids[i]) pids.push(pid);
    }
  }
  for (const pid of pids.slice(1)) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {}
  }
  child.kill("SIGKILL");
}

function fail(error) {
  process.stderr.write(`combraton: ${error.message}\n`);
  process.exit(1);
}

await main().catch(fail);
