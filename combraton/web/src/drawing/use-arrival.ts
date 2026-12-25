// The keyboard on the way back from another page: the drawing opens with it on a card.
import type { RunView } from "@combraton/drawing/views";
import { useEffect } from "react";

import { cardInLine, focusCard } from "./focus-card.ts";

interface Arrival {
  readonly runId: string | null;
  /** `null` for the card that Tab reaches, where the person comes from no step. */
  readonly stepId: string | null;
}

// Not in the address: a page that is opened again later takes the keyboard from nobody.
let next: Arrival | null = null;

/** Lets the drawing that opens next give the keyboard to this card. */
export function arriveAt(arrival: Arrival): void {
  next = arrival;
}

function arrive(runs: readonly RunView[]): void {
  const at = next;
  next = null;
  if (at?.stepId === null) return cardInLine()?.focus();
  const run = runs.find(({ runId }) => runId === at?.runId);
  if (at && run) focusCard(at.stepId, run.path);
}

/** For the page of the drawing. `isThere` once it is known which cards are on the ground. */
export function useArrival(runs: readonly RunView[], isThere: boolean): void {
  useEffect(() => {
    if (isThere) arrive(runs);
  }, [isThere, runs]);
}
