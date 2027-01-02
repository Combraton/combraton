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
import { refuseInside } from "./noKeyInside.ts";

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

/** The number of every program above this test, and the last one also when that program has ended. */
function numbersAbove(): ReadonlySet<number> {
  const list = "Get-CimInstance Win32_Process | Format-List ProcessId, ParentProcessId";
  const [program, args] =
    NodePath.sep === "\\"
      ? ["powershell.exe", ["-NoProfile", "-Command", list]]
      : ["ps", ["-A", "-o", "pid=", "-o", "ppid="]];
  const told = NodeChildProcess.execFileSync(program, args, {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  const numbers = (told.match(/\d+/g) ?? []).map(Number);
  const parents = new Map(
    numbers.flatMap((pid, at) => (at % 2 === 0 ? [[pid, numbers[at + 1] ?? 0] as const] : [])),
  );
  const above = new Set<number>();
  let pid: number | undefined = process.ppid;
  while (pid !== undefined && !above.has(pid)) {
    above.add(pid);
    pid = parents.get(pid);
  }
  return above;
}
const above = numbersAbove();

const startOne = Effect.acquireRelease(
  Effect.sync(() =>
    NodeChildProcess.spawn(process.execPath, ["-e", "setTimeout(() => {}, 60_000)"], {
      stdio: "ignore",
    }),
  ),
  (program) => Effect.sync(() => program.kill()),
);

// Windows gives the number of an ended program to a new one, also that of a parent of this test. The
// first one holds such a number while the second one starts, which then gets another.
const another = Effect.gen(function* () {
  const first = yield* startOne;
  return above.has(first.pid ?? 0) ? yield* startOne : first;
});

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
