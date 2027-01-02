import type { StepChange } from "@combraton/drawing";

import { badgeLook } from "../memory/kind-badge.tsx";

/** What stands at the edge of a card: what a proposal would do with its step, or what one has done. */
export interface CardSign {
  /** "done" has happened, so it is quiet and leaves the card as it is. */
  readonly look: StepChange | "done";
  readonly says: string;
}

/** What a proposal would do with a step, in the box and on its card. */
export const proposedSigns: Readonly<Record<StepChange, CardSign>> = {
  added: { look: "added", says: "New" },
  changed: { look: "changed", says: "Changed" },
  removed: { look: "removed", says: "Removed" },
};

const looks: Readonly<Record<CardSign["look"], string>> = {
  added: "border-foreground bg-foreground text-card",
  changed: "border-foreground bg-card text-foreground",
  removed: "border-line-loud bg-secondary text-soft",
  done: "border-line-loud bg-card text-soft",
};

/** "New", "Changed" or "Removed" of what is proposed, and "Added 10:39" of what was applied. */
export const ChangeSign = ({ look, says }: CardSign) => (
  <span className={`${badgeLook} ${looks[look]}`}>{says}</span>
);

/** How many steps are new, others or gone: "1 new, 1 changed, 1 removed". `null` for none. */
export function countWords(changes: readonly StepChange[]): string | null {
  const words = (["added", "changed", "removed"] as const).flatMap((what) => {
    const count = changes.filter((one) => one === what).length;
    return count === 0 ? [] : [`${count} ${proposedSigns[what].says.toLowerCase()}`];
  });
  return words.length === 0 ? null : words.join(", ");
}
