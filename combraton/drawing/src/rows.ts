import type * as Written from "./workflow.ts";

type Step = Pick<Written.Step, "id" | "after">;
type Loop = Pick<Written.Loop, "from" | "backTo">;

/** The arrows of a drawing, without what its cards say. */
export interface Shape {
  readonly steps: readonly Step[];
  readonly loops: readonly Loop[];
}

/** How many steps fit side by side. */
export const WIDEST_ROW = 3;

// Who waits for each step, by the id of the step.
function followersOf(steps: readonly Step[]): ReadonlyMap<string, readonly Step[]> {
  const followers = new Map<string, Step[]>(steps.map((step) => [step.id, []]));
  for (const step of steps) {
    for (const id of new Set(step.after)) followers.get(id)?.push(step);
  }
  return followers;
}

// Each step in the first row in which everything it waits for is above it.
function earliestRows(
  steps: readonly Step[],
  followers: ReadonlyMap<string, readonly Step[]>,
): Step[][] {
  const place = new Map(steps.map((step, index) => [step, index]));
  const waitsFor = new Map(
    steps.map((step) => [step, [...new Set(step.after)].filter((id) => followers.has(id)).length]),
  );
  const rows: Step[][] = [];
  const passed = new Set<string>();
  let row = steps.filter((step) => waitsFor.get(step) === 0);
  while (row.length > 0) {
    rows.push(row);
    const next: Step[] = [];
    for (const { id } of row) {
      if (passed.has(id)) continue;
      passed.add(id);
      for (const follower of followers.get(id) ?? []) {
        const left = (waitsFor.get(follower) ?? 0) - 1;
        waitsFor.set(follower, left);
        if (left === 0) next.push(follower);
      }
    }
    row = next.toSorted((one, other) => (place.get(one) ?? 0) - (place.get(other) ?? 0));
  }
  const inCircle = steps.filter((step) => (waitsFor.get(step) ?? 0) > 0);
  return inCircle.length > 0 ? [...rows, inCircle] : rows;
}

// Moves the step that a loop goes back to down to the steps that wait for it, when there is room.
function shortenLoops(
  rows: Step[][],
  loops: readonly Loop[],
  followers: ReadonlyMap<string, readonly Step[]>,
): void {
  for (const { backTo } of loops) {
    const waiting = new Set(followers.get(backTo));
    const from = rows.findIndex((row) => row.some((step) => step.id === backTo));
    const to = rows.findIndex((row) => row.some((step) => waiting.has(step))) - 1;
    const target = rows[to];
    const step = rows[from]?.find(({ id }) => id === backTo);
    if (!step || !target || to <= from || target.length >= WIDEST_ROW) continue;
    rows[from] = (rows[from] ?? []).filter((other) => other !== step);
    target.push(step);
  }
}

// Puts each step below the steps it comes from, so that arrows and loops stay short.
function orderRows(rows: readonly Step[][], loops: readonly Loop[]): string[][] {
  const column = new Map<string, number>();
  return rows.map((row) => {
    const wish = (step: Step) => {
      const near = [...step.after, ...loops.flatMap((l) => (l.from === step.id ? l.backTo : []))];
      const columns = near.flatMap((id) => column.get(id) ?? []);
      return columns.reduce((sum, next) => sum + next, 0) / Math.max(1, columns.length);
    };
    const wishes = new Map(row.map((step) => [step, wish(step)]));
    const ordered = row
      .toSorted((one, other) => (wishes.get(one) ?? 0) - (wishes.get(other) ?? 0))
      .map((step) => step.id);
    ordered.forEach((id, index) => column.set(id, index - (ordered.length - 1) / 2));
    return ordered;
  });
}

/**
 * Rows from top to bottom, each with the ids of the steps that stand side by side. It also answers
 * for a drawing with mistakes, because the person must see it to mend it: an arrow from a step that
 * does not exist is ignored, and steps in a circle share the last row.
 */
export function rowsOf({ steps, loops }: Shape): readonly (readonly string[])[] {
  const followers = followersOf(steps);
  const rows = earliestRows(steps, followers);
  shortenLoops(rows, loops, followers);
  return orderRows(rows, loops);
}
