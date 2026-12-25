// Runs whose agents write notes, for the tests about two paths and about merges.
import type { NoteView } from "@combraton/drawing/views";
import { type AgentNote, type RunEvent, type StepEnd, StepMemory } from "@combraton/runner";
import * as Effect from "effect/Effect";

import type { Handlers } from "../src/index.ts";
import { ended, started } from "./examples.ts";
import { goal, projectId, type TestPlace } from "./testkit.ts";

/** An agent's step that ends with these notes, all about one file. */
export const wrote = (stepId: string, ...texts: readonly string[]): readonly RunEvent[] => {
  const about = { kind: "decision", by: "agent", files: ["login.ts"] } as const;
  const notes = texts.map((text): AgentNote => ({ ...about, text }));
  const verdict = stepId === "review" ? "approved" : null;
  return [started(stepId), ended(stepId, { notes, verdict })];
};
/** The run reaches its end. */
export const finished: RunEvent = { type: "finished" };
/** Their texts, sorted. */
export const textsOf = (notes: readonly Pick<NoteView, "text">[]) =>
  notes.map(({ text }) => text).toSorted();
/** What the memory page lists. */
export const memoryOf = (server: Handlers) =>
  Effect.map(server.listMemory({ projectId }), ({ memories }) => memories);
/** The person keeps or drops the note with this text. */
export const decide = Effect.fnUntraced(function* (server: Handlers, text: string, keep: boolean) {
  const memoryIds = (yield* memoryOf(server))
    .filter((note) => note.text === text)
    .map(({ memoryId }) => memoryId);
  yield* server.decideMemory({ memoryIds, keep });
});
/** The folder that a run was started in. */
export const folderOf = ({ runner }: TestPlace, runId: string) =>
  Effect.map(runner.orders, (orders) => {
    const start = orders.find((one) => one.order === "start" && one.input.runId === runId);
    if (start?.order !== "start") throw new Error("This run never began.");
    return start.input.folder;
  });

/**
 * What a step of this run is given now. Each call is a new round, because a round stays as it was.
 * They come after round `last`.
 */
export const makeGiven = (place: TestPlace, last = 10) => {
  let round = last;
  return Effect.fnUntraced(function* (runId: string, stepId: string) {
    round += 1;
    const step = { runId, stepId, round, projectId, goal, brief: "Build it.", agent: "codex" };
    const folder = yield* folderOf(place, runId);
    return yield* (yield* StepMemory).textFor({ ...step, folder, agent: "codex" });
  });
};

/** A decision that an agent hands in with these words as the person's. */
export const noted = (text: string, quote: string, change: Partial<AgentNote> = {}): AgentNote => ({
  kind: "decision",
  by: "person",
  text,
  files: [],
  quote,
  ...change,
});
/** The first step from its start to an end with this. */
export const build = (change: Partial<StepEnd>) => [started("build"), ended("build", change)];
