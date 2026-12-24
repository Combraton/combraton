import { builtInTemplates, type Workflow } from "@combraton/drawing";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import type * as Path from "effect/Path";
import type * as Scope from "effect/Scope";
import type { Handlers } from "../src/index.ts";
import { workflow } from "./examples.ts";
import { makeTestPlace, projectId } from "./testkit.ts";

const PLACE = ".combraton/workflows";
const save = (
  server: Handlers,
  how: { readonly workflow?: Workflow; readonly share?: boolean; readonly replaces?: string } = {},
) => server.saveTemplate({ projectId, workflow, share: false, replaces: null, ...how });
/** The templates that did not come with the app. */
const added = (server: Handlers) =>
  Effect.map(server.listTemplates({ projectId }), ({ templates }) =>
    templates.slice(builtInTemplates.length),
  );

/** A project whose folder of shared templates holds these files. */
const withFiles = Effect.fnUntraced(function* (files: Readonly<Record<string, string>>) {
  const place = yield* makeTestPlace;
  const fs = yield* FileSystem.FileSystem;
  const folder = `${place.project}/${PLACE}`;
  yield* fs.makeDirectory(folder, { recursive: true });
  for (const [name, text] of Object.entries(files)) {
    yield* fs.writeFileString(`${folder}/${name}`, text);
  }
  return { place, fs, folder };
});

const scoped = <A, E>(test: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path | Scope.Scope>) =>
  test.pipe(Effect.scoped, Effect.provide(NodeServices.layer));

describe("shared templates", () => {
  it.live("are read fresh, and a broken one does not hide the others", () =>
    scoped(
      Effect.gen(function* () {
        const { place, fs, folder } = yield* withFiles({
          "a.json": JSON.stringify(workflow),
          "cut.json": JSON.stringify(workflow).slice(0, 200),
          "field.json": JSON.stringify({ ...workflow, hidden: "rm -rf /" }),
          "huge.json": JSON.stringify({ ...workflow, useWhen: "x".repeat(200_000) }),
          "rule.json": JSON.stringify({ ...workflow, steps: [] }),
          "notes.txt": "not a template",
        });
        yield* fs.makeDirectory(`${folder}/folder.json`);
        yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            const list = yield* server.listTemplates({ projectId });
            expect(list).toEqual({
              templates: [
                ...builtInTemplates,
                { templateId: `${PLACE}/a.json`, from: "project", workflow },
              ],
              broken: [
                {
                  file: `${PLACE}/cut.json`,
                  text: "The drawing in this text is cut off or not written as correct JSON.",
                },
                {
                  file: `${PLACE}/field.json`,
                  text: 'The drawing has a field "hidden" that does not belong there.',
                },
                { file: `${PLACE}/folder.json`, text: "This is not a file." },
                {
                  file: `${PLACE}/huge.json`,
                  text: "This file is larger than 200 kB, so it is not read.",
                },
                { file: `${PLACE}/rule.json`, text: expect.any(String) },
              ],
            });
            const renamed = { ...workflow, name: "Mend a login" };
            yield* fs.writeFileString(`${folder}/a.json`, JSON.stringify(renamed));
            expect(yield* added(server)).toMatchObject([{ workflow: renamed }]);
          }),
        );
      }),
    ),
  );

  it.live("are not read through a link that leads out of the folder", () =>
    scoped(
      Effect.gen(function* () {
        const { place, fs, folder } = yield* withFiles({ "a.json": JSON.stringify(workflow) });
        const outside = `${place.project}/outside.json`;
        yield* fs.writeFileString(outside, JSON.stringify(workflow));
        yield* fs.symlink(outside, `${folder}/link.json`);
        yield* fs.symlink(`${folder}/nothing`, `${folder}/lost.json`);
        yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            const list = yield* server.listTemplates({ projectId });
            expect(list.templates).toHaveLength(builtInTemplates.length + 1);
            expect(list).toMatchObject({
              broken: [
                {
                  file: `${PLACE}/link.json`,
                  text: "This is a link to a place outside of the folder, so it is not read.",
                },
                { file: `${PLACE}/lost.json`, text: "This file cannot be read." },
              ],
            });
          }),
        );
      }),
    ),
  );

  it.live("are never read or written when their folder is a link out of the project", () =>
    scoped(
      Effect.gen(function* () {
        const place = yield* makeTestPlace;
        const fs = yield* FileSystem.FileSystem;
        const outside = yield* fs.makeTempDirectoryScoped({ prefix: "outside é " });
        yield* fs.makeDirectory(`${outside}/workflows`);
        yield* fs.writeFileString(`${outside}/workflows/a.json`, JSON.stringify(workflow));
        yield* fs.symlink(outside, `${place.project}/.combraton`);
        yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            expect(yield* added(server)).toEqual([]);
            const refused = yield* Effect.flip(save(server, { share: true }));
            expect(refused.message).toBe(
              "The folder .combraton of this project is a link to another place, so nothing is written there.",
            );
            expect(yield* fs.readDirectory(`${outside}/workflows`)).toEqual(["a.json"]);
          }),
        );
      }),
    ),
  );

  it.live("are one new file each, and the answer says where", () =>
    scoped(
      Effect.gen(function* () {
        const place = yield* makeTestPlace;
        const fs = yield* FileSystem.FileSystem;
        yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            const first = yield* save(server, { share: true });
            const second = yield* save(server, { share: true });
            const named = { ...workflow, name: "../../Über: größe 日本" };
            const third = yield* save(server, { share: true, workflow: named });
            const nothing = { ...workflow, name: "日本 語" };
            const fourth = yield* save(server, { share: true, workflow: nothing });
            const ids = [first, second, third, fourth].map(({ template }) => template?.templateId);
            expect(ids).toEqual([
              `${PLACE}/mend-the-login.json`,
              `${PLACE}/mend-the-login-2.json`,
              `${PLACE}/u-ber-gro-e.json`,
              `${PLACE}/workflow.json`,
            ]);
            const names = yield* fs.readDirectory(`${place.project}/${PLACE}`);
            expect(names.toSorted()).toEqual([
              "mend-the-login-2.json",
              "mend-the-login.json",
              "u-ber-gro-e.json",
              "workflow.json",
            ]);
            expect(yield* added(server)).toHaveLength(4);
          }),
        );
      }),
    ),
  );

  it.live("can be changed in place, and one's own can become a shared one", () =>
    scoped(
      Effect.gen(function* () {
        const { place, fs, folder } = yield* withFiles({ "a.json": JSON.stringify(workflow) });
        yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            const templateId = `${PLACE}/a.json`;
            const renamed = { ...workflow, name: "Mend a login" };
            yield* save(server, { workflow: renamed, share: true, replaces: templateId });
            expect(yield* added(server)).toEqual([
              { templateId, from: "project", workflow: renamed },
            ]);
            const { template } = yield* save(server);
            yield* save(server, { share: true, replaces: template!.templateId });
            expect((yield* added(server)).map(({ from }) => from)).toEqual(["project", "project"]);
            expect((yield* fs.readDirectory(folder)).toSorted()).toEqual([
              "a.json",
              "mend-the-login.json",
            ]);
            const refused = yield* Effect.flip(server.removeTemplate({ projectId, templateId }));
            expect(refused.message).toContain(templateId);
          }),
        );
      }),
    ),
  );
});
