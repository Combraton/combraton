// What the person writes in a run, beside it and after it reaches later work whole, or not at all.
import type { CallError } from "@combraton/drawing/views";
import type { RunnerError, StepMemory } from "@combraton/runner";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type { SaidOutside } from "../src/index.ts";
import { type Desk, desk, end, mysql, run, told } from "./desk.ts";
import { ended, started } from "./examples.ts";
import { decide, memoryOf } from "./path-notes.ts";
import { makeTestPlace, projectId, pushAll, watchUntil } from "./testkit.ts";

const reviewed = (...texts: readonly string[]) => [
  started("review"),
  ended("review", { verdict: "approved", personSaid: texts.map((text) => ({ text })) }),
];
/** The person does the first step again on a second path, with other words. */
const redo = Effect.fnUntraced(function* (at: Desk, runId: string) {
  const how = { stepId: "build", kind: "redo", note: "Shorter names.", by: null } as const;
  const second = yield* at.server.branchFrom({ runId, ...how });
  yield* end(at, second.runId, { text: "Two" });
  return second.runId;
});

const withDesk = (test: (at: Desk) => Effect.Effect<void, CallError | RunnerError, StepMemory>) =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen((server) => Effect.orDie(Effect.flatMap(desk(place, server), test)));
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

it.live("a new run has no quote when the person wrote more in one before", () =>
  withDesk(
    Effect.fnUntraced(function* (at) {
      yield* end(at, yield* run(at), { more: reviewed("Stop, I meant Postgres.") });
      expect(yield* told(at)).toEqual([`${mysql} [Later:] Stop, I meant Postgres.`]);
      yield* end(at, yield* run(at), { text: "Two" });
      expect(yield* told(at)).toEqual([`${mysql} [Later:] Stop, I meant Postgres.`]);
    }),
  ),
);

it.live("a second path has no quote when it leaves words of the first behind", () =>
  withDesk(
    Effect.fnUntraced(function* (at) {
      const runId = yield* run(at);
      yield* end(at, runId, { more: reviewed("Stop, I meant Postgres.") });
      yield* redo(at, runId);
      expect(yield* told(at)).toEqual([`${mysql} [Later:] Stop, I meant Postgres.`]);
    }),
  ),
);

it.live("a second path loses its quote when the person writes in the first one afterwards", () =>
  withDesk(
    Effect.fnUntraced(function* (at) {
      const runId = yield* run(at);
      const pause = { type: "paused", stepId: "review", why: "agentFailed", text: "" } as const;
      yield* pushAll(at.place, runId, [started("build"), ended("build"), pause]);
      yield* watchUntil(at.server, at.workId, ({ runs }) => runs[0]?.state === "paused");
      yield* redo(at, runId);
      expect(yield* told(at)).toEqual([`${mysql} [Later:] Shorter names.`]);
      const goOn = { type: "continued", stepId: null, redo: false, note: "" } as const;
      yield* pushAll(at.place, runId, [goOn, ...reviewed("Stop, I meant Postgres.")]);
      yield* watchUntil(at.server, at.workId, ({ runs }) => runs[0]?.steps[1]?.state === "done");
      expect(yield* told(at)).toEqual([]);
    }),
  ),
);

const long = "2999-01-01T00:00:00.000Z";
it.live.each<[string, string, readonly SaidOutside[], readonly string[]]>([
  [
    "after the last step",
    "chat-build",
    [
      { at: "2999-01-02T00:00:00.000Z", text: "And no ORM." },
      { at: long, text: "No, take Postgres." },
    ],
    [`${mysql} [Later:] No, take Postgres. [Later:] And no ORM.`],
  ],
  ["too much after it", "chat-build", [{ at: long, text: "a".repeat(1500) }], []],
  ["between two steps", "chat-review", [{ at: "2026-01-01T00:00:00.000Z", text: "Hm." }], []],
  ["as an answer to an agent", "chat-build", [{ at: long, text: null }], []],
])("words in the chat of a step, written %s", ([, chatId, said, words]) =>
  withDesk(
    Effect.fnUntraced(function* (at) {
      yield* end(at, yield* run(at), { more: reviewed() });
      expect(yield* told(at)).toEqual([mysql]);
      at.place.agents.saidOutside.set(chatId, said);
      expect(yield* told(at)).toEqual(words);
      // The page says the same as the agents are told.
      const [note] = yield* memoryOf(at.server);
      expect(note?.quote).toBe(words[0]);
    }),
  ),
);

it.live("words in a chat of the first path after its end belong to that path alone", () =>
  withDesk(
    Effect.fnUntraced(function* (at) {
      const runId = yield* run(at);
      yield* end(at, runId, { more: reviewed() });
      yield* redo(at, runId);
      expect(yield* told(at)).toHaveLength(2);
      at.place.agents.saidOutside.set("chat-review", [{ at: long, text: "Postgres." }]);
      // The second one was never told them, so it has no quote.
      expect(yield* told(at)).toEqual([`${mysql} [Later:] Postgres.`]);
    }),
  ),
);

const another = (at: Desk, goal: string) => desk(at.place, at.server, goal);

it.live(
  "the same note again takes the words and the day of the later work, when that is done",
  () =>
    withDesk(
      Effect.fnUntraced(function* (first) {
        yield* end(first, yield* run(first));
        const day = (yield* memoryOf(first.server))[0]?.savedAt ?? "";
        const at = yield* another(first, "Use MySQL for everything, also for the logs.");
        const runId = yield* run(at);
        const quote = "Use MySQL for everything, also";
        yield* pushAll(at.place, runId, reviewed());
        yield* at.server.endRun({ runId });
        yield* watchUntil(at.server, at.workId, ({ runs }) => runs[0]?.state === "ended");
        expect(yield* told(at)).toEqual([mysql]);

        const again = yield* another(first, "Use MySQL for everything, also for the logs.");
        yield* end(again, yield* run(again), { quote });
        expect(yield* told(again)).toEqual(["Use MySQL for everything, also for the logs."]);
        const [note] = yield* memoryOf(first.server);
        expect(note?.source.workId).toBe(again.workId);
        expect((note?.savedAt ?? "") > day).toBe(true);
      }),
    ),
);

it.live("a second path that writes the note of the first again takes nothing from it", () =>
  withDesk(
    Effect.fnUntraced(function* (at) {
      const runId = yield* run(at);
      yield* end(at, runId);
      const how = { stepId: "build", kind: "redo", note: "Shorter.", by: null } as const;
      const second = yield* at.server.branchFrom({ runId, ...how });
      yield* end(at, second.runId);
      expect((yield* memoryOf(at.server))[0]).toMatchObject({ quote: mysql, source: { runId } });
    }),
  ),
);

it.live("no message of a dropped quote comes back with other work", () =>
  withDesk(
    Effect.fnUntraced(function* (first) {
      yield* end(first, yield* run(first), { more: reviewed("No ORM.") });
      yield* decide(first.server, "One", false);
      const same = yield* another(first, mysql);
      yield* end(same, yield* run(same), { text: "Two", more: reviewed("Mind the logs.") });
      const short = yield* another(first, "Tidy up the shop.");
      const quote = "Tidy up the shop.";
      yield* end(short, yield* run(short), { quote, text: "Three", more: reviewed("No ORM.") });
      expect(yield* told(first)).toEqual([]);
      const other = yield* another(first, "Tidy up the garage.");
      yield* end(other, yield* run(other), { quote: "Tidy up the garage.", text: "Four" });
      expect(yield* told(first)).toEqual(["Tidy up the garage."]);
      expect((yield* first.server.listMemory({ projectId })).memories).toHaveLength(3);
    }),
  ),
);
