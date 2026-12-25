// Where the keyboard goes when what stands beside the drawing closes while it holds it.
import { useLayoutEffect, useRef } from "react";

const cardInLine = "[data-step] > button[tabindex='0']";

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
    const back = isThere ? from : document.querySelector(cardInLine);
    if (back instanceof HTMLElement) back.focus({ preventScroll: true });
  }, [open]);
}
