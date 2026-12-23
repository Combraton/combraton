// oxlint-disable effecttsgo/node-builtin-import -- the npm launcher is run as a person runs it.
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import * as NetService from "@combraton-base/shared/Net";
import * as NodeChildProcess from "node:child_process";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import { Command } from "effect/cli";
import { vi } from "vite-plus/test";

import { dropResumableFamilies, runMigrateDevDb } from "../../scripts/migrate-dev-db.ts";
import { runSqliteState } from "../../scripts/combraton-sqlite-state.ts";
import { setupBaseDir } from "../cli/browser.ts";
import { installCli } from "../cli/install.ts";
import { policyCommand } from "../cli/policy.ts";
import { sshHelperCommand } from "../cli/sshHelper.ts";
import { themeCommand } from "../cli/theme.ts";
import { runServicePreflight } from "../cloud/servicePreflight.ts";
import { SERVICE_LAUNCHER_PROTOCOL } from "../cloud/serviceProtocol.ts";
import { main as runServiceLauncher } from "../serviceLauncher.ts";
import { makeHome, readTree } from "./testHome.ts";

const REFUSED = /inside the \.t3 folder/;
const systemPath = process.env.PATH ?? "";

/** What the launcher says when it does not start. */
const launcherError = (options?: Parameters<typeof runServiceLauncher>[0]) =>
  Effect.flip(Effect.tryPromise({ try: () => runServiceLauncher(options), catch: String }));

/** A made up home that is also the home folder of the process, for code without Effect. */
const makeOwnHome = Effect.gen(function* () {
  const made = yield* makeHome;
  yield* Effect.acquireRelease(
    Effect.sync(() => {
      vi.stubEnv("HOME", made.home);
      vi.stubEnv("USERPROFILE", made.home);
    }),
    () => Effect.sync(() => void vi.unstubAllEnvs()),
  );
  return made;
});

const services = Layer.mergeAll(
  NodeServices.layer,
  NodeCrypto.layerDigest,
  NodeCrypto.layerSecureRandom,
  NetService.layer,
);

it.layer(services)("commands that are given a path into T3 Code's folder", (it) => {
  it.effect("the service launcher refuses it before it opens anything", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const { home, theirs } = yield* makeOwnHome;
      const before = yield* readTree(theirs);
      const ours = path.join(home, "ours");
      for (const options of [
        { baseDir: theirs },
        { baseDir: ours, logFile: path.join(theirs, "launcher.log") },
        { baseDir: ours, serviceUnit: path.join(theirs, "unit") },
      ]) {
        assert.match(yield* launcherError(options), REFUSED);
      }
      vi.stubEnv("COMBRATON_HOME", theirs);
      assert.match(yield* launcherError(), REFUSED);
      assert.deepEqual(yield* readTree(theirs), before);
    }),
  );

  it.effect("the ssh helper refuses it", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const { home, theirs } = yield* makeHome;
      const file = path.join(theirs, "userdata", "settings.json");
      const before = yield* readTree(theirs);
      for (const args of [
        ["pick-port", file, "49000", "5"],
        ["runtime-port", file],
        ["keep-server", file, "1"],
        ["update-remaining", file],
        ["home-owned", theirs],
      ]) {
        const error = yield* Command.runWith(sshHelperCommand, { version: "0" })(args).pipe(
          Effect.provideService(HostProcess.HomeDirectory, home),
          Effect.flip,
        );
        assert.equal(error._tag, "T3DataFolderRefusedError", args[0]);
      }
      process.exitCode = 0;
      assert.deepEqual(yield* readTree(theirs), before);
    }),
  );

  it.effect("the service preflight does not open T3 Code's database", () =>
    Effect.gen(function* () {
      const { database } = yield* makeOwnHome;
      const result = runServicePreflight({
        databasePath: database,
        launcherProtocol: SERVICE_LAUNCHER_PROTOCOL,
      });
      assert.equal(result.status, "blocked");
      assert.match(result.status === "blocked" ? result.reason : "", REFUSED);
    }),
  );

  it.effect("the database script drops nothing there, by path or by hard link", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { home, theirs, database } = yield* makeHome;
      const copy = path.join(home, "copy.sqlite");
      yield* fs.link(database, copy);
      const before = yield* readTree(theirs);
      for (const target of [database, copy]) {
        const error = yield* dropResumableFamilies(target).pipe(
          Effect.provideService(HostProcess.HomeDirectory, home),
          Effect.flip,
        );
        assert.equal(error._tag, "T3DataFolderRefusedError", target);
      }
      assert.deepEqual(yield* readTree(theirs), before);
    }),
  );

  it.effect("the database script neither copies from nor builds into T3 Code's data", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { home, theirs, database } = yield* makeHome;
      const linkedInside = path.join(home, "ours");
      yield* fs.makeDirectory(linkedInside);
      yield* fs.symlink(path.join(theirs, "userdata"), path.join(linkedInside, "userdata"));
      const copy = path.join(home, "copy.sqlite");
      yield* fs.link(database, copy);
      const source = path.join(home, "source.sqlite");
      yield* fs.copyFile(database, source);
      const before = yield* readTree(theirs);
      for (const input of [
        { baseDir: linkedInside, source },
        { baseDir: path.join(home, "fresh"), source: copy },
      ]) {
        const error = yield* runMigrateDevDb(
          { ...input, projects: 1, threadsPerProject: 1 },
          { sharedHome: path.join(home, ".combraton") },
        ).pipe(Effect.provideService(HostProcess.HomeDirectory, home), Effect.flip);
        assert.equal(error._tag, "T3DataFolderRefusedError", input.source);
      }
      assert.deepEqual(yield* readTree(theirs), before);
    }),
  );

  it.effect("the state script reaches T3 Code's database through no link", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { home, theirs, database } = yield* makeHome;
      const linked = path.join(home, "linked");
      yield* fs.makeDirectory(path.join(linked, "userdata"), { recursive: true });
      yield* fs.symlink(database, path.join(linked, "userdata", "statev2.sqlite"));
      const hard = path.join(home, "hard");
      yield* fs.makeDirectory(path.join(hard, "userdata"), { recursive: true });
      yield* fs.link(database, path.join(hard, "userdata", "statev2.sqlite"));
      const before = yield* readTree(theirs);
      for (const input of [
        { operation: "exec" as const, baseDir: linked, sql: "DELETE FROM auth_sessions" },
        { operation: "query" as const, baseDir: hard, sql: "SELECT 1" },
      ]) {
        const error = yield* runSqliteState(input, {
          sharedHome: path.join(home, ".combraton"),
        }).pipe(Effect.provideService(HostProcess.HomeDirectory, home), Effect.flip);
        assert.equal(error._tag, "T3DataFolderRefusedError", input.baseDir);
      }
      assert.deepEqual(yield* readTree(theirs), before);
    }),
  );

  it.effect("no command takes its files through a link inside our folder", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { home, theirs } = yield* makeHome;
      const ours = path.join(home, "ours");
      yield* fs.makeDirectory(ours);
      yield* fs.symlink(path.join(theirs, "userdata"), path.join(ours, "userdata"));
      const before = yield* readTree(theirs);
      const error = yield* Command.runWith(themeCommand, { version: "0" })([
        "clear",
        "--base-dir",
        ours,
      ]).pipe(Effect.provideService(HostProcess.HomeDirectory, home), Effect.flip);
      assert.equal(error._tag, "T3DataFolderRefusedError");
      assert.deepEqual(yield* readTree(theirs), before);
    }),
  );

  it.effect("policy templates are not written there", () =>
    Effect.gen(function* () {
      const { home, theirs } = yield* makeHome;
      const before = yield* readTree(theirs);
      const error = yield* Command.runWith(policyCommand, { version: "0" })([
        "templates",
        theirs,
      ]).pipe(Effect.provideService(HostProcess.HomeDirectory, home), Effect.flip);
      assert.equal(error._tag, "T3DataFolderRefusedError");
      assert.deepEqual(yield* readTree(theirs), before);
    }),
  );

  it.effect("no command is written there to be run from", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const { home, theirs } = yield* makeHome;
      const before = yield* readTree(theirs);
      const runtime = path.join(home, ".combraton", "runtime");
      const error = yield* installCli().pipe(
        Effect.provideService(HostProcess.HomeDirectory, home),
        Effect.provideService(HostProcess.IsExecutable, true),
        Effect.provideService(HostProcess.Platform, "linux"),
        Effect.provideService(
          HostProcess.ExecutablePath,
          path.join(runtime, "versions", "1.0.0", "combraton"),
        ),
        Effect.provideService(HostProcess.Environment, {
          PATH: "/usr/bin",
          COMBRATON_INSTALL_BIN_DIR: path.join(theirs, "bin"),
        }),
        Effect.flip,
      );
      assert.match(error.message, REFUSED);
      assert.deepEqual(yield* readTree(theirs), before);
    }),
  );

  it.effect("browser setup under sudo keeps out of that person's T3 Code folder", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { home, theirs } = yield* makeHome;
      // The account database, as far as the setup asks it: it names that person's home.
      const tools = path.join(home, "tools");
      yield* fs.makeDirectory(tools);
      yield* fs.writeFileString(
        path.join(tools, "getent"),
        `#!/bin/sh\necho 'them:x:1000:1000::${home}:/bin/sh'\n`,
      );
      yield* fs.chmod(path.join(tools, "getent"), 0o755);
      yield* Effect.acquireRelease(
        Effect.sync(() => vi.stubEnv("PATH", `${tools}:${systemPath}`)),
        () => Effect.sync(() => void vi.unstubAllEnvs()),
      );
      yield* fs.symlink(theirs, path.join(home, ".combraton"));
      for (const chosen of [Option.none<string>(), Option.some(theirs)]) {
        const error = yield* setupBaseDir(chosen).pipe(
          Effect.provideService(HostProcess.Environment, { SUDO_USER: "them" }),
          Effect.provideService(HostProcess.HomeDirectory, path.join(home, "root")),
          Effect.flip,
        );
        assert.equal(
          error._tag,
          "T3DataFolderRefusedError",
          Option.getOrElse(chosen, () => ""),
        );
      }
    }),
  );

  it.effect("the npm launcher refuses it by any way of writing it", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { home, theirs } = yield* makeHome;
      yield* fs.symlink(path.join(theirs, "later"), path.join(home, "dangling"));
      yield* fs.symlink(path.join(theirs, "userdata"), path.join(home, "link"));
      const launcher = path.resolve(
        import.meta.dirname,
        "../../../../scripts/npm-launcher/combraton.mjs",
      );
      for (const folder of [
        theirs,
        path.join(home, "dangling"),
        `${home}${path.sep}link${path.sep}..`,
      ]) {
        const env = {
          HOME: home,
          USERPROFILE: home,
          COMBRATON_HOME: folder,
          // Nothing is downloaded: nothing listens there.
          COMBRATON_RELEASE_BASE_URL: "http://127.0.0.1:1",
        };
        const run = NodeChildProcess.spawnSync(process.execPath, [launcher], {
          env,
          encoding: "utf8",
        });
        assert.match(run.stderr, REFUSED, folder);
      }
    }),
  );
});
