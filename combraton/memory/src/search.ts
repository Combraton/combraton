import * as Effect from "effect/Effect";

import type { Memory } from "./memory.ts";
import { asList, type MemoryRow, type Store } from "./store.ts";
import { mostWords, searchQuery, searchWords } from "./words.ts";

// So many of each kind. One kind can then never push out all of another one.
const mostOfAKind = 15;
// So many decisions are given when none fits the goal.
const mostOtherDecisions = 10;

/** Pieces of a goal that could be paths, such as `src/login.ts` in "Mend src/login.ts." */
export const possiblePaths = (goal: string): string[] =>
  goal
    .split(/[\s"'`()<>[\]{},;]+/u)
    .map((piece) => piece.replace(/[.:!?]+$/u, ""))
    .filter((piece) => piece !== "");

const makeFitting = (sql: Store["sql"]) => {
  // What the person confirmed comes first, then what names one of the files, then what fits best.
  const bestOf = (kind: Memory["kind"]) => sql`
    SELECT memory_id FROM found WHERE kind = ${kind}
    ORDER BY confirmed DESC, by_file DESC, score, saved_at DESC, memory_id LIMIT ${mostOfAKind}`;

  // Decisions come first, then rejected ideas, then findings. Picking the best of each kind before
  // reading whole lines keeps this fast when thousands of memories fit.
  return (projectId: string, words: readonly string[], files: readonly string[]) =>
    sql<MemoryRow & { fitting: number }>`
      WITH hits AS (
        SELECT memory_id, rank AS score, 0 AS by_file FROM memory_words
        WHERE memory_words MATCH ${searchQuery(words)}
        UNION ALL
        SELECT memory_id, 0, 1 FROM memory_files
        WHERE path IN (SELECT value FROM json_each(${asList(files)}))
      ), found AS MATERIALIZED (
        SELECT memory_id, kind, confirmed, saved_at, min(score) AS score, max(by_file) AS by_file
        FROM hits JOIN memories USING (memory_id)
        WHERE project_id = ${projectId} AND dropped_at IS NULL
        GROUP BY memory_id
      )
      SELECT memories.*, (SELECT count(*) FROM found) AS fitting
      FROM found JOIN memories USING (memory_id)
      WHERE memory_id IN (${bestOf("decision")}) OR memory_id IN (${bestOf("rejected")})
        OR memory_id IN (${bestOf("finding")})
      ORDER BY CASE found.kind WHEN 'decision' THEN 1 WHEN 'rejected' THEN 2 ELSE 3 END,
        found.confirmed DESC, by_file DESC, score, found.saved_at DESC, memory_id`;
};

const newestDecisions = (sql: Store["sql"], projectId: string) =>
  sql<MemoryRow & { fitting: number }>`
      SELECT *, count(*) OVER () AS fitting FROM memories
      WHERE project_id = ${projectId} AND dropped_at IS NULL
        AND kind = 'decision' AND confirmed = 1
      ORDER BY saved_at DESC, rowid DESC LIMIT ${mostOtherDecisions}`;

/** Finds the memories that matter for a goal, by its words and by files. */
export const makeSearch = ({ sql, withFiles }: Pick<Store, "sql" | "withFiles">) => {
  const fitting = makeFitting(sql);
  /**
   * What matters for a goal. A rule of the person matters also when the goal does not name it. So when
   * no confirmed decision fits, the newest ones come along.
   */
  return Effect.fn("combraton.memory.search")(function* (
    projectId: string,
    goal: string,
    files: readonly string[],
  ) {
    const words = searchWords(goal);
    const fits = yield* fitting(projectId, words.slice(0, mostWords), files);
    const others = fits.some((row) => row.kind === "decision" && row.confirmed === 1)
      ? []
      : yield* newestDecisions(sql, projectId);
    const rows = [...others, ...fits];
    const all = (others[0]?.fitting ?? 0) + (fits[0]?.fitting ?? 0);
    return {
      memories: yield* withFiles(rows),
      /** How many fit too, but are over the limit of a search. */
      leftOut: all - rows.length,
      wordsLeftOut: Math.max(0, words.length - mostWords),
    };
  });
};
