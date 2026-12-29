import type { WorkRow, WorkView } from "@combraton/drawing/views";
import { migrations as runnerMigrations, type RunEvent } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Migrator from "effect/sql/Migrator";
import * as SqlClient from "effect/sql/SqlClient";

import { type Handlers, migrations } from "../src/index.ts";
import { ask, good, isDrawn, rowOf, says } from "./drawing-agents.ts";
import { ended, numbered, started, workflow } from "./examples.ts";
import {
  layerDatabase,
  makeTestPlace,
  projectId,
  pushAll,
  setup,
  startWork,
  type TestPlace,
  watchUntil,
} from "./testkit.ts";

/** The step "build" starts in this chat. */
const buildIn = (chatId: string, round: number): RunEvent => ({
  type: "stepStarted",
  stepId: "build",
  round,
  chatId,
  brief: "The brief, word for word",
  filesBefore: null,
});
/** A crashed agent of the step "build" is started again in this chat. */
const againIn = (chatId: string, round: number): RunEvent => ({
  type: "agentRestarted",
  stepId: "build",
  round,
  chatId,
});
const buildChatIs = (chatId: string) => (work: WorkView) =>
  work.runs[0]?.steps[0]?.chatId === chatId;

const held = (row: WorkRow | undefined) => row?.heldChatIds.toSorted();

/** Two runs of one work: a step done again, an agent started again, and the next run. */
const twoRuns = Effect.fnUntraced(function* (place: TestPlace, server: Handlers) {
  const { workId, runId } = yield* startWork(server);
  yield* pushAll(place, runId, [buildIn("first", 1), ended("build"), buildIn("redone", 2)]);
  yield* pushAll(place, runId, [againIn("restarted", 2), { type: "finished" }]);
  yield* watchUntil(server, workId, ({ state }) => state === "done");
  const next = yield* server.runAgain({ workId, seen: 1, number: 2 });
  yield* pushAll(place, next.runId, [buildIn("second-run", 1)]);
  yield* watchUntil(server, workId, buildChatIs("second-run"));
});

/** A database of a version that did not keep the chats yet, with one run and its events. */
const fromBefore = Effect.fnUntraced(function* (events: readonly RunEvent[]) {
  const sql = yield* SqlClient.SqlClient;
  yield* Migrator.make({})({
    loader: Migrator.fromRecord(runnerMigrations),
    table: "combraton_runner_migrations",
  });
  const at = "2026-12-24T09:00:00.000Z";
  const work = { work_id: "old", project_id: projectId, goal: "Go", title: "Mend the login" };
  const rest = { origin_json: '{"kind":"person"}', drawing_state: "draft", values_json: "{}" };
  const times = { sent_back: 0, archived: 0, created_at: at, updated_at: at };
  yield* sql`INSERT INTO works ${sql.insert({ ...work, ...rest, ...times })}`;
  const run = { run_id: "run-1", work_id: "old", path: "first", input_json: "{}", started_at: at };
  yield* sql`INSERT INTO runs ${sql.insert(run)}`;
  for (const { number, at, event } of numbered(events)) {
    const row = { run_id: "run-1", number, at, event: JSON.stringify(event) };
    yield* sql`INSERT INTO run_events ${sql.insert(row)}`;
  }
});

const keptChats = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ readonly chat_id: string }>`
    SELECT chat_id FROM work_chats WHERE work_id = 'old' ORDER BY rowid
  `;
  return rows.map((row) => row.chat_id);
});

describe("the chats that stay out of the person's lists", () => {
  it.live("are taken from the saved events, for the runs from before they were kept", () =>
    Effect.gen(function* () {
      const { database } = yield* makeTestPlace;
      const older = Object.fromEntries(
        Object.entries(migrations).filter(([name]) => name < "0006"),
      );
      // The check has no chat, and a chat that a step goes on in is named twice.
      const events = [buildIn("first", 1), ended("build"), buildIn("redone", 2)];
      const more = [againIn("restarted", 2), buildIn("restarted", 3), started("tests")];
      const before = Layer.fresh(layerDatabase(database, older));
      yield* fromBefore([...events, ...more]).pipe(Effect.provide(before));
      const after = Layer.fresh(layerDatabase(database));
      expect(yield* keptChats.pipe(Effect.provide(after))).toEqual([
        "first",
        "redone",
        "restarted",
      ]);
    }).pipe(Effect.scoped),
  );

  it.live("are all that any run of the work started, also after a restart", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const all = ["first", "redone", "restarted", "second-run"];
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* twoRuns(place, server);
          const row = yield* rowOf(server);
          expect(held(row)).toEqual(all);
          // The rows that are folded under the work stay as they were: the chats of now.
          expect(row?.chats.map(({ chatId }) => chatId)).toEqual(["second-run"]);
        }),
      );
      expect(held(yield* place.whileOpen(rowOf))).toEqual(all);
    }).pipe(Effect.scoped),
  );

  it.live("are also those of a second path, beside all of the first one", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const all = ["first", "second-path"];
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId, runId } = yield* startWork(server);
          const events = [buildIn("first", 1), ended("build"), { type: "finished" }] as const;
          yield* pushAll(place, runId, events);
          yield* watchUntil(server, workId, ({ state }) => state === "done");
          const redo = { runId, stepId: "build", kind: "redo", note: "", by: null } as const;
          const second = yield* server.branchFrom(redo);
          yield* watchUntil(server, workId, ({ runs }) => runs[1]?.state === "running");
          yield* pushAll(place, second.runId, [buildIn("second-path", 1)]);
          yield* watchUntil(
            server,
            workId,
            ({ runs }) => runs[1]?.steps[0]?.chatId === "second-path",
          );
          expect(held(yield* rowOf(server))).toEqual(all);
        }),
      );
      expect(held(yield* place.whileOpen(rowOf))).toEqual(all);
    }).pipe(Effect.scoped),
  );

  it.live("are also those in which an agent drew, the earlier drawings too", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      place.agents.answer = () => Effect.succeed(says(good));
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* ask(server);
          yield* watchUntil(server, workId, isDrawn);
          yield* server.askForChange({ workId, words: "Once more" });
          yield* watchUntil(server, workId, isDrawn);
          expect(held(yield* rowOf(server))).toEqual(["chat-1", "chat-2"]);
        }),
      );
      expect(held(yield* place.whileOpen(rowOf))).toEqual(["chat-1", "chat-2"]);
    }).pipe(Effect.scoped),
  );

  it.live("never hold the person's own chat, in which the work began", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* server.saveProjectSetup({ projectId, setup });
          const from = { kind: "workflow", workflow } as const;
          const { workId } = yield* server.createWork({
            projectId,
            goal: "Go",
            from,
            chatId: "mine",
          });
          const { runId } = yield* server.startRun({ workId, seen: 1 });
          yield* pushAll(place, runId, [buildIn("mine", 1), started("review")]);
          yield* watchUntil(server, workId, ({ runs }) => runs[0]?.steps[1]?.state === "working");
          expect(held(yield* rowOf(server))).toEqual(["chat-review"]);
        }),
      );
    }).pipe(Effect.scoped),
  );
});
