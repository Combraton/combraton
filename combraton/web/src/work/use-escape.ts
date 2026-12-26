// Escape on a page: it closes what is open beside the page, and then leads back.
import { type RefObject, useEffect, useEffectEvent } from "react";

import { useHost } from "../host.ts";
import { isTyping, keepsWords, writesBeside } from "./keeps-words.ts";

/**
 * Hears Escape wherever the keyboard is, after everything that takes it for itself. `close` closes
 * the panel in `box`, and is `null` while none is open. `leave` leads back from the page, and is
 * `null` where Escape leads nowhere.
 */
export function useEscape(
  box: RefObject<HTMLElement | null>,
  close: (() => void) | null,
  leave: (() => void) | null,
): void {
  const { isCovered } = useHost();
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const page = box.current;
    const act = close ?? leave;
    if (page === null || act === null || event.key !== "Escape" || event.defaultPrevented) return;
    if (event.isComposing || isCovered() || document.querySelector("dialog:modal")) return;
    // A key that is held down closes the panel, and does not leave the page as well.
    if (close === null ? event.repeat || isTyping(page) : keepsWords(page) || writesBeside())
      return;
    event.preventDefault();
    act();
  });
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
