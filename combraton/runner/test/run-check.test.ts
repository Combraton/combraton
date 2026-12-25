import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";

import { type CommandEnd, runCommand as run } from "../src/run-check.ts";
import { commandEnvironment as environment, onWindows } from "../src/testing/index.ts";

const runCommand = (command: string, folder: string) => run(command, folder, environment);

const inFolder = <A, E>(test: (folder: string) => Effect.Effect<A, E, NodeServices.NodeServices>) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    return yield* test(yield* fs.makeTempDirectoryScoped({ prefix: "a check é " }));
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

it.live("runs with the shell in the folder and keeps both kinds of output", () =>
  inFolder(
    Effect.fnUntraced(function* (folder) {
      const command = `sh -c "echo é > here.txt; cat here.txt; echo wrong >&2; exit 3"`;
      const end = yield* runCommand(command, folder);
      expect(end.exitCode).toBe(3);
      expect(end.output.split("\n").toSorted()).toEqual(["", "wrong", "é"]);
    }),
  ),
);

it.live("keeps the end of a long output", () =>
  inFolder(
    Effect.fnUntraced(function* (folder) {
      const { output } = yield* runCommand(`sh -c "seq 1 20000; echo the end"`, folder);
      expect(output).toHaveLength(20_000);
      expect(output.endsWith("20000\nthe end\n")).toBe(true);
    }),
  ),
);

it.live("gives no input, so a command that asks something does not hang", () =>
  inFolder(
    Effect.fnUntraced(function* (folder) {
      expect((yield* runCommand(`sh -c "read answer"`, folder)).exitCode).not.toBe(0);
    }),
  ),
);

it.live("has no exit code when it could not start", () =>
  inFolder(
    Effect.fnUntraced(function* (folder) {
      const { exitCode, output } = yield* runCommand("true", `${folder}/not there`);
      expect(exitCode).toBeNull();
      expect(output).toMatch(/could not run/);
    }),
  ),
);

/** A command that starts another program, writes down its number, and ends or waits for it. */
const startsAnother = (then: "ends" | "waits") => {
  const start = `const other = require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'inherit' });`;
  const note = "require('fs').writeFileSync('pid.txt', String(other.pid));";
  const end = then === "ends" ? "console.log('é'); process.exit();" : "";
  return `"${process.execPath}" -e "${start} ${note} ${end}"`;
};

/** Whether the program that `startsAnother` started was still there. `SIGKILL` also ends it. */
const signal = Effect.fnUntraced(function* (folder: string, how: 0 | "SIGKILL") {
  const fs = yield* FileSystem.FileSystem;
  const pid = Number(yield* fs.readFileString(`${folder}/pid.txt`));
  return yield* Effect.try({ try: () => process.kill(pid, how), catch: String }).pipe(
    Effect.orElseSucceed(() => false),
  );
});

/** Waits until that program is gone. The test runs out of time when it stays. */
const isGone = (folder: string) =>
  signal(folder, 0).pipe(Effect.repeat({ while: (isThere) => isThere }));

it.live("stops everything the command started when it is interrupted", () =>
  inFolder(
    Effect.fnUntraced(function* (folder) {
      const running = yield* Effect.forkChild(runCommand(startsAnother("waits"), folder));
      const passes = ({ exitCode }: CommandEnd) => exitCode === 0;
      yield* runCommand("test -s pid.txt", folder).pipe(Effect.repeat({ until: passes }));
      yield* Fiber.interrupt(running);
      yield* isGone(folder);
    }),
  ),
);

it.live("ends with its command, and stops what the command left running", () =>
  inFolder(
    Effect.fnUntraced(function* (folder) {
      // As `npm start &` does, the other program keeps the output open.
      const [duration, end] = yield* Effect.timed(runCommand(startsAnother("ends"), folder));
      expect(end).toEqual({ exitCode: 0, output: "é\n" });
      expect(Duration.toSeconds(duration)).toBeLessThan(20);
      // Windows cannot find it by the command that is over, so there it goes on until the test ends it.
      if (onWindows) expect(yield* signal(folder, "SIGKILL")).toBe(true);
      yield* isGone(folder);
    }),
  ),
);

// Windows has no signals: a command that was ended there has a number like any other.
it.live.skipIf(onWindows)("keeps the output of a command that a signal ended, and names it", () =>
  inFolder(
    Effect.fnUntraced(function* (folder) {
      const { exitCode, output } = yield* runCommand("echo important words; kill -9 $$", folder);
      expect(exitCode).toBeNull();
      expect(output).toBe("important words\nThe command was ended by the signal SIGKILL.");
    }),
  ),
);

it.live("gives the command only the environment that it is given", () =>
  inFolder(
    Effect.fnUntraced(function* (folder) {
      const more = { ...environment, BIRD: "owl é" };
      const command = `"${process.execPath}" -p "[process.env.BIRD, process.env.HOME].join()"`;
      const { output } = yield* run(command, folder, more);
      expect(output).toBe("owl é,\n");
    }),
  ),
);
