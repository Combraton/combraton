// What the page of a project is told about its work: small drawings, results, and notes handed on.
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Stream from "effect/Stream";

import { ended, started, workflow } from "./examples.ts";
import { finished, folderOf, makeGiven, noted, wrote } from "./path-notes.ts";
import {
  createWork,
  makeTestPlace,
  projectId,
  pushAll,
  runStateIs,
  startWork,
  watchUntil,
} from "./testkit.ts";

const provided = Effect.provide(NodeServices.layer);

it.live("a draft has its drawing without a word of it, and no result", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { workId } = yield* createWork(server);
        const { works } = yield* server.projectWork({ projectId });
        expect(works).toEqual([
          {
            workId,
            goal: "The login fails on Sundays.",
            workflow: {
              steps: workflow.steps.map(({ id, kind, after }) => ({ id, kind, after })),
              loops: workflow.loops.map(({ from, backTo }) => ({ from, backTo })),
            },
            runs: [],
            merged: false,
            changesFiles: true,
            proved: [],
            result: null,
            given: [],
          },
        ]);
        expect(yield* server.projectWork({ projectId: "project-2" })).toEqual({ works: [] });
        yield* server.archiveWork({ workId, archived: true });
        expect(yield* server.projectWork({ projectId })).toEqual({ works: [] });
      }),
    );
  }).pipe(Effect.scoped, provided),
);

it.live("a goal that is very long comes with its beginning only", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const from = { kind: "workflow", workflow } as const;
        yield* server.createWork({ projectId, goal: "é".repeat(5000), from, chatId: null });
        const { works } = yield* server.projectWork({ projectId });
        expect(works[0]?.goal).toBe(`${"é".repeat(399)}…`);
      }),
    );
  }).pipe(Effect.scoped, provided),
);

it.live("finished work says what its agent did, and whether it is merged", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { workId, runId } = yield* startWork(server);
        const done = ended("build", { result: "The login works on Sundays" });
        yield* pushAll(place, runId, [started("build"), done, ...wrote("review"), finished]);
        yield* watchUntil(server, workId, runStateIs("done"));
        const before = (yield* server.projectWork({ projectId })).works[0];
        expect(before).toMatchObject({
          workflow: null,
          merged: false,
          proved: [],
          result: "The login works on Sundays",
          given: [],
        });
        expect(before?.runs[0]?.steps).toContainEqual({
          stepId: "build",
          state: "done",
          proved: false,
          reused: false,
          startedAt: expect.any(String),
        });
        const fs = yield* FileSystem.FileSystem;
        yield* fs.writeFileString(`${yield* folderOf(place, runId)}/login.ts`, "new");
        const { state: seen } = yield* server.toMerge({ runId });
        yield* server.merge({ runId, seen });
        expect((yield* server.projectWork({ projectId })).works[0]).toMatchObject({ merged: true });
      }),
    );
  }).pipe(Effect.scoped, provided),
);

it.live("a note counts as handed on only when a step of the other work was given it", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const giveTo = makeGiven(place, 0);
    const text = "The login fails on Sundays when it rains";
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const old = yield* startWork(server);
        const notes = [noted(text, "", { kind: "finding", by: "agent" })];
        const end = ended("build", { notes });
        yield* pushAll(place, old.runId, [started("build"), end, finished]);
        yield* watchUntil(server, old.workId, runStateIs("done"));

        const next = yield* startWork(server);
        const givenNow = Effect.map(server.projectWork({ projectId }), ({ works }) =>
          works.map(({ workId, given }) => ({ workId, given })),
        );
        const none = [
          { workId: next.workId, given: [] },
          { workId: old.workId, given: [] },
        ];
        expect(yield* givenNow).toEqual(none);
        // The brief is ready, and the step has not begun.
        yield* giveTo(next.runId, "build");
        expect(yield* givenNow).toEqual(none);

        yield* pushAll(place, next.runId, [started("build")]);
        yield* watchUntil(
          server,
          next.workId,
          ({ runs }) => runs[0]?.steps[0]?.state === "working",
        );
        const { memories } = yield* server.listMemory({ projectId });
        const memoryId = memories[0]?.memoryId;
        const given = [{ workId: old.workId, memoryId, kind: "finding", text }];
        expect(yield* givenNow).toEqual([{ workId: next.workId, given }, none[1]]);

        // It stays true when the note is dropped, and goes with the end of the work.
        yield* server.decideMemory({ memoryIds: [memoryId ?? ""], keep: false });
        expect(yield* givenNow).toEqual([{ workId: next.workId, given }, none[1]]);
        yield* pushAll(place, next.runId, [ended("build", {}), finished]);
        yield* watchUntil(server, next.workId, runStateIs("done"));
        expect(yield* givenNow).toEqual(none);
      }),
    );
  }).pipe(Effect.scoped, provided),
);

it.live("a merge is something that happened, so the row of the work says when", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { workId, runId } = yield* startWork(server);
        yield* pushAll(place, runId, [...wrote("build"), ...wrote("review"), finished]);
        yield* watchUntil(server, workId, runStateIs("done"));
        const rowNow = Effect.map(Stream.runHead(server.watchAllWork({})), (found) =>
          found._tag === "Some" && found.value.type === "whole" ? found.value.rows[0] : undefined,
        );
        yield* (yield* FileSystem.FileSystem).writeFileString(
          `${yield* folderOf(place, runId)}/login.ts`,
          "new",
        );
        const { state: seen } = yield* server.toMerge({ runId });
        yield* server.merge({ runId, seen });
        const work = yield* watchUntil(server, workId, ({ runs }) => runs[0]?.mergedAt !== null);
        expect((yield* rowNow)?.updatedAt).toBe(work.runs[0]?.mergedAt);
      }),
    );
  }).pipe(Effect.scoped, provided),
);
