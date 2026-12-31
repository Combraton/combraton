// The log opens at its end, and what it shows comes bit by bit: one chat after the other, and then the
// box with the receipt. The list follows its end too, but it goes elsewhere by itself while it opens,
// takes that for a person who scrolls away, and stops. So its end is held in sight here for a short time,
// or until the person goes elsewhere, also with what only scrolls, such as a scroll bar or a search.
import type { LegendListRef } from "@legendapp/list/react";
import { useEffect, useRef, useState } from "react";

import { observeResize } from "../../lib/observeResize";

const doings = ["wheel", "touchmove", "pointerdown", "keydown", "focusin"] as const;
const passive = { passive: true, capture: true } as const;
// However many lines still come then, from there on the list follows its end alone.
const holdsFor = 10_000;

/** The part of the list that scrolls its box. The person never goes through it, and neither does a script. */
interface Scroller {
  scrollTo(...where: never[]): void;
}

/**
 * Keeps the end of this box in sight until the person scrolls up, and for ten seconds at most. It gives
 * the way to stop, and tells when it stopped by itself.
 */
export function holdEnd(box: HTMLElement, scroller: Scroller, onLeave: () => void): () => void {
  let { scrollTop, scrollHeight } = box;
  const toEnd = () => {
    box.scrollTop = box.scrollHeight;
    ({ scrollTop, scrollHeight } = box);
  };
  const stopWatching = observeResize([box, ...box.children], toEnd);
  const { scrollTo } = scroller;
  // What the list wants by itself, up to half a second after its last line, is no wish of the person.
  scroller.scrollTo = toEnd;
  const stop = () => {
    stopWatching();
    clearTimeout(end);
    scroller.scrollTo = scrollTo;
    box.removeEventListener("scroll", onScroll, passive);
    for (const doing of doings) box.removeEventListener(doing, leave, passive);
  };
  const leave = () => {
    stop();
    onLeave();
  };
  const onScroll = () => {
    if (box.scrollHeight - box.scrollTop - box.clientHeight <= 1) return;
    const isGrowth = box.scrollHeight !== scrollHeight;
    if (box.scrollTop < scrollTop && !isGrowth) leave();
    else toEnd();
  };
  const end = setTimeout(leave, holdsFor);
  // Before the list, which makes other lines and with them another height when it hears of a scroll.
  box.addEventListener("scroll", onScroll, passive);
  for (const doing of doings) box.addEventListener(doing, leave, passive);
  return stop;
}

/**
 * Holds the end of the list in sight while it opens. `isElsewhere` says that the person went to another
 * line, or asked for one.
 * The list has to tell `onReady` once it shows its lines: a scroll before that would leave them hidden.
 */
export function useOpensAtEnd(list: { current: LegendListRef | null }, isElsewhere: boolean) {
  const isOver = useRef(false);
  const [isReady, setIsReady] = useState(false);
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- watches the height of the list, which only the browser knows
  useEffect(() => {
    const box = list.current?.getScrollableNode();
    const scroller = list.current?.getNativeScrollRef();
    if (isElsewhere) isOver.current = true;
    if (!box || !scroller || isOver.current || !isReady) return;
    return holdEnd(box, scroller, () => {
      isOver.current = true;
    });
  }, [list, isElsewhere, isReady]);
  return { onReady: () => setIsReady(true) };
}
