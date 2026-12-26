import { type RefObject, useLayoutEffect, useState } from "react";

// The panel takes at most this part of the window, as its class says.
const part = 0.6;
// Below this many letter heights the pictures leave no room for the first field.
const enough = 30;

/** Whether the panel over the message box is low: the window is, or its letters are large. */
export function useLowPanel(panel: RefObject<HTMLElement | null>): boolean {
  const [isLow, setLow] = useState(false);
  useLayoutEffect(() => {
    if (!panel.current) return undefined;
    const look = () => {
      const letter = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
      setLow(window.innerHeight * part < enough * letter);
    };
    // The panel changes its size with the letters.
    const sizes = new ResizeObserver(look);
    sizes.observe(panel.current);
    window.addEventListener("resize", look);
    look();
    return () => {
      sizes.disconnect();
      window.removeEventListener("resize", look);
    };
  }, [panel]);
  return isLow;
}
