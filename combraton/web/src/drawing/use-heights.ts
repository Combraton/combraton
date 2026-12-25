import { type RefObject, useLayoutEffect, useState } from "react";

const nothing: ReadonlyMap<string, number> = new Map();

/** How high each card is, measured again whenever its words change. Zoom does not matter here. */
export function useHeights(
  root: RefObject<HTMLElement | null>,
  /** The ids of the cards there are, with a space between, so that new ones are measured. */
  cards: string,
): ReadonlyMap<string, number> {
  const [heights, setHeights] = useState(nothing);
  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return undefined;
    const all = cards
      .split(" ")
      .flatMap((id) => element.querySelector<HTMLElement>(`[data-step="${CSS.escape(id)}"]`) ?? []);
    const measure = () => {
      const next = new Map(all.map((card) => [card.dataset.step ?? "", card.offsetHeight]));
      setHeights((now) => {
        const same =
          now.size === next.size && [...next].every(([id, high]) => now.get(id) === high);
        return same ? now : next;
      });
    };
    measure();
    const sizes = new ResizeObserver(measure);
    for (const card of all) sizes.observe(card);
    return () => sizes.disconnect();
  }, [root, cards]);
  return heights;
}
