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
  ended("build", { personSaid: [{ text: `In the chat of round ${number}.` }] }, number),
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
  ended("build", { personSaid: [{ text: "In the chat of round 2." }] }, 2),
  started("review", 2),
  ended("review", { verdict: "sendBack", mustChange: "Look again" }, 2),
  { type: "paused", stepId: "review", why: "loopLimit", text: "" },
  { type: "continued", stepId: "review", redo: false, note: "It is fine." },
  started("tests", 2),
  checked(0, "", 2),
];

const toBuild = ["In the chat of round 1.", "Use small letters.", "In the chat of round 2."];

it.live.each([
  ["branch", "build", toBuild],
  ["branch", "review", [...toBuild, "It is fine."]],
  ["redo", "tests", [...toBuild, "It is fine."]],
  ["redo", "review", toBuild],
  // Its rounds are left behind, but nothing that the person said to it. "It is fine" was not for it.
  ["redo", "build", toBuild],
] as const)("a %s at the step %s knows what was said before it or to it", ([kind, stepId, words]) =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { runId } = yield* finish(place, server, events);
        const note = "";
        const second = yield* server.branchFrom({ runId, stepId, kind, note, by: null });
        const { saidBefore = [] } = yield* lastStart(place, second.runId);
        expect(saidBefore.map(({ text }) => text)).toEqual(words);
        expect(saidBefore[0]?.to).toEqual(["build"]);
      }),
    );
  }).pipe(Effect.scoped),
);
