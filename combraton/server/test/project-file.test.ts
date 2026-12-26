import { onWindows } from "@combraton/runner/testing";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import type * as Path from "effect/Path";
import type * as Scope from "effect/Scope";
import { readProjectFile } from "../src/project-file.ts";

const scoped = <A, E>(test: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path | Scope.Scope>) =>
  test.pipe(Effect.scoped, Effect.provide(NodeServices.layer));

const makeProject = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const place = yield* fs.makeTempDirectoryScoped({ prefix: "a project é " });
  const project = `${place}/project`;
  yield* fs.makeDirectory(`${project}/deep`, { recursive: true });
  return { fs, project, outside: `${place}/outside.txt` };
});

describe("a file of a project", () => {
  it.live("is read when it is an ordinary one inside of it, up to 200 kB", () =>
    scoped(
      Effect.gen(function* () {
        const { fs, project } = yield* makeProject;
        yield* fs.writeFileString(`${project}/deep/a.txt`, "größe");
        yield* fs.symlink(`${project}/deep/a.txt`, `${project}/link.txt`);
        yield* fs.writeFileString(`${project}/full.txt`, "x".repeat(200_000));
        expect(yield* readProjectFile(project, "deep/a.txt")).toEqual({ text: "größe" });
        expect(yield* readProjectFile(project, "link.txt")).toEqual({ text: "größe" });
        expect(yield* readProjectFile(project, "full.txt")).toEqual({ text: "x".repeat(200_000) });
      }),
    ),
  );

  it.live("is not read when it leads out, is no file or is too large", () =>
    scoped(
      Effect.gen(function* () {
        const { fs, project, outside } = yield* makeProject;
        yield* fs.writeFileString(outside, "secret");
        yield* fs.symlink(outside, `${project}/link.txt`);
        yield* fs.writeFileString(`${project}/large.txt`, "x".repeat(200_001));
        const read = (name: string) => readProjectFile(project, name);
        expect(yield* read("link.txt")).toEqual({ why: "outside" });
        expect(yield* read("../outside.txt")).toEqual({ why: "outside" });
        expect(yield* read("deep")).toEqual({ why: "notAFile" });
        expect(yield* read("large.txt")).toEqual({ why: "tooLarge" });
        // Windows has no files for its devices.
        if (onWindows) return;
        yield* fs.symlink("/dev/zero", `${project}/endless.txt`);
        expect(yield* read("endless.txt")).toEqual({ why: "outside" });
        expect(yield* readProjectFile("/dev", "zero")).toEqual({ why: "notAFile" });
      }),
    ),
  );

  it.live("is not read further than that when it is larger than it says", () =>
    scoped(
      Effect.gen(function* () {
        const { fs, project } = yield* makeProject;
        yield* fs.writeFileString(`${project}/liar.txt`, "x".repeat(900_000));
        yield* fs.writeFileString(`${project}/small.txt`, "small");
        const small = yield* fs.stat(`${project}/small.txt`);
        const read = readProjectFile(project, "liar.txt").pipe(
          Effect.provideService(FileSystem.FileSystem, {
            ...fs,
            stat: () => Effect.succeed(small),
          }),
        );
        expect(yield* read).toEqual({ why: "tooLarge" });
      }),
    ),
  );
});
