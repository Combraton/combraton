// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-console -- standalone script with no Effect runtime: drives the built app from outside
// Starts the built Combraton.app the way the Dock does, in a made up home folder: takes pictures,
// sends a message to the free replay agent, opens every settings page and writes down every address
// the app asked for. `node apps/desktop/scripts/prove-built-app.ts --out <folder>`. Its window shows
// on the screen for about a minute.
import * as NodeChildProcess from "node:child_process";
import * as NodeEvents from "node:events";
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeTimersPromises from "node:timers/promises";
import * as NodeUtil from "node:util";
import { chromium, type Browser, type Page } from "playwright-core";

const root = NodePath.join(import.meta.dirname, "../../..");
const STEP_TIMEOUT_MS = 90_000;
// Longer than the app's first, short wait for the login shell.
const SLOW_SHELL_SECONDS = 7;
const FIRST_MESSAGE = "Show me a short tour";
const SECOND_MESSAGE = "Show me the tour once more";

const { values } = NodeUtil.parseArgs({
  options: {
    app: { type: "string", default: "release/desktop/mac-arm64/Combraton.app" },
    out: { type: "string" },
  },
});
if (!values.out)
  throw new Error("Usage: prove-built-app.ts --out <folder> [--app <Combraton.app>]");
const out = NodePath.resolve(values.out);
const app = NodePath.resolve(root, values.app);
const executable = NodePath.join(app, "Contents/MacOS/Combraton");
const serverEntry = NodePath.join(app, "Contents/Resources/app.asar/apps/server/dist/bin.mjs");

const scratch = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "combraton-proof-"));
const home = NodePath.join(scratch, "home");
const project = NodePath.join(scratch, "project");
const dataFolder = NodePath.join(home, ".combraton");
/** Every address anything asked for, with who saw it. */
const addresses = new Set<string>();

function write(path: string, content: string, mode = 0o644) {
  NodeFS.mkdirSync(NodePath.dirname(path), { recursive: true });
  NodeFS.writeFileSync(path, content, { mode });
}

// A home with a slow login shell that alone puts `claude` and `codex` on PATH, stand-ins here.
function makeHome() {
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
    NodePath.join(dataFolder, "userdata/settings.json"),
    JSON.stringify({ providerInstances: { devReplay: replay } }),
  );
  NodeFS.mkdirSync(project);
  const git = ["-C", project, "-c", "user.name=test", "-c", "user.email=test@example.invalid"];
  NodeChildProcess.execFileSync("git", ["-C", project, "init", "-q"]);
  NodeChildProcess.execFileSync("git", [...git, "commit", "-q", "--allow-empty", "-m", "start"]);
}

// Notes each request that reaches it and lets none through.
async function startProxy() {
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

// What an app gets from the Dock: a short PATH and nothing of this shell's settings.
const appEnvironment = (proxy: string): NodeJS.ProcessEnv => ({
  HOME: home,
  CFFIXED_USER_HOME: home,
  TMPDIR: NodeOS.tmpdir(),
  SHELL: "/bin/zsh",
  PATH: "/usr/bin:/bin:/usr/sbin:/sbin",
  HTTP_PROXY: proxy,
  HTTPS_PROXY: proxy,
  NO_PROXY: "127.0.0.1,localhost",
  NODE_USE_ENV_PROXY: "1",
});

function launch(proxy: string) {
  const child = NodeChildProcess.spawn(
    executable,
    [
      "--remote-debugging-port=0",
      // Nothing of this run may reach the real Keychain.
      "--use-mock-keychain",
      `--proxy-server=${proxy}`,
      `--log-net-log=${NodePath.join(scratch, "netlog.json")}`,
    ],
    { env: appEnvironment(proxy), stdio: ["ignore", "ignore", "pipe"] },
  );
  const endpoint = new Promise<string>((resolve, reject) => {
    let output = "";
    child.stderr.on("data", (chunk) => {
      output += String(chunk);
      const found = /DevTools listening on (ws:\/\/\S+)/.exec(output)?.[1];
      if (found) resolve(found);
    });
    child.once("exit", (code) => reject(new Error(`The app exited with ${code}:\n${output}`)));
  });
  return { child, endpoint };
}

/** Runs the app's own command line against the server that the window uses. */
function command(proxy: string, ...args: ReadonlyArray<string>) {
  return NodeChildProcess.execFileSync(
    executable,
    [serverEntry, ...args, "--base-dir", dataFolder],
    {
      env: { ...appEnvironment(proxy), ELECTRON_RUN_AS_NODE: "1" },
      encoding: "utf8",
      timeout: STEP_TIMEOUT_MS,
    },
  );
}

async function until(what: string, ready: () => boolean | Promise<boolean>) {
  for (let waited = 0; !(await ready()); waited += 500) {
    if (waited >= STEP_TIMEOUT_MS) throw new Error(`Timed out waiting for ${what}.`);
    await NodeTimersPromises.setTimeout(500);
  }
}

const readIfThere = (path: string) => {
  try {
    return NodeFS.readFileSync(path, "utf8");
  } catch {
    return "";
  }
};

const picture = (page: Page, name: string) =>
  page.screenshot({ path: NodePath.join(out, `${name}.png`) });

/** Sends a second message from the window's own composer and gives the answer it shows. */
async function chat(page: Page, proxy: string) {
  command(proxy, "project", "add", project);
  const agent = ["--provider", "devReplay", "--model", "showcase", "--wait"];
  command(proxy, "thread", "start", project, FIRST_MESSAGE, ...agent);
  // A new home opens on the welcome page, which the stand-ins cannot pass.
  await page.getByText("Start without an agent").click({ timeout: STEP_TIMEOUT_MS });
  await page.locator("li[data-thread-item]").first().click({ timeout: STEP_TIMEOUT_MS });
  const answers = page.locator('[data-message-role="assistant"]');
  await answers.first().waitFor({ timeout: STEP_TIMEOUT_MS });
  const before = await answers.count();
  const composer = page.locator('[contenteditable="true"]').last();
  await composer.click();
  await composer.pressSequentially(SECOND_MESSAGE);
  await composer.press("Enter");
  await until("a second answer", async () => (await answers.count()) > before);
  let last = "";
  await until("the answer to end", async () => {
    await NodeTimersPromises.setTimeout(3000);
    const now = await answers.last().innerText();
    const ended = now === last && now !== "";
    last = now;
    return ended;
  });
  await picture(page, "chat");
  return last;
}

/** Opens each settings page that the web app has, and keeps a picture of each. */
async function openSettings(page: Page) {
  const pages = NodeFS.readdirSync(NodePath.join(root, "apps/web/src/routes"))
    .map((file) => /^_chat\.settings\.([\w-]+)\.tsx$/.exec(file)?.[1])
    .filter((name) => name !== undefined);
  for (const name of pages) {
    // The desktop app keeps the page's address after `#`.
    await page.evaluate((path) => {
      location.hash = path;
    }, `/settings/${name}`);
    await NodeTimersPromises.setTimeout(1500);
    const shown = new URL(page.url()).hash;
    if (!shown.startsWith("#/settings")) throw new Error(`Settings ${name} did not open: ${shown}`);
    await picture(page, `settings-${name}`);
  }
  return pages.length;
}

async function drive(browser: Browser, proxy: string) {
  const context = browser.contexts()[0];
  if (!context) throw new Error("The app exposed no browser context over DevTools.");
  context.on("request", (request) => addresses.add(`window ${request.url().split("?")[0]}`));
  const page = context.pages()[0] ?? (await context.waitForEvent("page"));
  const replayModels = NodePath.join(dataFolder, "caches/devReplay.json");
  await until("the replay agent", () => readIfThere(replayModels).includes("showcase"));
  await page.waitForLoadState("load");
  await NodeTimersPromises.setTimeout(3000);
  await picture(page, "first-window");
  console.log(`Window title: ${await page.title()}`);
  const answer = await chat(page, proxy);
  console.log(`The agent answered:\n${answer}\n`);
  console.log(`Settings pages opened: ${await openSettings(page)}`);
  const cache = readIfThere(NodePath.join(dataFolder, "userdata/shell-environment-cache.json"));
  console.log(`PATH from the slow login shell was found: ${cache.includes("/home/tools")}`);
}

// Stops only the process this script started, and waits for it.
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

NodeFS.mkdirSync(out, { recursive: true });
makeHome();
const proxy = await startProxy();
const { child, endpoint } = launch(proxy.url);
console.log(`Started the app, process ${child.pid}, home ${home}`);
// Whatever ends this script, the app it started does not stay running.
process.once("exit", () => child.kill("SIGKILL"));
let browser: Browser | undefined;
try {
  browser = await chromium.connectOverCDP(await endpoint, { timeout: STEP_TIMEOUT_MS });
  await drive(browser, proxy.url);
} finally {
  await browser?.close().catch(() => {});
  await stop(child);
  proxy.close();
  const netlog = readIfThere(NodePath.join(scratch, "netlog.json"));
  for (const [, url] of netlog.matchAll(/"url":"([^"?]+)/g)) addresses.add(`chromium ${url}`);
  write(NodePath.join(out, "addresses/addresses.txt"), `${[...addresses].sort().join("\n")}\n`);
  NodeFS.cpSync(NodePath.join(dataFolder, "userdata/logs"), NodePath.join(out, "logs"), {
    recursive: true,
    force: true,
  });
  NodeFS.rmSync(scratch, { recursive: true, force: true, maxRetries: 5 });
}
