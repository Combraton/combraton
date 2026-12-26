// What becomes of a draft when the person changed its goal: the new work takes its place.
import type { CallError } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";

import { Following } from "./following.ts";
import { Live } from "./live.ts";
import type { WorkRecord } from "./records.ts";
import { Store } from "./store.ts";

/** Why this draft stays, or `null`. Only the drawing that the person saw may go. */
const whyItStays = (old: WorkRecord, seen: number, hasRun: boolean): string | null => {
  const stays = (why: string) => `“${old.title}” ${why}, so it stays.`;
  if (hasRun) return stays("was started in the meantime");
  if (old.drawingState === "drawing") return stays("is being changed right now");
  return old.version === seen ? null : stays("was changed in the meantime");
};

const missing = ({ reason }: CallError) => reason === "notFound";

/**
 * Puts the draft into the archive whose place this work takes, once there is a drawing here. Where it
 * has to stay, this work says why. Gives the draft that went, or `null`.
 */
export const putOldAway = Effect.fn("putOldAway")(function* (workId: string) {
  const store = yield* Store;
  const live = yield* Live;
  const { replaces, workflow, projectId } = yield* store.work(workId);
  if (replaces === null || replaces.stays !== undefined || workflow === null) return null;
  const { workId: oldId, seen } = replaces;
  const put = Effect.gen(function* () {
    const hasRun = (yield* store.runsOf(oldId)).length > 0;
    let stays: string | null = null;
    const old = yield* store.changeWork(oldId, (now) => {
      // It is out of the way already, or was never the one that the page meant.
      if (now.archived || now.projectId !== projectId) return Effect.succeed(now);
      stays = whyItStays(now, seen, hasRun);
      return Effect.succeed(stays === null ? { ...now, archived: true } : now);
    });
    return { old, stays };
  });
  // Not while a run of it is about to start.
  const { old, stays } = yield* (yield* Following)
    .oneByOne(oldId)(put)
    .pipe(Effect.catchIf(missing, () => Effect.succeed({ old: null, stays: null })));
  const next = stays === null ? null : { ...replaces, stays };
  yield* store.changeWork(workId, (work) => Effect.succeed({ ...work, replaces: next }));
  yield* live.refresh(workId);
  if (old === null || !old.archived) return null;
  yield* live.refresh(oldId);
  return old;
});
