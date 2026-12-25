// Where the words stand that a step hands on to the next ones.
import type { Workflow } from "@combraton/drawing";

import { type Box, type Edge, type Line, middle, type Point } from "./geometry.ts";

/** What a step hands on, and where these words stand. */
export interface Handed {
  readonly from: string;
  readonly words: string;
  readonly at: Point;
}

// Words on a line that runs from side to side would lie on the cards when there is little room.
const isOnACard = (words: string, { x, y }: Point, places: ReadonlyMap<string, Box>) =>
  [...places.values()].some(
    ({ left, right, top, bottom }) =>
      x + wordsWidth(words) / 2 > left &&
      x - wordsWidth(words) / 2 < right &&
      y + 12 > top &&
      y - 12 < bottom,
  );

const letterWidth = 6.9;
const wordsWidth = (words: string) => Math.min(240, words.length * letterWidth + 22);

/**
 * What each step hands on. On the line where a step has only one, else just under the step, before its lines part. Two that
 * would touch both go under their own steps.
 */
export function handedOn(
  workflow: Workflow,
  places: ReadonlyMap<string, Box>,
  arrows: readonly (Edge & Line)[],
): readonly Handed[] {
  const all = workflow.steps.flatMap((step) => {
    const [first, ...more] = arrows.filter(({ from }) => from === step.id);
    const box = places.get(step.id);
    if (!first || !box || !("gives" in step) || step.gives === "") return [];
    const isBeside = first.head !== undefined;
    const under = {
      x: middle(box),
      y: isBeside ? box.bottom + 14 : Math.max(first.words.y, box.bottom + 14),
    };
    const isFree = !(isBeside && isOnACard(step.gives, first.words, places));
    const at = more.length === 0 && isFree ? first.words : under;
    return [{ from: step.id, words: step.gives, at, under }];
  });
  const touches = (one: (typeof all)[number], other: (typeof all)[number]) =>
    one !== other &&
    Math.abs(one.at.y - other.at.y) < 24 &&
    Math.abs(one.at.x - other.at.x) < (wordsWidth(one.words) + wordsWidth(other.words)) / 2 + 6;
  return all.map(({ under, ...one }) => {
    const crowded = all.some(
      (other) => touches({ ...one, under }, other) && other.from !== one.from,
    );
    return crowded ? { ...one, at: under } : one;
  });
}
