// A person at the desk: makes a work, writes in it, runs it, and another work is told of it.
import type { Workflow } from "@combraton/drawing";
import type { RunEvent } from "@combraton/runner";
import * as Effect from "effect/Effect";

import type { Handlers } from "../src/index.ts";
import { workflow } from "./examples.ts";
import { again } from "./more-runs.ts";
import { build, finished, makeGiven, noted } from "./path-notes.ts";
import { projectId, pushAll, setup, startWork, type TestPlace, watchUntil } from "./testkit.ts";

/** What the person types as their goal. */
export const mysql = "Use MySQL for everything in the shop.";

/** One work of a test. */
export interface Desk {
  readonly place: TestPlace;
  readonly server: Handlers;
  readonly workId: string;
}

/** The work as soon as no agent draws. */
export const drawn = ({ server, workId }: Desk) =>
  watchUntil(server, workId, ({ state }) => state !== "drawing");

/** What the page does with an edit by hand. */
export const change = Effect.fnUntraced(function* (
  desk: Desk,
  how: (drawing: Workflow) => Workflow,
  values?: Readonly<Record<string, string>>,
) {
  const work = yield* drawn(desk);
  yield* desk.server.changeWorkflow({
    workId: desk.workId,
    basedOn: work.version,
    workflow: how(work.workflow ?? workflow),
    values: values ?? work.values,
  });
});

/** Asks for a change of the drawing in words. */
export const inWords = Effect.fnUntraced(function* (desk: Desk, words: string) {
  yield* desk.server.askForChange({ workId: desk.workId, words });
  yield* drawn(desk);
});

/** Presses Run, or "Run it again" where a run is there already. */
export const run = Effect.fnUntraced(function* (desk: Desk) {
  const { version: seen, runs } = yield* drawn(desk);
  if (runs.length > 0) return yield* again(desk.server, desk.workId);
  return (yield* desk.server.startRun({ workId: desk.workId, seen })).runId;
});

interface End {
  readonly quote?: string;
  readonly text?: string;
  /** What happens after the first step. */
  readonly more?: readonly RunEvent[];
}

/** The run comes to its end with a note about these words of the person. */
export const end = Effect.fnUntraced(function* (
  desk: Desk,
  runId: string,
  { quote = mysql, text = "One", more = [] }: End = {},
) {
  yield* pushAll(desk.place, runId, [...build({ notes: [noted(text, quote)] }), ...more, finished]);
  yield* watchUntil(desk.server, desk.workId, ({ runs }) =>
    runs.some((one) => one.runId === runId && one.state === "done"),
  );
});

/** What another work is told as words of the person, without our own sentences. */
export const told = Effect.fnUntraced(function* ({ place, server }: Desk) {
  const { runId } = yield* startWork(server);
  const { confirmed } = yield* makeGiven(place)(runId, "build");
  return [...confirmed.matchAll(/ by the person on [^"]*"(.*)"$/gmu)].map(([, words]) => words);
});

/** Makes a work. */
export const desk = Effect.fnUntraced(function* (
  place: TestPlace,
  server: Handlers,
  goal = mysql,
  from: Parameters<Handlers["createWork"]>[0]["from"] = { kind: "workflow", workflow },
  chatId: string | null = null,
) {
  yield* server.saveProjectSetup({ projectId, setup });
  const { workId } = yield* server.createWork({ projectId, goal, from, chatId });
  const at: Desk = { place, server, workId };
  return at;
});

/** An agent that draws this. */
export const says = (drawing: Workflow) => () =>
  Effect.succeed({ result: "Done", said: JSON.stringify(drawing) });
