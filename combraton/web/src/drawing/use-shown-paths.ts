import { type RefObject, useState } from "react";

import type { WorkScreenProps } from "../work/work-screen-props.ts";
import { type BothPaths, twoRuns } from "./path-cards.ts";
import type { ShownPaths } from "./path-line.tsx";
import { pathsLayout } from "./paths-layout.ts";
import { sharedSteps } from "./two-paths.ts";
import { useSize } from "./use-ground.ts";
import { textSize } from "./use-heights.ts";
import { readable } from "./view.ts";

const nothing: ReadonlyMap<string, number> = new Map();

// Whether both paths stand beside each other in this width with cards that can be read.
function hasRoom({ first, second }: BothPaths["runs"], width: number): boolean {
  const drawings = { first: first.workflow, second: second.workflow };
  const drawing = pathsLayout(drawings, sharedSteps(first, second), nothing);
  return drawing.width * readable <= width - 32;
}

/**
 * Which paths a drawing shows. It opens on both where there is room for them, and stays with that
 * when a panel opens beside it, until the person chooses.
 */
export function useShownPaths(
  { work, place, onPlace }: Pick<WorkScreenProps, "work" | "place" | "onPlace">,
  ground: RefObject<HTMLElement | null>,
) {
  const runs = twoRuns(work);
  const size = useSize(ground);
  // Large text needs more room for the same words. Without a width there is no page to ask yet.
  const width = size.width === 0 ? 0 : size.width / textSize();
  // "picked" is one path that the person chose. The address then names it.
  const [mode, setMode] = useState<"both" | "narrow" | "picked" | null>(null);
  const [named, setNamed] = useState(place.runId);
  // The way back in the browser leads to a place that names no path, so it opens anew.
  if (named !== place.runId) {
    setNamed(place.runId);
    if (mode === "picked" && place.runId === null) setMode(null);
  } else if (mode === null && runs !== null && width > 0) {
    setMode(hasRoom(runs, width) ? "both" : "narrow");
  }
  const onShow = (shown: ShownPaths) => {
    setMode(shown === "both" ? "both" : "picked");
    onPlace({ runId: shown === "both" || runs === null ? null : runs[shown].runId });
  };
  return { runs, isBoth: runs !== null && mode === "both", width, onShow };
}
