import { describe, expect, it } from "@effect/vitest";

import { type Box, loopPath } from "./geometry.ts";

const box = (left: number, top: number): Box => ({
  left,
  top,
  right: left + 100,
  bottom: top + 50,
});
const build = box(80, 0);
const left = box(0, 100);
const right = box(120, 100);
const all = [build, left, right];

describe("the arrow of a loop", () => {
  it("goes out at the side of its card when nothing stands there", () => {
    expect(loopPath(right, build, all, 0)).toBe("M 220 131 H 236 V 19 H 182");
  });

  it("goes below the card beside it, and not behind it", () => {
    expect(loopPath(left, build, all, 0)).toBe("M 76 150 V 158 H 236 V 19 H 182");
  });

  it("comes in from above when a card stands beside the one it goes back to", () => {
    const after = box(80, 200);
    expect(loopPath(after, left, [left, right, after], 0)).toBe("M 180 231 H 236 V 92 H 76 V 99");
  });

  it("minds only the cards of its own row", () => {
    expect(loopPath(left, build, [build, left, box(120, 200)], 0)).toBe(
      "M 100 131 H 236 V 19 H 182",
    );
  });
});
