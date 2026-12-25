// The keyboard on the way back from the page of a chat: the drawing opens with it on the card.
import type { RunView } from "@combraton/drawing/views";
import { useEffect } from "react";

import { focusCard } from "./focus-card.ts";

interface Arrival {
  readonly runId: string;
  readonly stepId: string;
}

// Not in the address: a page that is opened again later takes the keyboard from nobody.
let next: Arrival | null = null;

/** Lets the drawing that opens next give the keyboard to the card of this step. */
export function arriveAt(arrival: Arrival): void {
  next = arrival;
}

function arrive(runs: readonly RunView[]): void {
  const at = next;
  next = null;
  const run = runs.find(({ runId }) => runId === at?.runId);
  if (at && run) focusCard(at.stepId, run.path);
}

/** For the page of the drawing. `isThere` once it is known which cards are on the ground. */
export function useArrival(runs: readonly RunView[], isThere: boolean): void {
  useEffect(() => {
    if (isThere) arrive(runs);
  }, [isThere, runs]);
}
