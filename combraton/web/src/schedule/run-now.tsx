// "Run it now" at a schedule. It starts nothing by itself: it leads to where the person reads what would
// run and presses Run. The schedule knows nothing of that run, so none of its times is used up.
import type { WorkState } from "@combraton/drawing/views";
import { PlayIcon } from "lucide-react";

import type { WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { nameIn } from "./pause-button.tsx";

const isOneOf = (states: readonly WorkState[], state: WorkState) => states.includes(state);

/** Whether a run of this work is not over. No other one can begin then. */
export const hasOpenRun = (state: WorkState): boolean =>
  isOneOf(["running", "needsYou", "paused"], state);

// To what waits in the open run, or to that run on top of the list beside its drawing. Else to the
// question before another run, or to the commands beside the Run of a draft.
function placeFor(state: WorkState): Partial<WorkPlace> {
  if (state === "needsYou") return { page: "needsYou" };
  if (hasOpenRun(state)) return { whole: "runs" };
  return isOneOf(["done", "ended"], state) ? { page: "again" } : { whole: "plan" };
}

/** The button. `state` is that of the work. */
export function RunNow({
  state,
  title,
  onGo,
}: {
  readonly state: WorkState;
  /** Of the work, in a list of several. */
  readonly title?: string;
  readonly onGo: (place: Partial<WorkPlace>) => void;
}) {
  const isOpen = hasOpenRun(state);
  const says = isOpen ? "Go to the open run" : "Run it now";
  return (
    <Button aria-label={nameIn(says, title)} onClick={() => onGo(placeFor(state))}>
      {isOpen ? null : <PlayIcon aria-hidden />}
      {says}
    </Button>
  );
}
