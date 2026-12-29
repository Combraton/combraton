// What the agent in the chat about a workflow and the person do with a proposal, for tests.
import type { Workflow } from "@combraton/drawing";
import { type NewPlan, planEventFor } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { type Handlers, WorkflowProposing, WorkflowReading } from "../src/index.ts";
import { answers, asks, ended, proved, started } from "./examples.ts";
import { lint } from "./plans.ts";
import { said, talkAbout } from "./talk-about-work.ts";
import { pushAll, startWork, type TestPlace, watchUntil } from "./testkit.ts";

/** Lets the made up runner check and save each change with the rule of the real one. */
export const withRealChanges = ({ runs, runner, log }: TestPlace) =>
  Object.assign(runs, {
    changePlan: Effect.fnUntraced(function* (how: NewPlan) {
      const event = yield* planEventFor(how, yield* log.read(how.input.runId));
      yield* runner.push(how.input.runId, event);
    }),
  });

/** A step that keeps every rule for what an agent writes. */
export const style = { ...lint, name: "Check the style" } as const;
/** All steps of the small drawing as they are, and that one behind the tests. */
export const withStyle = {
  steps: [...["build", "review", "tests", "decide"].map((id) => ({ id })), style],
};

/** Begins the chat about a work, with some words of the person in it. */
export const talks = Effect.fnUntraced(function* (
  { agents }: TestPlace,
  server: Handlers,
  workId: string,
) {
  const chatId = yield* talkAbout(server, workId);
  agents.talk.entries.set(chatId, [said("Check the style too.", "person")]);
  return chatId;
});

/** The agent of this chat reads the drawing: that of the first path, or the work's own. */
export const reads = (chatId: string, how: { readonly path?: "first" } = { path: "first" }) =>
  Effect.flatMap(WorkflowReading, ({ drawing }) => drawing(chatId, how));

/** It proposes a drawing, and is told what the person will read. */
export const proposes = (
  chatId: string,
  workflow: Readonly<Record<string, unknown>>,
  why = "The person wants it so.",
) =>
  Effect.flatMap(WorkflowProposing, ({ propose }) =>
    propose(chatId, { agent: "claude", workflow, why }),
  );

/** The same after a look at the drawing of the first path. */
export const readsAndProposes = (chatId: string, workflow: Readonly<Record<string, unknown>>) =>
  Effect.andThen(reads(chatId), proposes(chatId, workflow));

/** The newest proposal of a work, as the person reads it. */
export const newest = Effect.fnUntraced(function* (server: Handlers, workId: string) {
  const [last] = (yield* server.listProposals({ workId })).proposals;
  if (last === undefined) throw new Error("There is no proposal.");
  return yield* server.showProposal({ proposalId: last.proposalId });
});

/** What the person sees of it, with the name that a press sends back. */
export const toPress = Effect.fnUntraced(function* (server: Handlers, workId: string) {
  const { proposalId, can } = yield* newest(server, workId);
  if (can === null) throw new Error("There is nothing to press.");
  return { proposalId, seen: can.seen };
});

/** The ids of the steps of a drawing. */
export const ids = ({ steps }: Pick<Workflow, "steps">) => steps.map(({ id }) => id);

/** A run in which only the first step has begun and ended, with the chat about it. */
export const afterBuild = Effect.fnUntraced(function* (place: TestPlace, server: Handlers) {
  withRealChanges(place);
  const work = yield* startWork(server);
  yield* pushAll(place, work.runId, [started("build"), ended("build")]);
  yield* watchUntil(server, work.workId, ({ runs }) => runs[0]?.steps[0]?.state === "done");
  return { ...work, chatId: yield* talks(place, server, work.workId) };
});

/** A run that came to its end by itself, with the chat about it. */
export const afterEnd = Effect.fnUntraced(function* (place: TestPlace, server: Handlers) {
  withRealChanges(place);
  const work = yield* startWork(server);
  yield* pushAll(place, work.runId, [
    ...proved,
    started("decide"),
    asks,
    answers(0),
    { type: "finished" },
  ]);
  yield* watchUntil(server, work.workId, ({ state }) => state === "done");
  return { ...work, chatId: yield* talks(place, server, work.workId) };
});

/** A run in its middle whose drawing the person changed with "Apply". */
export const applied = Effect.fnUntraced(function* (
  place: TestPlace,
  server: Handlers,
  proposed: Readonly<Record<string, unknown>> = withStyle,
) {
  const work = yield* afterBuild(place, server);
  yield* readsAndProposes(work.chatId, proposed);
  yield* server.applyProposal(yield* toPress(server, work.workId));
  return work;
});

/** The orders to change a drawing that reached the log of a run. */
export const changesIn = ({ log }: TestPlace, runId: string) =>
  Effect.map(log.read(runId), (events) =>
    events.flatMap(({ event }) =>
      event.type === "planChanged" || event.type === "wentOn" ? [event] : [],
    ),
  );
