import type { Workflow } from "@combraton/drawing";
import { describe, expect, it } from "@effect/vitest";

import { works } from "../../examples/works.ts";
import type { Box } from "./geometry.ts";
import { cardWidth, columnsOf, layoutOf } from "./places.ts";

const drawingOf = (name: string): Workflow => {
  const workflow = works.get(name)?.workflow;
  if (!workflow) throw new Error(`There is no example "${name}" with a drawing.`);
  return workflow;
};
const examples = ["draft", "eight-steps", "twelve-steps", "one-step", "two-checks", "cannot-run"];
const touch = (one: Box, other: Box) =>
  one.left < other.right &&
  one.right > other.left &&
  one.top < other.bottom &&
  one.bottom > other.top;

describe.each(examples)("the drawing %s", (name) => {
  const workflow = drawingOf(name);
  const layout = layoutOf(workflow, new Map());
  const cards = [...layout.cards.values()];

  it("has a place for every step, and no two cards touch", () => {
    expect([...layout.cards.keys()].toSorted()).toEqual(
      workflow.steps.map(({ id }) => id).toSorted(),
    );
    for (const one of cards) {
      expect(cards.filter((other) => other !== one && touch(one, other))).toEqual([]);
    }
  });

  it("keeps everything inside its own size", () => {
    for (const { left, top, right, bottom } of cards) {
      expect(left).toBeGreaterThanOrEqual(0);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(layout.width);
      expect(bottom).toBeLessThanOrEqual(layout.height);
    }
    for (const { words } of layout.loops) {
      expect(words.x).toBeGreaterThan(0);
      expect(words.x).toBeLessThan(layout.width);
    }
  });

  it("puts every step below all it waits for", () => {
    for (const { id, after } of workflow.steps) {
      for (const before of after) {
        const [above, below] = [layout.cards.get(before), layout.cards.get(id)];
        if (above && below) expect(above.bottom).toBeLessThan(below.top);
      }
    }
  });
});

describe("the columns", () => {
  it("put two side by side, and what waits for both in the middle", () => {
    const { rows, columns } = columnsOf(drawingOf("draft"));
    expect(rows[0]).toEqual(["read", "errors"]);
    expect([columns.get("read"), columns.get("errors"), columns.get("plan")]).toEqual([
      -0.5, 0.5, 0,
    ]);
  });
});

describe("the rows for the arrow keys", () => {
  it("are those of the drawing until a card is moved, and then what is seen", () => {
    const workflow = drawingOf("draft");
    const { rows } = columnsOf(workflow);
    expect(layoutOf(workflow, new Map()).rows).toEqual(rows);
    const places = new Map([["plan", { x: 500, y: -120 }]]);
    const layout = layoutOf(workflow, new Map(), places);
    expect(layout.rows[0]).toEqual(["read", "errors", "plan"]);
    expect(layout.order).toEqual(rows.flat());
  });
});

describe("a card that is higher than usual", () => {
  it("moves what is below it down, and nothing above it", () => {
    const usual = layoutOf(drawingOf("draft"), new Map()).cards;
    const higher = layoutOf(drawingOf("draft"), new Map([["plan", 174]])).cards;
    expect(higher.get("read")).toEqual(usual.get("read"));
    expect(higher.get("build")?.top).toBe((usual.get("build")?.top ?? 0) + 100);
    expect((higher.get("plan")?.right ?? 0) - (higher.get("plan")?.left ?? 0)).toBe(cardWidth);
  });
});

describe("the box of a loop", () => {
  it("is around the steps it repeats, and no other", () => {
    const { frames, cards } = layoutOf(drawingOf("draft"), new Map());
    expect(frames).toHaveLength(1);
    const [frame] = frames;
    const inside = [...cards].filter(([, card]) => frame && touch(card, frame.box));
    expect(inside.map(([id]) => id)).toEqual(["build", "review", "tests"]);
  });
});
