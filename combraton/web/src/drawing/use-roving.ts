import {
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { middle } from "./geometry.ts";
import { nextCard } from "./keys.ts";
import type { Layout } from "./places.ts";

// Back to the card when its panel closes and the keyboard has nowhere else to be. Before the page is
// painted, because the app itself moves a lost keyboard to the top.
function useFocusReturn(openId: string | null, focus: (stepId: string) => void) {
  const last = useRef(openId);
  useLayoutEffect(() => {
    const before = last.current;
    last.current = openId;
    if (openId === null && before !== null && document.activeElement === document.body) {
      focus(before);
    }
  }, [openId, focus]);
}

/** Tab reaches one card of a drawing, and the arrow keys reach the others. */
export function useRoving(
  root: RefObject<HTMLElement | null>,
  { rows, cards }: Pick<Layout, "rows" | "cards">,
  {
    first,
    openId,
    heirOf,
  }: {
    /** The card that Tab reaches before any was chosen. */
    readonly first: string | undefined;
    readonly openId: string | null;
    /** Where the keyboard goes when the card that it is on is no longer there. */
    readonly heirOf?: ((stepId: string) => string) | undefined;
  },
) {
  const [focused, setFocused] = useState<string | null>(null);
  const [focus] = useState(() => (stepId: string) => {
    const card = root.current?.querySelector(`[data-step="${CSS.escape(stepId)}"]`);
    card?.querySelector("button")?.focus();
  });
  useFocusReturn(openId, focus);
  const middleOf = (id: string) => {
    const place = cards.get(id);
    return place ? middle(place) : 0;
  };
  const move = (event: KeyboardEvent) => {
    const target = event.target as Element;
    const from = target.closest<HTMLElement>("[data-step]")?.dataset.step;
    // With Alt, the arrow keys move the card itself.
    if (from === undefined || event.altKey || target.matches("textarea, input")) return;
    const next = nextCard(rows, from, event.key, middleOf);
    if (next === null) return;
    event.preventDefault();
    focus(next);
  };
  const known = focused !== null && rows.some((row) => row.includes(focused));
  const heir = known || focused === null ? undefined : heirOf?.(focused);
  useEffect(() => {
    if (heir !== undefined && document.activeElement === document.body) focus(heir);
  }, [heir, focus]);
  return { tabbable: known ? focused : first, setFocused, move, focus };
}
