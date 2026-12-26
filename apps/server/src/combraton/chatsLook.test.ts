import { StepRunner } from "@combraton/runner";
import { Chats } from "@combraton/server";
import { ThreadId } from "@combraton-base/contracts";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import type { MadeUpAgent } from "./agentTestkit.ts";
import {
  doStep,
  type HandBack,
  layerStepRunnerWith,
  makeRunFolder,
  step,
} from "./stepRunnerTestkit.ts";

const builds =
  (handBack: HandBack): MadeUpAgent =>
  ({ chatId }) =>
    handBack(chatId, { notes: [], result: "Built it" }).pipe(Effect.as({ said: "It stands." }));

describe("a chat of the app", () => {
  it.live("gives the last words of its agent, also when a turn after them had none", () => {
    const words = ["We sort by date.", ""];
    const agent =
      (handBack: HandBack): MadeUpAgent =>
      ({ chatId }) =>
        handBack(chatId, { notes: [], result: "ok" }).pipe(
          Effect.map(() => ({ said: words.shift() ?? "" })),
        );
    return Effect.gen(function* () {
      const [chats, folder] = yield* Effect.all([Chats, makeRunFolder]);
      const { chatId } = (yield* doStep(step(folder))).handle;
      const first = yield* chats.look(chatId);
      yield* doStep(step(folder, { key: "run-1/build/2", chatId }));
      const now = yield* chats.look(chatId);
      expect(now.said).toBe("We sort by date.");
      // Who goes on in a copy goes on after the last turn all the same.
      expect(now.point).not.toEqual(first.point);
    }).pipe(
      Effect.scoped,
      Effect.provide(layerStepRunnerWith(agent, true).pipe(Layer.provideMerge(NodeServices.layer))),
    );
  });

  it.live("names the message with which the work of a step began", () =>
    Effect.gen(function* () {
      const key = "run-1/build/2";
      const { chatId } = (yield* doStep(step(yield* makeRunFolder, { key }))).handle;
      const { messages } =
        yield* (yield* ThreadManagement.ThreadManagementService).getThreadRecords(
          ThreadId.make(chatId),
          ["messages"],
          { messageRoles: ["user"] },
        );
      expect(messages.map(({ id }) => String(id))).toEqual([yield* (yield* Chats).messageOf(key)]);
    }).pipe(
      Effect.scoped,
      Effect.provide(
        layerStepRunnerWith(builds, true).pipe(Layer.provideMerge(NodeServices.layer)),
      ),
    ),
  );

  it.live.each([true, false])("says how it came to its agent, when a copy works: %s", (canCopy) =>
    Effect.gen(function* () {
      const [runner, chats, folder, other] = yield* Effect.all([
        StepRunner,
        Chats,
        makeRunFolder,
        makeRunFolder,
      ]);
      const { chatId } = (yield* doStep(step(folder))).handle;
      const now = yield* chats.look(chatId);
      expect(yield* chats.isAtWork(chatId)).toBe(false);
      expect(now).toMatchObject({ agent: "codex", said: "It stands." });
      expect(now).toMatchObject({
        isInProject: false,
        point: { chatId, turn: expect.any(String) },
      });

      const copy = yield* runner.branchFrom(now.point, other, "run-2/next/1");
      yield* doStep(step(other, { key: "run-2/next/1", chatId: copy.chatId }));
      expect(yield* chats.cameAsText(copy.chatId)).toBe(!canCopy);
      // The first chat was not copied from anywhere, and it did not hear of the other one.
      expect(yield* chats.cameAsText(chatId)).toBe(false);
      expect(yield* chats.look(chatId)).toEqual(now);
      expect((yield* Effect.flip(chats.look("gone"))).why).toBe("notFound");
    }).pipe(
      Effect.scoped,
      Effect.provide(
        layerStepRunnerWith(builds, canCopy).pipe(Layer.provideMerge(NodeServices.layer)),
      ),
    ),
  );
});
