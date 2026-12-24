// Two sides edit by chance, with fixed seeds, and everything there is to decide gets decided.
import { describe, expect, it } from "@effect/vitest";

import { bringTogether, type Drawing } from "./bring-together.ts";
import { agreedOn, copyPart, takenFrom } from "./clash.ts";
import { type Chance, chance, edit, loose } from "./drawing-chance-testkit.ts";
import { first } from "./drawing-store-testkit.ts";
import { removeStep, setLoop } from "./step-edits.ts";

const edited = (drawing: Drawing, pick: Chance) => {
  let now = drawing;
  for (let turn = 1 + pick(4); turn > 0; turn -= 1) now = edit(pick)(now);
  return now;
};

function story(seed: number) {
  const pick = chance(seed);
  let base = edited(edited(first, pick), pick);
  // Half of the time one side only takes steps out, under what the other works on.
  const theirs =
    pick(2) === 0
      ? edited(base, pick)
      : { ...base, workflow: removeStep(removeStep(base.workflow, "build"), "review") };
  let mine = edited(base, pick);
  const has = (id: string) => mine.workflow.steps.some((step) => step.id === id);
  if (pick(3) === 0 && has("proof") && has("build")) {
    mine = { ...mine, workflow: setLoop(mine.workflow, "proof", "build", 2) };
  }
  let merged = bringTogether(base, mine, theirs);
  for (let turn = 0; turn < 30; turn += 1) {
    mine = merged.drawing;
    expect(loose(mine), `seed ${seed}`).toEqual([]);
    base = agreedOn(base, theirs, merged.both);
    const clash = merged.both[pick(Math.max(1, merged.both.length))];
    if (!clash) return;
    base = copyPart(base, theirs, clash);
    // "Keep mine" and "Put it back" leave mine as it is.
    if (pick(2) === 0) mine = takenFrom(mine, theirs, clash);
    expect(loose(mine), `seed ${seed}`).toEqual([]);
    merged = bringTogether(base, mine, theirs);
  }
  expect(merged.both, `seed ${seed}`).toEqual([]);
}

describe("merges by chance", () => {
  it("never leave an arrow or a loop to a step that is gone, however one decides", () => {
    for (let seed = 1; seed <= 1500; seed += 1) story(seed);
  });
});
