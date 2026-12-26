import * as NodeModule from "node:module";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import * as NetService from "@combraton-base/shared/Net";
import { isInT3DataFolder } from "@combraton-base/shared/t3DataFolder";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import { vi } from "vite-plus/test";

import { resolveServerConfig } from "../cli/config.ts";
import { resolveBaseDir } from "../os-jank.ts";

// The object behind `node:fs`, where a spy can sit.
const fileSystemOfNode = NodeModule.createRequire(import.meta.url)("node:fs");

/** A made up home folder with a T3 Code folder in it, removed after the test. */
const makeHome = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const home = yield* fs.realPath(yield* fs.makeTempDirectoryScoped({ prefix: "home-" }));
  yield* fs.makeDirectory(path.join(home, ".t3", "userdata"), { recursive: true });
  return home;
});

const noFlags = {
  mode: Option.none(),
  port: Option.some(4773),
  host: Option.none(),
  baseDir: Option.none(),
  cwd: Option.none(),
  devUrl: Option.none(),
  noBrowser: Option.none(),
  bootstrapFd: Option.none(),
  autoBootstrapProjectFromCwd: Option.none(),
  logWebSocketEvents: Option.none(),
  tailscaleServeEnabled: Option.none(),
  tailscaleServePort: Option.none(),
  lan: Option.none(),
};

/** The data folder the server picks for `env`, with `home` as the home folder. */
const baseDirFor = (home: string, env: Record<string, string>) =>
  resolveServerConfig(noFlags, Option.none()).pipe(
    Effect.map((config) => config.baseDir),
    Effect.provide(
      Layer.mergeAll(ConfigProvider.layer(ConfigProvider.fromEnv({ env })), NetService.layer),
    ),
    Effect.provideService(HostProcess.HomeDirectory, home),
  );

it.layer(NodeServices.layer)("data folder", (it) => {
  it.effect("looks up each part of a plainly written path only once", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const work = path.resolve("/work");
      const project = path.join(work, "project");
      const readLink = vi.spyOn(fileSystemOfNode, "readlinkSync");
      const stat = vi.spyOn(fileSystemOfNode, "statSync");
      NodeModule.syncBuiltinESMExports();
      try {
        isInT3DataFolder(project, path.resolve("/home/someone"));
        const asked = (calls: ReadonlyArray<ReadonlyArray<unknown>>) =>
          calls.map(([asked]) => String(asked)).filter((asked) => asked.startsWith(work));
        assert.deepEqual(asked(readLink.mock.calls), [work, project]);
        assert.deepEqual(asked(stat.mock.calls), [project]);
      } finally {
        readLink.mockRestore();
        stat.mockRestore();
        NodeModule.syncBuiltinESMExports();
      }
    }),
  );

  it.effect("is .combraton in the home folder", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const home = yield* makeHome;
      const folder = yield* resolveBaseDir(undefined).pipe(
        Effect.provideService(HostProcess.HomeDirectory, home),
      );
      assert.equal(folder, path.join(home, ".combraton"));
    }),
  );

  it.effect("moves with COMBRATON_HOME", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const home = yield* makeHome;
      const chosen = path.join(home, "chosen");
      assert.equal(yield* baseDirFor(home, { COMBRATON_HOME: chosen }), chosen);
    }),
  );

  it.effect("ignores T3CODE_HOME, which may point at a real T3 Code", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const home = yield* makeHome;
      const folder = yield* baseDirFor(home, { T3CODE_HOME: path.join(home, "theirs") });
      assert.equal(folder, path.join(home, ".combraton"));
    }),
  );

  it.effect("refuses T3 Code's folder however it is written", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const home = yield* makeHome;
      yield* fs.symlink(path.join(home, ".t3"), path.join(home, "link"));
      for (const written of [
        "~/.t3",
        "~/.t3/dev",
        "~/.T3",
        path.join(home, ".t3", "userdata", "new"),
        path.join(home, "link"),
        path.join(home, "link", "not-there-yet"),
      ]) {
        const error = yield* resolveBaseDir(written).pipe(
          Effect.provideService(HostProcess.HomeDirectory, home),
          Effect.flip,
        );
        assert.equal(error._tag, "T3DataFolderRefusedError", written);
      }
    }),
  );

  it.effect("refuses the folder T3 Code's link points at", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const home = yield* makeHome;
      const elsewhere = path.join(home, "other-disk");
      yield* fs.rename(path.join(home, ".t3"), elsewhere);
      yield* fs.symlink(elsewhere, path.join(home, ".t3"));
      const error = yield* resolveBaseDir(elsewhere).pipe(
        Effect.provideService(HostProcess.HomeDirectory, home),
        Effect.flip,
      );
      assert.equal(error._tag, "T3DataFolderRefusedError");
    }),
  );

  it.effect("accepts a folder whose name only starts like T3 Code's", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const home = yield* makeHome;
      const chosen = path.join(home, ".t3-old");
      const folder = yield* resolveBaseDir(chosen).pipe(
        Effect.provideService(HostProcess.HomeDirectory, home),
      );
      assert.equal(folder, chosen);
    }),
  );
});
