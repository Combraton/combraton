// What a second path knows of the words that the person said in the first one.
import type { RunEvent } from "@combraton/runner";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { asks, checked, ended, started } from "./examples.ts";
import { finish, lastStart } from "./second-path.ts";
import { makeTestPlace } from "./testkit.ts";

const says = (note: string, round: number): RunEvent => ({
  type: "sentBack",
  from: "decide",
  to: "build",
  round,
  note,
  personSays: note,
});
const approved = { verdict: "approved" } as const;
const round = (number: number): readonly RunEvent[] => [
  started("build", number),
  ended("build", {}, number),
  started("review", number),
  ended("review", approved, number),
  started("tests", number),
  checked(0, "", number),
];
// The person sends the work back twice, and lets a pause at the review go on with a word.
const events: readonly RunEvent[] = [
  ...round(1),
  started("decide"),
  asks,
  says("Use small letters.", 2),
  started("build", 2),
  ended("build", {}, 2),
  started("review", 2),
  ended("review", { verdict: "sendBack", mustChange: "Look again" }, 2),
  { type: "paused", stepId: "review", why: "loopLimit", text: "" },
  { type: "continued", stepId: "review", redo: false, note: "It is fine." },
  started("tests", 2),
  checked(0, "", 2),
];

it.live.each([
  ["branch", "build", ["Use small letters."]],
  ["branch", "review", ["Use small letters.", "It is fine."]],
  ["redo", "tests", ["Use small letters.", "It is fine."]],
  ["redo", "review", ["Use small letters."]],
  // The words came after its first round, and all of that is left behind.
  ["redo", "build", []],
] as const)("a %s at the step %s knows only what was said before it", ([kind, stepId, words]) =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { runId } = yield* finish(place, server, events);
        const note = "";
        const second = yield* server.branchFrom({ runId, stepId, kind, note, by: null });
        expect((yield* lastStart(place, second.runId)).saidBefore ?? []).toEqual(words);
      }),
    );
  }).pipe(Effect.scoped),
);
