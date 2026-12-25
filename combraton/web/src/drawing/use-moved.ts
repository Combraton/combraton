import type { Workflow } from "@combraton/drawing";
import { useEffect, useState } from "react";

import type { Box, Point } from "./geometry.ts";
import { keepPlaces, readPlaces } from "./moved-storage.ts";
import { type Place, placeAt, type Places, sameSteps, stayed } from "./moved.ts";
import { rowPlaces } from "./places.ts";

/** Whose cards can be moved, and the steps whose places are kept. `null` where nothing can change. */
export type Movable = { readonly stepIds: readonly string[] } | null;

const rowsOf = (workflow: Workflow, heights: ReadonlyMap<string, number>, places: Places) =>
  rowPlaces(workflow, heights, places).places;

/**
 * The places of the cards that the person moved, kept on this computer. A card that is being dragged
 * is written down only when it is let go.
 */
export function useMoved(
  workId: string,
  workflow: Workflow,
  heights: ReadonlyMap<string, number>,
  movable: Movable,
) {
  const [kept, setKept] = useState(() => readPlaces(workId));
  const [dragged, setDragged] = useState<{ readonly id: string; readonly place: Place } | null>(
    null,
  );
  // Adjusted while drawing: other arrows give a card another row, and a moved one stays all the same.
  const [seen, setSeen] = useState(workflow);
  if (seen !== workflow) {
    setSeen(workflow);
    if (movable && kept.size > 0 && sameSteps(seen, workflow)) {
      setKept(stayed(kept, rowsOf(seen, heights, kept), rowsOf(workflow, heights, kept)));
    }
  }
  const stepIds = movable?.stepIds.join(" ") ?? null;
  useEffect(() => {
    if (stepIds !== null) keepPlaces(workId, kept, new Set(stepIds.split(" ")));
  }, [workId, kept, stepIds]);

  const places = dragged ? new Map(kept).set(dragged.id, dragged.place) : kept;
  const placeOf = (stepId: string, corner: Point) =>
    placeAt(corner, stepId, { rows: rowsOf(workflow, heights, kept), places: kept });
  return {
    places,
    kept,
    /** The step whose card is being dragged. */
    draggedId: dragged?.id ?? null,
    drag: (stepId: string, corner: Point) =>
      setDragged({ id: stepId, place: placeOf(stepId, corner) }),
    drop: () => {
      setKept(places);
      setDragged(null);
    },
    putBack: () => setDragged(null),
    put: (stepId: string, corner: Point) =>
      setKept((now) => new Map(now).set(stepId, placeOf(stepId, corner))),
    set: setKept,
  };
}

/** Where a card stands, from the middle of the first row. */
export const cornerOf = (box: Box, origin: Point): Point => ({
  x: box.left - origin.x,
  y: box.top - origin.y,
});
