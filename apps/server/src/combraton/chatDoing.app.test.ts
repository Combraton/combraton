// What an agent does, from the events of a real chat of the app.
import { StepRunner } from "@combraton/runner";
import { expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { doingIn } from "./chatDoing.ts";
import { step, withTurns } from "./stepRunnerTestkit.ts";

it.live("a chat tells the newest command, also when its agent does 50 things at once", () => {
  // The folder of the chat, once somebody listens.
  const listens = Deferred.makeUnsafe<string>();
  return withTurns(
    () => [
      ({ runs }) =>
        Effect.gen(function* () {
          const own = yield* Deferred.await(listens);
          // The way into its own folder takes no room on the card.
          for (let at = 0; at < 50; at += 1) yield* runs(`cd "${own}" && echo ${at}`);
          return yield* Effect.never;
        }),
    ],
    Effect.fnUntraced(function* (folder) {
      const runner = yield* StepRunner;
      const threads = yield* ThreadManagement.ThreadManagementService;
      const { chatId } = yield* runner.startStep(step(folder));
      const words = yield* doingIn(chatId ?? "").pipe(
        Stream.provideService(ThreadManagement.ThreadManagementService, {
          ...threads,
          // From here on it gets every event, also those that come before it has subscribed.
          streamStoredEventsFrom: (input) => {
            Deferred.doneUnsafe(listens, Effect.succeed(folder));
            return threads.streamStoredEventsFrom(input);
          },
        }),
        Stream.takeUntil((now) => now?.endsWith("echo 49") === true),
        Stream.runCollect,
      );
      // One that is over before it is told can be left out. The app's own work on the folder, which
      // it writes down as a command too, is never told.
      expect(words.length).toBeGreaterThan(0);
      expect(words.every((now) => /^Running echo \d+$/.test(now ?? ""))).toBe(true);
    }),
  );
});
