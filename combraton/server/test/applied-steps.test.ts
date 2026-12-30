// Which steps "Apply" really changed. It is saved at the press, and never read from the proposal.
import { describe, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import type { Handlers } from "../src/index.ts";
import { layerStore, Store } from "../src/store.ts";
import { started } from "./examples.ts";
import { onServer } from "./more-runs.ts";
import {
  afterBuild,
  applied,
  newest,
  proposes,
  reads,
  readsAndProposes,
  talks,
  toPress,
  withStyle,
} from "./proposals.ts";
import { createWork, layerDatabase, pushAll, watchUntil } from "./testkit.ts";

const styleAdded = [{ stepId: "lint", what: "added", name: "Check the style" }];

const stepsOf = Effect.fnUntraced(function* (server: Handlers, workId: string) {
  const [last] = (yield* server.listProposals({ workId })).proposals;
  expect((yield* newest(server, workId)).steps).toEqual(last?.steps);
  return last?.steps;
});

describe("the steps that Apply changed", () => {
  onServer("are in the list after the press, also once it was taken back", (place, server) =>
    Effect.gen(function* () {
      const { workId, chatId } = yield* afterBuild(place, server);
      yield* readsAndProposes(chatId, withStyle);
      expect(yield* stepsOf(server, workId)).toBeUndefined();
      yield* server.applyProposal(yield* toPress(server, workId));
      expect(yield* stepsOf(server, workId)).toEqual(styleAdded);
      yield* server.takeBackProposal(yield* toPress(server, workId));
      expect(yield* stepsOf(server, workId)).toEqual(styleAdded);
    }),
  );

  onServer("are only those of the part that could still be done", (place, server) =>
    Effect.gen(function* () {
      const { workId, runId, chatId } = yield* afterBuild(place, server);
      yield* readsAndProposes(chatId, {
        steps: [
          { id: "build" },
          { id: "review", brief: "Look for slow code too." },
          { id: "tests", command: "npm run test:all" },
          { id: "decide" },
        ],
      });
      yield* pushAll(place, runId, [started("review")]);
      yield* watchUntil(server, workId, ({ runs }) => runs[0]?.steps[1]?.state === "working");
      yield* server.applyProposal(yield* toPress(server, workId));
      expect(yield* stepsOf(server, workId)).toEqual([
        { stepId: "tests", what: "changed", name: "Login tests" },
      ]);
    }),
  );

  onServer("are saved for a drawing that has not run too", (place, server) =>
    Effect.gen(function* () {
      const { workId } = yield* createWork(server);
      const chatId = yield* talks(place, server, workId);
      yield* reads(chatId, {});
      yield* proposes(chatId, withStyle);
      yield* server.applyProposal(yield* toPress(server, workId));
      expect(yield* stepsOf(server, workId)).toEqual(styleAdded);
    }),
  );

  onServer("are not guessed where an older app applied it", (place, server) =>
    Effect.gen(function* () {
      const { workId } = yield* applied(place, server);
      const { proposalId } = yield* newest(server, workId);
      yield* Effect.flatMap(Store, (store) =>
        store.changeProposal(proposalId, ({ done, ...one }) => {
          const { steps: _steps, ...older } = done!;
          return { ...one, done: older };
        }),
      ).pipe(
        Effect.provide(layerStore.pipe(Layer.provide(layerDatabase(place.database))), {
          local: true,
        }),
      );
      expect(yield* stepsOf(server, workId)).toBeUndefined();
    }),
  );
});
