// What came beside a drawing by itself goes again when its room goes, or when the person hides it in
// another window. Nobody asked for that here, so it may not take words along.
import { type RefObject, useLayoutEffect, useState } from "react";

import { keepsWords } from "../work/keeps-words.ts";

// Words that were not sent, or a window over the page that belongs to something in the panel.
const wouldLose = (page: Element) =>
  keepsWords(page) || page.querySelector("aside dialog[open]") !== null;

/**
 * Whether the panel in `box` stays though it `goes` now, because something in it would be lost. It
 * looks at every field, so a new form needs nothing for it. `at` is the place of the page: elsewhere
 * nothing is held. `letGo` is for the person who leaves the panel by a button.
 */
export function useHeld(goes: boolean, at: string, box: RefObject<HTMLElement | null>) {
  const [hasGone, setHasGone] = useState(goes);
  const [heldAt, setHeldAt] = useState<string | null>(null);
  // For one moment, before anything is painted, the panel is still there to be looked at.
  useLayoutEffect(() => {
    if (goes === hasGone) return;
    // oxlint-disable-next-line react/set-state-in-effect -- only the page knows what is typed in it
    setHeldAt(goes && box.current !== null && wouldLose(box.current) ? at : null);
    setHasGone(goes);
  }, [goes, hasGone, at, box]);
  const letGo = () => {
    setHeldAt(null);
    // Where it goes only now, because of that button, there is nothing left to look at.
    setHasGone(true);
  };
  return { isHeld: goes && (!hasGone || heldAt === at), letGo };
}
