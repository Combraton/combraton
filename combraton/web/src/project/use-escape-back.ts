// Escape on a page of a project: it closes what is open beside the page, and then goes back.
import { type RefObject, useEffect, useEffectEvent } from "react";

import { useHost } from "../host.ts";
import { isTyping, keepsWords } from "../work/keeps-words.ts";

/**
 * Hears Escape wherever the keyboard is, after everything that takes it for itself. `close` closes
 * what is open beside the page in `box`, and is `null` while nothing is.
 */
export function useEscapeBack(
  box: RefObject<HTMLElement | null>,
  close: (() => void) | null,
): void {
  const { back, isCovered } = useHost();
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const page = box.current;
    if (page === null || event.key !== "Escape" || event.defaultPrevented) return;
    if (event.isComposing || isCovered() || document.querySelector("dialog:modal")) return;
    // A key that is held down closes the panel, and does not leave the page as well.
    if (close === null ? event.repeat || isTyping(page) : keepsWords(page)) return;
    event.preventDefault();
    (close ?? back)();
  });
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
