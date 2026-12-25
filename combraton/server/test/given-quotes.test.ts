// Which changes of what a step is given end the quotes of the person for a work, and which do not.
import type { GivenChange } from "@combraton/drawing/views";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { desk, end, mysql, run, told } from "./desk.ts";
import { ended, started } from "./examples.ts";
import { makeGiven } from "./path-notes.ts";
import { lastStart } from "./second-path.ts";
import { makeTestPlace } from "./testkit.ts";

const more = [started("review"), ended("review", { verdict: "approved" })];
const handOff = { part: "handOff", stepId: "build" } as const;

it.live.each<[string, string, GivenChange | null, readonly string[]]>([
  ["nothing", "build", null, [mysql]],
  ["the hand-off of an agent left out", "review", { ...handOff, text: null }, [mysql]],
  ["a hand-off in other words", "review", { ...handOff, text: "It uses Postgres." }, []],
  ["another goal", "build", { part: "goal", text: "Use Postgres." }, []],
  ["no goal", "build", { part: "goal", text: null }, []],
  ["another text of the step", "build", { part: "brief", text: "Use Postgres." }, []],
  ["no text of the step", "build", { part: "brief", text: null }, []],
])("%s: other work is told what the person wrote, or no quote", ([, stepId, change, words]) =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen((server) =>
      Effect.gen(function* () {
        const at = yield* desk(place, server);
        const runId = yield* run(at);
        yield* end(at, runId, { more });
        const changes = change === null ? [] : [change];
        const redo = { kind: "redo", note: "", by: null } as const;
        yield* server.branchFrom({ runId, stepId, ...redo, changes });
        expect(yield* told(at)).toEqual(words);
      }).pipe(Effect.orDie),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live("a note from memory that is left out ends no quote", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen((server) =>
      Effect.gen(function* () {
        const at = yield* desk(place, server);
        yield* end(at, yield* run(at), { more });
        const runId = yield* run(at);
        // The first run has left a note, which this one is told.
        yield* lastStart(place, runId);
        yield* makeGiven(place, 0)(runId, "build");
        yield* end(at, runId, { more, text: "Two" });
        const { memoryGiven } = yield* server.stepDetails({ runId, stepId: "build", round: 1 });
        const changes = memoryGiven.map(({ memoryId, text }) => ({
          part: "memory" as const,
          memoryId,
          text,
        }));
        expect(changes).toHaveLength(1);
        const redo = { stepId: "build", kind: "redo", note: "", by: null } as const;
        yield* server.branchFrom({ runId, ...redo, changes });
        expect(yield* told(at)).toEqual([mysql]);
      }).pipe(Effect.orDie),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
