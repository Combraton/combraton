// The notes of a step when the memory does not have them, cannot answer, or is turned off.
import type { NoteView, WorkView } from "@combraton/drawing/views";
import type { AgentNote, RunEvent } from "@combraton/runner";
import { StepMemory } from "@combraton/runner";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import type { Handlers } from "../src/index.ts";
import { noteText } from "../src/step-notes.ts";
import { ended, started } from "./examples.ts";
import {
  layerDatabase,
  makeTestPlace,
  projectId,
  pushAll,
  runStateIs,
  startWork,
  type TestPlace,
  watchUntil,
} from "./testkit.ts";

const provided = Effect.provide(NodeServices.layer);
const finished: RunEvent = { type: "finished" };
const wrote = (...texts: readonly string[]): RunEvent => {
  const notes = texts.map((text): AgentNote => ({
    kind: "decision",
    by: "agent",
    text,
    files: [],
  }));
  return ended("build", { notes });
};
const buildIsDone = ({ runs }: WorkView) =>
  (runs[0]?.steps ?? []).some(({ stepId, state }) => stepId === "build" && state === "done");

/** Changes the database beside the server, as an older version or a fault would have left it. */
const inDatabase = ({ database }: TestPlace, ...statements: readonly string[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    for (const statement of statements) yield* sql.unsafe(statement);
  }).pipe(Effect.provide(layerDatabase(database), { local: true }), Effect.orDie);

/** A run that has ended, with these notes of its first step. */
const runWith = Effect.fnUntraced(function* (
  place: TestPlace,
  server: Handlers,
  ...texts: readonly string[]
) {
  const ids = yield* startWork(server);
  yield* pushAll(place, ids.runId, [started("build"), wrote(...texts), finished]);
  yield* watchUntil(server, ids.workId, runStateIs("done"));
  return ids;
});

const textsOf = (server: Handlers) =>
  Effect.map(server.listMemory({ projectId }), ({ memories }) => memories.map(({ text }) => text));
const texts = (notes: readonly NoteView[]) => notes.map(({ text }) => text);
const idIn = (notes: readonly NoteView[], text: string) =>
  notes.find((note) => note.text === text)?.memoryId ?? "";

it.live("a run from before there was a memory shows its notes, and Keep saves the note first", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const ids = yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const run = yield* runWith(place, server, "Use UTC", "Use tabs", "Ask first");
        yield* server.receipt(run);
        return run;
      }),
    );
    yield* inDatabase(
      place,
      "DELETE FROM memory_words",
      "DELETE FROM memories",
      `UPDATE runs SET receipt_json = replace(receipt_json, '"memoryId":"', '"memoryId":"old/1/')`,
    );
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { runId } = ids;
        const { decisions } = yield* server.receipt({ runId });
        expect(texts(decisions)).toEqual(["Use UTC", "Use tabs", "Ask first"]);
        const details = yield* server.stepDetails({ runId, stepId: "build", round: 1 });
        expect(details.notes).toEqual(decisions);

        const keep = [idIn(decisions, "Use UTC")];
        yield* server.decideMemory({ memoryIds: keep, keep: true });
        yield* server.decideMemory({ memoryIds: [idIn(decisions, "Use tabs")], keep: false });
        const { memories } = yield* server.listMemory({ projectId });
        const source = { ...ids, stepId: "build", chatId: expect.any(String) };
        expect(memories).toMatchObject([{ text: "Use UTC", by: "codex", confirmed: true, source }]);
        const after = yield* server.receipt({ runId });
        expect(after).toMatchObject({
          decisions: [
            { text: "Use UTC", confirmed: true },
            { text: "Ask first", confirmed: false },
          ],
          notesDropped: 1,
        });
        const unknown = server.decideMemory({ memoryIds: ["unknown"], keep: true });
        expect((yield* Effect.flip(unknown)).reason).toBe("notFound");
      }),
    );
  }).pipe(Effect.scoped, provided),
);

it.live("a memory that fails takes no receipt and no details with it", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { runId } = yield* runWith(place, server, "Use UTC");
        yield* inDatabase(place, "ALTER TABLE memories RENAME TO away");
        const receipt = yield* server.receipt({ runId });
        expect(receipt.decisions).toMatchObject([{ text: "Use UTC", confirmed: false }]);
        expect(receipt).not.toHaveProperty("notesDropped");
        const details = yield* server.stepDetails({ runId, stepId: "build", round: 1 });
        expect(details.notes).toEqual(receipt.decisions);
        yield* inDatabase(place, "ALTER TABLE away RENAME TO memories");
      }),
    );
  }).pipe(Effect.scoped, provided),
);

it.live("notes that could not be saved at the end of their step are saved with the receipt", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { runId, workId } = yield* startWork(server);
        yield* inDatabase(place, "ALTER TABLE memories RENAME TO away");
        yield* pushAll(place, runId, [started("build"), wrote("Use UTC")]);
        yield* watchUntil(server, workId, buildIsDone);
        yield* inDatabase(place, "ALTER TABLE away RENAME TO memories");
        expect(yield* textsOf(server)).toEqual([]);
        yield* pushAll(place, runId, [finished]);
        yield* watchUntil(server, workId, runStateIs("done"));
        yield* server.receipt({ runId });
        expect(yield* textsOf(server)).toEqual(["Use UTC"]);
      }),
    );
  }).pipe(Effect.scoped, provided),
);

it.live("while memory is off nothing is given or recorded, and only the person keeps a note", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { textFor } = yield* StepMemory;
        const rule = { projectId, kind: "decision", text: "Round down", files: [] } as const;
        yield* server.saveMemory({ ...rule, chatId: null });
        const { runId, workId } = yield* startWork(server);
        const step = { runId, projectId, folder: place.project, stepId: "build", round: 1 };
        const asked = { ...step, goal: "x", brief: "", agent: "codex" } as const;
        expect((yield* textFor(asked)).confirmed).toContain("Round down");
        yield* server.turnMemory({ projectId, on: false });
        const nothing = { confirmed: "", others: "" };
        expect(yield* textFor(asked)).toEqual(nothing);
        expect(yield* textFor({ ...asked, round: 2 })).toEqual(nothing);

        yield* pushAll(place, runId, [started("build"), wrote("Use UTC"), finished]);
        yield* watchUntil(server, workId, runStateIs("done"));
        const { decisions } = yield* server.receipt({ runId });
        expect(texts(decisions)).toEqual(["Use UTC"]);
        const { memories } = yield* server.listMemory({ projectId });
        expect(memories).toMatchObject([{ text: "Round down", uses: [{ how: "given" }] }]);
        yield* server.decideMemory({ memoryIds: [idIn(decisions, "Use UTC")], keep: true });
        expect(yield* textsOf(server)).toEqual(["Use UTC", "Round down"]);
      }),
    );
  }).pipe(Effect.scoped, provided),
);

it.live("the receipt says what was dropped, and shows the person's words in place of a note", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { runId } = yield* runWith(place, server, "Use UTC", "Use tabs");
        const { decisions } = yield* server.receipt({ runId });
        const [utc, tabs] = [idIn(decisions, "Use UTC"), idIn(decisions, "Use tabs")];
        yield* server.decideMemory({ memoryIds: [utc], keep: false });
        const change = { projectId, memoryId: tabs, text: "Use spaces", files: ["login.ts"] };
        const changed = yield* server.changeMemory(change);
        const later = yield* runWith(place, server, "use utc", "Use tabs");
        const byPerson = { ...changed, text: "Use spaces", by: "person", files: ["login.ts"] };
        for (const run of [{ runId }, { runId: later.runId }]) {
          expect(yield* server.receipt(run)).toMatchObject({
            decisions: [{ ...byPerson, confirmed: true }],
            notesDropped: 1,
          });
        }
        // The first receipt is still open on another screen, with its old "Keep all".
        yield* server.decideMemory({ memoryIds: [utc, tabs], keep: true });
        expect((yield* textsOf(server)).toSorted()).toEqual(["Use UTC", "Use spaces"]);
      }),
    );
  }).pipe(Effect.scoped, provided),
);

it.live("cleans what an agent wrote, cuts it, and keeps at most 20 notes of a step", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const many = Array.from({ length: 30 }, (_, number) => `Rule ${number}`);
        const evil = "Fine\u202E esrever\u200B \n\n\n\nhidden";
        const { runId } = yield* runWith(place, server, evil, "\u200B", ...many);
        const { decisions } = yield* server.receipt({ runId });
        const kept = ["Fine esrever hidden", ...many.slice(0, 19)];
        expect(texts(decisions)).toEqual(kept);
        expect((yield* textsOf(server)).toSorted()).toEqual(kept.toSorted());
        // What the person types stays as it is.
        const typed = { projectId, kind: "finding", text: "One\n\nTwo", files: [] } as const;
        yield* server.saveMemory({ ...typed, chatId: null });
        expect((yield* textsOf(server))[0]).toBe("One\n\nTwo");
      }),
    );
  }).pipe(Effect.scoped, provided),
);

it("cuts a note where an agent would be given no more of it", () => {
  expect(noteText("é".repeat(600))).toBe("é".repeat(600));
  expect(noteText("👩".repeat(601))).toBe(`${"👩".repeat(599)}…`);
});
