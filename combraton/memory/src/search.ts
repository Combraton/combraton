import * as Effect from "effect/Effect";

import type { Memory, OtherPath } from "./memory.ts";
import { asList, type MemoryRow, type Store } from "./store.ts";
import { mostWords, searchQuery, searchWords } from "./words.ts";

// So many of each kind that fit the goal.
const mostOfAKind = 15;
// So many decisions and rejected ideas come along that do not fit it.
const mostOtherRules = 10;

/** Pieces of a goal that could be paths, such as `src/login.ts` in "Mend src/login.ts." */
export const possiblePaths = (goal: string): string[] =>
  goal
    .split(/[\s"'`()<>[\]{},;]+/u)
    .map((piece) => piece.replace(/[.:!?]+$/u, ""))
    .filter((piece) => piece !== "");

interface Where {
  readonly projectId: string;
  readonly otherPaths: readonly OtherPath[];
  readonly unsureSteps: readonly { readonly runId: string; readonly stepId: string }[];
  readonly settledRuns: readonly string[];
}

/** What is told only once the person has confirmed it: of other paths, and of steps for one try. */
const notTold = (sql: Store["sql"], { otherPaths, unsureSteps }: Where) => sql`
  other_paths AS MATERIALIZED (
    SELECT value ->> '$.runId' AS run_id, value ->> '$.taken.before' AS before,
      value -> '$.taken.steps' AS steps
    FROM json_each(${JSON.stringify(otherPaths)})
  ), left_out AS MATERIALIZED (
    SELECT memory_id FROM memories JOIN other_paths USING (run_id)
    WHERE NOT (saved_at <= before AND step_id IN (SELECT value FROM json_each(steps)))
    UNION
    SELECT memory_id FROM memories
    JOIN json_each(${JSON.stringify(unsureSteps)}) AS unsure
      ON run_id = unsure.value ->> '$.runId' AND step_id = unsure.value ->> '$.stepId'
    WHERE kind IN ('decision', 'rejected')
  )`;

// What the person confirmed comes first, then their own words, then what names one of the files, then
// what fits best.
const makeFinding = (sql: Store["sql"]) => {
  const bestOf = (kind: Memory["kind"]) => sql`
    SELECT memory_id FROM found WHERE kind = ${kind} AND fits
    ORDER BY trust DESC, by_file DESC, score, saved_at DESC, line DESC LIMIT ${mostOfAKind}`;
  const newestOthers = sql`
    SELECT memory_id FROM found WHERE NOT fits
    ORDER BY trust DESC, saved_at DESC, line DESC LIMIT ${mostOtherRules}`;

  // Decisions come first, then rejected ideas, then findings. Picking the best of each kind before
  // reading whole lines keeps this fast when thousands of memories fit. So does one look at the other
  // paths for all memories together.
  return (where: Where, words: readonly string[], files: readonly string[]) => {
    const { projectId, settledRuns } = where;
    return sql<MemoryRow & { all_found: number }>`
      WITH ${notTold(sql, where)}, hits AS (
        SELECT memory_id, rank AS score, 0 AS by_file, 1 AS fits FROM memory_words
        WHERE memory_words MATCH ${searchQuery(words)}
        UNION ALL
        SELECT memory_id, 0, 1, 1 FROM memory_files
        WHERE path IN (SELECT value FROM json_each(${asList(files)}))
        UNION ALL
        SELECT memory_id, 0, 0, 0 FROM memories
        WHERE project_id = ${projectId} AND kind IN ('decision', 'rejected')
      ), found AS MATERIALIZED (
        SELECT memory_id, kind, saved_at,
          CASE WHEN confirmed THEN 2 WHEN quote IS NULL THEN 0
            ELSE coalesce(run_id IN (SELECT value FROM json_each(${asList(settledRuns)})), 0) END AS trust,
          memories.rowid AS line, min(score) AS score,
          max(by_file) AS by_file, max(fits) AS fits
        FROM hits JOIN memories USING (memory_id)
        WHERE project_id = ${projectId} AND dropped_at IS NULL
          AND (confirmed OR memory_id NOT IN (SELECT memory_id FROM left_out))
        GROUP BY memory_id
      )
      SELECT memories.*, (SELECT count(*) FROM found) AS all_found
      FROM found JOIN memories USING (memory_id)
      WHERE memory_id IN (${bestOf("decision")}) OR memory_id IN (${bestOf("rejected")})
        OR memory_id IN (${bestOf("finding")}) OR memory_id IN (${newestOthers})
      ORDER BY CASE found.kind WHEN 'decision' THEN 1 WHEN 'rejected' THEN 2 ELSE 3 END,
        fits DESC, trust DESC, by_file DESC, score, found.saved_at DESC, line DESC`;
  };
};

/** Finds the memories that matter for a goal, by its words and by files. */
export const makeSearch = ({ sql, withFiles }: Pick<Store, "sql" | "withFiles">) => {
  const find = makeFinding(sql);
  /**
   * What matters for a goal. A decision or a rejected idea matters also when the goal does not name
   * it, and before the person has confirmed it. So the newest always come along, after those that fit.
   */
  return Effect.fn("combraton.memory.search")(function* (
    where: Where,
    goal: string,
    files: readonly string[],
  ) {
    const words = searchWords(goal);
    const rows = yield* find(where, words.slice(0, mostWords), files);
    return {
      memories: yield* withFiles(rows),
      /** How many could matter too, but are over the limits of a search. */
      leftOut: (rows[0]?.all_found ?? 0) - rows.length,
      wordsLeftOut: Math.max(0, words.length - mostWords),
    };
  });
};
