import type { PathName } from "@combraton/drawing/views";

import { cardKey } from "./two-paths.ts";

/** The card that Tab reaches, from which the arrow keys go on to the others. */
export const cardInLine = () =>
  document.querySelector<HTMLElement>("[data-step] > button[tabindex='0']");

/**
 * Gives the keyboard to the card of a step on the drawing, or to its card on `path` while both paths
 * are shown. It says whether the card has it now: it can be missing, or lie under a panel.
 */
export function focusCard(stepId: string, path: PathName = "first"): boolean {
  const card = [cardKey("both", stepId), cardKey(path, stepId)]
    .map((key) => document.querySelector<HTMLElement>(`[data-step="${CSS.escape(key)}"] > button`))
    .find((found) => found !== null);
  card?.focus();
  return card !== undefined && document.activeElement === card;
}
