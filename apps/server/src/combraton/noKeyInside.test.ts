// Who may get a key from a command. This test is the command, so the program that started the test plays the
// server that started an agent, and another program plays the server in the person's other terminal.
// oxlint-disable effecttsgo/node-builtin-import -- the test needs real programs and their numbers
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import type * as NodeNet from "node:net";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { ORCHESTRATION_PROTOCOL_VERSION } from "@combraton-base/contracts";
import * as NetService from "@combraton-base/shared/Net";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import { FetchHttpClient } from "effect/http";
import * as TestConsole from "effect/testing/TestConsole";

import { runCliWith } from "../binCli.ts";
import { processesIn, readProcesses, refuseInside } from "./noKeyInside.ts";

const layerCommand = Layer.mergeAll(
  NodeServices.layer,
  NodeCrypto.layer,
  NetService.layer,
  FetchHttpClient.layer,
  TestConsole.layer,
);

const environment = {
  environmentId: "a-server",
  label: "a server",
  platform: { os: "linux", arch: "x64" },
  serverVersion: "0.0.1",
  orchestrationProtocolVersion: ORCHESTRATION_PROTOCOL_VERSION,
  capabilities: { repositoryIdentity: true },
};

/** A data folder whose server answers, and has this number. */
const folderOf = Effect.fnUntraced(function* (pid: number) {
  const server = NodeHttp.createServer((_request, response) =>
    response.setHeader("content-type", "application/json").end(JSON.stringify(environment)),
  );
  yield* Effect.acquireRelease(
    Effect.promise(() => new Promise<void>((done) => server.listen(0, "127.0.0.1", done))),
    () => Effect.sync(() => server.close()),
  );
  const { port } = server.address() as NodeNet.AddressInfo;
  const folder = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "a data folder é "));
  yield* Effect.addFinalizer(() => Effect.sync(() => NodeFS.rmSync(folder, { recursive: true })));
  NodeFS.mkdirSync(NodePath.join(folder, "userdata"));
  const running = { version: 1, pid, port, origin: `http://127.0.0.1:${port}`, startedAt: "" };
  const file = NodePath.join(folder, "userdata", "server-runtime.json");
  NodeFS.writeFileSync(file, JSON.stringify(running));
  return folder;
});

/** What the command printed, or why it did not. */
const run = Effect.fnUntraced(function* (command: readonly string[], server: number) {
  const folder = yield* folderOf(server);
  const exit = yield* Effect.exit(
    runCliWith([...command, "--base-dir", folder], { version: "0.0.0" }),
  );
  const printed = (yield* TestConsole.logLines).join("\n");
  const database = NodeFS.existsSync(NodePath.join(folder, "userdata", "statev2.sqlite"));
  const wrongInput = (yield* TestConsole.errorLines).join("\n");
  return { printed, wrongInput, database, why: Exit.isFailure(exit) ? String(exit.cause) : null };
});

// Asked in another way than the code does it, so that both must be right.
const parentOf = (pid: number) => {
  const [program, args] =
    NodePath.sep === "\\"
      ? [
          "powershell.exe",
          [
            "-NoProfile",
            "-Command",
            `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").ParentProcessId`,
          ],
        ]
      : ["ps", ["-o", "ppid=", "-p", String(pid)]];
  return Number(NodeChildProcess.execFileSync(program, args, { encoding: "utf8" }));
};

// The first start of PowerShell on a fresh machine can take longer than the code waits for it, and then
// the code rightly gives no key, for another reason. So it starts once before the tests, without a limit.
if (NodePath.sep === "\\") parentOf(process.pid);

const another = Effect.acquireRelease(
  Effect.sync(() =>
    NodeChildProcess.spawn(process.execPath, ["-e", "setTimeout(() => {}, 60_000)"], {
      stdio: "ignore",
    }),
  ),
  (program) => Effect.sync(() => program.kill()),
);

const commands = [
  ["pair"],
  ["auth", "session", "issue", "--token-only"],
  ["auth", "pairing", "create"],
];

describe.each(commands.map((command) => [command.join(" "), command] as const))(
  "%s",
  (_, command) => {
    it.live("gives no key to a program that the running server started", () =>
      Effect.gen(function* () {
        const { printed, database, why } = yield* run(command, process.ppid);
        expect(why).toContain("Combraton itself started this command");
        expect(why).toContain("in a terminal outside of Combraton");
        expect(printed).toBe("");
        expect(database).toBe(false);
      }).pipe(Effect.scoped, Effect.provide(layerCommand)),
    );

    it.live("gives a key to a person beside the server, in another terminal", () =>
      Effect.gen(function* () {
        const { pid } = yield* another;
        const { printed, why } = yield* run(command, pid ?? 0);
        expect(why).toBeNull();
        expect(printed.length).toBeGreaterThan(20);
      }).pipe(Effect.scoped, Effect.provide(layerCommand)),
    );
  },
);

it.live("looks past the shell of an agent, at every parent", () =>
  Effect.gen(function* () {
    const further = parentOf(process.ppid);
    expect(further).toBeGreaterThan(0);
    expect((yield* Effect.flip(refuseInside(further))).why).toBe("inside");
    // It is no parent of itself, and the program that runs beside it is none.
    yield* refuseInside(process.pid);
    yield* refuseInside((yield* another).pid ?? 0);
  }).pipe(Effect.scoped),
);

it.live("gives no key when nobody can say which program started it", () =>
  Effect.gen(function* () {
    const noProgram = () => {
      throw new Error("There is no such program.");
    };
    for (const read of [noProgram, () => () => undefined]) {
      const { why, message } = yield* Effect.flip(refuseInside(process.pid, read));
      expect(why).toBe("unknown");
      expect(message).toContain("Settings → Sharing & access");
    }
  }),
);

// On Windows a process keeps the number of its parent when that one has ended, and a new program can get
// the number. No real process has the numbers from 5 million on.
describe("a number that Windows has given to another program", () => {
  const [terminal, server] = [5_000_001, 5_000_002];
  // Ticks of a real day: two that differ by one are the same as a JavaScript number.
  const at = (tick: number) => 638_712_345_678_901_230n + BigInt(tick);
  type Row = readonly [pid: number, parent: number, started: bigint | undefined];
  const listOf = (...rows: readonly Row[]) => {
    const lines = rows.map(([pid, parent, started]) => `${pid} ${parent} ${started ?? ""}\r\n`);
    return () => processesIn(lines.join(""));
  };
  const me: Row = [process.pid, process.ppid, at(9)];
  const shell: Row = [process.ppid, terminal, at(7)];

  it.effect("finds the server above, when everything started in order", () =>
    Effect.gen(function* () {
      const read = listOf(me, shell, [terminal, server, at(5)], [server, 4, at(3)]);
      expect((yield* Effect.flip(refuseInside(server, read))).why).toBe("inside");
      expect((yield* Effect.flip(refuseInside(terminal, read))).why).toBe("inside");
    }),
  );

  it.effect("does not take a program that started later for a parent, nor those above it", () =>
    Effect.gen(function* () {
      const read = listOf(me, shell, [terminal, server, at(8)], [server, 4, at(3)]);
      yield* refuseInside(terminal, read);
      yield* refuseInside(server, read);
    }),
  );

  it.effect.each<[string, bigint | undefined, bigint | undefined]>([
    ["its own start is not known", undefined, at(8)],
    ["the start of its parent is not known", at(7), undefined],
    ["both started at once", at(7), at(7)],
  ])("still counts the parent when %s", ([, own, above]) =>
    Effect.gen(function* () {
      const read = listOf(me, [process.ppid, server, own], [server, 4, above]);
      expect((yield* Effect.flip(refuseInside(server, read))).why).toBe("inside");
    }),
  );

  it.effect(
    "gives no key when the program that started it has ended and another has its number",
    () =>
      Effect.gen(function* () {
        const read = listOf(me, [process.ppid, terminal, at(10)], [terminal, 4, at(1)]);
        expect((yield* Effect.flip(refuseInside(server, read))).why).toBe("unknown");
      }),
  );
});

it("knows the parent of a real process, and on Windows when it started", () => {
  const own = readProcesses()(process.pid);
  expect(own?.parent).toBe(process.ppid);
  expect(typeof own?.started).toBe(NodePath.sep === "\\" ? "bigint" : "undefined");
});

it("reads the lists of macOS and of Windows, and leaves out what is no process", () => {
  const mac = processesIn("    1     0\n  501     1\n");
  expect([mac(1), mac(501), mac(7)]).toEqual([{ parent: 0 }, { parent: 1 }, undefined]);
  const windows = processesIn("0 0 \r\n4 0 638712345678901235\r\nNot a process\r\n88 4 \r\n");
  expect(windows(0)).toEqual({ parent: 0 });
  expect(windows(4)).toEqual({ parent: 0, started: 638_712_345_678_901_235n });
  expect(windows(88)).toEqual({ parent: 4 });
});

it.live.each(["one-time-token", "desktop-bootstrap", "administrative-bootstrap", "cloud-connect"])(
  "a key cannot call itself %s, as a person who signed in is called",
  (subject) =>
    Effect.gen(function* () {
      const command = ["auth", "session", "issue", "--token-only", "--subject", subject];
      const { printed, wrongInput, why } = yield* run(command, process.pid);
      expect(why).not.toBeNull();
      expect(wrongInput).toContain("the app does not use for a person who signs in");
      expect(printed).not.toMatch(/^[\w-]+\.[\w-]+/m);
    }).pipe(Effect.scoped, Effect.provide(layerCommand)),
);
