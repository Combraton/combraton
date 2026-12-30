// oxlint-disable effecttsgo/node-builtin-import -- Plain helpers of the click tests, with no Effect runtime.
// What every journey starts with: its own project, home folder and server, and the app open in a
// browser. It also looks at what no journey may do: errors on the page, and calls to other hosts.
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { expect, type Page, test as base } from "playwright/test";

import { type BuiltServer, run, startServer } from "../built-server.ts";
import { namesAsked, type Play } from "./agents/play.ts";
import { clockAt } from "./clock.ts";
import { makeHome, makeProject, NO_GIT_SETTINGS } from "./project.ts";

/** What a journey can use besides the page. */
export interface Journey {
  readonly page: Page;
  /** The folder of the made up project. */
  readonly folder: string;
  /** What the made up agents were asked so far, by the names in the play. */
  readonly asked: () => readonly string[];
  /** Ends the server at once, as a power cut would. */
  readonly cutOff: () => Promise<void>;
  /** Starts it again at the same address. With `at` its clock then shows that moment, and goes on. */
  readonly startAgain: (at?: Date) => Promise<void>;
}
function environment(home: string, path: string): NodeJS.ProcessEnv {
  return {
    HOME: home,
    TMPDIR: NodePath.join(home, "tmp"),
    SHELL: "/bin/sh",
    LANG: "en_US.UTF-8",
    PATH: path,
    COMBRATON_HOME: NodePath.join(home, "data"),
    COMBRATON_TELEMETRY_ENABLED: "false",
    DO_NOT_TRACK: "1",
    ...NO_GIT_SETTINGS,
  };
}

// Two errors that the browser itself writes, and that are no fault of the page: it opens its socket
// while the pairing link still signs it in, and it asks for a server that a journey has cut off. The
// server answers 503 while it starts.
const earlySocket = /^WebSocket connection to .* failed: HTTP Authentication failed/;
const noServer =
  /net::ERR_(CONNECTION_\w+|SOCKET_NOT_CONNECTED|EMPTY_RESPONSE|INCOMPLETE_CHUNKED_ENCODING)|status of 503/;

/** What no journey may do: errors on the page, and requests that leave this computer. */
interface Watch {
  readonly problems: readonly string[];
  /** From now on the page may say that it does not reach the server. */
  readonly expectNoServer: () => void;
}

function watchPage(page: Page, host: string): Watch {
  const problems: string[] = [];
  let cutOff = false;
  page.on("pageerror", (error) => problems.push(`Error on the page: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const { pathname } = new URL(page.url());
    if (pathname === "/pair" && earlySocket.test(message.text())) return;
    if (cutOff && noServer.test(message.text())) return;
    problems.push(`Error in the console at ${pathname}: ${message.text()}`);
  });
  const look = (address: string) => {
    const url = new URL(address);
    if (/^(https?|wss?):$/.test(url.protocol) && url.host !== host) {
      problems.push(`A request went to another host: ${address}`);
    }
  };
  page.on("request", (request) => look(request.url()));
  page.on("websocket", (socket) => look(socket.url()));
  return { problems, expectNoServer: () => (cutOff = true) };
}

async function pair(page: Page, url: string, env: NodeJS.ProcessEnv): Promise<void> {
  // The server answers its page a moment before commands can find it.
  const found = async () => {
    const { output } = await run(["pair", "--base-dir", env.COMBRATON_HOME ?? ""], env);
    return /Pairing URL: \S+(\/pair#token=\S+)/.exec(output)?.[1];
  };
  let address: string | undefined;
  await expect.poll(async () => (address = await found())).toBeDefined();
  await page.goto(`${url}${address}`);
}

// The server stops only after Playwright has taken its picture of a red journey. Otherwise the picture
// would show a page that has lost its server.
const test = base.extend<{ readonly atTheEnd: (job: () => Promise<void>) => void }>({
  // oxlint-disable-next-line no-empty-pattern -- Playwright reads the names of the fixtures here.
  atTheEnd: async ({}, use) => {
    const jobs: (() => Promise<void>)[] = [];
    await use((job) => jobs.push(job));
    for (const job of jobs.toReversed()) await job();
  },
});

async function openApp(
  page: Page,
  about: { readonly url: string; readonly folder: string; readonly env: NodeJS.ProcessEnv },
): Promise<void> {
  const { url, folder, env } = about;
  await test.step("open the app", async () => {
    await pair(page, url, env);
    await expect(page.getByRole("heading", { name: "2 agents ready" })).toBeVisible();
    await page.getByRole("button", { name: "Start", exact: true }).click();
    const added = await run(
      ["project", "add", folder, "--base-dir", env.COMBRATON_HOME ?? ""],
      env,
    );
    expect(added.code, added.output).toBe(0);
  });
}

/** One journey of a person through the built app. `play` says what the made up agents do in it. */
export function journey(name: string, play: Play, walk: (journey: Journey) => Promise<void>): void {
  test(name, async ({ page, atTheEnd }, testInfo) => {
    const home = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "combraton-clicks-"));
    atTheEnd(() => NodeFSP.rm(home, { recursive: true, force: true }));
    const folder = NodePath.join(home, "birds");
    const env = environment(home, (await makeHome(home)).path);
    await makeProject(folder, play);
    const output = await NodeFSP.open(testInfo.outputPath("server.log"), "a");
    atTheEnd(() => output.close());

    let server: BuiltServer = await startServer(env, { output: output.fd });
    atTheEnd(() => server.stop("SIGTERM"));
    const { url } = server;
    await test.step("start the app", server.ready);
    const watch = watchPage(page, new URL(url).host);
    await openApp(page, { url, folder, env });
    const cutOff = () => {
      watch.expectNoServer();
      return server.stop("SIGKILL");
    };
    const startAgain = async (at?: Date) => {
      const port = Number(new URL(url).port);
      server = await startServer({ ...env, ...(at && clockAt(at)) }, { port, output: output.fd });
      await server.ready();
    };
    await walk({ page, folder, asked: () => namesAsked(home), cutOff, startAgain });
    expect(watch.problems).toEqual([]);
  });
}
