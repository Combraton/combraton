import type { CallError } from "@combraton/drawing/views";
import type { FolderChanges } from "@combraton/runner";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

import { broken, notFound } from "./errors.ts";
import { KeptChanges, RunRecord, WorkRecord } from "./records.ts";

type Answer<A> = Effect.Effect<A, CallError>;

/** Work and runs in our database, which is the one truth about both. */
export class Store extends Context.Service<
  Store,
  {
    /** Saves all that these steps change, or nothing when one of them fails or the app stops. */
    readonly inOneGo: <A, R>(
      steps: Effect.Effect<A, CallError, R>,
    ) => Effect.Effect<A, CallError, R>;
    /** All of them, the newest first. */
    readonly works: Answer<readonly WorkRecord[]>;
    /** Whether a project has any work, archived or not, also when its row cannot be read. */
    readonly hasWork: (projectId: string) => Answer<boolean>;
    readonly work: (workId: string) => Answer<WorkRecord>;
    /** The work that this chat is about as a whole. `null` for every other chat. */
    readonly workAbout: (chatId: string) => Answer<WorkRecord | null>;
    /** Its drawing gets the number 1. */
    readonly addWork: (work: Omit<WorkRecord, "version">) => Answer<void>;
    /**
     * Reads, changes and saves in one go, so that two changes at once do not undo each other. When
     * `change` refuses, nothing is saved. A drawing or an answer that is different gets the next
     * number, whoever changed it. It gives the work as it is saved.
     */
    readonly changeWork: (
      workId: string,
      change: (work: WorkRecord) => Answer<WorkRecord>,
    ) => Answer<WorkRecord>;
    /** All of them, the oldest first. */
    readonly runs: Answer<readonly RunRecord[]>;
    /** The runs of one piece of work, the oldest first. */
    readonly runsOf: (workId: string) => Answer<readonly RunRecord[]>;
    readonly run: (runId: string) => Answer<RunRecord>;
    /** The runs of the work that this chat was started for, the newest first. */
    readonly runsWithChat: (chatId: string) => Answer<readonly RunRecord[]>;
    readonly addRun: (run: RunRecord) => Answer<void>;
    readonly changeRun: (runId: string, change: (run: RunRecord) => RunRecord) => Answer<void>;
    /** Keeps what a run changed, for when its folder is gone. */
    readonly keepChanges: (runId: string, changes: FolderChanges) => Answer<void>;
    /** What was kept, or `null` when nobody could read it before the folder went. */
    readonly keptChanges: (runId: string) => Answer<FolderChanges | null>;
    /** Every chat that was started for a work, the oldest first. */
    readonly chatsOf: (workId: string) => Answer<readonly string[]>;
    /** Remembers chats that were started for a work. One that is known already stays as it is. */
    readonly keepChats: (workId: string, chatIds: readonly string[]) => Answer<void>;
  }
>()("@combraton/server/store") {}

const readWork = Schema.decodeUnknownEffect(WorkRecord);
const writeWork = Schema.encodeEffect(WorkRecord);
const readRun = Schema.decodeUnknownEffect(RunRecord);
const writeRun = Schema.encodeEffect(RunRecord);

const readChanges = Schema.decodeUnknownEffect(KeptChanges);
const writeChanges = Schema.encodeEffect(KeptChanges);

const cannotRead = broken("Combraton could not read its own data.");
const cannotSave = broken("Combraton could not save its own data.");

/** Reads what can be read. One broken row must not hide all the others. */
const readEach = <A, E>(
  rows: readonly object[],
  read: (row: unknown) => Effect.Effect<A, E>,
): Effect.Effect<readonly A[]> =>
  Effect.forEach(rows, (row) =>
    read(row).pipe(
      Effect.map((record) => [record]),
      Effect.catch((cause) =>
        Effect.logError("A saved row cannot be read", { cause }).pipe(Effect.as([])),
      ),
    ),
  ).pipe(Effect.map((found) => found.flat()));

/** Changes a row in one go, or not at all. */
const inOneGo =
  (sql: SqlClient.SqlClient) =>
  <A, R>(steps: Effect.Effect<A, CallError, R>): Effect.Effect<A, CallError, R> =>
    sql.withTransaction(steps).pipe(Effect.catchTags({ SqlError: cannotSave }));

type Drawn = Pick<WorkRecord, "workflow" | "values">;
/** Whether two drawings and the answers in them are the same. */
export const isSameDrawing = (one: Drawn, other: Drawn) =>
  Equal.equals(one.workflow, other.workflow) && Equal.equals(one.values, other.values);

const storeWorks = (sql: SqlClient.SqlClient) => {
  const work = Effect.fn("Store.work")(function* (workId: string) {
    const [row] = yield* sql`SELECT * FROM works WHERE work_id = ${workId}`.pipe(
      Effect.catch(cannotRead),
    );
    if (row === undefined) return yield* notFound("work");
    return yield* readWork(row).pipe(Effect.catch(cannotRead));
  });
  return {
    work,
    workAbout: Effect.fn("Store.workAbout")(function* (chatId: string) {
      const [row] = yield* sql`
        SELECT * FROM works WHERE json_extract(workflow_chat_json, '$.chatId') = ${chatId}
      `;
      return row === undefined ? null : yield* readWork(row);
    }, Effect.catch(cannotRead)),
    works: sql`SELECT * FROM works ORDER BY created_at DESC, rowid DESC`.pipe(
      Effect.catch(cannotRead),
      Effect.flatMap((rows) => readEach(rows, readWork)),
    ),
    hasWork: Effect.fn("Store.hasWork")(function* (projectId: string) {
      const rows = yield* sql`SELECT 1 FROM works WHERE project_id = ${projectId} LIMIT 1`;
      return rows.length > 0;
    }, Effect.catch(cannotRead)),
    addWork: Effect.fn("Store.addWork")(function* (record: Omit<WorkRecord, "version">) {
      yield* sql`INSERT INTO works ${sql.insert(yield* writeWork({ ...record, version: 1 }))}`;
    }, Effect.catch(cannotSave)),
    changeWork: Effect.fn("Store.changeWork")(function* (
      workId: string,
      change: (work: WorkRecord) => Answer<WorkRecord>,
    ) {
      const before = yield* work(workId);
      const changed = yield* change(before);
      const saved = {
        ...changed,
        version: before.version + (isSameDrawing(before, changed) ? 0 : 1),
      };
      const row = yield* writeWork(saved).pipe(Effect.catch(cannotSave));
      yield* sql`UPDATE works SET ${sql.update(row)} WHERE work_id = ${workId}`.pipe(
        Effect.catch(cannotSave),
      );
      return saved;
    }, inOneGo(sql)),
  };
};

const storeRuns = (sql: SqlClient.SqlClient) => {
  const run = Effect.fn("Store.run")(function* (runId: string) {
    const [row] = yield* sql`SELECT * FROM runs WHERE run_id = ${runId}`.pipe(
      Effect.catch(cannotRead),
    );
    if (row === undefined) return yield* notFound("run");
    return yield* readRun(row).pipe(Effect.catch(cannotRead));
  });
  return {
    run,
    runsOf: Effect.fn("Store.runsOf")(function* (workId: string) {
      const rows = yield* sql`
        SELECT * FROM runs WHERE work_id = ${workId} ORDER BY started_at, rowid
      `.pipe(Effect.catch(cannotRead));
      return yield* readEach(rows, readRun);
    }),
    runsWithChat: Effect.fn("Store.runsWithChat")(function* (chatId: string) {
      const rows = yield* sql`
        SELECT runs.* FROM runs JOIN work_chats USING (work_id) WHERE chat_id = ${chatId}
        ORDER BY started_at DESC, runs.rowid DESC
      `.pipe(Effect.catch(cannotRead));
      return yield* readEach(rows, readRun);
    }),
    runs: sql`SELECT * FROM runs ORDER BY started_at, rowid`.pipe(
      Effect.catch(cannotRead),
      Effect.flatMap((rows) => readEach(rows, readRun)),
    ),
    addRun: Effect.fn("Store.addRun")(function* (record: RunRecord) {
      yield* sql`INSERT INTO runs ${sql.insert(yield* writeRun(record))}`;
    }, Effect.catch(cannotSave)),
    changeRun: Effect.fn("Store.changeRun")(function* (
      runId: string,
      change: (run: RunRecord) => RunRecord,
    ) {
      const row = yield* writeRun(change(yield* run(runId))).pipe(Effect.catch(cannotSave));
      yield* sql`UPDATE runs SET ${sql.update(row)} WHERE run_id = ${runId}`.pipe(
        Effect.catch(cannotSave),
      );
    }, inOneGo(sql)),
  };
};

const storeChanges = (sql: SqlClient.SqlClient) => ({
  keepChanges: Effect.fn("Store.keepChanges")(function* (runId: string, changes: FolderChanges) {
    const row = { run_id: runId, changes_json: yield* writeChanges(changes) };
    yield* sql`INSERT OR REPLACE INTO kept_changes ${sql.insert(row)}`;
  }, Effect.catch(cannotSave)),
  keptChanges: Effect.fn("Store.keptChanges")(function* (runId: string) {
    const [row] = yield* sql<{ readonly changes_json: string }>`
      SELECT changes_json FROM kept_changes WHERE run_id = ${runId}
    `;
    return row === undefined ? null : yield* readChanges(row.changes_json);
  }, Effect.catch(cannotRead)),
});

const storeChats = (sql: SqlClient.SqlClient) => ({
  chatsOf: Effect.fn("Store.chatsOf")(function* (workId: string) {
    const rows = yield* sql<{ readonly chat_id: string }>`
      SELECT chat_id FROM work_chats WHERE work_id = ${workId} ORDER BY rowid
    `;
    return rows.map((row) => row.chat_id);
  }, Effect.catch(cannotRead)),
  keepChats: Effect.fn("Store.keepChats")(function* (workId: string, chatIds: readonly string[]) {
    for (const chatId of chatIds) {
      const row = { work_id: workId, chat_id: chatId };
      yield* sql`INSERT OR IGNORE INTO work_chats ${sql.insert(row)}`;
    }
  }, Effect.catch(cannotSave)),
});

/** The store on our own database file. */
export const layerStore = Layer.effect(
  Store,
  Effect.map(SqlClient.SqlClient, (sql) => ({
    inOneGo: inOneGo(sql),
    ...storeWorks(sql),
    ...storeRuns(sql),
    ...storeChanges(sql),
    ...storeChats(sql),
  })),
);
