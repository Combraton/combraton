import { type KeyboardEvent, type RefObject, useEffect, useRef, useState } from "react";

import { nextCard } from "./keys.ts";

// Back to the card when its panel closes and the keyboard has nowhere else to be.
function useFocusReturn(openId: string | null, focus: (stepId: string) => void) {
  const last = useRef(openId);
  useEffect(() => {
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
  rows: readonly (readonly string[])[],
  /** The card that Tab reaches before any was chosen. */
  first: string | undefined,
  openId: string | null,
) {
  const [focused, setFocused] = useState<string | null>(null);
  const [focus] = useState(() => (stepId: string) => {
    const card = root.current?.querySelector(`[data-step="${CSS.escape(stepId)}"]`);
    card?.querySelector("button")?.focus();
  });
  useFocusReturn(openId, focus);
  const move = (event: KeyboardEvent) => {
    const target = event.target as Element;
    const from = target.closest<HTMLElement>("[data-step]")?.dataset.step;
    // With Alt, the arrow keys move the card itself.
    if (from === undefined || event.altKey || target.matches("textarea, input")) return;
    const next = nextCard(rows, from, event.key);
    if (next === null) return;
    event.preventDefault();
    focus(next);
  };
  const known = focused !== null && rows.some((row) => row.includes(focused));
  return { tabbable: known ? focused : first, setFocused, move, focus };
}
