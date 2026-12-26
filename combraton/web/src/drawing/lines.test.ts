// The lines of many drawings made at random: none runs behind a card, and no two loops are one line.
import { expect, it } from "@effect/vitest";

import { pickupWorkflow } from "../../examples/pickup.ts";
import { chance } from "../edit/drawing-chance-testkit.ts";
import { cardsUnder, pointsOn, randomDrawing } from "./drawings-testkit.ts";
import { type Layout, layoutOf } from "./places.ts";
import { pathsLayout } from "./paths-layout.ts";

const next = chance(1);
const drawings = Array.from({ length: 600 }, () => randomDrawing(pickupWorkflow, next));
const layouts = drawings.flatMap(({ workflow, shared, heights, text }): readonly Layout[] => {
  const highOf = (id: string) => heights.get(id) ?? heights.get(`first:${id}`) ?? 74 * text;
  const alone = new Map(workflow.steps.map(({ id }) => [id, highOf(id)]));
  const both = pathsLayout({ first: workflow, second: workflow }, shared, heights, text);
  return [both, layoutOf(workflow, alone, text)];
});

const nameOf = ({ loop }: Layout["loops"][number]) => `${loop.from} to ${loop.backTo}`;

it("are different drawings", () => {
  const written = drawings.map(({ workflow, shared, heights }) =>
    JSON.stringify([workflow.steps, workflow.loops, [...shared], [...heights]]),
  );
  expect(new Set(written).size).toBeGreaterThan(570);
});

it("lead no line behind a card", () => {
  const behind = layouts.flatMap(({ cards, arrows, loops }, index) =>
    [
      ...arrows.map(({ from, to, path }) => ({ name: `${from} to ${to}`, path })),
      ...loops.map((line) => ({ name: nameOf(line), path: line.path })),
    ].flatMap(({ name, path }) => {
      const under = cardsUnder(path, cards);
      return under.length > 0 ? [`${index}: ${name} behind ${under.join()}`] : [];
    }),
  );
  expect(behind).toEqual([]);
});

it("lay no two loops on each other", () => {
  const onEachOther = layouts.flatMap(({ loops }, index) => {
    const lines = loops.map((loop) => ({ name: nameOf(loop), points: pointsOn(loop.path) }));
    return lines.flatMap((one, place) =>
      lines.slice(place + 1).flatMap((other) => {
        const near = one.points.filter(({ x, y }) =>
          other.points.some((point) => Math.hypot(point.x - x, point.y - y) < 2.5),
        );
        return near.length > one.points.length * 0.3
          ? [`${index}: ${one.name}, ${other.name}`]
          : [];
      }),
    );
  });
  expect(onEachOther).toEqual([]);
});
