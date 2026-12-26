import * as HostProcess from "@combraton-base/shared/HostProcess";
import { NOT_ONE_LINE, notKnown } from "@combraton/runner";
import { onWindows } from "@combraton/runner/testing";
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

const layerWith = (runner: typeof ProcessRunner.layer) =>
  Layer.mergeAll(runner, layerCommandEnvironment).pipe(Layer.provideMerge(layerFolders));
const layer = layerWith(layerBusy);
const layerReal = layerWith(ProcessRunner.layer);

// There the server has to write an empty answer. The next test shows that this goes well.
it.live.skipIf(onWindows)("says that a command failed that was over before anybody wrote", () =>
  Effect.gen(function* () {
    const { folder } = yield* makeProject();
    const error = yield* Effect.flip(prepareFolder(folder, "echo wrong; exit 3"));
    expect(error).toMatchObject({ why: "prepareFailed", output: "wrong\n" });
  }).pipe(Effect.scoped, Effect.provide(layer)),
);

it.live("runs each line of the command, and on Windows none of a block", () =>
  Effect.gen(function* () {
    const { folder } = yield* makeProject();
    const two = `"${process.execPath}" -p "'two'"`;
    expect(yield* prepareFolder(folder, `no-such-program\n${two}`)).toContain("two\n");
    const failed = yield* Effect.flip(prepareFolder(folder, "echo one\nexit 3"));
    expect(failed.output?.trim()).toBe("one");
    const block = prepareFolder(folder, "if true\nthen echo three\nfi");
    const said = yield* onWindows ? Effect.map(Effect.flip(block), ({ output }) => output) : block;
    expect(said).toBe(onWindows ? NOT_ONE_LINE : "three\n");
    if (!onWindows) return;
    const signs = yield* Effect.flip(prepareFolder(folder, "echo start; exit 3"));
    expect(signs).toMatchObject({ why: "prepareFailed", output: notKnown(";") });
  }).pipe(Effect.scoped, Effect.provide(layerReal)),
);

it.live("says each time that a short command failed", () =>
  Effect.gen(function* () {
    const { folder } = yield* makeProject();
    for (let time = 0; time < 40; time += 1) {
      const error = yield* Effect.flip(prepareFolder(folder, "exit 3"));
      expect(error, `${time}`).toMatchObject({ why: "prepareFailed" });
    }
  }).pipe(Effect.scoped, Effect.provide(layerReal)),
);

it.live("does not wait for an answer when a command asks something", () =>
  Effect.gen(function* () {
    const { folder } = yield* makeProject();
    const asks = "cat\nread answer || echo no answer # the end";
    const command = onWindows ? `sh -c "cat; read answer || echo no answer"` : asks;
    expect(yield* prepareFolder(folder, command)).toBe("no answer\n");
  }).pipe(Effect.scoped, Effect.provide(onWindows ? layerReal : layer)),
);

it.live("gives a command the person's settings, and none that are only for the server", () =>
  Effect.gen(function* () {
    const { folder } = yield* makeProject();
    const { prepareOutput } = yield* makeRun(folder, { prepareCommand: "env" });
    expect(prepareOutput).toMatch(/^THEIRS=theirs$/m);
    expect(prepareOutput).not.toMatch(/^(PORT|COMBRATON_HOME)=/m);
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
