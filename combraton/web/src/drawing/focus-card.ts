import type { PathName } from "@combraton/drawing/views";

import { cardKey } from "./two-paths.ts";

/**
 * Gives the keyboard to the card of a step on the drawing, or to its card on `path` while both paths
 * are shown. Nothing happens where no such card is on the page.
 */
export function focusCard(stepId: string, path: PathName = "first"): void {
  const card = [cardKey("both", stepId), cardKey(path, stepId)]
    .map((key) => document.querySelector<HTMLElement>(`[data-step="${CSS.escape(key)}"] > button`))
    .find((found) => found !== null);
  card?.focus();
}
