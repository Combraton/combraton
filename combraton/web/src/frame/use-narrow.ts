import { type RefObject, useLayoutEffect, useState } from "react";

// The width of a page from which on a panel has a place of its own, as the style sheet names it.
function besideWidth(): number {
  const styles = getComputedStyle(document.documentElement);
  const rem = Number.parseFloat(styles.getPropertyValue("--container-beside"));
  return rem * Number.parseFloat(styles.fontSize);
}

/**
 * Whether a page has no room for a panel beside its drawing, so that the panel lies over it. `null`
 * until it is measured, which is before anything is painted.
 */
export function useNarrow(page: RefObject<HTMLElement | null>): boolean | null {
  const [isNarrow, setNarrow] = useState<boolean | null>(null);
  useLayoutEffect(() => {
    const element = page.current;
    if (!element) return undefined;
    const measure = () => setNarrow(element.getBoundingClientRect().width < besideWidth());
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(element);
    return () => sizes.disconnect();
  }, [page]);
  return isNarrow;
}
