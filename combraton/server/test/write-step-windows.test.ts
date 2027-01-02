// Two windows show the same work, and one of them is behind when the person presses "Stop" or "Keep it".
import type { WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { says } from "./drawing-agents.ts";
import { change, empty, isAtWork, isThrough, mend, withWriter, written } from "./one-step.ts";
import { goal, makeTestPlace, projectId, watchUntil } from "./testkit.ts";

/** What a window says that shows the work like this. */
const seenIn = ({ workId, drawnBy }: WorkView) => {
  const { startedAt, isDrawing } = drawnBy!;
  return { workId, seen: { startedAt, isDrawing } };
};

describe("a window that is behind", () => {
  it.live("does not decide with a late Stop on words that it never showed", () =>
    withWriter(
      written,
      Effect.fnUntraced(function* ({ server, workId, answered, now }) {
        yield* mend(server, workId);
        const behind = yield* watchUntil(server, workId, isAtWork);
        const work = yield* answered();
        expect(yield* server.stopDrawing(seenIn(behind))).toEqual({});
        expect(yield* now()).toEqual(work);
        expect(work.drawnBy?.mends?.isIn).toBe(true);
        // The window that shows them decides.
        yield* server.stopDrawing(seenIn(work));
        expect((yield* now()).drawnBy).not.toHaveProperty("mends");
      }),
    ),
  );

  it.live("does not stop the agent that another window has just asked", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const both = change(empty, "review", { brief: "" });
      const isAtReview = ({ drawnBy }: WorkView) =>
        drawnBy?.isDrawing === true && drawnBy.chatId !== null;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          place.agents.answer = () => Effect.succeed(says(JSON.stringify(written)));
          const from = { kind: "workflow", workflow: both } as const;
          const { workId } = yield* server.createWork({ projectId, goal, from, chatId: null });
          yield* mend(server, workId);
          const behind = yield* watchUntil(server, workId, isThrough);
          expect(behind.drawnBy?.mends?.isIn).toBe(true);
          place.agents.answer = () => Effect.never;
          yield* mend(server, workId, "review");
          const work = yield* watchUntil(server, workId, isAtReview);
          expect(yield* server.stopDrawing(seenIn(behind))).toEqual({});
          expect(yield* watchUntil(server, workId, () => true)).toEqual(work);
          // This window knows of it.
          yield* server.stopDrawing(seenIn(work));
          const stopped = yield* watchUntil(server, workId, () => true);
          expect(stopped.drawnBy?.isDrawing).toBe(false);
        }),
      );
    }).pipe(Effect.scoped),
  );
});
