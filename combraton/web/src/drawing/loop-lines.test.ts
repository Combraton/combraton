import { describe, expect, it } from "@effect/vitest";

import { cardsUnder } from "./drawings-testkit.ts";
import type { Box } from "./geometry.ts";
import { innermost, loopLineOf } from "./loop-lines.ts";

const box = (left: number, top: number): Box => ({
  left,
  top,
  right: left + 100,
  bottom: top + 50,
});

describe("the line of a loop", () => {
  const loop = { from: "review", backTo: "build", max: 2 };
  const [build, review] = [box(0, 0), box(0, 100)];
  const lineOf = (more: Readonly<Record<string, Box>>, lane = 0) =>
    loopLineOf(loop, new Map(Object.entries({ build, review, ...more })), { out: lane, below: 0 });

  it("swings out to the right and comes back with a head", () => {
    const line = lineOf({});
    expect(line?.side).toBe("right");
    expect(line?.path).toMatch(/^M 100 125 C 157 125, 157 25, 108 25$/);
    expect(line?.head).toBe("M 114 20 L 107 25 L 114 30");
    expect(line?.words).toEqual({ x: 157, y: 75 });
  });

  it("goes to the left where only the right has a card beside it", () => {
    expect(lineOf({ docs: box(130, 100) })?.side).toBe("left");
    expect(lineOf({ docs: box(130, 100), more: box(-130, 100) })?.side).toBe("right");
  });

  it("lies outside the loop that is shorter", () => {
    expect(lineOf({}, 1)?.words.x).toBeGreaterThan(lineOf({}, 0)?.words.x ?? 0);
  });

  it("is a whole line when a person put the review above or beside the work", () => {
    for (const review of [box(0, -300), box(-400, 0), box(400, 20)]) {
      const line = loopLineOf(
        loop,
        new Map([["build", build] as const, ["review", review]]),
        innermost,
      );
      expect(`${line?.path} ${line?.words.x}`).not.toMatch(/NaN|Infinity/);
    }
  });

  it("keeps clear of both cards where a person put them beside each other", () => {
    for (const review of [box(400, 20), box(130, 0), box(130, -80), box(0, -300)]) {
      const cards = new Map([["build", build] as const, ["review", review]]);
      expect(cardsUnder(loopLineOf(loop, cards, innermost)?.path ?? "", cards)).toEqual([]);
    }
  });

  it("is not there when one of its steps is not", () => {
    expect(loopLineOf(loop, new Map([["build", build]]), innermost)).toBeNull();
  });
});
