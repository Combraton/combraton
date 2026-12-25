import { focusCard } from "../drawing/focus-card.ts";
import { arriveAt } from "../drawing/use-arrival.ts";
import { shownRun } from "./reading.ts";
import type { WorkScreenProps } from "./work-screen-props.ts";

/**
 * Where Escape leads. `close` closes the panel, and is `null` while none is open. `leave` leads from
 * the comparison and the receipt back to the drawing, with the keyboard on it.
 */
export function waysBack({ work, place, onPlace }: WorkScreenProps): {
  readonly close: (() => void) | null;
  readonly leave: (() => void) | null;
} {
  const { page, runId, stepId } = place;
  if (page === "compare" || page === "receipt") {
    const leave = () => {
      arriveAt({ runId, stepId: null });
      onPlace({ page: "drawing", runId });
    };
    return { close: null, leave };
  }
  // Closing a panel stays on the page it was opened from.
  const close = () => onPlace({ page: page === "steps" ? page : "drawing", runId });
  if (page === "needsYou") return { close, leave: null };
  if (stepId === null) return { close: null, leave: null };
  const closeStep = () => {
    focusCard(stepId, shownRun(work, runId)?.path);
    close();
  };
  return { close: closeStep, leave: null };
}
