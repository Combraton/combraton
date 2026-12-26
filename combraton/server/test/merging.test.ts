// What the pages are told about a path while its files go into the person's folder.
import { expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";

import { ended, paused, started } from "./examples.ts";
import {
  makeTestPlace,
  nowHas,
  pushAll,
  runStateIs,
  startWork,
  type TestPlace,
  watchUntil,
} from "./testkit.ts";

/** Holds the merge at its beginning, until the test lets it go on. */
const holdMerge = Effect.fnUntraced(function* ({ folders }: TestPlace) {
  const [begun, goOn] = [yield* Deferred.make<void>(), yield* Deferred.make<void>()];
  const { mergeInto } = folders;
  Object.assign(folders, {
    mergeInto: (how: Parameters<typeof mergeInto>[0]) =>
      Deferred.succeed(begun, undefined).pipe(
        Effect.andThen(Deferred.await(goOn)),
        Effect.andThen(mergeInto(how)),
      ),
  });
  return { begun: Deferred.await(begun), goOn: Deferred.succeed(goOn, undefined) };
});

it.live("news of the other path leaves the card of one that is being merged as it was", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { workId, runId } = yield* startWork(server);
        const stopped = paused("youStopped", "review");
        yield* pushAll(place, runId, [
          started("build"),
          ended("build"),
          started("review"),
          stopped,
        ]);
        yield* watchUntil(server, workId, runStateIs("paused"));
        const how = { stepId: "build", kind: "branch", note: "", by: null } as const;
        const second = yield* server.branchFrom({ runId, ...how });
        const before = yield* watchUntil(
          server,
          workId,
          ({ runs }) => runs[1]?.now.includes("next step") ?? false,
        );

        const { state: seen } = yield* server.toMerge({ runId });
        const held = yield* holdMerge(place);
        const merge = yield* Effect.forkChild(server.merge({ runId, seen }));
        yield* held.begun;
        yield* pushAll(place, second.runId, [started("review")]);
        const during = yield* watchUntil(
          server,
          workId,
          ({ runs }) => runs[1]?.steps[1]?.state === "working",
        );
        expect(during.runs[0]).toEqual(before.runs[0]);

        yield* held.goOn;
        expect(yield* Fiber.join(merge)).toMatchObject({ result: "merged" });
        yield* watchUntil(server, workId, ({ runs }) => runs[0]?.mergedAt !== null);
        expect(nowHas("began to go")(yield* watchUntil(server, workId, () => true))).toBe(false);
      }),
    );
  }).pipe(Effect.scoped),
);
