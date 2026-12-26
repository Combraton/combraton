// Words that the person changed for one try of one step never reach another agent through the memory.
import type { CallError, GivenChange } from "@combraton/drawing/views";
import type { AgentNote, RunnerError, StepMemory } from "@combraton/runner";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { ended, started } from "./examples.ts";
import { build, decide, finished, makeGiven, memoryOf } from "./path-notes.ts";
import { finish } from "./second-path.ts";
import { makeTestPlace, pushAll, startWork, type TestPlace, watchUntil } from "./testkit.ts";

type Server = Parameters<Parameters<TestPlace["whileOpen"]>[0]>[0];

const sqlite = "Use SQLite and nothing else in the shop.";
const decision = "The shop uses SQLite and nothing else.";
const rejected = "No Postgres in the shop.";
const finding = "The login tests need a free port.";
const about = { files: [], by: "person" } as const;
const notes: readonly AgentNote[] = [
  { kind: "decision", text: decision, quote: sqlite, ...about },
  { kind: "rejected", text: rejected, ...about },
  { kind: "finding", text: finding, files: [], by: "agent" },
];

const inPlace = (
  test: (
    place: TestPlace,
    server: Server,
  ) => Effect.Effect<void, CallError | RunnerError, StepMemory>,
) =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen((server) => Effect.orDie(test(place, server)));
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

/** The build is done again with this change and notes something. Then its review and other work ask. */
const toldAfter = Effect.fnUntraced(function* (
  place: TestPlace,
  server: Server,
  change: GivenChange,
) {
  const { runId, workId } = yield* finish(place, server);
  const redo = { stepId: "build", kind: "redo", note: "", by: null } as const;
  const second = yield* server.branchFrom({ runId, ...redo, changes: [change] });
  yield* pushAll(place, second.runId, build({ notes }));
  yield* watchUntil(server, workId, ({ runs: [, one] }) =>
    (one?.steps ?? []).some(({ stepId, state }) => stepId === "build" && state === "done"),
  );
  const given = makeGiven(place);
  const told = Effect.fnUntraced(function* (ofRun: string, stepId: string) {
    const { confirmed, others } = yield* given(ofRun, stepId);
    return `${confirmed}\n${others}`;
  });
  const review = yield* told(second.runId, "review");
  const more = [started("review"), ended("review", { verdict: "approved" }), finished];
  yield* pushAll(place, second.runId, more);
  yield* watchUntil(server, workId, ({ runs: [, one] }) => one?.state === "done");
  const other = yield* startWork(server);
  return {
    review,
    other: yield* told(other.runId, "build"),
    again: () => told(other.runId, "build"),
    told,
    otherRun: other,
  };
});

it.live.each<[string, GivenChange]>([
  ["a changed goal", { part: "goal", text: sqlite }],
  ["a goal that was left out", { part: "goal", text: null }],
  ["a changed text of the step", { part: "brief", text: sqlite }],
])("the notes of a step with %s are told to nobody before the person's yes", ([, change]) =>
  inPlace(
    Effect.fnUntraced(function* (place, server) {
      const { review, other, again } = yield* toldAfter(place, server, change);
      for (const text of [review, other]) {
        expect(text).not.toContain("SQLite");
        expect(text).not.toContain(rejected);
        expect(text).toContain(finding);
      }
      // The person sees them, not confirmed, and their yes counts everywhere.
      const shown = (yield* memoryOf(server)).filter(({ text }) => text === decision);
      expect(shown.map(({ confirmed }) => confirmed)).toEqual([false]);
      yield* decide(server, decision, true);
      const after = yield* again();
      expect(after).toContain(decision);
      expect(after).not.toContain(rejected);
    }),
  ),
);

it.live(
  "the same words from a step that is not for one try are told, as the words of that step",
  () =>
    inPlace(
      Effect.fnUntraced(function* (place, server) {
        const goal = { part: "goal", text: sqlite } as const;
        const { otherRun, told } = yield* toldAfter(place, server, goal);
        const { runId, workId } = otherRun;
        // The person has said it here too, and the agent points at no words of theirs.
        const said = [{ kind: "decision", text: decision, ...about }] as const;
        yield* pushAll(place, runId, build({ notes: said }));
        yield* watchUntil(server, workId, ({ runs: [one] }) =>
          (one?.steps ?? []).some(({ stepId, state }) => stepId === "build" && state === "done"),
        );
        const later = yield* startWork(server);
        const text = yield* told(later.runId, "build");
        expect(text).toContain(decision);
        expect(text).not.toContain(rejected);
        const kept = (yield* memoryOf(server)).filter((one) => one.text === decision);
        expect(kept).toMatchObject([{ confirmed: false, source: { runId, stepId: "build" } }]);
      }),
    ),
);
