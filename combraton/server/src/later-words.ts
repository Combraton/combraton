// What the person wrote in the chats of a run after its end, such as "No, take Postgres."
import * as Effect from "effect/Effect";

import { Chats } from "./chats.ts";
import type { RunRecord } from "./records.ts";

/** All that the person wrote in the chats of the steps of a run while none of these was at work. */
const saidOutsideOf = Effect.fnUntraced(function* ({ view, plan }: RunRecord) {
  const chats = yield* Chats;
  // Those that it took over: the chats of a first path, or one that goes on with other things.
  const taken = plan.reused.map(({ chatId }) => chatId);
  const ids = new Set(view?.steps.map(({ chatId }) => chatId));
  const ours = [...ids].filter((id) => id !== null && !taken.includes(id));
  return (yield* Effect.forEach(ours, (id) => chats.saidOutside(id ?? ""))).flat();
});

/**
 * The texts, the oldest first, or `null` when nobody can tell all of it or its place among the rest. That
 * is so for words between two steps, because no event of the run has them, for those that a second path
 * was never told, and when an agent asked.
 */
const laterWordsOf = Effect.fn("laterWordsOf")(
  function* (run: RunRecord, runs: readonly RunRecord[]) {
    const first = runs.find(({ runId }) => runId === run.branchedFrom?.runId);
    if (first && (yield* saidOutsideOf(first)).length > 0) return null;
    const said = yield* saidOutsideOf(run);
    const end = run.endedAt ?? run.mergedAt;
    if (said.some(({ at, text }) => text === null || end === null || at <= end)) return null;
    return said.toSorted((a, b) => (a.at < b.at ? -1 : 1)).map(({ text }) => text ?? "");
  },
  Effect.catch((error) =>
    Effect.logWarning("Nobody can tell what the person wrote after a run", { error }).pipe(
      Effect.as(null),
    ),
  ),
);

/** Gives it for the runs with these ids, among all runs of a project. */
export const laterWordsIn = Effect.fn("laterWordsIn")(function* (
  runs: readonly RunRecord[],
  runIds: readonly string[],
) {
  const all = yield* Effect.forEach(
    runs.filter(({ runId }) => runIds.includes(runId)),
    (run) => Effect.map(laterWordsOf(run, runs), (texts) => [run.runId, texts] as const),
  );
  return new Map<string, readonly string[] | null>(all);
});
