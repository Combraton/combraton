// The log opens at its end, and what it shows comes bit by bit: one chat after the other, and then the
// box with the receipt. The list follows its end too, but it takes a small correction of its own for
// a person who scrolls away, and stops. So its end is held in sight here until the person does something.
import type { LegendListRef } from "@legendapp/list/react";
import { useEffect, useRef } from "react";

import { observeResize } from "../../lib/observeResize";

const doings = ["wheel", "touchmove", "pointerdown", "keydown", "focusin"] as const;
const passive = { passive: true, capture: true } as const;

/** Holds the end of the list in sight as it grows. `isAskedFor` says that a line was asked for instead. */
export function useOpensAtEnd(list: { current: LegendListRef | null }, isAskedFor: boolean) {
  const isTheirs = useRef(false);
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- watches the height of the list, which only the browser knows
  useEffect(() => {
    const box = list.current?.getScrollableNode() as HTMLElement | undefined;
    if (isAskedFor) isTheirs.current = true;
    if (box === undefined || isTheirs.current) return;
    let height = 0;
    const toEnd = () => {
      height = box.scrollHeight;
      box.scrollTop = height;
    };
    const stopWatching = observeResize([box, ...box.children], toEnd);
    const stop = () => {
      stopWatching();
      box.removeEventListener("scroll", onScroll);
      for (const doing of doings) box.removeEventListener(doing, leave, passive);
    };
    const leave = () => {
      isTheirs.current = true;
      stop();
    };
    // A screen reader scrolls without a key or a wheel. Then nothing has grown, and the end is far.
    // When it is near, the list has only corrected its place.
    const onScroll = () => {
      const below = box.scrollHeight - box.scrollTop - box.clientHeight;
      if (box.scrollHeight === height && below > box.clientHeight / 10) leave();
      else if (below > 1) toEnd();
    };
    box.addEventListener("scroll", onScroll, { passive: true });
    for (const doing of doings) box.addEventListener(doing, leave, passive);
    return stop;
  }, [list, isAskedFor]);
}
