// Where the arrows of a drawing run, from the places of its cards on screen.
import type { Workflow } from "@combraton/drawing";

/** The place of a card inside the drawing, in pixels. */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** One arrow, from a step to a step that waits for it. */
export interface Edge {
  readonly from: string;
  readonly to: string;
}

/** An arrow from each step to every step that waits for it. */
export function edgesOf({ steps }: Workflow): readonly Edge[] {
  const ids = new Set(steps.map(({ id }) => id));
  return steps.flatMap(({ id, after }) =>
    after.filter((from) => ids.has(from)).map((from) => ({ from, to: id })),
  );
}

const middle = (box: Box) => (box.left + box.right) / 2;
const centre = (box: Box) => (box.top + box.bottom) / 2;

/** Whether a card lies between two cards, so that a straight arrow would run under it. */
function inTheWay(from: Box, to: Box, other: Box): boolean {
  if (other === from || other === to) return false;
  if (other.top < from.bottom || other.bottom > to.top) return false;
  const low = Math.min(middle(from), middle(to));
  const high = Math.max(middle(from), middle(to));
  return other.right > low && other.left < high + 1;
}

/** The path of an arrow. It goes around the left side when a card is in the way. */
export function arrowPath(from: Box, to: Box, all: readonly Box[]): string {
  if (all.some((other) => inTheWay(from, to, other))) {
    const side = Math.max(4, Math.min(...all.map(({ left }) => left)) - 16);
    return `M ${from.left} ${centre(from)} H ${side} V ${centre(to)} H ${to.left - 1}`;
  }
  const half = (from.bottom + to.top) / 2;
  const [start, end] = [middle(from), middle(to)];
  return `M ${start} ${from.bottom} C ${start} ${half}, ${end} ${half}, ${end} ${to.top - 1}`;
}

/** Loops that go back to the same step share one line at the side. The shortest is innermost. */
export function loopLanes({ steps, loops }: Workflow): ReadonlyMap<string, number> {
  const place = (id: string) => steps.findIndex((step) => step.id === id);
  const shortest = (target: string) =>
    Math.min(
      ...loops
        .filter((loop) => loop.backTo === target)
        .map(({ from }) => place(from) - place(target)),
    );
  const targets = [...new Set(loops.map(({ backTo }) => backTo))];
  return new Map(
    targets.toSorted((a, b) => shortest(a) - shortest(b)).map((target, lane) => [target, lane]),
  );
}

/** The path of a loop: out to the right of all cards, and back into the step it returns to. */
export function loopPath(from: Box, to: Box, all: readonly Box[], lane: number): string {
  const side = Math.max(...all.map(({ right }) => right)) + 16 + lane * 12;
  const start = centre(from);
  // Where another loop ends on this card, this one leaves a little lower.
  const end = centre(to);
  return `M ${from.right} ${start + 6} H ${side} V ${end - 6} H ${to.right + 2}`;
}
