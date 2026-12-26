import { describe, expect, it } from "@effect/vitest";

import type { Box } from "./geometry.ts";
import { keptApart } from "./kept-apart.ts";

const box = (left: number, top: number, height = 80): Box => ({
  left,
  top,
  right: left + 264,
  bottom: top + height,
});
const rows = { plan: box(0, 0), window: box(0, 120, 300), build: box(0, 460) };

type Cards = Readonly<Record<string, Box>>;
// `before` are the cards at their usual heights, as the person saw them when they moved one.
const apartSince = (before: Cards, cards: Cards, ...moved: string[]) =>
  Object.fromEntries(
    keptApart({
      cards: new Map(Object.entries(cards)),
      usual: new Map(Object.entries(before)),
      moved: new Set(moved),
      air: 40,
    }),
  );
const apart = (cards: Cards, ...moved: string[]) => apartSince(cards, cards, ...moved);

const overlaps = (one: Box, other: Box) =>
  one.left < other.right &&
  other.left < one.right &&
  one.top < other.bottom &&
  other.top < one.bottom;

describe("the cards of a run", () => {
  it("stay where they are while none lies over another", () => {
    const cards = { ...rows, extra: box(300, 130) };
    expect(apart(cards, "extra")).toEqual(cards);
  });

  it("move down under a card that they would hide", () => {
    const { extra, ...others } = apart({ ...rows, extra: box(60, 340, 60) }, "extra");
    // Between the question and the step after it there is not enough room, so it goes below both.
    expect(extra).toEqual({ left: 60, right: 324, top: 580, bottom: 640 });
    expect(others).toEqual(rows);
  });

  it("move aside where that is nearer", () => {
    expect(apart({ ...rows, extra: box(250, 200) }, "extra")).toMatchObject({
      extra: { left: 304, top: 200 },
    });
    expect(apart({ ...rows, extra: box(-240, 200) }, "extra")).toMatchObject({
      extra: { left: -304, top: 200 },
    });
  });

  it("do not hide each other either, however many were put on one spot", () => {
    const many = Object.fromEntries(
      Array.from({ length: 12 }, (_, at) => [`extra${at}`, box(20 + at, 100 + at, 60 + at * 9)]),
    );
    const all = Object.values(apart({ ...rows, ...many }, ...Object.keys(many)));
    const hidden = all.flatMap((one, at) =>
      all.slice(at + 1).filter((other) => overlaps(one, other)),
    );
    expect(hidden).toEqual([]);
  });

  it("stay below a card that grows, and never jump aside or up", () => {
    const before = { window: box(0, 120), extra: box(100, 240) };
    let last = 240;
    for (let height = 80; height <= 400; height += 5) {
      const { extra } = apartSince(before, { ...before, window: box(0, 120, height) }, "extra");
      expect(extra?.left).toBe(100);
      expect(extra?.top).toBeGreaterThanOrEqual(last);
      last = extra?.top ?? 0;
    }
    expect(last).toBe(120 + 400 + 40);
  });

  it("stay below a card of the rows that is pushed down past their place", () => {
    const before = { plan: box(0, 0), build: box(0, 120), extra: box(60, 250) };
    const after = { plan: box(0, 0, 500), build: box(0, 540), extra: box(60, 250) };
    expect(apartSince(before, after, "extra").extra?.top).toBe(540 + 80 + 40);
  });

  it("stay on the side they went to while a card beside them grows", () => {
    const before = { ...rows, window: box(0, 120), build: box(0, 240), extra: box(200, 150) };
    for (const height of [80, 200, 400]) {
      const after = { ...before, window: box(0, 120, height), build: box(0, 160 + height) };
      expect(apartSince(before, after, "extra").extra).toEqual(box(304, 150));
    }
    // The question has moved down past it, and it does not jump back.
    const gone = { ...before, plan: box(0, 0, 100), window: box(0, 300), build: box(0, 420) };
    expect(apartSince(before, gone, "extra").extra).toEqual(box(304, 150));
  });
});
