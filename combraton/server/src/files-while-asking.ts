// How many files a step has changed so far, counted when its agent asks the person something.
import { isWriter } from "@combraton/drawing";
import { type FilePoint, type NumberedRunEvent, RunFolders } from "@combraton/runner";
import * as Effect from "effect/Effect";

import type { RunRecord, Seen } from "./records.ts";
import { Store } from "./store.ts";

type Asking = Extract<
  NumberedRunEvent["event"],
  { readonly type: "permissionAsked" | "agentAsked" }
>;

const askedIn = (events: readonly NumberedRunEvent[]): Asking | null => {
  const event = events.at(-1)?.event;
  return event?.type === "permissionAsked" || event?.type === "agentAsked" ? event : null;
};

// Where the step began, or `null` when it may change no files, or nobody saved where it began.
function startOf(
  { plan }: RunRecord,
  { stepId }: Asking,
  events: readonly NumberedRunEvent[],
): FilePoint | null {
  const step = plan.workflow.steps.find(({ id }) => id === stepId);
  const start = events
    .map(({ event }) => event)
    .findLast((event) => event.type === "stepStarted" && event.stepId === stepId);
  return step && isWriter(step) && start?.type === "stepStarted" ? start.filesBefore : null;
}

/**
 * Counts them once for each request. `null` when the last event asks nothing, or nobody can tell.
 * It reads the files, so the person must never wait for it to see the request.
 */
export const countWhileAsking = Effect.fn("countWhileAsking")(
  function* (runId: string, events: readonly NumberedRunEvent[]) {
    const asking = askedIn(events);
    if (asking === null) return null;
    const run = yield* (yield* Store).run(runId);
    const from = startOf(run, asking, events);
    if (from === null || run.folder === null) return null;
    const { changed, added } = yield* (yield* RunFolders).since({ folder: run.folder, from });
    const counted: NonNullable<Seen["whileAsking"]> = {
      requestId: asking.requestId,
      changedFiles: changed.length + added.length,
    };
    return counted;
  },
  Effect.catch((error) =>
    Effect.logWarning("The files of a step that asks could not be counted", error).pipe(
      Effect.as(null),
    ),
  ),
);
