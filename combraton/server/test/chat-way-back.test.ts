// A drawing that a chat grew into: its first step ran in that chat, before the run began.
import type { Workflow } from "@combraton/drawing";
import type { RunEvent } from "@combraton/runner";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { workflow } from "./examples.ts";
import { makeTestPlace, projectId, pushAll, runStateIs, setup, watchUntil } from "./testkit.ts";

const chatId = "a normal chat";
const [build, review] = workflow.steps;
const decide = {
  kind: "question",
  id: "decide",
  name: "Decide",
  question: "Good?",
  answers: [
    { say: "Yes", then: "continue" },
    { say: "No", then: "end" },
  ],
} as const;
const asks: RunEvent = { type: "asked", stepId: "decide", requestId: "ask-1" };

/** The run of that drawing once it asks the person. */
const askedIn = (steps: Workflow["steps"], loops: Workflow["loops"], events: readonly RunEvent[]) =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const chat = { agent: "claude", said: "Done.", isInProject: true, point: { chatId } } as const;
    place.chats.set(chatId, chat);
    return yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        yield* server.saveProjectSetup({ projectId, setup });
        const from = { kind: "workflow", workflow: { ...workflow, steps, loops } } as const;
        const { workId } = yield* server.createWork({ projectId, goal: "Go on", from, chatId });
        const { runId } = yield* server.startRun({ workId, seen: 1 });
        yield* pushAll(place, runId, events);
        return (yield* watchUntil(server, workId, runStateIs("needsYou"))).runs[0];
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

describe("a question after the chat that a drawing grew from", () => {
  it.live("offers no way back, because nobody of this run worked on it", () =>
    Effect.gen(function* () {
      const steps = [
        build!,
        { ...decide, after: [build!.id] },
        { ...review!, after: ["decide"] },
      ] as const;
      const run = yield* askedIn(steps, [], [asks]);
      expect(run?.steps[0]).toMatchObject({ state: "done", reused: true, chatId });
      expect(run?.requests).toMatchObject([{ stepId: "decide", canSendBack: false }]);
    }),
  );

  it.live("offers it once a review sent the work back, and an agent of the run did it", () =>
    Effect.gen(function* () {
      const steps = [build!, review!, { ...decide, after: [review!.id] }];
      const loop = { from: review!.id, backTo: build!.id, max: 2 };
      const note = "Mind the owl.";
      const back = { from: review!.id, to: build!.id, round: 1, note } as const;
      const run = yield* askedIn(steps, [loop], [{ type: "sentBack", ...back }, asks]);
      expect(run?.requests).toMatchObject([{ stepId: "decide", canSendBack: true }]);
    }),
  );
});
