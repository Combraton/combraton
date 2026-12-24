// oxlint-disable effecttsgo/node-builtin-import -- the id of a memory is a plain, synchronous hash
import * as NodeCrypto from "node:crypto";

import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { noFile } from "./files.ts";
import type { Memory, NewMemory, Use } from "./memory.ts";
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
}

interface UseRow extends Pick<MemoryRow, "memory_id" | "work_id" | "step_id" | "chat_id"> {
  readonly how: Use["how"];
  readonly agent: Use["by"];
  readonly at: string;
}

/** A note that is ready to be written: its files are checked and have their fingerprints. */
export type NoteToWrite = Omit<NewMemory, "files"> & Pick<Memory, "files">;

/** One id for one note: the same project, kind and text always give the same one. */
const memoryId = (projectId: string, { kind, text }: Pick<NewMemory, "kind" | "text">) =>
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
});

const makeWrite = (sql: SqlClient.SqlClient) => {
  const writeNote = Effect.fn("combraton.memory.writeNote")(function* (
    projectId: string,
    note: NoteToWrite,
    savedAt: string,
  ) {
    const id = memoryId(projectId, note);
    const { workId, runId, stepId, chatId } = note.source;
    const added = yield* sql`
      INSERT INTO memories (memory_id, project_id, kind, text, author, confirmed,
        work_id, run_id, step_id, chat_id, saved_at)
      VALUES (${id}, ${projectId}, ${note.kind}, ${note.text}, ${note.by}, 0,
        ${workId}, ${runId}, ${stepId}, ${chatId}, ${savedAt})
      ON CONFLICT (memory_id) DO NOTHING RETURNING memory_id`;
    if (added.length > 0) {
      const words = wordsOf(note.text).join(" ");
      yield* sql`INSERT INTO memory_words (memory_id, words) VALUES (${id}, ${words})`;
    }
    // An agent changes nothing about a memory that is dropped or that the person confirmed.
    const open = yield* sql`
      UPDATE memories SET confirmed = ${note.by === "person" ? 1 : 0}
      WHERE memory_id = ${id} AND dropped_at IS NULL AND (confirmed = 0 OR ${note.by} = 'person')
      RETURNING memory_id`;
    if (open.length === 0) return id;
    for (const { path, hash } of note.files) {
      yield* sql`
        INSERT INTO memory_files (memory_id, path, hash) VALUES (${id}, ${path}, ${hash})
        ON CONFLICT (memory_id, path) DO UPDATE SET hash = excluded.hash
        WHERE excluded.hash <> ${noFile}`;
    }
    return id;
  });

  return (projectId: string, notes: readonly NoteToWrite[], savedAt: string) =>
    sql.withTransaction(Effect.forEach(notes, (note) => writeNote(projectId, note, savedAt)));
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

  return { withFiles, all, withIds, kept };
};

const makeMarks = (sql: SqlClient.SqlClient) => ({
  confirm: (ids: readonly string[]) =>
    sql`UPDATE memories SET confirmed = 1
      WHERE memory_id IN (SELECT value FROM json_each(${asList(ids)}))`,

  drop: (ids: readonly string[], at: string) =>
    sql<{ id: string }>`UPDATE memories SET dropped_at = coalesce(dropped_at, ${at})
      WHERE memory_id IN (SELECT value FROM json_each(${asList(ids)})) RETURNING memory_id AS id`,

  addUse: (ids: Iterable<string>, use: Use) =>
    sql`INSERT INTO memory_uses (memory_id, how, agent, work_id, step_id, chat_id, at)
      SELECT value, ${use.how}, ${use.by}, ${use.workId}, ${use.stepId}, ${use.chatId}, ${use.at}
      FROM json_each(${asList(ids)})`,
});

const toUse = (row: UseRow): Use => ({
  how: row.how,
  by: row.agent,
  workId: row.work_id,
  stepId: row.step_id,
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
  uses: makeUses(sql),
  /** Writes all the notes or none, and gives their ids. */
  write: makeWrite(sql),
}));

/** What `makeStore` gives. */
export type Store = Effect.Success<typeof makeStore>;
