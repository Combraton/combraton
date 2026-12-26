// oxlint-disable effecttsgo/node-builtin-import -- the id of a memory is a plain, synchronous hash
import * as NodeCrypto from "node:crypto";

import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import type { DoneRun, Memory, NewMemory, StepOfRun, Use } from "./memory.ts";
import { sameText, wordsOf } from "./words.ts";

/** A line of the table `memories`. */
export interface MemoryRow {
  readonly memory_id: string;
  readonly kind: Memory["kind"];
  readonly text: string;
  readonly author: Memory["by"];
  readonly confirmed: number;
  readonly work_id: string | null;
  readonly run_id: string | null;
  readonly step_id: string | null;
  readonly chat_id: string | null;
  readonly saved_at: string;
  readonly quote: string | null;
}

interface UseRow extends Pick<
  MemoryRow,
  "memory_id" | "work_id" | "run_id" | "step_id" | "chat_id"
> {
  readonly how: Use["how"];
  readonly round: number | null;
  readonly agent: Use["by"];
  readonly at: string;
}

/** A note that is ready to be written: its files are checked and have their fingerprints. */
export type NoteToWrite = Omit<NewMemory, "files"> & Pick<Memory, "files">;

/** The id of a note, also of one that is not kept: the same project, kind and text give the same one. */
export const idOf = (projectId: string, { kind, text }: Pick<NewMemory, "kind" | "text">): string =>
  NodeCrypto.createHash("sha256")
    .update([projectId, kind, sameText(text)].join("\0"))
    .digest("hex")
    .slice(0, 16);

/** A list as one value, because SQLite takes only a limited number of values. */
export const asList = (values: Iterable<string>): string => JSON.stringify([...values]);

const toMemory = (row: MemoryRow, files: Memory["files"]): Memory => ({
  id: row.memory_id,
  kind: row.kind,
  text: row.text,
  by: row.author,
  confirmed: row.confirmed === 1,
  source: {
    workId: row.work_id,
    runId: row.run_id,
    stepId: row.step_id,
    chatId: row.chat_id,
  },
  files,
  savedAt: row.saved_at,
  ...(row.quote === null ? {} : { quote: row.quote }),
});

// The person's word is what counts now: the spelling, the files, and that the note is in use. Other
// words than before are the person's own, written today. So is a dropped note that comes back.
const renew = Effect.fn("combraton.memory.renew")(function* (
  sql: SqlClient.SqlClient,
  id: string,
  { text, source }: NoteToWrite,
  savedAt: string,
) {
  yield* sql`
    UPDATE memories SET author = 'person', saved_at = ${savedAt}, work_id = ${source.workId},
      run_id = ${source.runId}, step_id = ${source.stepId}, chat_id = ${source.chatId}
    WHERE memory_id = ${id} AND dropped_at IS NOT NULL`;
  yield* sql`
    UPDATE memories SET text = ${text}, confirmed = 1, dropped_at = NULL, replaced_by = NULL,
      saved_at = CASE WHEN text = ${text} THEN saved_at ELSE ${savedAt} END,
      author = CASE WHEN text = ${text} THEN author ELSE 'person' END
    WHERE memory_id = ${id}`;
  yield* sql`DELETE FROM memory_files WHERE memory_id = ${id}`;
});

// An agent may add files to a note that is still open.
const isOpen = (sql: SqlClient.SqlClient, id: string) =>
  Effect.map(
    sql`SELECT 1 FROM memories WHERE memory_id = ${id} AND dropped_at IS NULL AND confirmed = 0`,
    (rows) => rows.length > 0,
  );

interface FromRuns {
  readonly doneRun: DoneRun | null;
  readonly unsureSteps: readonly StepOfRun[];
}

// A note that is still open is from now on this one, of its step or chat and of today: when the person
// has said it again in another run, and when only a step for one try had noted it until now.
const takeOver = (
  sql: SqlClient.SqlClient,
  id: string,
  { kind, by, quote, source }: NoteToWrite,
  savedAt: string,
  { doneRun, unsureSteps }: FromRuns,
) => {
  const isUnsure = unsureSteps.some(
    ({ runId, stepId }) => runId === source.runId && stepId === source.stepId,
  );
  const wasUnsure = JSON.stringify(kind === "finding" || isUnsure ? [] : unsureSteps);
  const saidIn = quote === undefined ? null : doneRun;
  return sql`UPDATE memories SET quote = ${quote ?? null}, author = ${by}, saved_at = ${savedAt},
      work_id = ${source.workId}, run_id = ${source.runId}, step_id = ${source.stepId},
      chat_id = ${source.chatId}
    WHERE memory_id = ${id} AND dropped_at IS NULL AND confirmed = 0
      AND ((saved_at < ${saidIn?.startedAt ?? ""} AND run_id IS NOT ${source.runId} AND run_id IS NOT ${saidIn?.branchedFrom ?? null})
        OR EXISTS (SELECT 1 FROM json_each(${wasUnsure}) WHERE value ->> '$.runId' = run_id
          AND value ->> '$.stepId' = step_id))`;
};

const makeWrite = (sql: SqlClient.SqlClient) => {
  const writeNote = Effect.fn("combraton.memory.writeNote")(function* (
    projectId: string,
    note: NoteToWrite,
    savedAt: string,
    from: FromRuns,
  ) {
    const id = idOf(projectId, note);
    const { workId, runId, stepId, chatId } = note.source;
    const quote = note.quote ?? null;
    const added = yield* sql`
      INSERT INTO memories (memory_id, project_id, kind, text, author, confirmed,
        work_id, run_id, step_id, chat_id, saved_at, quote)
      VALUES (${id}, ${projectId}, ${note.kind}, ${note.text}, ${note.by}, 0,
        ${workId}, ${runId}, ${stepId}, ${chatId}, ${savedAt}, ${quote})
      ON CONFLICT (memory_id) DO NOTHING RETURNING memory_id`;
    if (added.length > 0) {
      const words = wordsOf(note.text).join(" ");
      yield* sql`INSERT INTO memory_words (memory_id, words) VALUES (${id}, ${words})`;
    }
    if (note.by === "person") yield* renew(sql, id, note, savedAt);
    else {
      // The person can have written more in this run since, so its quote is the one of now, or none.
      // Words of another run would still be told when that run is the path that was not taken.
      yield* sql`UPDATE memories SET quote = ${quote} WHERE memory_id = ${id} AND run_id = ${runId}
        AND (quote IS NOT NULL OR (dropped_at IS NULL AND confirmed = 0))`;
      yield* takeOver(sql, id, note, savedAt, from);
      if (!(yield* isOpen(sql, id))) return id;
    }
    for (const { path, hash } of note.files) {
      // A fingerprint that is kept stays: an agent that repeats a note has not looked at it again.
      yield* sql`INSERT INTO memory_files (memory_id, path, hash) VALUES (${id}, ${path}, ${hash})
        ON CONFLICT (memory_id, path) DO NOTHING`;
    }
    return id;
  });

  return (
    projectId: string,
    notes: readonly NoteToWrite[],
    savedAt: string,
    from: FromRuns = { doneRun: null, unsureSteps: [] },
  ) =>
    sql.withTransaction(Effect.forEach(notes, (note) => writeNote(projectId, note, savedAt, from)));
};

const makeReads = (sql: SqlClient.SqlClient) => {
  /** The memories of these rows, in the same order, with their files. */
  const withFiles = Effect.fn("combraton.memory.withFiles")(function* (rows: readonly MemoryRow[]) {
    const ids = asList(rows.map((row) => row.memory_id));
    const files = yield* sql<{ memory_id: string; path: string; hash: string }>`
      SELECT memory_id, path, hash FROM memory_files
      WHERE memory_id IN (SELECT value FROM json_each(${ids})) ORDER BY path`;
    const filesOf = Map.groupBy(files, (file) => file.memory_id);
    return rows.map((row) =>
      toMemory(
        row,
        (filesOf.get(row.memory_id) ?? []).map(({ path, hash }) => ({ path, hash })),
      ),
    );
  });

  /** The memories of a project that are not dropped, the newest first. */
  const all = (projectId: string) =>
    sql<MemoryRow>`
      SELECT * FROM memories WHERE project_id = ${projectId} AND dropped_at IS NULL
      ORDER BY saved_at DESC, rowid DESC`.pipe(Effect.flatMap(withFiles));

  const hasNotes = (projectId: string) =>
    Effect.map(
      sql`SELECT 1 FROM memories WHERE project_id = ${projectId} AND dropped_at IS NULL LIMIT 1`,
      (rows) => rows.length > 0,
    );

  /** The memories of a project with these ids, each once and in this order, dropped ones too. */
  const withIds = (projectId: string, ids: readonly string[]) =>
    sql<MemoryRow>`
      SELECT memories.* FROM memories
      JOIN (SELECT value, min(key) AS place FROM json_each(${asList(ids)}) GROUP BY value)
        ON value = memory_id
      WHERE project_id = ${projectId} ORDER BY place`.pipe(Effect.flatMap(withFiles));

  /** Which of these ids are in use, in any project. */
  const kept = (ids: readonly string[]) =>
    sql<{ id: string }>`
      SELECT memory_id AS id FROM memories WHERE dropped_at IS NULL
        AND memory_id IN (SELECT value FROM json_each(${asList(ids)}))`;

  return { withFiles, all, hasNotes, withIds, kept };
};

/** For each of these ids that is known, what counts now. `null` when that was dropped. */
const makeFind = (sql: SqlClient.SqlClient) => {
  const { withFiles } = makeReads(sql);
  return Effect.fn("combraton.memory.store.find")(function* (ids: readonly string[]) {
    const rows = yield* sql<MemoryRow & { asked: string; dropped_at: string | null }>`
      WITH RECURSIVE way (asked, id) AS (
        SELECT value, value FROM json_each(${asList(ids)})
        UNION SELECT asked, replaced_by FROM way JOIN memories ON memory_id = id
          WHERE replaced_by IS NOT NULL
      )
      SELECT asked, memories.* FROM way JOIN memories ON memory_id = id WHERE replaced_by IS NULL`;
    const memories = yield* withFiles(rows);
    return new Map(
      rows.map((row, place) => [row.asked, row.dropped_at ? null : (memories[place] ?? null)]),
    );
  });
};

const makeMarks = (sql: SqlClient.SqlClient) => ({
  // A note that the person's words have replaced stays dropped.
  confirm: (ids: readonly string[]) =>
    sql<{ id: string }>`UPDATE memories SET confirmed = 1,
        dropped_at = CASE WHEN replaced_by IS NULL THEN NULL ELSE dropped_at END
      WHERE memory_id IN (SELECT value FROM json_each(${asList(ids)})) RETURNING memory_id AS id`,

  drop: (ids: readonly string[], at: string) =>
    sql<{ id: string }>`UPDATE memories SET dropped_at = coalesce(dropped_at, ${at})
      WHERE memory_id IN (SELECT value FROM json_each(${asList(ids)})) RETURNING memory_id AS id`,

  replace: (id: string, by: string, at: string) =>
    sql`UPDATE memories SET dropped_at = ${at}, replaced_by = ${by} WHERE memory_id = ${id}`,

  addUse: (ids: Iterable<string>, use: Use) =>
    sql`INSERT INTO memory_uses
        (memory_id, how, agent, work_id, run_id, step_id, round, chat_id, at)
      SELECT value, ${use.how}, ${use.by}, ${use.workId}, ${use.runId}, ${use.stepId},
        ${use.round}, ${use.chatId}, ${use.at}
      FROM json_each(${asList(ids)}) WHERE true ON CONFLICT DO NOTHING`,
});

const makeSwitch = (sql: SqlClient.SqlClient) => ({
  isOn: (projectId: string) =>
    Effect.map(
      sql`SELECT 1 FROM memory_turned_off WHERE project_id = ${projectId}`,
      (rows) => rows.length === 0,
    ),
  turn: (projectId: string, on: boolean) =>
    on
      ? sql`DELETE FROM memory_turned_off WHERE project_id = ${projectId}`
      : sql`INSERT INTO memory_turned_off (project_id) VALUES (${projectId}) ON CONFLICT DO NOTHING`,
});

const toUse = (row: UseRow): Use => ({
  how: row.how,
  by: row.agent,
  workId: row.work_id,
  runId: row.run_id,
  stepId: row.step_id,
  round: row.round,
  chatId: row.chat_id,
  at: row.at,
});

/** Gives, for the id of a memory of this project, every use of it, the oldest first. */
const makeUses = (sql: SqlClient.SqlClient) => (projectId: string) =>
  sql<UseRow>`
    SELECT memory_uses.* FROM memory_uses JOIN memories USING (memory_id)
    WHERE project_id = ${projectId} ORDER BY at, memory_uses.rowid`.pipe(
    Effect.map((rows) => {
      const byMemory = Map.groupBy(rows, (row) => row.memory_id);
      return (id: string) => (byMemory.get(id) ?? []).map(toUse);
    }),
  );

/** Reads and writes the tables of memory. */
export const makeStore = Effect.map(SqlClient.SqlClient, (sql) => ({
  sql,
  ...makeReads(sql),
  ...makeMarks(sql),
  ...makeSwitch(sql),
  find: makeFind(sql),
  uses: makeUses(sql),
  /** Writes all the notes or none, and gives their ids. */
  write: makeWrite(sql),
}));

/** What `makeStore` gives. */
export type Store = Effect.Success<typeof makeStore>;
