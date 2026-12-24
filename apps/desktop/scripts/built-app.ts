// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-console -- standalone helper with no Effect runtime: drives the built app from outside
// One run of the built Combraton.app the way the Dock starts it, in a made up home folder, with the
// free replay agent and a proxy that lets no request through. Both proofs of the app use it.
import * as NodeChildProcess from "node:child_process";
import * as NodeEvents from "node:events";
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeTimersPromises from "node:timers/promises";
import { chromium, type Browser } from "playwright-core";

export const root = NodePath.join(import.meta.dirname, "../../..");
export const STEP_TIMEOUT_MS = 90_000;
// Longer than the app's first, short wait for the login shell.
const SLOW_SHELL_SECONDS = 7;

export function write(path: string, content: string, mode = 0o644) {
  NodeFS.mkdirSync(NodePath.dirname(path), { recursive: true });
  NodeFS.writeFileSync(path, content, { mode });
}

export const readIfThere = (path: string) => {
  try {
    return NodeFS.readFileSync(path, "utf8");
  } catch {
    return "";
  }
};

export async function until(what: string, ready: () => boolean | Promise<boolean>) {
  for (let waited = 0; !(await ready()); waited += 500) {
    if (waited >= STEP_TIMEOUT_MS) throw new Error(`Timed out waiting for ${what}.`);
    await NodeTimersPromises.setTimeout(500);
  }
}

// Notes each request that reaches it and lets none through.
async function startProxy(addresses: Set<string>) {
  const proxy = NodeHttp.createServer((request, response) => {
    addresses.add(`proxy ${request.url}`);
    response.writeHead(502).end();
  });
  proxy.on("connect", (request, socket) => {
    // The app drops the connection when it is refused, which is no fault of this run.
    socket.on("error", () => {});
    addresses.add(`proxy https://${request.url}`);
    socket.end("HTTP/1.1 502 Bad Gateway\r\n\r\n");
  });
  proxy.listen(0, "127.0.0.1");
  await NodeEvents.EventEmitter.once(proxy, "listening");
  const address = proxy.address();
  if (typeof address !== "object" || address === null) throw new Error("The proxy has no port.");
  return { url: `http://127.0.0.1:${address.port}`, close: () => proxy.close() };
}

// A home with a slow login shell that alone puts `claude` and `codex` on PATH, stand-ins here.
function makeHome(home: string, project: string, files: Readonly<Record<string, string>>) {
  write(
    NodePath.join(home, ".zshrc"),
    `sleep ${SLOW_SHELL_SECONDS}\nexport PATH="$HOME/tools:$PATH"\n`,
  );
  write(NodePath.join(home, "tools/claude"), "#!/bin/sh\necho '9.9.9 (Claude Code)'\n", 0o755);
  write(NodePath.join(home, "tools/codex"), "#!/bin/sh\necho 'codex-cli 9.9.9'\n", 0o755);
  const replay = {
    driver: "acpRegistry",
    displayName: "Replay (dev)",
    enabled: true,
    config: {
      source: "local",
      commandPath: process.execPath,
      commandArgs: [NodePath.join(root, "apps/server/scripts/dev-replay-agent.ts")],
    },
  };
  write(
    NodePath.join(home, ".combraton/userdata/settings.json"),
    JSON.stringify({ providerInstances: { devReplay: replay } }),
  );
  NodeFS.mkdirSync(project);
  for (const [name, content] of Object.entries(files)) write(NodePath.join(project, name), content);
  const git = ["-C", project, "-c", "user.name=test", "-c", "user.email=test@example.invalid"];
  NodeChildProcess.execFileSync("git", ["-C", project, "init", "-q"]);
  NodeChildProcess.execFileSync("git", [...git, "add", "-A"]);
  NodeChildProcess.execFileSync("git", [...git, "commit", "-q", "--allow-empty", "-m", "start"]);
}

/**
 * A made up home, project and proxy for the app at `app`. `files` are committed to the project.
 * `finish` writes the addresses and logs to `out` and removes the run's folder.
 */
export async function prepareRun(options: {
  readonly app: string;
  readonly out: string;
  readonly files?: Readonly<Record<string, string>>;
}) {
  const out = NodePath.resolve(options.out);
  const app = NodePath.resolve(root, options.app);
  const executable = NodePath.join(app, "Contents/MacOS/Combraton");
  const serverEntry = NodePath.join(app, "Contents/Resources/app.asar/apps/server/dist/bin.mjs");
  const scratch = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "combraton-proof-"));
  const home = NodePath.join(scratch, "home");
  const project = NodePath.join(scratch, "project");
  const dataFolder = NodePath.join(home, ".combraton");
  /** Every address anything asked for, with who saw it. */
  const addresses = new Set<string>();
  NodeFS.mkdirSync(out, { recursive: true });
  makeHome(home, project, options.files ?? {});
  const proxy = await startProxy(addresses);

  // What an app gets from the Dock: a short PATH and nothing of this shell's settings.
  const environment: NodeJS.ProcessEnv = {
    HOME: home,
    CFFIXED_USER_HOME: home,
    TMPDIR: NodeOS.tmpdir(),
    SHELL: "/bin/zsh",
    PATH: "/usr/bin:/bin:/usr/sbin:/sbin",
    HTTP_PROXY: proxy.url,
    HTTPS_PROXY: proxy.url,
    NO_PROXY: "127.0.0.1,localhost",
    NODE_USE_ENV_PROXY: "1",
  };
  const launchArguments = [
    "--remote-debugging-port=0",
    // Nothing of this run may reach the real Keychain.
    "--use-mock-keychain",
    // This Mac's Chromium hangs on a picture when the GPU has a process of its own.
    "--in-process-gpu",
    `--proxy-server=${proxy.url}`,
  ];
  const running = new Set<NodeChildProcess.ChildProcess>();
  // Whatever ends the script, no app that it started stays running.
  process.once("exit", () => running.forEach((child) => child.kill("SIGKILL")));

  /** Stops only a process this run started, and waits for it. */
  async function stop(child: NodeChildProcess.ChildProcess) {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const exited = NodeEvents.EventEmitter.once(child, "exit");
    child.kill("SIGTERM");
    const done = await Promise.race([
      exited.then(() => true),
      NodeTimersPromises.setTimeout(20_000, false, { ref: false }),
    ]);
    if (!done) child.kill("SIGKILL");
  }

  /** Starts the app and connects to its window. */
  async function start() {
    const netlog = NodePath.join(scratch, `netlog-${addresses.size}-${running.size}.json`);
    const child = NodeChildProcess.spawn(
      executable,
      [...launchArguments, `--log-net-log=${netlog}`],
      { env: environment, stdio: ["ignore", "ignore", "pipe"] },
    );
    running.add(child);
    const endpoint = new Promise<string>((resolve, reject) => {
      let output = "";
      child.stderr.on("data", (chunk) => {
        output += String(chunk);
        const found = /DevTools listening on (ws:\/\/\S+)/.exec(output)?.[1];
        if (found) resolve(found);
      });
      child.once("exit", (code) => reject(new Error(`The app exited with ${code}:\n${output}`)));
    });
    console.log(`Started the app, process ${child.pid}, home ${home}`);
    const url = await endpoint;
    return { child, connect: () => connect(url), ...(await connect(url)) };
  }

  // While something is connected, the page counts as the one in front, whatever its window does.
  async function connect(url: string) {
    const browser: Browser = await chromium.connectOverCDP(url, { timeout: STEP_TIMEOUT_MS });
    const context = browser.contexts()[0];
    if (!context) throw new Error("The app exposed no browser context over DevTools.");
    context.on("request", (request) => addresses.add(`window ${request.url().split("?")[0]}`));
    const page = context.pages()[0] ?? (await context.waitForEvent("page"));
    return { browser, page };
  }

  /** Opens the app a second time, as macOS does for a link. The running one takes it over. */
  function open(link: string) {
    NodeChildProcess.spawnSync(executable, [...launchArguments, link], {
      env: environment,
      timeout: STEP_TIMEOUT_MS,
    });
  }

  /** Runs the app's own command line against the server that the window uses. */
  function command(...args: ReadonlyArray<string>) {
    return NodeChildProcess.execFileSync(
      executable,
      [serverEntry, ...args, "--base-dir", dataFolder],
      {
        env: { ...environment, ELECTRON_RUN_AS_NODE: "1" },
        encoding: "utf8",
        timeout: STEP_TIMEOUT_MS,
      },
    );
  }

  async function finish() {
    for (const child of running) await stop(child);
    proxy.close();
    for (const file of NodeFS.readdirSync(scratch).filter((name) => name.startsWith("netlog-"))) {
      const netlog = readIfThere(NodePath.join(scratch, file));
      for (const [, url] of netlog.matchAll(/"url":"([^"?]+)/g)) addresses.add(`chromium ${url}`);
    }
    write(NodePath.join(out, "addresses/addresses.txt"), `${[...addresses].sort().join("\n")}\n`);
    NodeFS.cpSync(NodePath.join(dataFolder, "userdata/logs"), NodePath.join(out, "logs"), {
      recursive: true,
      force: true,
    });
    NodeFS.rmSync(scratch, { recursive: true, force: true, maxRetries: 5 });
  }

  return { out, home, project, dataFolder, start, stop, open, command, finish };
}
