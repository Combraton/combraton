// A change that the person took over from the chat is a change of the drawing like any other: they said
// yes to the drawing before it, so the schedule waits until they have read the new one.
import { describe, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { onServer } from "./more-runs.ts";
import { afterEnd, readsAndProposes, toPress, withStyle } from "./proposals.ts";
import { lastRun, lookAt, scheduleNow, switchOn } from "./schedules.ts";

describe("a schedule pauses", () => {
  onServer("after Apply in the chat, and nothing starts", (place, server) =>
    Effect.gen(function* () {
      const { workId, chatId } = yield* afterEnd(place, server);
      yield* switchOn(server, workId);
      yield* readsAndProposes(chatId, withStyle);
      yield* lookAt(place, "28 08:30");
      // Nothing has changed before the press.
      expect((yield* scheduleNow(server, workId)).paused).toBeNull();
      yield* server.applyProposal(yield* toPress(server, workId));
      yield* lookAt(place, "28 09:00:03");
      yield* lastRun(server, workId, 1);
      const { paused } = yield* scheduleNow(server, workId);
      expect(paused).toMatchObject({ why: "drawingChanged" });
      expect(paused?.text).toContain("Check the style");
    }),
  );

  onServer("after Take it back too, when the yes was for the changed drawing", (place, server) =>
    Effect.gen(function* () {
      const { workId, chatId } = yield* afterEnd(place, server);
      yield* readsAndProposes(chatId, withStyle);
      yield* server.applyProposal(yield* toPress(server, workId));
      yield* switchOn(server, workId);
      yield* lookAt(place, "28 08:30");
      expect((yield* scheduleNow(server, workId)).paused).toBeNull();
      yield* server.takeBackProposal(yield* toPress(server, workId));
      yield* lookAt(place, "28 09:00:03");
      yield* lastRun(server, workId, 1);
      const { paused } = yield* scheduleNow(server, workId);
      expect(paused).toMatchObject({ why: "drawingChanged" });
      expect(paused?.text).toContain("Check the style");
    }),
  );
});
