// The goal that a work has at this moment.
import * as Effect from "effect/Effect";

import { fixedGoal, goalOfChat, lastRead } from "./chat-goal.ts";
import { Live } from "./live.ts";
import type { WorkRecord } from "./records.ts";
import { Store } from "./store.ts";

/**
 * The goal that a work has now. A chat that cannot be read gives what the page showed last, and
 * `null` when it never showed anything of it.
 */
export const goalNow = Effect.fn("goalNow")(function* (work: WorkRecord) {
  const { workId, startedFromChat } = work;
  const fixed = fixedGoal(work, yield* (yield* Store).runsOf(workId));
  if (fixed !== null || startedFromChat === null) return fixed ?? "";
  const read = yield* goalOfChat(startedFromChat);
  return read ?? lastRead(yield* (yield* Live).work(workId));
});
