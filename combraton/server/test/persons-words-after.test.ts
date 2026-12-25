// Whatever the person writes for a work after a run began: other work is told all of it, or nothing.
import type { CallError, GivenChange } from "@combraton/drawing/views";
import type { RunEvent, RunnerError, StepMemory } from "@combraton/runner";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { type Desk, desk, drawn, end, inWords, mysql, run, says, told } from "./desk.ts";
import { answers, asks, ended, started, workflow } from "./examples.ts";
import { build, finished, memoryOf, noted } from "./path-notes.ts";
import { makeTestPlace, pushAll, watchUntil } from "./testkit.ts";

const reviewed = (...texts: readonly string[]) => [
  started("review"),
  ended("review", { verdict: "approved", personSaid: texts.map((text) => ({ text })) }),
];
const no = "No, Postgres.";
const all = `${mysql} [Later:] ${no}`;
const after = "2999-01-01T00:00:00.000Z";
const before = "2026-01-01T00:00:00.000Z";
const writes = (at: Desk, chatId: string, text: string | null = no, when = after) =>
  Effect.sync(() => at.place.agents.personSaid.set(chatId, [{ at: when, text }]));
const doneRun = Effect.fnUntraced(function* (at: Desk, more: readonly RunEvent[] = reviewed()) {
  const runId = yield* run(at);
  yield* end(at, runId, { more });
  return runId;
});
const in2nd = <Event extends object>(event: Event) => ({ ...event, chatId: "chat-2" });
/** Another run, whose first step has a chat of its own, with a note that names the goal. */
const secondRun = Effect.fnUntraced(function* (at: Desk) {
  const runId = yield* run(at);
  const wrote = ended("build", { notes: [noted("Two", mysql)] });
  yield* pushAll(at.place, runId, [in2nd(started("build")), wrote, finished]);
  yield* watchUntil(at.server, at.workId, ({ runs }) =>
    runs.some((one) => one.runId === runId && one.state === "done"),
  );
});
const redo = { stepId: "build", kind: "redo", by: null } as const;
const second = Effect.fnUntraced(function* (
  at: Desk,
  runId: string,
  note: string,
  changes: readonly GivenChange[] = [],
) {
  const path = yield* at.server.branchFrom({ runId, ...redo, note, changes });
  yield* end(at, path.runId, { text: "Two" });
});

const withDesk = (
  test: (at: Desk) => Effect.Effect<void, CallError | RunnerError, StepMemory>,
  first = mysql,
) =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen((server) =>
      Effect.orDie(Effect.flatMap(desk(place, server, first), test)),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

type Way = (at: Desk) => Effect.Effect<unknown, CallError | RunnerError>;
it.live.each<[string, Way, readonly string[]]>([
  ["nowhere else", doneRun, [mysql]],
  ["to an agent at work", (at) => doneRun(at, reviewed(no)), [all]],
  [
    "to one at work, and the chat has it too",
    (at) =>
      Effect.gen(function* () {
        yield* writes(at, "chat-review", no, DateTime.formatIso(yield* DateTime.now));
        yield* doneRun(at, reviewed(no));
      }),
    [all],
  ],
  [
    "in the chat of a step after the run",
    (at) => Effect.andThen(doneRun(at), writes(at, "chat-build")),
    [all],
  ],
  [
    "there, but too much of it",
    (at) => Effect.andThen(doneRun(at), writes(at, "chat-build", "a".repeat(1500))),
    [],
  ],
  [
    "between two steps, or while one worked that never came to an end",
    (at) => Effect.andThen(doneRun(at), writes(at, "chat-review", no, before)),
    [],
  ],
  [
    "as an answer to an agent that asked in its chat",
    (at) => Effect.andThen(doneRun(at), writes(at, "chat-build", null)),
    [],
  ],
  [
    "as a change of the drawing after the run",
    (at) =>
      Effect.gen(function* () {
        yield* doneRun(at);
        at.place.agents.answer = says({ ...workflow, summary: "With Postgres." });
        yield* inWords(at, no);
      }),
    [],
  ],
  [
    "in the chat of the agent that drew, after the run",
    (at) =>
      Effect.gen(function* () {
        at.place.agents.answer = says({ ...workflow, summary: "S" });
        yield* inWords(at, "Shorter names.");
        yield* doneRun(at);
        yield* writes(at, (yield* drawn(at)).drawnBy?.chatId ?? "");
      }),
    [],
  ],
  [
    "in the older chat of a step that was done twice",
    (at) =>
      Effect.gen(function* () {
        const again = [in2nd(started("build", 2)), ended("build", {}, 2)];
        yield* doneRun(at, again);
        yield* writes(at, "chat-build");
      }),
    [],
  ],
  [
    "in the newest chat of a step that was done twice",
    (at) =>
      Effect.gen(function* () {
        yield* doneRun(at, [in2nd(started("build", 2)), ended("build", {}, 2)]);
        yield* writes(at, "chat-2");
      }),
    [all],
  ],
  [
    "in the chat of an earlier run",
    (at) => Effect.andThen(Effect.andThen(doneRun(at), secondRun(at)), writes(at, "chat-build")),
    [all],
  ],
  [
    "in the chat of a later run",
    (at) => Effect.andThen(Effect.andThen(doneRun(at), secondRun(at)), writes(at, "chat-2")),
    [all],
  ],
  [
    "to an agent of an earlier run",
    (at) => Effect.andThen(doneRun(at, reviewed(no)), secondRun(at)),
    [all],
  ],
  [
    "as another goal for one step of a second path",
    (at) =>
      Effect.gen(function* () {
        const runId = yield* doneRun(at);
        yield* second(at, runId, "", [{ part: "goal", text: no }]);
      }),
    [],
  ],
  [
    "in the first path, and the second one was not told",
    (at) =>
      Effect.gen(function* () {
        const runId = yield* doneRun(at, reviewed(no));
        yield* second(at, runId, "");
      }),
    [all],
  ],
  [
    "to the second path alone",
    (at) => Effect.flatMap(doneRun(at), (runId) => second(at, runId, no)),
    [all],
  ],
  [
    "as an answer in the first path when the second one was done",
    (at) =>
      Effect.gen(function* () {
        const runId = yield* run(at);
        const notes = [noted("One", mysql)];
        const asked = [...build({ notes }), ...reviewed(), started("decide"), asks];
        yield* pushAll(at.place, runId, asked);
        yield* watchUntil(at.server, at.workId, ({ runs }) => runs[0]?.requests.length === 1);
        yield* second(at, runId, "Shorter names.");
        yield* pushAll(at.place, runId, [answers(0), finished]);
        yield* watchUntil(at.server, at.workId, ({ runs }) => runs[0]?.state === "done");
      }),
    [],
  ],
  [
    "in an ended run whose agent was still at work",
    (at) =>
      Effect.gen(function* () {
        yield* doneRun(at);
        const runId = yield* run(at);
        yield* pushAll(at.place, runId, [in2nd(started("build")), { type: "ended" }]);
        yield* watchUntil(at.server, at.workId, ({ runs }) =>
          runs.some(({ state }) => state === "ended"),
        );
        yield* writes(at, "chat-2", no, before);
      }),
    [],
  ],
])("other work is told all or nothing when the person writes %s", ([, way, words]) =>
  withDesk(
    Effect.fnUntraced(function* (at) {
      yield* way(at);
      expect(yield* told(at)).toEqual(words);
      // The memory page says the same as the agents are told.
      const shown = (yield* memoryOf(at.server)).flatMap(({ quote = "" }) => quote || []);
      expect([...new Set(shown)]).toEqual(words);
    }),
  ),
);
