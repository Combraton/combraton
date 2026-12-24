import * as HostProcess from "@combraton-base/shared/HostProcess";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ProcessRunner from "../processRunner.ts";
import { layerCommandEnvironment } from "./commandEnvironment.ts";
import { prepareFolder } from "./folderCreate.ts";
import { layerFolders, makeProject, makeRun } from "./folderTestkit.ts";

/**
 * The real runner on a busy server: a short command is over before the server writes to it, and then
 * that write fails with EPIPE. In reality this happened to about one command in forty.
 */
const layerBusy = Layer.effect(
  ProcessRunner.ProcessRunner,
  Effect.gen(function* () {
    const real = yield* ProcessRunner.ProcessRunner;
    return ProcessRunner.ProcessRunner.of({
      ...real,
      run: (input) =>
        input.stdin === undefined
          ? real.run(input)
          : Effect.fail(
              new ProcessRunner.ProcessStdinError({
                command: input.command,
                argumentCount: input.args.length,
                cwd: input.cwd,
                stdinBytes: input.stdin.length,
                cause: new Error("write EPIPE"),
              }),
            ),
    });
  }),
).pipe(Layer.provide(ProcessRunner.layer));

const layer = Layer.mergeAll(layerBusy, layerCommandEnvironment).pipe(
  Layer.provideMerge(layerFolders),
);

it.live("says that a command failed, also when it was over before anybody wrote to it", () =>
  Effect.gen(function* () {
    const { folder } = yield* makeProject();
    const error = yield* Effect.flip(prepareFolder(folder, "echo wrong; exit 3"));
    expect(error).toMatchObject({ why: "prepareFailed", output: "wrong\n" });
  }).pipe(Effect.scoped, Effect.provide(layer)),
);

it.live("does not wait for an answer when a command asks something", () =>
  Effect.gen(function* () {
    const { folder } = yield* makeProject();
    const command = "cat\nread answer || echo no answer # the end";
    expect(yield* prepareFolder(folder, command)).toBe("no answer\n");
  }).pipe(Effect.scoped, Effect.provide(layer)),
);

it.live("gives a command the person's settings, and none that are only for the server", () =>
  Effect.gen(function* () {
    const { folder } = yield* makeProject();
    const prepareCommand = 'echo "$PORT|$COMBRATON_HOME|$THEIRS"';
    const { prepareOutput } = yield* makeRun(folder, { prepareCommand });
    expect(prepareOutput).toBe("||theirs\n");
  }).pipe(
    Effect.scoped,
    Effect.provide(
      layerFolders.pipe(
        Layer.provide(
          Layer.succeed(HostProcess.Environment, {
            PATH: process.env.PATH,
            PORT: "4773",
            COMBRATON_HOME: "/home",
            THEIRS: "theirs",
          }),
        ),
      ),
    ),
  ),
);
