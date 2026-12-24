import type { LoopView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { twoChecks } from "../../examples/pickup.ts";
import { runAt, step } from "../../examples/story.ts";
import { LoopNotes } from "./loop-notes.tsx";

const loop = (from: string, round: number): LoopView => ({
  from,
  backTo: "build",
  round,
  rounds: 3,
});

// The lines beside two checks that stand next to each other.
const lines = (rounds: readonly [number, number] | null) => {
  const [tests, lint] = rounds ?? [1, 1];
  const loops = [loop("tests", tests), loop("lint", lint)];
  const run = rounds && { ...runAt("Checking.", [step("build", "done")]), loops };
  return renderToStaticMarkup(<LoopNotes workflow={twoChecks} run={run} ids={["tests", "lint"]} />)
    .split(/<[^>]*>/)
    .filter((words) => words !== "");
};

describe("the words beside two checks in one row", () => {
  it("stand there once", () => {
    expect(lines(null)).toEqual(["Goes back if the check fails.", "Up to 3 rounds"]);
    expect(lines([2, 2])).toEqual(["Goes back if the check fails.", "Round 2 of 3"]);
  });

  it("say which check is in which round when they differ", () => {
    expect(lines([2, 1])).toEqual([
      "Goes back if the check fails.",
      "Notification tests: Round 2 of 3",
      "Style check: Round 1 of 3",
    ]);
  });
});
