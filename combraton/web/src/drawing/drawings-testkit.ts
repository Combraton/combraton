// For tests of where the lines of a drawing run: points on them, and drawings made at random.
import { MOST_STEPS, type Step, type Workflow } from "@combraton/drawing";

import type { Chance } from "../edit/drawing-chance-testkit.ts";
import type { Box, Point } from "./geometry.ts";

/** Points on a line that is written with M, C, V, H and Q, close to each other. */
export function pointsOn(path: string): readonly Point[] {
  let at: Point = { x: 0, y: 0 };
  return [...path.matchAll(/([MCVHQ])([^MCVHQ]*)/g)].flatMap(([, kind, words = ""]) => {
    const numbers = (words.match(/-?[\d.]+/g) ?? []).map(Number);
    const start = at;
    const [one = 0, two = 0] = numbers.slice(-2);
    if (kind === "V") at = { x: start.x, y: one };
    else if (kind === "H") at = { x: one, y: start.y };
    else at = { x: one, y: two };
    if (kind === "M") return [at];
    const pulls = [start.x, start.y, ...(kind === "C" || kind === "Q" ? numbers : [at.x, at.y])];
    const on = (part: number, axis: 0 | 1) => {
      let line = pulls.filter((_, index) => index % 2 === axis);
      while (line.length > 1)
        line = line.slice(1).map((next, index) => (line[index] ?? 0) * (1 - part) + next * part);
      return line[0] ?? 0;
    };
    return Array.from({ length: 61 }, (_, index) => ({
      x: on(index / 60, 0),
      y: on(index / 60, 1),
    }));
  });
}

/** The cards that lie over a line by more than a pixel. */
export function cardsUnder(path: string, cards: ReadonlyMap<string, Box>): readonly string[] {
  const points = pointsOn(path);
  return [...cards]
    .filter(([, { left, right, top, bottom }]) =>
      points.some(({ x, y }) => x > left + 1 && x < right - 1 && y > top + 1 && y < bottom - 1),
    )
    .map(([key]) => key);
}

/** Two paths with the same drawing: which steps they share, and how high each card is. */
export interface RandomDrawing {
  readonly workflow: Workflow;
  readonly shared: ReadonlySet<string>;
  readonly heights: ReadonlyMap<string, number>;
  readonly text: number;
}

/** A drawing of 2 to 20 steps with up to two loops, high cards, and now and then large text. */
export function randomDrawing(like: Workflow, next: Chance): RandomDrawing {
  const [step] = like.steps;
  if (!step) throw new Error("The drawing to start from has no step.");
  const steps = Array.from({ length: 2 + next(MOST_STEPS - 1) }, (_, index): Step => {
    const before = () => `s${Math.max(0, index - 1 - next(3))}`;
    const after = index === 0 ? [] : next(100) < 35 ? [before(), before()] : [before()];
    return { ...step, id: `s${index}`, name: `S${index}`, after: [...new Set(after)] };
  });
  const allBefore = (id: string): readonly string[] =>
    (steps.find((one) => one.id === id)?.after ?? []).flatMap((one) => [one, ...allBefore(one)]);
  const loops = new Map<string, Workflow["loops"][number]>();
  for (const from of [`s${next(steps.length)}`, `s${next(steps.length)}`]) {
    const targets = [...new Set(allBefore(from))];
    const backTo = targets[next(targets.length)];
    if (backTo && next(100) < 60) loops.set(`${from} ${backTo}`, { from, backTo, max: 2 });
  }
  const count = next(steps.length);
  const shared = new Set<string>();
  for (const { id, after } of steps)
    if (shared.size < count && after.every((one) => shared.has(one))) shared.add(id);
  const text = next(100) < 20 ? 2 : 1;
  const heights = new Map<string, number>();
  for (const { id } of steps) {
    if (shared.has(id)) heights.set(id, (74 + next(60)) * text);
    else
      for (const path of ["first", "second"])
        if (next(100) < 50)
          heights.set(`${path}:${id}`, (56 + (next(100) < 30 ? next(220) : 0)) * text);
  }
  return { workflow: { ...like, steps, loops: [...loops.values()] }, shared, heights, text };
}
