// What of a text or a list a person can really see, measured and never counted in lines.
import { type RefObject, useLayoutEffect, useState } from "react";

// Less than this much of a line in sight is not a line that can be read.
const almostNothing = 12;

/** How much of a scrolling list is out of sight. */
interface Sight {
  /** Whether it is higher than its box, so that it can be scrolled. */
  readonly canScroll: boolean;
  /** How many of its items lie wholly below the edge of the box. */
  readonly below: number;
}

/** Measures a list again when it scrolls, and when it or one of its `count` items changes its size. */
export function useSight(box: RefObject<HTMLElement | null>, count: number): Sight {
  const [sight, setSight] = useState<Sight>({ canScroll: false, below: 0 });
  useLayoutEffect(() => {
    const list = box.current;
    if (!list) return undefined;
    const items = [...list.children].slice(0, count);
    const measure = () => {
      const edge = list.getBoundingClientRect().bottom - almostNothing;
      const below = items.filter((item) => item.getBoundingClientRect().top > edge).length;
      const canScroll = list.scrollHeight > list.clientHeight + 1;
      setSight((last) =>
        last.below === below && last.canScroll === canScroll ? last : { canScroll, below },
      );
    };
    measure();
    const sizes = new ResizeObserver(measure);
    for (const one of [list, ...items]) sizes.observe(one);
    list.addEventListener("scroll", measure, { passive: true });
    return () => {
      sizes.disconnect();
      list.removeEventListener("scroll", measure);
    };
  }, [box, count]);
  return sight;
}

/** Whether a text is cut at its last line. It stays so while `isOpen`, when nothing is cut. */
export function useIsCut(text: RefObject<HTMLElement | null>, isOpen: boolean): boolean {
  const [isCut, setCut] = useState(false);
  useLayoutEffect(() => {
    const element = text.current;
    if (!element || isOpen) return undefined;
    const measure = () => setCut(element.scrollHeight > element.clientHeight + 1);
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(element);
    return () => sizes.disconnect();
  }, [text, isOpen]);
  return isCut;
}
