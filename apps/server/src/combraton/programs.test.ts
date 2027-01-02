// The commands with which a file reaches a program: it is shown there, and never started. The app's own
// launcher makes them, and here nothing runs them.
import * as HostProcess from "@combraton-base/shared/HostProcess";
import { SpawnExecutableResolution } from "@combraton-base/shared/shell";
import { Programs, type ToShow } from "@combraton/server";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as PlatformError from "effect/PlatformError";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import * as ExternalLauncher from "../process/externalLauncher.ts";
import { layerPrograms } from "./programs.ts";

const notStarted = PlatformError.systemError({
  _tag: "PermissionDenied",
  module: "ChildProcess",
  method: "spawn",
  description: "This test starts no program.",
});

/** A Mac with these programs. It keeps each command, and says that it could not start it. */
const macWith = Effect.fnUntraced(function* (...programs: readonly string[]) {
  const fs = yield* FileSystem.FileSystem;
  const bin = yield* fs.makeTempDirectoryScoped({ prefix: "programs é " });
  for (const name of programs) {
    yield* fs.writeFileString(`${bin}/${name}`, "#!/bin/sh\n");
    yield* fs.chmod(`${bin}/${name}`, 0o755);
  }
  const commands: (readonly unknown[])[] = [];
  const spawner = ChildProcessSpawner.make((command) => {
    if (ChildProcess.isStandardCommand(command)) commands.push([command.command, ...command.args]);
    return Effect.fail(notStarted);
  });
  const layerLauncher = ExternalLauncher.layer.pipe(
    Layer.provide(Layer.succeed(ChildProcessSpawner.ChildProcessSpawner, spawner)),
    Layer.provide(Layer.succeed(ExternalLauncher.WindowsNativeProbes, null)),
  );
  const show = (what: ToShow) =>
    Effect.flatMap(Programs, (all) => all.show(what)).pipe(
      Effect.flip,
      Effect.provide(layerPrograms.pipe(Layer.provide(layerLauncher))),
      Effect.provideService(HostProcess.Platform, "darwin"),
      Effect.provideService(SpawnExecutableResolution, (command) => command),
      Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env: { PATH: bin } }))),
    );
  return { commands, show };
});

const file = { folder: "/runs/a run", place: "/runs/a run/login.ts" };

it.live.skipIf(HostProcess.Platform.defaultValue() === "win32")(
  "an editor gets the file with its line, and the Finder only points at it",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const folder = yield* fs.makeTempDirectoryScoped({ prefix: "a run ü " });
      const [place, app, named] = [`${folder}/my file.ts`, `${folder}/Trap.app`, `${folder}/a:12`];
      yield* fs.writeFileString(place, "one\n");
      yield* fs.makeDirectory(app);
      yield* fs.writeFileString(named, "one\n");

      const { commands, show } = yield* macWith("code", "idea", "open");
      yield* show({ folder, place, editor: "vscode", line: 7 });
      yield* show({ folder, place, editor: "vscode", line: null });
      yield* show({ folder, place, editor: "idea", line: 7 });
      // "open" without "-R" would start an app, or run a script in the terminal.
      yield* show({ folder, place, editor: "file-manager", line: 7 });
      yield* show({ folder, place: app, editor: "file-manager", line: null });
      yield* show({ folder, place: folder, editor: "file-manager", line: null });
      // The end of this name is no line.
      yield* show({ folder, place: named, editor: "vscode", line: null });
      yield* show({ folder: null, place, editor: "idea", line: null });
      expect(commands).toEqual([
        ["code", "--goto", `${place}:7`],
        ["code", place],
        ["idea", folder, "--line", "7", place],
        ["open", "-R", place],
        ["open", "-R", app],
        ["open", "-R", folder],
        ["code", named],
        ["idea", place],
      ]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live("a program that is not there, or that nobody knows, is refused with a sentence", () =>
  Effect.gen(function* () {
    const { commands, show } = yield* macWith();
    const unknown = yield* show({ ...file, editor: "rm", line: null });
    expect(unknown).toMatchObject({
      reason: "wrongInput",
      message: "Combraton does not know this program.",
    });
    // The launcher looks into the real folder of all apps too, and few people have this one there.
    const gone = yield* show({ ...file, editor: "dataspell", line: null });
    expect(gone).toMatchObject({
      reason: "notNow",
      message: "DataSpell is not on this computer any more.",
    });
    expect(commands).toEqual([]);
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
