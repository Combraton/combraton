import type { RunView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { works } from "../../examples/works.ts";
import type { Box } from "./geometry.ts";
import { layoutOf } from "./places.ts";
import {
  askedKey,
  cardKey,
  joined,
  type PathsLayout,
  pathsLayout,
  sharedSteps,
} from "./two-paths.ts";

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
];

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

describe("the steps that two paths share", () => {
  const ids = (first: RunView, second: RunView) => [...sharedSteps(first, second)];
  const [first, second] = runsOf("two-paths");
  const change = (run: RunView, stepId: string, view: object): RunView => ({
    ...run,
    steps: run.steps.map((one) => (one.stepId === stepId ? { ...one, ...view } : one)),
  });

  it("are those that the second path took over, whatever their names are", () => {
    expect(ids(first, second)).toEqual(["read", "errors", "plan", "window"]);
    expect(ids(...runsOf("paths-from-start"))).toEqual([]);
  });

  it("are no longer shared once a path does one of them again, nor what comes after it", () => {
    expect(ids(first, change(second, "plan", { reused: false }))).toEqual(["read", "errors"]);
    expect(ids(change(first, "plan", { state: "working" }), second)).toEqual(["read", "errors"]);
    const later = { startedAt: "2026-12-24T11:30:00.000Z" };
    expect(ids(change(first, "window", later), second)).toEqual(["read", "errors", "plan"]);
  });

  it("hold the chat that a piece of work began in, which has no times", () => {
    const chat = { startedAt: null, endedAt: null, reused: true };
    expect(ids(change(first, "read", chat), second)).toContain("read");
  });
});

describe("the places of two paths", () => {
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

  it("need little more room than two drawings of cards beside each other", () => {
    expect(drawn("two-paths").layout.width).toBeLessThan(700);
    const alone = layoutOf(drawn("paths-designed").drawings.first, new Map());
    expect(drawn("paths-designed").layout.width).toBeLessThan(2 * alone.width);
  });
});
