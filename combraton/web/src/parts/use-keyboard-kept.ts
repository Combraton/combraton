// The keyboard stays in a part of the page when what had it goes away.
import { type FocusEvent, type RefObject, useLayoutEffect, useRef } from "react";

/**
 * For the element around such a part: when the button or the field with the keyboard is gone, because
 * of news from the server or of the person's own click, the element itself takes the keyboard.
 */
export function useKeyboardKept<Around extends HTMLElement>(): {
  readonly ref: RefObject<Around | null>;
  readonly tabIndex: -1;
  readonly onFocus: (event: FocusEvent) => void;
} {
  const ref = useRef<Around>(null);
  const last = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const isGone = last.current !== null && !last.current.isConnected;
    if (isGone && document.activeElement === document.body) ref.current?.focus();
  });
  return { ref, tabIndex: -1, onFocus: (event) => void (last.current = event.target) };
}
