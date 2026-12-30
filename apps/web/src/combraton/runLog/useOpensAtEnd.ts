// The log opens at its end, and what it shows comes bit by bit: one chat after the other, and then the
// box with the receipt. The list follows its end too, but it takes a correction of its own for a person
// who scrolls away, and stops. So its end is held in sight here until the person does something, or
// until nothing more has come for a while: somebody can scroll without a wheel or a key.
import type { LegendListRef } from "@legendapp/list/react";
import { useEffect, useRef, useState } from "react";

import { observeResize } from "../../lib/observeResize";

const doings = ["wheel", "touchmove", "pointerdown", "keydown", "focusin"] as const;
const passive = { passive: true, capture: true } as const;
const quietFor = 5000;

// Keeps the end of this box in sight. It gives the way to stop, and tells when it stopped by itself.
function holdEnd(box: HTMLElement, onLeave: () => void): () => void {
  let quiet: ReturnType<typeof setTimeout> | undefined;
  const toEnd = () => {
    box.scrollTop = box.scrollHeight;
  };
  const onGrowth = () => {
    toEnd();
    clearTimeout(quiet);
    quiet = setTimeout(leave, quietFor);
  };
  const stopWatching = observeResize([box, ...box.children], onGrowth);
  const stop = () => {
    stopWatching();
    clearTimeout(quiet);
    box.removeEventListener("scroll", onScroll);
    for (const doing of doings) box.removeEventListener(doing, leave, passive);
  };
  const leave = () => {
    stop();
    onLeave();
  };
  const onScroll = () => {
    if (box.scrollHeight - box.scrollTop - box.clientHeight > 1) toEnd();
  };
  box.addEventListener("scroll", onScroll, { passive: true });
  for (const doing of doings) box.addEventListener(doing, leave, passive);
  return stop;
}

/**
 * Holds the end of the list in sight while it opens. `isAskedFor` says that a line was asked for instead.
 * The list has to tell `onReady` once it shows its lines: a scroll before that would leave them hidden.
 */
export function useOpensAtEnd(list: { current: LegendListRef | null }, isAskedFor: boolean) {
  const isOver = useRef(false);
  const [isReady, setIsReady] = useState(false);
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- watches the height of the list, which only the browser knows
  useEffect(() => {
    const box = list.current?.getScrollableNode() as HTMLElement | undefined;
    if (isAskedFor) isOver.current = true;
    if (box === undefined || isOver.current || !isReady) return;
    return holdEnd(box, () => {
      isOver.current = true;
    });
  }, [list, isAskedFor, isReady]);
  return { onReady: () => setIsReady(true) };
}
