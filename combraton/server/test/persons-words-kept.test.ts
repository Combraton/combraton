// The words of the person on their way through a whole work, and how Drop and a later work change them.
import { expect, it } from "@effect/vitest";
import * as NodeServices from "@effect/platform-node/NodeServices";
import type { CallError } from "@combraton/drawing/views";
import type { RunnerError, StepMemory } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { change, type Desk, desk, drawn, end, mysql, run, says, told } from "./desk.ts";
import { answers, asks, ended, started, workflow } from "./examples.ts";
import { build, decide, finished, memoryOf, noted } from "./path-notes.ts";
import { layerDatabase, makeTestPlace, projectId, pushAll, watchUntil } from "./testkit.ts";

const withDesk = (test: (at: Desk) => Effect.Effect<void, CallError | RunnerError, StepMemory>) =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen((server) => Effect.orDie(Effect.flatMap(desk(place, server), test)));
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

it.live("the most common way keeps the words: a goal, another agent, Run, an answer, a merge", () =>
  withDesk(
    Effect.fnUntraced(function* ({ place, server }) {
      place.agents.answer = says(workflow);
      const from = { kind: "agent", agent: "claude", model: null } as const;
      const at = yield* desk(place, server, "The login fails. Never delete a user.", from);
      yield* drawn(at);
      yield* change(at, (drawing) => ({
        ...drawing,
        steps: drawing.steps.map((step) =>
          step.kind === "agent" ? { ...step, agent: "minimax" as const } : step,
        ),
      }));
      const runId = yield* run(at);
      const notes = [noted("Users stay", "Never delete a user.")];
      const review = [started("review"), ended("review", { verdict: "approved" })];
      yield* pushAll(place, runId, [...build({ notes }), ...review, started("decide"), asks]);
      yield* watchUntil(server, at.workId, ({ runs }) => runs[0]?.requests.length === 1);
      yield* pushAll(place, runId, [answers(0), finished]);
      yield* watchUntil(server, at.workId, ({ runs }) => runs[0]?.state === "done");
      const { state: seen } = yield* server.toMerge({ runId });
      yield* server.merge({ runId, seen });
      const question = workflow.steps.find((step) => step.kind === "question");
      const answer = `[Asked: ${question?.question} Chose: ${question?.answers[0]?.say}]`;
      const whole = `The login fails. Never delete a user. ${answer}`;
      expect(yield* told(at)).toEqual([whole]);
      expect((yield* server.receipt({ runId })).decisions).toMatchObject([{ quote: whole }]);
    }),
  ),
);

const another = (at: Desk, goal: string) => desk(at.place, at.server, goal);

it.live.each(["dropped", "changed", "only spelt anew"])(
  "a note that is %s takes the words of its work along",
  (how) =>
    withDesk(
      Effect.fnUntraced(function* (at) {
        yield* end(at, yield* run(at));
        yield* end(at, yield* run(at), { text: "Two" });
        const same = yield* another(at, mysql);
        yield* end(same, yield* run(same), { text: "Same" });
        expect(yield* told(at)).toEqual([mysql]);
        if (how === "dropped") yield* decide(at.server, "Two", false);
        else {
          const [note] = (yield* memoryOf(at.server)).filter(({ text }) => text === "Two");
          const memoryId = note?.memoryId ?? "";
          const text = how === "changed" ? "Mine" : "TWO";
          yield* at.server.changeMemory({ projectId, memoryId, text, files: [] });
        }
        yield* end(at, yield* run(at), { text: "Three" });
        // The person typed the same words in the other work too, and still sees them there.
        const quotes = (yield* memoryOf(at.server)).map(({ text, quote }) => [text, quote]);
        expect(Object.fromEntries(quotes)).toMatchObject({ One: undefined, Three: undefined });
        expect(Object.fromEntries(quotes)).toMatchObject({ Same: mysql });
        expect(yield* told(at)).toContain(mysql);
        yield* decide(at.server, "Same", false);
        expect((yield* told(at)).filter((words) => words === mysql)).toEqual([]);
      }),
    ),
);

it.live("one that is confirmed as it stands keeps them", () =>
  withDesk(
    Effect.fnUntraced(function* (at) {
      yield* end(at, yield* run(at));
      yield* end(at, yield* run(at), { text: "Two" });
      yield* decide(at.server, "Two", true);
      expect(yield* told(at)).toContain(mysql);
    }),
  ),
);

it.live(
  "the same note again takes the words and the day of the later work, when that is done",
  () =>
    withDesk(
      Effect.fnUntraced(function* (first) {
        yield* end(first, yield* run(first));
        const day = (yield* memoryOf(first.server))[0]?.savedAt ?? "";
        const more = "Use MySQL for everything, also for the logs.";
        const stopped = yield* another(first, more);
        const runId = yield* run(stopped);
        const notes = [noted("One", more)];
        yield* pushAll(first.place, runId, [...build({ notes }), { type: "ended" }]);
        yield* watchUntil(first.server, stopped.workId, ({ runs }) => runs[0]?.state === "ended");
        expect(yield* told(first)).toEqual([mysql]);

        const again = yield* another(first, more);
        yield* end(again, yield* run(again), { quote: more });
        expect(yield* told(again)).toEqual([more]);
        const [note] = yield* memoryOf(first.server);
        expect(note?.source.workId).toBe(again.workId);
        expect((note?.savedAt ?? "") > day).toBe(true);
      }),
    ),
);

it.live("a run from before the app kept these words has no quote, also none that it saved", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const at = yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const at = yield* desk(place, server);
        yield* end(at, yield* run(at));
        expect(yield* told(at)).toEqual([mysql]);
        return at;
      }),
    );
    yield* Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`UPDATE runs SET input_json = json_remove(input_json, '$.wroteBefore')`;
      yield* sql`UPDATE works SET written_json = NULL`;
    }).pipe(Effect.provide(layerDatabase(place.database)));
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        expect(yield* told({ ...at, server })).toEqual([]);
        // Nobody knows what else was written for this work before.
        yield* end({ ...at, server }, yield* run({ ...at, server }), { text: "Two" });
        expect(yield* told({ ...at, server })).toEqual([]);
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
