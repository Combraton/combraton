// What stands in a project that the app sees as empty, because it has no chats.
import { layer as layerMemory, ProjectMemory } from "@combraton/memory";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";

import { layerProjectContents, ProjectContents } from "../src/index.ts";
import { createWork, layerDatabase, makeTestPlace, projectId, type TestPlace } from "./testkit.ts";

const hasAny = ({ database }: TestPlace, id = projectId) =>
  Effect.flatMap(ProjectContents, (contents) => contents.hasAny(id)).pipe(
    Effect.provide(
      Layer.fresh(
        layerProjectContents.pipe(
          Layer.provide(layerMemory),
          Layer.provide(layerDatabase(database)),
        ),
      ),
    ),
  );

it.live("a drawing without a chat counts, also when it is archived", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        expect(yield* hasAny(place)).toBe(false);
        const { workId } = yield* createWork(server);
        expect(yield* hasAny(place)).toBe(true);
        yield* server.archiveWork({ workId, archived: true });
        expect(yield* hasAny(place)).toBe(true);
        expect(yield* hasAny(place, "project-2")).toBe(false);
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live("a note counts until it is dropped", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* () {
        const memory = yield* ProjectMemory;
        const source = { workId: null, runId: null, stepId: null, chatId: null };
        const [note] = yield* memory.save({
          project: { id: projectId, folder: place.project },
          notes: [{ kind: "decision", text: "Birds are blue.", by: "person", source, files: [] }],
        });
        expect(yield* hasAny(place)).toBe(true);
        expect(yield* hasAny(place, "project-2")).toBe(false);
        yield* memory.drop({ ids: [note?.id ?? ""] });
        expect(yield* hasAny(place)).toBe(false);
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live("the person's drawing rules count, but not once they are blank", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        yield* server.saveDrawingRules({ projectId, text: "Always end with a check." });
        expect(yield* hasAny(place)).toBe(true);
        expect(yield* hasAny(place, "project-2")).toBe(false);
        yield* server.saveDrawingRules({ projectId, text: " \n " });
        expect(yield* hasAny(place)).toBe(false);
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live("the answer before a run counts when it has a command or a file to copy", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const hasAnyWith = (prepareCommand: string | null, copyFiles: readonly string[]) =>
          Effect.andThen(
            server.saveProjectSetup({ projectId, setup: { prepareCommand, copyFiles } }),
            hasAny(place),
          );
        expect(yield* hasAnyWith("npm ci", [])).toBe(true);
        expect(yield* hasAny(place, "project-2")).toBe(false);
        expect(yield* hasAnyWith(null, [".env"])).toBe(true);
        expect(yield* hasAnyWith(null, [])).toBe(false);
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live("a project does not count as empty when our data cannot be read", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* () {
        yield* Effect.flatMap(SqlClient.SqlClient, (sql) => sql`DROP TABLE memories`).pipe(
          Effect.provide(Layer.fresh(layerDatabase(place.database))),
        );
        expect((yield* Effect.flip(hasAny(place))).message).toBe("The memory could not be read.");
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
