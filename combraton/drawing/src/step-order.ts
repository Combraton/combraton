// Where each step of a drawing stands in its row, and so how steps are counted.
import { rowsOf, type Shape } from "./rows.ts";

const mean = (numbers: readonly number[]) =>
  numbers.reduce((sum, one) => sum + one, 0) / numbers.length;

// Puts the cards of a row as near to where they want to be as they can, one column apart. Those
// that want the same place share the way between them.
function spread(wishes: readonly number[]): readonly number[] {
  const groups: number[][] = [];
  wishes.forEach((wish, index) => {
    groups.push([wish - index]);
    for (;;) {
      const [before, last] = groups.slice(-2);
      if (!before || !last || mean(before) < mean(last)) return;
      before.push(...last);
      groups.pop();
    }
  });
  return groups
    .flatMap((group) => group.map(() => mean(group)))
    .map((shift, index) => shift + index);
}

const inItsRow = () => false;

/**
 * The steps of each row from left to right, and the column of each step. 0 is the middle. A card
 * that stands free on the ground (`isFree`) takes no room in a row.
 */
export function columnsOf(
  workflow: Shape,
  isFree: (stepId: string) => boolean = inItsRow,
): {
  readonly rows: readonly (readonly string[])[];
  readonly columns: ReadonlyMap<string, number>;
} {
  const { steps, loops } = workflow;
  const byId = new Map(steps.map((step) => [step.id, step]));
  const columns = new Map<string, number>();
  const wishOf = (id: string) => {
    const above = (byId.get(id)?.after ?? []).flatMap((one) => columns.get(one) ?? []);
    return above.length === 0 ? 0 : mean(above);
  };
  // Of two that want the same place, the one with a loop goes to the right, where its line is.
  const isInLoop = (id: string) =>
    Number(loops.some(({ from, backTo }) => from === id || backTo === id));
  const rows = rowsOf(workflow).map((all) => {
    const row = all.filter((id) => !isFree(id));
    const sorted = row.toSorted(
      (one, other) => wishOf(one) - wishOf(other) || isInLoop(one) - isInLoop(other),
    );
    const found = spread(sorted.map(wishOf));
    sorted.forEach((id, index) => columns.set(id, found[index] ?? 0));
    return sorted;
  });
  return { rows: rows.filter((row) => row.length > 0), columns };
}

/**
 * The steps as a drawing is read: row by row, each from left to right. Everything that counts steps
 * counts like this. A card that stands free on the ground counts in the row that it would have.
 */
export const stepOrder = (workflow: Shape): readonly string[] => columnsOf(workflow).rows.flat();
