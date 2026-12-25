import type { RunView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { works } from "../../examples/works.ts";
import type { Box, Point } from "./geometry.ts";
import { layoutOf } from "./places.ts";
import { type PathsLayout, pathsLayout } from "./paths-layout.ts";
import { askedKey, cardKey, joined, sharedSteps } from "./two-paths.ts";

const runsOf = (name: string): readonly [RunView, RunView] => {
  const [first, second] = works.get(name)?.runs ?? [];
  if (!first || !second) throw new Error(`There is no example "${name}" with two paths.`);
  return [first, second];
};
const drawn = (name: string, heights: ReadonlyMap<string, number> = new Map()) => {
  const [first, second] = runsOf(name);
  const shared = sharedSteps(first, second);
  const drawings = { first: first.workflow, second: second.workflow };
  return { first, second, shared, drawings, layout: pathsLayout(drawings, shared, heights) };
};
const touch = (one: Box, other: Box) =>
  one.left < other.right &&
  one.right > other.left &&
  one.top < other.bottom &&
  one.bottom > other.top;
const boxesOf = ({ cards, asked }: PathsLayout) => [...cards.values(), ...(asked ? [asked] : [])];

const examples = [
  "two-paths",
  "still-running",
  "one-failed",
  "paths-designed",
  "paths-other-drawing",
  "paths-both-work",
  "paths-question",
  "paths-review-again",
  "paths-from-start",
  "paths-shared-check",
];

// Points on a line that is written with M, C, V, H and Q.
function pointsOn(path: string): readonly Point[] {
  let at: Point = { x: 0, y: 0 };
  return [...path.matchAll(/([MCVHQ])([^MCVHQ]*)/g)].flatMap(([, kind, words = ""]) => {
    const numbers = (words.match(/-?[\d.]+/g) ?? []).map(Number);
    const start = at;
    const [one = 0, two = 0] = numbers.slice(-2);
    at =
      kind === "V"
        ? { x: at.x, y: two || one }
        : kind === "H"
          ? { x: two || one, y: at.y }
          : { x: one, y: two };
    if (kind === "M") return [at];
    const pulls = [start.x, start.y, ...(kind === "C" || kind === "Q" ? numbers : [at.x, at.y])];
    const on = (part: number, axis: 0 | 1) => {
      let line = pulls.filter((_, index) => index % 2 === axis);
      while (line.length > 1)
        line = line.slice(1).map((next, index) => (line[index] ?? 0) * (1 - part) + next * part);
      return line[0] ?? 0;
    };
    return Array.from({ length: 41 }, (_, index) => ({
      x: on(index / 40, 0),
      y: on(index / 40, 1),
    }));
  });
}

// The cards that lie over a line.
const cardsOver = (path: string, { cards }: PathsLayout) =>
  [...cards]
    .filter(([, { left, right, top, bottom }]) =>
      pointsOn(path).some(({ x, y }) => x > left && x < right && y > top + 1 && y < bottom - 1),
    )
    .map(([key]) => key);

describe.each(examples)("two paths on one drawing: %s", (name) => {
  const { first, second, shared, layout, drawings } = drawn(name);
  const boxes = boxesOf(layout);

  it("has each shared step once, and every other step on its own path", () => {
    const own = (run: RunView) =>
      run.workflow.steps.filter(({ id }) => !shared.has(id)).map(({ id }) => cardKey(run.path, id));
    const keys = [...shared, ...own(first), ...own(second)];
    expect([...layout.cards.keys()].toSorted()).toEqual(keys.toSorted());
    expect(layout.rows.flat().toSorted()).toEqual(keys.toSorted());
    expect(
      joined(drawings, shared)
        .steps.map(({ id }) => id)
        .toSorted(),
    ).toEqual(keys.toSorted());
  });

  it("puts no card on another, and keeps all of them inside its size", () => {
    for (const one of boxes) {
      expect(boxes.filter((other) => other !== one && touch(one, other))).toEqual([]);
      expect(Math.min(one.left, one.top)).toBeGreaterThanOrEqual(0);
      expect(one.right).toBeLessThanOrEqual(layout.width);
      expect(one.bottom).toBeLessThanOrEqual(layout.height);
    }
  });

  it("leads no loop behind a card", () => {
    for (const { loop, path } of layout.loops) {
      expect(cardsOver(path, layout), `${loop.from} to ${loop.backTo}`).toEqual([]);
    }
  });

  it("keeps the first path to the left of the new one, below what they share", () => {
    const side = (path: "first" | "second") =>
      [...layout.cards].filter(([key]) => key.startsWith(`${path}:`)).map(([, box]) => box);
    const right = Math.max(...side("first").map((box) => box.right));
    const left = Math.min(...side("second").map((box) => box.left));
    expect(right).toBeLessThan(left);
    expect(right).toBeLessThan(layout.heads.second.x);
    const above = [...shared].map((id) => layout.cards.get(id)?.bottom ?? 0);
    const low = Math.max(layout.asked?.bottom ?? 0, ...above);
    for (const { top } of [...side("first"), ...side("second")]) {
      expect(top).toBeGreaterThan(layout.heads.first.y);
      expect(layout.heads.first.y).toBeGreaterThan(low);
    }
  });

  it("has every arrow and loop of both drawings", () => {
    const ends = layout.arrows.map(({ from, to }) => `${from} ${to}`);
    expect(new Set(ends).size).toBe(ends.length);
    for (const run of [first, second]) {
      const key = (id: string) => cardKey(shared.has(id) ? "both" : run.path, id);
      for (const { id, after } of run.workflow.steps) {
        for (const from of after) expect(ends).toContain(`${key(from)} ${key(id)}`);
      }
      const loops = layout.loops.map(({ loop }) => `${loop.from} ${loop.backTo}`);
      for (const { from, backTo } of run.workflow.loops) {
        expect(loops).toContain(`${key(from)} ${key(backTo)}`);
      }
    }
  });
});

describe("the places of two paths", () => {
  it("lead no arrow over the corner of a high card in the row that it starts in", () => {
    const [{ workflow }] = runsOf("two-paths");
    const [like] = workflow.steps;
    const waits = {
      s0: [],
      s1: ["s0"],
      s2: ["s0"],
      s3: ["s0", "s1"],
      s4: ["s1", "s2"],
      s5: ["s3"],
    };
    const steps = Object.entries(waits).map(([id, after]) => ({ ...like!, id, after }));
    const loops = [
      { from: "s5", backTo: "s3", max: 2 },
      { from: "s1", backTo: "s0", max: 2 },
    ];
    const drawing = { ...workflow, steps, loops };
    const shared = new Set(["s0", "s1", "s2", "s3"]);
    const high = { s0: 200, s1: 168, s2: 232, s3: 218, "second:s4": 112, "second:s5": 494 };
    const heights = new Map(Object.entries(high));
    const layout = pathsLayout({ first: drawing, second: drawing }, shared, heights, 2);
    for (const { from, to, path } of layout.arrows) {
      expect(cardsOver(path, layout), `${from} to ${to}`).toEqual([]);
    }
  });

  it("set the same step of both at the same height, also when one card is higher", () => {
    const high = new Map([[cardKey("second", "build"), 180]]);
    const { layout } = drawn("two-paths", high);
    const top = (path: "first" | "second", id: string) => layout.cards.get(cardKey(path, id))?.top;
    for (const id of ["build", "review", "tests"]) expect(top("first", id)).toBe(top("second", id));
    const usual = drawn("two-paths").layout.cards.get(cardKey("first", "review"))?.top ?? 0;
    expect(top("first", "review")).toBe(usual + 180 - 56);
  });

  it("show what was asked where the paths part before any step, with a line to each", () => {
    const { layout } = drawn("paths-from-start");
    expect(layout.asked).not.toBeNull();
    expect(layout.arrows.map(({ from, to }) => [from, to])).toEqual([
      [askedKey, "first:fix"],
      [askedKey, "second:fix"],
    ]);
    expect(drawn("two-paths").layout.asked).toBeNull();
  });

  it("send a loop back to a shared step around the outside of its own path", () => {
    const { layout } = drawn("paths-review-again");
    const sides = layout.loops
      .filter(({ loop }) => loop.from.endsWith(":review"))
      .map(({ loop, side }) => [loop.from, side]);
    expect(sides).toEqual([
      ["first:review", "left"],
      ["second:review", "right"],
    ]);
  });

  it("grow with the text of the person, and still keep clear of each other", () => {
    for (const name of examples) {
      const { drawings, shared, layout: usual } = drawn(name);
      const large = pathsLayout(drawings, shared, new Map(), 2);
      for (const [key, box] of large.cards) {
        const small = usual.cards.get(key);
        expect(box.right - box.left).toBe(2 * ((small?.right ?? 0) - (small?.left ?? 0)));
      }
      const boxes = boxesOf(large);
      for (const one of boxes)
        expect(boxes.filter((other) => other !== one && touch(one, other))).toEqual([]);
    }
  });

  it("need little more room than two drawings of cards beside each other", () => {
    for (const name of ["two-paths", "paths-designed"]) {
      const { drawings, layout } = drawn(name);
      const alone = layoutOf(drawings.first, new Map());
      expect(layout.width).toBeLessThan(2 * alone.width);
    }
  });
});
