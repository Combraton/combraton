import { describe, expect, it } from "vite-plus/test";

import type { Box } from "./geometry.ts";
import { boxAround, boxOfMost, hidesOne, inSight, isLarger, seenWords } from "./in-sight.ts";

const box = (left: number, top: number): Box => ({
  left,
  right: left + 264,
  top,
  bottom: top + 74,
});

/** One card under the other, but for the second row, which has two. */
const order = Array.from({ length: 20 }, (_, index) => `step${index + 1}`);
const cards = new Map(
  order.map((id, index) => {
    const row = index < 2 ? index : index - 1;
    return [id, box(index === 1 ? 0 : index === 2 ? 294 : 147, row * 108)];
  }),
);
const drawing = { order, cards };
const part = (top: number, bottom: number, left = 0, right = 558) => ({ top, bottom, left, right });

describe("a drawing larger than its place", () => {
  it("is one of which a card is always out of sight", () => {
    expect(isLarger(drawing, 0.85, { width: 900, height: 700 })).toBe(true);
    expect(isLarger(drawing, 0.3, { width: 900, height: 700 })).toBe(false);
    // Here the middle of the last card is just in sight.
    expect(isLarger(drawing, 1, { width: 900, height: 18 * 108 + 37 })).toBe(false);
    expect(isLarger(drawing, 1, { width: 900, height: 18 * 108 + 36 })).toBe(true);
  });

  it("can have room for all its cards, and hide one where it stands now", () => {
    const all = part(0, 2100);
    expect(hidesOne(drawing, all)).toBe(false);
    // The third card has its middle at 426.
    expect(hidesOne(drawing, { ...all, left: -140, right: 420 })).toBe(true);
    expect(isLarger(drawing, 1, { width: 560, height: 2100 })).toBe(false);
  });

  it("can also be too wide", () => {
    expect(isLarger(drawing, 0.3, { width: 80, height: 700 })).toBe(true);
  });

  it("is never one card", () => {
    const one = { order: ["a"], cards: new Map([["a", box(0, 0)]]) };
    expect(isLarger(one, 1.6, { width: 100, height: 40 })).toBe(false);
  });
});

describe("what is in sight", () => {
  it("counts the others by where they are, the nearest first", () => {
    const { seen, hidden } = inSight(drawing, part(8 * 108, 14 * 108));
    expect(seenWords(seen, 20)).toBe("steps 10 to 15 of 20");
    expect(hidden.above).toHaveLength(9);
    expect(hidden.above[0]).toBe("step9");
    expect(hidden.below).toEqual(["step16", "step17", "step18", "step19", "step20"]);
  });

  it("knows what is beside", () => {
    const { seen, hidden } = inSight(drawing, part(0, 200, 0, 300));
    expect(hidden.right).toEqual(["step3"]);
    expect(hidden.left).toEqual([]);
    expect(seenWords(seen, 20)).toBe("steps 1 and 2 of 20");
  });

  it("says it in words that are true", () => {
    expect(seenWords([], 20)).toBe("none of the 20 steps");
    expect(seenWords([4], 20)).toBe("step 4 of 20");
    expect(seenWords([1, 2, 4], 20)).toBe("3 of 20 steps");
    expect(seenWords([1, 2, 3], 3)).toBe("all 3 steps");
  });

  it("counts cards where two paths stand side by side, for no step has one number there", () => {
    const says = (seen: readonly number[]) => seenWords(seen, 10, "card");
    expect(says([1, 2, 3, 4])).toBe("4 of 10 cards");
    expect(says([4])).toBe("1 of 10 cards");
    expect(says([])).toBe("none of the 10 cards");
    expect(seenWords([1, 2, 3], 3, "card")).toBe("all 3 cards");
  });
});

describe("the cards to show together", () => {
  it("are as many as there is room for", () => {
    const both = ["step2", "step3"];
    expect(boxOfMost(cards, both, { width: 600, height: 300 })).toEqual(boxAround(cards, both));
    expect(boxOfMost(cards, both, { width: 500, height: 300 })).toEqual(cards.get("step2"));
    expect(boxOfMost(cards, [], { width: 500, height: 300 })).toBeNull();
    // One card is shown however small the place is.
    expect(boxOfMost(cards, ["step9"], { width: 10, height: 10 })).toEqual(cards.get("step9"));
  });
});
