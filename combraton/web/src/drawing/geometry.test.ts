import { describe, expect, it } from "@effect/vitest";

import { arrowOf, type Box } from "./geometry.ts";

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

describe("an arrow between cards that a person has moved", () => {
  const from = box(0, 0);

  it("goes from side to side at the same height, with a head that shows which way", () => {
    const right = arrowOf(from, box(200, 0), []);
    expect(right.path).toBe("M 100 25 C 150 25, 150 25, 199 25");
    expect(right.head).toBe("M 192 20 L 199 25 L 192 30");
    const left = arrowOf(from, box(-200, 0), []);
    expect(left.path).toBe("M 0 25 C -50 25, -50 25, -99 25");
    expect(left.head).toBe("M -92 20 L -99 25 L -92 30");
  });

  it("goes down and into the side of a card that is half beside and half below", () => {
    const line = arrowOf(from, box(95, 45), []);
    expect(line.path).toBe("M 50 50 C 50 70, 50 70, 94 70");
    expect(line.head).toBe("M 87 65 L 94 70 L 87 75");
  });

  it("swings out on the left when the card that waits stands right above", () => {
    const line = arrowOf(from, box(0, -200), []);
    expect(line.path).toBe("M 0 25 C -56 25, -56 -175, -1 -175");
    expect(line.head).toBe("M -8 -180 L -1 -175 L -8 -170");
  });

  it("needs no head when it runs down", () => {
    expect(arrowOf(from, box(0, 58), []).head).toBeUndefined();
  });

  it("never runs back up to go below a card that reaches down beside it", () => {
    const high = { ...box(110, 0), bottom: 400 };
    const line = arrowOf(from, box(60, 100), [from, box(60, 100), high]);
    expect(line.path).not.toMatch(/ V (1[0-9]{2}|[2-9][0-9]{2})/);
  });

  it("is a whole line, whatever stands in its way", () => {
    for (const top of [-20, 20, 60, 130, 170, 260]) {
      const line = arrowOf(from, box(0, 200), [box(0, top)]);
      expect(line.path).not.toMatch(/NaN|Infinity/);
    }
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
