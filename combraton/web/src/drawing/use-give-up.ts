// Escape while an arrow is being drawn: it ends the arrow, wherever the keyboard is.
import { useEffect, useEffectEvent } from "react";

import { useHost } from "../host.ts";

const field = "input, textarea, select, [contenteditable='true']";

/** Hears Escape before the open panel does, as long as there is something to give up. */
export function useGiveUp(isOn: boolean, giveUp: () => void): void {
  const { isCovered } = useHost();
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.isComposing) return;
    // A menu, a question and a field have their own use for it.
    if (isCovered() || document.querySelector("dialog:modal")) return;
    if (event.target instanceof Element && event.target.matches(field)) return;
    event.preventDefault();
    event.stopPropagation();
    giveUp();
  });
  useEffect(() => {
    if (!isOn) return undefined;
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [isOn]);
}
