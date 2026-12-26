// Which step a chat belongs to, for the two memory tools of its agent.
import type { RunEvent } from "@combraton/runner";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { ChatSteps } from "../src/index.ts";
import { ended, started } from "./examples.ts";
import {
  goal,
  makeTestPlace,
  projectId,
  pushAll,
  startWork,
  untilAtWork,
  watchUntil,
} from "./testkit.ts";

const placeOf = (chatId: string) =>
  Effect.flatMap(ChatSteps, (steps) => steps.placeOf({ projectId, chatId }));
const stepOf = (chatId: string) => Effect.map(placeOf(chatId), ({ step }) => step);
const finished: RunEvent = { type: "finished" };

it.live("a chat is known by the step that is done in it, and by its latest round", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { runId, workId } = yield* startWork(server);
        const seen = (count: number) =>
          watchUntil(server, workId, ({ runs }) => runs[0]?.steps[0]?.round === count);
        yield* pushAll(place, runId, [started("build")]);
        yield* seen(1);
        const build = { workId, runId, stepId: "build" };
        expect(yield* stepOf("chat-build")).toEqual({ ...build, round: 1, isAtWork: true });
        expect(yield* stepOf("chat-review")).toBeNull();
        expect(yield* stepOf("a normal chat")).toBeNull();

        yield* pushAll(place, runId, [ended("build"), started("build", 2)]);
        yield* seen(2);
        expect(yield* stepOf("chat-build")).toEqual({ ...build, round: 2, isAtWork: true });
        yield* pushAll(place, runId, [ended("build", {}, 2), finished]);
        yield* watchUntil(server, workId, ({ runs }) => runs[0]?.state === "done");
        expect(yield* stepOf("chat-build")).toEqual({ ...build, round: 2, isAtWork: false });
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live("the chat of an agent that draws belongs to no step", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const from = { kind: "agent", agent: "claude", model: null } as const;
        place.agents.answer = () => Effect.never;
        yield* server.createWork({ projectId, goal, from, chatId: null });
        const row = yield* Effect.flatMap(untilAtWork(server), Effect.fromOption);
        expect(row.heldChatIds).toHaveLength(1);
        expect(yield* stepOf(row.heldChatIds[0] ?? "")).toBeNull();
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live("a chat of one path knows the other path, and what was taken over from it", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { runId, workId } = yield* startWork(server);
        const first = [started("build"), ended("build"), started("review")];
        yield* pushAll(place, runId, [
          ...first,
          ended("review", { verdict: "approved" }),
          finished,
        ]);
        yield* watchUntil(server, workId, ({ runs }) => runs[0]?.state === "done");
        const how = { stepId: "build", kind: "branch", note: "", by: null } as const;
        const second = yield* server.branchFrom({ runId, ...how });
        const chatId = "chat of the second path";
        const about = { stepId: "review", round: 1, chatId, brief: "Review it", filesBefore: null };
        yield* pushAll(place, second.runId, [{ type: "stepStarted", ...about }]);
        yield* watchUntil(server, workId, ({ runs }) =>
          (runs[1]?.steps ?? []).some((step) => step.chatId === chatId),
        );
        expect(yield* placeOf(chatId)).toMatchObject({
          step: { ...second, stepId: "review" },
          otherPaths: [{ runId, taken: { steps: ["build"] } }],
        });
        expect(yield* placeOf("chat-review")).toMatchObject({
          step: { runId, isAtWork: false },
          otherPaths: [{ ...second, taken: { steps: [] } }],
        });
        expect((yield* placeOf("a normal chat")).otherPaths).toEqual([]);

        const approved = ended("review", { verdict: "approved" });
        yield* pushAll(place, second.runId, [approved, finished]);
        yield* watchUntil(server, workId, ({ runs }) => runs[1]?.state === "done");
        const { state: seen } = yield* server.toMerge(second);
        yield* server.merge({ ...second, seen });
        expect(yield* placeOf("a normal chat")).toMatchObject({
          step: null,
          otherPaths: [{ runId, taken: { steps: ["build"] } }],
        });
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
