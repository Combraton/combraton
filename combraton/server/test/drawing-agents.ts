// What the tests of agents that draw share: one that answers, and one that a person asks.
import { type StartFrom, type WorkView } from "@combraton/drawing/views";
import type { FakeAgent, FakeAnswer } from "@combraton/runner/testing";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import type { Handlers } from "../src/index.ts";
import { workflow } from "./examples.ts";
import { goal, projectId, type TestPlace, watchUntil } from "./testkit.ts";

/** A new piece of work that a small model of Claude draws. */
export const byClaude: StartFrom = { kind: "agent", agent: "claude", model: "claude-haiku-5-5" };
/** The answer of an agent that keeps every rule. */
export const good = JSON.stringify(workflow);
/** Nothing checks what the agent builds, and the summary is missing. */
export const wrong = JSON.stringify({
  ...workflow,
  summary: "",
  steps: workflow.steps.slice(0, 1),
  loops: [],
});

/** An answer that holds the drawing in its last message, as agents are told. */
export const says = (said: string): FakeAnswer => ({ result: "Mend the login", said });
/** An agent that gives these answers, one after the other. */
export const answers = (place: TestPlace, ...all: readonly FakeAnswer[]): FakeAgent => {
  const before = place.agents.asked.length;
  return () => Effect.sync(() => all[place.agents.asked.length - before - 1] ?? says("No more."));
};

/** Types a goal and lets an agent draw it. */
export const ask = (server: Handlers, from: StartFrom = byClaude) =>
  server.createWork({ projectId, goal, from, chatId: null });
/** Whether the agent is through, with a drawing or without one. */
export const isDrawn = (work: WorkView) => work.state !== "drawing";
/** The first row of the sidebar. */
export const rowOf = (server: Handlers) =>
  server.watchAllWork({}).pipe(
    Stream.runHead,
    Effect.map((first) =>
      first._tag === "Some" && first.value.type === "whole" ? first.value.rows[0] : undefined,
    ),
  );

/** Lets an agent with these answers draw, and gives what the person sees in the end. */
export const drawnWith = Effect.fnUntraced(function* (
  place: TestPlace,
  ...all: readonly FakeAnswer[]
) {
  place.agents.answer = answers(place, ...all);
  return yield* place.whileOpen(
    Effect.fnUntraced(function* (server) {
      const { workId } = yield* ask(server);
      return yield* watchUntil(server, workId, isDrawn);
    }),
  );
});

/** Tells of each folder that somebody wants to remove, as soon as that is done. */
export const watchRemoved = Effect.fnUntraced(function* (
  place: TestPlace,
  remove: TestPlace["folders"]["remove"] = place.folders.remove,
) {
  const removed = yield* Queue.unbounded<string>();
  Object.assign(place.folders, {
    remove: (folder: string) => remove(folder).pipe(Effect.ensuring(Queue.offer(removed, folder))),
  });
  return Queue.take(removed);
});

/** Asks for a change and waits until it is there. */
export const askAgain = Effect.fnUntraced(function* (server: Handlers, workId: string) {
  yield* server.askForChange({ workId, words: "Shorter" });
  yield* watchUntil(server, workId, isDrawn);
});
