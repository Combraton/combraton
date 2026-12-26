import { describe, expect, it } from "@effect/vitest";

import { reader } from "../test/fixtures.ts";
import { stepsAfter, stepsBefore } from "./index.ts";

const steps = [
  reader("plan"),
  reader("left", ["plan"]),
  reader("right", ["plan"]),
  reader("both", ["left", "right"]),
];

describe("the order of the steps", () => {
  it("knows all that comes after a step, however far away and each once", () => {
    expect([...stepsAfter({ steps }, "plan")].toSorted()).toEqual(["both", "left", "right"]);
    expect([...stepsAfter({ steps }, "left")]).toEqual(["both"]);
    expect([...stepsAfter({ steps }, "both")]).toEqual([]);
  });

  it("is the same looked at from the other end", () => {
    const before = stepsBefore({ steps });
    for (const { id } of steps) {
      const after = stepsAfter({ steps }, id);
      expect(steps.filter((other) => before.get(other.id)?.has(id)).map((one) => one.id)).toEqual(
        steps.filter((other) => after.has(other.id)).map((one) => one.id),
      );
    }
  });

  it("ends in a circle, where a step comes after itself", () => {
    const circle = { steps: [reader("one", ["two"]), reader("two", ["one"])] };
    expect([...stepsAfter(circle, "one")].toSorted()).toEqual(["one", "two"]);
  });
});
