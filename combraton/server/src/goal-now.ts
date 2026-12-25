// The goal that the next run of a work would get.
import * as Effect from "effect/Effect";

import { goalOfChat, lastRead, typedFor } from "./chat-goal.ts";
import { Live } from "./live.ts";
import type { WorkRecord } from "./records.ts";

/**
 * The goal that a new run of a work gets. A chat that cannot be read gives what the page showed last, and
 * `null` when it never showed anything of it.
 */
export const goalNow = Effect.fn("goalNow")(function* (work: WorkRecord) {
  const { workId, startedFromChat } = work;
  const typed = typedFor(work);
  if (typed !== null || startedFromChat === null) return typed ?? "";
  const read = yield* goalOfChat(startedFromChat);
  return read ?? lastRead(yield* (yield* Live).work(workId));
});
