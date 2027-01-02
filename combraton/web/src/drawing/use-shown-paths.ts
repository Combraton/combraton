import { useState } from "react";

import { shownRun } from "../work/reading.ts";
import type { WorkScreenProps } from "../work/work-screen-props.ts";
import { type BothPaths, twoRuns } from "./path-cards.ts";
import type { ShownPaths } from "./path-line.tsx";
import { pathsLayout } from "./paths-layout.ts";
import { sharedSteps } from "./two-paths.ts";
import { textSize } from "./use-heights.ts";
import { readable } from "./view.ts";

const nothing: ReadonlyMap<string, number> = new Map();

// Whether both paths stand beside each other in this width with cards that can be read.
function hasRoom({ first, second }: BothPaths["runs"], width: number): boolean {
  const drawings = { first: first.workflow, second: second.workflow };
  const drawing = pathsLayout(drawings, sharedSteps(first, second), nothing);
  return drawing.width * readable <= width - 32;
}

// How wide the ground is. It is measured whenever a ground appears, because the drawing can come
// long after the page.
function useGroundWidth() {
  const [width, setWidth] = useState(0);
  const [ground] = useState(() => (element: HTMLDivElement | null) => {
    if (!element) return undefined;
    const measure = () => setWidth(element.clientWidth);
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(element);
    return () => {
      sizes.disconnect();
      setWidth(0);
    };
  });
  // Large text needs more room for the same words. Without a width there is no page to ask yet.
  return { ground, width: width === 0 ? 0 : width / textSize() };
}

// An open panel stays on the run it was opened on. Another window can start the new path while the
// person writes in it, and an address without a run means the newest one.
function useRunOfPanel({ work, place }: Pick<WorkScreenProps, "work" | "place">): string | null {
  const [held, setHeld] = useState<{ readonly key: string; readonly runId: string } | null>(null);
  const isOpen = place.page === "drawing" && place.stepId !== null && place.runId === null;
  const key = isOpen ? `${work.workId} ${place.stepId}` : null;
  const newest = shownRun(work, null)?.runId ?? null;
  if (key === null || newest === null) {
    if (held !== null) setHeld(null);
    return place.runId;
  }
  if (held?.key === key) return held.runId;
  setHeld({ key, runId: newest });
  return newest;
}

/** Which paths are on screen, how wide the ground of the drawing is, and where the page is. */
export type PathsOnScreen = ReturnType<typeof useShownPaths>;

/**
 * Which paths a drawing shows. The address says it once the person has chosen. Until then it opens
 * on both where there is room for them, and stays with that when the panel changes beside it.
 * `isMeasured` is false until it is known whether a panel takes some of that room.
 */
export function useShownPaths({
  work,
  place,
  onPlace,
  isMeasured,
}: Pick<WorkScreenProps, "work" | "place" | "onPlace"> & { readonly isMeasured: boolean }) {
  const runs = twoRuns(work);
  const { ground, width } = useGroundWidth();
  const [isRoomy, setRoomy] = useState<boolean | null>(null);
  if (isRoomy === null && runs !== null && width > 0) setRoomy(hasRoom(runs, width));
  // Without a ground there is no drawing. The next one is measured anew.
  if (isRoomy !== null && width === 0) setRoomy(null);
  const isBoth = runs !== null && (place.paths ? place.paths === "both" : isRoomy === true);
  const onShow = (shown: ShownPaths) => {
    if (runs === null) return;
    onPlace(shown === "both" ? { paths: "both" } : { runId: runs[shown].runId, paths: "one" });
  };
  // While both are shown and no card is open, every button around the drawing means the newest path.
  const isOpen = place.page !== "drawing" || place.stepId !== null;
  const runId = useRunOfPanel({ work, place });
  const placeShown = { ...place, runId: isBoth && !isOpen ? null : runId };
  return {
    runs,
    isBoth,
    width,
    ground: isMeasured ? ground : undefined,
    onShow,
    place: placeShown,
  };
}
