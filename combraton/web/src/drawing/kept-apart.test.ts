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

const apart = (cards: Readonly<Record<string, Box>>, ...moved: string[]) =>
  Object.fromEntries(keptApart(new Map(Object.entries(cards)), new Set(moved)));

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
    expect(extra).toEqual({ left: 60, right: 324, top: 556, bottom: 616 });
    expect(others).toEqual(rows);
  });

  it("move aside where that is nearer", () => {
    expect(apart({ ...rows, extra: box(250, 200) }, "extra")).toMatchObject({
      extra: { left: 280, top: 200 },
    });
    expect(apart({ ...rows, extra: box(-240, 200) }, "extra")).toMatchObject({
      extra: { left: -280, top: 200 },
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
});
