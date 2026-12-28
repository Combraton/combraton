import { builtInTemplates, withChatInFront, type Workflow } from "@combraton/drawing";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import type * as Path from "effect/Path";
import type * as Scope from "effect/Scope";
import type { Handlers } from "../src/index.ts";
import { sharedTemplateOf } from "../src/shared-templates.ts";
import { workflow } from "./examples.ts";
import { makeTestPlace, projectId, watchUntil } from "./testkit.ts";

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
  it.live("have no step that nobody runs, also when somebody wrote one into the file", () =>
    scoped(
      Effect.gen(function* () {
        const twice = withChatInFront(withChatInFront(workflow, "claude"), "codex");
        const { place } = yield* withFiles({ "a.json": JSON.stringify(twice) });
        yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            expect((yield* added(server)).map((one) => one.workflow)).toEqual([workflow]);
            const from = { kind: "template", templateId: `${PLACE}/a.json`, values: {} } as const;
            const made = yield* server.createWork({ projectId, goal: "", from, chatId: null });
            const work = yield* watchUntil(server, made.workId, () => true);
            expect(work.workflow).toEqual(workflow);
          }),
        );
      }),
    ),
  );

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
                  text: "This file is not written as correct JSON.",
                },
                {
                  file: `${PLACE}/field.json`,
                  text: "The drawing has a field “hidden” that does not belong there.",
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

  it.live("are read up to 200 files, and what is left out is said", () =>
    scoped(
      Effect.gen(function* () {
        const name = (index: number) => `${String(index).padStart(3, "0")}.JSON`;
        const text = JSON.stringify(workflow);
        const { place } = yield* withFiles(
          Object.fromEntries(Array.from({ length: 203 }, (_, index) => [name(index), text])),
        );
        yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            const { templates, broken } = yield* server.listTemplates({ projectId });
            expect(templates.at(-1)?.templateId).toBe(`${PLACE}/${name(199)}`);
            expect(templates).toHaveLength(builtInTemplates.length + 200);
            expect(broken).toEqual([
              {
                file: `${PLACE}/${name(200)}`,
                text: "Only the first 200 files here are read. This one and 2 more are left out.",
              },
            ]);
          }),
        );
      }),
    ),
  );

  it.live("start a work with only their own file, by a name in this folder", () =>
    scoped(
      Effect.gen(function* () {
        const { place, fs, folder } = yield* withFiles({
          "a.json": JSON.stringify(workflow),
          "cut.json": "{",
        });
        yield* fs.writeFileString(`${place.project}/outside.json`, JSON.stringify(workflow));
        const read: string[] = [];
        const stat: typeof fs.stat = (file) => {
          read.push(file.replace(/.*[\\/]/, ""));
          return fs.stat(file);
        };
        const one = (templateId: string) =>
          sharedTemplateOf(place.project, templateId).pipe(
            Effect.provideService(FileSystem.FileSystem, { ...fs, stat }),
          );
        expect(yield* one(`${PLACE}/a.json`)).toMatchObject({ from: "project", workflow });
        expect(read).toEqual(["a.json"]);
        for (const name of ["../../outside.json", "cut.json", "gone.json", "", "../a.json"]) {
          expect((yield* Effect.flip(one(`${PLACE}/${name}`))).reason).toBe("notFound");
        }
        expect(yield* fs.exists(folder)).toBe(true);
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

  it.live("have no effort, as an older app would call the file broken", () =>
    scoped(
      Effect.gen(function* () {
        const place = yield* makeTestPlace;
        const fs = yield* FileSystem.FileSystem;
        const steps = workflow.steps.map((step) =>
          step.id === "build" ? { ...step, effort: "high" } : step,
        );
        const chosen: Workflow = { ...workflow, steps };
        yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            yield* save(server, { workflow: chosen });
            yield* save(server, { share: true, workflow: chosen });
            const kept = (yield* added(server)).map((one) => one.workflow);
            expect(kept).toHaveLength(2);
            expect(kept).toEqual(expect.arrayContaining([chosen, workflow]));
            const file = `${place.project}/${PLACE}/mend-the-login.json`;
            expect(yield* fs.readFileString(file)).not.toContain("effort");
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
