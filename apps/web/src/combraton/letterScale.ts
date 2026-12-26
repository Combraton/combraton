// How large the person has set the letters. Rows that somebody measures in pixels have to follow it.
import { useState } from "react";

import { useStableCallback } from "../hooks/useStableCallback";

import { observeResize } from "../lib/observeResize";

const now = () => Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;

/** The size of the letters, 1 being the usual one, and the box of one `rem` that tells of a change. */
export function useLetterScale() {
  const [scale, setScale] = useState(now);
  const box = useStableCallback((element: HTMLElement | null) => {
    if (element === null) return undefined;
    return observeResize(element, () => setScale(now()));
  });
  return { scale, box };
}
