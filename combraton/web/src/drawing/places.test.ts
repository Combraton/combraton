import type { Workflow } from "@combraton/drawing";
import { describe, expect, it } from "@effect/vitest";

import { works } from "../../examples/works.ts";
import { type Box, cardWidth } from "./geometry.ts";
import { columnsOf, layoutOf } from "./places.ts";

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
    const layout = layoutOf(workflow, new Map(), 1, places);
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

describe("text of twice the usual size", () => {
  it("makes the cards and their columns twice as wide", () => {
    const widthOf = (text: number) => {
      const read = layoutOf(drawingOf("draft"), new Map(), text).cards.get("read");
      return read ? read.right - read.left : 0;
    };
    expect(widthOf(2)).toBe(2 * widthOf(1));
    const { cards } = layoutOf(drawingOf("draft"), new Map(), 2);
    const [read, errors] = [cards.get("read"), cards.get("errors")];
    expect(read && errors && read.right < errors.left).toBe(true);
  });
});

describe("the words of many loops", () => {
  it("stand below each other, inside the drawing", () => {
    const draft = drawingOf("draft");
    const checks = ["a", "b", "c", "d", "e"].map((id) => ({
      id,
      kind: "check" as const,
      name: id,
      command: "npm test",
      after: ["build"],
    }));
    const steps = [...draft.steps.filter(({ id }) => id === "build"), ...checks].map((step) =>
      step.id === "build" ? { ...step, after: [] } : step,
    );
    const loops = checks.map(({ id }) => ({ from: id, backTo: "build", max: 2 }));
    const { loops: lines, height } = layoutOf({ ...draft, steps, loops }, new Map());
    const right = lines.filter(({ side }) => side === "right").map(({ words }) => words.y);
    for (const [index, y] of right.entries()) {
      expect(y - (right[index - 1] ?? Number.NEGATIVE_INFINITY)).toBeGreaterThanOrEqual(74);
      expect(y).toBeLessThan(height);
    }
  });
});

describe("the line of a loop", () => {
  it("does not pass behind the words of a loop, also when a card was put aside", () => {
    const workflow = drawingOf("edit");
    const [target] = workflow.loops.map(({ backTo }) => backTo);
    for (const x of [0, 150, 310, 700]) {
      const { loops } = layoutOf(workflow, new Map(), 1, new Map([[target ?? "", { x, y: 0 }]]));
      expect(loops.length).toBeGreaterThan(0);
      const right = loops.filter(({ side }) => side === "right");
      const words = Math.min(...right.map((line) => line.words.x));
      for (const { path } of right) {
        const numbers = [...path.matchAll(/-?\d+/g)].map(Number);
        const [a = 0, , b = 0, , c = 0, , d = 0] = numbers;
        const reached = Array.from({ length: 101 }, (_, at) => {
          const [to, from] = [at / 100, 1 - at / 100];
          return a * from ** 3 + 3 * b * from ** 2 * to + 3 * c * from * to ** 2 + d * to ** 3;
        });
        expect(Math.max(...reached)).toBeLessThan(words);
      }
    }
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
