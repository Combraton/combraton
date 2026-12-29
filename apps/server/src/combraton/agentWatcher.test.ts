// An agent must not go on alone when the server is killed, and must end as before in every other case.
// oxlint-disable effecttsgo/node-builtin-import -- the tests look at real processes
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import * as NodeUtil from "node:util";

import { describe, expect, it } from "@effect/vitest";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import { endsWithServer, WATCHED_AGENT_SCRIPT } from "./agentWatcher.ts";
import { layerStarts, startAgent, type Watched } from "./agentWatcherTestkit.ts";

const onWindows = NodePath.sep === "\\";
const slow = { timeout: 60_000 };
const server = NodeURL.fileURLToPath(new URL("./agentWatcherServer.testkit.ts", import.meta.url));
const agents: ReadonlyArray<Watched> = ["codex", "gemini"];

/** Says who it is and where it stands, then writes a file every 100 ms. It never reads its input. */
const writes = (first = "") => `#!/bin/sh
dir=$(dirname "$0")
${first}
pwd -P > "$dir/where"
echo $$ > "$dir/new" && mv "$dir/new" "$dir/pid"
while :; do echo x >> "$dir/beats"; sleep 0.1; done
`;

const run = NodeUtil.promisify(NodeChildProcess.execFile);

/** What stood in a group at each look, for the message of a test that fails. */
const looks: Array<string> = [];

/** The numbers of all processes in the group that this one leads. */
const groupOf = (leader: number) =>
  Effect.promise(async () => {
    const { stdout } = await run("ps", ["-A", "-ww", "-o", "pid=,pgid=,stat=,args="]);
    const rows = stdout.split("\n").map((row) => row.trim().split(/\s+/));
    const members = rows.filter(([, group]) => Number(group) === leader);
    const look = members.map((row) => row.slice(2, 7).join(" ")).join(" | ");
    if (looks.at(-1) !== look) looks.push(look);
    return members.map(([pid]) => Number(pid));
  });

/** How long a shell that ignores the polite stop sleeps for one second here, and what it says. */
const aSecond = Effect.promise(() => {
  const text =
    "trap '' TERM; sleep 1 </dev/null 2>&1; echo $?; readlink -f /bin/sh /usr/bin/sleep; true";
  return run("/bin/sh", ["-c", text]);
}).pipe(
  Effect.timed,
  Effect.map(([took, { stdout }]) => `${Duration.toMillis(took)} ms: ${stdout}`),
);

/** Looks at the group again and again until it is so. The test runs out of time when it never is. */
const until = (leader: () => number, isSo: (group: ReadonlyArray<number>) => boolean) =>
  Effect.suspend(() => groupOf(leader())).pipe(Effect.repeat({ until: isSo }));
const isEmpty = (group: ReadonlyArray<number>) => group.length === 0;

/** A folder with an agent in it. At the end of the test exactly that agent and its group are stopped. */
const withAgent = Effect.fn("withAgent")(function* (text: string) {
  const make = () => {
    const made = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "leftover "));
    const folder = NodePath.join(NodeFS.realpathSync(made), "Vögel é");
    NodeFS.mkdirSync(folder);
    NodeFS.writeFileSync(NodePath.join(folder, "agent"), text, { mode: 0o755 });
    return folder;
  };
  const pidIn = (folder: string) => {
    const file = NodePath.join(folder, "pid");
    return NodeFS.existsSync(file) ? Number(NodeFS.readFileSync(file, "utf8")) : 0;
  };
  const folder = yield* Effect.acquireRelease(Effect.sync(make), (made) =>
    Effect.gen(function* () {
      const pid = pidIn(made);
      for (const one of pid > 1 ? yield* groupOf(pid) : []) {
        const stop = Effect.try({ try: () => process.kill(one, "SIGKILL"), catch: String });
        yield* Effect.ignore(stop);
      }
      NodeFS.rmSync(NodePath.dirname(made), { recursive: true, force: true });
    }),
  );
  const started = until(
    () => pidIn(folder),
    (group) => pidIn(folder) > 1 && group.length > 0,
  ).pipe(Effect.map(() => pidIn(folder)));
  /** Says that nothing of it is left. Its number can belong to another program from now on. */
  const allGone = Effect.sync(() => NodeFS.rmSync(NodePath.join(folder, "pid")));
  return { folder, program: NodePath.join(folder, "agent"), started, allGone };
});

/** Kills a small server that has started this agent, and says how long the agent went on. */
const killServer = Effect.fn("killServer")(function* (agent: Watched, first = "", wrapper = "") {
  const { folder, program, started, allGone } = yield* withAgent(writes(first));
  const systemdRun = NodePath.join(folder, "systemd-run");
  NodeFS.writeFileSync(systemdRun, wrapper, { mode: 0o755 });
  const args = [server, agent, program, folder, ...(wrapper === "" ? [] : [systemdRun])];
  const small = yield* Effect.acquireRelease(
    Effect.sync(() => NodeChildProcess.spawn(process.execPath, args, { stdio: "ignore" })),
    (child) => Effect.sync(() => child.kill("SIGKILL")),
  );
  const pid = yield* started;
  looks.length = 0;
  small.kill("SIGKILL");
  const [goneAfter] = yield* Effect.timed(
    until(
      () => pid,
      (group) => !group.includes(pid),
    ),
  );
  // The watcher goes too.
  yield* until(() => pid, isEmpty);
  yield* allGone;
  return { folder, seconds: Duration.toSeconds(goneAfter) };
});

describe.skipIf(onWindows).each(agents)("%s", (agent) => {
  it.live(
    "is gone soon after a hard kill of the server",
    () =>
      Effect.gen(function* () {
        const { folder, seconds } = yield* killServer(agent);
        expect(seconds).toBeLessThan(6);
        const where = NodeFS.readFileSync(NodePath.join(folder, "where"), "utf8").trim();
        expect(where).toBe(agent === "gemini" ? folder : process.cwd());
      }).pipe(Effect.scoped),
    slow,
  );

  it.live(
    "is gone too when it does not listen to a polite stop",
    () =>
      Effect.gen(function* () {
        // It says itself that it does not listen: otherwise it never gets as far as its loop.
        const { seconds } = yield* killServer(agent, "trap '' TERM; kill -TERM $$");
        const seen = `${yield* aSecond}\n${looks.join("\n")}`;
        // Five seconds of grace, and some room for a busy computer.
        expect(seconds, seen).toBeGreaterThan(4);
        expect(seconds).toBeLessThan(10);
      }).pipe(Effect.scoped),
    slow,
  );

  it.live(
    "is gone too when it was started inside a scope, as on Linux",
    () =>
      Effect.gen(function* () {
        const wrapper = '#!/bin/sh\nwhile [ "$1" != -- ]; do shift; done; shift\nexec "$@"\n';
        const { seconds } = yield* killServer(agent, "", wrapper);
        expect(seconds).toBeLessThan(6);
      }).pipe(Effect.scoped),
    slow,
  );

  it.live(
    "gets the time it needs when it is stopped, and nobody waits longer",
    () =>
      Effect.gen(function* () {
        const last = "trap 'sleep 0.5; echo done > \"$dir/last\"; exit 0' TERM";
        const { folder, program, started, allGone } = yield* withAgent(writes(last));
        const scope = yield* Scope.make();
        yield* startAgent(agent, program, folder).pipe(Scope.provide(scope));
        const pid = yield* started;
        const [stopping] = yield* Effect.timed(Scope.close(scope, Exit.void));
        expect(NodeFS.existsSync(NodePath.join(folder, "last"))).toBe(true);
        expect(yield* groupOf(pid)).toEqual([]);
        yield* allGone;
        // With a watcher that stays, Codex would take its two seconds and Gemini its five.
        expect(Duration.toSeconds(stopping)).toBeLessThan(1.9);
      }).pipe(Effect.scoped, Effect.provide(layerStarts)),
    slow,
  );
});

/** Both ways to start a program: as before, and with the watcher. */
const bothWays = Effect.gen(function* () {
  const plain = yield* ChildProcessSpawner.ChildProcessSpawner;
  return [plain, endsWithServer(plain)] as const;
});

describe.skipIf(onWindows)("endsWithServer", () => {
  it.live("keeps the number, the input, the output and the end of a program", () =>
    Effect.gen(function* () {
      const { folder, program } = yield* withAgent(
        '#!/bin/sh\necho $$ "$@"\npwd -P\ncat\necho wrong >&2\nexit 7\n',
      );
      const [, watched] = yield* bothWays;
      const stdin = Stream.make(new TextEncoder().encode("said\n"));
      const agent = yield* watched.spawn(
        ChildProcess.make(program, ["a b", "$HOME"], { cwd: folder, stdin }),
      );
      const [stdout, stderr] = yield* Effect.forEach(
        [agent.stdout, agent.stderr],
        (output) => Stream.mkString(Stream.decodeText(output)),
        { concurrency: 2 },
      );
      expect(stdout).toBe(`${agent.pid} a b $HOME\n${folder}\nsaid\n`);
      expect(stderr).toBe("wrong\n");
      expect(yield* agent.exitCode).toBe(7);
      yield* until(() => agent.pid, isEmpty);
    }).pipe(Effect.scoped, Effect.provide(layerStarts)),
  );

  it.live("leaves what a program left running until it is stopped, as before", () =>
    Effect.gen(function* () {
      const { program } = yield* withAgent("#!/bin/sh\nsleep 30 >/dev/null 2>&1 &\nexit 0\n");
      for (const spawner of yield* bothWays) {
        const pid = yield* Effect.scoped(
          Effect.gen(function* () {
            const agent = yield* spawner.spawn(ChildProcess.make(program, []));
            expect(yield* agent.exitCode).toBe(0);
            yield* until(
              () => agent.pid,
              (group) => group.length === 1,
            );
            return agent.pid;
          }),
        );
        expect(yield* groupOf(pid)).toEqual([]);
      }
    }).pipe(Effect.scoped, Effect.provide(layerStarts)),
  );

  it.live("does not show the program what watches the server", () =>
    Effect.gen(function* () {
      const open = (fd: number) => `{ true <&${fd}; } 2>/dev/null && echo ${fd}`;
      const { program } = yield* withAgent(`#!/bin/sh\n${open(3)}\n${open(4)}\necho end\n`);
      const [, watched] = yield* bothWays;
      expect(yield* watched.string(ChildProcess.make(program, []))).toBe("end\n");
    }).pipe(Effect.scoped, Effect.provide(layerStarts)),
  );

  it.live("enters a relative folder", () =>
    Effect.gen(function* () {
      const { folder, program } = yield* withAgent("#!/bin/sh\npwd -P\n");
      const [, watched] = yield* bothWays;
      const cwd = NodePath.relative(process.cwd(), folder);
      expect(yield* watched.string(ChildProcess.make(program, [], { cwd }))).toBe(`${folder}\n`);
    }).pipe(Effect.scoped, Effect.provide(layerStarts)),
  );

  // Nothing is started here: the script would stop the group of the test itself.
  it.effect("starts a program without a group of its own as it is", () =>
    Effect.gen(function* () {
      const asked: Array<ChildProcess.Command> = [];
      const onlyAsks = ChildProcessSpawner.make((command) => {
        asked.push(command);
        return Effect.die("not started");
      });
      const inGroup = ChildProcess.make("/bin/sh", ["-c", "true"], { detached: false });
      const alone = ChildProcess.make("/bin/sh", ["-c", "true"]);
      for (const command of [inGroup, alone]) {
        yield* Effect.exit(Effect.scoped(endsWithServer(onlyAsks).spawn(command)));
      }
      expect(asked).toHaveLength(2);
      expect(asked[0]).toBe(inGroup);
      expect(asked[1]).toMatchObject({
        args: ["-c", WATCHED_AGENT_SCRIPT, "combraton-agent", ".", "/bin/sh", "-c", "true"],
      });
    }),
  );

  it.live("says the same as before when a program cannot start", () =>
    Effect.gen(function* () {
      const { folder, program } = yield* withAgent("no program");
      NodeFS.chmodSync(program, 0o644);
      const cwd = NodePath.join(folder, "gone");
      const commands = [
        ChildProcess.make("no-such-agent", ["acp"]),
        ChildProcess.make(cwd, []),
        ChildProcess.make(program, []),
        ChildProcess.make("/bin/sh", ["-c", "true"], { cwd }),
        ChildProcess.make("/bin/sh", ["-c", "true"], { cwd: program }),
      ];
      const [plain, watched] = yield* bothWays;
      for (const command of commands) {
        const before = yield* Effect.flip(plain.spawn(command));
        const now = yield* Effect.flip(watched.spawn(command));
        expect(now.reason._tag).toBe(before.reason._tag);
        // The last one names the shell of the watcher, and not the agent.
        if (command !== commands[4]) expect(now.message).toBe(before.message);
      }
    }).pipe(Effect.scoped, Effect.provide(layerStarts)),
  );
});
