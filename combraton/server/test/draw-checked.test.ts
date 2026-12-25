// What the page is told while the checker reads a drawing, and when it sends it back.
import type { WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";

import { answers, ask, good, isDrawn, says, wrong } from "./drawing-agents.ts";
import { makeTestPlace, watchUntil } from "./testkit.ts";

const checkerOf = ({ drawnBy }: WorkView) => drawnBy?.checker;

describe("while an agent draws", () => {
  it.live("the page hears that the checker reads the drawing, and why it sent it back", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const mayRead = yield* Deferred.make<void>();
      const mayAnswer = yield* Deferred.make<void>();
      // The copy is put back before the drawing is checked, so the checker can be held up there.
      const { restore } = place.folders;
      Object.assign(place.folders, {
        restore: (how: Parameters<typeof restore>[0]) =>
          Deferred.await(mayRead).pipe(Effect.andThen(restore(how))),
      });
      const agent = answers(place, says(wrong), says(good));
      place.agents.answer = (...asked) =>
        place.agents.asked.length > 1
          ? Deferred.await(mayAnswer).pipe(Effect.andThen(agent(...asked)))
          : agent(...asked);
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* ask(server);
          const checked = yield* watchUntil(
            server,
            workId,
            (work) => checkerOf(work)?.isAtWork === true,
          );
          expect(checkerOf(checked)).toEqual({ isAtWork: true, found: null });
          yield* Deferred.succeed(mayRead, undefined);
          const back = yield* watchUntil(server, workId, ({ sentBack }) => sentBack === 1);
          expect(checkerOf(back)).toEqual({
            isAtWork: false,
            found: { text: expect.stringMatching(/Mend the login/), more: 1 },
          });
          yield* Deferred.succeed(mayAnswer, undefined);
          const drawn = yield* watchUntil(server, workId, isDrawn);
          expect(drawn.drawnBy).not.toHaveProperty("checker");
        }),
      );
    }).pipe(Effect.scoped),
  );
});
