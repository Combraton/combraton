#!/usr/bin/env node
// GitHub archives avoid npm scanning delays; output <output-dir>/combraton/ and publishable combraton.tgz.
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import { Command, Flag } from "effect/cli";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import * as HostProcess from "@combraton-base/shared/HostProcess";
import { CLI_ARCHIVE_PLATFORM_KEYS } from "@combraton-base/shared/cliRelease";
import { fromJsonStringPretty } from "@combraton-base/shared/schemaJson";
import serverPackageJson from "../apps/server/package.json" with { type: "json" };

import { windowsSystemTar } from "./lib/windows-tar.ts";

export const NPM_LAUNCHER_PACKAGE_NAME = "combraton";

const encodePackageJson = Schema.encodeEffect(fromJsonStringPretty(Schema.Unknown));

export class NpmLauncherCommandFailedError extends Schema.TaggedError<NpmLauncherCommandFailedError>()(
  "NpmLauncherCommandFailedError",
  { command: Schema.String, exitCode: Schema.Int },
) {
  override get message(): string {
    return `${this.command} exited with code ${this.exitCode}.`;
  }
}

/** engines requires import.meta.dirname and fetch. `combraton` is read back by npmReleaseDatabaseMigration. */
export function npmLauncherPackageManifest(version: string, databaseMigration: number) {
  return {
    name: NPM_LAUNCHER_PACKAGE_NAME,
    version,
    description:
      "Run coding agents as a drawing you can read, change and check. On your own computer, with the agents you already use. In beta.",
    keywords: ["coding-agents", "claude-code", "codex", "workflow"],
    homepage: "https://github.com/Combraton/combraton#readme",
    bugs: "https://github.com/Combraton/combraton/issues",
    license: serverPackageJson.license,
    repository: serverPackageJson.repository,
    bin: { combraton: "./bin/combraton.mjs" },
    files: ["bin", "dist"],
    engines: { node: ">=20.11" },
    combraton: { databaseMigration },
  };
}

/** Highest server migration id, from the `NNN_Name.ts` files the server registers. */
const latestServerMigrationId = Effect.fn("latestServerMigrationId")(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const dir = yield* path.fromFileUrl(
    new URL("../apps/server/src/persistence/Migrations/", import.meta.url),
  );
  const ids = (yield* fs.readDirectory(dir)).flatMap((name) => {
    const id = /^(\d+)_\w+\.ts$/.exec(name)?.[1];
    return id === undefined ? [] : [Number(id)];
  });
  return Math.max(0, ...ids);
});

export class NpmLauncherMissingSumError extends Schema.TaggedError<NpmLauncherMissingSumError>()(
  "NpmLauncherMissingSumError",
  { archive: Schema.String, sumsFile: Schema.String },
) {
  override get message(): string {
    return `${this.sumsFile} has no checksum for ${this.archive}.`;
  }
}

/** The sums of this version's programs, which the starter compares with. Every system must be there. */
const readSums = Effect.fn("readSums")(function* (version: string, sumsFile: string) {
  const fs = yield* FileSystem.FileSystem;
  const sums = yield* fs.readFileString(sumsFile);
  for (const key of CLI_ARCHIVE_PLATFORM_KEYS) {
    const archive = `combraton-${version}-${key}.${key.startsWith("win32") ? "zip" : "tar.gz"}`;
    const listed = sums.split(/\r?\n/).some((line) => {
      const [sum = "", name] = line.trim().split(/\s+\*?/);
      return name === archive && /^[0-9a-f]{64}$/.test(sum);
    });
    if (!listed) return yield* new NpmLauncherMissingSumError({ archive, sumsFile });
  }
  return sums;
});

export const buildNpmLauncher = Effect.fn("buildNpmLauncher")(function* (input: {
  readonly version: string;
  readonly outputDir: string;
  /** The SHA256SUMS of the release. */
  readonly sums: string;
}) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const sums = yield* readSums(input.version, input.sums);
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const sourceDir = yield* path.fromFileUrl(new URL("./npm-launcher/", import.meta.url));

  yield* fs.makeDirectory(input.outputDir, { recursive: true });
  const scratch = yield* fs.makeTempDirectoryScoped({
    directory: input.outputDir,
    prefix: ".launcher-",
  });
  const stageDir = path.join(scratch, "package");
  yield* fs.makeDirectory(path.join(stageDir, "bin"), { recursive: true });
  yield* fs.makeDirectory(path.join(stageDir, "dist"));
  yield* fs.writeFileString(
    path.join(stageDir, "package.json"),
    `${yield* encodePackageJson(
      npmLauncherPackageManifest(input.version, yield* latestServerMigrationId()),
    )}\n`,
  );
  for (const file of (yield* fs.readDirectory(sourceDir)).filter(
    (name) => name.endsWith(".mjs") && name !== "bin.mjs",
  )) {
    yield* fs.copyFile(path.join(sourceDir, file), path.join(stageDir, "bin", file));
  }
  yield* fs.writeFileString(path.join(stageDir, "bin/SHA256SUMS"), sums);
  yield* fs.chmod(path.join(stageDir, "bin/combraton.mjs"), 0o755);
  yield* fs.copyFile(path.join(sourceDir, "bin.mjs"), path.join(stageDir, "dist/bin.mjs"));
  yield* fs.copyFile(path.join(sourceDir, "README.md"), path.join(stageDir, "README.md"));
  const licence = yield* path.fromFileUrl(new URL("../LICENSE", import.meta.url));
  yield* fs.copyFile(licence, path.join(stageDir, "LICENSE"));

  const packageDir = path.join(input.outputDir, NPM_LAUNCHER_PACKAGE_NAME);
  const tarball = path.join(input.outputDir, `${NPM_LAUNCHER_PACKAGE_NAME}.tgz`);
  yield* fs.remove(tarball, { force: true });
  const tar = (yield* HostProcess.Platform) === "win32" ? windowsSystemTar() : "tar";
  // npm tarballs root everything under `package/`.
  const child = yield* spawner.spawn(
    ChildProcess.make(tar, ["-czf", tarball, "-C", scratch, "package"], {
      stdout: "inherit",
      stderr: "inherit",
    }),
  );
  const exitCode = Number(yield* child.exitCode);
  if (exitCode !== 0) {
    return yield* new NpmLauncherCommandFailedError({ command: `tar (${tarball})`, exitCode });
  }
  yield* fs.remove(packageDir, { recursive: true, force: true });
  yield* fs.rename(stageDir, packageDir);
  yield* Effect.log(`[npm-launcher] Wrote ${packageDir} and ${tarball}`);
  return { packageDir, tarball };
}, Effect.scoped);

const command = Command.make(
  "build-npm-launcher",
  {
    version: Flag.String("version").pipe(
      Flag.withDescription("Exact release version; the launcher downloads this version's archive."),
    ),
    outputDir: Flag.String("output-dir").pipe(Flag.withDefault("npm-packages")),
    sums: Flag.String("sums").pipe(
      Flag.withDescription(
        "SHA256SUMS of this version's programs; the launcher accepts no others.",
      ),
    ),
  },
  buildNpmLauncher,
).pipe(Command.withDescription("Build the combraton npm launcher package."));

if (import.meta.main) {
  Command.run(command, { version: "0.0.0" }).pipe(
    Effect.provide(Layer.mergeAll(Logger.layer([Logger.consolePretty()]), NodeServices.layer)),
    NodeRuntime.runMain,
  );
}
