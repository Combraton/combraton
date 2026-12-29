// What is to happen once a part of the page is there, such as the keyboard going to it. The address
// changes first, and the page follows a moment later.
import { type RefObject, useCallback, useLayoutEffect, useRef } from "react";

/** Does it now, or as soon as it can be done after a change. `act` says whether it could. */
export type Then = (act: () => boolean) => void;

// Later than this the person is somewhere else, and nothing may take the keyboard from them.
const longest = 2000;

/** Gives the keyboard to the first part of the page that is like `selector`, if it can take it. */
export function focusIn(selector: string): boolean {
  const found = document.querySelector<HTMLElement>(selector);
  found?.focus({ preventScroll: true });
  return found !== null && document.activeElement === found;
}

/** Tries after each change in `box`. The last thing asked for counts. */
export function useThen(box: RefObject<HTMLElement | null>): Then {
  const asked = useRef<{ readonly act: () => boolean; readonly until: number } | null>(null);
  useLayoutEffect(() => {
    if (!box.current) return undefined;
    const changes = new MutationObserver(() => {
      const { current } = asked;
      if (current === null) return;
      if (performance.now() > current.until || current.act()) asked.current = null;
    });
    changes.observe(box.current, {
      childList: true,
      subtree: true,
      attributeFilter: ["inert", "aria-selected"],
    });
    return () => changes.disconnect();
  }, [box]);
  return useCallback((act) => {
    asked.current = act() ? null : { act, until: performance.now() + longest };
  }, []);
}
