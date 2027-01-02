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
export async function findFreePort(): Promise<number> {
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

/** Waits until the server answers with its page. Before that, it may answer that it is starting. */
export async function waitForPage(
  url: string,
  running: NodeChildProcess.ChildProcess,
): Promise<void> {
  for (let attempt = 0; attempt < 300; attempt++) {
    NodeAssert.equal(running.exitCode, null, "The server ended while it started.");
    const page = await fetch(url).then(
      (response) => (response.ok ? response.text() : ""),
      () => "",
    );
    if (page.includes("<html")) return;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  NodeAssert.fail(`The server did not answer at ${url}.`);
}

/** Calls one method over the app's websocket and gives everything the server sent until the end. */
export function callOverSocket(
  socketUrl: string,
  method: string,
  payload: object = {},
): Promise<string> {
  const socket = new WebSocket(socketUrl);
  return new Promise((resolve, reject) => {
    let received = "";
    // Nothing here takes long. A call without an answer must fail the check, not hang it.
    const limit = setTimeout(() => {
      reject(new Error(`No answer to ${method} after 30 seconds.`));
      socket.close();
    }, 30_000);
    socket.addEventListener("open", () => {
      const request = { _tag: "Request", id: "1", tag: method, payload, headers: [] };
      socket.send(JSON.stringify(request));
    });
    socket.addEventListener("message", (event) => {
      received += `${String(event.data)}\n`;
      // A method that reports progress waits until each part is acknowledged.
      if (received.includes('"_tag":"Exit"')) socket.close();
      else socket.send(JSON.stringify({ _tag: "Ack", requestId: "1" }));
    });
    socket.addEventListener("close", () => {
      clearTimeout(limit);
      resolve(received);
    });
    socket.addEventListener("error", () => reject(new Error(`The socket for ${method} failed.`)));
  });
}

/** A server that was started, and how to stop it. */
export interface BuiltServer {
  readonly url: string;
  /** Waits until it answers. */
  readonly ready: () => Promise<void>;
  /** "SIGTERM" lets it finish what it does. "SIGKILL" ends it at once, like a power cut. */
  readonly stop: (signal: "SIGTERM" | "SIGKILL") => Promise<void>;
}

/**
 * Starts the server, and gives it back before it answers, so that it can be stopped at any moment.
 * What it prints goes to `output`, an open file.
 */
export async function startServer(
  env: NodeJS.ProcessEnv,
  { port, output }: { readonly port?: number; readonly output?: number } = {},
): Promise<BuiltServer> {
  const url = `http://127.0.0.1:${port ?? (await findFreePort())}`;
  const args = ["serve", "--host", "127.0.0.1", "--port", new URL(url).port];
  const running = NodeChildProcess.spawn(process.execPath, [server, ...args], {
    env,
    stdio: ["ignore", output ?? "ignore", output ?? "ignore"],
  });
  const exited = NodeEvents.EventEmitter.once(running, "exit");
  const stop = async (signal: "SIGTERM" | "SIGKILL") => {
    running.kill(signal);
    // A server that does not listen to the first signal must not hang the check.
    const tooLong = setTimeout(() => running.kill("SIGKILL"), 10_000);
    await exited;
    clearTimeout(tooLong);
  };
  return { url, ready: () => waitForPage(url, running), stop };
}

/** Serves while `use` runs, then stops the server. `use` gets the server's address. */
export async function whileServing(
  env: NodeJS.ProcessEnv,
  use: (url: string) => Promise<void>,
): Promise<void> {
  const { url, ready, stop } = await startServer(env);
  try {
    await ready();
    await use(url);
  } finally {
    await stop("SIGTERM");
  }
}
