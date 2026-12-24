import { type RefObject, useLayoutEffect, useState } from "react";

import type { Box } from "./geometry.ts";

function measure(root: HTMLElement): ReadonlyMap<string, Box> {
  const base = root.getBoundingClientRect();
  return new Map(
    [...root.querySelectorAll<HTMLElement>("[data-step]")].map((card) => {
      const { left, top, right, bottom } = card.getBoundingClientRect();
      const box = {
        left: Math.round(left - base.left),
        top: Math.round(top - base.top),
        right: Math.round(right - base.left),
        bottom: Math.round(bottom - base.top),
      };
      return [card.dataset.step ?? "", box];
    }),
  );
}

/** Where each card stands in the drawing, measured again whenever a size changes. */
export function useBoxes(
  root: RefObject<HTMLElement | null>,
  /** The ids of the cards there are, with a space between, so that new ones are measured. */
  cards: string,
): ReadonlyMap<string, Box> {
  const [boxes, setBoxes] = useState<ReadonlyMap<string, Box>>(new Map());
  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return undefined;
    // It also reports once as soon as it starts to look, so the first places need no extra call.
    const observer = new ResizeObserver(() => setBoxes(measure(element)));
    observer.observe(element);
    for (const id of cards.split(" ")) {
      const card = element.querySelector(`[data-step="${CSS.escape(id)}"]`);
      if (card) observer.observe(card);
    }
    return () => observer.disconnect();
  }, [root, cards]);
  return boxes;
}
