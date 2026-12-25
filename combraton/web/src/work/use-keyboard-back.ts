// Where the keyboard goes when the list of what waits closes while it holds it.
import { useLayoutEffect, useRef } from "react";

const cardInLine = "[data-step] > button[tabindex='0']";

/**
 * Gives the keyboard back to the button that opened the list, or to the drawing when that button is
 * gone. It is done before the page is painted: the app itself moves a lost keyboard to the top.
 */
export function useKeyboardBack(isOpen: boolean): void {
  const opener = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const from = opener.current;
    opener.current = isOpen ? document.activeElement : null;
    // Outside the list it still is where the person left it.
    if (isOpen || from === null || document.activeElement !== document.body) return;
    const isThere = from.isConnected && from !== document.body;
    const back = isThere ? from : document.querySelector(cardInLine);
    if (back instanceof HTMLElement) back.focus({ preventScroll: true });
  }, [isOpen]);
}
