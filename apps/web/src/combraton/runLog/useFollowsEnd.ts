// Whether the log goes on to its end with new lines. The list hears of a scroll only a frame later. A line
// that came before that would take somebody back to the end who has just left it, so the box is asked.
import type { LegendListRef } from "@legendapp/list/react";
import { useState, useSyncExternalStore } from "react";

// So much of its height the box may stand above its end and still follow it.
const near = 0.1;

/** Says whether this box still stands at its end, or was only left behind by what grew. */
function createWatch(boxOf: () => HTMLElement | undefined) {
  let follows = true;
  let last = { scrollTop: 0, scrollHeight: 0 };
  const now = () => {
    const box = boxOf();
    if (!box) return follows;
    const { scrollTop, scrollHeight, clientHeight } = box;
    if (scrollHeight - scrollTop - clientHeight <= near * clientHeight) follows = true;
    // What grows never takes a box upwards. What gets lower can, and that is no wish of the person.
    else if (scrollTop < last.scrollTop && scrollHeight >= last.scrollHeight) follows = false;
    last = { scrollTop, scrollHeight };
    return follows;
  };
  const subscribe = (onChange: () => void) => {
    const box = boxOf();
    box?.addEventListener("scroll", onChange, { passive: true, capture: true });
    return () => box?.removeEventListener("scroll", onChange, { capture: true });
  };
  return { now, subscribe };
}

/** False from the moment in which the person scrolled up until they are at the end again. */
export function useFollowsEnd(list: { current: LegendListRef | null }): boolean {
  const [watch] = useState(() =>
    createWatch(() => list.current?.getScrollableNode() as HTMLElement | undefined),
  );
  return useSyncExternalStore(watch.subscribe, watch.now);
}
