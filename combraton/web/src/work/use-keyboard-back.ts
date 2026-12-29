// Where the keyboard goes when a panel comes over the drawing, and when it goes while it holds it.
import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

import { cardInLine } from "../drawing/focus-card.ts";

/**
 * Gives the keyboard back to the button that opened the list or the panel, or to the drawing when
 * that button is gone. `open` names what is open, `null` for nothing. It is done before the page is
 * painted: the app itself moves a lost keyboard to the top.
 */
export function useKeyboardBack(open: string | null): void {
  const opener = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const from = opener.current;
    const now = document.activeElement;
    // Outside of what closed it still is where the person left it.
    const isLost = from !== null && now === document.body;
    opener.current = open === null ? null : isLost ? from : now;
    if (open !== null || !isLost) return;
    const isThere = from.isConnected && from !== document.body;
    const back = isThere ? from : cardInLine();
    if (back instanceof HTMLElement) back.focus({ preventScroll: true });
  }, [open]);
}

/**
 * Takes the keyboard along to the title of the panel in `box` that lies over the drawing: what opened
 * it cannot hold it any more. `over` names that panel, `null` for none. A field in the panel that has
 * asked for the keyboard keeps it.
 */
export function useKeyboardOver(box: RefObject<HTMLElement | null>, over: string | null): void {
  useEffect(() => {
    if (over === null) return;
    const now = document.activeElement;
    if (now !== null && now !== document.body && now.closest("[inert]") === null) return;
    box.current?.querySelector<HTMLElement>("aside h2")?.focus({ preventScroll: true });
  }, [box, over]);
}
