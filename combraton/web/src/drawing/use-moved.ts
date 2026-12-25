import type { Workflow } from "@combraton/drawing";
import { useEffect, useState } from "react";

import type { Box, Point } from "./geometry.ts";
import { keepPlaces, readPlaces } from "./moved-storage.ts";
import { nowhere, type Place, placeAt, type Places, sameSteps, scaled, stayed } from "./moved.ts";
import { rowPlaces } from "./places.ts";
import type { Measured } from "./use-heights.ts";

const rowsOf = (workflow: Workflow, { heights, text }: Measured, places: Places) =>
  rowPlaces(workflow, heights, text, places).places;

// The places as they are kept, which is for text of the usual size.
function useKept(workId: string, workflow: Workflow, measured: Measured, canChange: boolean) {
  const { text } = measured;
  const [kept, setKept] = useState(() => readPlaces(workId));
  // Adjusted while drawing: other arrows give a card another row, and a moved one stays all the same.
  const [seen, setSeen] = useState(workflow);
  if (seen !== workflow) {
    setSeen(workflow);
    if (canChange && kept.size > 0 && sameSteps(seen, workflow)) {
      const now = scaled(kept, text);
      const next = stayed(now, rowsOf(seen, measured, now), rowsOf(workflow, measured, now));
      if (next !== now) setKept(scaled(next, 1 / text));
    }
  }
  const stepIds = canChange ? workflow.steps.map(({ id }) => id).join(" ") : null;
  useEffect(() => {
    if (stepIds !== null) keepPlaces(workId, kept, new Set(stepIds.split(" ")));
  }, [workId, kept, stepIds]);
  return [kept, setKept] as const;
}

/**
 * The places of the cards that the person moved, kept on this computer. A card that is being dragged
 * is written down only when it is let go.
 */
export function useMoved(
  workId: string,
  workflow: Workflow,
  measured: Measured,
  /** Else the places are only read. */
  canChange: boolean,
) {
  const { text } = measured;
  const [kept, setKept] = useKept(workId, workflow, measured, canChange);
  const [dragged, setDragged] = useState<{ readonly id: string; readonly place: Place } | null>(
    null,
  );
  const now = scaled(kept, text);
  const places = dragged ? new Map(now).set(dragged.id, dragged.place) : now;
  const placeOf = (stepId: string, corner: Point) =>
    placeAt(corner, stepId, { rows: rowsOf(workflow, measured, now), places: now });
  return {
    places,
    /** The step whose card is being dragged. */
    draggedId: dragged?.id ?? null,
    drag: (stepId: string, corner: Point) =>
      setDragged({ id: stepId, place: placeOf(stepId, corner) }),
    drop: () => {
      setKept(scaled(places, 1 / text));
      setDragged(null);
    },
    putBack: () => setDragged(null),
    put: (stepId: string, corner: Point) =>
      setKept(scaled(new Map(now).set(stepId, placeOf(stepId, corner)), 1 / text)),
    change: (edit: (places: Places) => Places) =>
      setKept((last) => scaled(edit(scaled(last, text)), 1 / text)),
    /** Every card in its row again. Gives the way back. */
    tidy: () => {
      setKept(nowhere);
      return () => setKept(kept);
    },
  };
}

/** Where a card stands, from the middle of the first row. */
export const cornerOf = (box: Box, origin: Point): Point => ({
  x: box.left - origin.x,
  y: box.top - origin.y,
});
