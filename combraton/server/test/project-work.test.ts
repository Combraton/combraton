// What the page of a project is told about its work: small drawings, results, and notes handed on.
import * as NodeServices from "@effect/platform-node/NodeServices";
import type { WorkView } from "@combraton/drawing/views";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Stream from "effect/Stream";

import { checked, ended, reviewed, sentBack, started, workflow } from "./examples.ts";
import { decide, finished, folderOf, makeGiven, noted, wrote } from "./path-notes.ts";
import {
  createWork,
  makeTestPlace,
  projectId,
  pushAll,
  runStateIs,
  setup,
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
            checks: 1,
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
        const given = [{ workId: old.workId, memoryId, kind: "finding", isPersons: false, text }];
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

it.live("a note with the words of the person is told in these words, as its step got it", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const giveTo = makeGiven(place, 0);
    const words = "The login fails on Sundays, so test it on a Sunday.";
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        yield* server.saveProjectSetup({ projectId, setup });
        const from = { kind: "workflow", workflow } as const;
        const old = yield* server.createWork({ projectId, goal: words, from, chatId: null });
        const { runId } = yield* server.startRun({ workId: old.workId, seen: 1 });
        const notes = [noted("The login may only be tested on Sundays", words)];
        yield* pushAll(place, runId, [started("build"), ended("build", { notes }), finished]);
        yield* watchUntil(server, old.workId, runStateIs("done"));

        const next = yield* startWork(server);
        const { confirmed: told } = yield* giveTo(next.runId, "build");
        expect(told).toContain(words);
        expect(told).not.toContain("may only be tested");
        yield* pushAll(place, next.runId, [started("build")]);
        const working = ({ runs }: WorkView) => runs[0]?.steps[0]?.state === "working";
        yield* watchUntil(server, next.workId, working);
        const { works } = yield* server.projectWork({ projectId });
        expect(works[0]?.given).toMatchObject([{ kind: "decision", isPersons: true, text: words }]);

        // What the person has confirmed is told as it stands in the memory.
        yield* decide(server, "The login may only be tested on Sundays", true);
        yield* pushAll(place, next.runId, [ended("build", {}), finished]);
        const third = yield* startWork(server);
        yield* makeGiven(place, 0)(third.runId, "build");
        yield* pushAll(place, third.runId, [started("build")]);
        yield* watchUntil(server, third.workId, working);
        const now = yield* server.projectWork({ projectId });
        expect(now.works[0]?.given).toMatchObject([
          { isPersons: false, text: "The login may only be tested on Sundays" },
        ]);
      }),
    );
  }).pipe(Effect.scoped, provided),
);

it.live("a note stays handed on while the work was sent back and waits for its next round", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const giveTo = makeGiven(place, 0);
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const old = yield* startWork(server);
        const early = noted("The login fails on Sundays when it rains", "", {
          kind: "finding",
          by: "agent",
        });
        const end = ended("build", { notes: [early] });
        yield* pushAll(place, old.runId, [started("build"), end, finished]);
        yield* watchUntil(server, old.workId, runStateIs("done"));

        const next = yield* startWork(server);
        yield* giveTo(next.runId, "build");
        const refused = ended("review", { verdict: "sendBack", mustChange: "Look again" });
        yield* pushAll(place, next.runId, [
          started("build"),
          ended("build", {}),
          started("review"),
          refused,
          sentBack("review", 2),
        ]);
        yield* watchUntil(
          server,
          next.workId,
          ({ runs }) => runs[0]?.steps[0]?.state === "waiting" && runs[0].steps[0].round === 1,
        );
        const textsNow = Effect.map(server.projectWork({ projectId }), ({ works }) =>
          works[0]?.given.map(({ text }) => text),
        );
        expect(yield* textsNow).toEqual([early.text]);

        // Its next round has a brief already, and has not begun.
        const later = "The login of a guest fails";
        const other = yield* startWork(server);
        const more = [noted(later, "", { kind: "finding", by: "agent" })];
        yield* pushAll(place, other.runId, [started("build"), ended("build", { notes: more })]);
        yield* watchUntil(server, other.workId, ({ runs }) => runs[0]?.steps[0]?.state === "done");
        yield* giveTo(next.runId, "build");
        const { works } = yield* server.projectWork({ projectId });
        const given = works.find(({ workId }) => workId === next.workId)?.given ?? [];
        expect(given.map(({ text }) => text)).toEqual([early.text]);
      }),
    );
  }).pipe(Effect.scoped, provided),
);

it.live("a check that the person went on without counts, and has not passed", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { workId, runId } = yield* startWork(server);
        yield* pushAll(place, runId, [...reviewed, started("tests"), checked(1), finished]);
        yield* watchUntil(server, workId, runStateIs("done"));
        const [work] = (yield* server.projectWork({ projectId })).works;
        expect(work).toMatchObject({ checks: 1, proved: [] });
      }),
    );
  }).pipe(Effect.scoped, provided),
);
