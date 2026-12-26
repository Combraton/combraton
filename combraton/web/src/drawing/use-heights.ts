import { type RefObject, useLayoutEffect, useState } from "react";

/** The cards as they are on the screen. */
export interface Measured {
  readonly heights: ReadonlyMap<string, number>;
  /** How large the person has made the text: 2 for twice the usual size. */
  readonly text: number;
}

const nothing: Measured = { heights: new Map(), text: 1 };

/** How large the person has made the text: 2 for twice the usual size. */
export const textSize = (): number =>
  Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;

/** How high each card is, measured again whenever its words change. Zoom does not matter here. */
export function useHeights(
  root: RefObject<HTMLElement | null>,
  /** The ids of the cards there are, with a space between, so that new ones are measured. */
  cards: string,
): Measured {
  const [measured, setMeasured] = useState(nothing);
  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return undefined;
    const all = cards
      .split(" ")
      .flatMap((id) => element.querySelector<HTMLElement>(`[data-step="${CSS.escape(id)}"]`) ?? []);
    const measure = () => {
      const heights = new Map(all.map((card) => [card.dataset.step ?? "", card.offsetHeight]));
      const text = textSize();
      setMeasured((now) => {
        const same =
          now.text === text &&
          now.heights.size === heights.size &&
          [...heights].every(([id, high]) => now.heights.get(id) === high);
        return same ? now : { heights, text };
      });
    };
    measure();
    const sizes = new ResizeObserver(measure);
    for (const card of all) sizes.observe(card);
    return () => sizes.disconnect();
  }, [root, cards]);
  return measured;
}
