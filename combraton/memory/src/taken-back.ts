// The words of the person that no note may carry any more, because they dropped or changed one with them.
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

import { messagesIn } from "./marks.ts";
import { asList } from "./words.ts";

// Fewer letters stand everywhere, so a shorter message is only the same when all of it is.
const fewestLetters = 12;

const has = (text: string, part: string) =>
  text === part || ([...part].length >= fewestLetters && text.includes(part));

/** Gives, for a project, whether a quote has a message in it that the person took back. */
export const takenBackIn = Effect.fn("combraton.memory.takenBackIn")(function* (
  sql: SqlClient.SqlClient,
  projectId: string,
) {
  const rows = yield* sql<{ quote: string }>`
    SELECT quote FROM memory_words_taken_back WHERE project_id = ${projectId}`;
  return (quote: string) =>
    messagesIn(quote).some((one) => rows.some((old) => has(one, old.quote) || has(old.quote, one)));
});

/**
 * Takes back the quotes of these notes, one message after the other, and from each note of the project
 * that has one of them. So none of them comes back with other words around it.
 */
export const takeBack = Effect.fn("combraton.memory.takeBack")(function* (
  sql: SqlClient.SqlClient,
  ids: readonly string[],
) {
  const quoted = yield* sql<{ project_id: string; quote: string }>`
    SELECT project_id, quote FROM memories
    WHERE quote IS NOT NULL AND memory_id IN (SELECT value FROM json_each(${asList(ids)}))`;
  for (const { project_id: projectId, quote } of quoted) {
    yield* sql`
      INSERT INTO memory_words_taken_back (project_id, quote)
      SELECT ${projectId}, value FROM json_each(${asList(messagesIn(quote))}) WHERE true
      ON CONFLICT DO NOTHING`;
  }
  for (const projectId of new Set(quoted.map((one) => one.project_id))) {
    const isTakenBack = yield* takenBackIn(sql, projectId);
    const all = yield* sql<{ memory_id: string; quote: string }>`
      SELECT memory_id, quote FROM memories WHERE project_id = ${projectId} AND quote IS NOT NULL`;
    const without = all.filter(({ quote }) => isTakenBack(quote)).map((one) => one.memory_id);
    yield* sql`UPDATE memories SET quote = NULL
      WHERE memory_id IN (SELECT value FROM json_each(${asList(without)}))`;
  }
});
