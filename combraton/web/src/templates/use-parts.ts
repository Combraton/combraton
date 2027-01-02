// The way to a part at the end of a long page, and the keyboard on its heading.
import { useCallback, useEffect, useRef } from "react";

import type { ProjectPage } from "../host.ts";
import { scrollIntoSight } from "../parts/into-sight.ts";

/** The parts at the end of the page of templates, by the name in their address. */
export type Part = Extract<ProjectPage, "rules" | "setup">;

const hands = ["wheel", "touchmove", "pointerdown", "keydown"];

/**
 * Shows the part under `heading` and gives it the keyboard. What stands above it can still be on its
 * way, so it is held in sight until the person does something. Returns what lets it go before that.
 */
function lead(heading: HTMLElement): () => void {
  const show = () => scrollIntoSight(heading, { block: "start" });
  const grows = new ResizeObserver(show);
  const held = new AbortController();
  const letGo = () => {
    grows.disconnect();
    held.abort();
  };
  heading.focus({ preventScroll: true });
  show();
  const page = heading.closest("section")?.parentElement;
  if (page) grows.observe(page);
  for (const hand of hands) {
    window.addEventListener(hand, letGo, { capture: true, passive: true, signal: held.signal });
  }
  return letGo;
}

/** The headings of the parts, and `goTo`, which leads to one. The page opens at `first`, if any. */
export function useParts(first: Part | null) {
  const rules = useRef<HTMLHeadingElement>(null);
  const setup = useRef<HTMLHeadingElement>(null);
  const goTo = useCallback((part: Part) => {
    const heading = (part === "rules" ? rules : setup).current;
    return heading ? lead(heading) : undefined;
  }, []);
  useEffect(() => (first === null ? undefined : goTo(first)), [first, goTo]);
  return { rules, setup, goTo };
}
