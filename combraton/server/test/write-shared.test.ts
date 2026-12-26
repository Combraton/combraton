import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import type * as Path from "effect/Path";
import type * as Scope from "effect/Scope";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as PlatformError from "effect/PlatformError";
import { writeSharedTemplate } from "../src/shared-templates.ts";
import { workflow } from "./examples.ts";

const PLACE = ".combraton/workflows";
const layer = Layer.merge(NodeServices.layer, SecureRandom.layerWebCrypto);
const scoped = <A, E>(
  test: Effect.Effect<
    A,
    E,
    FileSystem.FileSystem | Path.Path | Scope.Scope | SecureRandom.SecureRandom
  >,
) => test.pipe(Effect.scoped, Effect.provide(layer));

/** A project whose shared templates are these files. */
const makeProject = Effect.fnUntraced(function* (files: Readonly<Record<string, string>>) {
  const fs = yield* FileSystem.FileSystem;
  const project = yield* fs.makeTempDirectoryScoped({ prefix: "a project é " });
  const folder = `${project}/${PLACE}`;
  if (Object.keys(files).length > 0) yield* fs.makeDirectory(folder, { recursive: true });
  for (const [name, text] of Object.entries(files)) {
    yield* fs.writeFileString(`${folder}/${name}`, text);
  }
  const names = Effect.map(fs.readDirectory(folder), (all) => all.toSorted());
  return { fs, project, folder, names };
});

const noSpace = (method: string) =>
  Effect.fail(
    PlatformError.systemError({ _tag: "Unknown", module: "FileSystem", method, description: "" }),
  );

describe("writing a shared template", () => {
  it.live("never takes the place of a file whose name differs only in capital letters", () =>
    scoped(
      Effect.gen(function* () {
        const { fs, project, folder, names } = yield* makeProject({
          "Mend-the-Login.json": "a colleague's",
        });
        const { templateId } = yield* writeSharedTemplate(project, workflow, null);
        expect(templateId).toBe(`${PLACE}/mend-the-login-2.json`);
        expect(yield* names).toEqual(["Mend-the-Login.json", "mend-the-login-2.json"]);
        expect(yield* fs.readFileString(`${folder}/Mend-the-Login.json`)).toBe("a colleague's");
      }),
    ),
  );

  it.live("gives each of several at once a file of its own, also in a new folder", () =>
    scoped(
      Effect.gen(function* () {
        const { project, names } = yield* makeProject({});
        const all = yield* Effect.all(
          Array.from({ length: 4 }, () => writeSharedTemplate(project, workflow, null)),
          { concurrency: "unbounded" },
        );
        const files = [
          "mend-the-login-2.json",
          "mend-the-login-3.json",
          "mend-the-login-4.json",
          "mend-the-login.json",
        ];
        expect(all.map(({ templateId }) => templateId).toSorted()).toEqual(
          files.map((name) => `${PLACE}/${name}`),
        );
        expect(yield* names).toEqual(files);
      }),
    ),
  );

  it.live("takes the next number when a file comes in the last moment", () =>
    scoped(
      Effect.gen(function* () {
        const { fs, project, folder, names } = yield* makeProject({});
        const late = `${folder}/mend-the-login.json`;
        const link: typeof fs.link = (from, to) =>
          (to.endsWith("mend-the-login.json")
            ? fs.writeFileString(late, "a colleague's")
            : Effect.void
          ).pipe(Effect.andThen(fs.link(from, to)));
        const { templateId } = yield* writeSharedTemplate(project, workflow, null).pipe(
          Effect.provideService(FileSystem.FileSystem, { ...fs, link }),
        );
        expect(templateId).toBe(`${PLACE}/mend-the-login-2.json`);
        expect(yield* fs.readFileString(late)).toBe("a colleague's");
        expect(yield* names).toEqual(["mend-the-login-2.json", "mend-the-login.json"]);
      }),
    ),
  );

  it.live("writes beside the file, so that nobody reads half of one", () =>
    scoped(
      Effect.gen(function* () {
        const { fs, project, names } = yield* makeProject({ "a.json": "old" });
        const written: string[] = [];
        const writeFileString: typeof fs.writeFileString = (file, text, options) => {
          written.push(file.replace(/.*[\\/]/, ""));
          return fs.writeFileString(file, text, options);
        };
        const write = (replaces: string | null) =>
          writeSharedTemplate(project, workflow, replaces).pipe(
            Effect.provideService(FileSystem.FileSystem, { ...fs, writeFileString }),
          );
        yield* write(null);
        yield* write(`${PLACE}/a.json`);
        expect(written).toEqual([
          expect.stringMatching(/^\..+\.tmp$/),
          expect.stringMatching(/^\..+\.tmp$/),
        ]);
        expect(yield* names).toEqual(["a.json", "mend-the-login.json"]);
      }),
    ),
  );

  it.live("leaves nothing behind when it fails", () =>
    scoped(
      Effect.gen(function* () {
        const { fs, project, folder, names } = yield* makeProject({ "a.json": "old" });
        const full = { ...fs, link: () => noSpace("link"), rename: () => noSpace("rename") };
        for (const replaces of [null, `${PLACE}/a.json`]) {
          const error = yield* writeSharedTemplate(project, workflow, replaces).pipe(
            Effect.provideService(FileSystem.FileSystem, full),
            Effect.flip,
          );
          expect(error.message).toBe("The template could not be written into the project.");
        }
        expect(yield* names).toEqual(["a.json"]);
        expect(yield* fs.readFileString(`${folder}/a.json`)).toBe("old");
      }),
    ),
  );
});
