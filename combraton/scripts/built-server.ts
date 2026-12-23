// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-fetch, effecttsgo/global-timers -- A plain script's helpers, with no Effect runtime.
// Runs the built server for the checks that drive it from outside. Nothing of the app is imported.
import * as NodeAssert from "node:assert/strict";
import * as NodeChildProcess from "node:child_process";
import * as NodeEvents from "node:events";
import * as NodeNet from "node:net";
import * as NodePath from "node:path";

// The built program, run as a person would run it.
const server = NodePath.join(import.meta.dirname, "../../apps/server/dist/bin.mjs");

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
export async function run(args: ReadonlyArray<string>, env: NodeJS.ProcessEnv, script = server) {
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

/** Serves while `use` runs, then stops the server. `use` gets the server's address. */
export async function whileServing(
  env: NodeJS.ProcessEnv,
  use: (url: string) => Promise<void>,
): Promise<void> {
  const port = await findFreePort();
  const args = ["serve", "--host", "127.0.0.1", "--port", String(port)];
  const running = NodeChildProcess.spawn(process.execPath, [server, ...args], {
    env,
    stdio: "ignore",
  });
  const exited = NodeEvents.EventEmitter.once(running, "exit");
  try {
    await waitForPage(`http://127.0.0.1:${port}/`);
    await use(`http://127.0.0.1:${port}`);
  } finally {
    running.kill("SIGTERM");
    await exited;
  }
}
