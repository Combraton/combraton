// What comes after a drawing: its agent has to end, and copies that nobody needs have to go.
import { StepRunner } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { answerKey } from "./ask-to-draw.ts";
import { putBack, removeCopy } from "./drawing-copy.ts";
import type { ByAgent, DrawingCopy, WorkRecord } from "./records.ts";
import { Store } from "./store.ts";

/** The copies of drawings before the last one. */
export const olderCopies = ({ copies, drawingId }: ByAgent): readonly DrawingCopy[] =>
  copies.filter((copy) => copy.drawingId !== drawingId);

/** Stops the agent itself, and then takes back what it did in its copy. It can take half a minute. */
export const endDrawing = Effect.fn("endDrawing")(function* ({ byAgent, sentBack }: WorkRecord) {
  if (byAgent === null) return;
  const { drawingId, chatId, copies } = byAgent;
  if (chatId !== null) {
    yield* (yield* StepRunner)
      .stopStep({ key: answerKey(drawingId, sentBack), chatId })
      .pipe(
        Effect.catch((error) =>
          Effect.logWarning("An agent that draws could not be stopped", { drawingId, error }),
        ),
      );
  }
  const copy = copies.find((one) => one.drawingId === drawingId);
  if (copy !== undefined) yield* putBack(copy);
});

/** Removes these copies of a work. One that has to stay is still known, and is looked at again. */
export const removeCopies = Effect.fn("removeCopies")(function* (
  workId: string,
  copies: readonly DrawingCopy[],
) {
  const store = yield* Store;
  for (const copy of copies) {
    if (!(yield* removeCopy(copy))) continue;
    yield* store.changeWork(workId, (work) => {
      const { byAgent } = work;
      if (byAgent === null) return Effect.succeed(work);
      const left = byAgent.copies.filter((one) => one.folder !== copy.folder);
      return Effect.succeed({ ...work, byAgent: { ...byAgent, copies: left } });
    });
  }
});
