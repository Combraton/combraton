import { type RefObject, useCallback, useSyncExternalStore } from "react";

import type { Box } from "./geometry.ts";
import type { Covered } from "./stage.tsx";
import type { useView } from "./use-view.ts";

/** The part of a drawing that nothing covers now, in its own pixels. It follows each scroll. */
export function useSeenPart(
  ground: RefObject<HTMLElement | null>,
  {
    view: { scale },
    screen,
    around,
  }: Pick<ReturnType<typeof useView>, "view" | "screen" | "around">,
  covered: Covered,
): Box {
  const follow = useCallback(
    (onMove: () => void) => {
      const element = ground.current;
      element?.addEventListener("scroll", onMove, { passive: true });
      return () => element?.removeEventListener("scroll", onMove);
    },
    [ground],
  );
  const place = (side: "scrollLeft" | "scrollTop") => () => ground.current?.[side] ?? 0;
  const left = useSyncExternalStore(follow, place("scrollLeft")) - around.left;
  const top = useSyncExternalStore(follow, place("scrollTop")) - around.top;
  return {
    left: (left + covered.left) / scale,
    right: (left + screen.width) / scale,
    top: (top + covered.top) / scale,
    bottom: (top + screen.height - covered.bottom) / scale,
  };
}
