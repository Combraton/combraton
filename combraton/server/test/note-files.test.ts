// Where the files of a note are looked at: in the folder of its run until the person has its changes.
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as SqlClient from "effect/sql/SqlClient";

import type { Handlers } from "../src/index.ts";
import { ended, started } from "./examples.ts";
import {
  layerDatabase,
  makeTestPlace,
  projectId,
  pushAll,
  runStateIs,
  startWork,
  watchUntil,
} from "./testkit.ts";

/** A place where every run works in `own`, and the note that a step writes about a file there. */
const makePlaceWithRun = Effect.gen(function* () {
  const place = yield* makeTestPlace;
  const fs = yield* FileSystem.FileSystem;
  const own = yield* fs.makeTempDirectoryScoped({ prefix: "a run é " });
  const { create } = place.folders;
  Object.assign(place.folders, {
    create: (input: Parameters<typeof create>[0]) =>
      Effect.map(create(input), (made) => ({ ...made, folder: own })),
  });
  const change = (folder: string, text: string) => fs.writeFileString(`${folder}/login.ts`, text);
  const runToEnd = Effect.fnUntraced(function* (server: Handlers, inRun: string) {
    const { runId, workId } = yield* startWork(server);
    yield* change(own, inRun);
    const note = { kind: "finding", by: "agent", text: "5 tries", files: ["login.ts"] } as const;
    const end = ended("build", { notes: [note] });
    yield* pushAll(place, runId, [started("build"), end, { type: "finished" }]);
    yield* watchUntil(server, workId, runStateIs("done"));
  });
  return { ...place, own, change, runToEnd, remove: fs.remove(own, { recursive: true }) };
});

const outdated = (server: Handlers) =>
  Effect.map(server.listMemory({ projectId }), ({ memories }) =>
    Object.fromEntries(memories.map(({ text, changedFiles }) => [text, changedFiles])),
  );

it.live("compares the files of a note in the folder of its run, until the person has them", () =>
  Effect.gen(function* () {
    const { project, database, own, change, runToEnd, whileOpen } = yield* makePlaceWithRun;
    yield* whileOpen(
      Effect.fnUntraced(function* (server) {
        yield* runToEnd(server, "new, by the step");
        const mine = { projectId, kind: "decision", files: ["login.ts"], chatId: null } as const;
        yield* server.saveMemory({ ...mine, text: "Mine" });
        expect(yield* outdated(server)).toEqual({ "5 tries": [], Mine: [] });

        yield* change(own, "changed again in the run");
        expect(yield* outdated(server)).toEqual({ "5 tries": ["login.ts"], Mine: [] });
        // "Still true", and then the person's own words for it.
        yield* server.saveMemory({ ...mine, kind: "finding", text: "5 tries" });
        expect(yield* outdated(server)).toEqual({ "5 tries": [], Mine: [] });
        const { memories } = yield* server.listMemory({ projectId });
        const memoryId = memories.find(({ text }) => text === "5 tries")?.memoryId ?? "";
        const words = { projectId, memoryId, text: "Five tries", files: ["login.ts"] };
        yield* server.changeMemory(words);
        expect(yield* outdated(server)).toEqual({ "Five tries": [], Mine: [] });

        // A merge always comes after the start of its run.
        yield* Effect.flatMap(
          SqlClient.SqlClient,
          (sql) => sql`UPDATE runs SET merged_at = '2100-01-01T00:00:00.000Z'`,
        ).pipe(Effect.provide(layerDatabase(database), { local: true }));
        expect(yield* outdated(server)).toEqual({ "Five tries": ["login.ts"], Mine: [] });
        yield* change(project, "changed again in the run");
        expect(yield* outdated(server)).toEqual({ "Five tries": [], Mine: ["login.ts"] });
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live("looks in the person's folder when the folder of the run is gone", () =>
  Effect.gen(function* () {
    const { remove, runToEnd, whileOpen } = yield* makePlaceWithRun;
    yield* whileOpen(
      Effect.fnUntraced(function* (server) {
        yield* runToEnd(server, "old");
        yield* remove;
        expect(yield* outdated(server)).toEqual({ "5 tries": [] });
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
