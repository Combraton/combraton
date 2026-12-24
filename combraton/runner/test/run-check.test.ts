import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";

import { type CommandEnd, runCommand } from "../src/run-check.ts";

const inFolder = <A, E>(test: (folder: string) => Effect.Effect<A, E, NodeServices.NodeServices>) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    return yield* test(yield* fs.makeTempDirectoryScoped({ prefix: "a check é " }));
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

it.live("runs with the shell in the folder and keeps both kinds of output", () =>
  inFolder(
    Effect.fnUntraced(function* (folder) {
      const command = "echo é > here.txt; cat here.txt; echo wrong >&2; exit 3";
      const end = yield* runCommand(command, folder);
      expect(end.exitCode).toBe(3);
      expect(end.output.split("\n").toSorted()).toEqual(["", "wrong", "é"]);
    }),
  ),
);

it.live("keeps the end of a long output", () =>
  inFolder(
    Effect.fnUntraced(function* (folder) {
      const { output } = yield* runCommand("seq 1 20000; echo the end", folder);
      expect(output).toHaveLength(20_000);
      expect(output.endsWith("20000\nthe end\n")).toBe(true);
    }),
  ),
);

it.live("gives no input, so a command that asks something does not hang", () =>
  inFolder(
    Effect.fnUntraced(function* (folder) {
      expect((yield* runCommand("read answer", folder)).exitCode).not.toBe(0);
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

it.live("stops everything the command started when it is interrupted", () =>
  inFolder(
    Effect.fnUntraced(function* (folder) {
      const running = yield* Effect.forkChild(
        runCommand("sleep 60 & echo $! > pid.txt; wait", folder),
      );
      const passes = ({ exitCode }: CommandEnd) => exitCode === 0;
      yield* runCommand("test -s pid.txt", folder).pipe(Effect.repeat({ until: passes }));
      yield* Fiber.interrupt(running);
      // Signal 0 only asks whether the process is there. The test runs out of time when it stays.
      yield* runCommand('! kill -0 "$(cat pid.txt)"', folder).pipe(
        Effect.repeat({ until: passes }),
      );
    }),
  ),
);
