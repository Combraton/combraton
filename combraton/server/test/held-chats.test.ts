import type { WorkRow, WorkView } from "@combraton/drawing/views";
import type { RunEvent } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type { Handlers } from "../src/index.ts";
import { ask, good, isDrawn, rowOf, says } from "./drawing-agents.ts";
import { ended, started, workflow } from "./examples.ts";
import {
  makeTestPlace,
  projectId,
  pushAll,
  setup,
  startWork,
  type TestPlace,
  watchUntil,
} from "./testkit.ts";

/** The step "build" starts in this chat. */
const buildIn = (chatId: string, round: number): RunEvent => ({
  type: "stepStarted",
  stepId: "build",
  round,
  chatId,
  brief: "The brief, word for word",
  filesBefore: null,
});
/** A crashed agent of the step "build" is started again in this chat. */
const againIn = (chatId: string, round: number): RunEvent => ({
  type: "agentRestarted",
  stepId: "build",
  round,
  chatId,
});
const buildChatIs = (chatId: string) => (work: WorkView) =>
  work.runs[0]?.steps[0]?.chatId === chatId;

const held = (row: WorkRow | undefined) => row?.heldChatIds.toSorted();

/** Two runs of one work: a step done again, an agent started again, and the next run. */
const twoRuns = Effect.fnUntraced(function* (place: TestPlace, server: Handlers) {
  const { workId, runId } = yield* startWork(server);
  yield* pushAll(place, runId, [buildIn("first", 1), ended("build"), buildIn("redone", 2)]);
  yield* pushAll(place, runId, [againIn("restarted", 2), { type: "finished" }]);
  yield* watchUntil(server, workId, ({ state }) => state === "done");
  const next = yield* server.startRun({ workId, seen: 1 });
  yield* pushAll(place, next.runId, [buildIn("second-run", 1)]);
  yield* watchUntil(server, workId, buildChatIs("second-run"));
});

describe("the chats that stay out of the person's lists", () => {
  it.live("are all that any run of the work started, also after a restart", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const all = ["first", "redone", "restarted", "second-run"];
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* twoRuns(place, server);
          const row = yield* rowOf(server);
          expect(held(row)).toEqual(all);
          // The rows that are folded under the work stay as they were: the chats of now.
          expect(row?.chats.map(({ chatId }) => chatId)).toEqual(["second-run"]);
        }),
      );
      expect(held(yield* place.whileOpen(rowOf))).toEqual(all);
    }).pipe(Effect.scoped),
  );

  it.live("are also those in which an agent drew, the earlier drawings too", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      place.agents.answer = () => Effect.succeed(says(good));
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* ask(server);
          yield* watchUntil(server, workId, isDrawn);
          yield* server.askForChange({ workId, words: "Once more" });
          yield* watchUntil(server, workId, isDrawn);
          expect(held(yield* rowOf(server))).toEqual(["chat-1", "chat-2"]);
        }),
      );
      expect(held(yield* place.whileOpen(rowOf))).toEqual(["chat-1", "chat-2"]);
    }).pipe(Effect.scoped),
  );

  it.live("never hold the person's own chat, in which the work began", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* server.saveProjectSetup({ projectId, setup });
          const from = { kind: "workflow", workflow } as const;
          const { workId } = yield* server.createWork({
            projectId,
            goal: "Go",
            from,
            chatId: "mine",
          });
          const { runId } = yield* server.startRun({ workId, seen: 1 });
          yield* pushAll(place, runId, [buildIn("mine", 1), started("review")]);
          yield* watchUntil(server, workId, ({ runs }) => runs[0]?.steps[1]?.state === "working");
          expect(held(yield* rowOf(server))).toEqual(["chat-review"]);
        }),
      );
    }).pipe(Effect.scoped),
  );
});
