import { describe, expect, it } from "@effect/vitest";

import { arrowOf, type Box, innermost, loopLineOf } from "./geometry.ts";

const box = (left: number, top: number): Box => ({
  left,
  top,
  right: left + 100,
  bottom: top + 50,
});

describe("an arrow", () => {
  const [from, to] = [box(0, 0), box(200, 100)];

  it("leaves in the middle below and arrives in the middle above", () => {
    const line = arrowOf(from, to, [from, to]);
    expect(line.path).toBe("M 50 50 C 50 78, 250 73, 250 100");
    expect(line.words).toEqual({ x: 150, y: 75 });
  });

  it("goes around a card that stands in its way, on the nearer side", () => {
    const [start, end] = [box(0, 0), box(0, 300)];
    const between = box(20, 150);
    const line = arrowOf(start, end, [start, end, between]);
    expect(line.path).toContain("7 150 V 200 C");
    expect(arrowOf(start, end, [start, end, box(300, 150)]).path).not.toContain("V");
  });
});

describe("an arrow beside a high card", () => {
  // Three steps start together, and the middle one is high, because it asks something.
  const [left, high, right] = [box(0, 0), { ...box(126, 0), bottom: 110 }, box(252, 0)];
  const later = box(126, 140);

  it("comes down between the cards, and is a line that can be drawn", () => {
    for (const from of [left, right]) {
      const line = arrowOf(from, later, [left, high, right, later]);
      expect(line.path).not.toMatch(/NaN|Infinity/);
      expect(Number.isFinite(line.words.x) && Number.isFinite(line.words.y)).toBe(true);
    }
    expect(arrowOf(left, later, [left, high, right, later]).path).toContain("113 74 V 110 C");
  });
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

  it("is not there when one of its steps is not", () => {
    expect(loopLineOf(loop, new Map([["build", build]]), innermost)).toBeNull();
  });
});
