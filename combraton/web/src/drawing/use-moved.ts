import type { Workflow } from "@combraton/drawing";
import { useEffect, useRef, useState } from "react";

import type { Box, Point } from "./geometry.ts";
import { keepPlaces, readPlaces } from "./moved-storage.ts";
import {
  nowhere,
  type Place,
  placeAt,
  type Places,
  sameSteps,
  scaled,
  stayed,
  within,
} from "./moved.ts";
import { rowPlaces } from "./places.ts";
import type { Measured } from "./use-heights.ts";

const rowsOf = (workflow: Workflow, { heights, text }: Measured, places: Places) =>
  rowPlaces(workflow, heights, text, places).places;

// The places as they are kept, which is for text of the usual size.
function useKept(key: string, workflow: Workflow, measured: Measured, canMove: boolean) {
  const { text } = measured;
  const [kept, setKept] = useState(() => readPlaces(key));
  // Adjusted while drawing: other arrows give a card another row, and a moved one stays all the same.
  const [seen, setSeen] = useState(workflow);
  if (seen !== workflow) {
    setSeen(workflow);
    if (canMove && kept.size > 0 && sameSteps(seen, workflow)) {
      const now = scaled(kept, text);
      const next = stayed(now, rowsOf(seen, measured, now), rowsOf(workflow, measured, now));
      if (next !== now) setKept(scaled(next, 1 / text));
    }
  }
  const stepIds = canMove ? workflow.steps.map(({ id }) => id).join(" ") : null;
  // What this window knows to be written. Only what it changed since is written again.
  const written = useRef(kept);
  useEffect(() => {
    if (stepIds === null) return;
    const ids = new Set(stepIds.split(" "));
    const after = new Map([...kept].filter(([id]) => ids.has(id)));
    keepPlaces(key, { before: written.current, after });
    written.current = after;
  }, [key, kept, stepIds]);
  return [kept, setKept] as const;
}

interface Moving {
  /** Else the places are only read. */
  readonly canMove: boolean;
  readonly isRun: boolean;
}

/**
 * The places of the cards that the person moved, kept on this computer. A card that is held is
 * written down only when it is let go.
 */
export function useMoved(
  /** Under which they are kept (`placesKey`). Another key needs another canvas. */
  key: string,
  workflow: Workflow,
  measured: Measured,
  { canMove, isRun }: Moving,
) {
  const { text } = measured;
  const [kept, setKept] = useKept(key, workflow, measured, canMove);
  // The card in the hand, and where its corner is, from the middle of the first row.
  const [dragged, setDragged] = useState<{ readonly id: string; readonly corner: Point } | null>(
    null,
  );
  const near = (all: Places) =>
    all.size === 0 ? all : within(all, rowsOf(workflow, measured, all), text);
  const now = near(scaled(kept, text));
  const withCard = (stepId: string, corner: Point): Places => {
    const from = { rows: rowsOf(workflow, measured, now), places: now };
    return near(new Map(now).set(stepId, placeAt(corner, stepId, from, isRun)));
  };
  /** Holds a card with its corner at a point, and answers where it is then. */
  const drag = (stepId: string, corner: Point): Place | undefined => {
    setDragged({ id: stepId, corner });
    return withCard(stepId, corner).get(stepId);
  };
  const put = (stepId: string, corner: Point): Place | undefined => {
    const next = withCard(stepId, corner);
    setKept(scaled(next, 1 / text));
    return next.get(stepId);
  };
  return {
    places: dragged ? withCard(dragged.id, dragged.corner) : now,
    /** The step whose card is in the hand. */
    draggedId: dragged?.id ?? null,
    drag,
    putBack: () => setDragged(null),
    /** Puts a card somewhere at once, and answers where it is then. */
    put,
    change: (edit: (places: Places) => Places) =>
      setKept((last) => scaled(edit(scaled(last, text)), 1 / text)),
    /** Every card in its row again. The way back leaves alone what was moved since. */
    tidy: () => {
      setKept(nowhere);
      return () => setKept((since) => new Map([...kept, ...since]));
    },
  };
}

/** Where a card stands, from the middle of the first row. */
export const cornerOf = (box: Box, origin: Point): Point => ({
  x: box.left - origin.x,
  y: box.top - origin.y,
});
