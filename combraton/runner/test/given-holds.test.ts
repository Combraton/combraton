// How long a change of the person holds: for one try of one step, and for the result that they saw.
import type { GivenChange } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import { describe, expect, it } from "vite-plus/test";

import { writeBrief } from "../src/brief.ts";
import { givenParts } from "../src/given.ts";
import { readHistory } from "../src/history.ts";
import { DrawingRuns, nothingToTell, type RunEvent, type RunInput } from "../src/index.ts";
import { agent, did, numbered, review, runOf, unhappy } from "./drawings.ts";
import { live, makeRun, provided } from "./run-kit.ts";

const steps = [agent("plan"), agent("build", ["plan"]), review("look", ["build"])];
const loops = [{ from: "look", backTo: "plan", max: 1 }];
const reused = [{ stepId: "plan", result: "The old plan", said: "", chatId: "chat-1" }];
const plain = runOf(steps, loops, { reused });
const [, build] = plain.workflow.steps;
if (build?.kind !== "agent") throw new Error("The drawing has no step that builds.");

const changed = (changes: readonly GivenChange[]): RunInput => ({
  ...plain,
  given: { stepId: "build", changes },
});
const notesOf = (changes: readonly GivenChange[]) => {
  const input = changed(changes);
  const history = readHistory(input, []);
  const about = { memory: nothingToTell, mark: "k3x9", personsFiles: [] };
  const brief = writeBrief({ input, step: build, history, ...about });
  return brief.split("# Notes for later agents")[1] ?? "";
};

describe("the notes of a step that was given other words", () => {
  it("are never about the goal or the text that hold only for this try", () => {
    const goal = notesOf([{ part: "goal", text: "Use SQLite." }]);
    expect(goal).toContain("The person changed the goal above only for this try of your step.");
    expect(goal).toContain("Write no note about it");
    expect(goal).not.toContain("The goal above is in the person's own words");
    const both = notesOf([
      { part: "goal", text: "Use SQLite." },
      { part: "brief", text: "Only the tests." },
    ]);
    expect(both).toContain("The person changed the goal and the text of your step above only for");
    expect(both).not.toContain("Go through all of it and your task");
  });

  it("are as before when a part was only left out, or only a hand-off was changed", () => {
    const before = notesOf([]);
    expect(notesOf([{ part: "handOff", stepId: "plan", text: "Two keys." }])).toBe(before);
    expect(notesOf([{ part: "memory", memoryId: "1", text: "Use UTC" }])).toBe(before);
    expect(notesOf([{ part: "goal", text: null }])).not.toContain("only for this try");
  });
});

describe("a changed hand-off", () => {
  const back: RunEvent = { type: "sentBack", from: "look", to: "plan", round: 2, note: "No." };
  const again = [...did("build"), ...did("look"), back, ...did("plan", 2, { result: "New plan" })];
  const partsOf = (events: readonly RunEvent[], text: string | null) => {
    const input = changed([{ part: "handOff", stepId: "plan", text }]);
    return givenParts(input, build, readHistory(input, numbered(events)));
  };

  it("stands for the result that the person saw, and has no mark on a new one", () => {
    for (const text of ["My plan", null]) {
      const [seen] = partsOf([], text).filter(({ part }) => part === "handOff");
      expect(seen?.change).toBe(text === null ? "leftOut" : "rewritten");
      const [now] = partsOf(again, text).filter(({ part }) => part === "handOff");
      expect(now?.text).toContain("New plan");
      expect(now).not.toHaveProperty("change");
    }
  });
});

live("a review sends the work back to the plan, and the step gets the new plan", () =>
  provided(
    Effect.gen(function* () {
      let reviews = 0;
      const answers = {
        plan: () => Effect.succeed({ result: "The new plan" }),
        look: () =>
          Effect.succeed(
            reviews++ === 0
              ? { ...unhappy, result: "Not yet" }
              : { verdict: "approved" as const, result: "Good" },
          ),
      };
      const run = yield* makeRun(steps, answers, loops);
      const given = {
        stepId: "build",
        changes: [{ part: "handOff", stepId: "plan", text: "My own plan" }],
      } as const;
      yield* Effect.gen(function* () {
        yield* (yield* DrawingRuns).start({ ...run.input, reused, given });
        yield* run.until("finished");
      }).pipe(Effect.provide(run.layer));
      const [first, second] = run.told
        .filter(({ title }) => title === "build")
        .map(({ brief }) => brief);
      expect(first).toContain("My own plan");
      expect(first).not.toContain("The old plan");
      expect(second).toContain("The new plan");
      expect(second).not.toContain("My own plan");
      expect(second).not.toContain("The person changed what this step handed on");
    }),
  ),
);
